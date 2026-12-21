// Offline M3 ink separation, registration and strip assembly. Run from repo root.
import assert from "node:assert/strict";
import fs from "node:fs";
import { decodePngRGBA, encodePngRGBA } from "../tests/png.mjs";
import { human, dog } from "../references/characters/m3-se/poses.mjs";

const src = "references/characters/m3-se/ink/";
const dest = "web/assets/sprites/m3/";
fs.mkdirSync(".studio/m3/", { recursive: true });
fs.mkdirSync(dest, { recursive: true });
const cache = new Map();
const plates = {
  ji: 137.18 / 815,
  jc: 0.17,
  jw: 0.17,
  jp: 0.112,
  jr: 0.196,
  si: 51.55 / 413,
  sw: 0.142,
  sg: 0.14,
  sx: 0.09,
  sb: 0.091,
  st: 0.108,
  sv: 0.084,
};

// Seven unchanged outlines from M1. Preserve the masks for offline rebakes.
const bounds = [
  [417, 885, 39, 58],
  [407, 953, 43, 57],
  [394, 1021, 49, 59],
  [390, 1092, 42, 61],
  [613, 849, 29, 59],
  [608, 919, 30, 54],
  [599, 985, 36, 52],
];
if (process.argv.includes("--extract-type")) {
  const m = decodePngRGBA(".studio/m1-unpacked-pngs/jusselia_standing.png");
  const pixels = new Uint8ClampedArray(448 * 64 * 4);
  bounds.forEach(([x, y, w, h], n) => {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = ((y + j) * m.w + x + i) * 4;
        pixels.set([255, 247, 228, (m.rgba[k + 1] - 60) * 1.38], (j * 448 + 64 * n + i) * 4);
      }
  });
  encodePngRGBA(src + "type.png", 448, 64, pixels);
}
const type = decodePngRGBA(src + "type.png");
function print({ rgba, w }, text, [ax, ay, bx, by, height, count = text.length]) {
  const length = Math.hypot(bx - ax, by - ay);
  const s = (bx - ax) / length,
    c = (by - ay) / length;
  for (let n = 0; n < count; n++) {
    const cell = "CUNYESA".indexOf(text[n]);
    const [, , gw, gh] = bounds[cell];
    const midX = ax + (n * (bx - ax)) / (text.length - 1),
      midY = ay + (n * (by - ay)) / (text.length - 1);
    for (let j = -height; j <= height; j++)
      for (let i = -height; i <= height; i++) {
        const x = Math.floor(((i * c - j * s) * gh) / height + gw / 2);
        const y = Math.floor(((j * c + i * s) * gh) / height + gh / 2);
        if (x < 0 || x >= gw || y < 0 || y >= gh) continue;
        const k = (y * 448 + cell * 64 + x) * 4;
        const p = (Math.round(midY + j) * w + Math.round(midX + i)) * 4;
        const a = type.rgba[k + 3] / 255;
        if (a > 0.5) assert(rgba[p + 3] > 128 && rgba[p] < 118, text[n] + " outside fabric at " + [midX + i, midY + j]);
        for (let ch = 0; ch < 3; ch++) rgba[p + ch] += (type.rgba[k + ch] - rgba[p + ch]) * a;
      }
  }
}
function source(pose) {
  const { plate } = pose;
  if (!cache.has(plate)) {
    const pic = decodePngRGBA(src + plate + ".png"),
      r = pic.rgba;
    for (let i = 0; i < r.length; i += 4) {
      // One walk sheet came with a neutral matte. The actual coat and dark
      // perimeter are chromatic. Discard the matte and its pale penumbra.
      const matte =
        plate === "sw" && r[i] > 112 && Math.max(r[i], r[i + 1], r[i + 2]) - Math.min(r[i], r[i + 1], r[i + 2]) < 35;
      r[i + 3] = matte || r[i + 3] < 150 ? 0 : 255;
    }
    cache.set(plate, pic);
  }
  const pic = cache.get(plate);
  if (pose.right) {
    print(pic, "CUNY", pose.right);
    print(pic, "ESA", pose.left);
  }
  return pic;
}

