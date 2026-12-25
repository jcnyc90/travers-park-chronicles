import { createServer } from "node:http";
import { readFileSync, realpathSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { trafficLight } from "../../pipeline/studio_lock.mjs";
import { health, proof, root, runChecks } from "./health.mjs";

const port = 8796, local = "127.0.0.1";
const wifi = networkInterfaces().en0?.find(i => i.family === "IPv4" &&
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))?.address;
const desk = import.meta.dirname;
const web = path.join(root,"web");
const assets = {
  "/": path.join(desk,"studio.html"),
  "/studio.html": path.join(desk,"studio.html"),
  "/studio.css": path.join(desk,"studio.css"),
  "/studio.js": path.join(desk,"studio.js"),
  "/photo.jpg": path.join(root,"references/photos/78-02_37th_Ave_po_01_facade_sw_2019-11-22.jpg"),
  "/school.jpg": path.join(root,"references/photos/77-02_37th_Ave_ps69_78th_corner_julio_rivera_2016.jpg"),
  "/plan.png": path.join(web,"assets/zones/z2_corner/plan.png"),
  ...Object.fromEntries(["desktop","portrait","landscape"].map(v => ["/"+v+".png", proof(v)])),
  ...Object.fromEntries(["desktop","portrait","landscape"].map(v => ["/painted-"+v+".png", path.join(root,"references/graybox/37th_ave_v1/live-"+v+".png")])),
};
const mime = {".js":"text/javascript", ".css":"text/css", ".html":"text/html", ".png":"image/png",
  ".jpg":"image/jpeg", ".json":"application/json", ".svg":"image/svg+xml"};
let phone = null, checking = false;
const require = createRequire(import.meta.url);
let QR;
try {
  // Reuse the offline, MIT-licensed QR encoder bundled with this Mac's npm.
  const globalDir = execFileSync("npm", ["root","-g"], { encoding:"utf8" }).trim();
  QR = require(path.join(globalDir, "npm/node_modules/qrcode-terminal/vendor/QRCode"));
} catch { console.warn("QR module unavailable. Use the direct Wi-Fi link."); }

function qrCode(link) {
  const qr = new QR(-1, 0);
  qr.addData(link);
  qr.make();
  const n = qr.getModuleCount();
  let cells = "";
  for (let y=0;y<n;y++) for(let x=0;x<n;x++) if(qr.isDark(y,x)) cells+="M"+x+" "+y+"h1v1h-1z";
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -4 '+(n+8)+' '+(n+8)+'" shape-rendering="crispEdges">'+
    '<rect x="-4" y="-4" width="100%" height="100%" fill="white"/><path d="'+cells+'"/></svg>';
}

function writer() {
  try { return trafficLight().status(); }
  catch { return { light:"red", owner:"Check writer lock" }; }
}
function fileForGame(name) {
  if (!name.startsWith("/play/")) return;
  const file = realpathSync(path.join(web, name.slice(6) || "index.html"));
  if (file.startsWith(web + path.sep) && mime[path.extname(file)] && !file.slice(web.length).includes("/.")) return file;
}
function listen(host) {
  const mac = host === local;
  const origin = "http://" + host + ":" + port;
  const server = createServer((req,res) => {
    function send(code, body="", type="text/plain") {
      res.writeHead(code, {"Content-Type":type,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
        "X-Frame-Options":"DENY","Referrer-Policy":"no-referrer"});
      res.end(body);
    }
    try {
      if (req.headers.host !== host + ":" + port) return send(403);
      const url = new URL(req.url, origin);
      const name = url.pathname;
      if (mac && req.method === "POST" && name === "/check" && req.headers.origin === origin &&
          req.headers["x-studio"] === "check") {
        if (checking || writer().light !== "green" || health().status === "running") return send(409);
        checking = true;
        runChecks().finally(() => { checking = false; });
        return send(202);
      }
      if (!["GET","HEAD"].includes(req.method)) return send(405);
      if (mac && name === "/status") {
        const episode = JSON.parse(readFileSync(path.join(web,"data/episode.json")));
        return send(200, JSON.stringify({health:health(), writer:writer(), phone, qr:!!QR,
          lighting:episode.lighting}), "application/json");
      }
      if (mac && name === "/code.svg" && phone && QR) {
        const light = url.searchParams.get("light");
        const suffix = ["moody_grey","dim_interior"].includes(light) ? "&light="+light : "";
        return send(200, qrCode(phone+suffix), "image/svg+xml");
      }
      const file = fileForGame(name) || (mac && Object.hasOwn(assets,name) && assets[name]);
      if (!file) return send(404);
      send(200, readFileSync(file), mime[path.extname(file)]);
    } catch { send(404); }
  });
  server.on("error", err => {
    if (mac) { console.error(err.message); process.exit(1); }
    console.warn("Wi-Fi unavailable", err.message);
  });
  server.listen(port, host, () => {
    if (!mac) phone = origin + "/play/?review=37th";
    else if (wifi) listen(wifi);
    console.log(mac ? origin + "/studio.html" : phone);
  });
}
listen(local);
