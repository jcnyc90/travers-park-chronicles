/**
 * Travers Park Chronicles — Phase 1A Thin Bootstrapper (ARCHITECTURE.md §8 & §10)
 * Wires fixed 1/60s simulation, World-Space engine modules, JSON zone/dialogue data,
 * Mac keyboard + iPhone tap-to-walk/inspect, and Portrait/Landscape HUD.
 */
import { IsoCamera25D } from "./engine/isoCamera.js";
import { WorldPhysics } from "./engine/worldPhysics.js";
import { CompanionAI, vectorToIsoFacing } from "./engine/companionAI.js";
import { Renderer25D } from "./engine/renderer25d.js";
import { GAME_MODES, GameStateMachine } from "./engine/stateMachine.js";
import {
  loadSave, writeSave, exportSaveJson, exportSaveCode,
  importSaveInput, resetSave, requestDurableStorage
} from "./engine/saveSystem.js";
import { AudioBus } from "./engine/audioBus.js";
import { buildJusseliaSpriteSet, buildSpencerSpriteSet } from "./engine/spriteFactory.js";

const INITIAL_ZONE_ID = "z1_post_office_sandbox";
const FIXED_DT = 1 / 60;

// Service Worker with update notification
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then((reg) => {
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            const banner = document.getElementById("update-banner");
            if (banner) banner.hidden = false;
          }
        });
      });
    }).catch(() => {});
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

