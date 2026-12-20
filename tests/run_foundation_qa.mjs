import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { verifyPad } from "./movement_pad.mjs";
import { buildPlainMap, plainRoute } from "./build_plain_map.mjs";
import { launchChromeCDP, paintedRoute, startStaticServer, testRecoveryAndOffline, until } from "./run_qa.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.TPC_QA_OUT || fs.mkdtempSync(path.join(tmpdir(), "tpc-engine-proof-"));
// Geometry-specific checkpoints; every case runs through the same assertions.
const workroom = {
  id: plainRoute.origin, open: [3, 4], touchFrom: [5, 4], touch: [7.1, 4], stairFrom: [7.1, 4],
  stair: [9.25, 8], height: .66, inspect: "fixture_desk", ledge: [9.25, 8.4, 0, 1],
};
const painted = [
  { id: "z1_post_office", open: [5.8, 6.2], touch: [7.6, 6.8], stairFrom: [5.8, 6.2],
    stair: [3.6, 1], height: .44, inspect: "redacted_mail" },
  { id: "z2_78th_77th_walk", open: [12.7, 15], touch: [12.5, 12], stairFrom: [11.7, 11.2],
    stair: [9.5, 5.4], height: .24, inspect: "tree_walk_bench", ambient: true },
];

function verifyMovement(test) {
  const qa = window.__TPC_QA__;
  const { physics, player, spencer, camera, companionAI } = qa;
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function place(u, v) {
    check(physics.canStandAt(u, v, player.radius), "Movement checkpoint is inside collision");
    qa.teleportForVisualQA(u, v);
    player.path = [];
    player.pendingInteractable = null;
    Object.assign(spencer, { u, v, z: player.z });
    companionAI.reset(u, v, player.z);
  }
  function position(actor = player) {
    return {u: actor.u, v: actor.v, z: actor.z};
  }
  function distance(a, b) {
    return Math.hypot(a.u - b.u, a.v - b.v);
  }
  function key(type, name) {
    window.dispatchEvent(new KeyboardEvent(type, { key: name }));
  }
  function advance(steps) {
    const previous = player.z;
    qa.stepFixed(steps);
    check(physics.canStandAt(player.u, player.v, player.radius), "Player clipped during fixed-step movement");
    check(physics.canStandAt(spencer.u, spencer.v, 0.20), "Companion clipped during fixed-step movement");
    if (steps === 1) check(Math.abs(player.z - previous) <= physics.maxStepHeight + 1e-6, "Single step exceeded elevation limit");
  }
  function pointer(sx, sy) {
    const canvas = document.getElementById("viewport-canvas");
    const rect = canvas.getBoundingClientRect();
    const pt = camera.sceneToScreen(sx, sy, rect.width, rect.height);
    check(pt.x >= 0 && pt.x < rect.width && pt.y >= 0 && pt.y < rect.height, "Touch checkpoint is outside the viewport");
    for (const type of ["pointerdown", "pointerup"]) {
      canvas.dispatchEvent(new PointerEvent(type, { clientX: rect.left + pt.x, clientY: rect.top + pt.y, pointerType: "touch" }));
    }
  }

  const facings = new Set();
  const directions = [["w"],["w","d"],["d"],["s","d"],["s"],["s","a"],["a"],["w","a"]];
  for (const keys of directions) {
    place(...test.open);
    const start = position();
    keys.forEach((name) => key("keydown", name));
    advance(7);
    keys.forEach((name) => key("keyup", name));
    check(Math.abs(distance(start, player) - player.speed * 7 / 60) < 1e-6, "Keyboard displacement differs from fixed-step speed");
    facings.add(player.facing);
  }
  check(facings.size === 8, "Eight input directions did not produce eight facings");

  // Locate a legal floor cell beside a one-axis wall and verify a tangential slide.
  let slide = null;
  for (let row = 2; row < physics.rows - 2 && !slide; row++) {
    for (let col = 2; col < physics.cols - 2 && !slide; col++) {
      const cell = physics.cellToWorld(col, row);
      const pt = {u: cell.u + .08, v: cell.v};
      const z = physics.getElevation(pt.u, pt.v);
      if (!physics.canStandAt(pt.u, pt.v, player.radius) || Math.abs(z) > 1e-6) continue;
      const normal = .048;
      if (!physics.canStandAt(pt.u + normal, pt.v, player.radius, z)
        && physics.canStandAt(pt.u, pt.v + normal, player.radius, z)) {
        const result = physics.moveCapsule(pt.u, pt.v, normal, normal, player.radius);
        check(result.moved && result.v > pt.v && result.u === pt.u, "Wall projection did not produce a parallel slide");
        slide = pt;
      }
    }
  }
  check(slide, "No wall-slide checkpoint found");

  const touchStart = test.touchFrom ?? test.open;
  place(...touchStart);
  const goal = camera.worldToScene(...test.touch, physics.getElevation(...test.touch));
  const roundTrip = camera.sceneToWorldRay(goal.sx, goal.sy, physics);
  check(Math.hypot(roundTrip.u - test.touch[0], roundTrip.v - test.touch[1]) < .10, "Flat ground picking drifted");
  pointer(goal.sx, goal.sy);
  check(!player.pendingInteractable && player.path.length, "Ground tap failed to dispatch exploration path");
  for (let i = 0; i < 220 && player.path.length; i++) advance(1);
  check(Math.hypot(player.u - test.touch[0], player.v - test.touch[1]) < .32, "Touch did not reach the requested ground");

  // The Tree Walk stairs overlap a live portal. Test the movement subsystem
  // in isolation here. The offline corridor test exercises the same live exits.
  const exits = qa.zoneMeta.exits;
  try {
    qa.zoneMeta.exits = [];
    place(...test.stairFrom);
    player.path = physics.findPath(player.u, player.v, ...test.stair, player.radius);
    check(player.path.length, "Stairs are unreachable");
    for (let i = 0; i < 450; i++) advance(1);
    check(Math.hypot(player.u - test.stair[0], player.v - test.stair[1]) < .32 && player.z >= test.height - .015,
      `Player did not climb to the expected elevation (${player.u}, ${player.v}, ${player.z})`);
    check(distance(player, spencer) <= 1.35 && spencer.z >= player.z - .32, "Companion failed to follow the stairs");
  } finally {
    qa.zoneMeta.exits = exits;
  }

  if (test.ledge) {
    const [u,v,du,dv] = test.ledge;
    place(u, v);
    const height = player.z;
    for (let i = 0; i < 50; i++) {
      const step = physics.moveCapsule(player.u, player.v, du * player.speed / 60, dv * player.speed / 60, player.radius);
      Object.assign(player, step);
    }
    check(player.z >= height - .04 && player.v < 9, "Player crossed a sheer ledge");
  }

  const item = qa.zoneMeta.interactables.find((it) => it.id === test.inspect);
  if (test.neighbor) place(qa.street.neighbor.u, qa.street.neighbor.v + 1.4);
  else place(item.approachU, item.approachV);
  key("keydown", "e");
  const opened = qa.fsm.is("DIALOGUE");
  check(opened, "The inspection key did not open dialogue");
  const start = position();
  key("keydown", "d");
  advance(3);
  key("keyup", "d");
  if (test.ambient) {
    check(qa.fsm.is("EXPLORE") && distance(start, player) > 0, "Ambient dialogue did not give movement back");
  } else {
    check(qa.fsm.is("DIALOGUE") && distance(start, player) === 0, "Mandatory dialogue did not retain input");
    for (let i = 0; i < 6 && qa.fsm.is("DIALOGUE"); i++) key("keydown", "e");
    if (qa.fsm.is("DOCUMENT_INSPECT")) {
      const clue = document.querySelector("#doc-paper-content .clue-btn");
      check(clue, "Document inspection did not expose a clue");
      clue.click();
      document.getElementById("btn-close-doc").click();
      check(qa.getSave().clues.length > 0, "Document clue was not recorded");
    }
    check(qa.fsm.is("EXPLORE"), "Dialogue did not return control");
    advance(1);
    check(distance(start, player) === 0, "Closing the dialogue replayed a stale movement key");
  }

  // A depth-buffer change must never change world movement.
  place(...test.open);
  key("keydown", "d");
  advance(7);
  key("keyup", "d");
  const baseline = position();
  const mask = qa.renderer.depthBytes.slice();
  qa.renderer.depthBytes.fill(255);
  try {
    place(...test.open);
    key("keydown", "d");
    advance(7);
    key("keyup", "d");
    check(distance(player, baseline) === 0 && player.z === baseline.z, "Depth16 affected physics");
  } finally {
    qa.renderer.depthBytes.set(mask);
  }
  return { directions: facings.size, slide: true, tap: true, stairs: true, companion: true, dialogue: true, depthIndependent: true };
}

