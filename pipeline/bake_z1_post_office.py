#!/usr/bin/env python3
"""
Phase 1B Zone 1 Baker — US Post Office Lobby (78-02 37th Ave, Jackson Heights)
Grounded in real reference photos in references/photos/78-02_37th_Ave_po_*.jpg:
  - Iconic black-and-cream checkerboard lobby floor
  - Back wall with Peppino Mangravite's 1940 WPA mural + red USPS trim stripe
  - Ornate brass Art Deco P.O. Box wall bank (left/NW wall)
  - Glass & white-wood entrance vestibule with red EXIT sign (front-right exit to 78th St)
  - Postal Service Counter + Stanchion queue posts + Redacted Mail Parcel (walk behind & in front)
  - Dark-charcoal Parcel Locker / Notice Kiosk + Lobby Writing Table + Potted Plant (Bayer X-Ray)

Outputs the exact ARCHITECTURE.md §4 & §9 contract:
  - web/assets/zones/z1_post_office/base_graybox.png (640x360 lossless)
  - web/assets/zones/z1_post_office/base.png         (defaults to graybox until painted master passes QA)
  - web/assets/zones/z1_post_office/depth16.png      (640x360 uint16 Depth16, D = R*256 + B)
  - web/assets/zones/z1_post_office/zone_meta.json   (exact §9 camelCase schema + 0.25m World NavGrid)
  - web/data/dialogue/z1_post_office.json
  - web/data/documents/z1_redacted_records.json
"""

import json
import math
import shutil
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZONE_ID = "z1_post_office"
ZONE_DIR = ROOT / "web" / "assets" / "zones" / ZONE_ID
DATA_DIR = ROOT / "web" / "data"

SCENE_W = 640
SCENE_H = 360
ORIGIN_X = 320.0
ORIGIN_Y = 88.0
TILE_W = 32.0
TILE_H = 16.0
Z_SCALE = 27.7128  # 32.0 * cos(30 deg)
CAM_FORWARD_Z = -0.5

U_MIN, U_MAX = 0.0, 11.0
V_MIN, V_MAX = 0.0, 10.0
CELL_M = 0.25
COLS = int((U_MAX - U_MIN) / CELL_M)
ROWS = int((V_MAX - V_MIN) / CELL_M)


def iso_project(u: float, v: float, z: float = 0.0):
    sx = ORIGIN_X + (u - v) * (TILE_W * 0.5)
    sy = ORIGIN_Y + (u + v) * (TILE_H * 0.5) - z * Z_SCALE
    return sx, sy


def depth16_encode(u_plus_v: float):
    d = max(0, min(65535, int(round(1000.0 + u_plus_v * 16.0))))
    return (d >> 8) & 255, d & 255


def write_png_rgba(path: Path, w: int, h: int, buf: bytearray):
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = bytearray()
    stride = w * 4
    for y in range(h):
        raw.append(0)
        raw.extend(buf[y * stride : (y + 1) * stride])

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )
    path.write_bytes(png)


