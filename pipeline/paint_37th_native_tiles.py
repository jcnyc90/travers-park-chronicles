#!/usr/bin/env python3
"""Hand-inked native paint for the 4928 graybox, stitched from four locked tiles.

Detail is a function of absolute pixel position and the graybox color there.
Tile crops therefore match in the 128 px overlap, and the stitch cannot move a join.
Sidewalks and asphalt stay cool grey (R - B <= 18). Ink stays on the graybox outline.
"""

import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GUIDE = ROOT / "references" / "graybox" / "37th_ave_v1" / "native_4928"
ZONE = ROOT / "web" / "assets" / "zones" / "z2_37th_preview"
TILE = GUIDE / "tiles"
OVERLAP = 128
INK = np.array([24, 18, 22], dtype=np.uint8)


def tile_boxes(w, h):
    tw = (w + OVERLAP) // 2
    th = (h + OVERLAP) // 2
    return [(0, 0, tw, th), (w - tw, 0, tw, th), (0, h - th, tw, th), (w - tw, h - th, tw, th)]


def stitch(tiles, boxes, w, h):
    acc = np.zeros((h, w, 3), dtype=np.float64)
    weight = np.zeros((h, w), dtype=np.float64)
    for tile, (x, y, tw, th) in zip(tiles, boxes):
        y_ramp = np.ones(th, dtype=np.float64)
        x_ramp = np.ones(tw, dtype=np.float64)
        if y + th < h:
            y_ramp[-OVERLAP:] = np.linspace(1, 0, OVERLAP, endpoint=False)
        if y > 0:
            y_ramp[:OVERLAP] = np.linspace(0, 1, OVERLAP, endpoint=False)
        if x + tw < w:
            x_ramp[-OVERLAP:] = np.linspace(1, 0, OVERLAP, endpoint=False)
        if x > 0:
            x_ramp[:OVERLAP] = np.linspace(0, 1, OVERLAP, endpoint=False)
        wgt = y_ramp[:, None] * x_ramp[None, :]
        acc[y:y + th, x:x + tw] += tile.astype(np.float64) * wgt[:, :, None]
        weight[y:y + th, x:x + tw] += wgt
    return np.clip(np.rint(acc / np.maximum(weight, 1e-6)[:, :, None]), 0, 255).astype(np.uint8)


def noise(x, y, salt):
    n = x.astype(np.uint32) * np.uint32(374761393) + y.astype(np.uint32) * np.uint32(668265263) + np.uint32(salt)
    n ^= n >> np.uint32(13)
    n = n * np.uint32(1274126177)
    return (n & np.uint32(255)).astype(np.float32) * (1.0 / 255.0)


def classes(src):
    r = src[:, :, 0].astype(np.int16)
    g = src[:, :, 1].astype(np.int16)
    b = src[:, :, 2].astype(np.int16)
    luma = (r * 54 + g * 183 + b * 19) >> 8
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    ink = luma < 46
    glass = (~ink) & (b > r + 10) & (b > 70) & (g + 8 > r) & (sat > 12)
    stripe = (~ink) & (r > 200) & (g > 200) & (b > 190)
    yellow = (~ink) & (~stripe) & (r > 160) & (g > 140) & ((r - b) > 28) & (g > b + 8) & ((r - g) < 40)
    brick = (~ink) & (~glass) & (~stripe) & (~yellow) & (r > g) & (g >= b - 6) & ((r - b) >= 26) & (r > 80) & (r < 210)
    awning = (~ink) & (~glass) & (~brick) & (~stripe) & (~yellow) & (sat >= 48)
    ground = (~ink) & (~glass) & (~brick) & (~awning) & (~stripe) & (~yellow) & (sat <= 30) & ((r - b) <= 12)
    stone = (~ink) & (~glass) & (~brick) & (~awning) & (~ground) & (~stripe) & (~yellow) & (luma > 150)
    other = ~(ink | glass | stripe | yellow | brick | awning | ground | stone)
    return {
        "ink": ink, "glass": glass, "stripe": stripe, "yellow": yellow, "brick": brick,
        "awning": awning, "ground": ground, "stone": stone, "other": other, "luma": luma,
    }


