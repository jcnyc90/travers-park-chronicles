/**
 * Pre-Baked 8-Direction (360°) Sprite Sheet Cache (ARCHITECTURE.md §4)
 * Pre-renders all 8 isometric directions (s, se, e, ne, n, nw, w, sw) × 4 walk frames once at startup
 * into cached Uint32Array buffers with explicit foot anchors.
 * Mirrors Phase 1B nb3-pixel-character-craft iso8 / quad_iso8 contract (including Back-View Zero-Eyes on n/ne/nw).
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

function drawJusseliaCanonical(dir, stepIdx) {
  const c = document.createElement("canvas");
  c.width = 18;
  c.height = 28;
  const g = c.getContext("2d");
  const bob = stepIdx === 1 || stepIdx === 3 ? -1 : 0;
  const legA = stepIdx === 1 ? 1 : stepIdx === 3 ? -1 : 0;
  const legB = -legA;

  const isSide = dir === "e";
  const isBack = dir === "n" || dir === "ne";
  const isDiagFront = dir === "se";
  const isDiagBack = dir === "ne";

  // Boots & Jeans
  g.fillStyle = "#241d22";
  if (isSide) {
    g.fillRect(6 + legA, 22, 4, 5);
    g.fillRect(8 + legB, 22, 4, 5);
    g.fillStyle = "#3f5f87";
    g.fillRect(6, 17, 6, 6);
  } else {
    g.fillRect(5, 22 + Math.max(0, legA), 3, 5);
    g.fillRect(10, 22 + Math.max(0, legB), 3, 5);
    g.fillStyle = "#3f5f87";
    g.fillRect(5, 17, 8, 6);
  }

  // Olive Backpack behind torso for E (left side = back)
  if (isSide) {
    g.fillStyle = "#5c6a3c";
    g.fillRect(3, 11 + bob, 4, 7);
    g.fillStyle = "#241d22";
    g.fillRect(3, 11 + bob, 1, 7);
  }

  // Crewneck Torso
  g.fillStyle = "#25222b";
  if (isSide) {
    g.fillRect(6, 11 + bob, 7, 7);
  } else {
    g.fillRect(4, 11 + bob, 10, 7);
  }

  // Backpack placement based on direction
  if (dir === "n") {
    // Full back view: olive backpack centered on back
    g.fillStyle = "#6c7a49";
    g.fillRect(5, 11 + bob, 8, 7);
    g.fillStyle = "#4d5932";
    g.fillRect(6, 14 + bob, 6, 3);
  } else if (isDiagBack) {
    // 3/4 back-right: backpack shifted toward back-left
    g.fillStyle = "#6c7a49";
    g.fillRect(4, 11 + bob, 7, 7);
    g.fillStyle = "#4d5932";
    g.fillRect(5, 14 + bob, 5, 3);
  } else if (dir === "s") {
    // Front view: shoulder straps only
    g.fillStyle = "#6c7a49";
    g.fillRect(4, 12 + bob, 2, 5);
    g.fillRect(12, 12 + bob, 2, 5);
  } else if (isDiagFront) {
    // 3/4 front-right: back-left strap + slight pack edge
    g.fillStyle = "#6c7a49";
    g.fillRect(3, 12 + bob, 2, 6);
    g.fillRect(11, 12 + bob, 2, 5);
  }

  // Head + Curly Bun
  g.fillStyle = "#2b1c18";
  if (isSide) {
    g.fillRect(5, 1 + bob, 5, 4); // bun shifted slightly back
    g.fillRect(5, 4 + bob, 8, 7);
  } else {
    g.fillRect(6, 1 + bob, 6, 4);
    g.fillRect(4, 4 + bob, 10, 7);
  }

  // Face & Bronze Glasses (ZERO eyes/face on N and NE back views!)
  if (!isBack) {
    g.fillStyle = "#c98f68";
    if (dir === "s") {
      g.fillRect(5, 6 + bob, 8, 5);
      g.fillStyle = "#b58546";
      g.fillRect(5, 7 + bob, 3, 2);
      g.fillRect(10, 7 + bob, 3, 2);
      g.fillStyle = "#1b141a";
      g.fillRect(6, 8 + bob, 1, 1);
      g.fillRect(11, 8 + bob, 1, 1);
    } else if (isDiagFront) {
      // Looking down-right (SE)
      g.fillRect(7, 6 + bob, 7, 5);
      g.fillStyle = "#b58546";
      g.fillRect(8, 7 + bob, 3, 2);
      g.fillRect(12, 7 + bob, 2, 2);
      g.fillStyle = "#1b141a";
      g.fillRect(9, 8 + bob, 1, 1);
      g.fillRect(13, 8 + bob, 1, 1);
    } else if (isSide) {
      // Side profile facing East (right)
      g.fillRect(9, 6 + bob, 5, 5);
      g.fillStyle = "#b58546";
      g.fillRect(11, 7 + bob, 3, 2);
      g.fillStyle = "#1b141a";
      g.fillRect(12, 8 + bob, 1, 1);
    }
  } else {
    // Subtle curly hair highlight on back of head
    g.fillStyle = "#463029";
    g.fillRect(6, 5 + bob, 6, 2);
  }

  return bakeCanvasToFrame(c, 9, 26);
}

function drawSpencerCanonical(dir, stepIdx) {
  const c = document.createElement("canvas");
  c.width = 18;
  c.height = 16;
  const g = c.getContext("2d");
  const bob = stepIdx === 1 || stepIdx === 3 ? -1 : 0;
  const pawShift = stepIdx === 1 ? 1 : stepIdx === 3 ? -1 : 0;

  const coatDark = "#241d22";
  const coatMid = "#d9a76c";
  const coatLight = "#ebbf88";
  const pawCol = "#b5824c";

  if (dir === "e") {
    // Side profile facing East (right)
    g.fillStyle = coatDark;
    g.fillRect(3, 5 + bob, 11, 7);
    g.fillStyle = coatMid;
    g.fillRect(4, 6 + bob, 9, 5);
    // Fluffy head on right + tail puff on left
    g.fillStyle = coatLight;
    g.fillRect(11, 3 + bob, 5, 5);
    g.fillRect(1, 5 + bob, 3, 3);
    // Eye & nose facing right
    g.fillStyle = "#1d1414";
    g.fillRect(14, 4 + bob, 1, 1);
    g.fillRect(16, 5 + bob, 1, 1);
    // Paws
    g.fillStyle = pawCol;
    g.fillRect(5 + pawShift, 12, 2, 2);
    g.fillRect(10 - pawShift, 12, 2, 2);
  } else if (dir === "se") {
    // 3/4 Front-Right
    g.fillStyle = coatDark;
    g.fillRect(4, 5 + bob, 10, 7);
    g.fillStyle = coatMid;
    g.fillRect(5, 6 + bob, 8, 5);
    g.fillStyle = coatLight;
    g.fillRect(9, 3 + bob, 6, 5);
    g.fillRect(2, 5 + bob, 3, 3); // tail behind
    g.fillStyle = "#1d1414";
    g.fillRect(11, 5 + bob, 1, 1);
    g.fillRect(14, 5 + bob, 1, 1);
    g.fillRect(13, 6 + bob, 1, 1); // nose
    g.fillStyle = pawCol;
    g.fillRect(6, 12 + Math.max(0, pawShift), 2, 2);
    g.fillRect(11, 12 + Math.max(0, -pawShift), 2, 2);
  } else if (dir === "s") {
    // Pure Front view
    g.fillStyle = coatDark;
    g.fillRect(5, 5 + bob, 8, 7);
    g.fillStyle = coatMid;
    g.fillRect(6, 6 + bob, 6, 5);
    g.fillStyle = coatLight;
    g.fillRect(5, 3 + bob, 8, 5); // fluffy head + ears
    g.fillStyle = "#1d1414";
    g.fillRect(7, 5 + bob, 1, 1);
    g.fillRect(10, 5 + bob, 1, 1);
    g.fillRect(8, 6 + bob, 2, 1); // nose
    g.fillStyle = pawCol;
    g.fillRect(6, 12 + Math.max(0, pawShift), 2, 2);
    g.fillRect(10, 12 + Math.max(0, -pawShift), 2, 2);
  } else if (dir === "ne") {
    // 3/4 Back-Right (ZERO eyes, fluffy tail facing viewer-left)
    g.fillStyle = coatDark;
    g.fillRect(4, 5 + bob, 10, 7);
    g.fillStyle = coatMid;
    g.fillRect(5, 6 + bob, 8, 5);
    g.fillStyle = coatLight;
    g.fillRect(10, 3 + bob, 5, 4); // head facing away-right
    g.fillRect(3, 6 + bob, 4, 4);  // prominent fluffy tail puff
    g.fillStyle = pawCol;
    g.fillRect(6, 12 + Math.max(0, pawShift), 2, 2);
    g.fillRect(11, 12 + Math.max(0, -pawShift), 2, 2);
  } else {
    // Pure Back view (N — ZERO eyes, centered tail puff)
    g.fillStyle = coatDark;
    g.fillRect(5, 5 + bob, 8, 7);
    g.fillStyle = coatMid;
    g.fillRect(6, 6 + bob, 6, 5);
    g.fillStyle = coatLight;
    g.fillRect(6, 3 + bob, 6, 4); // back of head
    g.fillRect(7, 6 + bob, 4, 4); // centered fluffy tail puff
    g.fillStyle = pawCol;
    g.fillRect(6, 12 + Math.max(0, pawShift), 2, 2);
    g.fillRect(10, 12 + Math.max(0, -pawShift), 2, 2);
  }

  return bakeCanvasToFrame(c, 9, 14);
}

function buildIso8Set(drawCanonicalFn) {
  // 5 canonical directions (s, se, e, ne, n) + 3 auto-mirrored (sw<-se, w<-e, nw<-ne)
  const byDir = {};
  for (const dir of ["s", "se", "e", "ne", "n"]) {
    byDir[dir] = [0, 1, 2, 3].map((step) => drawCanonicalFn(dir, step));
  }
  byDir.sw = byDir.se.map(mirrorFrameX);
  byDir.w = byDir.e.map(mirrorFrameX);
  byDir.nw = byDir.ne.map(mirrorFrameX);

  return {
    dirs: ISO8_DIRS,
    getFrame(facing, animT, moving) {
      const strip = byDir[facing] || byDir.s;
      if (!moving) return strip[0];
      return strip[Math.floor(animT * 8) % strip.length];
    },
  };
}

export function buildJusseliaSpriteSet() {
  return buildIso8Set(drawJusseliaCanonical);
}

export function buildSpencerSpriteSet() {
  return buildIso8Set(drawSpencerCanonical);
}
