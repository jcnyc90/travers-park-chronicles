import assert from "node:assert/strict";
import fs from "node:fs";
import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { WorldPhysics } from "../web/src/engine/worldPhysics.js";
import { decodePngRGBA } from "./png.mjs";

const read = (file) => JSON.parse(fs.readFileSync(new URL(`../web/${file}`, import.meta.url)));
const { zones, startZone, documents, previewExits, reviews } = read("data/episode.json");
zones.push(...Object.values(reviews || {}));
const manifest = read("asset-manifest.json");
const metadata = new Map(zones.map((id) => [id, read(`assets/zones/${id}/zone_meta.json`)]));
const docs = Object.assign({}, ...documents.map((id) => read(`data/documents/${id}.json`)));
assert.equal(metadata.size, zones.length, "Duplicate zone ID");
assert(metadata.has(startZone), "Episode start zone is missing");
const pendingPreviews = new Set(previewExits);

for (const [id, zone] of metadata) {
  for (const key of ["schemaVersion", "zoneId", "displayName", "sceneW", "sceneH", "projection",
    "worldBounds", "navGrid", "spawns", "exits", "interactables", "lighting"]) assert(key in zone, `${id}: missing ${key}`);
  assert.equal(zone.zoneId, id);
  assert.equal(zone.schemaVersion, 1);
  for (const key of ["originX", "originY", "tileW", "tileH", "zScalePxPerMeter", "camForwardZ"]) {
    assert(Number.isFinite(zone.projection[key]), `${id}: invalid ${key}`);
  }
  const camera = new IsoCamera25D(zone);
  const origin = camera.worldToScene(0, 0, 0);
  for (const [u, v, z, dx, dy] of [[1, 0, 0, 48, 24], [0, 1, 0, -48, 24], [0, 0, 1, 0, -83.1384]]) {
    const point = camera.worldToScene(u, v, z);
    assert(Math.abs(point.sx - origin.sx - dx) < 0.0001 && Math.abs(point.sy - origin.sy - dy) < 0.0001, `${id}: one-meter projection drift`);
  }
  const grid = zone.navGrid;
  assert.equal(grid.cellSizeMeters, 0.25);
  assert.equal((zone.worldBounds.uMax - zone.worldBounds.uMin) / grid.cellSizeMeters, grid.cols);
  assert.equal((zone.worldBounds.vMax - zone.worldBounds.vMin) / grid.cellSizeMeters, grid.rows);
  for (const key of ["walkable", "floorZ", "surfaceId"]) {
    assert.equal(grid[key].length, grid.cols * grid.rows, `${id}: ${key} length`);
  }
  assert(grid.walkable.every((v) => v === 0 || v === 1), `${id}: invalid walkable value`);
  assert(grid.floorZ.every(Number.isFinite), `${id}: invalid floor elevation`);
  assert(grid.surfaceId.every(Number.isInteger), `${id}: invalid surface ID`);
  for (const plate of ["base.png", "depth16.png"]) {
    const file = `assets/zones/${id}/${plate}`;
    const {w, h, rgba} = decodePngRGBA(new URL(`../web/${file}`, import.meta.url));
    assert.equal(w, zone.sceneW);
    assert.equal(h, zone.sceneH);
    if (plate === "depth16.png") {
      for (let i = 0; i < rgba.length; i += 4) {
        const alpha = rgba[i + 3];
        const tag = rgba[i + 1];
        if (alpha !== 0 && (alpha !== 255 || (tag !== 0 && tag !== 128))) {
          throw new Error(`${id}: invalid Depth16 alpha or tag at pixel ${i / 4}`);
        }
      }
    }
    assert(manifest.core.includes(`./${file}`), `${file} must ship offline`);
  }
  if (zone.signLayer) {
    const {file, x, y} = zone.signLayer;
    const asset = `assets/zones/${id}/${file}`;
    const {w, h} = decodePngRGBA(new URL(`../web/${asset}`, import.meta.url));
    assert(Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x + w <= zone.sceneW && y + h <= zone.sceneH,
      `${id}: sign layer extends past the scene`);
    assert(manifest.core.includes(`./${asset}`), `${asset} must ship offline`);
  }
  const dialogues = read(`data/dialogue/${id}.json`);
  const unique = new Set();
  const physics = new WorldPhysics(zone);
  const waypoint = (u, v, name) => {
    assert(physics.canStandAt(u, v, 0.28), `${id}: invalid ${name} approach`);
    return {u, v, name};
  };
  const approaches = [];
  for (const item of zone.interactables) {
    assert(!unique.has(item.id), `${id}: duplicate anchor ${item.id}`);
    unique.add(item.id);
    assert(dialogues[item.dialogueId]?.nodes.length, `${id}: missing dialogue ${item.dialogueId}`);
    if (item.documentId) assert(docs[item.documentId], `${id}: missing document ${item.documentId}`);
    assert(Math.hypot(item.approachU - item.u, item.approachV - item.v) < item.radiusMeters, `${id}: approach outside interaction radius`);
    approaches.push(waypoint(item.approachU, item.approachV, item.id));
  }
  for (const dialogue of Object.values(dialogues)) {
    for (const node of dialogue.nodes) for (const effect of node.effects || []) {
      if (effect.openDocument) assert(docs[effect.openDocument], `${id}: missing document ${effect.openDocument}`);
    }
  }
  for (const exit of zone.exits) {
    assert(!unique.has(exit.id), `${id}: duplicate exit ${exit.id}`);
    unique.add(exit.id);
    if (exit.lockedDialogueId) assert(dialogues[exit.lockedDialogueId]?.nodes.length, `${id}: missing locked-exit dialogue`);
    const [u0, v0, u1, v1] = exit.boundsUV;
    assert(u0 < u1 && v0 < v1, `${id}: invalid exit bounds`);
    approaches.push(waypoint((u0 + u1) / 2, (v0 + v1) / 2, exit.id));
    if (pendingPreviews.delete(`${id}/${exit.id}`)) {
      assert(exit.lockedDialogueId, `${id}: preview needs a dialogue`);
      continue;
    }
    const target = metadata.get(exit.targetZone);
    const arrival = target?.spawns[exit.targetSpawnId];
    assert(arrival && new WorldPhysics(target).canStandAt(arrival.u, arrival.v, 0.28), `${id}: invalid destination for ${exit.id}`);
    assert(!target.exits.some(({boundsUV: [a,b,c,d]}) => arrival.u >= a && arrival.u <= c && arrival.v >= b && arrival.v <= d),
      `${id}: arrival for ${exit.id} is inside another portal`);
  }
  assert(zone.spawns.default, `${id}: missing default spawn`);
  for (const [name, sp] of Object.entries(zone.spawns)) {
    const companion = name === "spencer_default";
    assert(physics.canStandAt(sp.u, sp.v, companion ? 0.20 : 0.28), `${id}: invalid ${name} spawn`);
    if (companion) continue;
    for (const goal of approaches) {
      const route = physics.findPath(sp.u, sp.v, goal.u, goal.v, 0.28);
      assert(route.length, `${id}: ${goal.name} unreachable from ${name}`);
      const last = route.at(-1);
      assert(Math.hypot(last.u - goal.u, last.v - goal.v) <= grid.cellSizeMeters, `${id}: route snapped away from ${goal.name}`);
    }
  }
  console.log(`Gates 1–3 PASS: ${id} catalog, projection, spawns and entry-to-anchor routes`);
}
assert.equal(pendingPreviews.size, 0, "Episode lists an unknown preview exit");
