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
    const els = [...document.querySelectorAll("#hud-controls button:not([hidden]), #telemetry-pill")];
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
        document.querySelectorAll(".hud-top button:not([hidden])"),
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
          actor.spriteFrame = null;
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
  window.begin = () => {
    steps = 0;
    reacted = resumed = held = false;
    states = new Set();
    peak = 0;
    crumbs = q.companionAI.breadcrumbs;
    walk.click();
    path = p.path;
    check(path.length, "No guided path");
    return walk.textContent;
  };
  window.advanceTo = (target, back) => {
    const goal = street.data.guide[back ? 1 : 0];
    const done = () => (target === null ? !p.path.length : back ? p.u >= target : p.u <= target);
    while (!done()) {
      check(++steps < 2400 && p.path.length, "Route stalled at " + [p.u, p.v]);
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
      check(distance(p, prev) < 0.05 && distance(s, dog) < 0.05, "Actor jump");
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
      states.add(street.light.state);
      if (n.reacting) {
        reacted = true;
        check(
          !n.moving && document.querySelector("#telemetry-line").textContent === n.greeting,
          "No visible reaction",
        );
      } else if (reacted && n.moving) resumed = true;
    }
    if (target === 125) {
      check(n.reacting, "No greeting at encounter");
      visibleNeighbor();
    }
    if (target === null) {
      check(distance(p, goal) < 0.35, "Wrong destination");
      check(reacted && resumed, "Neighbor did not react and resume");
      check(states.size === 3, "Signal cycle incomplete");
    }
    return { steps, peak, reacted, resumed, held, minimumPixels: pixels(), u: p.u };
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
    await run('document.querySelector("#btn-clues").click();true');
    await until(
      c,
      'document.querySelector("#street-map img").naturalWidth>0 && !document.querySelector("#map-modal").hidden',
    );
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
    if (![...report.out, ...report.return].some((a) => a.held)) {
      // If both trips caught green, check a departure against red.
      assert(
        await run(`(()=>{
        const q=__TPC_QA__,a=q.street.signal.anchors[0];
        q.teleportForVisualQA(a.u+1,a.v);q.street.index=0;q.street.tick=0;
        begin();q.stepFixed(20);return q.street.waiting(q.player)&&q.player.u===a.u+1;
      })()`),
      );
    }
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
  for (const field of ["party", "clues", "zoneId", "clock"]) assert.deepEqual(restored[field], saved[field]);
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
