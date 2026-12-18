import { IsoCamera25D } from "./engine/isoCamera.js";
import { Physics25D } from "./engine/physics25d.js";
import { loadSave, writeSave, exportSaveString, importSaveString, resetSave } from "./engine/saveSystem.js";
import { buildSandboxScene } from "./scenes/sandboxRoom.js";

// Register Offline PWA Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

const canvas = document.getElementById("viewport-canvas");
const ctx = canvas.getContext("2d");
const telemetryLine = document.getElementById("telemetry-line");
const btnZoom = document.getElementById("btn-zoom");
const btnDebug = document.getElementById("btn-debug");
const btnInteract = document.getElementById("btn-interact");
const btnSave = document.getElementById("btn-save");
const dialogueBox = document.getElementById("dialogue-box");
const dialogueSpeaker = document.getElementById("dialogue-speaker");
const dialogueText = document.getElementById("dialogue-text");

const saveModal = document.getElementById("save-modal");
const saveCodeBox = document.getElementById("save-code-box");
const saveStatus = document.getElementById("save-status");

const scene = buildSandboxScene();
const camera = new IsoCamera25D(scene.width, scene.height);
const physics = new Physics25D(scene.width, scene.height, scene.walkData, scene.depthData);

// Offscreen composite buffer at native 640x360 so 2.5D pixel depth & Bayer X-Ray are exact 1:1
const frameCanvas = document.createElement("canvas");
frameCanvas.width = scene.width;
frameCanvas.height = scene.height;
const fctx = frameCanvas.getContext("2d");
fctx.imageSmoothingEnabled = false;

let saveState = loadSave();
let debugMode = 0; // 0 = Live, 1 = Walk+Elev, 2 = Depth Occluders
const DEBUG_LABELS = ["Live", "Walk/Elev", "Depth"];

const player = {
  x: saveState.player.x,
  y: saveState.player.y,
  elev: physics.getElevation(saveState.player.x, saveState.player.y),
  facing: saveState.player.facing || "se",
  speed: 78,
  path: [],
  animT: 0,
  moving: false
};

const spencer = {
  x: saveState.spencer.x,
  y: saveState.spencer.y,
  elev: physics.getElevation(saveState.spencer.x, saveState.spencer.y),
  facing: saveState.spencer.facing || "se",
  trail: [],
  animT: 0,
  moving: false
};

let activeDialogue = null;
const keys = new Set();
let saveCooldown = 0;

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
}
window.addEventListener("resize", resize);
resize();

