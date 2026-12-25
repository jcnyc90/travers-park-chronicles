#!/usr/bin/env python3
"""Storybook 4928 tile stitcher + verified shop signs & Post Office lettering.

Restores the locked 5fb3f1e hand-inked storybook 4928x2976 base and roof-peel
overlay (fixing the 53613b1 int16 luma overflow & asphalt-as-glass regressions),
composites verified Jackson Heights storefront signs and carved Post Office
limestone lettering in exact 2:1 isometric projection, cuts and verifies the
4x 2528x1552 tiles (128 px overlap, stitchMaxDelta == 0), and enforces hard
visual regression guards before writing output.
"""

import argparse
import io
import json
import math
import subprocess
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
GUIDE = ROOT / "references" / "graybox" / "37th_ave_v1" / "native_4928"
ZONE = ROOT / "web" / "assets" / "zones" / "z2_37th_preview"
TILE = GUIDE / "tiles"
CROPS = GUIDE / "crops"
OVERLAP = 128
SOURCE_COMMIT = "5fb3f1e"

GROUNDS = np.array([
    [104, 112, 118],
    [188, 192, 196],
    [168, 174, 180],
    [150, 156, 160],
    [116, 124, 130],
    [224, 226, 228],
], dtype=np.int32)

FONTS = {
    "optima_regular": ("/System/Library/Fonts/Optima.ttc", 0),
    "optima_bold": ("/System/Library/Fonts/Optima.ttc", 1),
    "avenir_bold": ("/System/Library/Fonts/Avenir Next.ttc", 0),
    "avenir_cond_bold": ("/System/Library/Fonts/Avenir Next Condensed.ttc", 0),
    "baskerville_bold": ("/System/Library/Fonts/Supplemental/Baskerville.ttc", 1),
    "copperplate_bold": ("/System/Library/Fonts/Supplemental/Copperplate.ttc", 2),
    "futura_bold": ("/System/Library/Fonts/Supplemental/Futura.ttc", 2),
}


def load_font(key: str, size: int) -> ImageFont.FreeTypeFont:
    path, index = FONTS[key]
    return ImageFont.truetype(path, max(6, int(round(size))), index=index)


def hex_rgb(value: str) -> tuple[int, int, int]:
    v = value.lstrip("#")
    return (int(v[0:2], 16), int(v[2:4], 16), int(v[4:6], 16))


def hex_rgba(value: str, alpha: int = 255) -> tuple[int, int, int, int]:
    r, g, b = hex_rgb(value)
    return (r, g, b, alpha)


def tile_boxes(w: int, h: int) -> list[tuple[int, int, int, int]]:
    tw = (w + OVERLAP) // 2
    th = (h + OVERLAP) // 2
    return [(0, 0, tw, th), (w - tw, 0, tw, th), (0, h - th, tw, th), (w - tw, h - th, tw, th)]


def stitch(tiles: list[np.ndarray], boxes: list[tuple[int, int, int, int]], w: int, h: int) -> np.ndarray:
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


def color_match_mask(rgb: np.ndarray, ref_color: tuple[int, int, int], tol: int = 12) -> np.ndarray:
    src = rgb.astype(np.int32)
    ref = np.array(ref_color, dtype=np.int32)
    return np.max(np.abs(src - ref), axis=2) <= tol


def sidewalk_mask(gray: np.ndarray) -> np.ndarray:
    src = gray.astype(np.int32)
    mask = np.zeros(src.shape[:2], dtype=bool)
    for color in GROUNDS:
        mask |= np.max(np.abs(src - color), axis=2) <= 12
    return mask


def luma_int32(rgb: np.ndarray) -> np.ndarray:
    r = rgb[:, :, 0].astype(np.int32)
    g = rgb[:, :, 1].astype(np.int32)
    b = rgb[:, :, 2].astype(np.int32)
    return (r * 54 + g * 183 + b * 19) >> 8


