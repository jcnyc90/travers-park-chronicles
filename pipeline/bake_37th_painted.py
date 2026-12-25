#!/usr/bin/env python3
"""
Painted 37th Ave Playable Preview Baker: web/assets/zones/z2_37th_preview/ (?review=37th)

Leaves pipeline/bake_37th_playable.mjs completely untouched. Runs it first to ensure
depth16.png, navGrid, plan.png, dialogue, and the exact 4928x2976 (96x48 / 83.1384)
graybox baseline are freshly generated, then projects the pixel-cleaned 2720x1530
Painted v1 3-layer Roof-Peel art (references/graybox/37th_ave_v1/) onto base.png
and 04_top_overlay_rgba.png with exact world-to-pixel alignment.
"""

import json
import os
import subprocess
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
REF_DIR = ROOT / "references" / "graybox" / "37th_ave_v1"
ZONE_DIR = ROOT / "web" / "assets" / "zones" / "z2_37th_preview"

# Overview graybox (2400x1440, tileW=32, tileH=16, originX=-320, originY=110)
GRAY_W = 2400.0
GRAY_H = 1440.0
GRAY_ORIGIN_X = -320.0
GRAY_ORIGIN_Y = 110.0

# Measured exact framing of 2720x1530 painted v1 vs 2400x1440 graybox (0px drift)
PAINT_W = 2720.0
PAINT_H = 1530.0
PAINT_GRAY_CROP_H = 1352.0


def premul_lanczos_crop(img: Image.Image, box: tuple, out_size: tuple, sharpen: bool = True) -> Image.Image:
    """Premultiplied-alpha Lanczos resize to prevent dark edge fringes on transparent cutouts."""
    arr = np.asarray(img.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3:4] / 255.0
    rgb_pm = np.clip(arr[:, :, :3] * alpha, 0, 255).astype(np.uint8)
    a_u8 = arr[:, :, 3].astype(np.uint8)

    rgb_im = Image.fromarray(rgb_pm, mode="RGB").resize(out_size, resample=Image.Resampling.LANCZOS, box=box)
    a_im = Image.fromarray(a_u8, mode="L").resize(out_size, resample=Image.Resampling.LANCZOS, box=box)

    rgb_out = np.asarray(rgb_im, dtype=np.float32)
    a_out = np.asarray(a_im, dtype=np.float32)
    a_norm = a_out[:, :, None] / 255.0

    # Un-premultiply safely where alpha > 0
    unpremul = np.zeros_like(rgb_out)
    mask = a_norm > (1.0 / 255.0)
    np.divide(rgb_out, np.where(mask, a_norm, 1.0), out=unpremul, where=mask)
    unpremul = np.clip(unpremul, 0, 255).astype(np.uint8)

    if sharpen:
        # Gentle unsharp mask on RGB only to keep hand-inked linework crisp after 2.65x upscale
        sharp_rgb = Image.fromarray(unpremul, mode="RGB").filter(
            ImageFilter.UnsharpMask(radius=1.1, percent=85, threshold=2)
        )
        unpremul = np.asarray(sharp_rgb, dtype=np.uint8)

    out = np.dstack([unpremul, np.clip(a_out, 0, 255).astype(np.uint8)])
    return Image.fromarray(out, mode="RGBA")


