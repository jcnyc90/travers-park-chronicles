import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { startStaticServer, launchChromeCDP, until } from "./run_qa.mjs";

const out = process.env.TPC_QA_OUT || fs.mkdtempSync(path.join(os.tmpdir(), "tpc-corner-"));
fs.mkdirSync(out, { recursive: true });
console.log("Corner evidence", out);
const app = await startStaticServer(),
  c = await launchChromeCDP();
const run = c.evalJS;
const url = app.url + "/?review=corner&qa=1";
const results = {};

// Follow the real route button, keep the same camera, walking path and
// breadcrumb queue, and sample both actors' pixels after compositing.
function setup() {
  const q = window.__TPC_QA__;
  const { player: p, spencer: s, camera, street, renderer: r, physics } = q;

  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  const distance = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
  const walk = document.getElementById("btn-guide");
  function hud() {
    const els = [...document.querySelectorAll("#move-pad, #btn-speed, #hud-controls button:not([hidden]), #telemetry-pill, #touch-hint:not([hidden]), .world-label:not([hidden])")];
    const boxes = els.map((el) => el.getBoundingClientRect());
    for (const [i, b] of boxes.entries()) {
      check(
        b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight,
        "HUD outside viewport",
      );
      if (els[i].tagName === "BUTTON") check(b.width >= 44 && b.height >= 44, "Small target");
      for (const a of boxes.slice(i + 1))
        check(
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          "HUD overlap",
        );
    }
  }
  function visibleNeighbor() {
    const n = street.neighbor;
    const pt = camera.worldToScene(n.u, n.v, n.z);
    const foot = camera.sceneToScreen(pt.sx, pt.sy, innerWidth, innerHeight);
    const head = foot.y - 110 * camera.scale;
    const margin = Math.max(
      ...Array.from(
        document.querySelectorAll("#telemetry-pill"),
        (b) => b.getBoundingClientRect().bottom,
      ),
    );
    check(
      head > margin && foot.x > 15 && foot.x < innerWidth - 15,
      "Greeting behind HUD " + [head, margin, foot.x],
    );
  }
  function pixels() {
    hud();
    // Compare the visible frame with and without each sprite, leaving
    // all other actors, shadows, signal faces and Depth16 in place.
    const render = r.render;
    let min = Infinity;
    try {
      r.render = function (...args) {
        render.apply(r, args);
        const full = r.frameU32.slice();
        for (const i of [0, 1]) {
          const actor = args[4][i],
            sprite = actor.spriteFrame;
          const { sx, sy } = camera.worldToScene(actor.u, actor.v, actor.z);
          const point = camera.sceneToScreen(sx, sy, innerWidth, innerHeight);
          check(
            point.x > 0 && point.x < innerWidth && point.y > 0 && point.y < innerHeight,
            "Actor off screen",
          );
          actor.spriteFrame = { ...sprite, u32: new Uint32Array(sprite.u32.length) };
          render.apply(r, args);
          actor.spriteFrame = sprite;
          let n = 0;
          for (let j = 0; j < full.length; j++) if (full[j] !== r.frameU32[j]) n++;
          min = Math.min(min, n);
          check(n > 100, "Sprite missing " + [i, n, p.u, p.v]);
        }
        render.apply(r, args);
      };
      q.stepFixed(0);
    } finally {
      r.render = render;
    }
    return min;
  }
  const n = street.neighbor;
  const initial = n.u;
  q.stepFixed(45);
  check(n.moving && n.u !== initial, "No idle routine");
  const start = street.light.state;
  for (let t = 0; t < 1000 && street.light.state === start; t++) q.stepFixed(1, false);
  check(street.light.state !== start, "Frozen signal");
  let steps, reacted, resumed, held, states, peak, crumbs, path;
  // The real-time frame profile and screenshots also advance the simulation.
  // Observe each real and fixed tick, including transitions between CDP calls.
  const stepStreet = street.step.bind(street);
  street.step = (...args) => {
    stepStreet(...args);
    states?.add(street.light.state);
  };
  window.begin = () => {
    steps = 0;
    reacted = resumed = held = false;
    states = new Set([street.light.state]);
    peak = 0;
    crumbs = q.companionAI.breadcrumbs;
    document.getElementById("btn-map").click();
    walk.click();
    path = p.path;
    check(path.length, "No guided path");
    return walk.textContent;
  };
  window.advanceTo = (target, back) => {
    const goal = street.data.guide[back ? 1 : 0];
    const done = () => (target === null ? !p.path.length : back ? p.u >= target : p.u <= target);
    while (!done()) {
      check(++steps < 3200 && p.path.length, "Route stalled at " + [p.u, p.v]);
      const prev = { u: p.u, v: p.v },
        dog = { u: s.u, v: s.v },
        x = camera.x,
        y = camera.y;
      const waiting = street.waiting(p);
      q.stepFixed(1, false);
      check(
        q.camera === camera &&
          q.physics === physics &&
          q.companionAI.breadcrumbs === crumbs &&
          path === p.path,
        "Outdoor reset",
      );
      check(Math.abs(x - camera.x) < 5 && Math.abs(y - camera.y) < 5, "Camera discontinuity");
      const stride = p.speed / 60;
      const pStep = distance(p, prev), sStep = distance(s, dog);
      // worldPhysics corner-assist can add up to 0.75*|du| perpendicular slide on curb corners.
      check(pStep <= stride * 1.25 + 1e-6 && sStep <= stride * 1.35 + 1e-6, `Actor jump p=${pStep.toFixed(4)} s=${sStep.toFixed(4)} stride=${stride.toFixed(4)} at [${p.u.toFixed(2)},${p.v.toFixed(2)}] dog [${s.u.toFixed(2)},${s.v.toFixed(2)}]`);
      check(
        physics.canStandAt(p.u, p.v, 0.28) &&
          physics.canStandAt(s.u, s.v, 0.2) &&
          physics.canStandAt(n.u, n.v, 0.28),
        "Invalid capsule",
      );
      peak = Math.max(peak, distance(p, s));
      check(peak < 1.85, "Leash separation " + peak);
      if (waiting && street.waiting(p)) {
        held = true;
        check(!distance(p, prev), "Red entry");
      }
      if (n.reacting) {
        reacted = true;
        check(
          !n.moving && street.status(p) === n.greeting,
          "No visible reaction",
        );
      } else if (reacted && n.moving) resumed = true;
    }
    if (target === 125) {
      check(n.reacting, "No greeting at encounter");
      q.stepFixed(0);
      check(!document.querySelector(".world-label").hidden && document.querySelector("#touch-hint").textContent === n.greeting, "Missing label or greeting");
      visibleNeighbor();
    }
    if (target === null) {
      check(distance(p, goal) < 0.35, "Wrong destination");
      check(reacted && resumed, "Neighbor did not react and resume");
      for (const phase of ["stop", "walk", "clear"]) {
        check(states.has(phase), "Signal missed " + phase + " during " + (back ? "return" : "outbound") + " walk");
      }
    }
    return { steps, peak, reacted, resumed, held, signalStates: [...states], minimumPixels: pixels(), u: p.u };
  };
  window.profile = async () => {
    const samples = [];
    let before = await new Promise(requestAnimationFrame);
    for (let i = 0; i < 180; i++) {
      const time = await new Promise(requestAnimationFrame);
      samples.push(time - before);
      before = time;
    }
    samples.sort((a, b) => a - b);
    return {
      frames: samples.length,
      p50ms: samples[89],
      p95ms: samples[170],
      plateBytes: r.baseU32.byteLength + r.depthBytes.byteLength,
      frameBytes: r.frameU32.byteLength,
      canvasPixels: document.querySelector("canvas").width * document.querySelector("canvas").height,
    };
  };
  return pixels();
}