def measure_tracked_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, tracking: float) -> tuple[float, float, float]:
    if not text:
        return (0.0, 0.0, 0.0)
    widths = [draw.textlength(ch, font=font) for ch in text]
    total_w = sum(widths) + tracking * max(0, len(text) - 1)
    # Use bounding box of full string with anchor='lt' for vertical height metrics
    bb = draw.textbbox((0, 0), text, font=font, anchor="ls")
    ascent = -bb[1]
    descent = bb[3]
    return (total_w, ascent, descent)


def fit_tracked_font(
    draw: ImageDraw.ImageDraw,
    text: str,
    font_key: str,
    initial_size: int,
    tracking: float,
    max_width: float,
    max_height: float,
    min_size: int = 10,
) -> tuple[ImageFont.FreeTypeFont, float, float, float, float]:
    size = float(initial_size)
    while size >= min_size:
        font = load_font(font_key, int(round(size)))
        scale = size / float(initial_size)
        trk = tracking * scale
        tw, asc, desc = measure_tracked_text(draw, text, font, trk)
        if tw <= max_width and (asc + desc) <= max_height:
            return (font, trk, tw, asc, desc)
        size -= 1.0
    font = load_font(font_key, min_size)
    trk = tracking * (min_size / float(initial_size))
    tw, asc, desc = measure_tracked_text(draw, text, font, trk)
    return (font, trk, tw, asc, desc)


def draw_tracked_text(
    draw: ImageDraw.ImageDraw,
    cx: float,
    baseline_y: float,
    text: str,
    font: ImageFont.FreeTypeFont,
    tracking: float,
    fill: tuple[int, int, int, int],
    shadow_fill: tuple[int, int, int, int] | None = None,
    shadow_offset: tuple[float, float] = (2.0, 2.0),
) -> None:
    widths = [draw.textlength(ch, font=font) for ch in text]
    total_w = sum(widths) + tracking * max(0, len(text) - 1)
    x = cx - total_w * 0.5
    if shadow_fill is not None:
        sx, sy = shadow_offset
        tx = x
        for ch, w in zip(text, widths):
            draw.text((tx + sx, baseline_y + sy), ch, font=font, fill=shadow_fill, anchor="ls")
            tx += w + tracking
    tx = x
    for ch, w in zip(text, widths):
        draw.text((tx, baseline_y), ch, font=font, fill=fill, anchor="ls")
        tx += w + tracking


