/**
 * Pre-Baked Sprite Sheet Cache (ARCHITECTURE.md §4)
 * Pre-renders Phase 1A placeholder sprites once at startup into cached Uint32Array frames
 * with explicit foot anchors (anchorX, anchorY). Phase 1B nb3-pixel-character-craft PNG sheets
 * swap into this exact same { w, h, anchorX, anchorY, u32 } frame contract with zero engine edits.
 */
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

export function buildJusseliaSpriteSet() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const c = document.createElement("canvas");
    c.width = 18;
    c.height = 28;
    const g = c.getContext("2d");
    const bob = i === 1 || i === 3 ? -1 : 0;
    const legL = i === 1 ? 1 : i === 3 ? -1 : 0;
    const legR = -legL;

    // Boots + Jeans
    g.fillStyle = "#241d22";
    g.fillRect(5, 22 + Math.max(0, legL), 3, 5);
    g.fillRect(10, 22 + Math.max(0, legR), 3, 5);
    g.fillStyle = "#3f5f87";
    g.fillRect(5, 17, 8, 6);

    // Crewneck + olive backpack straps
    g.fillStyle = "#25222b";
    g.fillRect(4, 11 + bob, 10, 7);
    g.fillStyle = "#6c7a49";
    g.fillRect(3, 12 + bob, 2, 5);
    g.fillRect(13, 12 + bob, 2, 5);

    // Curly hair bun + face + bronze glasses
    g.fillStyle = "#2b1c18";
    g.fillRect(6, 1 + bob, 6, 4);
    g.fillRect(4, 4 + bob, 10, 7);
    g.fillStyle = "#c98f68";
    g.fillRect(5, 6 + bob, 8, 5);
    g.fillStyle = "#b58546";
    g.fillRect(5, 7 + bob, 3, 2);
    g.fillRect(10, 7 + bob, 3, 2);
    g.fillStyle = "#1b141a";
    g.fillRect(6, 8 + bob, 1, 1);
    g.fillRect(11, 8 + bob, 1, 1);

    frames.push(bakeCanvasToFrame(c, 9, 26));
  }
  return {
    getFrame(animT, moving) {
      if (!moving) return frames[0];
      const idx = Math.floor(animT * 8) % frames.length;
      return frames[idx];
    },
  };
}

export function buildSpencerSpriteSet() {
  const frames = [];
  for (let i = 0; i < 4; i++) {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 14;
    const g = c.getContext("2d");
    const bob = i === 1 || i === 3 ? -1 : 0;

    g.fillStyle = "#241d22";
    g.fillRect(2, 4 + bob, 11, 8);
    g.fillStyle = "#d9a76c";
    g.fillRect(3, 5 + bob, 9, 6);
    g.fillStyle = "#e8bc84";
    g.fillRect(9, 2 + bob, 5, 5);
    g.fillRect(1, 4 + bob, 3, 3);
    g.fillStyle = "#1d1414";
    g.fillRect(12, 4 + bob, 1, 1);
    g.fillRect(14, 5 + bob, 1, 1);
    g.fillStyle = "#b5824c";
    g.fillRect(4, 11 + (i === 1 ? -1 : 0), 2, 2);
    g.fillRect(9, 11 + (i === 3 ? -1 : 0), 2, 2);

    frames.push(bakeCanvasToFrame(c, 8, 12));
  }
  return {
    getFrame(animT, moving) {
      if (!moving) return frames[0];
      const idx = Math.floor(animT * 9) % frames.length;
      return frames[idx];
    },
  };
}
