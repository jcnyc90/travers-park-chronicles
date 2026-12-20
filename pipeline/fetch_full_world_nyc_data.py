#!/usr/bin/env python3
"""
Travers Park Chronicles — Full World NYC Open Data Downloader (69th–94th St)
===========================================================================
Downloads all 12 official free NYC Open Data datasets covering the entire
final world boundary of Travers Park Chronicles (Decisions D-03 & D-13):
  - West:  69th St / BQE
  - North: Astoria Blvd / Grand Central Pkwy
  - East:  Junction Blvd / 94th St
  - South: Roosevelt Ave / Broadway

Outputs clean JSON/GeoJSON AND easy-to-read CSV spreadsheets for every layer,
plus a starter civic_offices.json and manifest.json, and zips the output when
run inside Google Colab so you can download it in one click.

Zero third-party packages required (uses Python standard library only).
Works on both Google Colab and macOS.
"""

import csv
import json
import os
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timezone

# ---------------------------------------------------------------------------
# 1. EXACT FULL-WORLD BOUNDING BOX (with thin visual context margin)
# ---------------------------------------------------------------------------
LAT_MIN = 40.7440   # South of Roosevelt Ave / Broadway
LAT_MAX = 40.7665   # North of Astoria Blvd / Grand Central Pkwy
LON_MIN = -73.8985  # West of 69th St / BQE
LON_MAX = -73.8685  # East of Junction Blvd / 94th St

# ZIP codes touching the 69th–94th St / Astoria Blvd–Roosevelt Ave boundary
WORLD_ZIPS = ("11372", "11370", "11377", "11373", "11369", "11368")
ZIP_SQL = ",".join(f"'{z}'" for z in WORLD_ZIPS)

# Output folder: auto-detects Colab vs. local Mac repo
IN_COLAB = "google.colab" in sys.modules or os.path.exists("/content")
if IN_COLAB:
    OUT_DIR = "/content/tpc_full_world_nyc"
else:
    SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
    REPO_ROOT = os.path.dirname(SCRIPT_DIR)
    OUT_DIR = os.path.join(REPO_ROOT, "data", "full_world_nyc")

HEADERS = {
    "User-Agent": "TraversParkChronicles-DigitalTwin/1.0 (NYC Open Data)",
    "Accept": "application/json",
}

PAGE_SIZE = 5000


def fetch_socrata_paginated(dataset_id: str, fmt: str, where_clause: str, select_clause: str | None = None):
    """Fetch all matching rows/features from NYC Open Data with pagination and retries."""
    base_url = f"https://data.cityofnewyork.us/resource/{dataset_id}.{fmt}"
    all_items = []
    offset = 0

    while True:
        params = {
            "$where": where_clause,
            "$limit": str(PAGE_SIZE),
            "$offset": str(offset),
        }
        if select_clause:
            params["$select"] = select_clause

        url = base_url + "?" + urllib.parse.urlencode(params)
        last_err = None
        data = None
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers=HEADERS)
                with urllib.request.urlopen(req, timeout=45) as resp:
                    raw = resp.read().decode("utf-8")
                    data = json.loads(raw)
                break
            except Exception as exc:
                last_err = exc
                time.sleep(1.5 * (attempt + 1))

        if data is None:
            raise RuntimeError(f"Failed fetching {dataset_id} at offset {offset}: {last_err}")

        batch = data.get("features", []) if fmt == "geojson" else data
        if not batch:
            break
        all_items.extend(batch)
        if len(batch) < PAGE_SIZE:
            break
        offset += PAGE_SIZE
        time.sleep(0.25)

    return all_items