// --- Input: Keyboard ---
window.addEventListener("keydown", (e) => {
  if (saveModal.style.display === "flex") return;
  const k = e.key.toLowerCase();
  if (k === "l") {
    cycleDebug();
    return;
  }
  if (k === "e" || k === " " || k === "enter") {
    e.preventDefault();
    handleAction();
    return;
  }
  keys.add(k);
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

// --- Input: Touch & Mouse Tap-to-Walk / Tap-to-Inspect ---
canvas.addEventListener("pointerdown", (e) => {
  if (saveModal.style.display === "flex") return;
  if (activeDialogue) {
    advanceDialogue();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const pt = camera.screenToScene(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);

  // Check if user tapped an interactable directly
  for (const item of scene.interactables) {
    if (Math.hypot(pt.x - item.x, pt.y - item.y) <= 28) {
      if (Math.hypot(player.x - item.x, player.y - item.y) <= item.radius) {
        openDialogue(item.speaker, item.lines);
        markInspected(item.id);
        return;
      }
    }
  }
  player.path = physics.findPath(player.x, player.y, pt.x, pt.y);
});

dialogueBox.addEventListener("pointerdown", () => advanceDialogue());

// --- HUD Buttons ---
function cycleDebug() {
  debugMode = (debugMode + 1) % DEBUG_LABELS.length;
  btnDebug.textContent = `Layer: ${DEBUG_LABELS[debugMode]} [L]`;
  btnDebug.classList.toggle("active", debugMode !== 0);
}
btnZoom.addEventListener("click", () => {
  const label = camera.cycleZoom();
  btnZoom.textContent = `Zoom: ${label}`;
});
btnDebug.addEventListener("click", cycleDebug);
btnInteract.addEventListener("click", handleAction);

// --- Save Modal ---
btnSave.addEventListener("click", () => {
  persistNow();
  saveCodeBox.value = exportSaveString(saveState);
  saveStatus.textContent = "Auto-saved locally on this device.";
  saveModal.style.display = "flex";
});
document.getElementById("btn-close-modal").addEventListener("click", () => {
  saveModal.style.display = "none";
});
document.getElementById("btn-export-copy").addEventListener("click", async () => {
  persistNow();
  const text = exportSaveString(saveState);
  saveCodeBox.value = text;
  try {
    await navigator.clipboard.writeText(text);
    saveStatus.textContent = "Copied save backup to clipboard!";
  } catch {
    saveCodeBox.select();
    saveStatus.textContent = "Selected save text — press Copy.";
  }
});
document.getElementById("btn-export-file").addEventListener("click", () => {
  persistNow();
  const blob = new Blob([exportSaveString(saveState)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "travers-park-save.json";
  a.click();
  URL.revokeObjectURL(url);
  saveStatus.textContent = "Downloaded travers-park-save.json!";
});
document.getElementById("btn-import-code").addEventListener("click", () => {
  try {
    saveState = importSaveString(saveCodeBox.value);
    player.x = saveState.player.x;
    player.y = saveState.player.y;
    player.elev = physics.getElevation(player.x, player.y);
    spencer.x = saveState.spencer.x;
    spencer.y = saveState.spencer.y;
    spencer.elev = physics.getElevation(spencer.x, spencer.y);
    player.path = [];
    saveStatus.textContent = "Save imported! Restored position & clues.";
  } catch {
    saveStatus.textContent = "Invalid JSON save code. Check the pasted text.";
  }
});
document.getElementById("btn-reset-save").addEventListener("click", () => {
  saveState = resetSave();
  player.x = saveState.player.x;
  player.y = saveState.player.y;
  player.elev = physics.getElevation(player.x, player.y);
  spencer.x = saveState.spencer.x;
  spencer.y = saveState.spencer.y;
  spencer.elev = physics.getElevation(spencer.x, spencer.y);
  player.path = [];
  saveCodeBox.value = exportSaveString(saveState);
  saveStatus.textContent = "Save reset to starting position.";
});

function persistNow() {
  saveState.player = { x: Math.round(player.x), y: Math.round(player.y), facing: player.facing };
  saveState.spencer = { x: Math.round(spencer.x), y: Math.round(spencer.y), facing: spencer.facing };
  writeSave(saveState);
}

function markInspected(id) {
  if (id === "redacted_mail" && !saveState.flags.inspectedRedactedMail) {
    saveState.flags.inspectedRedactedMail = true;
    saveState.clues.push("Redacted Records -> 79-17 Roosevelt Ave");
    persistNow();
  }
}

function openDialogue(speaker, lines) {
  activeDialogue = { speaker, lines, index: 0 };
  dialogueSpeaker.textContent = speaker;
  dialogueText.textContent = lines[0];
  dialogueBox.style.display = "block";
}

function advanceDialogue() {
  if (!activeDialogue) return;
  activeDialogue.index++;
  if (activeDialogue.index >= activeDialogue.lines.length) {
    activeDialogue = null;
    dialogueBox.style.display = "none";
  } else {
    dialogueText.textContent = activeDialogue.lines[activeDialogue.index];
  }
}

function handleAction() {
  if (activeDialogue) {
    advanceDialogue();
    return;
  }
  for (const item of scene.interactables) {
    if (Math.hypot(player.x - item.x, player.y - item.y) <= item.radius) {
      openDialogue(item.speaker, item.lines);
      markInspected(item.id);
      return;
    }
  }
  openDialogue("Spencer", ["*happy tail wag* (Walk closer to the parcel on the counter to inspect it!)"]);
}

// --- Crisp Pixel Sprites (Drawn into tiny sprite buffers, then depth-tested pixel-by-pixel!) ---
function renderJusseliaSprite(animT, moving) {
  const sw = 18, sh = 28;
  const c = document.createElement("canvas");
  c.width = sw; c.height = sh;
  const g = c.getContext("2d");
  const bob = moving ? Math.round(Math.abs(Math.sin(animT * 10)) * -1.5) : 0;
  const legOff = moving ? Math.round(Math.sin(animT * 10) * 2) : 0;

  // Boots + Jeans
  g.fillStyle = "#241d22";
  g.fillRect(5, 22 + Math.max(0, legOff), 3, 5);
  g.fillRect(10, 22 + Math.max(0, -legOff), 3, 5);
  g.fillStyle = "#3f5f87";
  g.fillRect(5, 17, 8, 6);

  // Black crewneck + olive backpack strap
  g.fillStyle = "#25222b";
  g.fillRect(4, 11 + bob, 10, 7);
  g.fillStyle = "#6c7a49";
  g.fillRect(3, 12 + bob, 2, 5);
  g.fillRect(13, 12 + bob, 2, 5);

  // Head + curly bun + bronze glasses
  g.fillStyle = "#2b1c18"; // curly hair + bun
  g.fillRect(6, 1 + bob, 6, 4);
  g.fillRect(4, 4 + bob, 10, 7);
  g.fillStyle = "#c98f68"; // face
  g.fillRect(5, 6 + bob, 8, 5);
  g.fillStyle = "#b58546"; // glasses frames
  g.fillRect(5, 7 + bob, 3, 2);
  g.fillRect(10, 7 + bob, 3, 2);
  g.fillStyle = "#1b141a"; // eyes
  g.fillRect(6, 8 + bob, 1, 1);
  g.fillRect(11, 8 + bob, 1, 1);

  return c;
}

function renderSpencerSprite(animT, moving) {
  const sw = 16, sh = 14;
  const c = document.createElement("canvas");
  c.width = sw; c.height = sh;
  const g = c.getContext("2d");
  const bob = moving ? Math.round(Math.abs(Math.sin(animT * 12)) * -1) : 0;

  // Outline & fluffy light-brown poodle coat
  g.fillStyle = "#241d22";
  g.fillRect(2, 4 + bob, 11, 8);
  g.fillStyle = "#d9a76c";
  g.fillRect(3, 5 + bob, 9, 6);
  g.fillStyle = "#e8bc84";
  g.fillRect(9, 2 + bob, 5, 5); // fluffy head
  g.fillRect(1, 4 + bob, 3, 3); // tail puff
  // Eyes & nose
  g.fillStyle = "#1d1414";
  g.fillRect(12, 4 + bob, 1, 1);
  g.fillRect(14, 5 + bob, 1, 1);
  // Paws
  g.fillStyle = "#b5824c";
  g.fillRect(4, 11, 2, 2);
  g.fillRect(9, 11, 2, 2);
  return c;
}

/**
 * Blit a character sprite into the 640x360 frame with exact V2.0 Depth Occlusion
 * + 2x2 Bayer X-Ray when behind tree canopy (tag=128).
 */
function blitDepthSortedActor(targetCtx, spriteCanvas, footX, footY, elev) {
  const actorDepth = Math.round(footY + elev);
  const drawX = Math.round(footX - spriteCanvas.width * 0.5);
  const drawY = Math.round(footY - elev - spriteCanvas.height + 2);

  // Soft elliptical contact shadow on the ground surface
  targetCtx.fillStyle = "rgba(22, 16, 28, 0.34)";
  targetCtx.beginPath();
  targetCtx.ellipse(Math.round(footX), Math.round(footY - elev), spriteCanvas.width * 0.36, 3, 0, 0, Math.PI * 2);
  targetCtx.fill();

  const sctx = spriteCanvas.getContext("2d");
  const sData = sctx.getImageData(0, 0, spriteCanvas.width, spriteCanvas.height).data;
  const img = targetCtx.getImageData(drawX, drawY, spriteCanvas.width, spriteCanvas.height);
  const dst = img.data;

  for (let sy = 0; sy < spriteCanvas.height; sy++) {
    const wy = drawY + sy;
    if (wy < 0 || wy >= scene.height) continue;
    for (let sx = 0; sx < spriteCanvas.width; sx++) {
      const wx = drawX + sx;
      if (wx < 0 || wx >= scene.width) continue;
      const si = (sy * spriteCanvas.width + sx) * 4;
      if (sData[si + 3] < 128) continue;

      const occ = physics.sampleDepthOcclusion(wx, wy, actorDepth);
      if (occ.occluded) {
        if (occ.xray) {
          // 2x2 Bayer X-Ray silhouette behind tree canopy
          if (((wx + wy) & 1) === 0) {
            dst[si] = 122; dst[si + 1] = 224; dst[si + 2] = 190; dst[si + 3] = 255;
          }
        }
        continue;
      }
      dst[si] = sData[si];
      dst[si + 1] = sData[si + 1];
      dst[si + 2] = sData[si + 2];
      dst[si + 3] = 255;
    }
  }
  targetCtx.putImageData(img, drawX, drawY);
}

// --- Main 60 FPS Loop ---
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  update(dt);
  render();
  requestAnimationFrame(loop);
}

function update(dt) {
  if (activeDialogue || saveModal.style.display === "flex") {
    player.moving = false;
    spencer.moving = false;
    return;
  }

  // Keyboard movement overrides tap path
  let ix = 0, iy = 0;
  if (keys.has("w") || keys.has("arrowup")) iy -= 1;
  if (keys.has("s") || keys.has("arrowdown")) iy += 1;
  if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
  if (keys.has("d") || keys.has("arrowright")) ix += 1;

  if (ix !== 0 || iy !== 0) {
    player.path = [];
    const len = Math.hypot(ix, iy);
    // 2:1 isometric visual speed feel (slightly softer Y speed matches 30 deg slope)
    const dx = (ix / len) * player.speed * dt;
    const dy = (iy / len) * player.speed * 0.72 * dt;
    const res = physics.moveWithSlide(player.x, player.y, dx, dy);
    player.x = res.x; player.y = res.y; player.elev = res.elev;
    player.moving = res.moved;
  } else if (player.path.length > 0) {
    const wp = player.path[0];
    const vx = wp.x - player.x;
    const vy = wp.y - player.y;
    const dist = Math.hypot(vx, vy);
    if (dist < 3.5) {
      player.path.shift();
      player.moving = player.path.length > 0;
    } else {
      const step = Math.min(dist, player.speed * dt);
      const res = physics.moveWithSlide(player.x, player.y, (vx / dist) * step, (vy / dist) * step);
      player.x = res.x; player.y = res.y; player.elev = res.elev;
      player.moving = res.moved;
      if (!res.moved) player.path = [];
    }
  } else {
    player.moving = false;
  }

  if (player.moving) {
    player.animT += dt;
    spencer.trail.push({ x: player.x, y: player.y });
    if (spencer.trail.length > 40) spencer.trail.shift();
  }

  // Spencer follows Jusselia at a cozy 20px leash distance
  const distToJusselia = Math.hypot(player.x - spencer.x, player.y - spencer.y);
  if (distToJusselia > 20) {
    const target = spencer.trail.length > 10 ? spencer.trail[0] : player;
    const vx = target.x - spencer.x;
    const vy = target.y - spencer.y;
    const d = Math.hypot(vx, vy) || 1;
    const step = Math.min(d, player.speed * 0.94 * dt);
    const res = physics.moveWithSlide(spencer.x, spencer.y, (vx / d) * step, (vy / d) * step);
    spencer.x = res.x; spencer.y = res.y; spencer.elev = res.elev;
    spencer.moving = res.moved;
    if (res.moved) spencer.animT += dt;
  } else {
    spencer.moving = false;
  }

  // Smooth camera follow
  camera.follow(player.x, player.y - player.elev, window.innerWidth, window.innerHeight, dt);

  // Auto-save every 2.5s
  saveCooldown += dt;
  if (saveCooldown >= 2.5) {
    saveCooldown = 0;
    persistNow();
  }

  // Update telemetry HUD
  const clueCount = saveState.clues.length;
  telemetryLine.textContent =
    `Pos (${Math.round(player.x)}, ${Math.round(player.y)}) · Elev ${player.elev.toFixed(0)}px · Clues: ${clueCount} · Offline Ready`;
}

function render() {
  // 1. Draw 640x360 base scene into offscreen frame
  fctx.clearRect(0, 0, scene.width, scene.height);
  fctx.drawImage(scene.baseCanvas, 0, 0);

  // Draw tap-to-walk target ring if moving along path
  if (player.path.length > 0) {
    const end = player.path[player.path.length - 1];
    const eElev = physics.getElevation(end.x, end.y);
    fctx.strokeStyle = "#7cf0d4";
    fctx.lineWidth = 1;
    fctx.beginPath();
    fctx.ellipse(Math.round(end.x), Math.round(end.y - eElev), 6, 3, 0, 0, Math.PI * 2);
    fctx.stroke();
  }

  // 2. Sort actors by 2.5D depth (D = y_foot + elev) so Spencer & Jusselia overlap cleanly
  const actors = [
    { sprite: renderJusseliaSprite(player.animT, player.moving), x: player.x, y: player.y, elev: player.elev },
    { sprite: renderSpencerSprite(spencer.animT, spencer.moving), x: spencer.x, y: spencer.y, elev: spencer.elev }
  ].sort((a, b) => (a.y + a.elev) - (b.y + b.elev));

  for (const a of actors) {
    blitDepthSortedActor(fctx, a.sprite, a.x, a.y, a.elev);
  }

  // 3. Optional V2.0 Debug Layer Overlays ([L] key)
  if (debugMode === 1) {
    fctx.globalAlpha = 0.45;
    fctx.drawImage(scene.walkCanvas, 0, 0);
    fctx.globalAlpha = 1.0;
  } else if (debugMode === 2) {
    fctx.globalAlpha = 0.65;
    fctx.drawImage(scene.depthCanvas, 0, 0);
    fctx.globalAlpha = 1.0;
  }

  // 4. Blit native 640x360 frame edge-to-edge onto viewport canvas with crisp pixel scaling
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  ctx.fillStyle = "#14111b";
  ctx.fillRect(0, 0, vw, vh);

  const topLeft = camera.sceneToScreen(0, 0, vw, vh);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    frameCanvas,
    Math.round(topLeft.x),
    Math.round(topLeft.y),
    Math.round(scene.width * camera.zoom),
    Math.round(scene.height * camera.zoom)
  );
}

requestAnimationFrame(loop);
