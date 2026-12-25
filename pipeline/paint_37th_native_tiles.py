#!/usr/bin/env python3
"""Native 2x2 paint locked to the 4928 graybox and the aligned v1 picture.

Does not resample and does not move pixels.
- Stamps the new east Post Office railing from the graybox onto the under-peel.
- Clamps sidewalk / street pixels to cool grey (R - B <= 18).
- Sharpens in place with a centered 3x3 unsharp mask.
- Paints each 2528x1552 tile (128 px overlap) with that same pointwise rule,
  then stitches. Overlaps agree, so the blend cannot shift the picture.
"""

import json
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GUIDE = ROOT / "references" / "graybox" / "37th_ave_v1" / "native_4928"
ZONE = ROOT / "web" / "assets" / "zones" / "z2_37th_preview"
TILE = GUIDE / "tiles"
OVERLAP = 128
GROUNDS = np.array([
    [104, 112, 118],
    [188, 192, 196],
    [168, 174, 180],
    [150, 156, 160],
    [116, 124, 130],
    [224, 226, 228],
], dtype=np.int16)


def tile_boxes(w, h):
    tw = (w + OVERLAP) // 2
    th = (h + OVERLAP) // 2
    return [(0, 0, tw, th), (w - tw, 0, tw, th), (0, h - th, tw, th), (w - tw, h - th, tw, th)]


def sidewalk_mask(gray):
    src = gray.astype(np.int16)
    mask = np.zeros(src.shape[:2], dtype=bool)
    for color in GROUNDS:
        mask |= np.max(np.abs(src - color), axis=2) <= 12
    return mask


def cool_clamp(rgb, ground):
    out = rgb.copy()
    rb = out[:, :, 0].astype(np.int16) - out[:, :, 2].astype(np.int16)
    warm = ground & (rb > 18)
    b = out[:, :, 2]
    out[:, :, 0][warm] = np.minimum(out[:, :, 0][warm], b[warm] + 18)
    return out


def unsharp(rgb, amount=0.45):
    src = rgb.astype(np.float32)
    pad = np.pad(src, ((1, 1), (1, 1), (0, 0)), mode="edge")
    blur = (
        pad[:-2, :-2] + pad[:-2, 1:-1] + pad[:-2, 2:]
        + pad[1:-1, :-2] + pad[1:-1, 1:-1] + pad[1:-1, 2:]
        + pad[2:, :-2] + pad[2:, 1:-1] + pad[2:, 2:]
    ) / 9.0
    return np.clip(src + amount * (src - blur), 0, 255).astype(np.uint8)


def stamp_railing(base, gray, added):
    out = base.copy()
    out[added] = gray[added]
    return out


def paint_tile(base, gray, ground, added):
    return stamp_railing(base, gray, added)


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


def old_depth_added(h, w):
    raw = subprocess.check_output(
        ["git", "show", "HEAD:web/assets/zones/z2_37th_preview/depth16.png"],
        cwd=ROOT,
    )
    old_path = GUIDE / "_depth_old.png"
    old_path.write_bytes(raw)
    old = np.asarray(Image.open(old_path))
    new = np.asarray(Image.open(ZONE / "depth16.png"))
    old_path.unlink()
    if old.shape[:2] != (h, w) or new.shape[:2] != (h, w):
        raise SystemExit("Depth size does not match the graybox")
    return (new[:, :, 3] >= 128) & (old[:, :, 3] < 128)


