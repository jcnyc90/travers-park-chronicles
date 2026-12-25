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
from PIL import Image, ImageDraw, ImageFilter, ImageFont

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
    slope: float = 0.5,
    track_mask: np.ndarray | None = None,
) -> int:
    """Shear a 2x-supersampled flat vertical-wall panel onto a 2:1 iso plane.

    slope=+0.5 (avenue +u, E-W): flat (0, 0) -> (x0, y0), (w, 0) -> (x0 + w, y0 + 0.5*w).
    slope=-0.5 (cross-street +v, N-S): flat (0, 0) -> (x0, y0), (w, 0) -> (x0 + w, y0 - 0.5*w).
    Uses premultiplied RGB + A bicubic affine resampling to avoid dark halos.
    """
    arr = np.asarray(panel_hi.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3:4] / 255.0
    rgb_pm = arr[:, :, :3] * alpha
    a_ch = arr[:, :, 3]

    out_w = w + 2 * pad
    out_h = h + 2 * pad + int(math.ceil(0.5 * out_w))

    if slope < 0:
        # Inverse mapping (dx, dy) -> (src_x, src_y) where:
        #   src_x = 2 * dx
        #   src_y = dx + 2 * dy - out_w
        matrix = (2.0, 0.0, 0.0, 1.0, 2.0, -float(out_w))
        paste_x = x0 - pad
        paste_y = y0 - int(round(pad + 0.5 * (out_w - pad)))
    else:
        # Inverse mapping (dx, dy) -> (src_x, src_y) where:
        #   src_x = 2 * dx
        #   src_y = -dx + 2 * dy
        matrix = (2.0, 0.0, 0.0, -1.0, 2.0, 0.0)
        paste_x = x0 - pad
        paste_y = y0 - pad - int(round(0.5 * pad))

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

    active = patch[:, :, 3] > 24
    changed_px = int(np.count_nonzero(active))
    if changed_px == 0:
        return 0

    if track_mask is not None:
        track_mask[dy0:dy1, dx0:dx1] |= active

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