// Complete both pieces from the objective button at each pace. Count real
// simulation ticks, including any red-light waits, without changing the clock.
async function followObjective() {
  const q = window.__TPC_QA__, el = id => document.getElementById(id);
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const timings = [];
  let expectedRatio = 3;
  for (const fast of [false, true]) {
    if (fast) el("btn-speed").click();
    const {player, spencer, street, physics} = q;
    const hasRun = (player.runSpeed ?? player.walkSpeed) > player.walkSpeed;
    expectedRatio = hasRun ? player.runSpeed / player.walkSpeed : 3;
    check(hasRun ? (player.walkSpeed === 1.8 && player.runSpeed === 3.6) : player.walkSpeed === 3.6, "Wrong corner pace");
    el("next-action").click();
    q.stepFixed(240);
    check(q.fsm.is("DIALOGUE") && el("zone-title").textContent.includes("1/2"), "Missed Rosa");
    q.advanceDialogue();
    street.index = street.tick = 0;
    el("next-action").click();
    let ticks = 0, waiting = 0;
    while (q.fsm.is("EXPLORE") && ++ticks < 2600) {
      const {u,v} = player;
      const held = street.waiting(player);
      q.stepFixed(1,false);
      if (held && street.waiting(player)) {
        check(player.u === u && player.v === v, "Bypassed red signal");
        waiting++;
      }
      check(physics.canStandAt(player.u,player.v,player.radius) &&
        physics.canStandAt(spencer.u,spencer.v,.2), "Left the route");
      check(Math.hypot(player.u-spencer.u,player.v-spencer.v)<1.85, "Spencer fell behind");
    }
    check(q.fsm.is("DIALOGUE") && el("zone-title").textContent.includes("2/2"), "Missed school page");
    timings.push({fast, ticks, waiting});
    q.advanceDialogue();
    q.advanceDialogue();
    el("next-action").click();
    check(q.fsm.is("DOCUMENT_INSPECT") && !el("document-modal").hidden, "File did not open");
    el("btn-close-doc").click();
    if (fast) el("btn-speed").click();
    await q.loadZone(q.zoneMeta.zoneId,"default",{reset:true,useFade:false});
  }
  const moving = t => t.ticks-t.waiting;
  check(Math.abs(moving(timings[0])/moving(timings[1])-expectedRatio)<.06, "Boosted route pace");
  return timings;
}

