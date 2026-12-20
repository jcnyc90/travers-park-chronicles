#!/usr/bin/env python3
"""Refine the two existing paint plates into Depth16 and world-space contact evidence."""
import argparse
import hashlib
import json
from pathlib import Path
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
GUIDES = ROOT / "pipeline/painted_geometry"
ZONES = ROOT / "web/assets/zones"
FIXTURES = ROOT / "tests/fixtures/zone_geometry"


def load_json(path):
    return json.loads(path.read_text())


def polygon(shape, points, origin=(0, 0)):
    result = np.zeros(shape, dtype=np.uint8)
    cv2.fillPoly(result, [np.asarray(points, dtype=np.int32) - np.asarray(origin, dtype=np.int32)], 1)
    return result


def neighborhood(size):
    return np.ones((size, size), dtype=np.uint8)


def foreground(paint, locator, encoded, spec):
    x, y, x2, y2 = spec["crop"]
    crop = np.ascontiguousarray(paint[y:y2, x:x2])
    old = locator[y:y2, x:x2]
    locator_key = encoded[y:y2, x:x2]
    seed = ((old[:, :, 3] != 0) & (locator_key == spec["locatorDepth"])).astype(np.uint8)
    if "guide" in spec:
        seed = polygon(seed.shape, spec["guide"], (x, y))

    if spec.get("foliage"):
        red, green, blue = crop.astype(np.int16).transpose((2, 0, 1))
        leafy_paint = (green >= red - 8) & (green >= blue + 8)
        seed &= leafy_paint

    # Perimeter pixels are classified from the paint. The locator is only a
    # starting region. Glass and the corner sign use separate ink edge guides.
    trimap = np.full(seed.shape, cv2.GC_BGD, dtype=np.uint8)
    trimap[cv2.dilate(seed, neighborhood(13)) != 0] = cv2.GC_PR_BGD
    trimap[seed != 0] = cv2.GC_PR_FGD
    trimap[cv2.erode(seed, neighborhood(11)) != 0] = cv2.GC_FGD
    if spec.get("foliage"):
        trimap[~leafy_paint] = cv2.GC_BGD
    cv2.grabCut(crop, trimap, None, np.zeros((1, 65)), np.zeros((1, 65)), 4, cv2.GC_INIT_WITH_MASK)
    inside = ((trimap == cv2.GC_FGD) | (trimap == cv2.GC_PR_FGD)).astype(np.uint8)
    if spec.get("foliage"):
        # Keep the connected crown around the painted tree seed. A same-color
        # plant on the adjoining lot is a different prop.
        _, labels, stats, _ = cv2.connectedComponentsWithStats(inside)
        sx, sy = spec["seed"]
        label = labels[sy - y, sx - x]
        if label == 0:
            label = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        inside = (labels == label).astype(np.uint8)
        nearby_ink = cv2.dilate(inside, neighborhood(3)).astype(bool)
        luma = cv2.cvtColor(crop, cv2.COLOR_RGB2GRAY)
        inside |= (nearby_ink & (luma < 76) & leafy_paint).astype(np.uint8)

    glass = np.full(seed.shape, bool(spec.get("foliage")))
    if spec.get("glass"):
        # Preserve mullions and the EXIT plate. The glazing follows blue paint
        # sampled inside the separately traced outer frame.
        red, green, blue = crop.astype(np.int16).transpose((2, 0, 1))
        glass = ((old[:, :, 1] == 128) | ((blue >= red + 9) & (green >= red + 8)))
        glass &= cv2.erode(inside, neighborhood(5)).astype(bool)
    return (x, y, x2, y2), inside.astype(bool), glass


def contacts_to_nav(source, contacts):
    nav = source["navGrid"]
    projection = source["projection"]
    bounds = source["worldBounds"]
    updated = dict(nav, walkable=nav["walkable"].copy())
    for i, walkable in enumerate(nav["walkable"]):
        if not walkable:
            continue
        col, row = i % nav["cols"], i // nav["cols"]
        u = bounds["uMin"] + (col + .5) * nav["cellSizeMeters"]
        v = bounds["vMin"] + (row + .5) * nav["cellSizeMeters"]
        x = int(np.floor(projection["originX"] + (u - v) * projection["tileW"] * .5 + .5))
        y = int(np.floor(projection["originY"] + (u + v) * projection["tileH"] * .5
                         - nav["floorZ"][i] * projection["zScalePxPerMeter"] + .5))
        if 0 <= x < contacts.shape[1] and 0 <= y < contacts.shape[0] and contacts[y, x]:
            updated["walkable"][i] = 0
    return updated


def paint_signs(spec, layer, classification, target):
    """Render the vector sign faces as a separate transparent gameplay layer."""
    x, y = layer["x"], layer["y"]
    size = (126, 74)
    layer_image = Image.new("RGBA", size)
    ids = {prop["id"]: i for i, prop in enumerate(spec["props"], 1)}
    for sign in spec["signs"]:
        face = Image.new("RGBA", (130, 52))
        draw = ImageDraw.Draw(face)
        draw.rounded_rectangle((0, 0, 129, 51), radius=7, fill="#233e31", outline="#26352b", width=3)
        draw.rounded_rectangle((5, 5, 124, 46), radius=4, fill="#41705a", outline="#b7c6ae", width=2)
        font = ImageFont.load_default(size=31)
        draw.text((65, 25), sign["label"], font=font, fill="#f1edce", anchor="mm",
                  stroke_fill="#233e31", stroke_width=1)
        destination = np.asarray(sign["corners"], dtype=np.float32) - np.array([x, y], dtype=np.float32)
        transform = cv2.getAffineTransform(np.float32([[0, 0], [129, 0], [0, 51]]), destination)
        warped = cv2.warpAffine(np.asarray(face), transform, size, flags=cv2.INTER_AREA)
        layer_image.alpha_composite(Image.fromarray(warped))
        occupied = warped[:, :, 3] >= 128
        view = classification[y:y + size[1], x:x + size[0]]
        view[occupied, 0] = ids[sign["prop"]]
        view[occupied, 1] = 0
        view[occupied, 3] = 255
    layer_image.save(target / layer["file"])