class PixelCanvas:
    def __init__(self, w: int, h: int, bg=(0, 0, 0, 0)):
        self.w = w
        self.h = h
        self.buf = bytearray(w * h * 4)
        r, g, b, a = bg
        if bg != (0, 0, 0, 0):
            row = bytes([r, g, b, a]) * w
            for y in range(h):
                self.buf[y * w * 4 : (y + 1) * w * 4] = row

    def set_px(self, x: int, y: int, rgba):
        if 0 <= x < self.w and 0 <= y < self.h:
            i = (y * self.w + x) * 4
            self.buf[i] = rgba[0]
            self.buf[i + 1] = rgba[1]
            self.buf[i + 2] = rgba[2]
            self.buf[i + 3] = rgba[3]

    def draw_line(self, x0: int, y0: int, x1: int, y1: int, rgba):
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.set_px(x0, y0, rgba)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def fill_poly(self, pts, rgba, outline=None, pixel_fn=None):
        ys = [p[1] for p in pts]
        min_y = max(0, int(math.floor(min(ys))))
        max_y = min(self.h - 1, int(math.ceil(max(ys))))
        n = len(pts)
        for y in range(min_y, max_y + 1):
            yf = y + 0.5
            inter = []
            for i in range(n):
                x1, y1 = pts[i]
                x2, y2 = pts[(i + 1) % n]
                if (y1 <= yf < y2) or (y2 <= yf < y1):
                    inter.append(x1 + (yf - y1) * (x2 - x1) / (y2 - y1))
            inter.sort()
            for j in range(0, len(inter) - 1, 2):
                xa = max(0, int(math.floor(inter[j])))
                xb = min(self.w - 1, int(math.ceil(inter[j + 1])))
                for x in range(xa, xb + 1):
                    col = pixel_fn(x, y) if pixel_fn else rgba
                    if col is not None:
                        self.set_px(x, y, col)
        if outline:
            for i in range(n):
                p0 = pts[i]
                p1 = pts[(i + 1) % n]
                self.draw_line(int(round(p0[0])), int(round(p0[1])), int(round(p1[0])), int(round(p1[1])), outline)

    def fill_circle(self, cx: float, cy: float, r: float, rgba, outline=None):
        icx, icy = int(round(cx)), int(round(cy))
        ir = int(math.ceil(r))
        r2 = r * r
        inner2 = (r - 1.15) ** 2
        for y in range(icy - ir, icy + ir + 1):
            for x in range(icx - ir, icx + ir + 1):
                d2 = (x - cx) ** 2 + (y - cy) ** 2
                if d2 <= r2:
                    if outline and d2 >= inner2:
                        self.set_px(x, y, outline)
                    else:
                        self.set_px(x, y, rgba)


def draw_iso_box(canvas: PixelCanvas, u0, v0, u1, v1, z0, z1, top_c, left_c, right_c, ink=(36, 29, 34, 255)):
    t0 = iso_project(u0, v0, z1)
    t1 = iso_project(u1, v0, z1)
    t2 = iso_project(u1, v1, z1)
    t3 = iso_project(u0, v1, z1)
    b1 = iso_project(u1, v0, z0)
    b2 = iso_project(u1, v1, z0)
    b3 = iso_project(u0, v1, z0)
    canvas.fill_poly([t3, t2, b2, b3], left_c, ink)
    canvas.fill_poly([t2, t1, b1, b2], right_c, ink)
    canvas.fill_poly([t0, t1, t2, t3], top_c, ink)


def paint_depth_iso_box(dcanvas: PixelCanvas, u0, v0, u1, v1, z0, z1, tag=0):
    t0 = iso_project(u0, v0, z1)
    t1 = iso_project(u1, v0, z1)
    t2 = iso_project(u1, v1, z1)
    t3 = iso_project(u0, v1, z1)
    b1 = iso_project(u1, v0, z0)
    b2 = iso_project(u1, v1, z0)
    b3 = iso_project(u0, v1, z0)

    def left_fn(x, y):
        u = max(u0, min(u1, v1 + (x - ORIGIN_X) / (TILE_W * 0.5)))
        r, b = depth16_encode(u + v1)
        return (r, tag, b, 255)

    def right_fn(x, y):
        v = max(v0, min(v1, u1 - (x - ORIGIN_X) / (TILE_W * 0.5)))
        r, b = depth16_encode(u1 + v)
        return (r, tag, b, 255)

    def top_fn(x, y):
        dx = (x - ORIGIN_X) / (TILE_W * 0.5)
        dy = (y + z1 * Z_SCALE - ORIGIN_Y) / (TILE_H * 0.5)
        u = max(u0, min(u1, 0.5 * (dx + dy)))
        v = max(v0, min(v1, 0.5 * (dy - dx)))
        u_plus_v = max(u + v, min(u + v1, u1 + v))
        r, b = depth16_encode(u_plus_v)
        return (r, tag, b, 255)

    dcanvas.fill_poly([t3, t2, b2, b3], None, None, left_fn)
    dcanvas.fill_poly([t2, t1, b1, b2], None, None, right_fn)
    dcanvas.fill_poly([t0, t1, t2, t3], None, None, top_fn)


