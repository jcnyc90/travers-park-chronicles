import assert from "node:assert/strict";
import { stickVector } from "../web/src/ui/movement.js";

export async function verifyPad(chrome, test, touch) {
  for (let degree = 0; degree < 360; ++degree) {
    const theta = degree * Math.PI / 180;
    const x = Math.cos(theta), y = Math.sin(theta);
    const vector = stickVector(50*x, 50*y, 35);
    assert(Math.hypot(vector.dx-x, vector.dy-y) < 1e-8);
  }
  assert.equal(stickVector(4,0,30).dx, 0);
  assert.equal(stickVector(0,0,30).dy, 0);
  assert(Math.abs(stickVector(17.1,0,30).dx-.5) < 1e-8);

  const center = await chrome.evalJS(`(() => {
    const rect = document.getElementById("move-pad").getBoundingClientRect();
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
  })()`);
  function dispatch(phase, point) {
    if (touch) return chrome.send("Input.dispatchTouchEvent", {
      type: "touch" + phase, touchPoints: ["Start","Move"].includes(phase) ? [point] : []
    });
    return chrome.send("Input.dispatchMouseEvent", {
      type: { Start:"mousePressed", Move:"mouseMoved", End:"mouseReleased" }[phase],
      button:"left", buttons:phase === "End" ? 0 : 1, ...point
    });
  }
  await dispatch("Start",center);
  const outside = {x:center.x+72,y:center.y-24};
  await dispatch("Move",outside);
  const sample = await chrome.evalJS(`(() => {
    const q=__TPC_QA__, p=q.player, button=document.getElementById("btn-speed");
    const [u,v]=${JSON.stringify(test.open)};
    function measure() {
      q.teleportForVisualQA(u,v);
      Object.assign(q.spencer,{u,v,z:p.z});
      q.companionAI.reset(u,v,p.z);
      const start=q.camera.worldToScene(u,v,0);
      q.stepFixed(2,false);
      const end=q.camera.worldToScene(p.u,p.v,0);
      return {speed:Math.hypot(p.u-u,p.v-v)*30, slope:(end.sy-start.sy)/(end.sx-start.sx)};
    }
    const normal=measure();
    button.click();
    const fast=measure();
    const enabled=button.getAttribute("aria-pressed");
    window.dispatchEvent(new KeyboardEvent("keydown",{key:"Shift"}));
    return {normal,fast,enabled,off:button.getAttribute("aria-pressed"),walkSpeed:p.walkSpeed??p.speed,runSpeed:p.runSpeed??p.speed};
  })()`);
  assert.equal(sample.enabled,"true");
  assert.equal(sample.off,"false");
  const expectedRatio = sample.runSpeed > sample.walkSpeed ? sample.runSpeed / sample.walkSpeed : 3;
  assert(Math.abs(sample.normal.speed-sample.walkSpeed)<1e-6,JSON.stringify(sample));
  assert(Math.abs(sample.fast.speed/sample.normal.speed-expectedRatio)<1e-6,JSON.stringify(sample));
  assert(Math.abs(sample.fast.slope+1/3)<.025,"Pad snapped to an octant");
  await dispatch("End",outside);
  if (touch) {
    await dispatch("Start",center);
    await dispatch("Move",outside);
    await dispatch("Cancel");
  }
  assert(await chrome.evalJS(`(() => {
    const q=__TPC_QA__, {u,v}=q.player;
    q.stepFixed(8);
    return q.player.u===u && q.player.v===v && !q.player.path.length &&
      !document.querySelector("#move-pad.held");
  })()`),test.id+" pad did not stop on release/cancel");
}
