import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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
  const reference = JSON.parse(fs.readFileSync(new URL("paint-reference.json", root), "utf8"));
  const foreground = decodePngRGBA(new URL("foreground.png", root));
  const contacts = decodePngRGBA(new URL("contacts.png", root));
  const source = JSON.parse(fs.readFileSync(new URL(`../pipeline/painted_geometry/${id}/walkable-source.json`, import.meta.url), "utf8"));
  const paint = fs.readFileSync(new URL(`assets/zones/${id}/base.png`, web));
  assert.equal(createHash("sha256").update(paint).digest("hex"), reference.baseDigest, `${id}: paint changed since extraction`);
  for (const key of ["projection", "worldBounds"]) assert.deepEqual(zone[key], source[key], `${id}: ${key} drift`);
  const { walkable, ...terrain } = zone.navGrid;
  const { walkable: sourceWalkable, ...sourceTerrain } = source.navGrid;
  assert.deepEqual(terrain, sourceTerrain, `${id}: source stairs or elevation changed`);
  for (const layer of [foreground, contacts]) {
    assert.equal(layer.w, depth.w);
    assert.equal(layer.h, depth.h);
  }

  const expected = new Uint8ClampedArray(depth.rgba.length);
  const marked = new Set();
  const occupied = new Set();
  let union = 0;
  let intersection = 0;
  let pixelErrors = 0;
  for (let i = 0; i < expected.length; i += 4) {
    const prop = foreground.rgba[i];
    const contact = contacts.rgba[i];
    const tag = foreground.rgba[i + 1];
    const alpha = foreground.rgba[i + 3];
    const visible = depth.rgba[i + 3] === 255;
    assert(alpha === 0 || alpha === 255, `${id}: foreground mask alpha is invalid`);
    if (prop) {
      const spec = reference.props[prop - 1];
      assert(spec && alpha === 255 && (tag === 0 || tag === 128), `${id}: invalid foreground classification`);
      marked.add(prop);
      expected[i] = spec.depth >> 8;
      expected[i + 1] = tag;
      expected[i + 2] = spec.depth & 255;
      expected[i + 3] = 255;
    } else {
      assert.equal(alpha, 0, `${id}: occluder pixel lacks a prop ID`);
    }
    if (contact) {
      assert(reference.props[contact - 1]?.contact, `${id}: invalid visible contact classification`);
      occupied.add(contact);
    }
    union += Number(visible || prop > 0);
    intersection += Number(visible && prop > 0);
    if (expected[i] !== depth.rgba[i] || expected[i + 1] !== depth.rgba[i + 1]
      || expected[i + 2] !== depth.rgba[i + 2] || expected[i + 3] !== depth.rgba[i + 3]) {
      pixelErrors++;
    }
  }
  assert.equal(marked.size, reference.props.length, `${id}: a foreground prop has no silhouette`);
  assert.equal(occupied.size, reference.props.filter((prop) => prop.contact).length, `${id}: a ground prop has no contact outline`);
  const silhouetteIoU = intersection / union;
  assert(silhouetteIoU >= 0.99, `${id}: foreground silhouette IoU below 0.99`);
  assert.equal(pixelErrors, 0, `${id}: unexpected Depth16 pixels relative to paint extraction`);

  for (const [x, y] of reference.floorChecks) {
    assert.equal(depth.rgba[(y * depth.w + x) * 4 + 3], 0, `${id}: floor pixel occludes at (${x}, ${y})`);
  }

  const camera = new IsoCamera25D(zone);
  const physics = new WorldPhysics(zone);
  let checkedContacts = 0;
  for (let n = 0; n < sourceWalkable.length; n++) {
    const point = physics.cellToWorld(n % terrain.cols, Math.floor(n / terrain.cols));
    const projected = camera.worldToScene(point.u, point.v, terrain.floorZ[n]);
    const x = Math.round(projected.sx);
    const y = Math.round(projected.sy);
    const covered = x >= 0 && y >= 0 && x < depth.w && y < depth.h && contacts.rgba[(y * depth.w + x) * 4] !== 0;
    const wantWalkable = sourceWalkable[n] && !covered ? 1 : 0;
    if (covered) checkedContacts++;
    assert.equal(walkable[n], wantWalkable, `${id}: projected prop contact does not match nav cell ${n}`);
  }

  let mismatches = 0;
  for (const {u, v, x, y} of samples) {
    const d = Renderer25D.actorDepth16(u, v);
    for (const offset of [0, -12, -24, -36, -48, -60, -72]) {
      for (const dx of [-8, 0, 8]) {
        const px = x + dx;
        const py = y + offset;
        const actual = renderer.sampleDepthOcclusion(px, py, d);
        let target = 0;
        if (px >= 0 && py >= 0 && px < depth.w && py < depth.h) {
          const i = (py * depth.w + px) * 4;
          const prop = foreground.rgba[i];
          if (prop && reference.props[prop - 1].depth > d) {
            target = foreground.rgba[i + 1] === 128 ? 2 : 1;
          }
        }
        if (actual !== target) mismatches++;
      }
    }
  }
  assert.equal(mismatches, 0, `${id}: occlusion differs from paint classification at walkable cells`);
  return {status: "PASS", silhouetteIoU, checkedContacts, walkableSamples: samples.length * 21};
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
    result = {status: error.code === "ENOENT" ? "BLOCKED" : "FAIL", reason: error.message};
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