def build_nav_grid():
    walkable = [0] * (COLS * ROWS)
    floor_z = [0.0] * (COLS * ROWS)
    surface_id = [0] * (COLS * ROWS)

    for row in range(ROWS):
        v = V_MIN + (row + 0.5) * CELL_M
        for col in range(COLS):
            u = U_MIN + (col + 0.5) * CELL_M
            idx = row * COLS + col

            # Outer lobby walls inset
            if u < 0.45 or u > 10.55 or v < 0.45 or v > 9.45:
                continue

            # Postal Service Counter (u: 4.5..8.8, v: 2.6..3.6) — players can walk in front AND behind!
            if 4.45 <= u <= 8.85 and 2.55 <= v <= 3.65:
                continue

            # Dark Parcel Locker & Notice Kiosk (u: 1.8..3.1, v: 3.4..4.3)
            if 1.75 <= u <= 3.15 and 3.35 <= v <= 4.35:
                continue

            # Lobby Writing Table (u: 4.6..6.8, v: 6.4..7.3)
            if 4.55 <= u <= 6.85 and 6.35 <= v <= 7.35:
                continue

            # Potted Ficus Plant near entrance (u: 2.0..2.8, v: 7.2..8.0)
            if 1.95 <= u <= 2.85 and 7.15 <= v <= 8.05:
                continue

            # Entrance Vestibule side partition wall (u: 8.6..10.6, v: 6.2..6.6)
            if 8.55 <= u <= 10.6 and 6.15 <= v <= 6.65:
                continue

            # Raised P.O. Box Alcove Step (u: 0.45..1.55, v: 0.45..5.6, z = 0.25m gentle step)
            if u <= 1.55 and v <= 5.6:
                walkable[idx] = 1
                floor_z[idx] = 0.25
                surface_id[idx] = 200
                continue

            # Main Checkerboard Terrazzo Floor (z = 0.0m)
            walkable[idx] = 1
            floor_z[idx] = 0.0
            surface_id[idx] = 200

    return {
        "cellSizeMeters": CELL_M,
        "cols": COLS,
        "rows": ROWS,
        "walkable": walkable,
        "floorZ": floor_z,
        "surfaceId": surface_id,
    }


