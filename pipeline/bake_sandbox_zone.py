#!/usr/bin/env python3
"""
Phase 1A Sandbox Zone Baker — Travers Park Chronicles
Generates the exact ARCHITECTURE.md file contract for Zone 1 Sandbox:
  - web/assets/zones/z1_post_office_sandbox/base.png     (640x360 lossless RGB)
  - web/assets/zones/z1_post_office_sandbox/depth16.png  (640x360 lossless RGBA, D = R*256 + B)
  - web/assets/zones/z1_post_office_sandbox/zone_meta.json (exact §9 camelCase schema + 0.25m World NavGrid)
  - web/data/dialogue/z1_redacted_mail.json
  - web/assets/icons/icon-192.png, icon-512.png, apple-touch-icon-180.png
  - web/asset-manifest.json

Zero hardcoded geometry in web/src/engine/. Phase 1B painted art drops into these exact files.
"""

import json
import math
import os
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ZONE_ID = "z1_post_office_sandbox"
ZONE_DIR = ROOT / "web" / "assets" / "zones" / ZONE_ID
DATA_DIR = ROOT / "web" / "data"
ICON_DIR = ROOT / "web" / "assets" / "icons"

SCENE_W = 640
SCENE_H = 360
ORIGIN_X = 320.0
ORIGIN_Y = 92.0
TILE_W = 32.0
TILE_H = 16.0
Z_SCALE = 27.7128  # 32.0 * cos(30 deg) — exact Three.js 30-deg ortho vertical projection
CAM_FORWARD_Z = -0.5

U_MIN, U_MAX = 0.0, 10.0
V_MIN, V_MAX = 0.0, 10.0
CELL_M = 0.25
COLS = int((U_MAX - U_MIN) / CELL_M)
ROWS = int((V_MAX - V_MIN) / CELL_M)


def iso_project(u: float, v: float, z: float = 0.0):
    sx = ORIGIN_X + (u - v) * (TILE_W * 0.5)
    sy = ORIGIN_Y + (u + v) * (TILE_H * 0.5) - z * Z_SCALE
    return sx, sy