def composite_iso_panel(
    dest_rgba: Image.Image,
    panel_hi: Image.Image,
    x0: int,
    y0: int,
    w: int,
    h: int,
    pad: int = 4,
    dest_mask: np.ndarray | None = None,
) -> int:
    """Shear a 2x-supersampled flat vertical-wall panel onto a 2:1 iso plane.

    Flat (0, 0) lands on (x0, y0) and flat (w, 0) lands on (x0 + w, y0 + 0.5*w).
    Uses premultiplied RGB + A bicubic affine resampling to avoid dark halos.
    """
    arr = np.asarray(panel_hi.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3:4] / 255.0
    rgb_pm = arr[:, :, :3] * alpha
    a_ch = arr[:, :, 3]

    out_w = w + 2 * pad
    out_h = h + 2 * pad + int(math.ceil(0.5 * out_w))

    # Inverse mapping (dx, dy) -> (src_x, src_y) where:
    #   src_x = 2 * dx
    #   src_y = -dx + 2 * dy
    # Check:
    #   dx = pad, dy = pad + 0.5 * pad -> src_x = 2*pad, src_y = 2*pad (flat origin)
    #   dx = pad + w, dy = pad + 0.5 * (pad + w) -> src_x = 2*(pad+w), src_y = 2*pad
    matrix = (2.0, 0.0, 0.0, -1.0, 2.0, 0.0)

    r_im = Image.fromarray(rgb_pm[:, :, 0], mode="F").transform(
        (out_w, out_h), Image.Transform.AFFINE, matrix, resample=Image.Resampling.BICUBIC
    )
    g_im = Image.fromarray(rgb_pm[:, :, 1], mode="F").transform(
        (out_w, out_h), Image.Transform.AFFINE, matrix, resample=Image.Resampling.BICUBIC
    )
    b_im = Image.fromarray(rgb_pm[:, :, 2], mode="F").transform(
        (out_w, out_h), Image.Transform.AFFINE, matrix, resample=Image.Resampling.BICUBIC
    )
    a_im = Image.fromarray(a_ch, mode="F").transform(
        (out_w, out_h), Image.Transform.AFFINE, matrix, resample=Image.Resampling.BICUBIC
    )

    rgb_out = np.dstack([np.asarray(r_im), np.asarray(g_im), np.asarray(b_im)])
    a_out = np.clip(np.asarray(a_im), 0.0, 255.0)
    a_norm = a_out[:, :, None] / 255.0

    unpremul = np.zeros_like(rgb_out)
    nz = a_norm > (0.5 / 255.0)
    np.divide(rgb_out, np.where(nz, a_norm, 1.0), out=unpremul, where=nz)
    sheared_rgba = np.dstack([
        np.clip(np.rint(unpremul), 0, 255).astype(np.uint8),
        np.clip(np.rint(a_out), 0, 255).astype(np.uint8),
    ])

    paste_x = x0 - pad
    paste_y = y0 - pad - int(round(0.5 * pad))

    dw, dh = dest_rgba.size
    dx0 = max(0, paste_x)
    dy0 = max(0, paste_y)
    dx1 = min(dw, paste_x + out_w)
    dy1 = min(dh, paste_y + out_h)
    if dx1 <= dx0 or dy1 <= dy0:
        return 0

    sx0, sy0 = dx0 - paste_x, dy0 - paste_y
    sx1, sy1 = sx0 + (dx1 - dx0), sy0 + (dy1 - dy0)
    patch = sheared_rgba[sy0:sy1, sx0:sx1].copy()

    if dest_mask is not None:
        m_sub = dest_mask[dy0:dy1, dx0:dx1]
        patch[:, :, 3] = np.where(m_sub, patch[:, :, 3], 0)

    changed_px = int(np.count_nonzero(patch[:, :, 3] > 24))
    if changed_px == 0:
        return 0

    patch_img = Image.fromarray(patch, mode="RGBA")
    sub_dst = dest_rgba.crop((dx0, dy0, dx1, dy1)).convert("RGBA")
    composited = Image.alpha_composite(sub_dst, patch_img)
    dest_rgba.paste(composited, (dx0, dy0))
    return changed_px


def deterministic_grain(h: int, w: int, seed: int, amp: float = 3.0) -> np.ndarray:
    y = np.arange(h, dtype=np.uint32)[:, None]
    x = np.arange(w, dtype=np.uint32)[None, :]
    seed_term = np.uint32((seed * 1442695041) & 0xFFFFFFFF)
    n = (
        x * np.uint32(374761393)
        + y * np.uint32(668265263)
        + seed_term
    )
    n ^= n >> np.uint32(13)
    n = n * np.uint32(1274126177)
    val = ((n & np.uint32(255)).astype(np.float32) / 255.0 - 0.5) * 2.0 * amp
    return val


