import assert from "node:assert/strict";
import fs from "node:fs";
import { decodePngRGBA } from "./png.mjs";
import { WorldPhysics } from "../web/src/engine/worldPhysics.js";
import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { Renderer25D } from "../web/src/engine/renderer25d.js";
const read = (file) => JSON.parse(fs.readFileSync(file));
const source = read("tests/street_review/geometry.json");
const root = "web/assets/zones/z2_corner/";
const zone = read(root + "zone_meta.json");
const camera = new IsoCamera25D(zone),
  physics = new WorldPhysics(zone);
const { w, h, rgba } = decodePngRGBA(root + "depth16.png");
const renderer = Object.assign(Object.create(Renderer25D.prototype), { w, h, depthBytes: rgba });
const { street } = zone;
const npc = read("web/data/npcs/" + street.npc + ".json").schedule[0];
const manifest = read("web/asset-manifest.json");
for (const file of ["./assets/zones/z2_corner/plan.png", "./data/npcs/" + street.npc + ".json"])
  assert(manifest.core.includes(file));
assert.equal(npc.zoneId, zone.zoneId);
assert.equal(npc.phase, zone.lighting.preset);
const dialogues = read("web/data/dialogue/z2_corner.json");
const task = street.objective;
const record = read("web/data/documents/" + task.document + ".json")[task.document];
assert(record.lines.some(line => line.clueId && line.setsFlag));
assert(dialogues[task.finish].nodes.length && dialogues[npc.repeatDialogue].nodes.length);
assert.deepEqual(task.parts, [npc.repeatFlag, zone.interactables[0].hideFlag]);
for (const [i,item] of [npc,...zone.interactables].entries()) {
  const effects = dialogues[item.dialogueId].nodes[0].effects;
  assert(effects.some(effect => effect.setFlag?.key === task.parts[i]));
}
const items = zone.interactables.flatMap(item => [
  item, {u:item.approachU, v:item.approachV}
]);
assert.deepEqual(
  street.signal.cycle.map((s) => s.state),
  ["stop", "walk", "clear"],
);
assert(street.signal.cycle.every((s) => s.seconds > 0));
const dist = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
for (const from of [zone.spawns.default, ...street.guide]) {
  for (const target of [npc, ...items, ...npc.patrolWaypoints, ...street.guide, ...street.signal.anchors]) {
    assert(physics.canStandAt(target.u, target.v, 0.28));
    const end = physics.findPath(from.u, from.v, target.u, target.v, 0.28, 0).at(-1);
    assert(end && dist(end, target) < 0.2, "unreachable " + JSON.stringify(target));
  }
}
for (const p of npc.patrolWaypoints) assert(physics.hasLineOfSight(npc.u, npc.v, p.u, p.v, 0.28));
assert(!physics.isWalkablePoint(85, 8) && !physics.isWalkablePoint(85, 12));
assert(!physics.findPath(85, 10, 85, 6, 0.28, 0).length);
console.log("Gates 1–3 PASS: corner content, actor capsules, signal, route endpoints, both approaches");

// Independent scan conversion of swept GIS rings. Compare every mask pixel
// with the prism projection, without Three.js, exporter triangles or paint.
const expected = new Uint8Array(w * h);
function fill(points) {
  const low = Math.max(0, Math.floor(Math.min(...points.map((p) => p.sy))));
  const high = Math.min(h, Math.ceil(Math.max(...points.map((p) => p.sy))));
  for (let row = low; row < high; row++) {
    const y = row + 0.5,
      xs = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i],
        b = points[(i + 1) % points.length];
      if (a.sy > y !== b.sy > y) xs.push(a.sx + ((b.sx - a.sx) * (y - a.sy)) / (b.sy - a.sy));
    }
    xs.sort((a, b) => a - b);
    const clamp = (x) => Math.min(w, Math.max(0, Math.ceil(x - 0.5)));
    for (let i = 0; i < xs.length; i += 2)
      expected.fill(1, row * w + clamp(xs[i]), row * w + clamp(xs[i + 1]));
  }
}
function prism(ring, height) {
  const bottom = ring.map(([u, v]) => camera.worldToScene(u, v, 0));
  const top = ring.map(([u, v]) => camera.worldToScene(u, v, height));
  fill(top);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    fill([bottom[i], bottom[j], top[j], top[i]]);
  }
}
const pits = [
  [105.417, 9.03],
  [118.218, 9.035],
  [133.702, 9.04],
];
for (const [u, v] of pits)
  prism(
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([a, b]) => [u + 0.625 * a, v + 0.625 * b]),
    0.1,
  );
for (const b of source.buildings.filter((b) => ["4029915", "4029892"].includes(b.bin)))
  prism(b.rings[0], 0.66);
let union = 0,
  both = 0;
for (let i = 0; i < expected.length; i++) {
  const hit = rgba[4 * i + 3] === 255;
  if (hit || expected[i]) union++;
  if (hit && expected[i]) both++;
}
assert(both / union >= 0.99);
const bits = Buffer.from(source.grid.walkableBits, "base64");
let count = 0,
  overlaps = 0,
  solids = 0;
for (let i = 0; i < physics.walkable.length; i++) {
  const { u, v } = physics.cellToWorld(i % physics.cols, Math.floor(i / physics.cols));
  const idx =
    Math.floor((v - source.bounds[1]) * 4) * source.grid.cols + Math.floor((u - source.bounds[0]) * 4);
  const pit = pits.some(([a, b]) => Math.abs(a - u) < 0.625 && Math.abs(b - v) < 0.625);
  const steps = u >= 129.354 && u <= 133.354 && v >= 12 && v < 14.58;
  assert.equal(physics.walkable[i], pit ? 0 : steps ? 1 : (bits[idx >> 3] >> idx % 8) & 1);
  if (!physics.walkable[i]) continue;
  count++;
  const { sx, sy } = camera.worldToScene(u, v, physics.floorZ[i]);
  const d = Renderer25D.actorDepth16(u, v);
  for (const dx of [-10, 0, 10])
    for (const dy of [0, -3, -12, -24, -42, -72, -100]) {
      const x = Math.round(sx) + dx,
        y = Math.round(sy) + dy;
      const hit = renderer.sampleDepthOcclusion(x, y, d);
      if (!hit) continue;
      assert(expected[y * w + x], "Ghost occlusion at " + [u, v, x, y]);
      overlaps++;
      if (!dx && !dy) solids++;
    }
}
console.log(
  "Gate 6 PASS: " +
    JSON.stringify({ cells: count, probes: count * 21, overlaps, footContacts: solids, IoU: both / union }),
);
