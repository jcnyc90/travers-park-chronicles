/**
 * Pre-Baked 8-Direction (360°) Sprite Sheet Cache (ARCHITECTURE.md §4)
 * Slices real nb3-pixel-character-craft PNG sprite sheets (iso8 / quad_iso8) once at startup
 * into cached Uint32Array buffers with explicit foot anchors for zero-GC pixel-exact Depth16 blitting.
 */
export const ISO8_DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];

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
