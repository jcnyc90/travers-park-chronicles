// Publish a local capture into this review folder only after its checks pass.
// Run from the root, after a clean bake, suite and --capture.
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { health } from "../../tools/director/health.mjs";

const source = ".studio/m3/",
  dest = "docs/m3-se/";
const read = (path) => JSON.parse(fs.readFileSync(path));
const hash = (path) => createHash("sha256").update(fs.readFileSync(path)).digest("hex");
const report = read(source + "m3.json");
const trace = read(source + "m3-trace.json");
const cast = read("web/assets/sprites/m3/cast.json");
const qa = read(".studio/health.json");
assert.equal(health().status, "passed");
assert.equal(qa.status, "passed");
assert.equal(report.release, read("web/asset-manifest.json").buildVersion);
assert.equal(trace.length, 390);
assert(report.views.every((v) => v.trace === hash(source + "m3-trace.json")));
for (const file of ["m3.json", "m3-trace.json"]) assert.equal(hash(source + file), hash(qa.out + "/" + file));
for (const [path, digest] of Object.entries(report.sources)) assert.equal(hash("web/" + path), digest);
const beats = [];
for (const [i, row] of trace.entries()) {
  if (i && row.every((p, n) => p.key === trace[i - 1][n].key)) continue;
  beats.push([
    i,
    ...row.map(({ clip, key, plants }, n) => {
      const frames = cast[n].clips[clip].frames;
      const col = frames.findIndex((f) => f.key === key);
      assert(col >= 0);
      return [clip, col, frames.length, key, plants.map((p) => p[0])];
    }),
  ]);
}
const files = [
  "desktop.png",
  "portrait.png",
  "landscape.png",
  "southeast-1x.mp4",
  "southeast-0.25x.mp4",
  "m3.json",
  "m3-trace.json",
];
for (const file of files) fs.copyFileSync(source + file, dest + file);
for (const m of cast)
  for (const name of Object.keys(m.clips)) {
    const file = m.id + "_" + name + ".png";
    fs.copyFileSync(source + file, dest + "keys/" + file);
    files.push("keys/" + file);
  }
fs.writeFileSync(dest + "beats.js", "const beats = " + JSON.stringify(beats) + ";\n");
const html = fs
  .readFileSync(dest + "index.html", "utf8")
  .replace(/SE ONLY &nbsp; \/ &nbsp; [a-f0-9]{20}/, "SE ONLY &nbsp; / &nbsp; " + report.release);
assert(html.includes(report.release));
fs.writeFileSync(dest + "index.html", html);
files.push("index.html", "beats.js", "refresh.mjs");
fs.writeFileSync(
  dest + "SHA256SUMS",
  files
    .sort()
    .map((f) => hash(dest + f) + "  " + f + "\n")
    .join(""),
);
console.log(report.release, files.length, "files");