def main() -> None:
    # 1. Regenerate exact 96x48 graybox baseline (depth16, navGrid, plan, dialogue, bottom continuation)
    env = os.environ.copy()
    env["PATH"] = f"/opt/homebrew/bin:{env.get('PATH', '')}"
    subprocess.run(
        ["node", str(ROOT / "pipeline" / "bake_37th_playable.mjs")],
        cwd=str(ROOT),
        env=env,
        check=True,
    )

    meta_path = ZONE_DIR / "zone_meta.json"
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    scene_w = int(meta["sceneW"])
    scene_h = int(meta["sceneH"])
    proj = meta["projection"]

    scale_ratio = proj["tileW"] / 32.0  # exact 3.0
    assert abs(scale_ratio - 3.0) < 1e-6, f"Unexpected tileW scale: {scale_ratio}"
    origin_x = float(proj["originX"])
    origin_y = float(proj["originY"])

    # Playable pixel y where painted crop bottom (sy_g = 1352) lands:
    # sy_g = (sy_p - origin_y) / 3 + GRAY_ORIGIN_Y
    # => sy_p = (sy_g - GRAY_ORIGIN_Y) * 3 + origin_y
    paint_bottom_y = int(round((PAINT_GRAY_CROP_H - GRAY_ORIGIN_Y) * scale_ratio + origin_y))
    paint_bottom_y = min(scene_h, paint_bottom_y)

    # Exact floating-point source box in painted 2720x1530 coordinates for playable [0..scene_w, 0..paint_bottom_y]
    sx_g0 = (0.0 - origin_x) / scale_ratio + GRAY_ORIGIN_X
    sx_g1 = (scene_w - origin_x) / scale_ratio + GRAY_ORIGIN_X
    sy_g0 = (0.0 - origin_y) / scale_ratio + GRAY_ORIGIN_Y
    sy_g1 = (paint_bottom_y - origin_y) / scale_ratio + GRAY_ORIGIN_Y

    box = (
        sx_g0 * (PAINT_W / GRAY_W),
        sy_g0 * (PAINT_H / PAINT_GRAY_CROP_H),
        sx_g1 * (PAINT_W / GRAY_W),
        sy_g1 * (PAINT_H / PAINT_GRAY_CROP_H),
    )

    # 2. Load painted v1 layers
    painted_under = Image.open(REF_DIR / "painted_under_peel_v1.png").convert("RGBA")
    painted_top = Image.open(REF_DIR / "painted_top_overlay_rgba_v1.png").convert("RGBA")

    # 3. Project painted under-peel onto base.png (preserving graybox continuation below y=paint_bottom_y)
    base_gray = Image.open(ZONE_DIR / "base.png").convert("RGBA")
    under_crop = painted_under.convert("RGB").resize(
        (scene_w, paint_bottom_y), resample=Image.Resampling.LANCZOS, box=box
    ).filter(ImageFilter.UnsharpMask(radius=1.1, percent=85, threshold=2))

    base_arr = np.asarray(base_gray, dtype=np.uint8).copy()
    under_arr = np.asarray(under_crop, dtype=np.uint8)
    base_arr[:paint_bottom_y, :, :3] = under_arr
    base_arr[:paint_bottom_y, :, 3] = 255

    # Soft 10px vertical blend at seam y = paint_bottom_y - 10 .. paint_bottom_y into graybox continuation
    feather = 10
    if paint_bottom_y < scene_h:
        gray_ref = np.asarray(base_gray, dtype=np.float32)
        for i in range(feather):
            y = paint_bottom_y - feather + i
            t = (i + 1) / float(feather + 1)
            base_arr[y, :, :3] = np.clip(
                under_arr[y, :, :3].astype(np.float32) * (1.0 - t) + gray_ref[y, :, :3] * t,
                0, 255
            ).astype(np.uint8)

    Image.fromarray(base_arr, mode="RGBA").save(ZONE_DIR / "base.png", optimize=True)

    # 4. Project painted transparent top overlay onto 04_top_overlay_rgba.png
    top_gray = Image.open(ZONE_DIR / "04_top_overlay_rgba.png").convert("RGBA")
    top_crop = premul_lanczos_crop(painted_top, box=box, out_size=(scene_w, paint_bottom_y), sharpen=True)

    top_arr = np.asarray(top_gray, dtype=np.uint8).copy()
    top_crop_arr = np.asarray(top_crop, dtype=np.uint8)
    top_arr[:paint_bottom_y, :, :] = top_crop_arr

    if paint_bottom_y < scene_h:
        gray_top_ref = np.asarray(top_gray, dtype=np.float32)
        for i in range(feather):
            y = paint_bottom_y - feather + i
            t = (i + 1) / float(feather + 1)
            top_arr[y, :, :] = np.clip(
                top_crop_arr[y, :, :].astype(np.float32) * (1.0 - t) + gray_top_ref[y, :, :] * t,
                0, 255
            ).astype(np.uint8)

    Image.fromarray(top_arr, mode="RGBA").save(ZONE_DIR / "04_top_overlay_rgba.png", optimize=True)

    # 5. Update zone_meta.json labels (keep projection, depth16, navGrid, cameraDeadzone, topOverlay locked)
    meta["displayName"] = "37th Ave & 78th St · Painted v1 Roof-Peel Preview"
    if "street" in meta:
        meta["street"]["preview"] = "Painted v1 37th Ave · Live Roof-Peel halo & 40%–60% dead-zone camera"
    meta_path.write_text(json.dumps(meta) + "\n", encoding="utf-8")

    print(json.dumps({
        "ok": True,
        "zoneId": meta["zoneId"],
        "sceneW": scene_w,
        "sceneH": scene_h,
        "paintBottomY": paint_bottom_y,
        "sourceBoxPaintedPx": [round(v, 3) for v in box],
        "effectiveUpscale": {
            "x": round(scene_w / (box[2] - box[0]), 4),
            "y": round(paint_bottom_y / (box[3] - box[1]), 4),
        },
    }))


if __name__ == "__main__":
    main()
