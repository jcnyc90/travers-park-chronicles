// Run after foundation QA. --capture records one fixed-camera 60 Hz source,
// plus the normal camera at three viewport sizes. No real saves are used.
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { launchChromeCDP, startStaticServer, until } from "./run_qa.mjs";
import { decodePngRGBA } from "./png.mjs";

const out = process.env.TPC_QA_OUT || ".studio/m3";
const capture = process.argv.includes("--capture");
const read = (file) => JSON.parse(fs.readFileSync(file));
const manifest = read("web/asset-manifest.json");
const models = read("web/assets/sprites/m3/cast.json");
const route = "/?qa=1&review=corner&pilot=m3";
fs.mkdirSync(out, { recursive: true });
const report = { release: manifest.buildVersion, route, hz: 60, sources: {}, views: [], models: [] };
const hash = (data) => createHash("sha256").update(data).digest("hex");
const study = "assets/sprites/m3/cast.json";
report.sources[study] = hash(fs.readFileSync("web/" + study));
assert.equal(report.sources[study], manifest.checksums["./" + study]);

for (const model of models) {
  assert.equal(model.heading, "se");
  const measures = {};
  for (const [name, clip] of Object.entries(model.clips)) {
    const file = "assets/sprites/" + clip.file;
    const digest = hash(fs.readFileSync("web/" + file));
    assert.equal(manifest.checksums["./" + file], digest);
    report.sources[file] = digest;
    const { w, h, rgba } = decodePngRGBA("web/" + file);
    assert.equal(w, clip.w * clip.frames.length);
    assert.equal(h, clip.h);
    if (clip.fps)
      assert(Math.abs((clip.strideMeters * clip.fps) / clip.frames.length - (name === "walk" ? 3.6 : 10.8)) < 0.0001);
    const unique = new Set();
    for (const [i, f] of clip.frames.entries()) {
      const pixels = [];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < clip.w; x++) {
          const j = (y * w + i * clip.w + x) * 4;
          const [r, g, b, a] = rgba.subarray(j, j + 4);
          if (x === 0 || x === clip.w - 1 || y === 0 || y === h - 1) assert(!a, f.key + " clipped");
          assert(!(a > 0 && a < 230 && Math.min(r, g, b) > 235), f.key + " white matte");
          pixels.push(r, g, b, a);
        }
      unique.add(hash(Buffer.from(pixels)));
      const distance = (a, b) => Math.round(Math.hypot(a[0] - b[0], a[1] - b[1]) * 10) / 10;
      if (f.toe) assert(rgba[(f.toe[1] * w + i * clip.w + f.toe[0]) * 4 + 3] >= 128);
      const lean =
        f.knee && f.shoulder
          ? (Math.atan2(f.shoulder[0] - f.pelvis[0], f.pelvis[1] - f.shoulder[1]) * 180) / Math.PI
          : undefined;
      measures[f.key] = {
        crown: clip.anchorY - f.crown[1],
        pelvis: clip.anchorY - f.pelvis[1],
        lean,
        segments: f.knee
          ? [distance(f.pelvis, f.knee), distance(f.knee, f.ankle)]
          : [distance(f.pelvis, f.shoulder), distance(f.shoulder, f.wrist)],
      };
    }
    assert.equal(unique.size, clip.frames.length);
  }
  report.models.push({ id: model.id, measures });
}
assert.equal(models[0].heightMeters, 1.65);
assert.equal(models[1].heightMeters, 0.62);
const [person, pet] = report.models.map((m) => m.measures);
assert(Math.abs(pet["look-up"].crown / person.watch.crown - 0.62 / 1.65) < 0.005);
for (const side of ["right", "left"]) {
  const dip = 1 - person[side + "-contact"].crown / person[side + "-pass"].crown;
  assert(dip >= 0.03 && dip <= 0.04);
  for (const key of ["-flight", "-load"]) assert(Math.abs(person[side + key].lean - 11) < 1.2);
}
assert(pet["left-catch"].crown < pet.reach.crown && pet["right-catch"].crown < pet.opposite.crown);

