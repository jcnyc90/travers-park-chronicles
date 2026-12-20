import assert from "node:assert/strict";
import { launchChromeCDP, until } from "../../tests/run_qa.mjs";
import { studio } from "../../pipeline/studio_lock.mjs";
import path from "node:path";

const base = "http://127.0.0.1:8796";
const info = await (await fetch(base + "/status")).json();
assert.equal(info.health.status,"passed");
assert.equal((await fetch(base+"/check",{method:"POST"})).status,405);
assert.equal((await fetch(base+"/.git/config")).status,404);
if (info.phone) {
  const origin = new URL(info.phone).origin;
  for (const file of ["/status","/studio.html","/photo.jpg","/plan.png","/code.svg"]) {
    assert.equal((await fetch(origin+file)).status,404);
  }
  assert.equal((await fetch(info.phone)).status,200);
  assert(info.qr);
}
const browser = await launchChromeCDP();
const run = browser.evalJS;
try {
  await browser.send("Page.navigate",{url:base+"/studio.html"});
  await until(browser, 'document.querySelector("#play")?.href && Array.from(document.images).every(i=>i.hidden || i.naturalWidth)');
  for (const [width,height] of [[1280,720],[2560,1080],[1080,2340],[390,844],[844,390],[1440,960]]) {
    await browser.setViewport(width,height,1,width<=844);
    assert(await run('document.documentElement.scrollWidth <= innerWidth'), "Overflow at "+width);
    assert(await run('Array.from(document.querySelectorAll("button,select,a.button")).every(e=>e.getBoundingClientRect().height>=44)'));
    await browser.screenshot(path.join(studio,"desk-"+width+".png"));
  }
  assert(await run('document.querySelector("#play").focus(); document.activeElement.id==="play"'));
  await run('document.querySelector("[data-light=moody_grey]").click();true');
  for (const [key,value] of [["view","portrait"],["view","landscape"],["location","school"]]) {
    await run('(()=>{const e=document.getElementById("'+key+'"); e.value="'+value+'"; e.dispatchEvent(new Event("change"));})()');
    await until(browser, 'Array.from(document.images).every(i=>i.hidden||i.naturalWidth)');
  }
  assert(await run('document.querySelector("#still").src.includes("landscape") && document.querySelector("#photo").src.endsWith("/school.jpg")'));
  const url = await run('document.querySelector("#play").href');
  assert(url.endsWith("?review=corner&light=moody_grey"));
  for (const location of [url,base+"/play/",info.phone].filter(Boolean)) {
    await browser.send("Page.navigate",{url:location});
    await until(browser,'document.getElementById("zone-title")?.textContent.length>0 && document.getElementById("telemetry-line")?.textContent.length>0 && !document.body.classList.contains("paused")');
    if (location.includes("corner")) {
      await until(browser,'document.querySelector(".world-label") && document.getElementById("zone-title").textContent.includes("0/2")');
      await run('document.querySelector(".world-label").click();true');
      await until(browser,'document.getElementById("zone-title").textContent.includes("1/2")');
    } else await until(browser,'document.getElementById("zone-title").textContent.includes("Post Office")');
    assert(!await run('Boolean(window.__TPC_QA__)'));
  }
  assert.deepEqual([...browser.consoleErrors,...browser.exceptions],[]);
  console.log("PASS Director Desk layout, images, controls, lighting links, game launch, save isolation and Wi-Fi restrictions");
} finally { browser.close(); }
