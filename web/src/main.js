/**
 * Travers Park Chronicles — Multi-Zone Thin Bootstrapper (ARCHITECTURE.md §8 & §10)
 * Supports seamless Episode 1 zone transitions (Zone 1 Post Office <-> Zone 2 78th/77th St Tree Walk),
 * fixed 1/60s World-Space simulation, Resident Evil Redacted Document Inspector, Clue Notebook,
 * 8-dir 360° HD sprites, and explicit disposeZone() memory unloading for iPhone Safari RAM safety.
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
import { loadSpriteSheetSet } from "./engine/spriteFactory.js";

const INITIAL_ZONE_ID = "z1_post_office";
const VALID_ZONES = new Set(["z1_post_office", "z2_78th_77th_walk"]);
const FIXED_DT = 1 / 60;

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

function waitMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function boot() {
  const canvas = document.getElementById("viewport-canvas");
  const ctx = canvas.getContext("2d");
  const zoneFade = document.getElementById("zone-fade");
  const telemetryLine = document.getElementById("telemetry-line");
  const zoneTitleEl = document.getElementById("zone-title");
  const btnZoom = document.getElementById("btn-zoom");
  const btnClues = document.getElementById("btn-clues");
  const btnDebug = document.getElementById("btn-debug");
  const btnInteract = document.getElementById("btn-interact");
  const btnSave = document.getElementById("btn-save");
  const btnMute = document.getElementById("btn-mute");
  const dialogueBox = document.getElementById("dialogue-box");
  const dialogueSpeaker = document.getElementById("dialogue-speaker");
  const dialogueText = document.getElementById("dialogue-text");
  const docModal = document.getElementById("document-modal");
  const docTitle = document.getElementById("doc-modal-title");
  const docSubtitle = document.getElementById("doc-modal-subtitle");
  const docStatus = document.getElementById("doc-status");
  const docPaper = document.getElementById("doc-paper-content");
  const clueModal = document.getElementById("clue-modal");
  const clueList = document.getElementById("clue-list");
  const saveModal = document.getElementById("save-modal");
  const saveCodeBox = document.getElementById("save-code-box");
  const saveStatus = document.getElementById("save-status");
  const updateBanner = document.getElementById("update-banner");
  if (updateBanner) updateBanner.addEventListener("click", () => location.reload());

  // 1. Load persistent shared assets (documents + 8-dir HD character sprite sheets)
  const [
    documents,
    jusseliaImg, jusseliaMeta, spencerImg, spencerMeta,
  ] = await Promise.all([
    fetch("./data/documents/z1_redacted_records.json").then((r) => r.json()),
    loadImage("./assets/sprites/jusselia_iso8.png"),
    fetch("./assets/sprites/jusselia_iso8.json").then((r) => r.json()),
    loadImage("./assets/sprites/spencer_quad_iso8.png"),
    fetch("./assets/sprites/spencer_quad_iso8.json").then((r) => r.json()),
  ]);

  const renderer = new Renderer25D();
  const companionAI = new CompanionAI(0.20);
  const fsm = new GameStateMachine(GAME_MODES.EXPLORE);
  const audio = new AudioBus();
  const jusseliaSprites = loadSpriteSheetSet(jusseliaImg, jusseliaMeta);
  const spencerSprites = loadSpriteSheetSet(spencerImg, spencerMeta);

  let zoneMeta = null;
  let camera = null;
  let physics = null;
  let dialogues = {};
  let saveState = null;
  let activeExitBlockedId = null;

  const player = {
    u: 0, v: 0, z: 0, facing: "nw",
    speed: 2.6, radius: 0.28,
    path: [], pendingInteractable: null,
    animT: 0, moving: false,
  };
  const spencer = {
    u: 0, v: 0, z: 0, facing: "nw",
    animT: 0, moving: false,
  };

  const keys = new Set();
  let activeDialogue = null;
  let saveTimer = 0;

  fsm.onChange(() => {
    keys.clear();
    player.path = [];
    player.pendingInteractable = null;
  });

  function updateClueBadge() {
    if (!saveState) return;
    btnClues.textContent = `Clues (${saveState.clues.length})`;
  }

  async function fetchZoneBundle(zoneId) {
    const zoneBase = `./assets/zones/${zoneId}`;
    const [meta, baseImg, depthImg, dlgs] = await Promise.all([
      fetch(`${zoneBase}/zone_meta.json`).then((r) => r.json()),
      loadImage(`${zoneBase}/base.png`),
      loadImage(`${zoneBase}/depth16.png`),
      fetch(`./data/dialogue/${zoneId}.json`).then((r) => r.json()),
    ]);
    return { meta, baseImg, depthImg, dlgs };
  }

  function placeActorsAtSpawn(spawnId) {
    const sp = zoneMeta.spawns[spawnId] || zoneMeta.spawns.default;
    player.u = sp.u;
    player.v = sp.v;
    player.z = physics.getElevation(player.u, player.v);
    player.facing = sp.facing || "se";
    player.path = [];
    player.pendingInteractable = null;

    // Place Spencer cleanly on a valid adjacent cell behind Jusselia
    let su = sp.u + 0.55;
    let sv = sp.v + 0.25;
    if (!physics.canStandAt(su, sv, 0.20)) {
      const candidates = [
        [sp.u - 0.55, sp.v + 0.25],
        [sp.u + 0.25, sp.v + 0.55],
        [sp.u - 0.25, sp.v - 0.55],
        [sp.u, sp.v],
      ];
      for (const [cu, cv] of candidates) {
        if (physics.canStandAt(cu, cv, 0.20)) { su = cu; sv = cv; break; }
      }
    }
    spencer.u = su;
    spencer.v = sv;
    spencer.z = physics.getElevation(spencer.u, spencer.v);
    spencer.facing = player.facing;
    companionAI.reset(player.u, player.v, player.z);
  }

  async function loadZone(zoneId, spawnId = "default", { useFade = true, fromSave = false } = {}) {
    if (!VALID_ZONES.has(zoneId)) zoneId = INITIAL_ZONE_ID;
    fsm.setMode(GAME_MODES.TRANSITION);
    if (useFade && zoneFade) {
      zoneFade.style.opacity = "1";
      await waitMs(180);
    }

    // Explicit disposeZone() before loading next zone buffers (ARCHITECTURE.md §8)
    renderer.disposeZone();
    const { meta, baseImg, depthImg, dlgs } = await fetchZoneBundle(zoneId);
    zoneMeta = meta;
    dialogues = dlgs;
    camera = new IsoCamera25D(zoneMeta);
    physics = new WorldPhysics(zoneMeta);
    renderer.loadZone(zoneMeta, baseImg, depthImg);

    zoneTitleEl.textContent = zoneMeta.displayName;
    activeExitBlockedId = null;

    if (fromSave && saveState && saveState.zoneId === zoneMeta.zoneId) {
      player.u = saveState.party.jusselia.u;
      player.v = saveState.party.jusselia.v;
      if (!physics.canStandAt(player.u, player.v, player.radius)) {
        placeActorsAtSpawn("default");
      } else {
        player.z = physics.getElevation(player.u, player.v);
        player.facing = saveState.party.jusselia.facing || "nw";
        spencer.u = saveState.party.spencer.u;
        spencer.v = saveState.party.spencer.v;
        if (!physics.canStandAt(spencer.u, spencer.v, 0.20)) {
          spencer.u = player.u; spencer.v = player.v;
        }
        spencer.z = physics.getElevation(spencer.u, spencer.v);
        spencer.facing = saveState.party.spencer.facing || player.facing;
        companionAI.reset(player.u, player.v, player.z);
      }
    } else {
      placeActorsAtSpawn(spawnId);
    }

    if (saveState) {
      saveState.zoneId = zoneMeta.zoneId;
      saveState.clock.phase = zoneMeta.lighting?.preset || "sunny_morning";
    }

    resize();
    if (window.__TPC_QA__) {
      window.__TPC_QA__.zoneMeta = zoneMeta;
      window.__TPC_QA__.camera = camera;
      window.__TPC_QA__.physics = physics;
    }

    if (saveState && !fromSave) {
      await persistNow();
    }

    if (useFade && zoneFade) {
      await waitMs(40);
      zoneFade.style.opacity = "0";
    }
    fsm.setMode(GAME_MODES.EXPLORE);
    audio.playBlip(460, 0.06);
  }

  function resize() {
    if (!zoneMeta || !camera) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(window.innerWidth * dpr);
    canvas.height = Math.floor(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = zoneMeta.sceneW >= 1600;
    if (ctx.imageSmoothingEnabled) ctx.imageSmoothingQuality = "high";
    camera.snapToTarget(player.u, player.v, player.z, window.innerWidth, window.innerHeight, dpr);
    btnZoom.textContent = camera.getZoomLabel();
  }
  window.addEventListener("resize", resize);

  // Determine initial zone (URL ?zone=... override > saved zone > Zone 1)
  const urlParams = new URLSearchParams(window.location.search);
  const urlZone = urlParams.get("zone");
  const initialMetaRes = await fetch(`./assets/zones/${INITIAL_ZONE_ID}/zone_meta.json`).then((r) => r.json());
  const tempPhys = new WorldPhysics(initialMetaRes);
  saveState = await loadSave(initialMetaRes, tempPhys);
  if (!VALID_ZONES.has(saveState.zoneId)) {
    saveState = await resetSave(initialMetaRes);
  }
  updateClueBadge();

  if (urlZone && VALID_ZONES.has(urlZone)) {
    await loadZone(urlZone, "default", { useFade: false, fromSave: false });
  } else {
    await loadZone(saveState.zoneId, "default", { useFade: false, fromSave: true });
  }

  function unlockOnce() {
    audio.unlock();
    requestDurableStorage();
  }

  function applyEffects(effects = []) {
    let changed = false;
    let docToOpen = null;
    for (const eff of effects) {
      if (eff.setFlag) {
        saveState.flags[eff.setFlag.key] = eff.setFlag.value;
        changed = true;
      }
      if (eff.addClue && !saveState.clues.includes(eff.addClue)) {
        saveState.clues.push(eff.addClue);
        changed = true;
      }
      if (eff.openDocument) {
        docToOpen = eff.openDocument;
      }
    }
    if (changed) {
      updateClueBadge();
      persistNow();
    }
    return docToOpen;
  }

  function openDocumentById(docId) {
    const doc = documents[docId];
    if (!doc) return;
    docTitle.textContent = doc.title;
    docSubtitle.textContent = doc.subtitle || "";
    docStatus.textContent = "";
    docPaper.innerHTML = "";

    const agency = document.createElement("div");
    agency.className = "doc-agency";
    agency.textContent = doc.agencyHeader;
    docPaper.appendChild(agency);

    const titleEl = document.createElement("div");
    titleEl.className = "doc-title";
    titleEl.textContent = doc.title;
    docPaper.appendChild(titleEl);

    for (const line of doc.lines) {
      if (line.clueId) {
        const btn = document.createElement("button");
        btn.className = "doc-line clue-btn" + (saveState.clues.includes(line.clueId) ? " logged" : "");
        btn.textContent = line.text;
        btn.addEventListener("click", () => {
          unlockOnce();
          const effs = [{ addClue: line.clueId }];
          if (line.setsFlag) effs.push({ setFlag: { key: line.setsFlag, value: true } });
          applyEffects(effs);
          btn.classList.add("logged");
          docStatus.textContent = `Logged to Clue Notebook: ${line.clueId}`;
          audio.playBlip(720, 0.07);
        });
        docPaper.appendChild(btn);
      } else {
        const div = document.createElement("div");
        div.className = "doc-line" + (line.redacted ? " redacted" : "");
        div.textContent = line.text;
        docPaper.appendChild(div);
      }
    }

    docModal.hidden = false;
    fsm.setMode(GAME_MODES.DOCUMENT_INSPECT);
  }

  function openClueNotebook() {
    clueList.innerHTML = "";
    if (saveState.clues.length === 0) {
      const li = document.createElement("li");
      li.className = "clue-item";
      li.textContent = "No clues logged yet. Inspect the parcel on the Post Office counter!";
      clueList.appendChild(li);
    } else {
      for (const c of saveState.clues) {
        const li = document.createElement("li");
        li.className = "clue-item";
        li.textContent = c;
        clueList.appendChild(li);
      }
    }
    clueModal.hidden = false;
    fsm.setMode(GAME_MODES.INVENTORY);
  }

  function openDialogueById(id) {
    const dlg = dialogues[id];
    if (!dlg || !dlg.nodes?.length) return;
    activeDialogue = { nodes: dlg.nodes, index: 0, pendingDoc: null };
    fsm.setMode(GAME_MODES.DIALOGUE);
    renderDialogueNode();
    audio.playBlip(540, 0.05);
  }

  function renderDialogueNode() {
    const node = activeDialogue.nodes[activeDialogue.index];
    dialogueSpeaker.textContent = node.speaker;
    dialogueText.textContent = node.text;
    dialogueBox.hidden = false;
    if (node.effects) {
      const docId = applyEffects(node.effects);
      if (docId) activeDialogue.pendingDoc = docId;
    }
  }

  function advanceDialogue() {
    if (!activeDialogue) return;
    activeDialogue.index++;
    if (activeDialogue.index >= activeDialogue.nodes.length) {
      const docToOpen = activeDialogue.pendingDoc;
      activeDialogue = null;
      dialogueBox.hidden = true;
      if (docToOpen) {
        openDocumentById(docToOpen);
      } else {
        fsm.setMode(GAME_MODES.EXPLORE);
      }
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
    let closest = null;
    let bestD = Infinity;
    for (const item of zoneMeta.interactables) {
      const d = Math.hypot(player.u - item.u, player.v - item.v);
      if (d <= item.radiusMeters && d < bestD) {
        bestD = d;
        closest = item;
      }
    }
    if (closest) {
      openDialogueById(closest.dialogueId);
    }
  }

  async function persistNow() {
    if (!zoneMeta || !saveState) return;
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

  async function syncActorsFromSave() {
    if (saveState.zoneId !== zoneMeta.zoneId && VALID_ZONES.has(saveState.zoneId)) {
      await loadZone(saveState.zoneId, "default", { useFade: false, fromSave: true });
    } else {
      player.u = saveState.party.jusselia.u;
      player.v = saveState.party.jusselia.v;
      player.z = physics.getElevation(player.u, player.v);
      player.facing = saveState.party.jusselia.facing || "nw";
      player.path = [];
      spencer.u = saveState.party.spencer.u;
      spencer.v = saveState.party.spencer.v;
      spencer.z = physics.getElevation(spencer.u, spencer.v);
      spencer.facing = saveState.party.spencer.facing || "nw";
      companionAI.reset(player.u, player.v, player.z);
    }
    updateClueBadge();
  }

  function checkExitTriggers() {
    if (!zoneMeta || !fsm.is(GAME_MODES.EXPLORE)) return;
    let insideAny = null;
    for (const ex of zoneMeta.exits || []) {
      const [u0, v0, u1, v1] = ex.boundsUV;
      if (player.u >= u0 && player.u <= u1 && player.v >= v0 && player.v <= v1) {
        insideAny = ex;
        break;
      }
    }
    if (!insideAny) {
      activeExitBlockedId = null;
      return;
    }
    const unlocked = !insideAny.requiresFlag || Boolean(saveState.flags[insideAny.requiresFlag]);
    if (unlocked && VALID_ZONES.has(insideAny.targetZone)) {
      loadZone(insideAny.targetZone, insideAny.targetSpawnId || "default", { useFade: true, fromSave: false });
      return;
    }
    if (activeExitBlockedId !== insideAny.id && insideAny.lockedDialogueId) {
      activeExitBlockedId = insideAny.id;
      openDialogueById(insideAny.lockedDialogueId);
    }
  }

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    unlockOnce();
    const k = e.key.toLowerCase();
    if (k === "escape") {
      if (!saveModal.hidden) { saveModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
      if (!docModal.hidden) { docModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
      if (!clueModal.hidden) { clueModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
    }
    if (fsm.is(GAME_MODES.SAVE_MODAL) || fsm.is(GAME_MODES.DOCUMENT_INSPECT) || fsm.is(GAME_MODES.INVENTORY) || fsm.is(GAME_MODES.TRANSITION)) return;
    if (k === "i" || k === "tab") {
      e.preventDefault();
      openClueNotebook();
      return;
    }
    if (k === "l") { cycleDebug(); return; }
    if (k === "e" || k === " " || k === "enter") {
      e.preventDefault();
      handleAction();
      return;
    }
    keys.add(k);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  // Touch & Mouse Tap-to-Walk / Tap-to-Inspect
  canvas.addEventListener("pointerdown", (e) => {
    unlockOnce();
    if (fsm.is(GAME_MODES.DIALOGUE)) { advanceDialogue(); return; }
    if (!fsm.is(GAME_MODES.EXPLORE)) return;

    const rect = canvas.getBoundingClientRect();
    const { sx, sy } = camera.screenToScene(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);

    for (const item of zoneMeta.interactables) {
      const ip = camera.worldToScene(item.u, item.v, physics.getElevation(item.approachU, item.approachV) + 0.6);
      if (Math.hypot(sx - ip.sx, sy - ip.sy) <= (zoneMeta.sceneW >= 1600 ? 84 : zoneMeta.sceneW >= 1000 ? 56 : 28)) {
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
  document.getElementById("btn-close-doc").addEventListener("click", () => {
    docModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  });
  document.getElementById("btn-close-clues").addEventListener("click", () => {
    clueModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  });

  // HUD Buttons
  const DEBUG_LABELS = ["Live", "Nav", "Depth"];
  function cycleDebug() {
    renderer.debugMode = (renderer.debugMode + 1) % DEBUG_LABELS.length;
    btnDebug.textContent = DEBUG_LABELS[renderer.debugMode];
    btnDebug.classList.toggle("active", renderer.debugMode !== 0);
  }
  btnZoom.addEventListener("click", () => {
    camera.cycleZoom();
    camera.snapToTarget(player.u, player.v, player.z, window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
    btnZoom.textContent = camera.getZoomLabel();
  });
  btnClues.addEventListener("click", () => { unlockOnce(); openClueNotebook(); });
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
      await syncActorsFromSave();
      saveStatus.textContent = "Save imported and verified!";
    } catch (err) {
      saveStatus.textContent = `Import failed: ${err.message}`;
    }
  });
  document.getElementById("btn-reset-save").addEventListener("click", async () => {
    await loadZone(INITIAL_ZONE_ID, "default", { useFade: false, fromSave: false });
    saveState = await resetSave(zoneMeta);
    await syncActorsFromSave();
    saveCodeBox.value = exportSaveCode(saveState);
    saveStatus.textContent = "Save reset to Zone 1 starting position.";
  });

  // Fixed 1/60s Simulation Step
  function stepSimulation(dt) {
    if (!zoneMeta || !fsm.is(GAME_MODES.EXPLORE)) {
      player.moving = false;
      spencer.moving = false;
      return;
    }

    let sxIn = 0, syIn = 0;
    if (keys.has("w") || keys.has("arrowup")) syIn -= 1;
    if (keys.has("s") || keys.has("arrowdown")) syIn += 1;
    if (keys.has("a") || keys.has("arrowleft")) sxIn -= 1;
    if (keys.has("d") || keys.has("arrowright")) sxIn += 1;

    if (sxIn !== 0 || syIn !== 0) {
      player.path = [];
      player.pendingInteractable = null;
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
    checkExitTriggers();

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
    if (!zoneMeta || !camera) return;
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
        shadowRx: zoneMeta.sceneW >= 1600 ? 18 : zoneMeta.sceneW >= 1000 ? 12 : 6,
        shadowRy: zoneMeta.sceneW >= 1600 ? 9 : zoneMeta.sceneW >= 1000 ? 6 : 3,
        spriteFrame: jusseliaSprites.getFrame(player.facing, player.animT, player.moving),
      },
      {
        u: spencer.u, v: spencer.v, z: spencer.z,
        shadowRx: zoneMeta.sceneW >= 1600 ? 15 : zoneMeta.sceneW >= 1000 ? 10 : 5,
        shadowRy: zoneMeta.sceneW >= 1600 ? 6 : zoneMeta.sceneW >= 1000 ? 4 : 2,
        spriteFrame: spencerSprites.getFrame(spencer.facing, spencer.animT, spencer.moving),
      },
    ];

    renderer.render(
      ctx, window.innerWidth, window.innerHeight,
      camera, actors, tapTarget, physics,
      saveState.clock.phase
    );
  }

  window.__TPC_QA__ = {
    zoneMeta, camera, physics, renderer, companionAI, fsm, player, spencer,
    loadZone,
    getSave: () => saveState,
    persistNow,
    exportSaveJson: () => exportSaveJson(saveState),
    exportSaveCode: () => exportSaveCode(saveState),
    importSaveInput: async (txt) => {
      saveState = await importSaveInput(txt, zoneMeta, physics);
      await syncActorsFromSave();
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
