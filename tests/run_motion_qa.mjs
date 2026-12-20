// Record the real sprite frames submitted to Canvas2D, in a disposable Chrome profile.
// Normal mode guards controls and records known defects. --targets also asserts repair goals.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildPlainMap, plainRoute } from "./build_plain_map.mjs";
import { startStaticServer, launchChromeCDP, until } from "./run_qa.mjs";

const out = process.env.TPC_QA_OUT || fs.mkdtempSync(path.join(os.tmpdir(), "tpc-motion-"));
const targets = process.argv.includes("--targets");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "tpc-motion-map-"));
const measurements = [];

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
    let lastDog = spencer.u, moving = false, starts = 0, backwards = 0;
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
    return { ticks, firstStep, meters: start - player.u, poses, dogPoses, starts, backwards, maxHoldPx, maxVisiblePx };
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
    return { zone: q.zoneMeta.zoneId, speed: player.speed, slow, full, idle, reverse, boost };
  } finally {
    renderer.render = original;
  }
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
    const center = await chrome.evalJS(`(() => {
      const pad = document.getElementById("move-pad"), r = pad.getBoundingClientRect();
      pad.addEventListener("pointerdown", e => window.motionPointer = e.pointerId, {once:true});
      return {x:r.x+r.width/2, y:r.y+r.height/2};
    })()`);
    if (touch) await chrome.send("Input.dispatchTouchEvent", {type:"touchStart", touchPoints:[center]});
    else await chrome.send("Input.dispatchMouseEvent", {type:"mousePressed", button:"left", buttons:1, ...center});
    const m = await chrome.evalJS(`(${replay})(window.motionPointer,${u},${v},${corner})`);
    assert.equal(m.zone, zone);
    assert.equal(m.speed, corner ? 3.6 : 2.6, "Unexpected change to travel pace");
    assert.deepEqual([...chrome.exceptions, ...chrome.consoleErrors, ...app.failed404s], []);
    for (const [key, factor] of Object.entries({slow:.5, full:1, idle:0, reverse:-1, boost:3})) {
      const s = m[key], step = m.speed * factor / 60;
      assert(Math.abs(s.firstStep - step) < 1e-6, zone + " input response " + key);
      assert(Math.abs(s.meters - step * s.ticks) < 1e-6, zone + " distance " + key);
      if (factor && key !== "boost") assert(s.poses.length > 1, zone + " frozen " + key);
    }
    if (corner) {
      assert(m.slow.starts > 0 && m.slow.starts <= 11, "Slow follow regressed");
      assert(m.reverse.backwards <= 4, "Reversal regressed");
      assert(m.full.maxHoldPx <= 24, "Held drawing traveled farther than baseline");
    }
    measurements.push({ width, height, ...m });
    console.log(zone, width, "slow/full pose runs", m.slow.poses.length, m.full.poses.length,
      "slow dog starts", m.slow.starts, "max full held-pose travel (px)", m.full.maxHoldPx.toFixed(1));
  } finally {
    chrome?.close();
    app.server.close();
  }
}

try {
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
  }
  fs.mkdirSync(out, {recursive:true});
  const report = path.join(out, "motion.json");
  fs.writeFileSync(report, JSON.stringify({measurements, issues}, null, 2) + "\n");
  console.log("Movement controls passed. Open motion targets:", issues.length, report);
  if (targets) assert.deepEqual(issues, [], "Motion repair targets remain open");
} finally {
  fs.rmSync(temp, {recursive:true, force:true});
}
