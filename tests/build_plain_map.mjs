import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { Renderer25D } from "../web/src/engine/renderer25d.js";
import { encodePngRGBA } from "./png.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
export const plainRoute = {
  origin: "fixture_workroom",
  destination: "fixture_annex",
  spawn: "from_workroom",
  forward: "to_annex",
  back: "to_workroom",
  flag: "fixture_checked",
};
const DESK = [2.4, 7.35, 3.25, 8.15];
const projection = { originX: 682, originY: 126, tileW: 96, tileH: 48, zScalePxPerMeter: 83.1384, camForwardZ: -.5 };
const dirs = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];
const point = (u, v) => ({ u, v, facing: "se" });
const inRect = (u, v, [a, b, c, d]) => u >= a && u < c && v >= b && v < d;

function fillPolygon(buffer, w, h, points, rgba) {
  const lo = Math.max(0, Math.floor(Math.min(...points.map((p) => p.sy))));
  const hi = Math.min(h - 1, Math.ceil(Math.max(...points.map((p) => p.sy))));
  for (let y = lo; y <= hi; y++) {
    const ray = y + .5;
    const xs = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      if ((a.sy <= ray && b.sy > ray) || (b.sy <= ray && a.sy > ray)) {
        xs.push(a.sx + (b.sx - a.sx) * (ray - a.sy) / (b.sy - a.sy));
      }
    }
    if (xs.length < 2) continue;
    const left = Math.max(0, Math.ceil(Math.min(...xs) - .5));
    const right = Math.min(w - 1, Math.floor(Math.max(...xs) - .5));
    for (let x = left; x <= right; x++) buffer.set(rgba, (y * w + x) * 4);
  }
}

function drawMap(folder, meta, blockers) {
  const { sceneW: w, sceneH: h, navGrid: grid } = meta;
  const camera = new IsoCamera25D(meta);
  const base = new Uint8Array(w * h * 4);
  const depth = new Uint8Array(base.length);
  for (let i = 0; i < base.length; i += 4) base.set([27, 34, 46, 255], i);
  const paint = (buffer, vertices, rgba) => fillPolygon(buffer, w, h,
    vertices.map(([u, v, z]) => camera.worldToScene(u, v, z)), rgba);
  const top = (rect, z) => {
    const [a,b,c,d] = rect;
    return [[a,b,z],[c,b,z],[c,d,z],[a,d,z]];
  };
  const heightAt = (row, col) => row < grid.rows && col < grid.cols ? grid.floorZ[row * grid.cols + col] : 0;
  for (let diagonal = 0; diagonal < grid.rows + grid.cols - 1; diagonal++) {
    for (let row = Math.max(0, diagonal - grid.cols + 1); row < grid.rows && row <= diagonal; row++) {
      const col = diagonal - row;
      const u = col * .25;
      const v = row * .25;
      const nextU = u + .25;
      const nextV = v + .25;
      const z = heightAt(row, col);
      const color = z > 0 ? [158, 119 + Math.round(z * 100), 82, 255]
        : (Math.floor(u) + Math.floor(v)) % 2 ? [73, 100, 119, 255] : [84, 113, 132, 255];
      const uEdge = heightAt(row, col + 1);
      const vEdge = heightAt(row + 1, col);
      if (z > uEdge) paint(base, [[nextU,v,uEdge],[nextU,nextV,uEdge],[nextU,nextV,z],[nextU,v,z]], [100, 116, 66, 255]);
      if (z > vEdge) paint(base, [[u,nextV,vEdge],[nextU,nextV,vEdge],[nextU,nextV,z],[u,nextV,z]], [116, 133, 72, 255]);
      paint(base, top([u,v,nextU,nextV], z), color);
    }
  }
  for (const exit of meta.exits) paint(base, top(exit.boundsUV, .01), [79, 169, 113, 255]);
  for (const rect of blockers) {
    const desk = rect === DESK;
    const z = desk ? .88 : 1.1;
    const color = desk ? [202, 142, 66, 255] : [122, 133, 151, 255];
    const [a,b,c,d] = rect;
    const D = Renderer25D.actorDepth16(c, d);
    const rgba = [D >> 8, 0, D & 255, 255];
    const left = [[a,d,0],[c,d,0],[c,d,z],[a,d,z]];
    const right = [[c,b,0],[c,d,0],[c,d,z],[c,b,z]];
    paint(base, left, color.map((n, i) => i === 3 ? n : Math.round(n * .78)));
    paint(base, right, color.map((n, i) => i === 3 ? n : Math.round(n * .58)));
    paint(base, top(rect, z), color);
    for (const vertices of [left, right, top(rect, z)]) paint(depth, vertices, rgba);
  }
  encodePngRGBA(path.join(folder, "base.png"), w, h, base);
  encodePngRGBA(path.join(folder, "depth16.png"), w, h, depth);
}

