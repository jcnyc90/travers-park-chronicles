// Pure-Node port of nb3-pixel-character-craft's extract_8_frames_2x4 virtual-grid extractor.
// Converts JPEG inputs via macOS /usr/bin/sips, writes native 1x (512x64) and crisp 2x (1024x128)
// strips, and prints verified opaque bottom-contact coordinates for each frame.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { decodePngRGBA, encodePngRGBA } from "../tests/png.mjs";

const ARCH_GRID_2X4 = {
  studio_64: {
    cell: 64,
    footY: 58,
    grid: [180, 135],
    centers: [23, 68, 113, 158],
    rowBaseY: [60, 127],
    xBounds: [0, 45, 90, 135, 180],
    yBounds: [0, 67, 135],
  },
  quad_pet_64: {
    cell: 64,
    footY: 51,
    grid: [200, 150],
    centers: [25, 75, 125, 175],
    rowBaseY: [62, 137],
    xBounds: [0, 50, 100, 150, 200],
    yBounds: [0, 75, 150],
  },
};

const SHIFTS = [-0.45, -0.35, -0.25, -0.15, -0.05, 0.05, 0.15, 0.25, 0.35, 0.45];
const FRACS = [0.40, 0.50, 0.60];

function loadAsPng(inputPath) {
  if (/\.png$/i.test(inputPath)) {
    const buf = fs.readFileSync(inputPath);
    if (buf[0] === 0x89 && buf[1] === 0x50) return decodePngRGBA(inputPath);
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tpc-sips-"));
  const tmpPng = path.join(tmpDir, "converted.png");
  try {
    execFileSync("/usr/bin/sips", ["-s", "format", "png", inputPath, "--out", tmpPng], { stdio: "ignore" });
    return decodePngRGBA(tmpPng);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function median9(arr) {
  arr.sort((a, b) => a - b);
  return arr[4];
}

function sampleSlotVirtualGrid(png, sx, sy, vx0, vx1, vy0, vy1) {
  const { w: W, h: H, rgba } = png;
  const sw = vx1 - vx0;
  const sh = vy1 - vy0;
  let bestScore = Infinity;
  let bestOx = 0;
  let bestOy = 0;

  for (const dyF of SHIFTS) {
    const oy = dyF * sy;
    const ys1 = Array.from({ length: sh }, (_, y) => clamp(Math.round((vy0 + y + 0.38) * sy + oy), 0, H - 1));
    const ys2 = Array.from({ length: sh }, (_, y) => clamp(Math.round((vy0 + y + 0.62) * sy + oy), 0, H - 1));
    for (const dxF of SHIFTS) {
      const ox = dxF * sx;
      const xs1 = Array.from({ length: sw }, (_, x) => clamp(Math.round((vx0 + x + 0.38) * sx + ox), 0, W - 1));
      const xs2 = Array.from({ length: sw }, (_, x) => clamp(Math.round((vx0 + x + 0.62) * sx + ox), 0, W - 1));
      let sum = 0;
      for (let y = 0; y < sh; y++) {
        const row1 = ys1[y] * W;
        const row2 = ys2[y] * W;
        for (let x = 0; x < sw; x++) {
          const iA = (row1 + xs1[x]) * 4;
          const iB = (row2 + xs2[x]) * 4;
          const iC = (row1 + xs2[x]) * 4;
          const iD = (row2 + xs1[x]) * 4;
          sum += Math.abs(rgba[iA] - rgba[iB]) + Math.abs(rgba[iA + 1] - rgba[iB + 1]) + Math.abs(rgba[iA + 2] - rgba[iB + 2]);
          sum += Math.abs(rgba[iC] - rgba[iD]) + Math.abs(rgba[iC + 1] - rgba[iD + 1]) + Math.abs(rgba[iC + 2] - rgba[iD + 2]);
        }
      }
      const score = sum / (sw * sh * 3);
      if (score < bestScore) {
        bestScore = score;
        bestOx = ox;
        bestOy = oy;
      }
    }
  }

  const slot = new Uint8Array(sw * sh * 4);
  const rBuf = new Array(9);
  const gBuf = new Array(9);
  const bBuf = new Array(9);
  let fgCount = 0;
  let leakCount = 0;

  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      let k = 0;
      for (const fy of FRACS) {
        const py = clamp(Math.round((vy0 + y + fy) * sy + bestOy), 0, H - 1);
        for (const fx of FRACS) {
          const px = clamp(Math.round((vx0 + x + fx) * sx + bestOx), 0, W - 1);
          const idx = (py * W + px) * 4;
          rBuf[k] = rgba[idx];
          gBuf[k] = rgba[idx + 1];
          bBuf[k] = rgba[idx + 2];
          k++;
        }
      }
      const mr = median9(rBuf.slice());
      const mg = median9(gBuf.slice());
      const mb = median9(bBuf.slice());
      const out = (y * sw + x) * 4;
      slot[out] = mr;
      slot[out + 1] = mg;
      slot[out + 2] = mb;
      slot[out + 3] = 255;

      const isStrongBg = mr > 155 && mb > 145 && mg < Math.min(mr, mb) - 48;
      if (!isStrongBg) {
        fgCount++;
        let mad = 0;
        for (let i = 0; i < 9; i++) {
          mad += (Math.abs(rBuf[i] - mr) + Math.abs(gBuf[i] - mg) + Math.abs(bBuf[i] - mb)) / 3;
        }
        if (mad / 9 > 18) leakCount++;
      }
    }
  }
  return { slot, sw, sh, leakPct: fgCount ? (leakCount / fgCount) * 100 : 0, varScore: bestScore };
}

function removeMagentaAndDefringe(slot, sw, sh) {
  const n = sw * sh;
  const strong = new Uint8Array(n);
  const soft = new Uint8Array(n);
  const bg = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = slot[i * 4];
    const g = slot[i * 4 + 1];
    const b = slot[i * 4 + 2];
    const minRB = Math.min(r, b);
    if (r > 155 && b > 145 && g < minRB - 48) strong[i] = 1;
    if (r > 135 && b > 125 && g < minRB - 30 && Math.abs(r - b) < 75) soft[i] = 1;
  }

  const queue = [];
  const pushIfBg = (x, y) => {
    const i = y * sw + x;
    if (!bg[i] && (strong[i] || soft[i])) {
      bg[i] = 1;
      queue.push(i);
    }
  };
  for (let x = 0; x < sw; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, sh - 1);
  }
  for (let y = 0; y < sh; y++) {
    pushIfBg(0, y);
    pushIfBg(sw - 1, y);
  }
  for (let q = 0; q < queue.length; q++) {
    const cur = queue[q];
    const cy = Math.floor(cur / sw);
    const cx = cur % sw;
    if (cx > 0) pushIfBg(cx - 1, cy);
    if (cx < sw - 1) pushIfBg(cx + 1, cy);
    if (cy > 0) pushIfBg(cx, cy - 1);
    if (cy < sh - 1) pushIfBg(cx, cy + 1);
  }
  // Remove enclosed strong-magenta holes (between legs, arms, tail)
  for (let i = 0; i < n; i++) if (strong[i]) bg[i] = 1;

  const touchBg = (i) => {
    const y = Math.floor(i / sw);
    const x = i % sw;
    return (x > 0 && bg[i - 1]) || (x < sw - 1 && bg[i + 1]) || (y > 0 && bg[i - sw]) || (y < sh - 1 && bg[i + sw]);
  };

  // Pass 1 & 2 pink/purple fringe decontamination on outer silhouette pixels
  for (const [rMin, bMin, gGap, rbMax] of [[105, 95, 22, 75], [95, 95, 26, 65]]) {
    const drop = [];
    for (let i = 0; i < n; i++) {
      if (bg[i] || !touchBg(i)) continue;
      const r = slot[i * 4];
      const g = slot[i * 4 + 1];
      const b = slot[i * 4 + 2];
      if (r > rMin && b > bMin && g < Math.min(r, b) - gGap && Math.abs(r - b) < rbMax) drop.push(i);
    }
    for (const i of drop) bg[i] = 1;
  }

  for (let i = 0; i < n; i++) if (bg[i]) slot[i * 4 + 3] = 0;

  // Connected-component sliver & dust pruning (8-neighbor)
  const visited = new Uint8Array(n);
  const comps = [];
  for (let i = 0; i < n; i++) {
    if (slot[i * 4 + 3] === 0 || visited[i]) continue;
    const pts = [i];
    visited[i] = 1;
    let touch = false;
    for (let q = 0; q < pts.length; q++) {
      const cur = pts[q];
      const cy = Math.floor(cur / sw);
      const cx = cur % sw;
      if (cx === 0 || cx === sw - 1 || cy === 0 || cy === sh - 1) touch = true;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= sw || ny >= sh) continue;
          const ni = ny * sw + nx;
          if (slot[ni * 4 + 3] > 0 && !visited[ni]) {
            visited[ni] = 1;
            pts.push(ni);
          }
        }
      }
    }
    comps.push({ area: pts.length, touch, pts });
  }
  if (comps.length > 0) {
    const maxArea = Math.max(...comps.map((c) => c.area));
    for (const c of comps) {
      if ((c.touch && c.area < Math.max(40, Math.floor(maxArea * 0.12))) || c.area <= 2) {
        for (const i of c.pts) slot[i * 4 + 3] = 0;
      }
    }
  }
}