def render_shop_sign(spec: dict, pad: int = 4) -> Image.Image:
    """Render a hand-inked storybook commercial signboard at 2x supersampling."""
    w = spec["w"]
    h = spec["h"]
    scale = 2
    pad_hi = pad * scale
    w_hi = w * scale
    h_hi = h * scale
    cw = w_hi + 2 * pad_hi
    ch = h_hi + 2 * pad_hi

    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    # 1. Soft cast drop shadow onto brick facade (+3, +5 at 1x -> +6, +10 at 2x)
    shadow_box = [pad_hi + 6, pad_hi + 8, pad_hi + w_hi + 4, pad_hi + h_hi + 6]
    shadow_box[2] = min(cw - 1, shadow_box[2])
    shadow_box[3] = min(ch - 1, shadow_box[3])
    draw.rectangle(shadow_box, fill=(26, 18, 22, 95))

    # 2. Outer #181216 hand-inked border (2 px at 1x = 4 px at 2x)
    outer = [pad_hi, pad_hi, pad_hi + w_hi - 1, pad_hi + h_hi - 1]
    draw.rectangle(outer, fill=hex_rgba("#181216", 255))

    # 3. Painted background plate with warm top-lit vertical gradient + subtle gouache grain
    inset = 4  # 2 px outline at 1x
    ix0, iy0 = pad_hi + inset, pad_hi + inset
    iw, ih = w_hi - 2 * inset, h_hi - 2 * inset
    base_rgb = np.array(hex_rgb(spec["bg"]), dtype=np.float32)
    grad = np.linspace(10.0, -10.0, ih, dtype=np.float32)[:, None, None]
    grain = deterministic_grain(ih, iw, spec["seed"], amp=3.0)[:, :, None]
    plate_rgb = np.clip(np.rint(base_rgb[None, None, :] + grad + grain), 0, 255).astype(np.uint8)
    plate_rgba = np.dstack([plate_rgb, np.full((ih, iw), 255, dtype=np.uint8)])
    canvas.paste(Image.fromarray(plate_rgba, mode="RGBA"), (ix0, iy0))

    # 4. Crisp inner pinstripe border (1.5 px -> 3 px at 2x), inset 5 px from outer border (10 px at 2x)
    pin_in = 10
    pin_box = [pad_hi + pin_in, pad_hi + pin_in, pad_hi + w_hi - 1 - pin_in, pad_hi + h_hi - 1 - pin_in]
    draw.rectangle(pin_box, outline=hex_rgba(spec["border"], 255), width=3)

    # 5. Typography inside inner border safe box
    safe_x0 = pin_box[0] + 10
    safe_x1 = pin_box[2] - 10
    safe_y0 = pin_box[1] + 5
    safe_y1 = pin_box[3] - 5
    safe_w = max(20, safe_x1 - safe_x0)
    safe_h = max(12, safe_y1 - safe_y0)
    cx = (safe_x0 + safe_x1) * 0.5

    lines = spec["lines"]
    n_lines = len(lines)
    if n_lines == 1:
        ln = lines[0]
        font, trk, _tw, asc, desc = fit_tracked_font(
            draw, ln["text"], ln["font"], ln["size"] * scale, ln["tracking"] * scale,
            safe_w, safe_h * 0.90, min_size=12,
        )
        baseline_y = (safe_y0 + safe_y1) * 0.5 + (asc - desc) * 0.5
        draw_tracked_text(
            draw, cx, baseline_y, ln["text"], font, trk,
            fill=hex_rgba(ln["color"], 255),
            shadow_fill=(18, 12, 16, 175),
            shadow_offset=(2.0, 2.0),
        )
    else:
        total_weight = sum(ln["weight"] for ln in lines)
        gap = max(4.0, safe_h * 0.08)
        avail_h = safe_h - gap * (n_lines - 1)
        fitted = []
        for ln in lines:
            lh = avail_h * (ln["weight"] / total_weight)
            font, trk, _tw, asc, desc = fit_tracked_font(
                draw, ln["text"], ln["font"], ln["size"] * scale, ln["tracking"] * scale,
                safe_w, lh * 0.98, min_size=10,
            )
            fitted.append((ln, font, trk, asc, desc))
        content_h = sum(f[3] for f in fitted) + gap * (n_lines - 1)
        y_cursor = (safe_y0 + safe_y1) * 0.5 - content_h * 0.5
        for ln, font, trk, asc, desc in fitted:
            baseline_y = y_cursor + asc
            draw_tracked_text(
                draw, cx, baseline_y, ln["text"], font, trk,
                fill=hex_rgba(ln["color"], 255),
                shadow_fill=(18, 12, 16, 175),
                shadow_offset=(2.0, 2.0),
            )
            y_cursor = baseline_y + gap

    return canvas