async function boot() {
  const canvas = document.getElementById("viewport-canvas");
  const ctx = canvas.getContext("2d");
  const telemetryLine = document.getElementById("telemetry-line");
  const zoneTitleEl = document.getElementById("zone-title");
  const btnZoom = document.getElementById("btn-zoom");
  const btnDebug = document.getElementById("btn-debug");
  const btnInteract = document.getElementById("btn-interact");
  const btnSave = document.getElementById("btn-save");
  const btnMute = document.getElementById("btn-mute");
  const dialogueBox = document.getElementById("dialogue-box");
  const dialogueSpeaker = document.getElementById("dialogue-speaker");
  const dialogueText = document.getElementById("dialogue-text");
  const saveModal = document.getElementById("save-modal");
  const saveCodeBox = document.getElementById("save-code-box");
  const saveStatus = document.getElementById("save-status");
  const updateBanner = document.getElementById("update-banner");
  if (updateBanner) updateBanner.addEventListener("click", () => location.reload());

  // 1. Load Zone Assets & Dialogue Data
  const zoneBase = `./assets/zones/${INITIAL_ZONE_ID}`;
  const [zoneMeta, baseImg, depthImg, dialogues] = await Promise.all([
    fetch(`${zoneBase}/zone_meta.json`).then((r) => r.json()),
    loadImage(`${zoneBase}/base.png`),
    loadImage(`${zoneBase}/depth16.png`),
    fetch("./data/dialogue/z1_sandbox.json").then((r) => r.json()),
  ]);

  zoneTitleEl.textContent = zoneMeta.displayName;
  const camera = new IsoCamera25D(zoneMeta);
  const physics = new WorldPhysics(zoneMeta);
  const renderer = new Renderer25D();
  renderer.loadZone(zoneMeta, baseImg, depthImg);

  const companionAI = new CompanionAI(0.20);
  const fsm = new GameStateMachine(GAME_MODES.EXPLORE);
  const audio = new AudioBus();
  const jusseliaSprites = buildJusseliaSpriteSet();
  const spencerSprites = buildSpencerSpriteSet();

  let saveState = await loadSave(zoneMeta, physics);

  const player = {
    u: saveState.party.jusselia.u,
    v: saveState.party.jusselia.v,
    z: physics.getElevation(saveState.party.jusselia.u, saveState.party.jusselia.v),
    facing: saveState.party.jusselia.facing || "ne",
    speed: 2.6, // meters/sec in World Space
    radius: 0.28,
    path: [],
    pendingInteractable: null,
    animT: 0,
    moving: false,
  };

  const spencer = {
    u: saveState.party.spencer.u,
    v: saveState.party.spencer.v,
    z: physics.getElevation(saveState.party.spencer.u, saveState.party.spencer.v),
    facing: saveState.party.spencer.facing || "ne",
    animT: 0,
    moving: false,
  };
  companionAI.reset(player.u, player.v, player.z);

  const keys = new Set();
  let activeDialogue = null;
  let saveTimer = 0;

  fsm.onChange(() => {
    keys.clear();
    player.path = [];
    player.pendingInteractable = null;
  });

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    camera.snapToTarget(player.u, player.v, player.z, window.innerWidth, window.innerHeight, dpr);
    btnZoom.textContent = camera.getZoomLabel();
  }
  window.addEventListener("resize", resize);
  resize();

  function unlockOnce() {
    audio.unlock();
    requestDurableStorage();
  }

  function applyEffects(effects = []) {
    let changed = false;
    for (const eff of effects) {
      if (eff.setFlag) {
        saveState.flags[eff.setFlag.key] = eff.setFlag.value;
        changed = true;
      }
      if (eff.addClue && !saveState.clues.includes(eff.addClue)) {
        saveState.clues.push(eff.addClue);
        changed = true;
      }
    }
    if (changed) persistNow();
  }

  function openDialogueById(id) {
    const dlg = dialogues[id];
    if (!dlg || !dlg.nodes?.length) return;
    activeDialogue = { nodes: dlg.nodes, index: 0 };
    fsm.setMode(GAME_MODES.DIALOGUE);
    renderDialogueNode();
    audio.playBlip(540, 0.05);
  }

  function renderDialogueNode() {
    const node = activeDialogue.nodes[activeDialogue.index];
    dialogueSpeaker.textContent = node.speaker;
    dialogueText.textContent = node.text;
    dialogueBox.hidden = false;
    if (node.effects) applyEffects(node.effects);
  }

  function advanceDialogue() {
    if (!activeDialogue) return;
    activeDialogue.index++;
    if (activeDialogue.index >= activeDialogue.nodes.length) {
      activeDialogue = null;
      dialogueBox.hidden = true;
      fsm.setMode(GAME_MODES.EXPLORE);
    } else {
      renderDialogueNode();
      audio.playBlip(600, 0.04);
    }
  }

  function handleAction() {
    unlockOnce();
    if (fsm.is(GAME_MODES.DIALOGUE)) {
      advanceDialogue();
      return;
    }
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    for (const item of zoneMeta.interactables) {
      if (Math.hypot(player.u - item.u, player.v - item.v) <= item.radiusMeters) {
        openDialogueById(item.dialogueId);
        return;
      }
    }
  }

  async function persistNow() {
    saveState.zoneId = zoneMeta.zoneId;
    saveState.party.jusselia.u = Number(player.u.toFixed(3));
    saveState.party.jusselia.v = Number(player.v.toFixed(3));
    saveState.party.jusselia.z = Number(player.z.toFixed(3));
    saveState.party.jusselia.facing = player.facing;
    saveState.party.spencer.u = Number(spencer.u.toFixed(3));
    saveState.party.spencer.v = Number(spencer.v.toFixed(3));
    saveState.party.spencer.z = Number(spencer.z.toFixed(3));
    saveState.party.spencer.facing = spencer.facing;
    saveState = await writeSave(saveState);
  }

  function syncActorsFromSave() {
    player.u = saveState.party.jusselia.u;
    player.v = saveState.party.jusselia.v;
    player.z = physics.getElevation(player.u, player.v);
    player.facing = saveState.party.jusselia.facing || "ne";
    player.path = [];
    spencer.u = saveState.party.spencer.u;
    spencer.v = saveState.party.spencer.v;
    spencer.z = physics.getElevation(spencer.u, spencer.v);
    spencer.facing = saveState.party.spencer.facing || "ne";
    companionAI.reset(player.u, player.v, player.z);
  }

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    unlockOnce();
    const k = e.key.toLowerCase();
    if (k === "escape" && fsm.is(GAME_MODES.SAVE_MODAL)) {
      saveModal.hidden = true;
      fsm.setMode(GAME_MODES.EXPLORE);
      return;
    }
    if (fsm.is(GAME_MODES.SAVE_MODAL)) return;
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

  // Touch & Mouse Tap-to-Walk / Tap-to-Inspect (auto-walks to interactable approach point!)
  canvas.addEventListener("pointerdown", (e) => {
    unlockOnce();
    if (fsm.is(GAME_MODES.DIALOGUE)) {
      advanceDialogue();
      return;
    }
    if (!fsm.is(GAME_MODES.EXPLORE)) return;

    const rect = canvas.getBoundingClientRect();
    const { sx, sy } = camera.screenToScene(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);

    // Check if tapped directly on an interactable
    for (const item of zoneMeta.interactables) {
      const ip = camera.worldToScene(item.u, item.v, physics.getElevation(item.approachU, item.approachV) + 0.5);
      if (Math.hypot(sx - ip.sx, sy - ip.sy) <= 26) {
        if (Math.hypot(player.u - item.u, player.v - item.v) <= item.radiusMeters) {
          openDialogueById(item.dialogueId);
          return;
        }
        player.path = physics.findPath(player.u, player.v, item.approachU, item.approachV, player.radius);
        player.pendingInteractable = item;
        return;
      }
    }

    const worldPt = camera.sceneToWorldRay(sx, sy, physics);
    player.pendingInteractable = null;
    player.path = physics.findPath(player.u, player.v, worldPt.u, worldPt.v, player.radius);
  });

  dialogueBox.addEventListener("pointerdown", () => advanceDialogue());

  // HUD Buttons
  const DEBUG_LABELS = ["Live", "Nav", "Depth"];
  function cycleDebug() {
    renderer.debugMode = (renderer.debugMode + 1) % DEBUG_LABELS.length;
    btnDebug.textContent = `${DEBUG_LABELS[renderer.debugMode]}`;
    btnDebug.classList.toggle("active", renderer.debugMode !== 0);
  }
  btnZoom.addEventListener("click", () => {
    camera.cycleZoom();
    camera.snapToTarget(player.u, player.v, player.z, window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
    btnZoom.textContent = camera.getZoomLabel();
  });
  btnDebug.addEventListener("click", cycleDebug);
  btnInteract.addEventListener("click", handleAction);
  btnMute.addEventListener("click", () => {
    unlockOnce();
    const muted = audio.toggleMute();
    btnMute.textContent = muted ? "Muted" : "Sound";
  });

  // Save Modal
  btnSave.addEventListener("click", async () => {
    unlockOnce();
    await persistNow();
    saveCodeBox.value = exportSaveCode(saveState);
    saveStatus.textContent = "Auto-saved to IndexedDB + localStorage.";
    saveModal.hidden = false;
    fsm.setMode(GAME_MODES.SAVE_MODAL);
  });
  document.getElementById("btn-close-modal").addEventListener("click", () => {
    saveModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  });
  document.getElementById("btn-export-copy").addEventListener("click", async () => {
    await persistNow();
    const code = exportSaveCode(saveState);
    saveCodeBox.value = code;
    try {
      await navigator.clipboard.writeText(code);
      saveStatus.textContent = "Copied compact Save Code!";
    } catch {
      saveCodeBox.select();
      saveStatus.textContent = "Selected Save Code — copy to save.";
    }
  });
  document.getElementById("btn-export-file").addEventListener("click", async () => {
    await persistNow();
    const blob = new Blob([exportSaveJson(saveState)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "travers-park-save.json";
    a.click();
    URL.revokeObjectURL(url);
    saveStatus.textContent = "Downloaded travers-park-save.json!";
  });
  document.getElementById("btn-import-code").addEventListener("click", async () => {
    try {
      saveState = await importSaveInput(saveCodeBox.value, zoneMeta, physics);
      syncActorsFromSave();
      saveStatus.textContent = "Save imported and verified!";
    } catch (err) {
      saveStatus.textContent = `Import failed: ${err.message}`;
    }
  });
  document.getElementById("btn-reset-save").addEventListener("click", async () => {
    saveState = await resetSave(zoneMeta);
    syncActorsFromSave();
    saveCodeBox.value = exportSaveCode(saveState);
    saveStatus.textContent = "Save reset to starting position.";
  });

  // Fixed 1/60s Simulation Step (ARCHITECTURE.md §8)
  function stepSimulation(dt) {
    if (!fsm.is(GAME_MODES.EXPLORE)) {
      player.moving = false;
      spencer.moving = false;
      return;
    }

    // Screen-relative WASD/Arrows mapped directly to World (du, dv)
    let sxIn = 0, syIn = 0;
    if (keys.has("w") || keys.has("arrowup")) syIn -= 1;
    if (keys.has("s") || keys.has("arrowdown")) syIn += 1;
    if (keys.has("a") || keys.has("arrowleft")) sxIn -= 1;
    if (keys.has("d") || keys.has("arrowright")) sxIn += 1;

    if (sxIn !== 0 || syIn !== 0) {
      player.path = [];
      player.pendingInteractable = null;
      // W -> (-1,-1), S -> (+1,+1), A -> (-1,+1), D -> (+1,-1)
      const duRaw = syIn + sxIn;
      const dvRaw = syIn - sxIn;
      const len = Math.hypot(duRaw, dvRaw) || 1;
      const du = (duRaw / len) * player.speed * dt;
      const dv = (dvRaw / len) * player.speed * dt;
      const res = physics.moveCapsule(player.u, player.v, du, dv, player.radius);
      player.u = res.u;
      player.v = res.v;
      player.z = res.z;
      player.moving = res.moved;
      player.facing = vectorToIsoFacing(duRaw, dvRaw);
    } else if (player.path.length > 0) {
      const wp = player.path[0];
      const vu = wp.u - player.u;
      const vv = wp.v - player.v;
      const dist = Math.hypot(vu, vv);
      if (dist < 0.12) {
        player.path.shift();
        player.moving = player.path.length > 0;
        if (player.path.length === 0 && player.pendingInteractable) {
          const item = player.pendingInteractable;
          player.pendingInteractable = null;
          if (Math.hypot(player.u - item.u, player.v - item.v) <= item.radiusMeters) {
            openDialogueById(item.dialogueId);
          }
        }
      } else {
        const step = Math.min(dist, player.speed * dt);
        const res = physics.moveCapsule(player.u, player.v, (vu / dist) * step, (vv / dist) * step, player.radius);
        player.u = res.u;
        player.v = res.v;
        player.z = res.z;
        player.moving = res.moved;
        player.facing = vectorToIsoFacing(vu, vv);
        if (!res.moved) player.path = [];
      }
    } else {
      player.moving = false;
    }

    if (player.moving) player.animT += dt;
    companionAI.update(spencer, player, physics, dt);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    camera.follow(player.u, player.v, player.z, window.innerWidth, window.innerHeight, dt, dpr);

    saveTimer += dt;
    if (saveTimer >= 3.0) {
      saveTimer = 0;
      persistNow();
    }

    telemetryLine.textContent =
      `World (${player.u.toFixed(1)}m, ${player.v.toFixed(1)}m, z=${player.z.toFixed(2)}m) · Clues: ${saveState.clues.length}`;
  }

  function renderFrame() {
    const tapTarget = player.path.length > 0
      ? {
          u: player.path[player.path.length - 1].u,
          v: player.path[player.path.length - 1].v,
          z: physics.getElevation(player.path[player.path.length - 1].u, player.path[player.path.length - 1].v),
        }
      : null;

    const actors = [
      {
        u: player.u, v: player.v, z: player.z,
        shadowRx: 6, shadowRy: 3,
        spriteFrame: jusseliaSprites.getFrame(player.facing, player.animT, player.moving),
      },
      {
        u: spencer.u, v: spencer.v, z: spencer.z,
        shadowRx: 5, shadowRy: 2,
        spriteFrame: spencerSprites.getFrame(spencer.facing, spencer.animT, spencer.moving),
      },
    ];

    renderer.render(
      ctx, window.innerWidth, window.innerHeight,
      camera, actors, tapTarget, physics,
      saveState.clock.phase
    );
  }

  // Expose deterministic QA harness for tests/run_qa.mjs
  window.__TPC_QA__ = {
    zoneMeta, camera, physics, renderer, companionAI, fsm, player, spencer,
    getSave: () => saveState,
    persistNow,
    exportSaveJson: () => exportSaveJson(saveState),
    exportSaveCode: () => exportSaveCode(saveState),
    importSaveInput: async (txt) => {
      saveState = await importSaveInput(txt, zoneMeta, physics);
      syncActorsFromSave();
      return saveState;
    },
    setKeys: (arr) => { keys.clear(); for (const k of arr) keys.add(k); },
    stepFixed: (frames) => {
      for (let i = 0; i < frames; i++) stepSimulation(FIXED_DT);
      renderFrame();
    },
    teleportForVisualQA: (u, v) => {
      player.u = u; player.v = v; player.z = physics.getElevation(u, v);
      camera.snapToTarget(player.u, player.v, player.z, window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
      renderFrame();
    },
    triggerInspect: handleAction,
    advanceDialogue,
  };

  // Fixed-timestep accumulator loop
  let lastNow = performance.now();
  let accumulator = 0;
  function rafLoop(now) {
    const frameDt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    accumulator += frameDt;
    while (accumulator >= FIXED_DT) {
      stepSimulation(FIXED_DT);
      accumulator -= FIXED_DT;
    }
    renderFrame();
    requestAnimationFrame(rafLoop);
  }
  requestAnimationFrame(rafLoop);
}

boot().catch((err) => {
  console.error("TPC boot failed:", err);
});
