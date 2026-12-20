import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { trafficLight } from "../pipeline/studio_lock.mjs";

const root = mkdtempSync(path.join(tmpdir(),"traffic-"));
try {
  const a = trafficLight(root), b = trafficLight(root);
  assert.equal(a.status().light, "green");
  const first = a.change("acquire", "Codex");
  assert.equal(b.status().owner, "Codex");
  assert.throws(() => b.change("acquire", "Gemini"), /Already held/);
  assert.throws(() => b.change("release", "wrong"), /mismatch/);
  assert.equal(b.status().light, "red");
  a.change("release", first.lease);
  const second = b.change("acquire", "Gemini");
  assert.throws(() => a.change("release", first.lease), /mismatch/);
  b.change("release", second.lease);
  assert.equal(a.status().light, "green");
  writeFileSync(path.join(root, "ACTIVE_AGENT_LOCK.json"), "{}");
  assert.throws(() => b.change("acquire","Claude"), /Invalid/);
  console.log("PASS exclusive writer, handoff, stale release and invalid records");
} finally { rmSync(root, {recursive:true}); }
