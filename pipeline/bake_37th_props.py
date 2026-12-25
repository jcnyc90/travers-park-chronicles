#!/usr/bin/env python3
"""Generate hand-inked storybook 2.5D prop sprites for Route A worldProps.

Outputs 5 crisp RGBA PNGs into web/assets/props/ (2x supersampled premultiplied
Lanczos downsampling, #181216 exterior ink contours, upper-left warm light,
cool-grey ground contact shadows):
  - street_tree_zelkova.png   (192x248, anchorX=96,  anchorY=236, canopyY=166)
  - street_tree_pear.png      (212x278, anchorX=106, anchorY=264, canopyY=184)
  - street_tree_oak.png       (204x256, anchorX=102, anchorY=244, canopyY=172)
  - street_tree_planetree.png (228x284, anchorX=114, anchorY=270, canopyY=186)
  - usps_mailbox.png          ( 56x74,  anchorX=28,  anchorY=66,  canopyY=0)
"""

import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "web" / "assets" / "props"
INK = (24, 18, 22, 255)


def downsample_premul(img_hi: Image.Image, out_size: tuple[int, int]) -> Image.Image:
    """Premultiplied-alpha Lanczos downsample for clean dark-ink edges."""
    arr = np.asarray(img_hi.convert("RGBA"), dtype=np.float32)
    alpha = arr[:, :, 3:4] / 255.0
    rgb_pm = np.clip(arr[:, :, :3] * alpha, 0, 255).astype(np.uint8)
    a_u8 = arr[:, :, 3].astype(np.uint8)
    rgb_lo = np.asarray(Image.fromarray(rgb_pm, "RGB").resize(out_size, Image.Resampling.LANCZOS), dtype=np.float32)
    a_lo = np.asarray(Image.fromarray(a_u8, "L").resize(out_size, Image.Resampling.LANCZOS), dtype=np.float32)
    a_norm = a_lo[:, :, None] / 255.0
    unpremul = np.zeros_like(rgb_lo)
    nz = a_norm > (0.5 / 255.0)
    np.divide(rgb_lo, np.where(nz, a_norm, 1.0), out=unpremul, where=nz)
    return Image.fromarray(np.dstack([
        np.clip(np.rint(unpremul), 0, 255).astype(np.uint8),
        np.clip(np.rint(a_lo), 0, 255).astype(np.uint8),
    ]), mode="RGBA")


def add_exterior_ink(layer: Image.Image, thickness_px: int = 3) -> Image.Image:
    """Add crisp #181216 exterior contour via alpha dilation."""
    arr = np.asarray(layer, dtype=np.uint8)
    a_im = Image.fromarray(arr[:, :, 3], mode="L")
    k = max(3, thickness_px * 2 + 1)
    dilated = a_im.filter(ImageFilter.MaxFilter(k))
    d_arr = np.asarray(dilated, dtype=np.uint8)
    ink_arr = np.zeros_like(arr)
    ink_arr[:, :, 0] = INK[0]
    ink_arr[:, :, 1] = INK[1]
    ink_arr[:, :, 2] = INK[2]
    ink_arr[:, :, 3] = d_arr
    return Image.alpha_composite(Image.fromarray(ink_arr, mode="RGBA"), layer)


def draw_scalloped_cluster(
    draw: ImageDraw.ImageDraw,
    cx: float,
    cy: float,
    rx: float,
    ry: float,
    color: tuple[int, int, int, int],
    rng: random.Random,
    lobes: int = 11,
    ruffle: float = 0.22,
    outline: tuple[int, int, int, int] | None = None,
) -> None:
    pts = []
    phase = rng.uniform(0, math.pi * 2)
    steps = lobes * 4
    for i in range(steps):
        ang = (i / steps) * math.pi * 2
        scallop = abs(math.sin((ang + phase) * lobes * 0.5))
        jitter = rng.uniform(-0.04, 0.04)
        mod = 1.0 - ruffle * (1.0 - scallop) + jitter
        pts.append((cx + math.cos(ang) * rx * mod, cy + math.sin(ang) * ry * mod))
    draw.polygon(pts, fill=color)
    if outline is not None:
        draw.line(pts + [pts[0]], fill=outline, width=2, joint="curve")