function replay() {
  const q = window.__TPC_QA__,
    { camera, renderer, player, spencer, jusseliaSprites, spencerSprites } = q;
  const fixed = document.createElement("canvas");
  fixed.width = 1152;
  fixed.height = 768;
  const ctx = fixed.getContext("2d");
  const centre = camera.worldToScene(105.2, 10.5);
  const cam = Object.create(camera);
  Object.assign(cam, { x: centre.sx, y: centre.sy - 68, scale: 1 });
  const sets = [jusseliaSprites, spencerSprites],
    cast = [player, spencer];
  let actual,
    tick = 0;
  const render = renderer.render;
  renderer.render = function (...args) {
    actual = args[4];
    return render.apply(this, args);
  };
  function advance(record) {
    if (tick === 120) q.setKeys(["s", "d"]);
    if (tick === 240 || tick === 294) document.getElementById("btn-speed").click();
    if (tick === 306) q.setKeys([]);
    q.stepFixed(1);
    if (record) render.call(renderer, ctx, fixed.width, fixed.height, cam, actual, null, q.physics);
    const poses = cast.map((a, n) => {
      const f = actual[n].spriteFrame;
      const { sx, sy } = camera.worldToScene(a.u, a.v, a.z);
      const x = Math.round(sx) - f.anchorX,
        y = Math.round(sy) - f.anchorY;
      const c = sets[n].motion?.clips[f.clip];
      return {
        u: a.u,
        v: a.v,
        z: a.z,
        dir: a.facing,
        clip: f.clip,
        key: f.pose?.key,
        phase: a.stridePhase,
        cycles: a.strideCount,
        lift: c ? f.anchorY - c.anchorY + f.shadowOffsetY : 0,
        toe: f.pose?.toe && [x + f.pose.toe[0], y + f.pose.toe[1]],
        plants: f.support?.plants.map((p) => [p.foot, p.stage, x + p.x, y + p.y]),
        x,
        y,
      };
    });
    tick++;
    return [poses, record ? fixed.toDataURL("image/png").split(",")[1] : null];
  }
  // Reversal, blocked southeast at the end of the actual sidewalk, and reset.
  function interrupt() {
    q.setKeys(["s", "d"]);
    q.stepFixed(2);
    const started = player.moving && actual[0].spriteFrame.clip === "start";
    q.setKeys([]);
    q.stepFixed(1);
    const released = !player.moving && actual[0].spriteFrame.clip === "stop";
    q.setKeys(["s", "d"]);
    q.stepFixed(2);
    const resumed = player.moving && actual[0].spriteFrame.clip === "start";
    q.setKeys(["a", "w"]);
    q.stepFixed(1);
    const turn = player.facing === "nw" && !actual[0].spriteFrame.pose;
    q.setKeys(["s", "d"]);
    q.stepFixed(1);
    const returned = player.facing === "se" && !!actual[0].spriteFrame.pose;
    q.teleportForVisualQA(137.6, 10.5);
    q.stepFixed(30);
    const blocked = !player.moving && actual[0].spriteFrame.clip === "idle";
    const phase = player.stridePhase;
    q.teleportForVisualQA(130, 14.125);
    const elevated = player.z > 0 && player.stridePhase === phase;
    const a = actual[0].spriteFrame;
    const top = Math.round(camera.worldToScene(player.u, player.v, player.z).sy) - a.anchorY;
    const floor = Math.round(camera.worldToScene(player.u, player.v, 0).sy) - a.anchorY;
    const projected = Math.abs(floor - top - player.z * camera.proj.zScalePxPerMeter) < 1;
    const raised = player.z;
    const stairOrigin = player.u;
    q.setKeys(["s", "d"]);
    q.stepFixed(3);
    // Smoke check on a flat raised landing (does NOT verify walking up/down a full staircase).
    const raisedLandingTravel = player.u > stairOrigin && player.z === raised && player.moving;
    return { started, released, resumed, turn, returned, blocked, elevated, projected, raisedLandingTravel };
  }
  window.tickM3 = advance;
  window.interruptM3 = interrupt;
  return { ua: navigator.userAgent, scale: camera.scale, roles: sets.map((set) => set.motion?.model.id) };
}

