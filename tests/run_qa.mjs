#!/usr/bin/env node
/**
 * Travers Park Chronicles — Isolated Headless Chrome 7-Gate QA Suite (Locked Zone 1: z1_post_office)
 * Launches its own invisible Chrome process with a throwaway /tmp profile and cleans up automatically.
 * Usage (in Mac Terminal): PATH="/opt/homebrew/bin:$PATH" node tests/run_qa.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "web");
const OUT_DIR = process.env.TPC_QA_OUT || path.join(__dirname, "out");
const CHROME_PATH = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const LOOPBACK_HOST = "127.0.0.1";

function localOrigin(port) {
  return `http:${"//"}` + `${LOOPBACK_HOST}:${port}`;
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".css": "text/css; charset=utf-8",
};

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

export function startStaticServer(directory = WEB_DIR) {
  return new Promise((resolve) => {
    const failed404s = [];
    let webDirectory = directory;
    let missingAsset = null;
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      const rel = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
      const filePath = path.join(webDirectory, rel);
      if (rel === missingAsset || !filePath.startsWith(webDirectory + path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        failed404s.push(cleanUrl);
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, LOOPBACK_HOST, () => {
      const { port } = server.address();
      resolve({
        server, url: localOrigin(port), failed404s,
        publish(directory, missing = null) { webDirectory = directory; missingAsset = missing; },
      });
    });
  });
}

export async function launchChromeCDP({ webgl = false } = {}) {
  const debugPort = 9222 + Math.floor(Math.random() * 500);
  const userDataDir = fs.mkdtempSync(path.join(tmpdir(), "tpc-qa-chrome-"));
  const proc = spawn(
    CHROME_PATH,
    [
      "--headless=new",
      ...(webgl ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--disable-gpu"]),
      "--no-sandbox",
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${userDataDir}`,
      "--window-size=1440,900",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch(`${localOrigin(debugPort)}/json/list`).then((r) => r.json());
      const page = list.find((t) => t.type === "page");
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!wsUrl) {
    proc.kill("SIGKILL");
    throw new Error("Could not connect to headless Chrome CDP");
  }

  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const consoleErrors = [];
  const exceptions = [];

  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    } else if (msg.method === "Runtime.exceptionThrown") {
      exceptions.push(msg.params.exceptionDetails?.text || "Runtime exception");
    } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
      consoleErrors.push(msg.params.args.map((a) => a.value || a.description).join(" "));
    }
  });

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evalJS(expression) {
    const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(`JS Eval Error: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ""}`);
    }
    return res.result?.value;
  }

  async function setViewport(width, height, dpr = 1, mobile = false) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: dpr, mobile });
    await send("Emulation.setTouchEmulationEnabled", { enabled: mobile });
    await evalJS(`window.dispatchEvent(new Event("resize")); true;`);
    await new Promise((r) => setTimeout(r, 120));
  }

  async function screenshot(filePath) {
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, Buffer.from(data, "base64"));
  }

  await send("Page.enable");
  await send("Runtime.enable");

  return {
    send, evalJS, setViewport, screenshot, consoleErrors, exceptions,
    close: () => {
      try { ws.close(); } catch {}
      try { proc.kill("SIGKILL"); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

export async function until(chrome, expression) {
  for (let i = 0; i < 100; i++) {
    if (await chrome.evalJS(expression).catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  throw new Error(`Timed out waiting for ${expression}`);
}

async function touch(chrome, id) {
  const point = await chrome.evalJS(`(() => {
    const rect = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  })()`);
  await chrome.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await chrome.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

async function enterPortal(chrome, id, destination) {
  await chrome.evalJS(`(() => {
    const qa = window.__TPC_QA__;
    const {boundsUV: [u0,v0,u1,v1]} = qa.zoneMeta.exits.find((ex) => ex.id === ${JSON.stringify(id)});
    qa.teleportForVisualQA((u0+u1)/2, (v0+v1)/2);
    qa.stepFixed(1);
    return true;
  })()`);
  await until(chrome, `window.__TPC_QA__?.zoneMeta.zoneId === ${JSON.stringify(destination)}
    && window.__TPC_QA__.fsm.is("EXPLORE")`);
  assert(await chrome.evalJS(`(() => {
    const {physics,player,spencer} = window.__TPC_QA__;
    return physics.canStandAt(player.u,player.v,0.28)
      && physics.canStandAt(spencer.u,spencer.v,0.20)
      && Math.hypot(player.u-spencer.u,player.v-spencer.v)<1;
  })()`), "Portal arrival did not place both actors safely");
}

export const paintedRoute = {
  webDir: WEB_DIR,
  origin: "z1_post_office",
  destination: "z2_78th_77th_walk",
  spawn: "from_post_office",
  forward: "to_78th_st",
  back: "to_post_office",
  flag: "inspectedRedactedMail",
};

export async function testRecoveryAndOffline(route = paintedRoute) {
  const { webDir, origin, destination, spawn, forward, back, flag } = route;
  const { server, url, failed404s, publish } = await startStaticServer(webDir);
  const chrome = await launchChromeCDP();
  const revision = fs.mkdtempSync(path.join(tmpdir(), "tpc-release-qa-"));
  const depthPath = `assets/zones/${destination}/depth16.png`;
  try {
    await chrome.send("Network.enable");
    await chrome.send("Page.navigate", { url: url + "?qa=1" });
    await until(chrome, "Boolean(window.__TPC_QA__ && navigator.serviceWorker.controller)");
    const locked = await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      const exit = qa.zoneMeta.exits.find((candidate) => candidate.id === ${JSON.stringify(forward)});
      const [u0,v0,u1,v1] = exit.boundsUV;
      qa.teleportForVisualQA((u0+u1)/2, (v0+v1)/2);
      qa.stepFixed(1);
      const held = qa.fsm.is("DIALOGUE") && qa.zoneMeta.zoneId === ${JSON.stringify(origin)};
      for (let i = 0; i < 6 && qa.fsm.is("DIALOGUE"); i++) qa.advanceDialogue();
      const start = qa.zoneMeta.spawns.default;
      qa.teleportForVisualQA(start.u, start.v);
      qa.stepFixed(1);
      return held && qa.fsm.is("EXPLORE");
    })()`);
    assert(locked, "A locked exit failed to hold the player in the origin room");
    // Ask the origin directly so the fault reaches the loader even with an installed cache.
    await chrome.send("Network.setBypassServiceWorker", { bypass: true });
    publish(webDir, depthPath);
    const recovery = await chrome.evalJS(`(async () => {
      const qa = window.__TPC_QA__;
      const before = qa.exportSaveJson();
      try { await qa.loadZone(${JSON.stringify(destination)}, ${JSON.stringify(spawn)}); return false; }
      catch { return qa.exportSaveJson() === before && qa.fsm.is("EXPLORE") && qa.renderer.zone === qa.zoneMeta
        && document.getElementById("zone-fade").style.opacity === "0"; }
    })()`);
    assert(recovery, "Failed transition lost prior scene or save");
    publish(webDir);
    await chrome.send("Network.setBypassServiceWorker", { bypass: false });
    const installed = await chrome.evalJS('fetch("./asset-manifest.json").then(r => r.json()).then(x => x.buildVersion)');
    fs.cpSync(webDir, path.join(revision, "web"), { recursive: true });
    fs.mkdirSync(path.join(revision, "pipeline"));
    fs.copyFileSync(path.join(ROOT, "pipeline/build_release_manifest.mjs"), path.join(revision, "pipeline/build_release_manifest.mjs"));
    fs.appendFileSync(path.join(revision, "web/data/episode.json"), "\n");
    execFileSync(process.execPath, [path.join(revision, "pipeline/build_release_manifest.mjs")]);
    const revisedWeb = path.join(revision, "web");
    const revised = JSON.parse(fs.readFileSync(path.join(revisedWeb, "asset-manifest.json"), "utf8")).buildVersion;
    assert(installed !== revised, "Update fixture must have a different revision");

    const missingRequests = failed404s.length;
    publish(revisedWeb, depthPath);
    await chrome.evalJS('navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)');
    await until(chrome, `navigator.serviceWorker.getRegistration().then(async r => !r.installing && !r.waiting
      && !(await caches.has("tpc-pwa-${revised}")))`);
    assert(failed404s.length > missingRequests, "Incomplete update did not exercise a missing required asset");
    assert(await chrome.evalJS(`fetch("./asset-manifest.json").then(r => r.json()).then(x => x.buildVersion === "${installed}")`),
      "Incomplete release displaced the installed revision");
    publish(revisedWeb);
    await chrome.evalJS('navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)');
    await until(chrome, 'navigator.serviceWorker.getRegistration().then(r => Boolean(r.waiting))');
    await chrome.evalJS(`(async () => {
      window.__TPC_QA__.getSave().flags[${JSON.stringify(flag)}] = true;
      await window.__TPC_QA__.persistNow();
      return true;
    })()`);
    await touch(chrome, "update-banner");
    await until(chrome, `Boolean(window.__TPC_QA__?.getSave().flags[${JSON.stringify(flag)}])
      && fetch("./asset-manifest.json").then(r => r.json()).then(x => x.buildVersion === "${revised}")`);

    server.close();
    server.closeAllConnections();
    await chrome.send("Network.setCacheDisabled", { cacheDisabled: true });
    await chrome.send("Page.reload");
    await until(chrome, `Boolean(window.__TPC_QA__?.getSave().flags[${JSON.stringify(flag)}])`);
    await enterPortal(chrome, forward, destination);
    await enterPortal(chrome, back, origin);
    assert(chrome.consoleErrors.length === 0 && chrome.exceptions.length === 0,
      `Recovery emitted errors: ${chrome.consoleErrors.join(", ")} ${chrome.exceptions.join(", ")}`);
    console.log("PASS: locked portal, failed transition recovery, incomplete update isolation, and cold offline round trip");
  } finally {
    server.close();
    chrome.close();
    fs.rmSync(revision, { recursive: true, force: true });
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];
  const { server, url, failed404s } = await startStaticServer();
  const chrome = await launchChromeCDP();

  try {
    await chrome.send("Page.navigate", { url: url + "?qa=1" });
    let ready = false;
    for (let i = 0; i < 40; i++) {
      ready = await chrome.evalJS("Boolean(window.__TPC_QA__)");
      if (ready) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    assert(ready, "Live web app failed to initialize window.__TPC_QA__");
    results.push("Gate 1 (Live Zone 1 Boot & Assets): PASS");

    // Gate 2 & 3: Spawn Validity + Reachability Across Lobby & 2-Step Marble Platform
    const g23 = await chrome.evalJS(`(() => {
      const { physics, zoneMeta } = window.__TPC_QA__;
      const p = zoneMeta.spawns.default;
      const targets = [[7.65, 8.9], [3.6, 1.75], [3.6, 1.0], [1.1, 5.2], [11.0, 8.5]];
      return {
        spawnOk: physics.canStandAt(p.u, p.v, 0.28),
        tableBlocked: !physics.canStandAt(6.6, 10.9, 0.28),
        allReachable: targets.every(([u, v]) => physics.findPath(p.u, p.v, u, v, 0.24).length > 0),
        topMarbleZ: physics.getElevation(3.6, 1.0),
      };
    })()`);
    assert(g23.spawnOk && g23.tableBlocked && g23.allReachable && g23.topMarbleZ >= 0.40, `Gate 2/3 failed: ${JSON.stringify(g23)}`);
    results.push("Gate 2 & 3 (Spawns, Table Block & 2-Step Marble Reachability): PASS");

    // Gate 4 & 5: Spencer Anti-Snag Climb onto 2-Step Marble Platform + Live Screenshots
    await chrome.setViewport(1440, 900, 1, false);
    const g5 = await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      const { physics, player, spencer, companionAI } = qa;
      qa.teleportForVisualQA(5.8, 6.2);
      spencer.u = 6.5; spencer.v = 6.4; spencer.z = 0;
      companionAI.reset(player.u, player.v, player.z);
      player.path = physics.findPath(player.u, player.v, 3.6, 1.0, player.radius);
      qa.stepFixed(360);
      return { pZ: player.z, sZ: spencer.z, dist: Math.hypot(player.u - spencer.u, player.v - spencer.v) };
    })()`);
    assert(g5.pZ >= 0.40 && g5.sZ >= 0.20 && g5.dist <= 1.35, `Spencer climb failed: ${JSON.stringify(g5)}`);
    await chrome.screenshot(path.join(OUT_DIR, "live_desktop_marble_steps.png"));
    results.push("Gate 4 & 5 (Fixed-Timestep Movement & Spencer Marble Climb): PASS");

    // Gate 6: Open Floor Zero-Ghost Check + EXIT Vestibule Glass Screenshot
    await chrome.evalJS(`window.__TPC_QA__.teleportForVisualQA(7.8, 7.0); window.__TPC_QA__.spencer.u = 7.1; window.__TPC_QA__.spencer.v = 7.2; window.__TPC_QA__.spencer.z = 0; window.__TPC_QA__.stepFixed(2);`);
    await chrome.screenshot(path.join(OUT_DIR, "live_desktop_open_floor.png"));
    await chrome.evalJS(`window.__TPC_QA__.teleportForVisualQA(10.8, 8.8); window.__TPC_QA__.spencer.u = 11.4; window.__TPC_QA__.spencer.v = 8.1; window.__TPC_QA__.spencer.z = 0; window.__TPC_QA__.stepFixed(2);`);
    await chrome.screenshot(path.join(OUT_DIR, "live_desktop_vestibule.png"));
    results.push("Gate 6 (Live Desktop Open Floor & Vestibule Screenshots): PASS");

    // Gate 7: Live Redacted Document Modal + IndexedDB Reload + Desktop/iPhone Portrait+Landscape HUD
    await chrome.evalJS('if (window.__TPC_QA__.fsm.is("DIALOGUE")) window.__TPC_QA__.advanceDialogue(); true;');
    assert(await chrome.evalJS('window.__TPC_QA__.fsm.is("EXPLORE")'), "Parcel scenario did not start in exploration");
    const docRes = await chrome.evalJS(`(async () => {
      const qa = window.__TPC_QA__;
      qa.teleportForVisualQA(7.65, 8.9);
      qa.triggerInspect();
      qa.advanceDialogue();
      qa.advanceDialogue();
      const modalOpen = !document.getElementById("document-modal").hidden;
      const clueBtn = document.querySelector("#doc-paper-content .clue-btn");
      if (clueBtn) clueBtn.click();
      await qa.persistNow();
      return { modalOpen, clues: qa.getSave().clues.length };
    })()`);
    await chrome.screenshot(path.join(OUT_DIR, "live_doc_modal.png"));
    assert(docRes.modalOpen && docRes.clues === 1, `Redacted Document flow failed: ${JSON.stringify(docRes)}`);

    await chrome.evalJS(`document.getElementById("btn-close-doc").click(); true;`);
    await chrome.send("Page.reload", { ignoreCache: true });
    let reloaded = false;
    for (let i = 0; i < 40; i++) {
      reloaded = await chrome.evalJS("Boolean(window.__TPC_QA__)");
      if (reloaded) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    assert(reloaded, "Reload failed");
    const postReload = await chrome.evalJS(`({ u: window.__TPC_QA__.player.u, clues: window.__TPC_QA__.getSave().clues.length })`);
    assert(postReload.clues === 1 && Math.abs(postReload.u - 7.65) < 0.05, `IndexedDB reload mismatch: ${JSON.stringify(postReload)}`);

    const hudCheck = `(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const els = [document.getElementById("telemetry-pill"), ...document.querySelectorAll("#hud-controls button, #move-pad, #btn-speed")];
      const rects = els.filter((el) => !el.hidden).map((el) => ({ id: el.id, r: el.getBoundingClientRect() }));
      let oob = 0, overlaps = 0, small = 0;
      for (const item of rects) {
        if (item.r.left < -1 || item.r.top < -1 || item.r.right > vw + 1 || item.r.bottom > vh + 1) oob++;
        if (item.id.startsWith("btn-") && (item.r.width < 44 || item.r.height < 44)) small++;
      }
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].r, b = rects[j].r;
          if (!(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1)) overlaps++;
        }
      }
      return { vw, vh, oob, overlaps, small };
    })()`;

    for (const zone of ["z1", "z2"]) {
      if (zone === "z2") {
        await enterPortal(chrome, "to_78th_st", "z2_78th_77th_walk");
        const tapped = await chrome.evalJS(`(() => {
          const qa = window.__TPC_QA__;
          const item = qa.zoneMeta.interactables.find((entry) => qa.physics.canStandAt(entry.approachU, entry.approachV));
          qa.teleportForVisualQA(item.approachU, item.approachV);
          const { sx, sy } = qa.camera.worldToScene(item.u, item.v, qa.physics.getElevation(item.approachU, item.approachV) + 0.6);
          const canvas = document.getElementById("viewport-canvas");
          const point = qa.camera.sceneToScreen(sx, sy, innerWidth, innerHeight);
          for (const type of ["pointerdown", "pointerup"]) {
            canvas.dispatchEvent(new PointerEvent(type, { clientX: point.x, clientY: point.y, pointerType: "touch" }));
          }
          const opened = qa.fsm.is("DIALOGUE");
          for (let i = 0; i < 12 && qa.fsm.is("DIALOGUE"); i++) qa.advanceDialogue();
          return opened;
        })()`);
        assert(tapped, "Zone 2 touch inspection did not open dialogue");
        const sidewalk = await chrome.evalJS(`(() => {
          const qa = window.__TPC_QA__;
          const press = (sx, sy) => {
            const {x, y} = qa.camera.sceneToScreen(sx, sy, innerWidth, innerHeight);
            const canvas = document.getElementById("viewport-canvas");
            for (const type of ["pointerdown", "pointerup"]) {
              canvas.dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerType: "touch" }));
            }
          };
          qa.teleportForVisualQA(4.7, 11.8);
          const bench = qa.zoneMeta.interactables.find((item) => item.id === "tree_walk_bench");
          press(bench.tapTarget.sx, bench.tapTarget.sy);
          const benchOpened = qa.fsm.is("DIALOGUE");
          const {sx, sy} = qa.camera.worldToScene(6.8, 12.5, 0);
          press(sx, sy);
          const routed = qa.fsm.is("EXPLORE") && qa.player.path.length > 0 && !qa.player.pendingInteractable;
          qa.stepFixed(180);
          return {
            benchOpened, routed,
            reached: Math.hypot(qa.player.u - 6.8, qa.player.v - 12.5) < 0.30,
            walkable: qa.physics.canStandAt(qa.player.u, qa.player.v, qa.player.radius),
            planterBlocked: !qa.physics.canStandAt(8.5, 13.0, qa.player.radius),
          };
        })()`);
        assert(Object.values(sidewalk).every(Boolean), `Bench-to-tree sidewalk regression: ${JSON.stringify(sidewalk)}`);

        await chrome.evalJS(`(() => {
          const qa = window.__TPC_QA__;
          qa.teleportForVisualQA(11.7, 11.2);
          Object.assign(qa.spencer, {u: 12.15, v: 11.2, z: qa.physics.getElevation(12.15, 11.2)});
          qa.companionAI.reset(qa.player.u, qa.player.v, qa.player.z);
          return true;
        })()`);
      }
      for (const [label, width, height, dpr] of [
        ["desktop", 1440, 900, 1], ["iphone_portrait", 390, 844, 2], ["iphone_landscape", 844, 390, 2],
      ]) {
        await chrome.setViewport(width, height, dpr, dpr > 1);
        const hud = await chrome.evalJS(hudCheck);
        assert(hud.oob === 0 && hud.overlaps === 0 && hud.small === 0, `${zone} ${label} HUD issue: ${JSON.stringify(hud)}`);
        await chrome.screenshot(path.join(OUT_DIR, `${zone}_${label}.png`));
      }
    }

    // Capture the street canopy through the actual canvas compositor.
    await chrome.setViewport(1440, 900, 1, false);
    const canopy = await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      qa.teleportForVisualQA(7.6, 11.4);
      const {sx, sy} = qa.camera.worldToScene(qa.player.u, qa.player.v, qa.player.z);
      const depth = qa.renderer.constructor.actorDepth16(qa.player.u, qa.player.v);
      Object.assign(qa.spencer, {u: 7.15, v: 11.4, z: qa.physics.getElevation(7.15, 11.4)});
      qa.companionAI.reset(qa.player.u, qa.player.v, qa.player.z);
      qa.stepFixed(1);
      return qa.renderer.sampleDepthOcclusion(Math.round(sx), Math.round(sy) - 68, depth);
    })()`);
    assert(canopy === 2, "Live Tree Walk canopy did not select soft fade");
    await chrome.screenshot(path.join(OUT_DIR, "live_desktop_tree_canopy.png"));
    await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      qa.teleportForVisualQA(11.7, 11.2);
      Object.assign(qa.spencer, {u: 12.15, v: 11.2, z: qa.physics.getElevation(12.15, 11.2)});
      qa.companionAI.reset(qa.player.u, qa.player.v, qa.player.z);
      return true;
    })()`);

    const checkpoint = await chrome.evalJS(`(async () => {
      const qa = window.__TPC_QA__;
      qa.getSave().clock.phase = "moody_grey";
      await qa.persistNow();
      return JSON.parse(qa.exportSaveJson());
    })()`);
    await chrome.send("Page.reload");
    await until(chrome, 'window.__TPC_QA__?.zoneMeta.zoneId === "z2_78th_77th_walk"');
    async function verifyCheckpoint() {
      const actual = await chrome.evalJS(`(() => {
        const qa = window.__TPC_QA__;
        const save = qa.getSave();
        return {
          zoneId: save.zoneId, clock: save.clock, clues: save.clues, flags: save.flags,
          actors: [qa.player, qa.spencer].map(({u,v,z}) => ({u,v,z})),
        };
      })()`);
      for (const key of ["zoneId", "clock", "clues", "flags"]) {
        assert(JSON.stringify(actual[key]) === JSON.stringify(checkpoint[key]), `Checkpoint lost ${key}`);
      }
      const actors = Object.values(checkpoint.party);
      for (const [i, actor] of actual.actors.entries()) {
        for (const axis of ["u", "v", "z"]) assert(actor[axis] === actors[i][axis], `Checkpoint lost actor ${i} ${axis}: ${actor[axis]} vs ${actors[i][axis]}`);
      }
    }
    await verifyCheckpoint();
    const code = await chrome.evalJS("window.__TPC_QA__.exportSaveCode()");
    await enterPortal(chrome, "to_post_office", "z1_post_office");
    await chrome.evalJS(`(() => {
      document.getElementById("btn-save").click();
      return true;
    })()`);
    await until(chrome, 'document.getElementById("save-status").textContent === "Progress saved."');
    await chrome.evalJS(`(() => {
      const input = document.getElementById("save-file");
      const transfer = new DataTransfer();
      transfer.items.add(new File([${JSON.stringify(JSON.stringify(checkpoint))}], "backup.json", {type: "application/json"}));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change"));
      return true;
    })()`);
    await until(chrome, 'document.getElementById("save-status").textContent === "Save imported."');
    await verifyCheckpoint();
    await chrome.evalJS('document.getElementById("btn-close-modal").click(); true;');
    await enterPortal(chrome, "to_post_office", "z1_post_office");
    await chrome.evalJS(`window.__TPC_QA__.importSaveInput(${JSON.stringify(code)})`);
    await verifyCheckpoint();
    const invalidImport = await chrome.evalJS(`(async () => {
      const qa = window.__TPC_QA__;
      const candidate = ${JSON.stringify(checkpoint)};
      candidate.checksum = "invalid";
      try { await qa.importSaveInput(JSON.stringify(candidate)); return false; }
      catch { return true; }
    })()`);
    assert(invalidImport, "Invalid import changed the checkpoint");
    await verifyCheckpoint();

    assert(chrome.consoleErrors.length === 0, `Console errors: ${chrome.consoleErrors.join("; ")}`);
    assert(chrome.exceptions.length === 0, `Uncaught exceptions: ${chrome.exceptions.join("; ")}`);
    assert(failed404s.length === 0, `HTTP 404s: ${failed404s.join(", ")}`);
    results.push("Gate 7 (Live Redacted Doc, IndexedDB Reload, 0 Errors & Desktop/iPhone HUD): PASS");

    console.log("\n=== TRAVERS PARK CHRONICLES — LIVE HEADLESS CHROME QA REPORT ===");
    for (const r of results) console.log("  [OK]", r);
    console.log("Live browser assertions passed for the two-zone route.\n");
  } finally {
    chrome.close();
    server.close();
  }
}

if (import.meta.main) main().then(() => {
  if (!process.argv.includes("--skip-recovery")) return testRecoveryAndOffline();
}).catch((err) => {
  console.error("\nLIVE CHROME QA FAILED:", err.message);
  process.exit(1);
});