function createZone(web, workroom) {
  const id = workroom ? plainRoute.origin : plainRoute.destination;
  // World-space walls on either side of a 1.5 m opening, plus a block to route around.
  const blockers = workroom
    ? [[5.5,0,6,3.25], [5.5,4.75,6,10], [7.25,2,8.5,3], DESK]
    : [[4.5,4.5,5.75,5.75]];
  const navGrid = { cellSizeMeters: .25, cols: 48, rows: 40, walkable: [], floorZ: [], surfaceId: [] };
  for (let row = 0; row < navGrid.rows; row++) for (let col = 0; col < navGrid.cols; col++) {
    const u = (col + .5) * .25;
    const v = (row + .5) * .25;
    // A wide stepped approach on the near side and a sheer 0.66 m edge on the far side.
    const z = workroom && u >= 8 && u < 11 && v >= 5
      ? v < 6 ? .22 : v < 7 ? .44 : v < 9 ? .66 : 0
      : 0;
    navGrid.walkable.push(Number(!blockers.some((bounds) => inRect(u, v, bounds))));
    navGrid.floorZ.push(z);
    navGrid.surfaceId.push(Math.round(z * 100));
  }
  const meta = {
    schemaVersion: 1,
    zoneId: id,
    displayName: workroom ? "Engine Test Map · Workroom" : "Engine Test Map · Annex",
    sceneW: 1440,
    sceneH: 720,
    projection,
    worldBounds: { uMin: 0, uMax: 12, vMin: 0, vMax: 10 },
    navGrid,
    spawns: { default: point(3, 4), spencer_default: point(2.4, 4), from_workroom: point(3, 4), from_annex: point(9.75, 3.75) },
    exits: [workroom
      ? { id: plainRoute.forward, boundsUV: [10.5,3.35,11.5,4.5], targetZone: plainRoute.destination, targetSpawnId: plainRoute.spawn,
          transitionStyle: "door", requiresFlag: plainRoute.flag, lockedDialogueId: "fixture_locked" }
      : { id: plainRoute.back, boundsUV: [1,3.35,2,4.5], targetZone: plainRoute.origin, targetSpawnId: "from_annex",
          transitionStyle: "door", requiresFlag: null }],
    interactables: workroom ? [{
      id: "fixture_desk", label: "Test desk", u: 2.85, v: 7.65,
      approachU: 3.25, approachV: 6.85, radiusMeters: 1.5, dialogueId: "fixture_inspect",
      tapTarget: { ...new IsoCamera25D({ sceneW: 1440, sceneH: 720, projection }).worldToScene(2.85, 7.65, .88), radiusPx: 48 },
    }] : [],
    lighting: { preset: "sunny_morning", triggers: [] },
  };
  const folder = path.join(web, "assets/zones", id);
  drawMap(folder, meta, blockers);
  fs.writeFileSync(path.join(folder, "zone_meta.json"), JSON.stringify(meta));
  const dialogues = workroom ? {
    fixture_inspect: { id: "fixture_inspect", nodes: [{ speaker: "Test desk", text: "Read this checkpoint to unlock the Annex.",
      effects: [{ openDocument: "fixture_checkpoint" }] }] },
    fixture_locked: { id: "fixture_locked", nodes: [{ speaker: "Annex", text: "Read the checkpoint first." }] },
  } : {};
  fs.writeFileSync(path.join(web, "data/dialogue", id + ".json"), JSON.stringify(dialogues));
}

