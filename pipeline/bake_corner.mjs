import { drawPlan } from "./corner_plan.mjs";
// Offline orthographic export. The public sidewalk, not the footprint centre,
// is the review spawn. See docs/corner/README.md for source limits.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { encodePngRGBA } from "../tests/png.mjs";
import { Renderer25D } from "../web/src/engine/renderer25d.js";

const require = createRequire(path.resolve(process.argv[2] || ".", "package.json"));
const THREE = require("three");
const { createCanvas } = require("@napi-rs/canvas");
const read = (f) => JSON.parse(fs.readFileSync(f));
const source = read("tests/street_review/geometry.json");
const zone = read("web/data/zones/z2_corner.json");
const out = "web/assets/zones/" + zone.zoneId;
const sceneW = 4928,
  sceneH = 2976;
const projection = {
  originX: -2112,
  originY: -1136,
  tileW: 96,
  tileH: 48,
  zScalePxPerMeter: 83.1384,
  camForwardZ: -0.5,
};
const worldBounds = { uMin: 72, uMax: 138, vMin: 6, vMax: 15.5 };
const cell = 0.25,
  cols = (worldBounds.uMax - worldBounds.uMin) / cell,
  rows = (worldBounds.vMax - worldBounds.vMin) / cell;
const navGrid = { cellSizeMeters: cell, cols, rows, walkable: [], floorZ: [], surfaceId: [] };
const post = source.buildings.find((b) => b.bin === "4029915");
const school = source.buildings.find((b) => b.bin === "4029892");
const [east, west] = zone.street.signal.anchors;
const mid = (post.rings[0][0][0] + post.rings[0][1][0]) / 2;
const pits = [
  [105.417, 9.03],
  [118.218, 9.035],
  [133.702, 9.04],
];
zone.street.pits = pits;
const south = source.sidewalks.filter((s) => ["9380000964.0", "9380000950.0"].includes(s.sourceId));
const crossing = source.crossings[0];
const rect = (a, b, c, d) => [
  [
    [a, b],
    [c, b],
    [c, d],
    [a, d],
  ],
];

// A metre on the horizontal diagonal spans 96/sqrt(2) px. The locked
// elevation scale is independent, so normalize vertical units before projection.
const ppm = 96 / Math.SQRT2;
const camera = new THREE.OrthographicCamera(
  -projection.originX / ppm,
  (sceneW - projection.originX) / ppm,
  projection.originY / ppm,
  (projection.originY - sceneH) / ppm,
  0.01,
  800,
);
camera.position.set(Math.sqrt(3 / 8), 0.5, Math.sqrt(3 / 8)).multiplyScalar(400);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const vertical = projection.zScalePxPerMeter / (ppm * Math.cos(Math.PI / 6));
function project(u, v, z = 0) {
  const p = new THREE.Vector3(u, z * vertical, v).project(camera);
  return [((p.x + 1) * sceneW) / 2, ((1 - p.y) * sceneH) / 2];
}
for (const [u, v, z] of [
  [129, 11, 0],
  [72, 9, 1.65],
  [108, 14, post.roofM],
]) {
  const [x, y] = project(u, v, z);
  assert(
    Math.abs(x - projection.originX - 48 * (u - v)) < 1e-6 &&
      Math.abs(y - projection.originY - 24 * (u + v) + z * 83.1384) < 1e-6,
  );
}

const scene = new THREE.Scene();
function mesh(rings, height, kind, level = 0) {
  const points = (ring) => ring.map(([u, v]) => new THREE.Vector2(u, -v));
  const shape = new THREE.Shape(points(rings[0]));
  shape.holes = rings.slice(1).map((r) => new THREE.Path(points(r)));
  const geometry = height
    ? new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
    : new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  const obj = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  obj.position.y = level;
  obj.userData = { rings, kind, height: height + level };
  scene.add(obj);
  return obj;
}
for (const s of south) mesh(s.rings, 0, 1);
mesh(crossing.rings, 0, 2);
// Four provisional treads in the gap between the sidewalk and entrance.
for (let i = 0; i < 4; i++) mesh(rect(mid - 2, 12 + i * 0.5, mid + 2, 14.58), 0.14 * (i + 1), 3);
for (const [u, v] of pits) mesh(rect(u - 0.625, v - 0.625, u + 0.625, v + 0.625), 0.1, 0);
mesh(post.rings, post.roofM, 0);
mesh(school.rings, school.roofM, 0);
scene.updateMatrixWorld();
const ray = new THREE.Raycaster(undefined, new THREE.Vector3(0, -1, 0));
const bits = Buffer.from(source.grid.walkableBits, "base64");
for (let r = 0; r < rows; r++)
  for (let c = 0; c < cols; c++) {
    const u = worldBounds.uMin + (c + 0.5) * cell,
      v = worldBounds.vMin + (r + 0.5) * cell;
    ray.ray.origin.set(u, 40, v);
    const hit = ray.intersectObjects(scene.children, false)[0];
    let kind = hit?.object.userData.kind || 0;
    const idx =
      Math.floor((v - source.bounds[1]) / cell) * source.grid.cols +
      Math.floor((u - source.bounds[0]) / cell);
    const reference = (bits[idx >> 3] >> idx % 8) & 1;
    // The fixture stores mm-rounded rings but its bits precede rounding.
    // Resolve boundary ties conservatively against the original source mask.
    if (kind === 1 && !reference) kind = 0;
    if (kind !== 3 && !pits.some(([x, y]) => Math.abs(u - x) < 0.625 && Math.abs(v - y) < 0.625))
      assert.equal(+!!kind, reference, "Source grid drift at " + [u, v]);
    navGrid.walkable.push(+!!kind);
    navGrid.surfaceId.push(kind);
    navGrid.floorZ.push(kind === 3 ? hit.object.userData.height : 0);
  }