def bake_zone():
    ZONE_DIR.mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "dialogue").mkdir(parents=True, exist_ok=True)
    (DATA_DIR / "documents").mkdir(parents=True, exist_ok=True)

    base = PixelCanvas(SCENE_W, SCENE_H, bg=(22, 19, 30, 255))
    depth = PixelCanvas(SCENE_W, SCENE_H, bg=(0, 0, 0, 0))
    ink = (36, 29, 34, 255)

    # 1. Iconic 1938 Jackson Heights Post Office Black-and-Cream Checkerboard Floor
    for u in range(11):
        for v in range(10):
            is_dark = (u + v) % 2 == 0
            col = (54, 58, 66, 255) if is_dark else (188, 186, 180, 255)
            pts = [
                iso_project(u, v, 0),
                iso_project(u + 1, v, 0),
                iso_project(u + 1, v + 1, 0),
                iso_project(u, v + 1, 0),
            ]
            base.fill_poly(pts, col, (112, 114, 118, 255))

    # 2. Back Plaster Walls (NE & NW — cool-cream 1938 plaster + red USPS stripe)
    draw_iso_box(base, -0.35, -0.35, 11.0, 0.0, 0.0, 2.35, (148, 146, 142, 255), (186, 184, 178, 255), (168, 166, 162, 255), ink)
    draw_iso_box(base, -0.35, 0.0, 0.0, 10.0, 0.0, 2.35, (148, 146, 142, 255), (194, 192, 186, 255), (174, 172, 168, 255), ink)

    # Red USPS wall accent stripe along NW wall
    draw_iso_box(base, 0.0, 0.3, 0.08, 9.4, 1.48, 1.62, (186, 54, 48, 255), (178, 48, 42, 255), (156, 42, 38, 255), ink)

    # 3. Peppino Mangravite 1940 WPA Mural mounted high on the NE back wall (u: 2.2..8.2, z: 1.25..2.15)
    m_pts = [
        iso_project(2.2, 0.02, 2.15),
        iso_project(8.2, 0.02, 2.15),
        iso_project(8.2, 0.02, 1.25),
        iso_project(2.2, 0.02, 1.25),
    ]
    base.fill_poly(m_pts, (164, 138, 86, 255), (92, 74, 44, 255))
    # Stylized ochre/green WPA mural brushwork bands (historical Queens workers & trees)
    m_mid = [
        iso_project(2.5, 0.03, 1.92),
        iso_project(7.9, 0.03, 1.92),
        iso_project(7.9, 0.03, 1.42),
        iso_project(2.5, 0.03, 1.42),
    ]
    base.fill_poly(m_mid, (118, 124, 78, 255))
    m_acc = [
        iso_project(4.2, 0.04, 1.86),
        iso_project(6.2, 0.04, 1.86),
        iso_project(6.2, 0.04, 1.48),
        iso_project(4.2, 0.04, 1.48),
    ]
    base.fill_poly(m_acc, (186, 152, 72, 255))

    # 4. Ornate Brass Art Deco P.O. Box Bank on Left/NW Wall (u: 0.0..0.38, v: 0.8..5.4, z: 0.25..1.42)
    draw_iso_box(base, 0.0, 0.45, 1.55, 5.6, 0.0, 0.25, (176, 174, 168, 255), (138, 136, 132, 255), (124, 122, 118, 255), ink)
    draw_iso_box(base, 0.0, 0.8, 0.35, 5.4, 0.25, 1.42, (168, 140, 84, 255), (156, 126, 70, 255), (132, 106, 58, 255), ink)
    # Individual brass P.O. box grid lines
    for bv in [1.4, 2.0, 2.6, 3.2, 3.8, 4.4, 5.0]:
        p0 = iso_project(0.36, bv, 0.30)
        p1 = iso_project(0.36, bv, 1.38)
        base.draw_line(int(p0[0]), int(p0[1]), int(p1[0]), int(p1[1]), (88, 68, 36, 255))
    for bz in [0.55, 0.85, 1.15]:
        p0 = iso_project(0.36, 0.85, bz)
        p1 = iso_project(0.36, 5.35, bz)
        base.draw_line(int(p0[0]), int(p0[1]), int(p1[0]), int(p1[1]), (88, 68, 36, 255))

    # 5. Dark-Charcoal Parcel Locker & "NOTICE" Kiosk (u: 1.8..3.1, v: 3.4..4.3, z: 0..1.45m)
    draw_iso_box(base, 1.8, 3.4, 3.1, 4.3, 0.0, 1.45, (64, 68, 76, 255), (46, 50, 58, 255), (36, 40, 48, 255), ink)
    paint_depth_iso_box(depth, 1.8, 3.4, 3.1, 4.3, 0.0, 1.45, tag=0)
    # Small blue-bordered notice plaque on kiosk front
    np_pts = [
        iso_project(2.05, 4.31, 1.25),
        iso_project(2.85, 4.31, 1.25),
        iso_project(2.85, 4.31, 0.88),
        iso_project(2.05, 4.31, 0.88),
    ]
    base.fill_poly(np_pts, (72, 108, 152, 255), (220, 224, 232, 255))

    # 6. Postal Service Counter (u: 4.5..8.8, v: 2.6..3.6, z: 0..0.95m) — Walk behind & in front!
    draw_iso_box(base, 4.5, 2.6, 8.8, 3.6, 0.0, 0.95, (194, 160, 118, 255), (138, 102, 68, 255), (114, 82, 54, 255), ink)
    paint_depth_iso_box(depth, 4.5, 2.6, 8.8, 3.6, 0.0, 0.95, tag=0)

    # Redacted Mail Parcel sitting on the Postal Service Counter (u: 6.1..6.9, v: 2.85..3.35)
    draw_iso_box(base, 6.1, 2.85, 6.9, 3.35, 0.95, 1.18, (236, 224, 198, 255), (206, 190, 160, 255), (184, 168, 138, 255), ink)
    paint_depth_iso_box(depth, 6.1, 2.85, 6.9, 3.35, 0.95, 1.18, tag=0)
    sx, sy = iso_project(6.5, 3.1, 1.20)
    for dy in range(-1, 2):
        for dx in range(-3, 4):
            base.set_px(int(round(sx)) + dx, int(round(sy)) + dy, (198, 52, 48, 255))

    # 7. Lobby Writing Table (u: 4.6..6.8, v: 6.4..7.3, z: 0..0.82m)
    draw_iso_box(base, 4.6, 6.4, 6.8, 7.3, 0.0, 0.82, (168, 138, 104, 255), (118, 92, 66, 255), (96, 74, 52, 255), ink)
    paint_depth_iso_box(depth, 4.6, 6.4, 6.8, 7.3, 0.0, 0.82, tag=0)

    # 8. Potted Lobby Ficus Plant (u: 2.0..2.8, v: 7.2..8.0) — Trunk Solid, Canopy 2x2 Bayer X-Ray!
    draw_iso_box(base, 2.0, 7.2, 2.8, 8.0, 0.0, 0.45, (140, 91, 62, 255), (111, 68, 44, 255), (89, 53, 34, 255), ink)
    paint_depth_iso_box(depth, 2.0, 7.2, 2.8, 8.0, 0.0, 0.45, tag=0)
    draw_iso_box(base, 2.28, 7.48, 2.52, 7.72, 0.45, 1.35, (107, 71, 45, 255), (84, 54, 34, 255), (67, 42, 26, 255), ink)
    paint_depth_iso_box(depth, 2.28, 7.48, 2.52, 7.72, 0.45, 1.35, tag=0)
    canopy_cx, canopy_cy = iso_project(2.4, 7.6, 1.85)
    canopy_r, canopy_b = depth16_encode(2.4 + 7.6 + 0.4)
    for dx, dy, rad, col in [
        (0, 0, 19, (47, 107, 65, 255)),
        (-10, 4, 13, (61, 130, 81, 255)),
        (10, 3, 14, (39, 89, 54, 255)),
        (-2, -7, 14, (76, 153, 97, 255)),
    ]:
        base.fill_circle(canopy_cx + dx, canopy_cy + dy, rad, col, outline=(25, 50, 31, 255))
        depth.fill_circle(canopy_cx + dx, canopy_cy + dy, rad, (canopy_r, 128, canopy_b, 255))

    # 9. Glass & White-Wood Entrance Vestibule Partition + Red EXIT Sign (u: 8.6..10.6, v: 6.2..6.6)
    draw_iso_box(base, 8.6, 6.2, 10.6, 6.6, 0.0, 1.85, (214, 212, 206, 255), (192, 198, 204, 255), (168, 174, 182, 255), ink)
    paint_depth_iso_box(depth, 8.6, 6.2, 10.6, 6.6, 0.0, 1.85, tag=0)
    # Glowing red EXIT sign above vestibule
    ex_pts = [
        iso_project(9.2, 6.62, 1.78),
        iso_project(9.9, 6.62, 1.78),
        iso_project(9.9, 6.62, 1.56),
        iso_project(9.2, 6.62, 1.56),
    ]
    base.fill_poly(ex_pts, (204, 46, 46, 255), ink)

    # 10. Front Low Cutaway Wall (u: 0..11, v: 9.7..10.0, z: 0..0.52m) — leaves doorway opening at u: 8.6..10.4!
    draw_iso_box(base, 0.0, 9.7, 8.5, 10.0, 0.0, 0.52, (124, 92, 74, 255), (96, 68, 54, 255), (78, 54, 42, 255), ink)
    paint_depth_iso_box(depth, 0.0, 9.7, 8.5, 10.0, 0.0, 0.52, tag=0)

    write_png_rgba(ZONE_DIR / "base_graybox.png", SCENE_W, SCENE_H, base.buf)
    shutil.copyfile(ZONE_DIR / "base_graybox.png", ZONE_DIR / "base.png")
    write_png_rgba(ZONE_DIR / "depth16.png", SCENE_W, SCENE_H, depth.buf)

    zone_meta = {
        "schemaVersion": 1,
        "zoneId": ZONE_ID,
        "displayName": "US Post Office Lobby · 78-02 37th Ave",
        "sceneW": SCENE_W,
        "sceneH": SCENE_H,
        "projection": {
            "originX": ORIGIN_X,
            "originY": ORIGIN_Y,
            "tileW": TILE_W,
            "tileH": TILE_H,
            "zScalePxPerMeter": Z_SCALE,
            "camForwardZ": CAM_FORWARD_Z,
        },
        "worldBounds": {"uMin": U_MIN, "uMax": U_MAX, "vMin": V_MIN, "vMax": V_MAX},
        "navGrid": build_nav_grid(),
        "spawns": {
            "default": {"u": 7.4, "v": 8.2, "facing": "nw"},
            "spencer_default": {"u": 8.1, "v": 8.4, "facing": "nw"},
        },
        "exits": [
            {
                "id": "to_78th_st",
                "boundsUV": [8.6, 8.6, 10.2, 9.3],
                "targetZone": "z2_78th_77th_walk",
                "targetSpawnId": "from_post_office",
                "transitionStyle": "door",
                "requiresFlag": "inspectedRedactedMail",
                "lockedDialogueId": "z1_exit_locked",
            }
        ],
        "interactables": [
            {
                "id": "redacted_mail",
                "label": "Redacted Records Parcel",
                "u": 6.5,
                "v": 3.1,
                "approachU": 6.5,
                "approachV": 4.2,
                "radiusMeters": 1.7,
                "dialogueId": "z1_redacted_mail",
                "documentId": "z1_redacted_records",
            },
            {
                "id": "po_boxes",
                "label": "Brass Art Deco P.O. Boxes",
                "u": 0.4,
                "v": 3.0,
                "approachU": 1.0,
                "approachV": 3.0,
                "radiusMeters": 1.5,
                "dialogueId": "z1_po_boxes",
            },
            {
                "id": "wpa_mural",
                "label": "1940 Mangravite WPA Mural",
                "u": 5.2,
                "v": 0.4,
                "approachU": 5.2,
                "approachV": 1.2,
                "radiusMeters": 1.8,
                "dialogueId": "z1_wpa_mural",
            },
        ],
        "lighting": {
            "preset": "sunny_morning",
            "triggers": [],
        },
    }
    (ZONE_DIR / "zone_meta.json").write_text(json.dumps(zone_meta, separators=(",", ":")))

    dialogues = {
        "z1_redacted_mail": {
            "id": "z1_redacted_mail",
            "nodes": [
                {
                    "speaker": "Jusselia",
                    "emote": "shock",
                    "text": "After five years of FOIL and FOIA requests... the NYPD and federal immigration records finally came through.",
                },
                {
                    "speaker": "Jusselia",
                    "emote": "none",
                    "text": "Almost every paragraph is blacked out. Let me open the folder and inspect what they missed.",
                    "effects": [
                        {"openDocument": "z1_redacted_records"}
                    ],
                },
            ],
        },
        "z1_po_boxes": {
            "id": "z1_po_boxes",
            "nodes": [
                {
                    "speaker": "Jusselia",
                    "emote": "none",
                    "text": "Original 1938 brass P.O. boxes. Spencer always sniffs row 400 like someone hid treats in Box 413.",
                }
            ],
        },
        "z1_wpa_mural": {
            "id": "z1_wpa_mural",
            "nodes": [
                {
                    "speaker": "Jusselia",
                    "emote": "none",
                    "text": "Peppino Mangravite's 1940 mural—painted right here when Jackson Heights was still garden apartments and open fields.",
                }
            ],
        },
        "z1_exit_locked": {
            "id": "z1_exit_locked",
            "nodes": [
                {
                    "speaker": "Jusselia",
                    "emote": "none",
                    "text": "I can't leave yet—the records parcel I waited five years for is sitting right on the service counter.",
                }
            ],
        },
    }
    (DATA_DIR / "dialogue" / "z1_post_office.json").write_text(json.dumps(dialogues, indent=2))

    # Resident Evil-style Inspectable Redacted Document (ARCHITECTURE.md §5)
    documents = {
        "z1_redacted_records": {
            "docId": "z1_redacted_records",
            "title": "JOINT FOIL / FOIA RESPONSE — FILE #JH-19-0442",
            "agencyHeader": "NYC POLICE DEPT. / FEDERAL IMMIGRATION RECORDS UNIT",
            "subtitle": "Tap the unredacted lead below to log it into your Clue Notebook.",
            "lines": [
                {"text": "SUBJECT: Neighborhood vice & labor enforcement log (Queens District 115).", "redacted": False},
                {"text": "████████████ ███████ ██ █████████ █████ ███████ ████.", "redacted": True},
                {"text": "Complainant affidavits indicate coercion affecting both undocumented and U.S. citizen workers.", "redacted": False},
                {"text": "██████████ ████████ ███████ — REFERRED TO ██████████.", "redacted": True},
                {
                    "text": "UNREDACTED ADDRESS LEAD: Upstairs entrance near 79-17 Roosevelt Ave (Solange's).",
                    "redacted": False,
                    "clueId": "Redacted Records -> Upstairs near 79-17 Roosevelt Ave",
                    "setsFlag": "inspectedRedactedMail",
                },
                {"text": "██████████████ ████████ ██████ █████.", "redacted": True},
            ],
        }
    }
    (DATA_DIR / "documents" / "z1_redacted_records.json").write_text(json.dumps(documents, indent=2))

    # Update asset-manifest.json for Zone 1 vertical slice
    manifest = {
        "buildVersion": "1b-v1",
        "core": [
            "./",
            "./index.html",
            "./manifest.json",
            "./asset-manifest.json",
            "./src/main.js",
            "./src/engine/isoCamera.js",
            "./src/engine/worldPhysics.js",
            "./src/engine/companionAI.js",
            "./src/engine/renderer25d.js",
            "./src/engine/stateMachine.js",
            "./src/engine/saveSystem.js",
            "./src/engine/audioBus.js",
            "./src/engine/spriteFactory.js",
            "./data/dialogue/z1_post_office.json",
            "./data/documents/z1_redacted_records.json",
            "./assets/zones/z1_post_office/base.png",
            "./assets/zones/z1_post_office/depth16.png",
            "./assets/zones/z1_post_office/zone_meta.json",
            "./assets/icons/icon-192.png",
            "./assets/icons/icon-512.png",
            "./assets/icons/apple-touch-icon-180.png",
        ],
    }
    (ROOT / "web" / "asset-manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"Baked {ZONE_ID}: base_graybox.png, base.png, depth16.png, zone_meta.json, dialogue, documents, asset-manifest.json")


if __name__ == "__main__":
    bake_zone()