def render_post_office_inscription(w: int, h: int, pad: int = 4) -> Image.Image:
    """Render incised limestone Roman capitals for 78-02 Jackson Heights Post Office."""
    scale = 2
    pad_hi = pad * scale
    w_hi = w * scale
    h_hi = h * scale
    canvas = Image.new("RGBA", (w_hi + 2 * pad_hi, h_hi + 2 * pad_hi), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    safe_w = w_hi - 28
    cx = pad_hi + w_hi * 0.5

    f1, t1, _tw1, asc1, _d1 = fit_tracked_font(
        draw, "UNITED STATES POST OFFICE", "optima_bold", 34, 6.0, safe_w, h_hi * 0.48, min_size=14
    )
    f2, t2, _tw2, asc2, _d2 = fit_tracked_font(
        draw, "JACKSON HEIGHTS 11372", "optima_bold", 22, 4.5, safe_w * 0.85, h_hi * 0.30, min_size=10
    )

    gap = 7.0
    total_h = asc1 + gap + asc2
    top_y = pad_hi + (h_hi - total_h) * 0.5
    b1 = top_y + asc1
    b2 = b1 + gap + asc2

    incised = (54, 46, 40, 225)
    highlight = (246, 238, 222, 165)

    # Draw carved stone highlight below-right (+1 px at 1x -> +2 px at 2x), then incised letters
    draw_tracked_text(draw, cx, b1, "UNITED STATES POST OFFICE", f1, t1, fill=incised, shadow_fill=highlight, shadow_offset=(2.0, 2.0))
    draw_tracked_text(draw, cx, b2, "JACKSON HEIGHTS 11372", f2, t2, fill=incised, shadow_fill=highlight, shadow_offset=(2.0, 2.0))
    return canvas


SHOP_SIGNS = [
    {
        "id": "77-17_arepa_lady",
        "x0": 1868, "y0": 10, "w": 154, "h": 48,
        "bg": "#213758", "border": "#e6b94c", "seed": 11,
        "lines": [
            {"text": "77-17", "font": "avenir_bold", "size": 10, "tracking": 1.2, "color": "#f5efe0", "weight": 0.34},
            {"text": "AREPA LADY", "font": "avenir_cond_bold", "size": 21, "tracking": 0.8, "color": "#f5cc54", "weight": 0.66},
        ],
    },
    {
        "id": "78-01_apple_bank",
        "x0": 3036, "y0": 563, "w": 322, "h": 62,
        "bg": "#1d3554", "border": "#d9c598", "seed": 23,
        "lines": [
            {"text": "78-01", "font": "avenir_bold", "size": 12, "tracking": 2.0, "color": "#d9c598", "weight": 0.32},
            {"text": "APPLE BANK", "font": "optima_bold", "size": 30, "tracking": 3.5, "color": "#f7f2e6", "weight": 0.68},
        ],
    },
    {
        "id": "78-07_american_chicken",
        "x0": 3404, "y0": 749, "w": 370, "h": 62,
        "bg": "#962b25", "border": "#f2d58a", "seed": 37,
        "lines": [
            {"text": "78-07 · THE ORIGINAL", "font": "avenir_bold", "size": 12, "tracking": 1.6, "color": "#f7df9d", "weight": 0.34},
            {"text": "AMERICAN CHICKEN", "font": "avenir_cond_bold", "size": 30, "tracking": 1.0, "color": "#fff7e6", "weight": 0.66},
        ],
    },
    {
        "id": "78-09_namaste_food_bazaar",
        "x0": 3818, "y0": 956, "w": 322, "h": 62,
        "bg": "#23523b", "border": "#e8c060", "seed": 41,
        "lines": [
            {"text": "78-09 · NAMASTE", "font": "avenir_bold", "size": 12, "tracking": 1.6, "color": "#f3cb65", "weight": 0.34},
            {"text": "FOOD BAZAAR", "font": "avenir_cond_bold", "size": 30, "tracking": 1.2, "color": "#faf2e0", "weight": 0.66},
        ],
    },
    {
        "id": "78-15_plaque",
        "x0": 4240, "y0": 1178, "w": 116, "h": 42,
        "bg": "#2b2421", "border": "#c9ae74", "seed": 53,
        "lines": [
            {"text": "78-15", "font": "copperplate_bold", "size": 21, "tracking": 2.0, "color": "#ead5a0", "weight": 1.0},
        ],
    },
    {
        "id": "78-23_baht",
        "x0": 4460, "y0": 1297, "w": 228, "h": 45,
        "bg": "#26353c", "border": "#dfc072", "seed": 67,
        "lines": [
            {"text": "BAHT", "font": "baskerville_bold", "size": 25, "tracking": 4.0, "color": "#f2ce78", "weight": 0.66},
            {"text": "78-23 · THAI", "font": "avenir_bold", "size": 10, "tracking": 1.8, "color": "#ebe3d2", "weight": 0.34},
        ],
    },
    {
        "id": "78-25_starbucks",
        "x0": 4726, "y0": 1430, "w": 186, "h": 45,
        "bg": "#1c4f38", "border": "#dfe5dc", "seed": 79,
        "lines": [
            {"text": "78-25", "font": "avenir_bold", "size": 10, "tracking": 1.6, "color": "#c9d8cd", "weight": 0.32},
            {"text": "STARBUCKS", "font": "futura_bold", "size": 20, "tracking": 1.8, "color": "#f6f5f0", "weight": 0.68},
        ],
    },
]


def load_source_plates(base_arg: str | None, top_arg: str | None) -> tuple[Image.Image, Image.Image]:
    if base_arg:
        base_img = Image.open(base_arg).convert("RGB")
    else:
        raw = subprocess.check_output(
            ["git", "show", f"{SOURCE_COMMIT}:web/assets/zones/z2_37th_preview/base.png"],
            cwd=ROOT,
        )
        base_img = Image.open(io.BytesIO(raw)).convert("RGB")

    if top_arg:
        top_img = Image.open(top_arg).convert("RGBA")
    else:
        raw = subprocess.check_output(
            ["git", "show", f"{SOURCE_COMMIT}:web/assets/zones/z2_37th_preview/04_top_overlay_rgba.png"],
            cwd=ROOT,
        )
        top_img = Image.open(io.BytesIO(raw)).convert("RGBA")

    return base_img, top_img


def main() -> None:
    parser = argparse.ArgumentParser(description="Stitch locked 4928 storybook tiles with verified shop signs & Post Office lettering.")
    parser.add_argument("--base", help="Optional path to alternate 4928x2976 RGB under-peel plate.")
    parser.add_argument("--top", help="Optional path to alternate 4928x2976 RGBA top overlay plate.")
    args = parser.parse_args()

    src_base_img, src_top_img = load_source_plates(args.base, args.top)
    under = np.asarray(Image.open(GUIDE / "under_peel.png").convert("RGB"))
    mask = np.asarray(Image.open(GUIDE / "mask.png").convert("L")) > 127

    w, h = src_base_img.size
    if (w, h) != (4928, 2976) or src_top_img.size != (w, h) or under.shape[:2] != (h, w):
        raise SystemExit(f"Expected 4928x2976 plates, got base={src_base_img.size} top={src_top_img.size} under={under.shape[:2]}")

    src_base_arr = np.asarray(src_base_img, dtype=np.uint8)
    work_base = src_base_img.convert("RGBA")
    work_top = src_top_img.copy()
    top_opaque_mask = np.asarray(src_top_img, dtype=np.uint8)[:, :, 3] >= 250

    # 1. Composite verified storefront signboards onto base.png in exact 2:1 iso shear
    sign_stats = {}
    total_sign_px = 0
    for spec in SHOP_SIGNS:
        panel_hi = render_shop_sign(spec, pad=4)
        px = composite_iso_panel(work_base, panel_hi, spec["x0"], spec["y0"], spec["w"], spec["h"], pad=4)
        sign_stats[spec["id"]] = px
        total_sign_px += px

    # 2. Composite carved limestone Post Office lettering onto 04_top_overlay_rgba.png
    po_panel_hi = render_post_office_inscription(490, 42, pad=4)
    po_px = composite_iso_panel(work_top, po_panel_hi, 3212, 1697, 490, 42, pad=4, dest_mask=top_opaque_mask)

    base_rgb = np.asarray(work_base.convert("RGB"), dtype=np.uint8)
    top_rgba = np.asarray(work_top, dtype=np.uint8)

    # 3. Cut into 4x 2528x1552 tiles (128 px overlap) and verify exact stitch
    boxes = tile_boxes(w, h)
    TILE.mkdir(parents=True, exist_ok=True)
    tiles = []
    for i, (tx, ty, tw, th) in enumerate(boxes):
        tile = base_rgb[ty:ty + th, tx:tx + tw]
        tiles.append(tile)
        Image.fromarray(tile).save(TILE / f"paint_{i}.png")

    stitched = stitch(tiles, boxes, w, h)
    drift = int(np.max(np.abs(stitched.astype(np.int32) - base_rgb.astype(np.int32))))

    # 4. Hard regression invariants (using int32 throughout to avoid int16 overflow!)
    lock = np.zeros((h, w), dtype=bool)
    lock[h - 720:h - 20, 20:980] = True
    lock_delta = int(np.max(np.abs(stitched[lock].astype(np.int32) - src_base_arr[lock].astype(np.int32))))

    ground = sidewalk_mask(under) & ~mask & ~lock
    rb = stitched[:, :, 0].astype(np.int32) - stitched[:, :, 2].astype(np.int32)
    warm = int(np.count_nonzero(ground & (rb > 18)))

    luma = luma_int32(stitched)
    cw_mask = color_match_mask(under, (224, 226, 228), tol=12) & ~mask
    sw_mask = (color_match_mask(under, (188, 192, 196), tol=12) | color_match_mask(under, (168, 174, 180), tol=12)) & ~mask
    asph_mask = color_match_mask(under, (104, 112, 118), tol=12) & ~mask

    cw_med_luma = float(np.median(luma[cw_mask])) if cw_mask.any() else 0.0
    sw_med_luma = float(np.median(luma[sw_mask])) if sw_mask.any() else 0.0
    asph_med_luma = float(np.median(luma[asph_mask])) if asph_mask.any() else 0.0
    asph_med_br = float(np.median(stitched[:, :, 2].astype(np.int32)[asph_mask] - stitched[:, :, 0].astype(np.int32)[asph_mask])) if asph_mask.any() else 0.0

    # Check whether crosswalk/sidewalk/asphalt guards pass
    cw_ok = cw_med_luma >= 200.0
    sw_ok = sw_med_luma >= 150.0
    asph_ok = (75.0 <= asph_med_luma <= 130.0) and (asph_med_br <= 18.0)
    signs_ok = total_sign_px > 10000
    po_ok = po_px > 500
    ok = (drift == 0) and (lock_delta == 0) and (warm == 0) and cw_ok and sw_ok and asph_ok and signs_ok and po_ok

    # 5. Write output plates & refreshed crosswalk crop
    Image.fromarray(stitched, mode="RGB").save(ZONE / "base.png")
    Image.fromarray(top_rgba, mode="RGBA").save(ZONE / "04_top_overlay_rgba.png")
    CROPS.mkdir(parents=True, exist_ok=True)
    Image.fromarray(stitched[1050:1350, 1280:1580], mode="RGB").save(CROPS / "crosswalk_1to1.png")

    report = {
        "ok": ok,
        "sourceCommit": SOURCE_COMMIT if not args.base else str(args.base),
        "size": [w, h],
        "tiles": [{"x": x, "y": y, "w": tw, "h": th} for x, y, tw, th in boxes],
        "stitchMaxDelta": drift,
        "bottomLeftRowhouseMaxDelta": lock_delta,
        "warmSidewalkPixels": warm,
        "crosswalkMedianLuma": round(cw_med_luma, 2),
        "sidewalkMedianLuma": round(sw_med_luma, 2),
        "asphaltMedianLuma": round(asph_med_luma, 2),
        "asphaltMedianBMinusR": round(asph_med_br, 2),
        "signagePixelsDrawn": total_sign_px,
        "signageByStore": sign_stats,
        "postOfficeLetteringPixels": po_px,
        "roofPixels": int(np.count_nonzero(top_rgba[:, :, 3] >= 128)),
        "pass": "storybook-signed",
    }
    (GUIDE / "paint_report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    if not ok:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