const canvas = createCanvas(sceneW, sceneH),
  g = canvas.getContext("2d");
g.setTransform(48, 24, -48, 24, projection.originX, projection.originY);
function trace(rings) {
  g.beginPath();
  for (const ring of rings) {
    g.moveTo(...ring[0]);
    for (const pt of ring.slice(1)) g.lineTo(...pt);
    g.closePath();
  }
}
function fill(rings, color) {
  trace(rings);
  g.fillStyle = color;
  g.fill("evenodd");
}
function stroke(rings, color, width) {
  trace(rings);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.stroke();
}
function label(text, u, v, size, color, angle = 0) {
  g.save();
  g.translate(u, v);
  g.rotate(angle);
  g.scale(0.01, 0.01);
  g.fillStyle = color;
  g.font = "bold " + Math.round(size * 100) + "px Helvetica";
  g.textAlign = "center";
  g.fillText(text, 0, 0);
  g.restore();
}
g.fillStyle = "#94ab96";
g.fillRect(-200, -200, 500, 500);
fill(rect(0, -7, 200, 9), "#586674");
fill(rect(78, -30, 92, 60), "#586674");
for (const y of [1.22, 1.44])
  for (const [a, b] of [
    [0, 77],
    [93, 170],
  ])
    fill(rect(a, y, b, y + 0.085), "#e0bd75");
