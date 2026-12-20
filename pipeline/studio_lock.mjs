import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

// Linked worktrees share the primary checkout's traffic light.
const common = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"],
  { cwd: path.dirname(fileURLToPath(import.meta.url)), encoding: "utf8" }).trim();
export const studio = path.resolve(common, "..", ".studio");

export function trafficLight(root = studio) {
  const file = path.join(root, "ACTIVE_AGENT_LOCK.json");
  const guard = path.join(root, ".changing");
  function read() {
    try {
      const lock = JSON.parse(fs.readFileSync(file, "utf8"));
      if (!lock?.owner || !lock.lease || !lock.started) throw Error("Invalid traffic light");
      return lock;
    } catch (err) {
      if (err.code === "ENOENT") return null;
      throw err;
    }
  }
  function status() {
    if (fs.existsSync(guard)) throw Error("Writer change in progress");
    const lock = read();
    return lock ? { light: "red", owner: lock.owner, started: lock.started } : { light: "green" };
  }
  function change(action, value) {
    if (!value?.trim() || !["acquire", "release"].includes(action)) {
      throw Error("Use status, acquire <agent>, or release <lease>");
    }
    fs.mkdirSync(root, {recursive:true});
    fs.mkdirSync(guard);
    try {
      const active = read();
      if (action === "acquire") {
        if (active) throw Error("Already held by " + active.owner);
        const lease = randomUUID();
        const record = { owner:value, lease, started:new Date().toISOString() };
        fs.writeFileSync(file, JSON.stringify(record) + "\n", {flag:"wx", mode:0o600});
        return {light:"red", ...record};
      }
      if (!active || active.lease !== value) throw Error("Lease mismatch");
      fs.unlinkSync(file);
      return {light:"green"};
    } finally {
      fs.rmdirSync(guard);
    }
  }
  return {status, change};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command = "status", value] = process.argv.slice(2);
  try {
    const lock = trafficLight();
    console.log(JSON.stringify(command === "status" ? lock.status() : lock.change(command, value)));
  } catch (error) {
    console.error("RED — " + error.message);
    process.exitCode = 1;
  }
}