def draw_leaf_dab(draw: ImageDraw.ImageDraw, x: float, y: float, r: float, color: tuple[int, int, int, int], ang: float) -> None:
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [
        (x - ca * r * 1.4, y - sa * r * 1.4),
        (x - sa * r * 0.72, y + ca * r * 0.72),
        (x + ca * r * 1.4, y + sa * r * 1.4),
        (x + sa * r * 0.72, y - ca * r * 0.72),
    ]
    draw.polygon(pts, fill=color)


def make_tree(
    out_w: int,
    out_h: int,
    anchor_y: int,
    canopy_y: int,
    seed: int,
    shape: str,
    palette: dict,
    mottled_bark: bool = False,
) -> Image.Image:
    s = 2
    W, H = out_w * s, out_h * s
    cx = W * 0.5
    base_y = anchor_y * s
    cy_limit = canopy_y * s

    rng = random.Random(seed)
    base_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))

    # 1. Soft cool-grey/slate contact shadow ellipse at tree pit base
    shadow_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow_layer)
    sh_rx = int(W * 0.24)
    sh_ry = int(20 * s * 0.5)
    sd.ellipse([cx - sh_rx * 0.8 + 10 * s, base_y - sh_ry + 2 * s, cx + sh_rx * 1.2 + 12 * s, base_y + sh_ry + 5 * s], fill=(24, 26, 32, 85))
    sd.ellipse([cx - sh_rx * 0.55 + 4 * s, base_y - sh_ry * 0.7, cx + sh_rx * 0.7 + 4 * s, base_y + sh_ry * 0.85], fill=(22, 22, 26, 95))
    base_canvas = Image.alpha_composite(base_canvas, shadow_layer.filter(ImageFilter.GaussianBlur(3.5)))

    # 2. Hand-inked bark trunk with flared roots + forked limbs entering crown
    trunk_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    td = ImageDraw.Draw(trunk_layer)
    tw_base = int((14 if shape in ("pear", "planetree") else 11) * s)
    tw_mid = int((8.5 if shape in ("pear", "planetree") else 7.0) * s)
    trunk_top = cy_limit - int(20 * s)

    # Main trunk silhouette
    trunk_poly = [
        (cx - tw_base * 0.72, base_y + 2),
        (cx - tw_mid * 0.65, base_y - 26 * s),
        (cx - tw_mid * 0.56, trunk_top + 10 * s),
        (cx + tw_mid * 0.54, trunk_top + 10 * s),
        (cx + tw_mid * 0.62, base_y - 26 * s),
        (cx + tw_base * 0.78, base_y + 2),
    ]
    td.polygon(trunk_poly, fill=palette["bark_mid"])

    # Warm upper-left lit bark strip & shaded right bark side
    lit_poly = [
        (cx - tw_base * 0.72, base_y + 2),
        (cx - tw_mid * 0.65, base_y - 26 * s),
        (cx - tw_mid * 0.56, trunk_top + 10 * s),
        (cx - tw_mid * 0.08, trunk_top + 10 * s),
        (cx - tw_mid * 0.05, base_y - 26 * s),
        (cx - tw_base * 0.05, base_y + 2),
    ]
    td.polygon(lit_poly, fill=palette["bark_lit"])

    shade_poly = [
        (cx + tw_mid * 0.14, trunk_top + 10 * s),
        (cx + tw_mid * 0.54, trunk_top + 10 * s),
        (cx + tw_mid * 0.62, base_y - 26 * s),
        (cx + tw_base * 0.78, base_y + 2),
        (cx + tw_base * 0.20, base_y + 2),
        (cx + tw_mid * 0.18, base_y - 26 * s),
    ]
    td.polygon(shade_poly, fill=palette["bark_dark"])

    # Forked upper branches reaching into canopy
    branches = [
        [(cx - tw_mid * 0.3, trunk_top + 18 * s), (cx - 28 * s, trunk_top - 22 * s), (cx - 22 * s, trunk_top - 26 * s), (cx - tw_mid * 0.05, trunk_top + 8 * s)],
        [(cx + tw_mid * 0.25, trunk_top + 16 * s), (cx + 26 * s, trunk_top - 24 * s), (cx + 20 * s, trunk_top - 28 * s), (cx + tw_mid * 0.02, trunk_top + 8 * s)],
        [(cx - tw_mid * 0.1, trunk_top + 14 * s), (cx - 2 * s, trunk_top - 34 * s), (cx + 6 * s, trunk_top - 34 * s), (cx + tw_mid * 0.15, trunk_top + 14 * s)],
    ]
    for br in branches:
        td.polygon(br, fill=palette["bark_dark"])

    # Vertical hand-inked bark crevices or London planetree mottled exfoliation patches
    if mottled_bark:
        for _ in range(14):
            py = rng.uniform(trunk_top + 18 * s, base_y - 8 * s)
            px = cx + rng.uniform(-tw_mid * 0.45, tw_mid * 0.40)
            prx = rng.uniform(2.5 * s, 4.5 * s)
            pry = rng.uniform(5.0 * s, 10.0 * s)
            col = rng.choice([(168, 158, 134, 240), (132, 126, 104, 235), (88, 80, 68, 220)])
            td.ellipse([px - prx, py - pry, px + prx, py + pry], fill=col)
    else:
        for i in range(6):
            lx = cx + rng.uniform(-tw_mid * 0.45, tw_mid * 0.45)
            ly0 = rng.uniform(trunk_top + 16 * s, base_y - 34 * s)
            ly1 = min(base_y - 3 * s, ly0 + rng.uniform(18 * s, 42 * s))
            td.line([(lx, ly0), (lx + rng.uniform(-2, 2), ly1)], fill=(42, 28, 22, 170), width=2)

    # Small root creases
    td.line([(cx - tw_base * 0.3, base_y - 12 * s), (cx - tw_base * 0.55, base_y + 1)], fill=(38, 24, 20, 190), width=2)
    td.line([(cx + tw_base * 0.28, base_y - 10 * s), (cx + tw_base * 0.55, base_y + 1)], fill=(38, 24, 20, 190), width=2)

    trunk_inked = add_exterior_ink(trunk_layer, thickness_px=3)
    base_canvas = Image.alpha_composite(base_canvas, trunk_inked)

    # 3. Layered scalloped storybook foliage crown
    canopy_cy = cy_limit * 0.52
    if shape == "zelkova":
        # Graceful vase shape: narrower bottom flaring wide on top
        lobes = [
            (-42, 12, 34, 26, "deep"), (42, 12, 34, 26, "deep"), (0, 22, 42, 24, "deep"),
            (-54, -18, 36, 30, "shade"), (54, -18, 36, 30, "shade"), (0, -2, 52, 38, "mid"),
            (-36, -50, 42, 34, "mid"), (36, -50, 42, 34, "shade"), (0, -64, 48, 34, "lit"),
            (-58, -42, 30, 26, "lit"), (-26, -74, 34, 24, "hi"), (18, -68, 30, 22, "mid"),
            (-44, -64, 24, 18, "hi"), (34, -26, 30, 24, "mid"), (-22, -26, 38, 28, "lit"),
        ]
    elif shape == "pear":
        # Lush rounded-oval crown
        lobes = [
            (-48, 28, 36, 28, "deep"), (48, 28, 36, 28, "deep"), (0, 38, 48, 28, "deep"),
            (-62, -6, 38, 34, "shade"), (62, -6, 38, 34, "shade"), (0, 8, 56, 40, "mid"),
            (-44, -48, 44, 38, "mid"), (44, -48, 44, 38, "shade"), (0, -68, 50, 36, "lit"),
            (-62, -36, 28, 26, "lit"), (52, -34, 30, 26, "mid"), (-26, -76, 36, 28, "hi"),
            (22, -72, 34, 26, "mid"), (-34, -20, 40, 30, "lit"), (26, -12, 34, 26, "mid"),
            (-18, -50, 30, 22, "hi"),
        ]
    elif shape == "oak":
        # Structured, slightly-tiered Pin oak crown
        lobes = [
            (-56, 30, 34, 22, "deep"), (56, 30, 34, 22, "deep"), (0, 34, 46, 24, "deep"),
            (-66, 0, 34, 24, "shade"), (66, 0, 34, 24, "shade"), (0, 4, 56, 28, "mid"),
            (-48, -32, 38, 26, "mid"), (48, -32, 38, 26, "shade"), (0, -34, 48, 28, "lit"),
            (-30, -64, 36, 26, "lit"), (30, -62, 34, 26, "mid"), (0, -76, 38, 24, "hi"),
            (-50, -50, 26, 20, "hi"), (-18, -42, 34, 22, "hi"), (34, -10, 32, 20, "mid"),
        ]
    else:  # planetree
        # Wide-spreading dappled Queens London planetree
        lobes = [
            (-62, 26, 40, 28, "deep"), (62, 26, 40, 28, "deep"), (0, 34, 54, 28, "deep"),
            (-76, -8, 38, 30, "shade"), (76, -8, 38, 30, "shade"), (0, 4, 62, 36, "mid"),
            (-52, -42, 46, 34, "mid"), (52, -42, 46, 34, "shade"), (0, -62, 54, 34, "lit"),
            (-70, -36, 32, 26, "lit"), (66, -34, 32, 26, "mid"), (-34, -74, 40, 26, "hi"),
            (28, -70, 36, 24, "mid"), (-32, -16, 44, 28, "lit"), (36, -12, 38, 26, "mid"),
            (-46, -54, 28, 20, "hi"), (10, -42, 30, 22, "lit"),
        ]

    # Sort back-to-front by shade depth so lower shadows sit behind upper lit puffs
    order = {"deep": 0, "shade": 1, "mid": 2, "lit": 3, "hi": 4}
    lobes.sort(key=lambda t: order[t[4]])

    canopy = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(canopy)
    scale_x = out_w / 212.0
    scale_y = (canopy_y * 0.90) / 172.0

    for ox, oy, rx, ry, tier in lobes:
        lcx = cx + ox * scale_x * s
        lcy = canopy_cy + oy * scale_y * s
        lrx = rx * scale_x * s
        lry = ry * scale_y * s
        col = palette[tier]
        # Subtle inner shadow crescent on bottom-right of each puff before drawing the puff
        inner_line = (26, 34, 24, 95) if tier in ("mid", "lit") else None
        draw_scalloped_cluster(cd, lcx, lcy, lrx, lry, col, rng, lobes=rng.randint(9, 13), ruffle=0.20, outline=inner_line)

    # Fine hand-inked sunlit leaf dabs & shadowed twig crevice arcs inside the crown
    canopy_arr = np.asarray(canopy, dtype=np.uint8)
    alpha_mask = canopy_arr[:, :, 3] > 200
    for _ in range(95):
        lx = rng.randint(int(W * 0.14), int(W * 0.86))
        ly = rng.randint(int(H * 0.05), int(canopy_y * s * 0.95))
        if not alpha_mask[ly, lx]:
            continue
        nx = lx / float(W)
        ny = ly / float(max(1, canopy_y * s))
        sun = (1.0 - nx) * 0.58 + (1.0 - ny) * 0.42
        if sun > 0.56:
            col = palette["hi"] if rng.random() > 0.35 else palette["lit"]
        elif sun > 0.36:
            col = palette["mid"]
        else:
            col = palette["deep"]
        draw_leaf_dab(cd, lx, ly, rng.uniform(3.2 * s, 6.2 * s), col, rng.uniform(0, math.pi))

    # Crisp dark #181216 exterior contour around the entire ruffled crown
    canopy_inked = add_exterior_ink(canopy, thickness_px=3)
    base_canvas = Image.alpha_composite(base_canvas, canopy_inked)
    return downsample_premul(base_canvas, (out_w, out_h))