// Measure every named planted point as submitted to the renderer. Keep
// same-cel, cross-drawing and roll/transfer measurements distinct.
function drift(samples, n) {
  const stats = {},
    runs = new Map();
  for (const row of samples) {
    const { key, plants, z, clip, toe } = row[n];
    for (const foot of runs.keys()) if (!plants?.some(([f]) => foot === f)) runs.delete(foot);
    for (const [foot, stage, x, y] of plants || []) {
      let first = runs.get(foot);
      const gy = y + z * 83.1384;
      if (first) {
        const label =
          first.clip !== clip
            ? "transition"
            : first.stage === "flat" && stage === "toe"
              ? "toeRoll"
              : first.key === key
                ? "hold"
                : "handoff";
        const group = clip + "-" + label;
        const [x0, y0] = first.stage === "flat" && stage === "toe" && first.toe ? first.toe : [first.x, first.y];
        const d = (Math.hypot(x - x0, gy - y0) * 32 * Math.SQRT2) / 96;
        const s = (stats[group] ??= { count: 0, maxPx: 0 });
        s.count++;
        if (d > s.maxPx) Object.assign(s, { maxPx: d, foot, from: first.key, to: key });
      }
      if (!first || first.key !== key)
        runs.set(foot, { x, y: gy, stage, key, clip, toe: toe && [toe[0], toe[1] + z * 83.1384] });
    }
  }
  return stats;
}

const app = await startStaticServer(),
  browser = await launchChromeCDP();