for (const s of source.sidewalks) {
  fill(s.rings, "#d7dad9");
  g.save();
  trace(s.rings);
  g.clip("evenodd");
  for (let x = 0; x < 160; x += 1.6) fill(rect(x, -20, x + 0.024, 25), "#b0babe");
  for (let y = -20; y < 25; y += 1.6) fill(rect(0, y, 160, y + 0.024), "#b0babe");
  stroke(s.rings, "#839499", 0.28);
  stroke(s.rings, "#f4eee0", 0.19);
  g.restore();
}
// Use the actual mapped travel envelope for both stripes and collision.
fill(crossing.rings, "#657782");
g.save();
trace(crossing.rings);
g.clip();
for (let i = 0; i < 10; i++) {
  const x = 81 + i * 0.89;
  fill(rect(x, 8, x + 0.42, 12), "#fff9eb");
}
g.restore();
stroke(crossing.rings, "#efc578", 0.047);
for (const { u, v } of [east, west]) {
  fill(rect(u - 0.35, v - 0.445, u + 0.35, v + 0.445), "#edb961");
  for (let x = -2; x <= 2; x++)
    for (let y = -3; y <= 3; y++) {
      g.beginPath();
      g.arc(u + x * 0.126, v + y * 0.126, 0.031, 0, Math.PI * 2);
      g.fillStyle = "#986a42";
      g.fill();
    }
}
label("37 AV", 111, 5.5, 1.3, "#c4d0d4");
label("78 ST", 84.5, 5.3, 1.15, "#d6dfe1", -Math.PI / 2);
label("P.S. 69   /   YARD", 72.8, 14, 0.72, "#405c50");
// Tint only exported pavement. Unmapped sidewalk beyond the cut stays grey.
g.beginPath();
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    if (navGrid.surfaceId[r * cols + c] !== 1) continue;
    const first = c;
    while (c + 1 < cols && navGrid.surfaceId[r * cols + c + 1] === 1) c++;
    g.rect(worldBounds.uMin + first * cell, worldBounds.vMin + r * cell, (c - first + 1) * cell, cell);
  }
}
g.fillStyle = "rgba(90,218,181,0.43)";
g.fill();
g.beginPath();
for (let r = 0; r < rows; r++) {
  for (let c = 0; c < cols; c++) {
    if (navGrid.surfaceId[r * cols + c] !== 1) continue;
    const u = worldBounds.uMin + c * cell, v = worldBounds.vMin + r * cell;
    for (const [x, y] of [[1,0], [-1,0], [0,1], [0,-1]]) {
      if (c+x >= 0 && c+x < cols && navGrid.walkable[(r+y)*cols+c+x]) continue;
      g.moveTo(u + (1+x-y)*cell/2, v + (1+y-x)*cell/2);
      g.lineTo(u + (1+x+y)*cell/2, v + (1+y+x)*cell/2);
    }
  }
}
g.lineWidth = 0.065;
g.strokeStyle = "#28796e";
g.stroke();
for (const [x, y] of [[worldBounds.uMin, 8.25], [worldBounds.uMax, 8]]) {
  label("MAP EDGE", x, y + 2, 0.44, "#214d50", -Math.PI / 2);
}
const solids = scene.children.filter((m) => !m.userData.kind);
// Section the foreground massing above the plinth to keep the sidewalk
// in view. Both passes use the same triangle vertices and clipping plane.
const depth = new Uint8Array(sceneW * sceneH * 4);
function section(obj) {
  const { rings, height } = obj.userData;
  const cap = Math.min(height, 0.66);
  const pit = height < 0.2;
  const color = pit ? "#726258" : "#b9775c";
  const vertices = obj.geometry.attributes.position;
  for (let i = 0; i < vertices.count; i += 3) {
    const tri = [i, i + 1, i + 2].map((k) => {
      const u = vertices.getX(k),
        v = vertices.getZ(k),
        z = Math.min(cap, vertices.getY(k));
      return [...project(u, v, z), u + v, z];
    });
    const [[ax, ay, ad, az], [bx, by, bd, bz], [cx, cy, cd, cz]] = tri;
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(area) < 1e-6 || Math.max(az, bz, cz) < 0.001) continue;
    const lo = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      hi = Math.min(sceneW, Math.ceil(Math.max(ax, bx, cx)));
    for (
      let y = Math.max(0, Math.floor(Math.min(ay, by, cy)));
      y < Math.min(sceneH, Math.ceil(Math.max(ay, by, cy)));
      y++
    ) {
      for (let x = lo; x < hi; x++) {
        const a = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / area;
        const b = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / area;
        if (a < 0 || b < 0 || a + b > 1) continue;
        const d = Renderer25D.actorDepth16(a * ad + b * bd + (1 - a - b) * cd, 0);
        const j = 4 * (y * sceneW + x);
        if (d < depth[j] * 256 + depth[j + 2]) continue;
        depth[j] = d >> 8;
        depth[j + 2] = d & 255;
        depth[j + 3] = 255;
      }
    }
  }
  // Vertical sides then the top section. Every side is a projected quad.
  const offset = (cap * projection.zScalePxPerMeter) / 48;
  const top = rings.map((r) => r.map(([u, v]) => [u - offset, v - offset]));
  for (let j = 0; j < rings[0].length; j++) {
    const k = (j + 1) % rings[0].length;
    fill([[rings[0][j], rings[0][k], top[0][k], top[0][j]]], pit ? "#52616a" : "#865645");
  }
  fill(top, color);
  g.save();
  trace(top);
  g.clip("evenodd");
  stroke(top, pit ? "#566267" : "#824f45", 0.36);
  stroke(top, pit ? "#eee7d8" : "#e6bc98", 0.22);
  if (!pit) for (let x = 0; x < 156; x += 0.58) fill(rect(x, -20, x + 0.02, 50), "#c88669");
  g.restore();
}
for (const obj of solids) section(obj);
for (const {
  userData: { kind, rings, height },
} of scene.children)
  if (kind === 3) {
    const dy = height * projection.zScalePxPerMeter;
    g.save();
    g.translate(-dy / 48, -dy / 48);
    fill(rings, "#ede6d6");
    stroke(rings, "#837f76", 0.05);
    g.restore();
  }
label("UNITED STATES POST OFFICE", 124, 16.8, 0.95, "#fff3d6");
label("78–02   /   37 AV", 124, 18, 0.58, "#502f2b");
label("POST OFFICE  /  STEPS  ≈", mid, 15.55, 0.42, "#fff3d6");
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(out + "/base.png", canvas.toBuffer("image/png"));
encodePngRGBA(out + "/depth16.png", sceneW, sceneH, depth);
fs.writeFileSync(
  out + "/zone_meta.json",
  JSON.stringify({ schemaVersion: 1, ...zone, sceneW, sceneH, projection, worldBounds, navGrid }) + "\n",
);
console.log({ sceneW, sceneH, walkable: navGrid.walkable.reduce((a, b) => a + b) });
fs.writeFileSync(out + "/plan.png", drawPlan(createCanvas, source, zone, pits, navGrid, worldBounds));