def depth16_encode(u_plus_v: float):
    # Monotonic uint16 depth along orthographic view axis (0.0625m precision, supports 4000m+ zones)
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
        xs = [p[0] for p in pts]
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
    """
    Encode spatially varying Depth16 across the box's front faces and top face
    so actors walking alongside either side of a long counter sort with 1px precision.
    """
    t0 = iso_project(u0, v0, z1)
    t1 = iso_project(u1, v0, z1)
    t2 = iso_project(u1, v1, z1)
    t3 = iso_project(u0, v1, z1)
    b1 = iso_project(u1, v0, z0)
    b2 = iso_project(u1, v1, z0)
    b3 = iso_project(u0, v1, z0)

    # Left face (v = v1, u varies u0..u1): derive u from sx -> u = v1 + (sx - ORIGIN_X) / (TILE_W/2)
    def left_fn(x, y):
        u = max(u0, min(u1, v1 + (x - ORIGIN_X) / (TILE_W * 0.5)))
        r, b = depth16_encode(u + v1)
        return (r, tag, b, 255)

    # Right face (u = u1, v varies v0..v1): derive v from sx -> v = u1 - (sx - ORIGIN_X) / (TILE_W/2)
    def right_fn(x, y):
        v = max(v0, min(v1, u1 - (x - ORIGIN_X) / (TILE_W * 0.5)))
        r, b = depth16_encode(u1 + v)
        return (r, tag, b, 255)

    # Top face: invert (sx, sy) at z=z1 to (u, v)
    def top_fn(x, y):
        dx = (x - ORIGIN_X) / (TILE_W * 0.5)
        dy = (y + z1 * Z_SCALE - ORIGIN_Y) / (TILE_H * 0.5)
        u = max(u0, min(u1, 0.5 * (dx + dy)))
        v = max(v0, min(v1, 0.5 * (dy - dx)))
        # Clamp to the front-facing plane so the top never under-occludes an actor directly behind the box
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

            # Outer room walls margin (0.25m inset)
            if u < 0.35 or u > 9.65 or v < 0.35 or v > 9.55:
                continue

            # Central Post Office Service Counter obstacle (u: 5.5..8.8, v: 4.6..5.6)
            if 5.45 <= u <= 8.85 and 4.55 <= v <= 5.65:
                continue

            # Potted Lobby Tree planter obstacle (u: 3.0..3.8, v: 7.2..8.0)
            if 2.95 <= u <= 3.85 and 7.15 <= v <= 8.05:
                continue

            # Mezzanine wooden railing obstacle on raised deck front edge (u: 0.25..4.15, v: 4.9..5.25)
            if 0.25 <= u <= 4.25 and 4.88 <= v <= 5.30:
                continue

            # Raised Mail Mezzanine Deck (u: 0.35..4.2, v: 0.35..4.88, z = 1.0m)
            if u <= 4.20 and v < 4.88:
                walkable[idx] = 1
                floor_z[idx] = 1.0
                surface_id[idx] = 40  # wood
                continue

            # 2:1 Isometric Staircase (u: 4.2..5.8, v: 2.2..3.8, smooth z: 1.0m -> 0.0m)
            if 4.20 < u <= 5.80 and 2.20 <= v <= 3.80:
                t = (u - 4.20) / (5.80 - 4.20)
                walkable[idx] = 1
                floor_z[idx] = round(1.0 * (1.0 - t), 3)
                surface_id[idx] = 120  # stairs
                continue

            # Main Lobby Terrazzo Floor (z = 0.0m)
            walkable[idx] = 1
            floor_z[idx] = 0.0
            surface_id[idx] = 200  # stone/terrazzo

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
    ICON_DIR.mkdir(parents=True, exist_ok=True)

    base = PixelCanvas(SCENE_W, SCENE_H, bg=(25, 21, 34, 255))
    depth = PixelCanvas(SCENE_W, SCENE_H, bg=(0, 0, 0, 0))
    ink = (36, 29, 34, 255)

    # 1. Main Lobby Cool-Grey Architectural Terrazzo Floor (R - B <= 12 per ARCHITECTURE.md)
    for u in range(10):
        for v in range(10):
            col = (180, 178, 174, 255) if (u + v) % 2 == 0 else (171, 169, 166, 255)
            pts = [
                iso_project(u, v, 0),
                iso_project(u + 1, v, 0),
                iso_project(u + 1, v + 1, 0),
                iso_project(u, v + 1, 0),
            ]
            base.fill_poly(pts, col, (154, 152, 150, 255))

    # 2. Back Architectural Walls (North-West & North-East — brick + warm trim, non-occluding back walls)
    draw_iso_box(base, -0.3, -0.3, 10.0, 0.0, 0.0, 1.8, (111, 74, 60, 255), (142, 91, 71, 255), (124, 77, 59, 255), ink)
    draw_iso_box(base, -0.3, 0.0, 0.0, 10.0, 0.0, 1.8, (111, 74, 60, 255), (152, 99, 78, 255), (124, 77, 59, 255), ink)

    # 3. Raised Mail Mezzanine Deck (u: 0.2..4.2, v: 0.2..5.2, z: 0..1.0m)
    draw_iso_box(base, 0.2, 0.2, 4.2, 5.2, 0.0, 1.0, (204, 178, 138, 255), (150, 118, 82, 255), (128, 98, 66, 255), ink)
    # Note: floor deck top has depth.a = 0 so feet never clip! Only the front vertical drop wall below z=1.0 occludes ground actors behind it if needed.

    # 4. Working 2:1 Isometric Staircase (u: 4.2..5.8, v: 2.2..3.8, z: 1.0m -> 0.0m, 6 steps)
    steps = 6
    for s in range(steps):
        t0 = s / steps
        t1 = (s + 1) / steps
        u0 = 4.2 + t0 * 1.6
        u1 = 4.2 + t1 * 1.6
        z_top = 1.0 * (1.0 - t0)
        draw_iso_box(base, u0, 2.2, u1, 3.8, 0.0, z_top, (196, 168, 128, 255), (142, 108, 74, 255), (121, 89, 58, 255), ink)

    # 5. Walk-Behind Wooden Mezzanine Railing (solid occluder on top of z=1.0m deck!)
    draw_iso_box(base, 0.25, 4.95, 4.15, 5.20, 1.0, 1.85, (125, 83, 54, 255), (94, 61, 39, 255), (76, 48, 30, 255), ink)
    paint_depth_iso_box(depth, 0.25, 4.95, 4.15, 5.20, 1.0, 1.85, tag=0)

    # 6. Central Post Office Service Counter (u: 5.5..8.8, v: 4.6..5.6, z: 0..0.95m) — Walk behind & in front!
    draw_iso_box(base, 5.5, 4.6, 8.8, 5.6, 0.0, 0.95, (181, 137, 90, 255), (127, 88, 56, 255), (107, 72, 44, 255), ink)
    paint_depth_iso_box(depth, 5.5, 4.6, 8.8, 5.6, 0.0, 0.95, tag=0)

    # Redacted Mail Parcel on the counter (interactable prop)
    draw_iso_box(base, 6.8, 4.85, 7.5, 5.35, 0.95, 1.15, (232, 220, 196, 255), (201, 186, 157, 255), (180, 163, 134, 255), ink)
    paint_depth_iso_box(depth, 6.8, 4.85, 7.5, 5.35, 0.95, 1.15, tag=0)
    sx, sy = iso_project(7.15, 5.1, 1.18)
    for dy in range(-1, 2):
        for dx in range(-2, 3):
            base.set_px(int(round(sx)) + dx, int(round(sy)) + dy, (201, 59, 59, 255))

    # 7. Potted Lobby Tree (u: 3.0..3.8, v: 7.2..8.0) — Trunk = Solid (tag=0), Canopy = 2x2 Bayer X-Ray (tag=128)
    draw_iso_box(base, 3.0, 7.2, 3.8, 8.0, 0.0, 0.45, (140, 91, 62, 255), (111, 68, 44, 255), (89, 53, 34, 255), ink)
    paint_depth_iso_box(depth, 3.0, 7.2, 3.8, 8.0, 0.0, 0.45, tag=0)
    draw_iso_box(base, 3.28, 7.48, 3.52, 7.72, 0.45, 1.35, (107, 71, 45, 255), (84, 54, 34, 255), (67, 42, 26, 255), ink)
    paint_depth_iso_box(depth, 3.28, 7.48, 3.52, 7.72, 0.45, 1.35, tag=0)

    canopy_cx, canopy_cy = iso_project(3.4, 7.6, 1.85)
    canopy_r, canopy_b = depth16_encode(3.4 + 7.6 + 0.4)
    puffs = [
        (0, 0, 19, (47, 107, 65, 255)),
        (-10, 4, 13, (61, 130, 81, 255)),
        (10, 3, 14, (39, 89, 54, 255)),
        (-2, -7, 14, (76, 153, 97, 255)),
    ]
    for dx, dy, rad, col in puffs:
        base.fill_circle(canopy_cx + dx, canopy_cy + dy, rad, col, outline=(25, 50, 31, 255))
        depth.fill_circle(canopy_cx + dx, canopy_cy + dy, rad, (canopy_r, 128, canopy_b, 255))

    # 8. Front Low Cutaway Wall (u: 0..10, v: 9.75..10.0, z: 0..0.55m) — always foreground occlusion
    draw_iso_box(base, 0.0, 9.75, 10.0, 10.0, 0.0, 0.55, (122, 83, 67, 255), (94, 61, 48, 255), (77, 48, 37, 255), ink)
    paint_depth_iso_box(depth, 0.0, 9.75, 10.0, 10.0, 0.0, 0.55, tag=0)

    write_png_rgba(ZONE_DIR / "base.png", SCENE_W, SCENE_H, base.buf)
    write_png_rgba(ZONE_DIR / "depth16.png", SCENE_W, SCENE_H, depth.buf)

    zone_meta = {
        "schemaVersion": 1,
        "zoneId": ZONE_ID,
        "displayName": "US Post Office Lobby (Phase 1A)",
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
            "default": {"u": 4.6, "v": 6.6, "facing": "ne"},
            "spencer_default": {"u": 3.9, "v": 6.8, "facing": "ne"},
        },
        "exits": [
            {
                "id": "to_78th_st",
                "boundsUV": [4.0, 8.9, 6.0, 9.5],
                "targetZone": None,
                "targetSpawnId": "from_post_office",
                "transitionStyle": "door",
                "requiresFlag": "inspectedRedactedMail",
                "lockedDialogueId": "z1_exit_locked",
            }
        ],
        "interactables": [
            {
                "id": "redacted_mail",
                "label": "Redacted Mail Parcel",
                "u": 7.15,
                "v": 5.1,
                "approachU": 7.15,
                "approachV": 6.15,
                "radiusMeters": 1.6,
                "dialogueId": "z1_redacted_mail",
            }
        ],
        "lighting": {
            "preset": "sunny_morning",
            "triggers": [],
        },
    }
    (ZONE_DIR / "zone_meta.json").write_text(json.dumps(zone_meta, separators=(",", ":")))

    # Decoupled Dialogue Data (web/data/dialogue/)
    dialogues = {
        "z1_redacted_mail": {
            "id": "z1_redacted_mail",
            "nodes": [
                {
                    "speaker": "Jusselia",
                    "emote": "shock",
                    "text": "After five years of waiting... the federal and NYPD records finally arrived. Almost every line is blacked out.",
                },
                {
                    "speaker": "Jusselia",
                    "emote": "none",
                    "text": "Wait—there's one unredacted lead near 79-17 Roosevelt Ave. Spencer, looks like we're taking the long way down 77th St.",
                    "effects": [
                        {"setFlag": {"key": "inspectedRedactedMail", "value": True}},
                        {"addClue": "Redacted Records -> 79-17 Roosevelt Ave"},
                    ],
                },
            ],
        },
        "z1_exit_locked": {
            "id": "z1_exit_locked",
            "nodes": [
                {
                    "speaker": "Jusselia",
                    "emote": "none",
                    "text": "I shouldn't leave the Post Office yet—the parcel I've been waiting five years for is sitting right on the counter.",
                }
            ],
        },
    }
    (DATA_DIR / "dialogue" / "z1_sandbox.json").write_text(json.dumps(dialogues, indent=2))

    # Generate crisp PWA icons (180, 192, 512) so iOS Home Screen icon works offline
    for fname, size in [("apple-touch-icon-180.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)]:
        ic = PixelCanvas(size, size, bg=(26, 22, 34, 255))
        pad = size // 8
        # Gold isometric diamond badge
        cx, cy = size // 2, size // 2
        rx, ry = size // 2 - pad, (size // 2 - pad) // 2
        pts = [(cx, cy - ry), (cx + rx, cy), (cx, cy + ry), (cx - rx, cy)]
        ic.fill_poly(pts, (255, 215, 130, 255), (36, 29, 34, 255))
        # Inner emerald square
        irx, iry = rx // 2, ry // 2
        ipts = [(cx, cy - iry), (cx + irx, cy), (cx, cy + iry), (cx - irx, cy)]
        ic.fill_poly(ipts, (61, 130, 81, 255), (25, 50, 31, 255))
        write_png_rgba(ICON_DIR / fname, size, size, ic.buf)

    # Asset manifest for versioned Service Worker cache invalidation
    manifest = {
        "buildVersion": "1a-v1",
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
            "./data/dialogue/z1_sandbox.json",
            "./assets/zones/z1_post_office_sandbox/base.png",
            "./assets/zones/z1_post_office_sandbox/depth16.png",
            "./assets/zones/z1_post_office_sandbox/zone_meta.json",
            "./assets/icons/icon-192.png",
            "./assets/icons/icon-512.png",
            "./assets/icons/apple-touch-icon-180.png",
        ],
    }
    (ROOT / "web" / "asset-manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"Baked {ZONE_ID}: base.png, depth16.png, zone_meta.json, dialogue, icons, asset-manifest.json")


if __name__ == "__main__":
    bake_zone()