function findContactClusters(frame, w, h, anchorY) {
  let bottom = -1;
  for (let y = h - 1; y >= 0 && bottom < 0; y--) {
    for (let x = 0; x < w; x++) {
      if (frame[(y * w + x) * 4 + 3] >= 128) {
        bottom = y;
        break;
      }
    }
  }
  if (bottom < 0) return { bottom: -1, left: null, right: null };
  // Collect bottom-most opaque pixel x coords within 12px of bottom (separates front/back shoes cleanly)
  const colLowY = new Int16Array(w).fill(-1);
  for (let x = 0; x < w; x++) {
    for (let y = bottom; y >= Math.max(0, bottom - 14); y--) {
      if (frame[(y * w + x) * 4 + 3] >= 128) {
        colLowY[x] = y;
        break;
      }
    }
  }
  // Find contiguous runs near bottom - 4px
  const runs = [];
  let start = -1;
  for (let x = 0; x <= w; x++) {
    const on = x < w && colLowY[x] >= bottom - 4;
    if (on && start < 0) start = x;
    if (!on && start >= 0) {
      const xs = [];
      let bestY = -1;
      for (let rx = start; rx < x; rx++) {
        xs.push(rx);
        if (colLowY[rx] > bestY) bestY = colLowY[rx];
      }
      const midX = Math.round((start + x - 1) / 2);
      const yAtMid = colLowY[midX] >= 0 ? colLowY[midX] : bestY;
      runs.push({ x0: start, x1: x - 1, midX, y: yAtMid + (anchorY - bottom), rawY: yAtMid });
      start = -1;
    }
  }
  const planted = runs.sort((a, b) => b.rawY - a.rawY)[0] ?? null;
  return { bottom, runs, planted };
}