function drawMarkers(web) {
  for (const [file, cellW, cellH, color, id] of [
    ["jusselia_iso8", 96, 120, [104, 219, 253, 255], "jusselia"],
    ["spencer_quad_iso8", 72, 72, [251, 212, 95, 255], "spencer"],
  ]) {
    const cols = 4, rows = 8, w = cols * cellW, h = rows * cellH;
    const pixels = new Uint8Array(w * h * 4);
    const anchorX = cellW / 2, anchorY = cellH - 6;
    const width = id === "jusselia" ? 15 : 12;
    const height = id === "jusselia" ? 58 : 25;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      for (let dy = -height; dy < 0; dy++) for (let dx = -width; dx <= width; dx++) {
        const x = c * cellW + anchorX + dx, y = r * cellH + anchorY + dy;
        pixels.set(color, (y * w + x) * 4);
      }
    }
    const folder = path.join(web, "assets/sprites");
    encodePngRGBA(path.join(folder, file + ".png"), w, h, pixels);
    const meta = { id, cellW, cellH, cols, rows, dirs, anchorX, anchorY, fps: 8 };
    if (id === "jusselia") {
      meta.strideMeters = 1.36;
      meta.boostStrideScale = 2.2;
      meta.gaits = {
        walk: { strideMeters: 1.36, enterBelow: 2.9 },
        jog: { strideMeters: 1.6, enterAbove: 3.1 },
      };
      meta.restContacts = Object.fromEntries(dirs.map((d) => [d, { foot: "right", stage: "flat", x: 43, y: 114 }]));
      meta.contacts = [
        {
          foot: "right",
          startPhase: 0.0,
          liftPhase: 0.5,
          poses: Object.fromEntries(dirs.map((d) => [d, [
            { col: 0, stage: "heel", untilPhase: 0.25, x: 42, y: 114 },
            { col: 1, stage: "flat", untilPhase: 0.4, x: 43, y: 114 },
            { col: 1, stage: "toe", untilPhase: 0.5, x: 44, y: 114 },
          ]])),
        },
        {
          foot: "left",
          startPhase: 0.5,
          liftPhase: 1.0,
          poses: Object.fromEntries(dirs.map((d) => [d, [
            { col: 2, stage: "heel", untilPhase: 0.75, x: 52, y: 114 },
            { col: 3, stage: "flat", untilPhase: 0.9, x: 53, y: 114 },
            { col: 3, stage: "toe", untilPhase: 1.0, x: 54, y: 114 },
          ]])),
        },
      ];
    } else {
      meta.strideMeters = 0.96;
      meta.boostStrideScale = 2.2;
      meta.gaits = {
        walk: { strideMeters: 0.96, enterBelow: 2.9 },
        jog: { strideMeters: 1.16, enterAbove: 3.1 },
      };
    }
    fs.writeFileSync(path.join(folder, file + ".json"), JSON.stringify(meta));
  }
}

export function buildPlainMap(web) {
  // Require an empty destination and copy only the shipping runtime and app shell.
  fs.mkdirSync(web);
  for (const file of ["src", "index.html", "manifest.json", "sw.js", "assets/icons"]) {
    fs.cpSync(path.join(root, "web", file), path.join(web, file), { recursive: true });
  }
  for (const directory of ["assets/sprites", "data/dialogue", "data/documents"]) {
    fs.mkdirSync(path.join(web, directory), { recursive: true });
  }
  fs.writeFileSync(path.join(web, "data/episode.json"), JSON.stringify({
    startZone: plainRoute.origin, zones: [plainRoute.origin, plainRoute.destination],
    previewExits: [], documents: ["fixture_checkpoint"],
  }));
  fs.writeFileSync(path.join(web, "data/documents/fixture_checkpoint.json"), JSON.stringify({
    fixture_checkpoint: { title: "Engine checkpoint", agencyHeader: "Workroom", lines: [
      { text: "Record this checkpoint to unlock the Annex.", clueId: "fixture-clue", setsFlag: plainRoute.flag },
    ] },
  }));
  createZone(web, true);
  createZone(web, false);
  drawMarkers(web);
  execFileSync(process.execPath, [path.join(root, "pipeline/build_release_manifest.mjs")], {
    env: { ...process.env, TPC_RELEASE_WEB: web },
  });
  return web;
}

if (import.meta.main) {
  if (!process.argv[2]) throw new Error("Supply an empty destination path for the plain map");
  console.log(buildPlainMap(path.resolve(process.argv[2])));
}