const run = browser.evalJS;
try {
  await browser.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.requestAnimationFrame = () => 0" });
  const views = [
    ["desktop", 1440, 900, 1],
    ["portrait", 390, 844, 3],
    ["landscape", 844, 390, 3],
  ];
  for (const [view, w, h, dpr] of views) {
    await browser.send("Page.navigate", { url: "about:blank" });
    await until(browser, 'location.href==="about:blank"');
    await browser.send("Storage.clearDataForOrigin", { origin: app.url, storageTypes: "all" });
    await browser.setViewport(w, h, dpr, dpr !== 1);
    await browser.send("Page.navigate", { url: app.url + route + "&view=" + view });
    await until(browser, `location.search.endsWith("${view}") && !!window.__TPC_QA__`);
    const setup = await run("(" + replay + ")()");
    assert.deepEqual(
      setup.roles,
      models.map((m) => m.id),
    );
    const rows = [];
    const dir = path.join(out, "frames");
    const record = capture && view === "desktop";
    if (record) fs.mkdirSync(dir, { recursive: true });
    for (let i = 0; i < 390; i++) {
      const [poses, data] = await run("tickM3(" + record + ")");
      rows.push(poses);
      if (data) fs.writeFileSync(path.join(dir, String(i).padStart(4, "0") + ".png"), Buffer.from(data, "base64"));
      if (i === 166 && capture) await browser.screenshot(path.join(out, view + ".png"));
    }
    const interrupt = await run("interruptM3()");
    console.log(view, setup, interrupt);
    assert(Object.values(interrupt).every(Boolean));
    const trace = hash(JSON.stringify(rows));
    if (view === "desktop") {
      fs.writeFileSync(path.join(out, "m3-trace.json"), JSON.stringify(rows));
      report.drift = models.map((m, n) => drift(rows, n));
      // Character-to-character separation diagnostic (checks whether Spencer collapses into Jusselia's legs).
      let minWorldSep = Infinity;
      let minScreenSep = Infinity;
      let minMovingWorldSep = Infinity;
      for (const row of rows) {
        const [j, s] = row;
        const worldSep = Math.hypot(j.u - s.u, j.v - s.v);
        const screenSep = Math.hypot((j.x + 64) - (s.x + 56), (j.y + 160) - (s.y + 80));
        if (worldSep < minWorldSep) minWorldSep = worldSep;
        if (screenSep < minScreenSep) minScreenSep = screenSep;
        if (j.clip === "walk" || j.clip === "jog") {
          if (worldSep < minMovingWorldSep) minMovingWorldSep = worldSep;
        }
      }
      report.partySeparation = {
        minWorldMeters: Number(minWorldSep.toFixed(3)),
        minMovingWorldMeters: Number(minMovingWorldSep.toFixed(3)),
        minScreenPx: Number(minScreenSep.toFixed(1)),
        note: "Diagnostic only: automated checks do not certify visual quality or acceptable movement feel.",
      };
      console.log("partySeparation", report.partySeparation);
      console.log(report.drift);
      const bad = structuredClone(rows);
      bad[12][0].plants[0][2] += 16;
      assert(drift(bad, 0)["idle-hold"].maxPx > 7, "sliding control missed");
      for (const [n, model] of models.entries()) {
        // Fixed replay regression guard, including the first and last steps.
        // Two pixels at 32 px/m is a diagnostic, not a visual acceptance rule.
        for (const [event, stats] of Object.entries(report.drift[n])) {
          if (event.endsWith("-transition") || event === "start-toeRoll") {
            if (stats.maxPx > 2 + 1e-8) console.warn("diagnostic warning:", model.id, event, stats.maxPx);
          } else {
            assert(stats.maxPx <= 2 + 1e-8, model.id + " " + event + " drift " + stats.maxPx);
          }
        }
        const series = rows.map((row) => row[n]);
        const seen = new Set(series.map((f) => f.key));
        console.log(model.id, [...seen]);
        assert(series.every((f) => f.key && f.dir === "se"));
        for (const c of Object.values(model.clips)) for (const f of c.frames) assert(seen.has(f.key), f.key);
        for (const gait of ["walk", "jog"]) {
          assert(report.drift[n][gait + "-hold"].maxPx < 1);
          const clip = model.clips[gait];
          const slice = gait === "walk" ? series.slice(135, 240) : series.slice(242, 294);
          for (let i = 1; i < slice.length; i++) {
            const a = slice[i - 1],
              b = slice[i];
            assert.equal(b.clip, gait);
            const phase = b.cycles + b.phase - a.cycles - a.phase;
            const displacement = Math.hypot(b.u - a.u, b.v - a.v);
            assert(Math.abs(phase * clip.strideMeters - displacement) < 1e-7);
            assert.equal(b.key, clip.frames[Math.floor(b.phase * clip.frames.length)].key);
          }
          const elapsed = (slice.length - 1) / 60;
          const first = slice[0],
            last = slice.at(-1);
          const fps = ((last.cycles + last.phase - first.cycles - first.phase) * clip.frames.length) / elapsed;
          report.models[n][gait] = { fps: Number(fps.toFixed(2)), peakLift: Math.max(...slice.map((f) => f.lift)) };
        }
        assert(report.drift[n]["walk-handoff"].count > 0 && report.drift[n]["walk-handoff"].maxPx < 1);
      }
      // Match new Walk (1.8 m/s * 2s = 3.6 m) and Run (3.6 m/s * 0.9s = 3.24 m).
      assert(Math.abs(rows[239][0].u - rows[119][0].u - 3.6) < 1e-6);
      assert(Math.abs(rows[293][0].u - rows[239][0].u - 3.24) < 1e-6);
      assert.equal(rows[306][0].u, rows[305][0].u);
    } else assert.equal(trace, report.views[0].trace);
    report.views.push({ view, w, h, dpr, ...setup, trace, interrupt });
  }
  assert.equal(report.models[0].jog.peakLift, 7);
  assert.equal(report.models[1].walk.peakLift, 3);
  assert.equal(report.models[1].jog.peakLift, 11);
  // Loading the comparison must leave the registration path disabled.
  await browser.send("Page.navigate", { url: app.url + route + "&baseline=1" });
  await until(browser, 'location.search.endsWith("baseline=1") && !!window.__TPC_QA__');
  assert(await run("!__TPC_QA__.jusseliaSprites.motion && !__TPC_QA__.spencerSprites.motion"));
  assert.deepEqual([...app.failed404s, ...browser.exceptions, ...browser.consoleErrors], []);
  report.controls = { negativeDrift: true, baselineIsolated: true, errors: 0 };
  fs.writeFileSync(path.join(out, "m3.json"), JSON.stringify(report, null, 2) + "\n");
} finally {
  browser.close();
  app.server.close();
}
if (capture)
  for (const speed of [1, 0.25]) {
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-y",
      "-framerate",
      String(60 * speed),
      "-i",
      path.join(out, "frames", "%04d.png"),
      "-frames:v",
      "390",
      "-c:v",
      "libx264",
      "-crf",
      "15",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      path.join(out, "southeast-" + speed + "x.mp4"),
    ]);
  }