export function extract2x4({ input, archetype, out1x, out2x, preserveLift = false, anchorY2x = 124 }) {
  const cfg = ARCH_GRID_2X4[archetype];
  if (!cfg) throw new Error(`Unknown archetype: ${archetype}`);
  const { cell, footY, grid: [gw, gh], centers, rowBaseY, xBounds, yBounds } = cfg;
  const png = loadAsPng(input);
  const sx = png.w / gw;
  const sy = png.h / gh;

  const strip1x = new Uint8Array(cell * 8 * cell * 4);
  const frames = [];
  const leaks = [];
  const vars = [];

  for (let f = 0; f < 8; f++) {
    const r = Math.floor(f / 4);
    const c = f % 4;
    const vx0 = xBounds[c];
    const vx1 = xBounds[c + 1];
    const vy0 = yBounds[r];
    const vy1 = yBounds[r + 1];
    const { slot, sw, sh, leakPct, varScore } = sampleSlotVirtualGrid(png, sx, sy, vx0, vx1, vy0, vy1);
    leaks.push(leakPct);
    vars.push(varScore);
    removeMagentaAndDefringe(slot, sw, sh);

    let xMin = sw, xMax = -1, yMin = sh, yMax = -1;
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        if (slot[(y * sw + x) * 4 + 3] > 0) {
          if (x < xMin) xMin = x;
          if (x > xMax) xMax = x;
          if (y < yMin) yMin = y;
          if (y > yMax) yMax = y;
        }
      }
    }
    if (xMax < xMin) throw new Error(`Empty frame ${f} in ${input}`);
    const fw = xMax - xMin + 1;
    const fh = yMax - yMin + 1;
    const tx = clamp((vx0 + xMin) - centers[c] + (cell >> 1), 0, cell - fw);
    const ty = clamp((vy0 + yMin) - rowBaseY[r] + footY, 0, cell - fh);

    const cellBuf = new Uint8Array(cell * cell * 4);
    for (let y = 0; y < fh; y++) {
      for (let x = 0; x < fw; x++) {
        const src = ((yMin + y) * sw + (xMin + x)) * 4;
        const dst = ((ty + y) * cell + (tx + x)) * 4;
        cellBuf[dst] = slot[src];
        cellBuf[dst + 1] = slot[src + 1];
        cellBuf[dst + 2] = slot[src + 2];
        cellBuf[dst + 3] = slot[src + 3];
        const out = ((ty + y) * (cell * 8) + f * cell + (tx + x)) * 4;
        strip1x[out] = slot[src];
        strip1x[out + 1] = slot[src + 1];
        strip1x[out + 2] = slot[src + 2];
        strip1x[out + 3] = slot[src + 3];
      }
    }
    frames.push({ f, buf: cellBuf, fw, fh, tx, ty, y1: ty + fh - 1 });
  }

  fs.mkdirSync(path.dirname(path.resolve(out1x)), { recursive: true });
  encodePngRGBA(out1x, cell * 8, cell, strip1x);

  const cell2 = cell * 2; // 128
  const maxY1 = Math.max(...frames.map((fr) => fr.y1));
  const strip2x = new Uint8Array(cell2 * 8 * cell2 * 4);
  const frameStats = [];

  for (const fr of frames) {
    const rawLift = preserveLift ? Math.max(0, Math.min(3, maxY1 - fr.y1)) : 0;
    const liftPx2x = rawLift * 2;
    const frame2x = new Uint8Array(cell2 * cell2 * 4);
    const dstBaseY = anchorY2x - liftPx2x;
    const srcBottom = fr.y1;
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const s = (y * cell + x) * 4;
        if (fr.buf[s + 3] === 0) continue;
        // Map so srcBottom's bottom 2px row lands at dstBaseY - 1 .. dstBaseY
        const ny0 = dstBaseY - 1 - (srcBottom - y) * 2;
        for (let dy = 0; dy < 2; dy++) {
          const ny = ny0 + dy;
          if (ny < 0 || ny >= cell2) continue;
          for (let dx = 0; dx < 2; dx++) {
            const nx = x * 2 + dx;
            const d = (ny * cell2 + nx) * 4;
            const out = (ny * (cell2 * 8) + fr.f * cell2 + nx) * 4;
            frame2x[d] = strip2x[out] = fr.buf[s];
            frame2x[d + 1] = strip2x[out + 1] = fr.buf[s + 1];
            frame2x[d + 2] = strip2x[out + 2] = fr.buf[s + 2];
            frame2x[d + 3] = strip2x[out + 3] = fr.buf[s + 3];
          }
        }
      }
    }
    const contact = findContactClusters(frame2x, cell2, cell2, dstBaseY);
    frameStats.push({
      col: fr.f,
      fw1x: fr.fw,
      fh1x: fr.fh,
      y1_1x: fr.y1,
      liftPx2x,
      planted: contact.planted,
      runs: contact.runs,
    });
  }

  fs.mkdirSync(path.dirname(path.resolve(out2x)), { recursive: true });
  encodePngRGBA(out2x, cell2 * 8, cell2, strip2x);

  return {
    archetype,
    input,
    out1x,
    out2x,
    srcSize: [png.w, png.h],
    leakPct: Number((leaks.reduce((a, b) => a + b, 0) / leaks.length).toFixed(2)),
    varScore: Number((vars.reduce((a, b) => a + b, 0) / vars.length).toFixed(2)),
    frameStats,
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const opt = (name, fallback) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : fallback;
  };
  const res = extract2x4({
    input: opt("--input"),
    archetype: opt("--archetype"),
    out1x: opt("--out-1x"),
    out2x: opt("--out-2x"),
    preserveLift: args.includes("--preserve-lift"),
  });
  console.log(JSON.stringify(res, null, 2));
}