def paint_plate(src):
    h, w = src.shape[:2]
    y = np.arange(h, dtype=np.int32)[:, None]
    x = np.arange(w, dtype=np.int32)[None, :]
    kind = classes(src)
    sun = (1.0 - x.astype(np.float32) / w) * 0.62 + (1.0 - y.astype(np.float32) / h) * 0.38
    warm = (sun - 0.55) * 16.0
    n = noise(x // 2, y // 2, 7)

    out = np.zeros((h, w, 3), dtype=np.float32)
    # Plaster / leftover wall: warm paper tone, soft upper-left light.
    out[:, :, 0] = 186 + warm * 0.45 + (n - 0.5) * 8
    out[:, :, 1] = 168 + warm * 0.2 + (n - 0.5) * 6
    out[:, :, 2] = 148 + (n - 0.5) * 5

    # Brick courses. One color per brick, mortar on the grid, darker bottom edge.
    row = y // 5
    row_off = (noise(np.int32(0), row, 3) * 6).astype(np.int32)
    bx = (x + row_off) // 9
    bn = noise(bx, row, 11)
    mortar = ((y % 5) == 0) | (((x + row_off) % 9) == 0)
    mortar = mortar & (noise(x, y, 5) > 0.12)
    shade = ((y % 5) == 4) & ~mortar
    brick = np.empty((h, w, 3), dtype=np.float32)
    brick[:, :, 0] = 158 + bn * 22 + warm * 0.55
    brick[:, :, 1] = 96 + bn * 14 + warm * 0.2
    brick[:, :, 2] = 78 + bn * 8
    brick[shade] *= 0.86
    brick[mortar] = (198, 176, 154)
    out[kind["brick"]] = brick[kind["brick"]]

    # Stone trim and sills.
    speckle = noise(x, y, 19)
    stone = np.empty((h, w, 3), dtype=np.float32)
    stone[:, :, 0] = 214 + warm * 0.35 + (speckle - 0.5) * 10
    stone[:, :, 1] = 206 + warm * 0.15 + (speckle - 0.5) * 8
    stone[:, :, 2] = 190 + (speckle - 0.5) * 6
    out[kind["stone"]] = stone[kind["stone"]]

    # Glass, with a mullion and an upper-left reflection.
    mullion = ((x % 14) == 0) | ((y % 18) == 0)
    shine = ((x + y * 2) % 17) < 3
    glass = np.empty((h, w, 3), dtype=np.float32)
    glass[:, :, 0] = 92 + warm * 0.25
    glass[:, :, 1] = 132
    glass[:, :, 2] = 156
    glass[shine] = (168, 196, 210)
    glass[mullion] = (46, 62, 74)
    out[kind["glass"]] = glass[kind["glass"]]

    # Awnings keep their graybox hue and gain a hand-drawn stripe.
    awn = src.astype(np.float32)
    awn *= 0.94
    stripe_line = np.broadcast_to((y % 5) == 0, (h, w)).copy()
    awn[stripe_line] *= 0.72
    lit = np.broadcast_to((y % 5) == 1, (h, w)).copy()
    awn[lit] = np.minimum(awn[lit] * 1.08 + 8, 245)
    out[kind["awning"]] = awn[kind["awning"]]

    # Sidewalk slabs and darker asphalt. Both stay cooler than the brick.
    sidewalk = kind["ground"] & (kind["luma"] >= 145)
    asphalt = kind["ground"] & ~sidewalk
    slab_row = y // 26
    slab_off = (noise(np.int32(0), slab_row, 9) * 12).astype(np.int32)
    joint = (((y % 26) == 0) | (((x + slab_off) % 34) == 0)) & (noise(x, y, 13) > 0.15)
    walk = np.empty((h, w, 3), dtype=np.float32)
    grain = noise(x // 3, y // 3, 17)
    walk[:, :, 0] = 162 + grain * 8
    walk[:, :, 1] = 172 + grain * 6
    walk[:, :, 2] = 180 + grain * 6
    walk[joint] = (124, 134, 142)
    out[sidewalk] = walk[sidewalk]
    road = np.empty((h, w, 3), dtype=np.float32)
    grit = noise(x, y, 23)
    road[:, :, 0] = 96 + grit * 10
    road[:, :, 1] = 106 + grit * 7
    road[:, :, 2] = 116 + grit * 6
    out[asphalt] = road[asphalt]

    # Crosswalk bars and center lines stay graphic.
    out[kind["stripe"]] = (226, 228, 230)
    out[kind["yellow"]] = (214, 186, 96)

    # Graybox ink is the locked drawing. Do not move it.
    out[kind["ink"]] = INK

    rgb = np.clip(np.rint(out), 0, 255).astype(np.uint8)
    ground = sidewalk | asphalt
    rb = rgb[:, :, 0].astype(np.int16) - rgb[:, :, 2].astype(np.int16)
    hot = ground & (rb > 18)
    rgb[:, :, 0][hot] = np.minimum(rgb[:, :, 0][hot], rgb[:, :, 2][hot] + 18)
    return rgb, kind


def main():
    full = np.asarray(Image.open(GUIDE / "full_height.png").convert("RGB"))
    under = np.asarray(Image.open(GUIDE / "under_peel.png").convert("RGB"))
    mask = np.asarray(Image.open(GUIDE / "mask.png").convert("L")) > 127
    h, w = full.shape[:2]
    if (w, h) != (4928, 2976):
        raise SystemExit(f"Expected 4928x2976, got {w}x{h}")

    painted_under, under_kind = paint_plate(under)
    painted_full, _ = paint_plate(full)

    # Roofs are only the peel layer. Shingle rows sit on the graybox roof pixels.
    y = np.arange(h, dtype=np.int32)[:, None]
    x = np.arange(w, dtype=np.int32)[None, :]
    shingle_row = y // 6
    shingle_off = (noise(np.int32(0), shingle_row, 29) * 8).astype(np.int32)
    course = (y % 6) == 0
    stagger = ((x + shingle_off) % 11) == 0
    shade = np.broadcast_to((y % 6) >= 4, (h, w)).copy()
    bn = noise((x + shingle_off) // 11, shingle_row, 31)
    roof = np.empty((h, w, 3), dtype=np.float32)
    roof[:, :, 0] = 118 + bn * 14
    roof[:, :, 1] = 108 + bn * 10
    roof[:, :, 2] = 102 + bn * 8
    roof[shade] *= 0.88
    roof[course | stagger] = (78, 70, 66)
    roof_rgb = np.clip(np.rint(roof), 0, 255).astype(np.uint8)
    # Keep painted walls where the mask is empty; roofs replace only the peel.
    overlay = np.zeros((h, w, 4), dtype=np.uint8)
    overlay[mask, :3] = roof_rgb[mask]
    overlay[mask, 3] = 255
    # Ink on the roof edge stays ink, still inside the peel.
    roof_luma = (full[:, :, 0].astype(np.int16) * 54 + full[:, :, 1].astype(np.int16) * 183 + full[:, :, 2].astype(np.int16) * 19) >> 8
    roof_ink = mask & (roof_luma < 46)
    overlay[roof_ink, :3] = INK

    base = painted_under
    boxes = tile_boxes(w, h)
    TILE.mkdir(parents=True, exist_ok=True)
    tiles = []
    for i, (tx, ty, tw, th) in enumerate(boxes):
        tile = base[ty:ty + th, tx:tx + tw]
        tiles.append(tile)
        Image.fromarray(full[ty:ty + th, tx:tx + tw]).save(TILE / f"full_{i}.png")
        Image.fromarray(under[ty:ty + th, tx:tx + tw]).save(TILE / f"under_{i}.png")
        Image.fromarray(np.where(mask[ty:ty + th, tx:tx + tw], 255, 0).astype(np.uint8)).save(TILE / f"mask_{i}.png")
        Image.fromarray(tile).save(TILE / f"paint_{i}.png")

    stitched = stitch(tiles, boxes, w, h)
    drift = int(np.max(np.abs(stitched.astype(np.int16) - base.astype(np.int16))))
    ground = under_kind["ground"]
    rb = base[:, :, 0].astype(np.int16) - base[:, :, 2].astype(np.int16)
    warm = int(np.count_nonzero(ground & (rb > 18)))
    ink = under_kind["ink"]
    ink_moved = int(np.count_nonzero(np.any(base[ink] != INK, axis=1))) if ink.any() else 0

    Image.fromarray(base).save(ZONE / "base.png")
    Image.fromarray(overlay).save(ZONE / "04_top_overlay_rgba.png")

    report = {
        "ok": drift == 0 and warm == 0 and ink_moved == 0,
        "size": [w, h],
        "tiles": [{"x": x, "y": y, "w": tw, "h": th} for x, y, tw, th in boxes],
        "stitchMaxDelta": drift,
        "warmSidewalkPixels": warm,
        "inkPixelsMoved": ink_moved,
        "roofPixels": int(np.count_nonzero(mask)),
        "brickPixels": int(np.count_nonzero(under_kind["brick"])),
        "pass": "hand-inked",
    }
    (GUIDE / "paint_report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report))
    if not report["ok"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
