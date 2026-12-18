#!/usr/bin/env node
/**
 * Travers Park Chronicles — 7-Gate Automated Headless QA Suite (ARCHITECTURE.md §11)
 * Zero npm dependencies: uses Node built-ins + local Chrome headless via CDP.
 * Usage: PATH="/opt/homebrew/bin:$PATH" node tests/run_qa.mjs
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const WEB_DIR = path.join(ROOT, "web");
const OUT_DIR = path.join(__dirname, "out");
const CHROME_PATH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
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
  ".ico": "image/x-icon",
};

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function startStaticServer() {
  return new Promise((resolve) => {
    const failed404s = [];
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || "/").split("?")[0];
      const rel = cleanUrl === "/" ? "index.html" : cleanUrl.replace(/^\/+/, "");
      const filePath = path.join(WEB_DIR, rel);
      if (!filePath.startsWith(WEB_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        failed404s.push(cleanUrl);
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, LOOPBACK_HOST, () => {
      const { port } = server.address();
      resolve({ server, url: localOrigin(port), failed404s });
    });
  });
}

async function launchChromeCDP() {
  const debugPort = 9222 + Math.floor(Math.random() * 500);
  const userDataDir = fs.mkdtempSync("/tmp/tpc-qa-chrome-");
  const proc = spawn(
    CHROME_PATH,
    [
      "--headless=new",
      "--disable-gpu",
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
      if (page?.webSocketDebuggerUrl) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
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
    const res = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`JS Eval Error: ${res.exceptionDetails.text} ${res.exceptionDetails.exception?.description || ""}`);
    }
    return res.result?.value;
  }

  async function setViewport(width, height, dpr = 1, mobile = false) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: dpr,
      mobile,
    });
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
    send,
    evalJS,
    setViewport,
    screenshot,
    consoleErrors,
    exceptions,
    close: () => {
      try { ws.close(); } catch {}
      try { proc.kill("SIGKILL"); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

function readPngDims(filePath) {
  const buf = fs.readFileSync(filePath);
  assert(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), `Invalid PNG signature: ${filePath}`);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

async function runGate1SchemaAudit() {
  const zoneDir = path.join(WEB_DIR, "assets/zones/z1_post_office_sandbox");
  const metaPath = path.join(zoneDir, "zone_meta.json");
  const basePath = path.join(zoneDir, "base.png");
  const depthPath = path.join(zoneDir, "depth16.png");
  const dlgPath = path.join(WEB_DIR, "data/dialogue/z1_sandbox.json");
  const manifestPath = path.join(WEB_DIR, "asset-manifest.json");

  for (const p of [metaPath, basePath, depthPath, dlgPath, manifestPath]) {
    assert(fs.existsSync(p), `Missing required file: ${p}`);
  }

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  const dlgs = JSON.parse(fs.readFileSync(dlgPath, "utf8"));
  const requiredKeys = [
    "schemaVersion", "zoneId", "displayName", "sceneW", "sceneH",
    "projection", "worldBounds", "navGrid", "spawns", "exits", "interactables", "lighting",
  ];
  for (const k of requiredKeys) assert(k in meta, `zone_meta.json missing §9 key: ${k}`);

  const baseDims = readPngDims(basePath);
  const depthDims = readPngDims(depthPath);
  assert(baseDims.w === meta.sceneW && baseDims.h === meta.sceneH, "base.png dims mismatch");
  assert(depthDims.w === meta.sceneW && depthDims.h === meta.sceneH, "depth16.png dims mismatch");

  for (const item of meta.interactables) {
    assert(Boolean(dlgs[item.dialogueId]), `Broken dialogueId reference: ${item.dialogueId}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  for (const rel of manifest.core) {
    if (rel === "./") continue;
    const full = path.join(WEB_DIR, rel.replace(/^\.\//, ""));
    assert(fs.existsSync(full), `asset-manifest.json references missing file: ${rel}`);
  }
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const results = [];

  // Gate 1 (Offline file & schema audit)
  await runGate1SchemaAudit();
  results.push("Gate 1 (Asset & Schema Integrity): PASS");

  const { server, url, failed404s } = await startStaticServer();
  const chrome = await launchChromeCDP();

  try {
    await chrome.send("Page.navigate", { url });
    let ready = false;
    for (let i = 0; i < 40; i++) {
      ready = await chrome.evalJS("Boolean(window.__TPC_QA__)");
      if (ready) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    assert(ready, "Game failed to initialize window.__TPC_QA__");

    // Gate 2: Spawn & Anchor Validity
    const g2 = await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      const { physics, zoneMeta } = qa;
      const p = zoneMeta.spawns.default;
      const s = zoneMeta.spawns.spencer_default;
      return {
        playerSpawn: physics.canStandAt(p.u, p.v, 0.28),
        spencerSpawn: physics.canStandAt(s.u, s.v, 0.20),
        interactables: zoneMeta.interactables.every((it) => physics.canStandAt(it.approachU, it.approachV, 0.28)),
        exits: zoneMeta.exits.every((ex) => {
          const cu = (ex.boundsUV[0] + ex.boundsUV[2]) * 0.5;
          const cv = (ex.boundsUV[1] + ex.boundsUV[3]) * 0.5;
          return physics.canStandAt(cu, cv, 0.28);
        }),
      };
    })()`);
    assert(g2.playerSpawn && g2.spencerSpawn && g2.interactables && g2.exits, `Spawn/Anchor invalid: ${JSON.stringify(g2)}`);
    results.push("Gate 2 (Spawn & Anchor Validity): PASS");

    // Gate 3: Graph Reachability Across Floors & Stairs
    const g3 = await chrome.evalJS(`(() => {
      const { physics, zoneMeta } = window.__TPC_QA__;
      const start = zoneMeta.spawns.default;
      const targets = {
        parcelApproach: [zoneMeta.interactables[0].approachU, zoneMeta.interactables[0].approachV],
        mezzanineTop: [2.0, 2.5],
        behindCounter: [7.0, 3.8],
        behindTree: [3.4, 6.6],
        exitDoor: [5.0, 9.1],
      };
      const out = {};
      for (const [name, [u, v]] of Object.entries(targets)) {
        const path = physics.findPath(start.u, start.v, u, v, 0.24);
        out[name] = { len: path.length, endZ: path.length ? physics.getElevation(u, v) : -1 };
      }
      return out;
    })()`);
    for (const [k, v] of Object.entries(g3)) {
      assert(v.len > 0, `Unreachable target ${k}: ${JSON.stringify(v)}`);
    }
    assert(g3.mezzanineTop.endZ >= 0.95, `Mezzanine elevation wrong: ${g3.mezzanineTop.endZ}`);
    results.push("Gate 3 (Graph Reachability Across Floors & Stairs): PASS");

    // Gate 4: 8-Dir Wall-Sliding & Elevation Stress Test (Fixed 1/60s)
    const g4 = await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      const { physics, player, camera } = qa;
      const p0 = camera.worldToScene(2.0, 2.5, 0.0);
      const p1 = camera.worldToScene(2.0, 2.5, 1.0);
      const dzPx = p0.sy - p1.sy;

      qa.teleportForVisualQA(2.0, 4.4);
      qa.setKeys(["s"]);
      qa.stepFixed(45);
      const stayedOnMezz = player.z >= 0.9 && physics.canStandAt(player.u, player.v, 0.28);

      qa.teleportForVisualQA(5.0, 6.8);
      const combos = [["w"], ["s"], ["a"], ["d"], ["w","a"], ["w","d"], ["s","a"], ["s","d"]];
      let allValid = true;
      let movedCount = 0;
      for (const c of combos) {
        const u0 = player.u, v0 = player.v;
        qa.setKeys(c);
        qa.stepFixed(18);
        if (!physics.canStandAt(player.u, player.v, 0.28)) allValid = false;
        if (Math.hypot(player.u - u0, player.v - v0) > 0.05) movedCount++;
      }
      qa.setKeys([]);
      return { dzPx, expectedZ: camera.proj.zScalePxPerMeter, stayedOnMezz, allValid, movedCount };
    })()`);
    assert(Math.abs(g4.dzPx - g4.expectedZ) < 0.01, `Double-counted or mismatched Z projection: ${JSON.stringify(g4)}`);
    assert(g4.stayedOnMezz, "Player fell off mezzanine ledge or clipped railing!");
    assert(g4.allValid && g4.movedCount === 8, `8-dir movement/slide failed: ${JSON.stringify(g4)}`);
    results.push("Gate 4 (8-Dir Wall-Sliding & Elevation Stress): PASS");

    // Gate 5: Spencer Companion Follow & Anti-Snag Test
    const g5 = await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      const { physics, player, spencer, companionAI } = qa;
      qa.teleportForVisualQA(7.2, 6.2);
      spencer.u = 6.5; spencer.v = 6.5; spencer.z = 0;
      companionAI.reset(player.u, player.v, player.z);

      player.path = physics.findPath(player.u, player.v, 2.2, 2.8, player.radius);
      qa.stepFixed(360);
      return {
        playerU: player.u, playerV: player.v, playerZ: player.z,
        spencerU: spencer.u, spencerV: spencer.v, spencerZ: spencer.z,
        dist: Math.hypot(player.u - spencer.u, player.v - spencer.v),
      };
    })()`);
    assert(g5.playerZ >= 0.9, `Player failed to climb stairs: ${JSON.stringify(g5)}`);
    assert(g5.spencerZ >= 0.85 && g5.dist <= 1.35, `Spencer snagged or failed to climb stairs: ${JSON.stringify(g5)}`);
    results.push("Gate 5 (Companion Follow & Anti-Snag): PASS");

    // Gate 6: Depth16 & Visual Sanity Check + Real Screenshots
    await chrome.setViewport(1440, 900, 1, false);
    const g6 = await chrome.evalJS(`(() => {
      const qa = window.__TPC_QA__;
      const { renderer, camera } = qa;
      const checkActor = (u, v, z, offsetY) => {
        const pt = camera.worldToScene(u, v, z);
        const d = renderer.constructor.actorDepth16(u, v);
        return renderer.sampleDepthOcclusion(Math.round(pt.sx), Math.round(pt.sy + offsetY), d);
      };
      return {
        behindCounter: checkActor(7.0, 4.1, 0, -10),
        frontCounter: checkActor(7.0, 6.1, 0, -10),
        behindTreeCanopy: checkActor(2.4, 6.6, 0, -20),
        mezzFeet: checkActor(2.0, 2.5, 1.0, 0),
      };
    })()`);
    assert(g6.behindCounter === 1, `Expected solid occlusion behind counter, got ${g6.behindCounter}`);
    assert(g6.frontCounter === 0, `Expected visible in front of counter, got ${g6.frontCounter}`);
    assert(g6.behindTreeCanopy === 2, `Expected Bayer X-Ray behind tree canopy, got ${g6.behindTreeCanopy}`);
    assert(g6.mezzFeet === 0, `Expected zero floor-leak at mezzanine feet, got ${g6.mezzFeet}`);

    await chrome.evalJS(`window.__TPC_QA__.teleportForVisualQA(7.0, 4.1); window.__TPC_QA__.spencer.u = 6.2; window.__TPC_QA__.spencer.v = 4.1; window.__TPC_QA__.spencer.z = 0; window.__TPC_QA__.stepFixed(1);`);
    await chrome.screenshot(path.join(OUT_DIR, "qa_desktop_behind_counter.png"));

    await chrome.evalJS(`window.__TPC_QA__.teleportForVisualQA(7.15, 6.15); window.__TPC_QA__.spencer.u = 6.4; window.__TPC_QA__.spencer.v = 6.2; window.__TPC_QA__.spencer.z = 0; window.__TPC_QA__.stepFixed(1);`);
    await chrome.screenshot(path.join(OUT_DIR, "qa_desktop_lobby.png"));
    results.push("Gate 6 (Depth16 Occlusion & Visual Sanity): PASS");

    // Gate 7: Save/Reload Roundtrip, Zero Errors & Portrait/Landscape HUD Overlap Check
    await chrome.evalJS(`(async () => {
      const qa = window.__TPC_QA__;
      qa.teleportForVisualQA(7.15, 6.15);
      qa.triggerInspect();
      qa.advanceDialogue();
      qa.advanceDialogue();
      await qa.persistNow();
    })()`);

    await chrome.send("Page.reload", { ignoreCache: true });
    let reloaded = false;
    for (let i = 0; i < 40; i++) {
      reloaded = await chrome.evalJS("Boolean(window.__TPC_QA__)");
      if (reloaded) break;
      await new Promise((r) => setTimeout(r, 120));
    }
    assert(reloaded, "Reload failed");

    const g7Save = await chrome.evalJS(`(async () => {
      const qa = window.__TPC_QA__;
      const code = qa.exportSaveCode();
      const imported = await qa.importSaveInput(code);
      return {
        u: qa.player.u,
        v: qa.player.v,
        clues: qa.getSave().clues.length,
        flag: Boolean(qa.getSave().flags.inspectedRedactedMail),
        importedClues: imported.clues.length,
      };
    })()`);
    assert(Math.abs(g7Save.u - 7.15) < 0.05 && Math.abs(g7Save.v - 6.15) < 0.05, `Reload position mismatch: ${JSON.stringify(g7Save)}`);
    assert(g7Save.clues === 1 && g7Save.flag && g7Save.importedClues === 1, `Save/Import roundtrip failed: ${JSON.stringify(g7Save)}`);

    const hudCheckScript = `(() => {
      const vw = window.innerWidth, vh = window.innerHeight;
      const els = [
        document.getElementById("telemetry-pill"),
        ...document.querySelectorAll("#hud-controls button"),
      ];
      const rects = els.map((el) => ({ id: el.id, r: el.getBoundingClientRect() }));
      let oob = 0, overlaps = 0, smallTargets = 0;
      for (const item of rects) {
        if (item.r.left < -1 || item.r.top < -1 || item.r.right > vw + 1 || item.r.bottom > vh + 1) oob++;
        if (item.id.startsWith("btn-") && (item.r.width < 44 || item.r.height < 44)) smallTargets++;
      }
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].r, b = rects[j].r;
          const hit = !(a.right <= b.left + 1 || a.left >= b.right - 1 || a.bottom <= b.top + 1 || a.top >= b.bottom - 1);
          if (hit) overlaps++;
        }
      }
      return { vw, vh, oob, overlaps, smallTargets };
    })()`;

    await chrome.setViewport(1440, 900, 1, false);
    const hudDesktop = await chrome.evalJS(hudCheckScript);
    assert(hudDesktop.oob === 0 && hudDesktop.overlaps === 0 && hudDesktop.smallTargets === 0, `Desktop HUD issue: ${JSON.stringify(hudDesktop)}`);

    await chrome.setViewport(390, 844, 2, true);
    const hudPortrait = await chrome.evalJS(hudCheckScript);
    await chrome.screenshot(path.join(OUT_DIR, "qa_iphone_portrait.png"));
    assert(hudPortrait.oob === 0 && hudPortrait.overlaps === 0 && hudPortrait.smallTargets === 0, `iPhone Portrait HUD issue: ${JSON.stringify(hudPortrait)}`);

    await chrome.setViewport(844, 390, 2, true);
    const hudLandscape = await chrome.evalJS(hudCheckScript);
    await chrome.screenshot(path.join(OUT_DIR, "qa_iphone_landscape.png"));
    assert(hudLandscape.oob === 0 && hudLandscape.overlaps === 0 && hudLandscape.smallTargets === 0, `iPhone Landscape HUD issue: ${JSON.stringify(hudLandscape)}`);

    assert(chrome.consoleErrors.length === 0, `Console errors: ${chrome.consoleErrors.join("; ")}`);
    assert(chrome.exceptions.length === 0, `Uncaught exceptions: ${chrome.exceptions.join("; ")}`);
    assert(failed404s.length === 0, `HTTP 404s: ${failed404s.join(", ")}`);
    results.push("Gate 7 (Save/Reload, Zero Errors & Desktop/iPhone Portrait+Landscape HUD): PASS");

    console.log("\n=== TRAVERS PARK CHRONICLES — PHASE 1A QA REPORT ===");
    for (const r of results) console.log("  [OK]", r);
    console.log("ALL 7/7 AUTOMATED QA GATES PASSED!\n");
  } finally {
    chrome.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("\nQA SUITE FAILED:", err.message);
  process.exit(1);
});