def write_csv(path: str, rows: list[dict]):
    """Write a clean UTF-8 CSV spreadsheet from a list of flat dicts."""
    if not rows:
        with open(path, "w", newline="", encoding="utf-8") as f:
            f.write("")
        return
    # Collect union of scalar columns in stable order
    fieldnames = []
    seen = set()
    for row in rows:
        for k, v in row.items():
            if k not in seen and not isinstance(v, (dict, list)):
                seen.add(k)
                fieldnames.append(k)
    with open(path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            flat = {k: row.get(k, "") for k in fieldnames}
            writer.writerow(flat)


def filter_lat_lon_rows(rows: list[dict], lat_key="latitude", lon_key="longitude"):
    """Keep rows whose lat/lon falls inside the exact world bounding box (if coordinates exist)."""
    kept = []
    for r in rows:
        try:
            lat = float(r.get(lat_key))
            lon = float(r.get(lon_key))
        except (TypeError, ValueError):
            kept.append(r)  # Keep un-geocoded ZIP matches for manual review
            continue
        if LAT_MIN <= lat <= LAT_MAX and LON_MIN <= lon <= LON_MAX:
            kept.append(r)
    return kept


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    raw_dir = os.path.join(OUT_DIR, "json")
    csv_dir = os.path.join(OUT_DIR, "csv")
    os.makedirs(raw_dir, exist_ok=True)
    os.makedirs(csv_dir, exist_ok=True)

    box_geom = f"within_box(the_geom, {LAT_MAX}, {LON_MIN}, {LAT_MIN}, {LON_MAX})"
    box_latlon = (
        f"latitude >= {LAT_MIN} AND latitude <= {LAT_MAX} "
        f"AND longitude >= {LON_MIN} AND longitude <= {LON_MAX}"
    )

    # All 12 verified official NYC Open Data datasets
    jobs = [
        # 1. Buildings, Heights & Architecture
        {
            "name": "01_building_footprints",
            "dataset_id": "5zhs-2jue",
            "fmt": "geojson",
            "where": box_geom,
            "desc": "NYC Building Footprints (polygons, BINs, roof heights, ground elevation)",
        },
        {
            "name": "02_pluto_tax_lots",
            "dataset_id": "64uk-42ks",
            "fmt": "json",
            "where": box_latlon,
            "desc": "NYC PLUTO (year built, floors, building class, zoning, units, council/community district)",
        },
        {
            "name": "03_historic_districts",
            "dataset_id": "skyk-mpzq",
            "fmt": "geojson",
            "where": box_geom,
            "desc": "LPC Historic Districts (Jackson Heights Historic District — 63 RCNY Chapter 8)",
        },
        # 2. Streets, Signs, Sewers & Infrastructure
        {
            "name": "04_street_centerline",
            "dataset_id": "inkn-q76z",
            "fmt": "geojson",
            "where": box_geom,
            "select": "the_geom,full_street_name,stname_label,rw_type,streetwidth,trafdir,bike_lane,posted_speed",
            "desc": "NYC Street Centerline / CSCL (every street geometry, width, direction, bike lanes)",
        },
        {
            "name": "05_parking_signs",
            "dataset_id": "nfid-uabd",
            "fmt": "json",
            "where": (
                "borough='Queens' AND ("
                "on_street like '%37 AVE%' OR on_street like '%35 AVE%' OR on_street like '%34 AVE%' "
                "OR on_street like '%NORTHERN BLVD%' OR on_street like '%ROOSEVELT AVE%' "
                "OR on_street like '%JUNCTION BLVD%' OR on_street like '%ASTORIA BLVD%' "
                "OR on_street like '%77 ST%' OR on_street like '%78 ST%' OR on_street like '%79 ST%' "
                "OR on_street like '%74 ST%' OR on_street like '%82 ST%' OR on_street like '%69 ST%')"
            ),
            "desc": "DOT Parking Regulation Locations & Street Signs (corridor streets)",
        },
        {
            "name": "06_sewer_catch_basins",
            "dataset_id": "2w2g-fk3i",
            "fmt": "geojson",
            "where": box_geom,
            "desc": "NYCDEP Citywide Catch Basins (street sewer grates)",
        },
        {
            "name": "07_fire_hydrants",
            "dataset_id": "5bgh-vtsn",
            "fmt": "geojson",
            "where": box_geom,
            "desc": "NYCDEP Citywide Fire Hydrants",
        },
        # 3. Parks & Environment
        {
            "name": "08_parks_properties",
            "dataset_id": "enfh-gkve",
            "fmt": "json",
            "where": f"borough='Q' AND zipcode in ({ZIP_SQL})",
            "desc": "NYC Parks Properties (Travers Park & neighboring parks/playgrounds)",
        },
        {
            "name": "09_street_trees",
            "dataset_id": "uvpi-gqnh",
            "fmt": "json",
            "where": box_latlon,
            "desc": "NYC Street Tree Census (species, trunk size, tree guards, sidewalk damage)",
        },
        # 4. Public Buildings, Cultural Institutions & Businesses
        {
            "name": "10_public_and_cultural_facilities",
            "dataset_id": "ji82-xba5",
            "fmt": "json",
            "where": box_latlon,
            "desc": "NYC DCP Facilities Database (schools like P.S. 69Q, libraries, post offices, cultural & civic buildings)",
        },
        {
            "name": "11_licensed_businesses",
            "dataset_id": "w7w3-xahh",
            "fmt": "json",
            "where": f"address_zip in ({ZIP_SQL}) AND license_status='Active'",
            "post_filter_latlon": True,
            "desc": "DCWP Active Licensed Businesses (shops, sidewalk cafes, laundromats, garages)",
        },
        {
            "name": "12_restaurants_and_bakeries",
            "dataset_id": "43nn-pn8j",
            "fmt": "json",
            "where": box_latlon,
            "dedupe_key": "camis",
            "desc": "DOHMH Restaurants, Bakeries & Cafes (unique establishments with cuisine & grade)",
        },
    ]

    manifest = {
        "project": "Travers Park Chronicles",
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "world_boundary": {
            "west": "69th St / BQE",
            "north": "Astoria Blvd / Grand Central Pkwy",
            "east": "Junction Blvd / 94th St",
            "south": "Roosevelt Ave / Broadway",
            "bbox": {"lat_min": LAT_MIN, "lat_max": LAT_MAX, "lon_min": LON_MIN, "lon_max": LON_MAX},
        },
        "datasets": {},
    }

    council_districts = set()
    community_boards = set()

    print(f"Downloading 12 official NYC Open Data layers into: {OUT_DIR}\n")

    for job in jobs:
        name = job["name"]
        ds_id = job["dataset_id"]
        fmt = job["fmt"]
        print(f"-> Fetching {name} ({ds_id}) ... ", end="", flush=True)
        try:
            items = fetch_socrata_paginated(ds_id, fmt, job["where"], job.get("select"))

            if job.get("post_filter_latlon"):
                items = filter_lat_lon_rows(items)

            if job.get("dedupe_key"):
                dk = job["dedupe_key"]
                deduped = {}
                for r in items:
                    key = r.get(dk)
                    if key not in deduped:
                        deduped[key] = r
                items = list(deduped.values())

            # Collect civic district IDs from PLUTO for civic_offices.json
            if name == "02_pluto_tax_lots":
                for r in items:
                    if r.get("council"):
                        council_districts.add(str(r["council"]).strip())
                    if r.get("cd"):
                        community_boards.add(str(r["cd"]).strip())

            # Save raw JSON or GeoJSON
            ext = "geojson" if fmt == "geojson" else "json"
            json_path = os.path.join(raw_dir, f"{name}.{ext}")
            payload = {"type": "FeatureCollection", "features": items} if fmt == "geojson" else items
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(payload, f)

            # Save human-readable CSV
            csv_rows = [ft.get("properties", {}) for ft in items] if fmt == "geojson" else items
            csv_path = os.path.join(csv_dir, f"{name}.csv")
            write_csv(csv_path, csv_rows)

            manifest["datasets"][name] = {
                "dataset_id": ds_id,
                "description": job["desc"],
                "count": len(items),
                "json_file": f"json/{name}.{ext}",
                "csv_file": f"csv/{name}.csv",
                "status": "ok",
            }
            print(f"OK ({len(items):,} records)")
        except Exception as exc:
            manifest["datasets"][name] = {
                "dataset_id": ds_id,
                "description": job["desc"],
                "status": "error",
                "error": str(exc),
            }
            print(f"ERROR: {exc}")

    # Starter hand-verified template for local Jackson Heights political/civic offices
    civic_offices = {
        "note": "Verify current office addresses before locking into Episode 2+ zones. District numbers below were auto-detected from PLUTO.",
        "detected_city_council_districts": sorted(council_districts),
        "detected_community_boards": sorted(community_boards),
        "offices": [
            {"role": "NYC Council District 25 Office (Jackson Heights / Elmhurst)", "address": "VERIFY_ADDRESS", "notes": "Primary Jackson Heights council district"},
            {"role": "Queens Community Board 3 Office", "address": "VERIFY_ADDRESS", "notes": "Covers Jackson Heights, East Elmhurst, North Corona"},
            {"role": "NYS Assembly District 34 / 39 Local Office", "address": "VERIFY_ADDRESS", "notes": "Verify current Jackson Heights district office"},
            {"role": "NYS Senate District 13 Local Office", "address": "VERIFY_ADDRESS", "notes": "Verify current Jackson Heights district office"},
            {"role": "US House NY-14 Local Office", "address": "VERIFY_ADDRESS", "notes": "Verify current Jackson Heights district office"},
        ],
    }
    with open(os.path.join(OUT_DIR, "civic_offices.json"), "w", encoding="utf-8") as f:
        json.dump(civic_offices, f, indent=2)

    with open(os.path.join(OUT_DIR, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print("\n--- SUMMARY ---")
    total = sum(v.get("count", 0) for v in manifest["datasets"].values() if v.get("status") == "ok")
    print(f"Total records downloaded: {total:,}")
    print(f"Saved manifest: {os.path.join(OUT_DIR, 'manifest.json')}")
    print(f"Saved civic offices template: {os.path.join(OUT_DIR, 'civic_offices.json')}")

    if IN_COLAB:
        zip_path = "/content/tpc_full_world_nyc.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            for root, _, files in os.walk(OUT_DIR):
                for fn in files:
                    full = os.path.join(root, fn)
                    zf.write(full, os.path.relpath(full, OUT_DIR))
        print(f"\nColab ZIP ready to download: {zip_path}")


if __name__ == "__main__":
    main()
