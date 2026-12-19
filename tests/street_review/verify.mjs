import assert from "node:assert/strict";
import path from "node:path";
import { launchChromeCDP, startStaticServer, until } from "../run_qa.mjs";

const [preview, out] = process.argv.slice(2);
if (!preview || !out) throw new Error("Usage: node tests/street_review/verify.mjs <built-preview> <evidence-directory>");

function checkWalk(back) {
  const qa = window.__STREET_REVIEW_QA__;
  const samples = back ? [6, 25, 50, 85, 110] : [110, 85, 50, 25, 6];
  const frames = [];
  let reacted = false;
  let greetingCleared = false;

  function sample(label) {
    const { player, spencer, cutaways } = qa.renderProof();
    return { label, cutaways, player, spencer };
  }

  document.getElementById("walk").click();
  frames.push(sample("departure"));
  for (let i = 0; i < 4000; i++) {
    qa.step();
    const state = qa.snapshot();
    if (!state.safe || state.separation > 1.8) throw new Error("The party left the sidewalk or separated");
    reacted ||= state.reacted && state.status.startsWith("Neighbor:");
    if (reacted && !state.reacted && !state.status.startsWith("Neighbor:")) greetingCleared = true;
    const [u] = state.position;
    if (samples.length && (back ? u >= samples[0] : u <= samples[0])) frames.push(sample(samples.shift()));
    if (!state.guiding && (back ? state.atStart : state.atEnd)) {
      frames.push(sample("arrival"));
      return { frames, reacted, greetingCleared, remaining: samples };
    }
  }
  throw new Error("The guided walk did not finish");
}

const { server, url } = await startStaticServer(path.resolve(preview));
const chrome = await launchChromeCDP({ webgl: true });
try {
  for (const [label, width, height, dpr] of [
    ["desktop", 1440, 900, 1], ["iphone-portrait", 390, 844, 2], ["iphone-landscape", 844, 390, 2],
  ]) {
    await chrome.setViewport(width, height, dpr, dpr > 1);
    await chrome.send("Page.navigate", { url: url + "/?qa=1" });
    await until(chrome, "Boolean(window.__STREET_REVIEW_QA__)");
    for (const back of [false, true]) {
      const result = await chrome.evalJS(`(${checkWalk.toString()})(${back})`);
      assert.deepEqual(result.remaining, [], `${label} missed route samples`);
      assert(result.reacted && result.greetingCleared, `${label} greeting did not clear`);
      assert(result.frames.some(frame => frame.cutaways > 0), `${label} missed the foreground test`);
      for (const frame of result.frames) {
        const [r, g, b] = frame.player;
        const [dogR, dogG, dogB] = frame.spencer;
        assert(r + 18 < g && r + 18 < b, `${label} lost Jusselia at ${frame.label}: ${frame.player}`);
        assert(dogB + 16 < dogR && dogB + 16 < dogG, `${label} lost Spencer at ${frame.label}: ${frame.spencer}`);
      }
      await until(chrome, `document.getElementById("walk").textContent === "${back ? "Walk the route" : "Walk back"}"`);
      await chrome.screenshot(path.resolve(out, `${label}-${back ? "post-office" : "77th-st"}.png`));
      console.log(`PASS ${label} ${back ? "return" : "outbound"} with ${result.frames.length} visible marker samples`);
    }
  }
  assert.deepEqual(chrome.consoleErrors, []);
  assert.deepEqual(chrome.exceptions, []);
} finally {
  chrome.close();
  server.closeAllConnections();
  server.close();
}
