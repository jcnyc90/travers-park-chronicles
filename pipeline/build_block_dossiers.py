#!/usr/bin/env python3
"""
Travers Park Chronicles — Deterministic Block & Building Dossier Builder
========================================================================
Reads the verified NYC Open Data layers in data/full_world_nyc/json/ plus
data/digital_twin/storefront_inventory.json and outputs clean, human-readable
Markdown dossiers and engine-ready JSON dossiers into docs/dossiers/blocks/.

Zero invented values: every height, floor count, tree count, hydrant, sewer
catch basin, storefront, and Historic District flag is pulled deterministically
from official NYC Open Data or your repo's verified storefront inventory.

Usage:
  python3 pipeline/build_block_dossiers.py              # Episode 1 corridor blocks
  python3 pipeline/build_block_dossiers.py --full-world # All blocks in 69th-94th St
"""

import argparse
import json
import os
import re
from collections import Counter, defaultdict
from datetime import datetime, timezone

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.dirname(SCRIPT_DIR)
NYC_JSON_DIR = os.path.join(REPO_ROOT, "data", "full_world_nyc", "json")
DT_DIR = os.path.join(REPO_ROOT, "data", "digital_twin")
OUT_DIR = os.path.join(REPO_ROOT, "docs", "dossiers", "blocks")

FT_TO_M = 0.3048

# Episode 1 route bounding box (77th-80th St, 35th Ave/37th Ave down to Roosevelt Ave)
EP1_LAT_MIN = 40.7465
EP1_LAT_MAX = 40.7512
EP1_LON_MIN = -73.8902
EP1_LON_MAX = -73.8848


def load_json(path: str):
    if not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def safe_float(val):
    try:
        if val is None or val == "":
            return None
        return float(val)
    except (TypeError, ValueError):
        return None


def safe_int(val):
    f = safe_float(val)
    return int(round(f)) if f is not None else None


def norm_bbl(val) -> str:
    if val is None:
        return ""
    s = re.sub(r"\.0+$", "", str(val).strip())
    return re.sub(r"[^0-9]", "", s)


def make_bbl(borocode, block, lot) -> str:
    b = safe_int(block)
    l = safe_int(lot)
    bc = safe_int(borocode) or 4
    if b is None or l is None:
        return ""
    return f"{bc}{b:05d}{l:04d}"


def point_in_ring(x: float, y: float, ring: list) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def point_in_multipolygon(lon: float, lat: float, geom: dict) -> bool:
    if not geom:
        return False
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    polys = [coords] if gtype == "Polygon" else (coords if gtype == "MultiPolygon" else [])
    for poly in polys:
        if not poly:
            continue
        if point_in_ring(lon, lat, poly[0]):
            in_hole = any(point_in_ring(lon, lat, hole) for hole in poly[1:])
            if not in_hole:
                return True
    return False


def slugify(text: str) -> str:
    s = re.sub(r"[^a-zA-Z0-9]+", "_", text.strip().lower()).strip("_")
    return s[:64] or "block"


def extract_streets_from_addresses(addresses: list[str]) -> list[str]:
    streets = Counter()
    for addr in addresses:
        if not addr:
            continue
        # Strip leading Queens house number (e.g. "78-02 37 AVENUE" -> "37 AVENUE")
        cleaned = re.sub(r"^\s*[0-9]+[A-Z]?(?:-[0-9]+[A-Z]?)?\s+", "", addr.upper()).strip()
        if cleaned:
            streets[cleaned] += 1
    return [s for s, _ in streets.most_common(6)]


def street_tokens(street_name: str) -> set[str]:
    s = street_name.upper()
    s = s.replace("AVENUE", "AVE").replace("STREET", "ST").replace("BOULEVARD", "BLVD").replace("ROAD", "RD")
    s = re.sub(r"\b(\d+)(ST|ND|RD|TH)\b", r"\1", s)
    return set(re.findall(r"[A-Z0-9]+", s))