try {
  for (const [label, width, height, dpr] of [
    ["desktop", 1440, 900, 1],
    ["portrait", 390, 844, 3],
    ["landscape", 844, 390, 3],
  ]) {
    await c.setViewport(width, height, dpr, dpr > 1);
    await c.send("Page.navigate", { url: url + "&view=" + label });
    await until(c, "!!window.__TPC_QA__ && !!navigator.serviceWorker.controller");
    // Use the public reset/save controls, including their mode boundaries.
    await run('document.querySelector("#btn-save").click();true');
    await until(c, 'document.querySelector("#save-status").textContent.includes("saved")');
    await run('document.querySelector("#btn-reset-save").click();true');
    await until(c, 'document.querySelector("#save-status").textContent.includes("reset")');
    await run('document.querySelector("#btn-close-modal").click();true');
    const snap = (name) => c.screenshot(path.join(out, "corner-" + label + "-" + name + ".png"));
    const report = (results[label] = {});
    report.objective = await run("(" + followObjective.toString() + ")()");
    if (dpr > 1) {
      // Native touch at the visible neighbor, including the approach walk.
      const pt = await run(`(()=>{
        const {camera,street}=__TPC_QA__, n=street.neighbor;
        const {sx,sy}=camera.worldToScene(n.u,n.v,.6);
        return camera.sceneToScreen(sx,sy,innerWidth,innerHeight);
      })()`);
      assert(pt.x > 0 && pt.y > 0 && pt.x < width && pt.y < height);
      await c.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [pt] });
      await c.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      assert(await run('__TPC_QA__.stepFixed(180); __TPC_QA__.fsm.is("DIALOGUE")'));
      await run('__TPC_QA__.advanceDialogue();document.querySelector("#btn-save").click();true');
      await until(c, 'document.querySelector("#save-status").textContent.includes("saved")');
      await run('document.querySelector("#btn-reset-save").click();true');
      await until(c, 'document.querySelector("#save-status").textContent.includes("reset")');
      await run('document.querySelector("#btn-close-modal").click();true');
    }
    report.startPixels = await run("(" + setup.toString() + ")()");
    await snap("frontage");
    await run('document.querySelector("#btn-map").click();true');
    await until(
      c,
      'document.querySelector("#street-map img").naturalWidth>0 && !document.querySelector("#map-modal").hidden',
    );
    await snap("map");
    await run('document.querySelector("#close-map").click();true');
    for (const back of [false, true]) {
      await run("begin()");
      const leg = (report[back ? "return" : "out"] = []);
      for (const at of back ? [85, 103, 125, null] : [125, 105, 93, 85, 78, null]) {
        leg.push(await run("advanceTo(" + at + "," + back + ")"));
        if (!back && [125, 85, null].includes(at))
          await snap(at === 125 ? "neighbor" : at === 85 ? "crossing" : "arrival");
        if (!back && at === 105) report.profile = await run("profile()");
      }
    }
    // Check the speed toggle cannot bypass a red light or triple its clock.
    // Reset afterward so the independent clue route starts at the Post Office.
    assert(await run(`(async()=>{
      const q=__TPC_QA__,a=q.street.signal.anchors[0],speed=document.getElementById("btn-speed");
      q.teleportForVisualQA(a.u+1,a.v);
      q.street.index=0;q.street.tick=0;
      speed.click();begin();q.stepFixed(20);
      const held=q.street.waiting(q.player)&&q.player.u===a.u+1&&q.street.tick===20;
      q.stepFixed(120);
      const released=q.player.u<a.u;
      speed.click();
      await q.loadZone(q.zoneMeta.zoneId,"default",{reset:true,useFade:false});
      return held && released;
    })()`), "Boosted crossing did not wait and resume");
    // Play in either order via the world labels and arbitrary map taps.
    // No teleports or auto walk for this part of the check.
    report.case = await run(`(()=>{
      const q=__TPC_QA__, el=id=>document.getElementById(id);
      const check=(ok,msg)=>{if(!ok)throw Error(msg)};
      const to = (u,v) => {
        el("btn-map").click();
        const map=el("walk-map"), b=map.getBoundingClientRect(), p=q.physics;
        map.dispatchEvent(new MouseEvent("click",{
          clientX:b.left+b.width*(u-p.uMin)/(p.uMax-p.uMin),
          clientY:b.top+b.height*(v-p.vMin)/(p.vMax-p.vMin)
        }));
        q.stepFixed(2400);
        check(Math.hypot(q.player.u-u,q.player.v-v)<.65, "Missed chosen map spot "+[u,v,q.player.u,q.player.v]);
      };
      const collect=(i,total)=>{
        const badge=document.querySelectorAll(".world-label")[i];
        check(!badge.hidden, "Missing label "+i);
        badge.click();
        q.stepFixed(240);
        check(q.fsm.is("DIALOGUE"),"No interaction");
        check(el("zone-title").textContent.includes(total+"/2"),"Missing progress");
        q.advanceDialogue();
      };
      const reversed=innerWidth===844;
      if(!reversed)collect(0,1);
      to(115,11);
      to(76.5,10.5);
      collect(1,reversed?1:2);
      if(reversed){to(127,10);collect(0,2)}
      check(q.fsm.is("DIALOGUE") && el("dialogue-text").textContent.includes("79-17"),"Missing reward");
      q.advanceDialogue();q.stepFixed(1);
      el("btn-clues").click();
      check(el("clue-list").children.length===3 && el("clue-list").textContent.includes("79-17"),"Notebook");
      el("btn-close-clues").click();
      return {reversed, clues:q.getSave().clues, flags:q.getSave().flags};
    })()`);
    await snap("solved");
    console.log(label, report.out.at(-1), report.return.at(-1), report.profile);
  }
  const saved = await run(`(async()=>{
    const q=__TPC_QA__;q.getSave().clues.push("qa-only");await q.persistNow();
    const json=q.exportSaveJson(),code=q.exportSaveCode();
    await q.importSaveInput(code);await q.importSaveInput(json);
    return JSON.parse(json);
  })()`);
  await c.send("Network.enable");
  await c.send("Network.emulateNetworkConditions", {
    offline: true,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await c.send("Page.reload");
  await until(c, 'window.__TPC_QA__?.getSave().clues.includes("qa-only")');
  const restored = await run("__TPC_QA__.getSave()");
  for (const field of ["party", "clues", "flags", "zoneId", "clock"]) assert.deepEqual(restored[field], saved[field]);
  assert(await run('localStorage.getItem("tpc_save_schema_v1")===null'));
  await c.send("Page.navigate", { url: app.url + "/?qa=1" });
  await until(c, 'window.__TPC_QA__?.zoneMeta.zoneId==="z1_post_office"');
  assert.equal(await run("__TPC_QA__.getSave().clues.length"), 0);
  assert.deepEqual([...c.consoleErrors, ...c.exceptions, ...app.failed404s], []);
  fs.writeFileSync(path.join(out, "corner-results.json"), JSON.stringify(results, null, 2));
  console.log(
    "Gates 4–5, 7 PASS: continuous round trips, visible actors, signal, response, HUD, saves and offline reload",
  );
} finally {
  c.close();
  app.server.close();
}
