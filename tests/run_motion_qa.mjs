// Record the real sprite frames submitted to Canvas2D, in a disposable Chrome profile.
// Normal mode guards controls and records known defects. --targets also asserts repair goals.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { IsoCamera25D } from "../web/src/engine/isoCamera.js";
import { groundFrame, measureContactDrift, validateSpriteContacts } from "../web/src/engine/spriteFactory.js";
import { buildPlainMap, plainRoute } from "./build_plain_map.mjs";
import { decodePngRGBA } from "./png.mjs";
import { startStaticServer, launchChromeCDP, until } from "./run_qa.mjs";

const out = process.env.TPC_QA_OUT || fs.mkdtempSync(path.join(os.tmpdir(), "tpc-motion-"));
const targets = process.argv.includes("--targets");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tpc-motion-map-"));
const measurements = [];

const STAIR_ROUTES = {
  fixture_workroom: { from: [7.1, 4], to: [9.25, 8] },
  z1_post_office: { from: [5.8, 6.2], to: [3.6, 1] },
  z2_78th_77th_walk: { from: [11.7, 11.2], to: [9.5, 5.4] },
  z2_corner: { from: [129, 11], to: [131.375, 14.125] },
};

function verifyContactUnitContracts() {
  const spriteDir = path.resolve(import.meta.dirname, "../web/assets/sprites");
  const meta = JSON.parse(fs.readFileSync(path.join(spriteDir, "jusselia_iso8.json"), "utf8"));
  const png = decodePngRGBA(path.join(spriteDir, "jusselia_iso8.png"));
  const byDir = {}, idle = {};
  for (let row = 0; row < meta.dirs.length; row++) {
    const dir = meta.dirs[row];
    byDir[dir] = [];
    for (let col = 0; col < meta.cols; col++) {
      const buf = new Uint8ClampedArray(meta.cellW * meta.cellH * 4);
      for (let y = 0; y < meta.cellH; y++) {
        const src = ((row * meta.cellH + y) * png.w + col * meta.cellW) * 4;
        buf.set(png.rgba.subarray(src, src + meta.cellW * 4), y * meta.cellW * 4);
      }
      const u32 = new Uint32Array(buf.buffer);
      groundFrame(u32, meta.cellW, meta.cellH, meta.anchorX, meta.anchorY);
      byDir[dir].push({ w: meta.cellW, h: meta.cellH, anchorX: meta.anchorX, anchorY: meta.anchorY, u32 });
    }
    idle[dir] = byDir[dir][meta.idleFrames?.[row] ?? 0] ?? byDir[dir][0];
  }
  validateSpriteContacts(byDir, idle, meta);
  assert.throws(() => validateSpriteContacts(byDir, idle, { ...meta, contacts: undefined }), /Missing or empty/);
  assert.throws(() => validateSpriteContacts(byDir, idle, { ...meta, contacts: [] }), /Missing or empty/);
  const shifted = structuredClone(meta);
  shifted.contacts[0].poses.se[0].x = 0;
  shifted.contacts[0].poses.se[0].y = 0;
  assert.throws(() => validateSpriteContacts(byDir, idle, shifted), /transparent/);

  const camera = new IsoCamera25D({
    sceneW: 1920,
    sceneH: 1080,
    projection: { originX: 960, originY: 420, tileW: 96, tileH: 48, zScalePxPerMeter: 83.1384, camForwardZ: -0.5 },
  });
  const planted = measureContactDrift([
    { u: 10, v: 10, z: 0, anchorX: 48, anchorY: 116, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
    { u: 10, v: 10, z: 0.22, anchorX: 48, anchorY: 116, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
    { u: 15, v: 10, z: 0.22, anchorX: 48, anchorY: 116, boost: true, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
    { u: 10, v: 10, z: 0.44, anchorX: 48, anchorY: 116, recovery: true, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
    { u: 10, v: 10, z: 0.44, anchorX: 48, anchorY: 116, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
    { u: 10, v: 10, z: 0.66, anchorX: 48, anchorY: 116, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
  ], camera);
  assert.equal(planted.maxFlatDriftProdPx, 0);
  assert(planted.maxFlatDriftProdPx <= 2);

  const sliding = measureContactDrift([
    { u: 10, v: 10, z: 0, anchorX: 48, anchorY: 116, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
    { u: 10.24, v: 10, z: 0, anchorX: 48, anchorY: 116, support: { foot: "right", stage: "flat", x: 46, y: 116 } },
  ], camera);
  assert(sliding.maxFlatDriftProdPx > 2, "Drift evaluator failed to reject shifted flat-foot sample");
  console.log("PASS sprite contact validation & drift evaluator unit checks");
}

// Run synchronously so the monitor refresh rate cannot add simulation steps.
function replay(pointerId, u, v, corner) {
  const q = window.__TPC_QA__, { player, spencer, camera, renderer } = q;
  const pad = document.getElementById("move-pad"), rect = pad.getBoundingClientRect();
  const original = renderer.render;
  let frames;
  renderer.render = function(ctx, w, h, cam, actors, ...args) {
    frames = actors.slice(0, 2).map(a => a.spriteFrame);
    return original.call(this, ctx, w, h, cam, actors, ...args);
  };
  function steer(tilt) {
    const distance = Math.sign(tilt) * (.14 + .86 * Math.abs(tilt)) * rect.width * .31;
    pad.dispatchEvent(new PointerEvent("pointermove", {
      pointerId, clientX: rect.x + rect.width / 2 - distance * 2 / Math.sqrt(5),
      clientY: rect.y + rect.height / 2 - distance / Math.sqrt(5),
    }));
  }
  function segment(tilt, ticks) {
    steer(tilt);
    const start = player.u;
    let lastDog = spencer.u, moving = false, starts = 0, backwards = 0, overlaps = 0, peakSeparation = 0;
    const poses = [], dogPoses = [];
    let previous, previousDog, firstStep, maxHoldPx = 0, maxVisiblePx = 0;
    let originX, originY, sole, visibleAtStart;
    for (let i = 0; i < ticks; i++) {
      q.stepFixed(1);
      if (!i) firstStep = start - player.u;
      const delta = lastDog - spencer.u;
      if (Math.abs(delta) > 1e-7 && !moving) starts++;
      moving = Math.abs(delta) > 1e-7;
      if (tilt * delta < -1e-7) backwards++;
      const sep = Math.hypot(player.u - spencer.u, player.v - spencer.v);
      if (sep < 0.46) overlaps++;
      peakSeparation = Math.max(peakSeparation, sep);
      lastDog = spencer.u;
      const [human, dog] = frames;
      if (!human?.u32 || !dog?.u32) throw Error("Missing cached sprite pixels");
      if (human.u32 !== previous) poses.push(i);
      if (dog.u32 !== previousDog) dogPoses.push(i);
      // Measure in the scene, before camera follow. Track the same solid sole pixel
      // throughout a held drawing. This cannot identify stance across different art.
      const {sx, sy} = camera.worldToScene(player.u, player.v, player.z);
      const x = Math.round(sx) - human.anchorX, y = Math.round(sy) - human.anchorY;
      const changed = human.u32 !== previous;
      if (changed) {
        sole = human.u32.findLastIndex(px => (px >>> 24) === 255);
        if (sole < 0) throw Error("No opaque pixel in sprite");
        originX = x;
        originY = y;
      }
      const col = x + sole % human.w - renderer.left;
      const row = y + Math.floor(sole / human.w) - renderer.top;
      const visible = renderer.frameU32[row * renderer.stride + col] === human.u32[sole];
      if (changed) visibleAtStart = visible;
      const drift = Math.hypot(x - originX, y - originY);
      maxHoldPx = Math.max(maxHoldPx, drift);
      if (visibleAtStart && visible) maxVisiblePx = Math.max(maxVisiblePx, drift);
      previous = human.u32;
      previousDog = dog.u32;
      if (Math.abs(player.v - v) > 1e-6 || !q.physics.canStandAt(spencer.u, spencer.v, .20))
        throw Error("Motion lane obstructed or companion outside floor");
    }
    return { ticks, firstStep, meters: start - player.u, poses, dogPoses, starts, backwards, overlaps, peakSeparation, maxHoldPx, maxVisiblePx };
  }
  try {
    q.teleportForVisualQA(u, v);
    Object.assign(spencer, { u: u + .74, v, z: q.physics.getElevation(u + .74, v), moving: false });
    q.companionAI.reset(u, v, player.z);
    const n = corner ? 120 : 30;
    const slow = segment(.5, n);
    const full = segment(1, n);
    const idle = segment(0, 180);
    const reverse = segment(-1, corner ? 135 : 30);
    segment(0, 45);
    document.getElementById("btn-speed").click();
    const boost = segment(1, corner ? 60 : 5);
    return {
      zone: q.zoneMeta.zoneId,
      speed: player.walkSpeed ?? player.speed,
      walkSpeed: player.walkSpeed ?? player.speed,
      runSpeed: player.runSpeed ?? player.walkSpeed ?? player.speed,
      slow, full, idle, reverse, boost,
    };
  } finally {
    renderer.render = original;
  }
}

function verifyStrideClock(pointerId, u, v, corner, stairRoute) {
  const q = window.__TPC_QA__, { player, spencer, physics, renderer, jusseliaSprites } = q;
  const pad = document.getElementById("move-pad"), rect = pad.getBoundingClientRect();
  const speedBtn = document.getElementById("btn-speed");
  const original = renderer.render;
  let lastHuman = null;
  renderer.render = function(ctx, w, h, cam, actors, ...args) {
    lastHuman = actors[0]?.spriteFrame ?? null;
    return original.call(this, ctx, w, h, cam, actors, ...args);
  };
  const assertOk = (ok, msg) => { if (!ok) throw Error(msg); };
  const padSteer = (tilt) => {
    const distance = Math.sign(tilt) * (0.14 + 0.86 * Math.abs(tilt)) * rect.width * 0.31;
    pad.dispatchEvent(new PointerEvent("pointermove", {
      pointerId,
      clientX: rect.x + rect.width / 2 - distance * 2 / Math.sqrt(5),
      clientY: rect.y + rect.height / 2 - distance / Math.sqrt(5),
    }));
  };
  const startU = Math.floor(u * 4) / 4 + 0.125;
  const startV = Math.floor(v * 4) / 4 + 0.125;
  const reset = (cu = startU, cv = startV, gait = "walk") => {
    if (speedBtn.getAttribute("aria-pressed") === "true") speedBtn.click();
    q.setKeys([]);
    player.path = [];
    player.pendingInteractable = null;
    player.moving = false;
    player.stridePhase = 0;
    player.strideCount = 0;
    player.distanceMeters = 0;
    player.gait = gait;
    player.lastLift = null;
    player.liftCount = 0;
    q.teleportForVisualQA(cu, cv);
    const sx = physics.canStandAt(cu + 0.74, cv, 0.20) ? cu + 0.74 : cu;
    Object.assign(spencer, { u: sx, v: cv, z: physics.getElevation(sx, cv), moving: false });
    q.companionAI.reset(cu, cv, player.z);
  };
  try {
    // 1. Equal-distance phase invariance across pad, keyboard, and tap paths (pure -u vector)
    const targetDist = 0.96;
    const sameGaitRuns = [];
    const runToDist = (label, expectedGait, stepFn) => {
      reset(startU, startV, expectedGait);
      for (let i = 0; i < 180 && player.distanceMeters < targetDist; i++) stepFn();
      assertOk(player.distanceMeters >= targetDist, label + " did not reach " + targetDist + "m");
      assertOk(player.gait === expectedGait, label + " unexpected gait " + player.gait + " (expected " + expectedGait + ")");
      const totalPhase = player.strideCount + player.stridePhase;
      const expectedPhase = player.distanceMeters / player.strideMeters;
      assertOk(Math.abs(totalPhase - expectedPhase) < 1e-6, label + " phase mismatch " + totalPhase + " vs " + expectedPhase);
      return { label, totalPhase, distanceMeters: player.distanceMeters, strideMeters: player.strideMeters };
    };

    if (!corner) {
      sameGaitRuns.push(runToDist("pad-0.5", "walk", () => { padSteer(0.5); q.stepFixed(1); }));
      padSteer(0);
    } else {
      const slowWalk = runToDist("corner-pad-0.5", "walk", () => { padSteer(0.5); q.stepFixed(1); });
      assertOk(Math.abs(slowWalk.strideMeters - jusseliaSprites.strideLength("walk", player.facing)) < 1e-6, "corner slow pad did not use walk stride");
      padSteer(0);
    }
    const hasRunSpeed = (player.runSpeed ?? player.walkSpeed) > player.walkSpeed;
    const mainGait = corner && !hasRunSpeed ? "jog" : "walk";
    sameGaitRuns.push(runToDist("pad-1.0", mainGait, () => { padSteer(1.0); q.stepFixed(1); }));
    padSteer(0);
    sameGaitRuns.push(runToDist("keys-wa", mainGait, () => { q.setKeys(["w", "a"]); q.stepFixed(1); }));
    q.setKeys([]);

    reset(startU, startV, mainGait);
    const goalU = startU - 1.25;
    q.actions.walkTo({ u: goalU, v: startV, z: physics.getElevation(goalU, startV) });
    assertOk(player.path.length > 0, "tap path failed to generate");
    for (let i = 0; i < 180 && player.distanceMeters < targetDist; i++) q.stepFixed(1);
    assertOk(player.distanceMeters >= targetDist, "tap path did not reach " + targetDist + "m");
    assertOk(player.gait === mainGait, "tap path unexpected gait " + player.gait);
    sameGaitRuns.push({
      label: "tap-path",
      totalPhase: player.strideCount + player.stridePhase,
      distanceMeters: player.distanceMeters,
      strideMeters: player.strideMeters,
    });
    const oneStepPhase = (player.speed / 60) / player.strideMeters + 1e-6;
    for (let i = 0; i < sameGaitRuns.length; i++) {
      for (let j = i + 1; j < sameGaitRuns.length; j++) {
        const diff = Math.abs(sameGaitRuns[i].totalPhase - sameGaitRuns[j].totalPhase);
        assertOk(diff <= oneStepPhase, `Phase invariance failed: ${sameGaitRuns[i].label} vs ${sameGaitRuns[j].label} diff=${diff}`);
      }
    }

    // 2. Phase continuity across turns & gait changes + teleport exclusion
    reset(startU, startV, mainGait);
    let expectedTotal = 0;
    const stepAndAccum = (label) => {
      const pu = player.u, pv = player.v;
      q.stepFixed(1);
      const moved = player.moving ? Math.hypot(player.u - pu, player.v - pv) : 0;
      expectedTotal += moved / player.strideMeters;
      const actualTotal = player.strideCount + player.stridePhase;
      assertOk(Math.abs(actualTotal - expectedTotal) < 1e-6, label + " continuity mismatch");
    };
    q.setKeys(["w", "a"]);
    for (let i = 0; i < 8; i++) stepAndAccum("turn-wa");
    const phaseAtTurn = player.stridePhase;
    q.setKeys(["s", "d"]);
    stepAndAccum("turn-sd-first");
    assertOk(player.stridePhase !== 0 && player.stridePhase >= phaseAtTurn || player.strideCount > 0, "Phase reset on turn");
    for (let i = 0; i < 7; i++) stepAndAccum("turn-sd");
    q.setKeys([]);
    const phaseBeforeGait = player.stridePhase;
    padSteer(0.5);
    stepAndAccum("gait-half-first");
    assertOk(player.stridePhase !== 0 && (player.stridePhase >= phaseBeforeGait || player.strideCount > 0), "Phase reset on gait change");
    for (let i = 0; i < 7; i++) stepAndAccum("gait-half");
    padSteer(0);

    const phaseBeforeTp = player.stridePhase;
    const distBeforeTp = player.distanceMeters;
    q.teleportForVisualQA(startU, startV);
    assertOk(player.stridePhase === phaseBeforeTp && player.distanceMeters === distBeforeTp, "Teleport altered stride phase/distance");

    // 3. Blocked motion exclusion & 1-axis wall-slide post-collision advancement
    const fullStepDist = player.speed / 60;
    const diagStep = fullStepDist * Math.SQRT1_2;
    let slideCell = null;
    for (let row = 2; row < physics.rows - 2 && !slideCell; row++) {
      for (let col = 2; col < physics.cols - 2 && !slideCell; col++) {
        const cell = physics.cellToWorld(col, row);
        const pt = { u: cell.u + 0.08, v: cell.v };
        const z = physics.getElevation(pt.u, pt.v);
        if (!physics.canStandAt(pt.u, pt.v, player.radius) || Math.abs(z) > 1e-6) continue;
        if (!physics.canStandAt(pt.u + diagStep, pt.v, player.radius, z)
          && physics.canStandAt(pt.u, pt.v + diagStep, player.radius, z)
          && !physics.moveCapsule(pt.u, pt.v, fullStepDist, 0, player.radius).moved) {
          slideCell = pt;
        }
      }
    }
    assertOk(slideCell, "No wall-slide test cell found");

    // Pure +u into blocked wall -> moving=false, phase unchanged (keys "s"+"d")
    reset(slideCell.u, slideCell.v, "walk");
    const blockedPhase = player.stridePhase;
    q.setKeys(["s", "d"]);
    q.stepFixed(1);
    q.setKeys([]);
    assertOk(!player.moving && player.stridePhase === blockedPhase, "Blocked wall step advanced stride phase");

    // Diagonal (+u, +v) -> pure screen down ("s") slides along +v with reduced distance
    reset(slideCell.u, slideCell.v, "walk");
    const preSlideU = player.u, preSlideV = player.v, preSlidePhase = player.stridePhase;
    q.setKeys(["s"]);
    q.stepFixed(1);
    q.setKeys([]);
    const slideDist = Math.hypot(player.u - preSlideU, player.v - preSlideV);
    assertOk(player.moving && slideDist > 0 && slideDist < fullStepDist * 0.9, `Wall slide distance unexpected: ${slideDist} vs ${fullStepDist}`);
    const deltaPhase = (player.strideCount + player.stridePhase) - preSlidePhase;
    assertOk(Math.abs(deltaPhase - slideDist / player.strideMeters) < 1e-9, "Wall slide did not advance phase by actual post-collision distance");

    // 4. Stair climb & foot-contact roll/lift check
    const exits = q.zoneMeta.exits;
    const feetSeen = new Set();
    const stagesSeen = new Set();
    try {
      q.zoneMeta.exits = [];
      reset(stairRoute.from[0], stairRoute.from[1], "walk");
      const startZ = player.z;
      player.path = physics.findPath(player.u, player.v, stairRoute.to[0], stairRoute.to[1], player.radius);
      assertOk(player.path.length > 0, "Stair route unreachable");
      for (let i = 0; i < 450 && player.path.length > 0; i++) {
        q.stepFixed(1);
        const sup = player.support;
        assertOk(sup && sup.foot && sup.stage, "Missing support descriptor during stair climb");
        if (player.moving) {
          feetSeen.add(sup.foot);
          stagesSeen.add(sup.stage);
        }
        assertOk(lastHuman?.u32, "Missing rendered player frame during stair climb");
        const px = lastHuman.u32[sup.y * lastHuman.w + sup.x];
        assertOk((px >>> 24) >= 128, `Support contact (${sup.x},${sup.y}) transparent on rendered frame`);
      }
      assertOk(player.z - startZ > 0.18, `Stair climb elevation delta too small: ${player.z - startZ}`);
      assertOk(feetSeen.has("right") && feetSeen.has("left"), "Stair climb did not alternate both feet");
      assertOk(stagesSeen.has("heel") && stagesSeen.has("flat") && stagesSeen.has("toe"), "Stair climb missing heel/flat/toe stages");
      assertOk(player.liftCount >= 2 && Boolean(player.lastLift?.foot), "Stair climb did not record foot lifts");
      if (stairRoute.to[0] === 9.25 && stairRoute.to[1] === 8) {
        // Also verify Spencer follows single-file cleanly through the 1.5m workroom doorway
        // and advances distanceMeters purely by post-collision paw travel.
        reset(3.2, 4.0, "walk");
        spencer.distanceMeters = 0;
        player.path = physics.findPath(player.u, player.v, 7.0, 4.0, player.radius);
        for (let i = 0; i < 160 && player.path.length > 0; i++) {
          const prevSU = spencer.u, prevSV = spencer.v, prevSD = spencer.distanceMeters;
          q.stepFixed(1);
          const dStep = Math.hypot(spencer.u - prevSU, spencer.v - prevSV);
          assertOk(Math.abs((spencer.distanceMeters - prevSD) - dStep) < 1e-6, "Spencer distanceMeters mismatch");
          assertOk(physics.canStandAt(spencer.u, spencer.v, 0.20), "Spencer clipped doorway");
        }
        assertOk(spencer.u > 5.5 && spencer.distanceMeters > 2.0, `Spencer failed doorway follow: u=${spencer.u}, d=${spencer.distanceMeters}`);
      }
      return { runs: sameGaitRuns.length, feet: [...feetSeen], stages: [...stagesSeen], liftCount: player.liftCount };
    } finally {
      q.zoneMeta.exits = exits;
      reset(startU, startV, "walk");
    }
  } finally {
    padSteer(0);
    q.setKeys([]);
    renderer.render = original;
    void jusseliaSprites;
  }
}

// Read the exact submitted frames and their authored support pixels before camera follow.
// Run via the pilot URL, without substituting the pilot spawns in a normal corner session.
function replaySE(pointerId, baseline) {
  const q = window.__TPC_QA__;
  const { player, spencer, jusseliaSprites, spencerSprites, renderer, camera } = q;
  const pad = document.getElementById("move-pad"), r = pad.getBoundingClientRect();
  const original = renderer.render;
  let frames;
  renderer.render = function(ctx, w, h, cam, actors, ...args) {
    frames = actors.slice(0, 2).map(a => a.spriteFrame);
    return original.call(this, ctx, w, h, cam, actors, ...args);
  };
  function run(gait) {
    const speedBtn = document.getElementById("btn-speed");
    const hasRun = (player.runSpeed ?? player.walkSpeed) > player.walkSpeed;
    const wantBoost = hasRun && gait === "jog";
    if ((speedBtn.getAttribute("aria-pressed") === "true") !== wantBoost) speedBtn.click();
    const usePadWalk = !hasRun && gait === "walk";
    const dist = (usePadWalk ? .14 + .86 * .5 : 0) * r.width * .31;
    pad.dispatchEvent(new PointerEvent("pointermove", {
      pointerId, clientX: r.x + r.width / 2 + dist * 2 / Math.sqrt(5),
      clientY: r.y + r.height / 2 + dist / Math.sqrt(5),
    }));
    q.setKeys(usePadWalk ? [] : ["s", "d"]);
    const clips = [jusseliaSprites, spencerSprites].map(s => s.clipsByDir.se?.[gait]?.frames);
    if (baseline) for (const strip of clips) {
      if (strip.length !== 8 || strip.some(frame => frame.w !== 128 || frame.h !== 128))
        throw Error("Expected eight 128px " + gait + " drawings");
      for (const [i, frame] of strip.entries()) {
        const samePixels = other => frame.u32.every((pixel, j) => pixel === other.u32[j]);
        if (strip.slice(0, i).some(samePixels)) throw Error("Duplicate " + gait + " drawing " + i);
      }
    }
    const samples = [[], []], seen = [new Set(), new Set()];
    let previous, ox, oy, maxHoldPx = 0, starts = 0, moving = false, backwards = 0, overlaps = 0;
    const start = player.u;
    for (let i = 0; i < 120; i++) {
      const lastU = spencer.u;
      q.stepFixed(1);
      const du = spencer.u - lastU;
      if (Math.abs(du) > 1e-7 && !moving) starts++;
      moving = Math.abs(du) > 1e-7;
      if (du < -1e-7) backwards++;
      if (Math.hypot(player.u - spencer.u, player.v - spencer.v) < .46) overlaps++;
      for (const [k, actor] of [player, spencer].entries()) {
        if (!actor.moving) continue;
        const frame = frames[k], { u, v, z, support } = actor;
        if (!baseline && k === 1 && gait === "jog") {
          if (!spencerSprites.byDir.se.includes(frame)) throw Error("Spencer changed scale on turn");
          seen[k].add(frame);
          continue;
        }
        if (actor.facing !== "se" || actor.gait !== gait || frame !== clips[k][support?.col])
          throw Error("Unexpected pilot drawing for actor " + k + " at " + gait + " tick " + i);
        if (!baseline && gait === "walk") {
          for (const {x,y} of support.plants) {
            if ((frame.u32[y*frame.w+x] >>> 24) < 128) throw Error("Plant missed the sprite");
            if (frame.shadow.alpha[(y-frame.anchorY+frame.shadow.radius)*frame.w+x] < 50)
              throw Error("Plant missed its shadow");
          }
        }
        seen[k].add(frame);
        samples[k].push({ u, v, z, support, anchorX: frame.anchorX, anchorY: frame.anchorY });
      }
      const { sx, sy } = camera.worldToScene(player.u, player.v, player.z);
      const x = Math.round(sx), y = Math.round(sy);
      if (frames[0] !== previous) { previous = frames[0]; ox = x; oy = y; }
      maxHoldPx = Math.max(maxHoldPx, Math.hypot(x - ox, y - oy));
    }
    return { stride: player.strideMeters, meters: player.u - start, unique: seen.map(s => s.size), starts, backwards, overlaps, maxHoldPx, samples };
  }
  try {
    const spawn = [player.u, player.v, spencer.u, spencer.v];
    const walk = run("walk");
    pad.dispatchEvent(new PointerEvent("pointermove", {pointerId, clientX:r.x+r.width/2, clientY:r.y+r.height/2}));
    q.stepFixed(30);
    const jog = run("jog");
    return { spawn, projection: camera.proj, walk, jog };
  } finally {
    const speedBtn = document.getElementById("btn-speed");
    if (speedBtn.getAttribute("aria-pressed") === "true") speedBtn.click();
    q.setKeys([]);
    renderer.render = original;
  }
}

async function withPad(chrome, touch, fn, ...args) {
  const center = await chrome.evalJS(`(() => {
    const pad = document.getElementById("move-pad"), r = pad.getBoundingClientRect();
    pad.addEventListener("pointerdown", e => window.motionPointer = e.pointerId, {once:true});
    return {x:r.x+r.width/2, y:r.y+r.height/2};
  })()`);
  if (touch) await chrome.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[center]});
  else await chrome.send("Input.dispatchMouseEvent", {type:"mousePressed", button:"left", buttons:1, ...center});
  try {
    return await chrome.evalJS(`(${fn})(window.motionPointer, ...${JSON.stringify(args)})`);
  } finally {
    if (touch) await chrome.send("Input.dispatchTouchEvent", {type:"touchEnd", touchPoints:[]});
    else await chrome.send("Input.dispatchMouseEvent", {type:"mouseReleased", button:"left", buttons:0, ...center});
  }
}

// Compare the rendered head to the corresponding source pose, accounting only for
// integer weight shifts. Verify every sample, including the front-facing pass.
function verifyWalkRig() {
  const {jusseliaSprites: sheet, spencerSprites: dog} = window.__TPC_QA__;
  const baseDog = dog.idle.se;
  const top = f => f.u32.findIndex(p => p >>> 24 >= 128);
  for (const frame of dog.clipsByDir.se.walk.frames) {
    const delta = top(frame) - top(baseDog);
    for (let y=12;y<=38;y++) for (let x=31;x<baseDog.w;x++) {
      const j = y*baseDog.w+x;
      if (baseDog.u32[j] !== frame.u32[j+delta]) throw Error("Companion face changed");
    }
  }
  let total = 0;
  for (const dir of sheet.dirs) for (const gait of ["walk", "jog"]) {
    const clip = sheet.clipsByDir[dir][gait], base = sheet.idle[dir];
    if (clip.idleFrame !== base) throw Error("Changed rest pose");
    const first = base.u32.findIndex(p => (p >>> 24) >= 128);
    for (const [i, frame] of clip.frames.entries()) {
      const delta = frame.u32.findIndex(p => (p >>> 24) >= 128) - first;
      if (frame.w !== base.w || Math.abs(delta) > 3 * base.w) throw Error("Changed scale or excess bounce");
      for (let j = 4 * base.w; j < 39 * base.w; j++)
        if (base.u32[j] !== frame.u32[j + delta]) throw Error("Face changed in " + dir + " " + gait);
      const {x,y,foot,stage} = clip.contacts.supports[i];
      if ((frame.u32[y * frame.w + x] >>> 24) < 128) throw Error("Empty contact");
      if (dir === "s" && (foot === "right" ? x >= frame.anchorX : x <= frame.anchorX))
        throw Error("Front-facing shoe crossed center");
      if (stage === "flat" && frame.shadow.alpha[(y - frame.anchorY + frame.shadow.radius) * frame.w + x] < 50)
        throw Error("Missing shoe shadow " + dir + " " + gait);
      total++;
    }
  }
  return total;
}

// Follow every simultaneous plant, including the one leaving at a transfer.
// Both pivots share the same footprint. Remove their measured source offset
// so that changing from heel to toe cannot conceal a forward jump.
function verifyPlants(samples, camera, dog) {
  const shoe = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname,
    "../web/data/walk_rig.json"))).walkStudy.walker.shoe;
  const expected = dog ? ["right_front","left_rear","left_front","right_rear"] : ["right","left"];
  const active = new Map();
  let maxPx = 0, overlap = 0;
  for (const {u,v,z,anchorX,anchorY,support} of samples) {
    const plants = support.plants;
    assert(plants.length >= (dog ? 2 : 1), "Missing support in walk");
    if (plants.length > (dog ? 2 : 1)) overlap++;
    assert.equal(new Set(plants.map(p => p.foot)).size, plants.length);
    const {sx,sy} = camera.worldToScene(u,v,z);
    for (const foot of active.keys()) if (!plants.some(p => p.foot === foot)) active.delete(foot);
    for (const p of plants) {
      assert(expected.includes(p.foot));
      const [dx,dy] = dog ? [0,0] : shoe[p.pivot];
      const x = Math.round(sx) + p.x - anchorX - dx;
      const y = Math.round(sy) + p.y - anchorY - dy;
      if (!active.has(p.foot)) {
        active.set(p.foot, [x,y]);
      }
      const [ox,oy] = active.get(p.foot);
      maxPx = Math.max(maxPx, Math.hypot(x-ox,y-oy));
    }
  }
  assert(overlap > 0, "No load transfer");
  // At startup another paw may already be down from the previous cycle.
  const order = samples.map(s => s.support.foot).filter((foot,i) =>
    !i || foot !== samples[i-1].support.foot);
  assert(order.length >= expected.length);
  for (const [i,foot] of order.entries()) assert.equal(foot, expected[i%expected.length]);
  const maxPlantDriftProdPx = maxPx * 32 * Math.SQRT2 / camera.proj.tileW;
  assert(maxPlantDriftProdPx <= 2, "Walk slipped across a plant or roll");
  return {maxPlantDriftProdPx, overlapTicks:overlap, order};
}

async function measurePilot(chrome, url, width, touch, baseline) {
  const query = "?qa=1&review=corner&pilot=se" + (baseline ? "&baseline" : "");
  await chrome.send("Page.navigate", { url: url + "/" + query });
  await until(chrome, `location.search === "${query}" && !!window.__TPC_QA__`);
  const result = await withPad(chrome, touch, replaySE, baseline);
  assert.deepEqual(result.spawn, [96.5, 10.5, 95.76, 11.22], "Pilot must open on its own clean sidewalk save");
  const camera = new IsoCamera25D({projection: result.projection});
  for (const gait of ["walk", "jog"]) {
    const run = result[gait];
    assert(Math.abs(run.meters - (gait === "walk" ? 3.6 : 7.2)) < 1e-5);
    if (baseline) assert.deepEqual(run.unique, [8, 8]);
    else {
      assert(run.unique[0] >= 32 && (gait === "walk" ? run.unique[1] >= 30 : run.unique[1] === 4), "Stiff walk or dog changed sheets");
      // Two seconds of travel, two footfalls per stride.
      run.stepsPerMinute = run.meters / run.stride * 2 * (60 / 2);
      assert(run.stepsPerMinute < (gait === "walk" ? 120 : 170), "Marching cadence");
    }
    assert.equal(run.starts, 1);
    assert.equal(run.backwards, 0);
    assert.equal(run.overlaps, 0);
    assert(run.maxHoldPx <= 12, "SE held drawing traveled over 12 scene pixels");
    for (const [k, name] of ["jusselia", "spencer"].entries()) {
      if (!baseline && k === 1 && gait === "jog") continue; // Original dog sheet has no annotated paws.
      const drift = measureContactDrift(run.samples[k], camera);
      const pads = !baseline && gait === "walk" && k === 1;
      assert(drift.flatRuns >= 2 && drift.stagesSeen.length === (pads ? 1 : 3), "Missing SE contact phases");
      if (!baseline && gait === "walk") Object.assign(drift, verifyPlants(run.samples[k],camera,pads));
      if (!baseline) assert(drift.maxFlatDriftProdPx <= 2, "SE flat sole slipped during " + gait);
      run[name] = drift;
    }
    delete run.samples;
    console.log(baseline ? "Retired SE" : "Walk review", width, gait, run.unique, "peak flat-contact drift (production px)",
      run.jusselia.maxFlatDriftProdPx.toFixed(2), run.spencer?.maxFlatDriftProdPx.toFixed(2) ?? "unmarked");
  }
  if (baseline) return result;
  result.poses = await chrome.evalJS(`(${verifyWalkRig})()`);
  assert.equal(result.poses, 7 * (40 + 56) + 64 + 56);
  // Change direction under live input, then return to the original test heading.
  await chrome.evalJS(`(() => {
    const q = window.__TPC_QA__;
    for (const [keys, facing] of [[["s"],"s"], [["s","d"],"se"], [["d"],"e"], [["s","d"],"se"]]) {
      q.setKeys(keys);
      q.stepFixed(12);
      const frame = q.jusseliaSprites.getFrameForActor(q.player);
      if (q.player.facing !== facing || !q.player.moving || frame.w !== q.jusseliaSprites.idle[facing].w)
        throw Error("Style changed or stalled during turn to " + facing);
    }
  })()`);
  await withPad(chrome, touch, pointerId => {
    const q = window.__TPC_QA__, pad = document.getElementById("move-pad");
    const r = pad.getBoundingClientRect(), d = (.14 + .86 * .5) * r.width * .31;
    q.setKeys([]);
    pad.dispatchEvent(new PointerEvent("pointermove", {
      pointerId, clientX:r.x+r.width/2+d*2/Math.sqrt(5), clientY:r.y+r.height/2+d/Math.sqrt(5),
    }));
    q.stepFixed(18);
    if (![q.player, q.spencer].every(actor => actor.facing === "se" && actor.gait === "walk" && actor.support?.plants))
      throw Error("Walk capture missed the southeast study");
    return true;
  });
  const view = width === 1440 ? "desktop" : width === 390 ? "portrait" : "landscape";
  await chrome.screenshot(path.join(out, "se-" + view + ".png"));
  return result;
}

async function measure(web, zone, u, v, width = 1440, height = 900) {
  const corner = zone === "z2_corner", touch = width !== 1440;
  const app = await startStaticServer(web);
  let chrome;
  try {
    chrome = await launchChromeCDP();
    await chrome.setViewport(width, height, touch ? 3 : 1, touch);
    const query = corner ? "review=corner" : "zone=" + zone;
    await chrome.send("Page.navigate", { url: app.url + "/?qa=1&" + query });
    await until(chrome, "!!window.__TPC_QA__");
    assert(await chrome.evalJS(`[window.__TPC_QA__.jusseliaSprites, window.__TPC_QA__.spencerSprites].every(
      s => !s.clipsByDir.se && ["walk", "jog"].every(gait => s.strideLength(gait, "se") === s.strideLength(gait, "nw"))
    )`), "Review strips or stride lengths leaked outside the pilot");
    const m = await withPad(chrome, touch, replay, u, v, corner);

    assert.equal(m.zone, zone);
    const hasRun = m.runSpeed > m.walkSpeed;
    assert.equal(m.walkSpeed, corner ? 1.8 : 2.6, "Unexpected change to travel pace");
    const boostFactor = hasRun ? m.runSpeed / m.walkSpeed : 3;
    for (const [key, factor] of Object.entries({slow:.5, full:1, idle:0, reverse:-1, boost:boostFactor})) {
      const s = m[key], step = m.walkSpeed * factor / 60;
      assert(Math.abs(s.firstStep - step) < 1e-6, zone + " input response " + key);
      assert(Math.abs(s.meters - step * s.ticks) < 1e-6, zone + " distance " + key);
      if (factor && key !== "boost") assert(s.poses.length > 1, zone + " frozen " + key);
    }
    assert(m.full.poses.length >= m.slow.poses.length + 2, zone + " cadence did not scale with distance");
    if (corner) {
      assert.equal(m.slow.starts, 1, "Slow follow must sustain one continuous run");
      assert.equal(m.reverse.backwards, 0, "Companion must not backtrack on open reversal");
      assert.equal(m.reverse.overlaps, 0, "Companion must not pass through player on open reversal");
      assert(m.full.maxHoldPx <= 24, "Held drawing traveled farther than baseline");
    }

    if (width === 1440) {
      const proof = await withPad(chrome, touch, verifyStrideClock, u, v, corner, STAIR_ROUTES[zone]);
      console.log(zone, "stride/contact proof:", JSON.stringify(proof));
    }

    if (corner) {
      m.baseline = await measurePilot(chrome, app.url, width, touch, true);
      m.pilot = await measurePilot(chrome, app.url, width, touch, false);
    }
    assert.deepEqual([...chrome.exceptions, ...chrome.consoleErrors, ...app.failed404s], []);
    measurements.push({ width, height, ...m });
    console.log(zone, width, "slow/full pose runs", m.slow.poses.length, m.full.poses.length,
      "slow dog starts", m.slow.starts, "max full held-pose travel (px)", m.full.maxHoldPx.toFixed(1));
  } finally {
    chrome?.close();
    app.server.close();
  }
}

try {
  verifyContactUnitContracts();
  await measure(buildPlainMap(path.join(temp, "web")), plainRoute.origin, 3.5, 4);
  const web = path.resolve(import.meta.dirname, "../web");
  await measure(web, "z1_post_office", 5.8, 6.2);
  await measure(web, "z2_78th_77th_walk", 12.7, 15);
  for (const [w,h] of [[1440,900], [390,844], [844,390]]) await measure(web, "z2_corner", 129, 11, w, h);
  const issues = [];
  for (const m of measurements.filter(m => m.zone === "z2_corner")) {
    const check = (ok, reason) => { if (!ok) issues.push(m.width + " " + reason); };
    // Ignore one-tick boundary rounding at a loop seam.
    check(m.full.poses.length >= m.slow.poses.length + 2, "no clear cadence increase at double speed");
    check(m.slow.starts === 1, "companion failed to sustain slow follow");
    check(m.reverse.backwards === 0, "companion moved away on reversal");
    check(m.idle.poses.length > 1 && m.idle.dogPoses.length > 1, "missing settle or idle variation");
    check(m.full.maxHoldPx <= 12, "held drawing traveled over 12 scene pixels");
    for (const gait of ["walk", "jog"]) for (const name of ["jusselia", "spencer"]) {
      const drift = m.pilot[gait][name];
      check(drift?.maxFlatDriftProdPx <= 2, gait + " " + name + (drift ? " excess flat contact drift" : " lacks verified paw contacts"));
    }
  }
  fs.mkdirSync(out, {recursive:true});
  const report = path.join(out, "motion.json");
  fs.writeFileSync(report, JSON.stringify({measurements, issues}, null, 2) + "\n");
  console.log("Movement controls passed. Open motion targets:", issues.length, report);
  if (targets) assert.deepEqual(issues, [], "Motion repair targets remain open");
} finally {
  fs.rmSync(temp, {recursive:true, force:true});
}