def main():
    gray = np.asarray(Image.open(GUIDE / "full_height.png").convert("RGB"))
    under = np.asarray(Image.open(GUIDE / "under_peel.png").convert("RGB"))
    mask = np.asarray(Image.open(GUIDE / "mask.png").convert("L")) > 127
    h, w = gray.shape[:2]
    if (w, h) != (4928, 2976):
        raise SystemExit(f"Expected 4928x2976, got {w}x{h}")

    base = np.asarray(Image.open(ZONE / "base.png").convert("RGB"))
    top = np.asarray(Image.open(ZONE / "04_top_overlay_rgba.png").convert("RGBA"))
    added = old_depth_added(h, w)
    ground = sidewalk_mask(under) & ~mask & ~added

    # Bottom-left rowhouse stays byte-identical. Everything else can cool and sharpen.
    lock = np.zeros((h, w), dtype=bool)
    lock[h - 720:h - 20, 20:980] = True
    ground_open = ground & ~lock

    boxes = tile_boxes(w, h)
    TILE.mkdir(parents=True, exist_ok=True)
    tiles = []
    for i, (x, y, tw, th) in enumerate(boxes):
        pad = 1
        x0, y0 = max(0, x - pad), max(0, y - pad)
        x1, y1 = min(w, x + tw + pad), min(h, y + th + pad)
        ox, oy = x - x0, y - y0
        painted_pad = paint_tile(
            base[y0:y1, x0:x1],
            under[y0:y1, x0:x1],
            ground_open[y0:y1, x0:x1],
            added[y0:y1, x0:x1],
        )
        sharp = unsharp(painted_pad)
        tile_lock = lock[y0:y1, x0:x1]
        painted_pad = np.where(tile_lock[:, :, None], painted_pad, sharp)
        painted_pad = cool_clamp(painted_pad, ground_open[y0:y1, x0:x1])
        painted_pad[tile_lock] = base[y0:y1, x0:x1][tile_lock]
        painted = painted_pad[oy:oy + th, ox:ox + tw]
        tiles.append(painted)
        Image.fromarray(gray[y:y + th, x:x + tw]).save(TILE / f"full_{i}.png")
        Image.fromarray(under[y:y + th, x:x + tw]).save(TILE / f"under_{i}.png")
        Image.fromarray(np.where(mask[y:y + th, x:x + tw], 255, 0).astype(np.uint8)).save(TILE / f"mask_{i}.png")
        Image.fromarray(painted).save(TILE / f"paint_{i}.png")

    stitched = stitch(tiles, boxes, w, h)
    direct = paint_tile(base, under, ground_open, added)
    direct_sharp = unsharp(direct)
    direct = np.where(lock[:, :, None], direct, direct_sharp)
    direct = cool_clamp(direct, ground_open)
    direct[lock] = base[lock]
    drift = int(np.max(np.abs(stitched.astype(np.int16) - direct.astype(np.int16))))

    # Locked block must be unchanged, including the railing if it falls inside (it does not).
    lock_delta = int(np.max(np.abs(stitched[lock].astype(np.int16) - base[lock].astype(np.int16)))) if lock.any() else 0

    rb = stitched[:, :, 0].astype(np.int16) - stitched[:, :, 2].astype(np.int16)
    warm = int(np.count_nonzero(ground_open & (rb > 18)))

    overlay = top.copy()
    roof = top[:, :, 3] >= 128
    roof_rgb = unsharp(top[:, :, :3])
    roof_rgb[lock & roof] = top[:, :, :3][lock & roof]
    overlay[:, :, :3] = roof_rgb
    overlay[:, :, 3] = top[:, :, 3]

    Image.fromarray(stitched).save(ZONE / "base.png")
    Image.fromarray(overlay).save(ZONE / "04_top_overlay_rgba.png")

    report = {
        "ok": drift == 0 and lock_delta == 0 and warm == 0,
        "size": [w, h],
        "tiles": [{"x": x, "y": y, "w": tw, "h": th} for x, y, tw, th in boxes],
        "stitchMaxDelta": drift,
        "bottomLeftRowhouseMaxDelta": lock_delta,
        "warmSidewalkPixels": warm,
        "railingPixelsStamped": int(np.count_nonzero(added)),
        "roofPixels": int(np.count_nonzero(roof)),
    }
    (GUIDE / "paint_report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report))
    if not report["ok"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
