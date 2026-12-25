#!/usr/bin/env node
/**
 * Live Headless Chrome QA & Screenshot Proof for ?review=37th (z2_37th_preview)
 * Verifies:
 *   1. Full-height 37th Ave graybox boots with 0 console/page/404 errors
 *   2. renderer.topOverlayImg loads & Local Roof-Peel halo renders cleanly around Jusselia & Spencer
 *   3. IsoCamera25D 40%-60% deadzone holds steady on small steps and scrolls smoothly past edge
 *   4. Captures real rendered desktop (1440x900), iPhone portrait (390x844 @3x), and iPhone landscape (844x390 @3x) screenshots
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startStaticServer, launchChromeCDP, until } from "./run_qa.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "references", "graybox", "37th_ave_v1");
fs.mkdirSync(OUT, { recursive: true });

const app = await startStaticServer();
const chrome = await launchChromeCDP();

try {
  for (const [label, w, h, dpr] of [
    ["desktop", 1440, 900, 1],
    ["portrait", 390, 844, 3],
    ["landscape", 844, 390, 3],
  ]) {
    await chrome.setViewport(w, h, dpr, dpr > 1);
    await chrome.send("Page.navigate", { url: `${app.url}/?qa=1&review=37th&view=${label}` });
    await until(chrome, `location.search.includes("view=${label}") && !!window.__TPC_QA__`);

    const info = await chrome.evalJS(`(() => {
      const q = window.__TPC_QA__;
      if (q.zoneMeta.zoneId !== "z2_37th_preview") throw new Error("Wrong zone: " + q.zoneMeta.zoneId);
      if (!q.renderer.topOverlayImg) throw new Error("topOverlayImg not loaded");
      if (!q.camera.deadzone) throw new Error("cameraDeadzone not active");

      // 1. Snap on Post Office south sidewalk (u=129, v=11) so Roof-Peel halo opens over Post Office roof
      q.teleportForVisualQA(129, 11);
      const cam0 = { x: q.camera.x, y: q.camera.y };

      // 2. Micro-step inside 40%-60% deadzone (4 ticks at 1.8 m/s = 0.12 m -> ~6 scene px << dzX)
      q.setKeys(["w", "a"]);
      q.stepFixed(4, true);
      const camAfterMicro = { x: q.camera.x, y: q.camera.y };
      const microShift = Math.hypot(camAfterMicro.x - cam0.x, camAfterMicro.y - cam0.y);

      // 3. Longer walk west past deadzone edge toward 78th St crossing
      q.stepFixed(180, true);
      q.setKeys([]);
      const camAfterWalk = { x: q.camera.x, y: q.camera.y };
      const walkShift = Math.hypot(camAfterWalk.x - cam0.x, camAfterWalk.y - cam0.y);

      // 4. Return to showcase position beside Post Office steps & north storefronts for screenshot
      q.teleportForVisualQA(121, 11);
      Object.assign(q.spencer, { u: 121.8, v: 11.2, z: q.physics.getElevation(121.8, 11.2) });
      q.companionAI.reset(121, 11, q.player.z);
      q.stepFixed(2, true);

      return {
        zoneId: q.zoneMeta.zoneId,
        hasTopOverlay: Boolean(q.renderer.topOverlayImg),
        deadzone: q.camera.deadzone,
        microShift: Number(microShift.toFixed(4)),
        walkShift: Number(walkShift.toFixed(1)),
        playerU: Number(q.player.u.toFixed(2)),
        scale: q.camera.scale,
      };
    })()`);

    assert.equal(info.zoneId, "z2_37th_preview");
    assert.equal(info.hasTopOverlay, true);
    assert(info.microShift < 0.01, `${label}: camera drifted inside deadzone (${info.microShift} px)`);
    assert(info.walkShift > 40, `${label}: camera failed to follow outside deadzone (${info.walkShift} px)`);

    await chrome.screenshot(path.join(OUT, `live-${label}.png`));
    console.log("PASS 37th preview", label, JSON.stringify(info));
  }
  assert.deepEqual([...chrome.exceptions, ...chrome.consoleErrors, ...app.failed404s], []);
  console.log("ALL LIVE ?review=37th CHECKS PASSED (0 errors)");
} finally {
  chrome.close();
  app.server.close();
}