def make_usps_mailbox(out_w: int = 56, out_h: int = 74) -> Image.Image:
    s = 4  # extra crisp detail on compact mailbox
    W, H = out_w * s, out_h * s
    cx = W * 0.5
    base_y = 66 * s

    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # Soft cast shadow down-right
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.polygon([(cx - 10 * s, base_y), (cx + 16 * s, base_y - 2 * s), (cx + 25 * s, base_y + 4 * s), (cx - 1 * s, base_y + 6 * s)], fill=(22, 22, 28, 95))
    canvas = Image.alpha_composite(canvas, sh.filter(ImageFilter.GaussianBlur(2.5)))

    body = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(body)

    # Four short dark-steel legs
    for lx in (-12 * s, -4 * s, 5 * s, 11 * s):
        d.rectangle([cx + lx - 2 * s, base_y - 7 * s, cx + lx + 2 * s, base_y], fill=(26, 42, 68, 255))

    # Main 2.5D box body (left sunlit blue face + right shaded face)
    left_x = cx - 15 * s
    mid_x = cx + 2 * s
    right_x = cx + 15 * s
    top_box_y = base_y - 36 * s
    bot_box_y = base_y - 6 * s

    # Left/front face (facing SW slightly, sunlit)
    d.polygon([
        (left_x, top_box_y + 3 * s),
        (mid_x, top_box_y + 10 * s),
        (mid_x, bot_box_y + 2 * s),
        (left_x, bot_box_y - 5 * s),
    ], fill=(33, 68, 120, 255))

    # Right face (shaded)
    d.polygon([
        (mid_x, top_box_y + 10 * s),
        (right_x, top_box_y + 4 * s),
        (right_x, bot_box_y - 4 * s),
        (mid_x, bot_box_y + 2 * s),
    ], fill=(21, 44, 82, 255))

    # Curved arched dome top
    dome_top_y = base_y - 54 * s
    d.ellipse([left_x, dome_top_y, right_x, top_box_y + 12 * s], fill=(38, 78, 136, 255))
    # Shaded right curve of dome
    d.pieslice([left_x, dome_top_y, right_x, top_box_y + 12 * s], start=-65, end=95, fill=(22, 48, 88, 255))
    # Lit top specular crest
    d.arc([left_x + 3 * s, dome_top_y + 3 * s, right_x - 3 * s, top_box_y + 8 * s], start=195, end=315, fill=(96, 136, 192, 255), width=3)

    # White USPS horizontal stripe & emblem band across front-left face
    d.polygon([
        (left_x + 1 * s, bot_box_y - 24 * s),
        (mid_x - 1 * s, bot_box_y - 17 * s),
        (mid_x - 1 * s, bot_box_y - 14 * s),
        (left_x + 1 * s, bot_box_y - 21 * s),
    ], fill=(232, 238, 246, 255))
    d.polygon([
        (mid_x, bot_box_y - 17 * s),
        (right_x - 1 * s, bot_box_y - 22 * s),
        (right_x - 1 * s, bot_box_y - 19 * s),
        (mid_x, bot_box_y - 14 * s),
    ], fill=(176, 190, 210, 255))

    # White small red-accented eagle emblem mark on front face
    d.polygon([
        (left_x + 5 * s, bot_box_y - 19 * s),
        (left_x + 12 * s, bot_box_y - 16 * s),
        (left_x + 11 * s, bot_box_y - 11 * s),
        (left_x + 4 * s, bot_box_y - 14 * s),
    ], fill=(235, 240, 248, 255))
    d.line([(left_x + 5 * s, bot_box_y - 16 * s), (left_x + 11 * s, bot_box_y - 13 * s)], fill=(196, 52, 46, 255), width=2)

    # Curved mail-drop chute hood & pull handle on upper front
    d.polygon([
        (left_x + 2 * s, top_box_y - 1 * s),
        (mid_x - 1 * s, top_box_y + 6 * s),
        (mid_x - 1 * s, top_box_y + 13 * s),
        (left_x + 2 * s, top_box_y + 6 * s),
    ], fill=(16, 32, 62, 255))
    d.line([(left_x + 4 * s, top_box_y + 2 * s), (mid_x - 3 * s, top_box_y + 8 * s)], fill=(190, 206, 224, 255), width=3)

    # Crisp inner corner seam
    d.line([(mid_x, top_box_y + 10 * s), (mid_x, bot_box_y + 2 * s)], fill=(18, 26, 40, 200), width=2)

    inked = add_exterior_ink(body, thickness_px=4)
    canvas = Image.alpha_composite(canvas, inked)
    return downsample_premul(canvas, (out_w, out_h))


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    specs = [
        ("street_tree_zelkova.png", 192, 248, 236, 166, 101, "zelkova", {
            "bark_lit": (122, 92, 68, 255), "bark_mid": (96, 70, 52, 255), "bark_dark": (66, 48, 38, 255),
            "deep": (42, 72, 44, 255), "shade": (60, 98, 56, 255), "mid": (78, 122, 64, 255),
            "lit": (118, 162, 82, 255), "hi": (146, 184, 98, 255),
        }, False),
        ("street_tree_pear.png", 212, 278, 264, 184, 202, "pear", {
            "bark_lit": (118, 86, 62, 255), "bark_mid": (90, 64, 48, 255), "bark_dark": (62, 44, 34, 255),
            "deep": (38, 68, 44, 255), "shade": (56, 94, 58, 255), "mid": (74, 118, 66, 255),
            "lit": (116, 158, 82, 255), "hi": (150, 188, 100, 255),
        }, False),
        ("street_tree_oak.png", 204, 256, 244, 172, 303, "oak", {
            "bark_lit": (110, 82, 64, 255), "bark_mid": (82, 60, 48, 255), "bark_dark": (54, 40, 32, 255),
            "deep": (44, 68, 38, 255), "shade": (66, 96, 52, 255), "mid": (86, 120, 60, 255),
            "lit": (128, 160, 76, 255), "hi": (162, 188, 94, 255),
        }, False),
        ("street_tree_planetree.png", 228, 284, 270, 186, 404, "planetree", {
            "bark_lit": (156, 146, 124, 255), "bark_mid": (120, 112, 92, 255), "bark_dark": (84, 76, 64, 255),
            "deep": (46, 76, 46, 255), "shade": (64, 104, 60, 255), "mid": (84, 128, 68, 255),
            "lit": (124, 166, 86, 255), "hi": (156, 192, 104, 255),
        }, True),
    ]
    for name, w, h, ay, cy, seed, shape, pal, mottled in specs:
        im = make_tree(w, h, ay, cy, seed, shape, pal, mottled_bark=mottled)
        im.save(OUT_DIR / name)
        print(f"Wrote {OUT_DIR / name}: {im.size}")

    box = make_usps_mailbox(56, 74)
    box.save(OUT_DIR / "usps_mailbox.png")
    print(f"Wrote {OUT_DIR / 'usps_mailbox.png'}: {box.size}")


if __name__ == "__main__":
    main()
