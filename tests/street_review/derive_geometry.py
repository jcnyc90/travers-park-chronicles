"""Build the review fixture from bounded NYC Open Data extracts and the project frame.

Run with numpy and shapely installed. Arguments are the extract folder and the
local copy of data/digital_twin/metric_world.json.
"""
import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path

import numpy as np
from shapely import box, contains_xy, make_valid, transform, union_all
from shapely.geometry import LineString, shape

SOURCE = {
    "buildings": "https://data.cityofnewyork.us/resource/5zhs-2jue",
    "sidewalk": "https://data.cityofnewyork.us/dataset/SIDEWALK/52n9-sdep",
    "ramps": "https://data.cityofnewyork.us/dataset/Pedestrian-Ramp-Locations/ufzp-rrqu",
}
BOUNDS = (-16, -20, 156, 96)
CELL = .25


def polygons(geometry):
    if geometry.is_empty:
        return
    if geometry.geom_type == "Polygon":
        if geometry.area > .01:
            yield geometry
    elif hasattr(geometry, "geoms"):
        for part in geometry.geoms:
            yield from polygons(part)


def encode_rings(polygon):
    return [
        [[round(x, 3), round(y, 3)] for x, y in list(ring.coords)[:-1]]
        for ring in [polygon.exterior, *polygon.interiors]
    ]


def build(extracts, metric_file, extracted_on):
    raw = {name: (extracts / (name + ".json")).read_bytes() for name in SOURCE}
    world = json.loads(metric_file.read_bytes())
    frame = world["coordinate_frame"]
    lat, lon = frame["origin_wgs84"]
    ex, ey = frame["avenue_east_en"]
    sx, sy = frame["cross_south_en"]
    avenue = next(street for street in world["street_centerlines"] if street["osm_way_id"] == 670330452)
    anchor_lat, anchor_lon = avenue["wgs84_lat_lon"][-1]
    anchor_u, anchor_v = avenue["polyline_m"][-1]
    east_per_degree = (anchor_u * ex + anchor_v * sx) / (anchor_lon - lon)
    north_per_degree = (anchor_u * ey + anchor_v * sy) / (anchor_lat - lat)

    def project(coordinates):
        east = (coordinates[:, 0] - lon) * east_per_degree
        north = (coordinates[:, 1] - lat) * north_per_degree
        return np.column_stack((east * ex + north * ey, east * sx + north * sy))

    clip = box(*BOUNDS)
    sidewalks = []
    sidewalk_shapes = []
    for record in json.loads(raw["sidewalk"]):
        projected = make_valid(transform(shape(record["the_geom"]), project)).intersection(clip)
        for polygon in polygons(projected):
            sidewalk_shapes.append(polygon)
            sidewalks.append({"sourceId": record["source_id"], "rings": encode_rings(polygon)})

    buildings = []
    building_shapes = []
    seen = set()
    for record in json.loads(raw["buildings"]):
        identity = record["doitt_id"]
        if identity in seen or not record.get("height_roof") or float(record["height_roof"]) <= 0:
            continue
        seen.add(identity)
        height = float(record["height_roof"]) * .3048
        for part in polygons(make_valid(transform(shape(record["the_geom"]), project)).intersection(clip)):
            building_shapes.append(part)
            buildings.append({"bin": record["bin"], "sourceId": identity, "roofM": height, "rings": encode_rings(part)})

    ramps = {r["rampid"]: r for r in json.loads(raw["ramps"])}
    crossings = []
    crossing_shapes = []
    for a, b, street in [("28433", "28419", "78th Street")]:
        endpoints = [project(np.array([ramps[k]["the_geom"]["coordinates"]]))[0] for k in (a, b)]
        radius = min(float(ramps[k]["ramp_width"]) for k in (a, b)) * .0254 / 2
        # Travel envelope extends into the sidewalk at both mapped ramps.
        crossing = LineString(endpoints).buffer(radius)
        crossing_shapes.append(crossing)
        crossings.append({"rampIds": [a, b], "street": street, "surveyedOn": [ramps[k].get("geocyclora", "")[:10] for k in (a, b)], "rings": encode_rings(crossing)})

    street_surface = union_all([*sidewalk_shapes, *crossing_shapes]).difference(union_all(building_shapes))
    xmin, ymin, xmax, ymax = BOUNDS
    cols, rows = int((xmax - xmin) / CELL), int((ymax - ymin) / CELL)
    u, v = np.meshgrid(xmin + CELL * (np.arange(cols) + .5), ymin + CELL * (np.arange(rows) + .5))
    walk = np.packbits(contains_xy(street_surface, u, v).ravel(), bitorder="little")
    return {
        "bounds": BOUNDS,
        "grid": {"cell": CELL, "cols": cols, "rows": rows, "walkableBits": base64.b64encode(walk.tobytes()).decode("ascii")},
        "sidewalks": sidewalks,
        "buildings": buildings,
        "crossings": crossings,
        "landmarks": [
            {"label": "Post Office · 78-02 37th Ave", "anchor": [129.4, 14.46, 6.4], "bin": "4029915"},
            {"label": "P.S. 69 · 77-02 37th Ave", "anchor": [40.5, 22.0, 24], "bin": "4029892"},
            {"label": "78th St / 37th Ave", "anchor": [85.1069, .013, 0], "sourceWays": [670330452, 806485305]},
            {"label": "77th St / 37th Ave", "anchor": [0, 0, 0], "sourceNode": frame["origin_osm_node"]},
        ],
        "route": [[129, 11], [96, 10.25], [90.6, 10.38], [79.75, 9.92], [48, 9.5], [4.5, 9.5], [1.5, 12], [1.4, 32]],
        "pedestrianStops": [[44, 9.9], [67, 9.6]],
        "sources": {key: {"url": SOURCE[key], "sha256": sha256(data).hexdigest(), "extractedOn": extracted_on} for key, data in raw.items()},
        "metricFrame": {"origin": [lat, lon], "westToEastControl": avenue["wgs84_lat_lon"][-1], "sha256": sha256(metric_file.read_bytes()).hexdigest()},
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("extracts", type=Path)
    parser.add_argument("metric_world", type=Path)
    parser.add_argument("--extracted-on", required=True)
    parser.add_argument("--out", type=Path, default=Path(__file__).with_name("geometry.json"))
    args = parser.parse_args()
    data = build(args.extracts, args.metric_world, args.extracted_on)
    args.out.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f'{len(data["buildings"])} massing polygons, {len(data["sidewalks"])} sidewalk polygons')