def bake_zone(zone_id, spec, stage):
    zone = ZONES / zone_id
    guide = GUIDES / zone_id
    paint_file = zone / "base.png"
    paint = np.asarray(Image.open(paint_file).convert("RGB"))
    locator = np.asarray(Image.open(guide / "locator.png").convert("RGBA"))
    encoded = locator[:, :, 0].astype(np.uint16) * 256 + locator[:, :, 2]
    classification = np.zeros(paint.shape[:2] + (4,), dtype=np.uint8)
    contacts = np.zeros(paint.shape[:2], dtype=np.uint8)
    depths = [0] + [prop["depth"] for prop in spec["props"]]

    for index, prop in enumerate(spec["props"], 1):
        (x, y, x2, y2), inside, glass = foreground(paint, locator, encoded, prop)
        # Resolve any overlapping silhouettes in front-to-back order.
        view = classification[y:y2, x:x2]
        existing = np.asarray(depths)[view[:, :, 0]]
        inside &= existing <= prop["depth"]
        view[inside, 0] = index
        view[inside, 1] = np.where(glass[inside], 128, 0)
        view[inside, 3] = 255
        if "contact" in prop:
            mask = polygon(contacts.shape, prop["contact"])
            contacts[mask != 0] = index

    metadata = load_json(zone / "zone_meta.json")
    target = stage / zone_id
    target.mkdir(parents=True)
    if spec.get("signs"):
        paint_signs(spec, metadata["signLayer"], classification, target)

    values = np.asarray(depths)[classification[:, :, 0]]
    depth16 = classification.copy()
    depth16[:, :, 0] = values >> 8
    depth16[:, :, 2] = values & 255

    source = load_json(guide / "walkable-source.json")
    if metadata["projection"] != source["projection"] or metadata["worldBounds"] != source["worldBounds"]:
        raise ValueError(f"{zone_id}: paint guide and production projection differ")
    metadata["navGrid"] = contacts_to_nav(source, contacts)

    Image.fromarray(depth16).save(target / "depth16.png")
    Image.fromarray(classification).save(target / "foreground.png")
    Image.fromarray(contacts).convert("RGBA").save(target / "contacts.png")
    (target / "zone_meta.json").write_text(json.dumps(metadata, separators=(",", ":")) + "\n")
    reference = {
        "source": "Flat paint, perimeter segmentation and visible ground-contact outlines",
        "baseDigest": hashlib.sha256(paint_file.read_bytes()).hexdigest(),
        "props": [{"id": prop["id"], "depth": prop["depth"], "contact": "contact" in prop} for prop in spec["props"]],
        "floorChecks": spec["floorChecks"],
    }
    (target / "paint-reference.json").write_text(json.dumps(reference, indent=2) + "\n")
    cells = sum(source["navGrid"]["walkable"]) - sum(metadata["navGrid"]["walkable"])
    print(f"{zone_id}: {np.count_nonzero(classification[:, :, 3])} foreground pixels, {cells} additional occupied cells")
    return metadata


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="Publish regenerated masks and navigation in the worktree")
    mode.add_argument("--check", action="store_true", help="Compare regenerated data against checked-in assets")
    parser.add_argument("--output", type=Path, help="Write staged masks and navigation to this directory")
    args = parser.parse_args()
    if not (args.write or args.check or args.output):
        parser.error("choose --output for staging, --check for comparison or --write for publishing")
    cv2.setRNGSeed(7)
    cv2.setNumThreads(1)
    layouts = load_json(GUIDES / "layout.json")
    with tempfile.TemporaryDirectory() as tmp:
        stage = args.output or Path(tmp)
        for zone_id, spec in layouts.items():
            bake_zone(zone_id, spec, stage)
        for zone_id in layouts:
            fixture = FIXTURES / zone_id
            zone = ZONES / zone_id
            files = {
                fixture: ("foreground.png", "contacts.png", "paint-reference.json"),
                zone: ("depth16.png", "zone_meta.json")
                + ((load_json(zone / "zone_meta.json")["signLayer"]["file"],) if layouts[zone_id].get("signs") else ()),
            }
            for folder, names in files.items():
                if args.write:
                    folder.mkdir(parents=True, exist_ok=True)
                for name in names:
                    regenerated = stage / zone_id / name
                    target = folder / name
                    if args.write:
                        target.write_bytes(regenerated.read_bytes())
                    elif args.check:
                        if name.endswith(".png"):
                            matches = np.array_equal(np.asarray(Image.open(regenerated)), np.asarray(Image.open(target)))
                        else:
                            matches = load_json(regenerated) == load_json(target)
                        if not matches:
                            raise ValueError(f"{zone_id}: {name} differs from regenerated output")
        if args.check:
            print("Production masks, navigation and paint references match the regenerated data")


if __name__ == "__main__":
    main()