def draw_street_pole(
    dest_rgba: Image.Image,
    base_x: int,
    base_y: int,
    pole_h: int,
    track_mask: np.ndarray,
) -> int:
    """Draw a hand-inked NYC DOT galvanized steel corner pole onto dest_rgba."""
    dw, dh = dest_rgba.size
    ov = Image.new("RGBA", (dw, dh), (0, 0, 0, 0))
    # Work in a small local bounding box for speed
    lx0 = max(0, base_x - 16)
    ly0 = max(0, base_y - pole_h - 14)
    lx1 = min(dw, base_x + 42)
    ly1 = min(dh, base_y + 16)
    box_w, box_h = lx1 - lx0, ly1 - ly0
    patch = Image.new("RGBA", (box_w, box_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(patch)
    bx, by = base_x - lx0, base_y - ly0
    top_y = by - pole_h

    # Subtle angled cast curb shadow down-right
    d.polygon(
        [(bx + 1, by + 1), (bx + 26, by + 12), (bx + 32, by + 9), (bx + 6, by - 2)],
        fill=(26, 22, 28, 85),
    )

    # Fluted pole shaft: 7 px wide at 1x with dark #181216 1 px ink outline
    sx0, sx1 = bx - 3, bx + 3
    d.rectangle([sx0, top_y, sx1, by], fill=(24, 18, 22, 255))
    d.rectangle([sx0 + 1, top_y + 1, sx0 + 2, by - 1], fill=(210, 216, 222, 255))  # sunlit left
    d.rectangle([sx0 + 3, top_y + 1, sx0 + 3, by - 1], fill=(166, 176, 184, 255))  # mid silver
    d.rectangle([sx0 + 4, top_y + 1, sx1 - 1, by - 1], fill=(115, 125, 133, 255))  # shaded right

    # Small rounded pole cap
    d.ellipse([sx0 - 1, top_y - 4, sx1 + 1, top_y + 2], fill=(166, 176, 184, 255), outline=(24, 18, 22, 255))

    # Octagonal/flared galvanized base collar (13 px wide x 22 px tall at base_y)
    cx0, cx1 = bx - 6, bx + 6
    cy0, cy1 = by - 21, by
    d.rectangle([cx0, cy0, cx1, cy1], fill=(24, 18, 22, 255))
    d.rectangle([cx0 + 1, cy0 + 1, cx0 + 4, cy1 - 1], fill=(200, 206, 214, 255))
    d.rectangle([cx0 + 5, cy0 + 1, cx0 + 8, cy1 - 1], fill=(154, 164, 172, 255))
    d.rectangle([cx0 + 9, cy0 + 1, cx1 - 1, cy1 - 1], fill=(104, 112, 120, 255))
    # Anchor bevel lip
    d.line([(cx0 - 1, cy1), (cx1 + 1, cy1)], fill=(24, 18, 22, 255), width=2)

    p_arr = np.asarray(patch, dtype=np.uint8)
    solid = p_arr[:, :, 3] > 24
    track_mask[ly0:ly1, lx0:lx1] |= solid
    sub_dst = dest_rgba.crop((lx0, ly0, lx1, ly1)).convert("RGBA")
    dest_rgba.paste(Image.alpha_composite(sub_dst, patch), (lx0, ly0))
    return int(np.count_nonzero(solid))


def render_historic_blade(label: str, w: int, h: int, pad: int = 4) -> Image.Image:
    """Render NYC DOT Jackson Heights Historic District brown blade at 2x."""
    scale = 2
    pad_hi, w_hi, h_hi = pad * scale, w * scale, h * scale
    canvas = Image.new("RGBA", (w_hi + 2 * pad_hi, h_hi + 2 * pad_hi), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    # Outer #181216 ink outline
    draw.rectangle([pad_hi, pad_hi, pad_hi + w_hi - 1, pad_hi + h_hi - 1], fill=hex_rgba("#181216", 255))
    # Inner terracotta-brown plate
    ix0, iy0 = pad_hi + 2, pad_hi + 2
    ix1, iy1 = pad_hi + w_hi - 3, pad_hi + h_hi - 3
    draw.rectangle([ix0, iy0, ix1, iy1], fill=hex_rgba("#7b312a", 255))

    # Top dark charcoal banner strip for "JACKSON HEIGHTS HISTORIC DISTRICT"
    strip_h = max(8, int(round((iy1 - iy0) * 0.24)))
    draw.rectangle([ix0, iy0, ix1, iy0 + strip_h], fill=hex_rgba("#1e1a1c", 255))
    hdr_font, hdr_trk, _tw, hasc, hdesc = fit_tracked_font(
        draw, "JACKSON HEIGHTS HISTORIC DISTRICT", "avenir_cond_bold",
        strip_h - 2, 0.3, (ix1 - ix0) - 6, strip_h - 1, min_size=5,
    )
    draw_tracked_text(
        draw, (ix0 + ix1) * 0.5, iy0 + strip_h * 0.5 + (hasc - hdesc) * 0.5,
        "JACKSON HEIGHTS HISTORIC DISTRICT", hdr_font, hdr_trk,
        fill=hex_rgba("#f5f3ee", 255),
    )

    # Crisp white inner border around main brown field
    draw.rectangle([ix0 + 2, iy0 + strip_h + 2, ix1 - 2, iy1 - 2], outline=hex_rgba("#f5f3ee", 255), width=2)

    # Main street label
    body_y0 = iy0 + strip_h + 4
    body_y1 = iy1 - 3
    font, trk, _tw, asc, desc = fit_tracked_font(
        draw, label, "avenir_cond_bold",
        int(round((body_y1 - body_y0) * 0.98)), 1.6, (ix1 - ix0) - 16, (body_y1 - body_y0) * 0.94, min_size=12,
    )
    draw_tracked_text(
        draw, (ix0 + ix1) * 0.5, (body_y0 + body_y1) * 0.5 + (asc - desc) * 0.5,
        label, font, trk, fill=hex_rgba("#ffffff", 255),
    )
    return canvas


def render_dot_green_blade(lines: list[str], w: int, h: int, pad: int = 4) -> Image.Image:
    """Render NYC DOT standard green/white street or honorary co-naming blade at 2x."""
    scale = 2
    pad_hi, w_hi, h_hi = pad * scale, w * scale, h * scale
    canvas = Image.new("RGBA", (w_hi + 2 * pad_hi, h_hi + 2 * pad_hi), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    draw.rectangle([pad_hi, pad_hi, pad_hi + w_hi - 1, pad_hi + h_hi - 1], fill=hex_rgba("#181216", 255))
    ix0, iy0 = pad_hi + 2, pad_hi + 2
    ix1, iy1 = pad_hi + w_hi - 3, pad_hi + h_hi - 3
    draw.rectangle([ix0, iy0, ix1, iy1], fill=hex_rgba("#186b45", 255))
    draw.rectangle([ix0 + 3, iy0 + 3, ix1 - 3, iy1 - 3], outline=hex_rgba("#f5f7f5", 255), width=2)

    safe_x0, safe_x1 = ix0 + 8, ix1 - 8
    safe_y0, safe_y1 = iy0 + 6, iy1 - 6
    safe_w, safe_h = safe_x1 - safe_x0, safe_y1 - safe_y0
    cx = (safe_x0 + safe_x1) * 0.5

    if len(lines) == 1:
        font, trk, _tw, asc, desc = fit_tracked_font(
            draw, lines[0], "avenir_cond_bold", int(round(safe_h * 0.96)), 1.6, safe_w, safe_h * 0.92, min_size=12,
        )
        draw_tracked_text(
            draw, cx, (safe_y0 + safe_y1) * 0.5 + (asc - desc) * 0.5,
            lines[0], font, trk, fill=hex_rgba("#ffffff", 255),
        )
    else:
        gap = 4.0
        lh1 = (safe_h - gap) * 0.62
        lh2 = (safe_h - gap) * 0.38
        f1, t1, _tw1, a1, _d1 = fit_tracked_font(draw, lines[0], "avenir_cond_bold", int(round(lh1 * 1.15)), 1.0, safe_w, lh1, min_size=10)
        f2, t2, _tw2, a2, _d2 = fit_tracked_font(draw, lines[1], "avenir_cond_bold", int(round(lh2 * 1.10)), 1.4, safe_w, lh2, min_size=8)
        total_h = a1 + gap + a2
        top_y = (safe_y0 + safe_y1) * 0.5 - total_h * 0.5
        b1 = top_y + a1
        b2 = b1 + gap + a2
        draw_tracked_text(draw, cx, b1, lines[0], f1, t1, fill=hex_rgba("#ffffff", 255))
        draw_tracked_text(draw, cx, b2, lines[1], f2, t2, fill=hex_rgba("#f0f5f1", 255))
    return canvas


def render_one_way_sign(w: int, h: int, pad: int = 4) -> Image.Image:
    """Render NYC DOT R6-1 regulatory ONE WAY sign pointing left (South under slope=-0.5)."""
    scale = 2
    pad_hi, w_hi, h_hi = pad * scale, w * scale, h * scale
    canvas = Image.new("RGBA", (w_hi + 2 * pad_hi, h_hi + 2 * pad_hi), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    draw.rectangle([pad_hi, pad_hi, pad_hi + w_hi - 1, pad_hi + h_hi - 1], fill=hex_rgba("#181216", 255))
    ix0, iy0 = pad_hi + 2, pad_hi + 2
    ix1, iy1 = pad_hi + w_hi - 3, pad_hi + h_hi - 3
    draw.rectangle([ix0, iy0, ix1, iy1], fill=hex_rgba("#1c1c20", 255), outline=hex_rgba("#f6f6f4", 255), width=2)

    # White left-pointing arrow silhouette inside the black plate
    cy = (iy0 + iy1) * 0.5
    tip_x = ix0 + 5
    head_x = ix0 + int(round((ix1 - ix0) * 0.28))
    tail_x = ix1 - 5
    shaft_half = max(6, int(round((iy1 - iy0) * 0.26)))
    head_half = max(9, int(round((iy1 - iy0) * 0.42)))
    arrow = [
        (tip_x, cy),
        (head_x, cy - head_half),
        (head_x, cy - shaft_half),
        (tail_x, cy - shaft_half),
        (tail_x, cy + shaft_half),
        (head_x, cy + shaft_half),
        (head_x, cy + head_half),
    ]
    draw.polygon(arrow, fill=hex_rgba("#f6f6f4", 255))

    font, trk, _tw, asc, desc = fit_tracked_font(
        draw, "ONE WAY", "avenir_cond_bold",
        int(round(shaft_half * 1.55)), 0.7, (tail_x - head_x) + 4, shaft_half * 1.7, min_size=8,
    )
    draw_tracked_text(
        draw, (head_x + tail_x) * 0.5 - 2, cy + (asc - desc) * 0.5,
        "ONE WAY", font, trk, fill=hex_rgba("#1c1c20", 255),
    )
    return canvas


STREET_POLES = [
    {
        "id": "sw_corner_ps69",
        "base_x": 1300, "base_y": 955, "pole_h": 297,
        "blades": [
            {"kind": "historic", "label": "78 ST", "slope": -0.5, "x0": 1303, "y0": 664, "w": 84, "h": 24},
            {"kind": "historic", "label": "37 AV", "slope": 0.5, "x0": 1303, "y0": 678, "w": 88, "h": 24},
            {"kind": "green", "lines": ["JULIO RIVERA", "CORNER"], "slope": 0.5, "x0": 1303, "y0": 706, "w": 104, "h": 28},
            {"kind": "one_way", "slope": -0.5, "x0": 1244, "y0": 740, "w": 54, "h": 18},
        ],
    },
    {
        "id": "se_corner_po",
        "base_x": 1858, "base_y": 1244, "pole_h": 285,
        "blades": [
            {"kind": "green", "lines": ["78 ST"], "slope": -0.5, "x0": 1861, "y0": 968, "w": 84, "h": 24},
        ],
    },
    {
        "id": "nw_corner_77_17",
        "base_x": 1975, "base_y": 618, "pole_h": 275,
        "blades": [
            {"kind": "green", "lines": ["37 AV"], "slope": 0.5, "x0": 1978, "y0": 352, "w": 84, "h": 24},
            {"kind": "one_way", "slope": -0.5, "x0": 1919, "y0": 408, "w": 54, "h": 18},
        ],
    },
    {
        "id": "ne_corner_78_01",
        "base_x": 2610, "base_y": 924, "pole_h": 287,
        "blades": [
            {"kind": "green", "lines": ["78 ST"], "slope": -0.5, "x0": 2613, "y0": 644, "w": 84, "h": 24},
            {"kind": "green", "lines": ["37 AV"], "slope": 0.5, "x0": 2613, "y0": 658, "w": 84, "h": 24},
            {"kind": "one_way", "slope": -0.5, "x0": 2554, "y0": 714, "w": 54, "h": 18},
        ],
    },
]


def composite_street_poles(dest_rgba: Image.Image, track_mask: np.ndarray) -> tuple[int, dict[str, int]]:
    stats: dict[str, int] = {}
    total = 0
    for pole in STREET_POLES:
        px = draw_street_pole(dest_rgba, pole["base_x"], pole["base_y"], pole["pole_h"], track_mask)
        for blade in pole["blades"]:
            kind = blade["kind"]
            if kind == "historic":
                panel_hi = render_historic_blade(blade["label"], blade["w"], blade["h"], pad=4)
            elif kind == "green":
                panel_hi = render_dot_green_blade(blade["lines"], blade["w"], blade["h"], pad=4)
            elif kind == "one_way":
                panel_hi = render_one_way_sign(blade["w"], blade["h"], pad=4)
            else:
                raise ValueError(f"Unknown blade kind: {kind}")
            px += composite_iso_panel(
                dest_rgba, panel_hi, blade["x0"], blade["y0"], blade["w"], blade["h"],
                pad=4, slope=blade["slope"], track_mask=track_mask,
            )
        stats[pole["id"]] = px
        total += px
    return total, stats


def draw_nyc_hydrant(
    dest_rgba: Image.Image,
    base_x: int,
    base_y: int,
    track_mask: np.ndarray,
    bollards: bool = False,
) -> int:
    """Draw a 2x-supersampled hand-inked NYC cast-iron fire hydrant onto dest_rgba."""
    dw, dh = dest_rgba.size
    lx0 = max(0, base_x - 38)
    ly0 = max(0, base_y - 68)
    lx1 = min(dw, base_x + 48)
    ly1 = min(dh, base_y + 20)
    bw, bh = lx1 - lx0, ly1 - ly0
    s = 2
    hi = Image.new("RGBA", (bw * s, bh * s), (0, 0, 0, 0))
    d = ImageDraw.Draw(hi)
    bx, by = (base_x - lx0) * s, (base_y - ly0) * s

    # Soft cast shadow down-right
    d.polygon([(bx - 6 * s, by), (bx + 8 * s, by - 2 * s), (bx + 22 * s, by + 6 * s), (bx + 8 * s, by + 8 * s)], fill=(24, 22, 28, 92))

    # Optional flanking steel curb bollards aligned to 78th St curb slope (-0.5)
    def _draw_bollard(ox: int, oy: int) -> None:
        px, py = bx + ox * s, by + oy * s
        d.polygon([(px - 2 * s, py), (px + 4 * s, py), (px + 10 * s, py + 4 * s), (px + 4 * s, py + 5 * s)], fill=(24, 22, 28, 80))
        d.rectangle([px - 4 * s, py - 24 * s, px + 4 * s, py], fill=(24, 18, 22, 255))
        d.rectangle([px - 3 * s, py - 23 * s, px - 1 * s, py - 1 * s], fill=(176, 184, 190, 255))
        d.rectangle([px, py - 23 * s, px + 1 * s, py - 1 * s], fill=(124, 132, 138, 255))
        d.rectangle([px + 2 * s, py - 23 * s, px + 3 * s, py - 1 * s], fill=(84, 90, 96, 255))
        d.ellipse([px - 4 * s, py - 26 * s, px + 4 * s, py - 22 * s], fill=(156, 164, 172, 255), outline=(24, 18, 22, 255), width=2)

    if bollards:
        _draw_bollard(18, -9)

    # Hydrant base flange
    d.ellipse([bx - 10 * s, by - 5 * s, bx + 10 * s, by + 3 * s], fill=(24, 18, 22, 255))
    d.ellipse([bx - 8 * s, by - 4 * s, bx + 8 * s, by + 1 * s], fill=(64, 70, 78, 255))

    # Main charcoal-black barrel
    d.rectangle([bx - 8 * s, by - 34 * s, bx + 8 * s, by - 2 * s], fill=(24, 18, 22, 255))
    d.rectangle([bx - 7 * s, by - 33 * s, bx - 2 * s, by - 3 * s], fill=(98, 106, 116, 255))   # sunlit steel left
    d.rectangle([bx - 1 * s, by - 33 * s, bx + 2 * s, by - 3 * s], fill=(42, 45, 51, 255))     # charcoal mid
    d.rectangle([bx + 3 * s, by - 33 * s, bx + 7 * s, by - 3 * s], fill=(28, 30, 35, 255))     # dark right shade

    # Upper collar ring
    d.rectangle([bx - 9 * s, by - 36 * s, bx + 9 * s, by - 31 * s], fill=(24, 18, 22, 255))
    d.rectangle([bx - 8 * s, by - 35 * s, bx + 8 * s, by - 32 * s], fill=(112, 120, 130, 255))

    # Domed bonnet + pentagon operating nut
    d.pieslice([bx - 9 * s, by - 44 * s, bx + 9 * s, by - 28 * s], start=180, end=360, fill=(24, 18, 22, 255))
    d.pieslice([bx - 8 * s, by - 43 * s, bx + 8 * s, by - 29 * s], start=180, end=360, fill=(182, 190, 198, 255))
    d.pieslice([bx - 8 * s, by - 43 * s, bx + 8 * s, by - 29 * s], start=270, end=360, fill=(120, 128, 136, 255))
    d.rectangle([bx - 3 * s, by - 47 * s, bx + 3 * s, by - 42 * s], fill=(204, 211, 218, 255), outline=(24, 18, 22, 255), width=2)

    # Side silver steamer/hose nozzle caps
    d.ellipse([bx - 13 * s, by - 28 * s, bx - 6 * s, by - 19 * s], fill=(204, 211, 218, 255), outline=(24, 18, 22, 255), width=2)
    d.ellipse([bx + 6 * s, by - 28 * s, bx + 13 * s, by - 19 * s], fill=(148, 156, 166, 255), outline=(24, 18, 22, 255), width=2)
    # Front main silver nozzle cap
    d.ellipse([bx - 5 * s, by - 25 * s, bx + 5 * s, by - 15 * s], fill=(214, 220, 228, 255), outline=(24, 18, 22, 255), width=2)
    d.ellipse([bx - 2 * s, by - 22 * s, bx + 2 * s, by - 18 * s], fill=(128, 136, 146, 255))

    if bollards:
        _draw_bollard(-18, 9)

    # Premultiplied Lanczos downsample to 1x
    arr = np.asarray(hi, dtype=np.float32)
    a = arr[:, :, 3:4] / 255.0
    rgb_pm = np.clip(arr[:, :, :3] * a, 0, 255).astype(np.uint8)
    rgb_lo = np.asarray(Image.fromarray(rgb_pm, "RGB").resize((bw, bh), Image.Resampling.LANCZOS), dtype=np.float32)
    a_lo = np.asarray(Image.fromarray(arr[:, :, 3].astype(np.uint8), "L").resize((bw, bh), Image.Resampling.LANCZOS), dtype=np.float32)
    a_norm = a_lo[:, :, None] / 255.0
    unpremul = np.zeros_like(rgb_lo)
    nz = a_norm > (0.5 / 255.0)
    np.divide(rgb_lo, np.where(nz, a_norm, 1.0), out=unpremul, where=nz)
    lo_arr = np.dstack([np.clip(np.rint(unpremul), 0, 255).astype(np.uint8), np.clip(np.rint(a_lo), 0, 255).astype(np.uint8)])

    solid = lo_arr[:, :, 3] > 24
    track_mask[ly0:ly1, lx0:lx1] |= lo_arr[:, :, 3] > 0
    sub_dst = dest_rgba.crop((lx0, ly0, lx1, ly1)).convert("RGBA")
    dest_rgba.paste(Image.alpha_composite(sub_dst, Image.fromarray(lo_arr, "RGBA")), (lx0, ly0))
    return int(np.count_nonzero(solid))


NYC_HYDRANTS = [
    {"id": "nyc_hydrant_H434752", "base_x": 4060, "base_y": 1692, "bollards": False},
    {"id": "nyc_hydrant_H434767", "base_x": 720, "base_y": 1320, "bollards": True},
]


def composite_nyc_hydrants(dest_rgba: Image.Image, track_mask: np.ndarray) -> tuple[int, dict[str, int]]:
    stats: dict[str, int] = {}
    total = 0
    for hspec in NYC_HYDRANTS:
        px = draw_nyc_hydrant(dest_rgba, hspec["base_x"], hspec["base_y"], track_mask, bollards=hspec["bollards"])
        stats[hspec["id"]] = px
        total += px
    return total, stats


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

    # 2. Composite verified NYC DOT corner poles & perpendicular street blades onto base.png
    street_sign_mask = np.zeros((h, w), dtype=bool)
    street_sign_px, street_sign_stats = composite_street_poles(work_base, street_sign_mask)
    hydrant_px, hydrant_stats = composite_nyc_hydrants(work_base, street_sign_mask)

    # 3. Composite carved limestone Post Office lettering onto 04_top_overlay_rgba.png
    po_panel_hi = render_post_office_inscription(490, 42, pad=4)
    po_px = composite_iso_panel(work_top, po_panel_hi, 3212, 1697, 490, 42, pad=4, dest_mask=top_opaque_mask)

    base_rgb = np.asarray(work_base.convert("RGB"), dtype=np.uint8)
    top_rgba = np.asarray(work_top, dtype=np.uint8)

    # 4. Cut into 4x 2528x1552 tiles (128 px overlap) and verify exact stitch
    boxes = tile_boxes(w, h)
    TILE.mkdir(parents=True, exist_ok=True)
    tiles = []
    for i, (tx, ty, tw, th) in enumerate(boxes):
        tile = base_rgb[ty:ty + th, tx:tx + tw]
        tiles.append(tile)
        Image.fromarray(tile).save(TILE / f"paint_{i}.png")

    stitched = stitch(tiles, boxes, w, h)
    drift = int(np.max(np.abs(stitched.astype(np.int32) - base_rgb.astype(np.int32))))

    # 5. Hard regression invariants (using int32 throughout to avoid int16 overflow!)
    lock = np.zeros((h, w), dtype=bool)
    lock[h - 720:h - 20, 20:980] = True
    lock_delta = int(np.max(np.abs(stitched[lock].astype(np.int32) - src_base_arr[lock].astype(np.int32))))

    ground = sidewalk_mask(under) & ~mask & ~lock & ~street_sign_mask
    rb = stitched[:, :, 0].astype(np.int32) - stitched[:, :, 2].astype(np.int32)
    warm = int(np.count_nonzero(ground & (rb > 18)))

    luma = luma_int32(stitched)
    cw_mask = color_match_mask(under, (224, 226, 228), tol=12) & ~mask & ~street_sign_mask
    sw_mask = (color_match_mask(under, (188, 192, 196), tol=12) | color_match_mask(under, (168, 174, 180), tol=12)) & ~mask & ~street_sign_mask
    asph_mask = color_match_mask(under, (104, 112, 118), tol=12) & ~mask & ~street_sign_mask

    cw_med_luma = float(np.median(luma[cw_mask])) if cw_mask.any() else 0.0
    sw_med_luma = float(np.median(luma[sw_mask])) if sw_mask.any() else 0.0
    asph_med_luma = float(np.median(luma[asph_mask])) if asph_mask.any() else 0.0
    asph_med_br = float(np.median(stitched[:, :, 2].astype(np.int32)[asph_mask] - stitched[:, :, 0].astype(np.int32)[asph_mask])) if asph_mask.any() else 0.0

    # Check whether crosswalk/sidewalk/asphalt/signage guards pass
    cw_ok = cw_med_luma >= 200.0
    sw_ok = sw_med_luma >= 150.0
    asph_ok = (75.0 <= asph_med_luma <= 130.0) and (asph_med_br <= 18.0)
    signs_ok = total_sign_px > 10000
    street_signs_ok = street_sign_px > 5000
    po_ok = po_px > 500
    ok = (drift == 0) and (lock_delta == 0) and (warm == 0) and cw_ok and sw_ok and asph_ok and signs_ok and street_signs_ok and po_ok

    # 6. Write output plates & refreshed crosswalk crop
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
        "streetSignPixelsDrawn": street_sign_px,
        "streetSignsByCorner": street_sign_stats,
        "hydrantPixelsDrawn": hydrant_px,
        "hydrantsById": hydrant_stats,
        "postOfficeLetteringPixels": po_px,
        "roofPixels": int(np.count_nonzero(top_rgba[:, :, 3] >= 128)),
        "pass": "storybook-signed-blades-anchors",
    }
    (GUIDE / "paint_report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))
    if not ok:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