async function verifyMobileTouch(chrome, test) {
  const viewportPoint = await chrome.evalJS(`(() => {
    const qa = window.__TPC_QA__;
    qa.teleportForVisualQA(...${JSON.stringify(test.touchFrom ?? test.open)});
    const rect = document.getElementById("viewport-canvas").getBoundingClientRect();
    const [u, v] = ${JSON.stringify(test.touch)};
    const pt = qa.camera.worldToScene(u, v, qa.physics.getElevation(u, v));
    const ptScreen = qa.camera.sceneToScreen(pt.sx, pt.sy, rect.width, rect.height);
    return {x: Math.round(rect.left + ptScreen.x), y: Math.round(rect.top + ptScreen.y)};
  })()`);
  await chrome.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [viewportPoint] });
  await chrome.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  assert(await chrome.evalJS(`(() => {
    const qa = window.__TPC_QA__;
    const [u, v] = ${JSON.stringify(test.touch)};
    for (let i = 0; i < 250 && qa.player.path.length; i++) qa.stepFixed(1);
    return Math.hypot(qa.player.u - u, qa.player.v - v) < .32 && !qa.player.pendingInteractable;
  })()`), `${test.id}: native mobile tap missed open floor`);

  const start = await chrome.evalJS(`(() => {
    const qa = window.__TPC_QA__;
    qa.teleportForVisualQA(...${JSON.stringify(test.open)});
    const rect = document.getElementById("viewport-canvas").getBoundingClientRect();
    return { x: Math.round(rect.left + rect.width / 2 - 55), y: Math.round(rect.top + rect.height * .60) };
  })()`);
  await chrome.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
  await chrome.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...start, x: start.x + 48 }] });
  assert(await chrome.evalJS(`(() => {
    const qa = window.__TPC_QA__;
    const { u, v } = qa.player;
    qa.stepFixed(6);
    return qa.player.u > u + .1 && qa.player.v < v - .1 && !qa.player.path.length
      && qa.physics.canStandAt(qa.player.u, qa.player.v, qa.player.radius);
  })()`), `${test.id}: drag did not steer to the right`);
  await chrome.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  assert(await chrome.evalJS(`(() => {
    const qa = window.__TPC_QA__;
    const { u, v } = qa.player;
    qa.stepFixed(6);
    return qa.player.u === u && qa.player.v === v && !qa.player.path.length;
  })()`), `${test.id}: released drag kept moving or left a tap path`);
}

