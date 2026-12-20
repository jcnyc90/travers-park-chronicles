/**
 * Pre-Baked 8-Direction (360°) Sprite Sheet Cache (ARCHITECTURE.md §4)
 * Slices real nb3-pixel-character-craft PNG sprite sheets (iso8 / quad_iso8) once at startup
 * into cached Uint32Array buffers with explicit foot anchors for zero-GC pixel-exact Depth16 blitting.
 */
export const ISO8_DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];

/**
 * Slices an 8-direction PNG sprite sheet + JSON metadata into cached Uint32Array frames.
 * @param {HTMLImageElement} img
 * @param {{ cellW: number, cellH: number, cols: number, rows: number, dirs: string[], anchorX: number, anchorY: number, idleFrames?: number[], fps?: number }} meta
 */
export function loadSpriteSheetSet(img, meta) {
  const { cellW, cellH, cols, dirs, anchorX, anchorY, fps = 8 } = meta;
  const full = document.createElement("canvas");
  full.width = img.naturalWidth || img.width;
  full.height = img.naturalHeight || img.height;
  const fctx = full.getContext("2d", { willReadFrequently: true });
  fctx.imageSmoothingEnabled = false;
  fctx.drawImage(img, 0, 0);

  const byDir = {}, idle = {};
  for (let row = 0; row < dirs.length; row++) {
    const dir = dirs[row];
    byDir[dir] = [];
    for (let col = 0; col < cols; col++) {
      const data = fctx.getImageData(col * cellW, row * cellH, cellW, cellH).data;
      const u32 = new Uint32Array(data.buffer);
      const shadow = groundFrame(u32, cellW, cellH, anchorX, anchorY);
      byDir[dir].push({
        w: cellW,
        h: cellH,
        anchorX,
        anchorY,
        u32, shadow,
      });
    }
    idle[dir] = byDir[dir][meta.idleFrames?.[row] ?? 0] ?? byDir[dir][0];
  }

  return {
    dirs: [...dirs],
    getFrame(facing, animT, moving) {
      if (!moving) return idle[facing] || idle.s;
      const strip = byDir[facing] || byDir.s;
      return strip[Math.floor(animT * fps) % strip.length];
    },
  };
}

// Register each walking pose once. Transparent cell padding varies, even
// within one direction. The projected world foot stays fixed through a turn.
export function groundFrame(pixels, w, h, anchorX, anchorY) {
  const soles = new Int16Array(w).fill(-1);
  let bottom = -1;
  for (let x = 0; x < w; x++) {
    for (let y = h - 1; y >= 0; y--) {
      if ((pixels[y * w + x] >>> 24) < 128) continue;
      soles[x] = y;
      bottom = Math.max(bottom, y);
      break;
    }
  }
  if (bottom < 0) return null;
  const shift = (anchorY - bottom) * w;
  if (shift > 0) pixels.copyWithin(shift, 0).fill(0, 0, shift);
  if (shift < 0) pixels.copyWithin(0, -shift).fill(0, shift);

  // Cache a soft footprint and a tighter contact patch along the lower
  // contour. Raised toes cast less shade. Overlapping patches use max
  // opacity so a wide shoe never becomes a solid black mark.
  const radius = Math.round(w * 0.15);
  const alpha = new Uint8Array(w * (2 * radius + 1));
  function shade(cx, cy, rx, ry, strength) {
    for (let y = Math.max(-radius, cy - ry); y <= Math.min(radius, cy + ry); y++) {
      for (let x = Math.max(0, cx - rx); x <= Math.min(w - 1, cx + rx); x++) {
        const fade = 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2;
        if (fade <= 0) continue;
        const i = (y + radius) * w + x;
        alpha[i] = Math.max(alpha[i], Math.round(strength * fade * fade));
      }
    }
  }
  shade(anchorX, -2, 2 * radius, radius, 75);
  for (let x = 0; x < w; x++) {
    const lift = bottom - soles[x];
    if (soles[x] < 0 || lift >= radius) continue;
    shade(x, 1 - lift, 7, 4, 155 * (1 - lift / radius));
  }
  return { alpha, radius };
}