function bake(id, spec, heightMeters, w, h, walk, jog) {
  const model = {
    id,
    revision: "M3-SE-2",
    status: "review",
    heading: "se",
    axis: [1, 0],
    pushMeters: 0.18,
    lockRadiusPx: 5,
    heightMeters,
    projection: { tileW: 96, tileH: 48, zScalePxPerMeter: 83.1384 },
    surface: "localFloorZ",
    clips: {},
  };
  const anchorX = w / 2,
    anchorY = h - 20;
  for (const [gait, poses] of Object.entries(spec)) {
    const fps = { walk, jog }[gait],
      cols = poses.length;
    const strideMeters = fps ? ((gait === "walk" ? 3.6 : 10.8) * cols) / fps : null;
    const file = "m3/" + id + "_" + gait + ".png";
    const pixels = new Uint8ClampedArray(w * h * cols * 4);
    const frames = [];
    const zoom = 3;
    const large = new Uint8ClampedArray(pixels.length * zoom * zoom);
    for (const [col, p] of poses.entries()) {
      const pic = source(p);
      const [x0, y0, x1, y1] = p.crop,
        scale = plates[p.plate],
        [gx, gy] = p.ground;
      // Set the lean of the complete drawing about its registered origin.
      const angle = ((p.rotate ?? 0) * Math.PI) / 180,
        c = Math.cos(angle) * scale,
        s = Math.sin(angle) * scale;
      const px = (x, y) => anchorX + (x - gx) * c - (y - gy) * s;
      const py = (x, y) => anchorY + (x - gx) * s + (y - gy) * c;
      const at = ([x, y]) => [Math.floor(px(x, y)), Math.floor(py(x, y))];
      // Area filtering in premultiplied colour keeps transparent edges clean.
      const sums = new Float64Array(w * h * zoom * zoom * 4);
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * pic.w + x) * 4;
          if (!pic.rgba[i + 3]) continue;
          const u = px(x, y) * zoom,
            v = py(x, y) * zoom;
          assert(u >= 1 && v >= 1 && u < w * zoom - 2 && v < h * zoom - 2, p.key + " clipped " + [x, y]);
          const d = scale * zoom;
          for (let j = Math.floor(v); j < v + d; j++)
            for (let l = Math.floor(u); l < u + d; l++) {
              const area = (Math.min(l + 1, u + d) - Math.max(l, u)) * (Math.min(j + 1, v + d) - Math.max(j, v));
              const k = (j * w * zoom + l) * 4;
              for (let c = 0; c < 4; c++) sums[k + c] += pic.rgba[i + c] * area;
            }
        }
      for (let y = 0; y < h * zoom; y++)
        for (let x = 0; x < w * zoom; x++) {
          const k = (y * w * zoom + x) * 4,
            a = sums[k + 3];
          if (!a) continue;
          const j = (y * w * zoom * cols + col * w * zoom + x) * 4;
          for (let c = 0; c < 3; c++) large[j + c] = (sums[k + c] * 255) / a;
          large[j + 3] = a;
        }
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = (y * w * cols + col * w + x) * 4;
          const sum = [0, 0, 0, 0];
          for (let j = 0; j < zoom; j++)
            for (let k = 0; k < zoom; k++) {
              const q = ((y * zoom + j) * w * cols * zoom + (col * w + x) * zoom + k) * 4;
              for (let c = 0; c < 3; c++) sum[c] += large[q + c] * large[q + 3];
              sum[3] += large[q + 3];
            }
          if (sum[3] < 12 * zoom * zoom) continue;
          for (let c = 0; c < 3; c++) pixels[i + c] = sum[c] / sum[3];
          pixels[i + 3] = sum[3] / (zoom * zoom);
        }
      const plants = Object.entries(p.plants).map(([foot, point]) => {
        const [x, y] = at(point);
        const alpha = pixels[(y * w * cols + col * w + x) * 4 + 3];
        assert(alpha >= 128, p.key + " " + foot + " misses pad " + [x, y, alpha]);
        return { foot, stage: point[2] ?? "flat", x, y };
      });
      const landmarks = Object.fromEntries(
        ["pelvis", "crown", "knee", "ankle", "toe", "wrist", "shoulder"]
          .filter((key) => p[key])
          .map((key) => [key, at(p[key])]),
      );
      frames.push({ key: p.key, ticks: p.ticks, opens: p.opens, ...landmarks, liftPx: p.lift ?? 0, plants });
    }
    model.clips[gait] = { file, w, h, anchorX, anchorY, fps, strideMeters, frames };
    encodePngRGBA("web/assets/sprites/" + file, w * cols, h, pixels);
    encodePngRGBA(".studio/m3/" + id + "_" + gait + ".png", w * cols * zoom, h * zoom, large);
  }
  return model;
}
const cast = [bake("jusselia", human, 1.65, 128, 180, 8.5, 12), bake("spencer", dog, 0.62, 112, 100, 12, 13)];
fs.writeFileSync(dest + "cast.json", JSON.stringify(cast, null, 2) + "\n");
