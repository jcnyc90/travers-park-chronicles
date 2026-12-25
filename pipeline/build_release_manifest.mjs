import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const web = process.env.TPC_RELEASE_WEB || fileURLToPath(new URL("../web/", import.meta.url));
const bytes = (file) => fs.readFileSync(path.join(web, file));
const json = (file) => JSON.parse(bytes(file));
const digest = (value) => createHash("sha256").update(value).digest("hex");
const episode = json("data/episode.json");

function listFiles(directory) {
  return fs.readdirSync(path.join(web, directory), { withFileTypes: true })
    .flatMap((entry) => {
      const file = `${directory}/${entry.name}`;
      return entry.isDirectory() ? listFiles(file) : [file];
    });
}

const files = new Set([
  "index.html", "manifest.json", "data/episode.json",
  ...listFiles("src").filter((file) => file.endsWith(".js")),
  ...listFiles("assets/icons").filter((file) => file.endsWith(".png")),
  ...listFiles("assets/sprites").filter((file) => /\.(png|json)$/.test(file)),
  ...episode.documents.map((id) => `data/documents/${id}.json`),
]);
for (const pilot of Object.values(episode.reviewPilots || {})) {
  if (pilot.walkRig) files.add(`data/${pilot.walkRig}`);
}
for (const id of [...episode.zones, ...Object.values(episode.reviews || {})]) {
  for (const file of ["base.png", "depth16.png", "zone_meta.json"]) {
    files.add(`assets/zones/${id}/${file}`);
  }
  const { signLayer, topOverlay, street, worldProps } = json(`assets/zones/${id}/zone_meta.json`);
  if (street?.plan) files.add(`assets/zones/${id}/${street.plan}`);
  if (street?.npc) files.add(`data/npcs/${street.npc}.json`);
  if (signLayer) files.add(`assets/zones/${id}/${signLayer.file}`);
  if (topOverlay?.file) files.add(`assets/zones/${id}/${topOverlay.file}`);
  if (Array.isArray(worldProps)) {
    for (const prop of worldProps) {
      if (prop?.file) files.add(prop.file);
    }
  }
  files.add(`data/dialogue/${id}.json`);
}
const checksums = Object.fromEntries([...files].sort().map((file) => [`./${file}`, digest(bytes(file))]));
const buildVersion = digest(JSON.stringify(checksums) + digest(bytes("sw.js"))).slice(0, 20);
const outputs = {
  "release-version.js": `self.TPC_RELEASE = "${buildVersion}";\n`,
  "asset-manifest.json": JSON.stringify({
    buildVersion, core: ["./asset-manifest.json", ...Object.keys(checksums)], checksums,
  }, null, 2) + "\n",
};
for (const [file, content] of Object.entries(outputs)) {
  if (process.argv.includes("--check")) {
    if (bytes(file).toString() !== content) throw new Error(`Regenerate release files for ${file}`);
  } else {
    fs.writeFileSync(path.join(web, file), content);
  }
}
console.log(`Release ${buildVersion}: ${Object.keys(checksums).length} assets`);
