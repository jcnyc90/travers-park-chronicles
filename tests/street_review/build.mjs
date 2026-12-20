import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url));
const [destination, toolchain] = process.argv.slice(2);
if (!destination || !toolchain) throw new Error("Usage: node tests/street_review/build.mjs <empty-directory> <npm-prefix>");
const dependencies = path.resolve(toolchain, "node_modules");
const source = fs.readFileSync(path.join(here, "index.html"), "utf8");
const entry = '<script id="street-review-runtime" type="module" src="./review.js"></script>';
const runtime = execFileSync(path.join(dependencies, ".bin", "esbuild"), [
  path.join(here, "review.js"), "--bundle", "--format=iife", "--target=safari15.4", "--minify",
  `--alias:three=${path.join(dependencies, "three/build/three.module.js")}`,
], { encoding: "utf8", maxBuffer: 10_000_000 });
if (!source.includes(entry) || /<\/script/i.test(runtime)) throw new Error("Could not safely embed the review runtime");
fs.mkdirSync(destination);
fs.writeFileSync(path.join(destination, "index.html"), source.replace(entry, () => `<script>\n${runtime}\n</script>`));
fs.copyFileSync(path.join(dependencies, "three", "LICENSE"), path.join(destination, "THREE-LICENSE.txt"));
console.log(path.resolve(destination));
