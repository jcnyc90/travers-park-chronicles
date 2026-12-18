/**
 * Pre-Baked 8-Direction (360°) Sprite Sheet Cache (ARCHITECTURE.md §4)
 * Slices real nb3-pixel-character-craft PNG sprite sheets (iso8 / quad_iso8) once at startup
 * into cached Uint32Array buffers with explicit foot anchors for zero-GC pixel-exact Depth16 blitting.
 */
export const ISO8_DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];

function bakeCanvasToFrame(canvas, anchorX, anchorY) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return {
    w: canvas.width,
    h: canvas.height,
    anchorX,
    anchorY,
    u32: new Uint32Array(data.buffer.slice(0)),
  };
}

/**
 * Slices an 8-direction PNG sprite sheet + JSON metadata into cached Uint32Array frames.
 * @param {HTMLImageElement} img
 * @param {{ cellW: number, cellH: number, cols: number, rows: number, dirs: string[], anchorX: number, anchorY: number, fps?: number }} meta
 */
export function loadSpriteSheetSet(img, meta) {
  const { cellW, cellH, cols, dirs, anchorX, anchorY, fps = 8 } = meta;
  const full = document.createElement("canvas");
  full.width = img.naturalWidth || img.width;
  full.height = img.naturalHeight || img.height;
  const fctx = full.getContext("2d", { willReadFrequently: true });
  fctx.imageSmoothingEnabled = false;
  fctx.drawImage(img, 0, 0);

  const byDir = {};
  for (let row = 0; row < dirs.length; row++) {
    const dir = dirs[row];
    byDir[dir] = [];
    for (let col = 0; col < cols; col++) {
      const data = fctx.getImageData(col * cellW, row * cellH, cellW, cellH).data;
      byDir[dir].push({
        w: cellW,
        h: cellH,
        anchorX,
        anchorY,
        u32: new Uint32Array(data.buffer.slice(0)),
      });
    }
  }

  return {
    dirs: [...dirs],
    getFrame(facing, animT, moving) {
      const strip = byDir[facing] || byDir.s;
      if (!moving) return strip[0];
      return strip[Math.floor(animT * fps) % strip.length];
    },
  };
}

function mirrorFrameX(frame) {
  const { w, h, anchorX, anchorY, u32 } = frame;
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      out[row + (w - 1 - x)] = u32[row + x];
    }
  }
  return { w, h, anchorX: w - anchorX, anchorY, u32: out };
}

function drawFallbackBox(w, h, color, anchorX, anchorY) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  g.fillStyle = color;
  g.fillRect(2, 2, w - 4, h - 4);
  return bakeCanvasToFrame(c, anchorX, anchorY);
}

export function buildJusseliaSpriteSet() {
  const frame = drawFallbackBox(20, 32, "#3f5f87", 10, 30);
  const byDir = Object.fromEntries(ISO8_DIRS.map((d) => [d, [frame]]));
  return {
    dirs: ISO8_DIRS,
    getFrame(facing) { return (byDir[facing] || byDir.s)[0]; },
  };
}

export function buildSpencerSpriteSet() {
  const frame = drawFallbackBox(18, 16, "#d9a76c", 9, 14);
  const byDir = Object.fromEntries(ISO8_DIRS.map((d) => [d, [frame]]));
  return {
    dirs: ISO8_DIRS,
    getFrame(facing) { return (byDir[facing] || byDir.s)[0]; },
  };
}