async function verifyScenes(web, cases, query = "") {
  const { server, url, failed404s } = await startStaticServer(web);
  const chrome = await launchChromeCDP();
  try {
    await chrome.send("Page.navigate", { url: url + "?qa=1" + query });
    await until(chrome, "Boolean(window.__TPC_QA__)");

    for (const test of cases) {
      await chrome.evalJS(`(async () => {
        const qa = window.__TPC_QA__;
        if (qa.zoneMeta.zoneId !== ${JSON.stringify(test.id)}) await qa.loadZone(${JSON.stringify(test.id)}, "default", { useFade: false });
        return true;
      })()`);
      const result = await chrome.evalJS(`(${verifyMovement.toString()})(${JSON.stringify(test)})`);
      assert.equal(result.directions, 8);
      for (const [label, width, height, dpr] of [
        ["desktop",1440,900,1], ["iphone_portrait",390,844,2], ["iphone_landscape",844,390,2],
      ]) {
        await chrome.setViewport(width, height, dpr, dpr > 1);
        await verifyPad(chrome, test, dpr > 1);
        if (dpr > 1) await verifyMobileTouch(chrome, test);
        await chrome.screenshot(path.join(out, `${test.id}-foundation-${label}.png`));
      }
      const checkpoint = await chrome.evalJS(`(async () => {
        const qa = window.__TPC_QA__;
        const {u,v,z} = qa.player;
        Object.assign(qa.spencer, {u,v,z});
        qa.companionAI.reset(u,v,z);
        qa.getSave().clock.phase = "moody_grey";
        await qa.persistNow();
        return JSON.parse(qa.exportSaveJson());
      })()`);
      await chrome.send("Page.reload");
      await until(chrome, `window.__TPC_QA__?.zoneMeta.zoneId === ${JSON.stringify(test.id)}`);
      const restored = await chrome.evalJS("window.__TPC_QA__.getSave()");
      for (const key of ["zoneId", "party", "clock", "clues", "flags"]) assert.deepEqual(restored[key], checkpoint[key], `${test.id} reload ${key}`);
      assert(await chrome.evalJS(`(() => {
        const qa = window.__TPC_QA__;
        const saved = qa.getSave().party;
        return qa.player.u === saved.jusselia.u && qa.player.v === saved.jusselia.v && qa.player.z === saved.jusselia.z
          && qa.spencer.u === saved.spencer.u && qa.spencer.v === saved.spencer.v && qa.spencer.z === saved.spencer.z;
      })()`), `${test.id} runtime did not place both actors at their saved positions`);
      console.log(`PASS ${test.id}: 360° pad, 3× boost, eight keys, wall slide, touch, stairs, companion, dialogue, Depth16 isolation and save/reload`);
      await chrome.setViewport(1440, 900, 1, false);
    }
    assert(!chrome.consoleErrors.length && !chrome.exceptions.length && !failed404s.length, "Unexpected browser errors");
  } finally {
    chrome.close();
    server.close();
  }
}

const phase = process.argv[2] || "all";
assert(["all", "plain", "painted", "corner"].includes(phase), "Use all, plain, painted or corner");
fs.mkdirSync(out, { recursive: true });
console.log(`Evidence directory: ${out}`);
if (phase === "all" || phase === "plain") {
  const temp = fs.mkdtempSync(path.join(tmpdir(), "tpc-foundation-"));
  try {
    const web = buildPlainMap(path.join(temp, "web"));
    await verifyScenes(web, [workroom]);
    await testRecoveryAndOffline({ ...plainRoute, webDir: web });
    console.log("Plain-map foundation passed");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}
if (phase === "all" || phase === "painted") {
  await verifyScenes(path.join(root, "web"), painted);
  await testRecoveryAndOffline(paintedRoute);
  console.log("Painted-scene foundation regressions passed");
}
if (phase === "corner") {
  await verifyScenes(path.join(root, "web"), [{
    id: "z2_corner", open: [113, 10], touch: [111, 10], stairFrom: [129, 11],
    stair: [131.375, 14.125], height: .56, ambient: true, neighbor: true,
  }], "&review=corner");
}
