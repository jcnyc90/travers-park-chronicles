import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { studio } from "../../pipeline/studio_lock.mjs";

export const root = path.resolve(import.meta.dirname, "../..");
const report = path.join(studio, "health.json");
const captures = ["desktop", "portrait", "landscape"];
export const proof = view => path.join(studio, view + ".png");

export function fingerprint() {
  const hash = createHash("sha256");
  const files = fs.readdirSync(path.join(root, "web"), { recursive: true })
    .filter(name => !name.includes(".DS_Store")).map(name => "web/" + name);
  files.push(...fs.readdirSync(path.join(root, "tests")).filter(name => name.endsWith(".mjs"))
    .map(name => "tests/" + name), "pipeline/build_release_manifest.mjs");
  for (const name of files.sort()) {
    const file = path.join(root, name);
    if (fs.statSync(file).isFile()) hash.update(name).update("\0").update(fs.readFileSync(file));
  }
  return hash.digest("hex");
}

export function health() {
  if (!fs.existsSync(report)) return {status:"unchecked"};
  const saved = JSON.parse(fs.readFileSync(report));
  if (saved.hash !== fingerprint()) return {status:"changed"};
  if (saved.status === "running") {
    try { process.kill(saved.pid, 0); } catch { return {status:"interrupted"}; }
  }
  return {status:saved.status, date:saved.date};
}

export function runChecks() {
  fs.mkdirSync(studio, { recursive:true });
  const hash = fingerprint();
  const out = fs.mkdtempSync(path.join(studio, "qa-"));
  const log = fs.openSync(path.join(out, "checks.log"), "w");
  const child = spawn(process.execPath, ["tests/run_milestone_a_qa.mjs"], {
    cwd:root, stdio:["ignore", log, log], env:{ ...process.env, TPC_QA_OUT:out },
  });
  fs.closeSync(log);
  function record(status) {
    const temp = path.join(out, "result.json");
    fs.writeFileSync(temp, JSON.stringify({hash, status, pid:child.pid, date:new Date(), out}));
    fs.renameSync(temp, report);
  }
  record("running");
  return new Promise(resolve => {
    child.on("error", () => record("failed"));
    child.on("close", code => {
      let passed = false;
      try {
        if (code === 0 && fingerprint() === hash) {
          for (const view of captures) fs.copyFileSync(path.join(out, "corner-" + view + "-frontage.png"), proof(view));
          passed = true;
        }
      } finally {
        record(passed ? "passed" : "failed");
        resolve(passed);
      }
    });
  });
}

if (import.meta.main) {
  if (health().status === "running") throw Error("Checks already in progress");
  if (!await runChecks()) process.exitCode = 1;
  console.log(health());
}
