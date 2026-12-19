import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { decodePngRGBA, encodePngRGBA } from "./png.mjs";
import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { Renderer25D } from "../web/src/engine/renderer25d.js";
import { WorldPhysics } from "../web/src/engine/worldPhysics.js";

const web = new URL("../web/", import.meta.url);
const outDir = process.env.TPC_QA_OUT || fs.mkdtempSync(path.join(tmpdir(), "tpc-depth16-"));
const read = (file) => JSON.parse(fs.readFileSync(new URL(file, web), "utf8"));
const { zones } = read("data/episode.json");
const report = {};
let incomplete = false;

function verifyReference(id, zone, renderer, depth, samples) {
  const root = new URL(`./fixtures/zone_geometry/${id}/`, import.meta.url);
  const metaFile = new URL("zone_meta.json", root);
  const depthFile = new URL("depth16.png", root);
  if (!fs.existsSync(metaFile) || !fs.existsSync(depthFile)) {
    return { status: "BLOCKED", reason: "Independent geometry and foreground references are missing" };
  }
  const reference = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  for (const key of ["projection", "worldBounds", "navGrid"]) {
    assert.deepEqual(zone[key], reference[key], `${id}: ${key} differs from reference geometry`);
  }
  const expected = decodePngRGBA(depthFile);
  assert.equal(depth.w, expected.w);
  assert.equal(depth.h, expected.h);

  let union = 0;
  let intersection = 0;
  for (let i = 3; i < depth.rgba.length; i += 4) {
    const a = depth.rgba[i] >= 128;
    const b = expected.rgba[i] >= 128;
    union += Number(a || b);
    intersection += Number(a && b);
  }
  assert(union > 0 && intersection / union >= 0.99, `${id}: foreground silhouette IoU below 0.99`);
  const referenceRenderer = Object.assign(Object.create(Renderer25D.prototype), {
    w: expected.w, h: expected.h, depthBytes: expected.rgba,
  });
  let mismatches = 0;
  for (const {u, v, x, y} of samples) {
    const d = Renderer25D.actorDepth16(u, v);
    for (const offset of [0, -12, -24, -36, -48, -60, -72]) {
      for (const dx of [-8, 0, 8]) {
        const actual = renderer.sampleDepthOcclusion(x + dx, y + offset, d);
        const target = referenceRenderer.sampleDepthOcclusion(x + dx, y + offset, d);
        if (actual !== target) mismatches++;
      }
    }
  }
  assert.equal(mismatches, 0, `${id}: occlusion differs from reference at walkable cells`);
  return {status: "PASS", silhouetteIoU: intersection / union};
}

function mark(image, x, y, color) {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      const col = x + dx;
      const row = y + dy;
      if (col >= 0 && col < image.w && row >= 0 && row < image.h) {
        image.rgba.set(color, (row * image.w + col) * 4);
      }
    }
  }
}

for (const id of zones) {
  const dir = `assets/zones/${id}`;
  const zone = read(`${dir}/zone_meta.json`);
  const image = decodePngRGBA(new URL(`${dir}/base.png`, web));
  const depth = decodePngRGBA(new URL(`${dir}/depth16.png`, web));
  const renderer = Object.assign(Object.create(Renderer25D.prototype), {
    w: depth.w, h: depth.h, depthBytes: depth.rgba,
  });
  const camera = new IsoCamera25D(zone);
  const physics = new WorldPhysics(zone);
  const counts = { cells: 0, outside: 0, solidFoot: 0, softFoot: 0, solidBody: 0, softBody: 0 };
  const samples = [];
  const overlapping = [];
  for (let row = 0; row < physics.rows; row++) {
    for (let col = 0; col < physics.cols; col++) {
      if (!physics.isCellWalkable(col, row)) continue;
      const { u, v } = physics.cellToWorld(col, row);
      const z = physics.getElevation(u, v);
      const { sx, sy } = camera.worldToScene(u, v, z);
      const x = Math.round(sx);
      const y = Math.round(sy);
      const d = Renderer25D.actorDepth16(u, v);
      const foot = renderer.sampleDepthOcclusion(x, y, d);
      const body = renderer.sampleDepthOcclusion(x, y - 36, d);
      counts.cells++;
      samples.push({u, v, x, y});
      if (x < 0 || y < 0 || x >= depth.w || y >= depth.h) counts.outside++;
      if (foot === 1) counts.solidFoot++;
      if (foot === 2) counts.softFoot++;
      if (body === 1) counts.solidBody++;
      if (body === 2) counts.softBody++;
      if (foot || body) {
        overlapping.push({row, col, u, v, z, x, y, foot, body});
        const color = foot === 1 ? [255, 40, 85, 255] : foot === 2 ? [100, 232, 255, 255] : [255, 214, 90, 255];
        mark(image, x, y, color);
      }
    }
  }
  let result;
  try {
    assert.equal(counts.outside, 0, `${id}: walkable floor projects outside the scene`);
    result = verifyReference(id, zone, renderer, depth, samples);
  } catch (error) {
    result = {status: "FAIL", reason: error.message};
  }
  if (result.status !== "PASS") incomplete = true;
  report[id] = {result, counts, overlapping};
  console.log(`Gate 6 ${result.status}: ${id}${result.reason ? ` · ${result.reason}` : ""}`);
  encodePngRGBA(path.join(outDir, `${id}_occlusion_candidates.png`), image.w, image.h, image.rgba);
  console.log(`${id}: checked ${counts.cells} walkable cells, ${counts.solidFoot} solid overlaps at the feet, ${counts.softFoot} soft overlaps at the feet.`);
}

fs.writeFileSync(path.join(outDir, "depth16-coverage.json"), JSON.stringify(report, null, 2) + "\n");
console.log(`Depth16 diagnostics: ${outDir}`);
process.exitCode = incomplete ? 1 : 0;