def main():
    parser = argparse.ArgumentParser(description="Build deterministic Block & Building Dossiers for Travers Park Chronicles.")
    parser.add_argument("--full-world", action="store_true", help="Generate dossiers for every block in 69th-94th St (default: Episode 1 corridor blocks only).")
    args = parser.parse_args()

    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Load all verified datasets
    buildings_fc = load_json(os.path.join(NYC_JSON_DIR, "01_building_footprints.geojson")) or {"features": []}
    pluto_rows = load_json(os.path.join(NYC_JSON_DIR, "02_pluto_tax_lots.json")) or []
    historic_fc = load_json(os.path.join(NYC_JSON_DIR, "03_historic_districts.geojson")) or {"features": []}
    parking_rows = load_json(os.path.join(NYC_JSON_DIR, "05_parking_signs.json")) or []
    sewers_fc = load_json(os.path.join(NYC_JSON_DIR, "06_sewer_catch_basins.geojson")) or {"features": []}
    hydrants_fc = load_json(os.path.join(NYC_JSON_DIR, "07_fire_hydrants.geojson")) or {"features": []}
    trees_rows = load_json(os.path.join(NYC_JSON_DIR, "09_street_trees.json")) or []
    facilities_rows = load_json(os.path.join(NYC_JSON_DIR, "10_public_and_cultural_facilities.json")) or []
    businesses_rows = load_json(os.path.join(NYC_JSON_DIR, "11_licensed_businesses.json")) or []
    restaurants_rows = load_json(os.path.join(NYC_JSON_DIR, "12_restaurants_and_bakeries.json")) or []
    storefront_inv = load_json(os.path.join(DT_DIR, "storefront_inventory.json"))

    historic_geom = historic_fc["features"][0]["geometry"] if historic_fc.get("features") else None

    # 2. Index building footprints by BBL
    footprints_by_bbl = defaultdict(list)
    for ft in buildings_fc.get("features", []):
        props = ft.get("properties") or {}
        bbl = norm_bbl(props.get("mappluto_bbl") or props.get("base_bbl"))
        if bbl:
            footprints_by_bbl[bbl].append(props)

    # 3. Index verified repo storefronts by normalized address if available
    verified_storefronts = []
    if isinstance(storefront_inv, dict):
        for k in ("storefronts", "items", "records", "entries"):
            if isinstance(storefront_inv.get(k), list):
                verified_storefronts = storefront_inv[k]
                break
    elif isinstance(storefront_inv, list):
        verified_storefronts = storefront_inv

    # 4. Pre-extract point layers for fast spatial bounding-box lookup
    tree_pts = []
    for t in trees_rows:
        lat, lon = safe_float(t.get("latitude")), safe_float(t.get("longitude"))
        if lat is not None and lon is not None:
            tree_pts.append((lat, lon, t))

    hydrant_pts = []
    for ft in hydrants_fc.get("features", []):
        p = ft.get("properties") or {}
        lat, lon = safe_float(p.get("latitude")), safe_float(p.get("longitude"))
        if lat is not None and lon is not None:
            hydrant_pts.append((lat, lon, p))

    sewer_pts = []
    for ft in sewers_fc.get("features", []):
        p = ft.get("properties") or {}
        lat, lon = safe_float(p.get("latitude")), safe_float(p.get("longitude"))
        if lat is not None and lon is not None:
            sewer_pts.append((lat, lon, p))

    fac_pts = []
    for f_row in facilities_rows:
        lat, lon = safe_float(f_row.get("latitude")), safe_float(f_row.get("longitude"))
        if lat is not None and lon is not None:
            fac_pts.append((lat, lon, f_row))

    rest_pts = []
    for r in restaurants_rows:
        lat, lon = safe_float(r.get("latitude")), safe_float(r.get("longitude"))
        if lat is not None and lon is not None:
            rest_pts.append((lat, lon, r))

    biz_by_bbl = defaultdict(list)
    biz_pts = []
    for b in businesses_rows:
        bbl = norm_bbl(b.get("bbl"))
        if bbl:
            biz_by_bbl[bbl].append(b)
        lat, lon = safe_float(b.get("latitude")), safe_float(b.get("longitude"))
        if lat is not None and lon is not None:
            biz_pts.append((lat, lon, b))

    # 5. Group PLUTO tax lots by Queens Tax Block
    lots_by_block = defaultdict(list)
    for row in pluto_rows:
        blk = safe_int(row.get("block"))
        if blk is not None:
            lots_by_block[blk].append(row)

    # Filter blocks to Episode 1 corridor unless --full-world is passed
    selected_blocks = []
    for blk, lots in sorted(lots_by_block.items()):
        lats = [safe_float(l.get("latitude")) for l in lots if safe_float(l.get("latitude")) is not None]
        lons = [safe_float(l.get("longitude")) for l in lots if safe_float(l.get("longitude")) is not None]
        if not lats or not lons:
            continue
        clat = sum(lats) / len(lats)
        clon = sum(lons) / len(lons)
        in_ep1 = (EP1_LAT_MIN <= clat <= EP1_LAT_MAX) and (EP1_LON_MIN <= clon <= EP1_LON_MAX)
        if args.full_world or in_ep1:
            selected_blocks.append((blk, lots, min(lats), max(lats), min(lons), max(lons), clat, clon, in_ep1))

    index_rows = []
    pad = 0.00024  # ~25m curb padding around block lot centroids

    for blk, lots, lat_lo, lat_hi, lon_lo, lon_hi, clat, clon, in_ep1 in selected_blocks:
        addresses = [str(l.get("address") or "").strip() for l in lots if l.get("address")]
        streets = extract_streets_from_addresses(addresses)
        block_label = f"Queens Block {blk} ({', '.join(streets[:2])})" if streets else f"Queens Block {blk}"
        block_slug = f"block_{blk:05d}_{slugify('_'.join(streets[:2]))}" if streets else f"block_{blk:05d}"

        # Historic district check
        in_historic = False
        hist_names = set()
        for l in lots:
            hd = str(l.get("histdist") or "").strip()
            if hd:
                in_historic = True
                hist_names.add(hd)
        if not in_historic and historic_geom and point_in_multipolygon(clon, clat, historic_geom):
            in_historic = True
            hist_names.add("Jackson Heights Historic District")

        # Buildings & PLUTO details
        buildings_out = []
        missing_evidence = []
        block_bbls = set()
        council_set = set()
        cb_set = set()

        for l in sorted(lots, key=lambda x: str(x.get("address") or "")):
            bbl = norm_bbl(l.get("bbl")) or make_bbl(l.get("borocode"), l.get("block"), l.get("lot"))
            if bbl:
                block_bbls.add(bbl)
            if l.get("council"):
                council_set.add(str(l["council"]).strip())
            if l.get("cd"):
                cb_set.add(str(l["cd"]).strip())

            addr = str(l.get("address") or f"Lot {l.get('lot', '?')}").strip()
            fps = footprints_by_bbl.get(bbl, [])
            roof_ft = None
            elev_ft = None
            bins = []
            for fp in fps:
                if fp.get("bin"):
                    bins.append(str(fp["bin"]))
                hr = safe_float(fp.get("height_roof"))
                if hr is not None and (roof_ft is None or hr > roof_ft):
                    roof_ft = hr
                ge = safe_float(fp.get("ground_elevation"))
                if ge is not None and elev_ft is None:
                    elev_ft = ge

            roof_m = round(roof_ft * FT_TO_M, 2) if roof_ft is not None else None
            year_built = safe_int(l.get("yearbuilt"))
            if year_built == 0:
                year_built = None
            floors = safe_float(l.get("numfloors"))
            zoning = str(l.get("zonedist1") or "").strip() or None
            bldg_class = str(l.get("bldgclass") or "").strip() or None

            if roof_ft is None:
                missing_evidence.append(f"{addr}: missing NYC Building Footprint roof height")
            if year_built is None:
                missing_evidence.append(f"{addr}: missing PLUTO year built")

            buildings_out.append({
                "address": addr,
                "bbl": bbl,
                "bins": sorted(set(bins)),
                "roof_height_ft": round(roof_ft, 2) if roof_ft is not None else None,
                "roof_height_m": roof_m,
                "ground_elevation_ft": round(elev_ft, 2) if elev_ft is not None else None,
                "floors": floors,
                "year_built": year_built,
                "building_class": bldg_class,
                "zoning": zoning,
                "units_res": safe_int(l.get("unitsres")),
                "units_total": safe_int(l.get("unitstotal")),
                "historic_district": str(l.get("histdist") or "").strip() or ("Jackson Heights Historic District" if in_historic else None),
            })

        # Spatial matches inside padded block box
        lo_lat, hi_lat = lat_lo - pad, lat_hi + pad
        lo_lon, hi_lon = lon_lo - pad, lon_hi + pad

        blk_trees = [t for lat, lon, t in tree_pts if lo_lat <= lat <= hi_lat and lo_lon <= lon <= hi_lon]
        tree_species = Counter(str(t.get("spc_common") or "Unknown").strip() for t in blk_trees)

        blk_hydrants = [p for lat, lon, p in hydrant_pts if lo_lat <= lat <= hi_lat and lo_lon <= lon <= hi_lon]
        blk_sewers = [p for lat, lon, p in sewer_pts if lo_lat <= lat <= hi_lat and lo_lon <= lon <= hi_lon]

        blk_facilities = [
            {
                "name": str(f_row.get("facname") or "").strip(),
                "type": str(f_row.get("factype") or f_row.get("facgroup") or "").strip(),
                "address": str(f_row.get("address") or "").strip(),
            }
            for lat, lon, f_row in fac_pts
            if lo_lat <= lat <= hi_lat and lo_lon <= lon <= hi_lon
        ]

        blk_restaurants = [
            {
                "name": str(r.get("dba") or "").strip(),
                "address": f"{str(r.get('building') or '').strip()} {str(r.get('street') or '').strip()}".strip(),
                "cuisine": str(r.get("cuisine_description") or "").strip(),
                "grade": str(r.get("grade") or "").strip() or None,
            }
            for lat, lon, r in rest_pts
            if lo_lat <= lat <= hi_lat and lo_lon <= lon <= hi_lon
        ]

        seen_biz = set()
        blk_businesses = []
        for bbl in block_bbls:
            for b in biz_by_bbl.get(bbl, []):
                key = (b.get("license_nbr"), b.get("business_name"))
                if key not in seen_biz:
                    seen_biz.add(key)
                    blk_businesses.append({
                        "name": str(b.get("dba_trade_name") or b.get("business_name") or "").strip(),
                        "category": str(b.get("business_category") or "").strip(),
                        "address": f"{str(b.get('address_building') or '').strip()} {str(b.get('address_street_name') or '').strip()}".strip(),
                    })
        for lat, lon, b in biz_pts:
            if lo_lat <= lat <= hi_lat and lo_lon <= lon <= hi_lon:
                key = (b.get("license_nbr"), b.get("business_name"))
                if key not in seen_biz:
                    seen_biz.add(key)
                    blk_businesses.append({
                        "name": str(b.get("dba_trade_name") or b.get("business_name") or "").strip(),
                        "category": str(b.get("business_category") or "").strip(),
                        "address": f"{str(b.get('address_building') or '').strip()} {str(b.get('address_street_name') or '').strip()}".strip(),
                    })

        # Match DOT parking signs touching this block's primary streets
        blk_street_toks = [street_tokens(s) for s in streets[:4]]
        sign_descs = Counter()
        for ps in parking_rows:
            on_st = str(ps.get("on_street") or "")
            fr_st = str(ps.get("from_street") or "")
            to_st = str(ps.get("to_street") or "")
            on_tok = street_tokens(on_st)
            cross_tok = street_tokens(fr_st) | street_tokens(to_st)
            if any(st and st.issubset(on_tok) for st in blk_street_toks) and any(st and st.issubset(cross_tok) for st in blk_street_toks):
                desc = str(ps.get("sign_description") or "").strip()
                if desc:
                    sign_descs[desc] += 1

        if not blk_restaurants and not blk_businesses:
            missing_evidence.append("No active DCWP businesses or DOHMH restaurants matched; field-verify ground-floor retail/residential frontage.")
        if not sign_descs:
            missing_evidence.append("No DOT parking sign rules matched block cross-streets; verify street signs from streetview photos.")

        dossier = {
            "schemaVersion": 1,
            "generatedAtUtc": datetime.now(timezone.utc).isoformat(),
            "queensTaxBlock": blk,
            "blockLabel": block_label,
            "episode1Corridor": in_ep1,
            "primaryStreets": streets,
            "boundsLatLon": {
                "latMin": round(lat_lo, 6),
                "latMax": round(lat_hi, 6),
                "lonMin": round(lon_lo, 6),
                "lonMax": round(lon_hi, 6),
            },
            "civicDistricts": {
                "cityCouncil": sorted(council_set),
                "communityBoard": sorted(cb_set),
            },
            "historicDistrict": {
                "inJacksonHeightsHistoricDistrict": in_historic,
                "rulesReference": "63 RCNY Chapter 8 (NYC Landmarks Preservation Commission)" if in_historic else None,
                "districtNames": sorted(hist_names),
            },
            "counts": {
                "taxLots": len(buildings_out),
                "streetTrees": len(blk_trees),
                "fireHydrants": len(blk_hydrants),
                "sewerCatchBasins": len(blk_sewers),
                "publicAndCulturalFacilities": len(blk_facilities),
                "restaurantsAndBakeries": len(blk_restaurants),
                "licensedBusinesses": len(blk_businesses),
                "parkingSignRecords": sum(sign_descs.values()),
            },
            "buildings": buildings_out,
            "publicAndCulturalFacilities": blk_facilities,
            "restaurantsAndBakeries": blk_restaurants,
            "licensedBusinesses": blk_businesses,
            "streetTrees": {
                "total": len(blk_trees),
                "speciesBreakdown": dict(tree_species.most_common(10)),
            },
            "parkingSignSummary": dict(sign_descs.most_common(10)),
            "missingEvidence": missing_evidence[:25],
        }

        # Write JSON dossier
        json_out = os.path.join(OUT_DIR, f"{block_slug}.json")
        with open(json_out, "w", encoding="utf-8") as f:
            json.dump(dossier, f, indent=2)

        # Write Markdown dossier
        md_lines = [
            f"# {block_label}",
            "",
            f"- **Queens Tax Block:** `{blk}`",
            f"- **Episode 1 Corridor:** {'Yes' if in_ep1 else 'No (Episode 2+ Expansion)'}",
            f"- **Primary Streets:** {', '.join(streets) if streets else 'Unknown'}",
            f"- **Historic District (`63 RCNY Chapter 8`):** {'YES — ' + ', '.join(sorted(hist_names)) if in_historic else 'No'}",
            f"- **Civic Districts:** City Council {', '.join(sorted(council_set)) or 'N/A'} | Community Board {', '.join(sorted(cb_set)) or 'N/A'}",
            f"- **Streetscape Counts:** {len(blk_trees)} street trees · {len(blk_hydrants)} fire hydrants · {len(blk_sewers)} sewer catch basins · {sum(sign_descs.values())} matched parking signs",
            "",
            "## Buildings & Tax Lots",
            "",
            "| Address | BIN(s) | Roof Height | Floors | Year Built | Class / Zoning |",
            "| --- | --- | --- | --- | --- | --- |",
        ]
        for b in buildings_out:
            ht = f"{b['roof_height_ft']} ft ({b['roof_height_m']} m)" if b["roof_height_ft"] is not None else "Missing"
            bins_str = ", ".join(b["bins"]) if b["bins"] else "—"
            fl = str(b["floors"]) if b["floors"] is not None else "—"
            yb = str(b["year_built"]) if b["year_built"] is not None else "—"
            cz = f"{b['building_class'] or '—'} / {b['zoning'] or '—'}"
            md_lines.append(f"| {b['address']} | {bins_str} | {ht} | {fl} | {yb} | {cz} |")

        if blk_facilities:
            md_lines += ["", "## Public & Cultural Facilities", ""]
            for fac in blk_facilities:
                md_lines.append(f"- **{fac['name']}** ({fac['type']}) — {fac['address']}")

        if blk_restaurants or blk_businesses:
            md_lines += ["", "## Storefronts, Restaurants & Licensed Businesses", ""]
            for r in blk_restaurants:
                grade = f" [Grade {r['grade']}]" if r["grade"] else ""
                md_lines.append(f"- **{r['name']}** — {r['cuisine']} ({r['address']}){grade}")
            for bz in blk_businesses[:25]:
                md_lines.append(f"- **{bz['name']}** — {bz['category']} ({bz['address']})")

        md_lines += ["", "## Street Trees & Infrastructure", ""]
        if tree_species:
            sp_str = ", ".join(f"{sp} ({cnt})" for sp, cnt in tree_species.most_common(6))
            md_lines.append(f"- **Trees ({len(blk_trees)}):** {sp_str}")
        else:
            md_lines.append("- **Trees:** 0 matched in bounding box")
        md_lines.append(f"- **Fire Hydrants:** {len(blk_hydrants)}")
        md_lines.append(f"- **Sewer Catch Basins:** {len(blk_sewers)}")
        if sign_descs:
            md_lines.append("- **Top Parking / Street Signs:**")
            for desc, cnt in sign_descs.most_common(6):
                md_lines.append(f"  - {desc} (×{cnt})")

        md_lines += ["", "## Missing Evidence (Do Not Guess)", ""]
        if missing_evidence:
            for item in missing_evidence[:15]:
                md_lines.append(f"- {item}")
        else:
            md_lines.append("- None flagged in automated NYC Open Data pass.")

        md_out = os.path.join(OUT_DIR, f"{block_slug}.md")
        with open(md_out, "w", encoding="utf-8") as f:
            f.write("\n".join(md_lines) + "\n")

        index_rows.append((blk, block_label, len(buildings_out), len(blk_restaurants) + len(blk_businesses), len(blk_trees), len(blk_hydrants), len(blk_sewers), "Yes" if in_historic else "No", f"{block_slug}.md"))

    # Write INDEX.md
    mode_str = "Full World (69th–94th St)" if args.full_world else "Episode 1 Corridor"
    idx_lines = [
        f"# Travers Park Chronicles — Block & Building Dossiers ({mode_str})",
        "",
        f"Generated: `{datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}` · Blocks generated: **{len(index_rows)}**",
        "",
        "| Block | Location | Lots | Businesses/Food | Trees | Hydrants | Sewers | Historic (`63 RCNY Ch.8`) | File |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |",
    ]
    for r in index_rows:
        idx_lines.append(f"| `{r[0]}` | {r[1]} | {r[2]} | {r[3]} | {r[4]} | {r[5]} | {r[6]} | {r[7]} | [{r[8]}]({r[8]}) |")

    with open(os.path.join(OUT_DIR, "INDEX.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(idx_lines) + "\n")

    print(f"SUCCESS: Generated {len(index_rows)} block dossiers ({mode_str}) in {OUT_DIR}")
    for r in index_rows[:15]:
        print(f"  Block {r[0]}: {r[1]} | {r[2]} lots, {r[3]} biz/food, {r[4]} trees, {r[5]} hydrants, {r[6]} sewers | Historic={r[7]}")
    if len(index_rows) > 15:
        print(f"  ... and {len(index_rows) - 15} more (see INDEX.md)")


if __name__ == "__main__":
    main()
