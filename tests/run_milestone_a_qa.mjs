import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const out = process.env.TPC_QA_OUT || mkdtempSync(path.join(tmpdir(), "tpc-milestone-a-"));
const env = { ...process.env, TPC_QA_OUT: out };
const foundation = spawnSync(process.execPath, ["tests/run_foundation_qa.mjs"], {
  cwd: root, env, stdio: "inherit", timeout: 240_000,
});
if (foundation.status !== 0) {
  console.error(`Foundation QA failed${foundation.error ? `: ${foundation.error.message}` : ""}. Evidence: ${out}`);
  process.exit(1);
}

const checks = [
  ["Release manifest", "pipeline/build_release_manifest.mjs", "--check"],
  ["Gates 1–3 · catalog and reachability", "tests/check_zone_catalog.mjs"],
  ["Zone 1 engine", "tests/run_engine_qa.mjs"],
  ["Zone 2 engine", "tests/run_z2_qa.mjs"],
  ["Painted browser route, controls, saves and HUD", "tests/run_qa.mjs", "--skip-recovery"],
  ["Gate 6 · all walkable cells", "tests/audit_depth16.mjs"],
  ["Corner common engine checks", "tests/run_foundation_qa.mjs", "corner"],
  ["Movement regressions and motion diagnostics", "tests/run_motion_qa.mjs"],
  ["M3 southeast registration and motion diagnostics", "tests/run_m3_qa.mjs"],
  ["Corner sources, routes and Depth16 sweep", "tests/audit_corner.mjs"],
  ["Corner browser walk, signal, neighbor and persistence", "tests/run_corner_qa.mjs"],
];

let failed = false;
for (const [name, script, ...args] of checks) {
  console.log(`\n${name}`);
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, env, stdio: "inherit", timeout: 120_000 });
  if (result.status !== 0) {
    failed = true;
    console.log(`${name} did not pass${result.error ? `: ${result.error.message}` : ""}.`);
  }
}
console.log(`\nEvidence: ${out}`);
process.exitCode = failed ? 1 : 0;
