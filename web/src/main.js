/**
 * Travers Park Chronicles — Multi-Zone Thin Bootstrapper (ARCHITECTURE.md §8 & §10)
 * Supports seamless Episode 1 zone transitions (Zone 1 Post Office <-> Zone 2 78th/77th St Tree Walk),
 * fixed 1/60s World-Space simulation, Resident Evil Redacted Document Inspector, Clue Notebook,
 * 8-dir 360° HD sprites, and explicit disposeZone() memory unloading for iPhone Safari RAM safety.
 */
import { StreetUI } from "./engine/streetUI.js";
import { StreetLife } from "./engine/streetLife.js";
import { IsoCamera25D } from "./engine/isoCamera.js";
import { WorldPhysics } from "./engine/worldPhysics.js";
import { CompanionAI, vectorToIsoFacing } from "./engine/companionAI.js";
import { Renderer25D } from "./engine/renderer25d.js";
import { GAME_MODES, GameStateMachine } from "./engine/stateMachine.js";
import {
  useReviewSlot, createDefaultSave, loadSave, writeSave, exportSaveJson, exportSaveCode,
  parseSaveInput, validateAndSanitizeSave, requestDurableStorage
} from "./engine/saveSystem.js";
import { AudioBus } from "./engine/audioBus.js";
import { loadSpriteSheetSet } from "./engine/spriteFactory.js";

const FIXED_DT = 1 / 60;
const TOUCH_DRAG_THRESHOLD = 12;
const TAP_FEEDBACK_MS = 450;
const MOVEMENT_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"]);

async function registerUpdates(persist, showNotice) {
  const worker = navigator.serviceWorker;
  if (!worker) return;
  const banner = document.getElementById("update-banner");
  let controlled = Boolean(worker.controller);
  worker.addEventListener("controllerchange", () => {
    if (controlled) location.reload();
    controlled = Boolean(worker.controller);
  });
  const registration = await worker.register("./sw.js");
  function showUpdate() {
    banner.hidden = !registration.waiting;
  }
  showUpdate();
  registration.addEventListener("updatefound", () => {
    registration.installing?.addEventListener("statechange", showUpdate);
  });
  banner.addEventListener("click", async () => {
    try {
      await persist();
      registration.waiting?.postMessage("ACTIVATE_RELEASE");
    } catch {
      showNotice("Progress could not be saved before updating.");
    }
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

async function fetchAsset(path) {
  const response = await fetch(path, { signal: AbortSignal.timeout?.(30_000) });
  if (!response.ok) throw new Error(`Could not load ${path}`);
  return response;
}

async function readJson(path) {
  return (await fetchAsset(path)).json();
}

async function loadPlate(blob) {
  const url = URL.createObjectURL(blob);
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const urlParams = new URLSearchParams(location.search);
const qaEnabled = urlParams.has("qa") && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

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
  const mapModal = document.getElementById("map-modal");
  const btnDebug = document.getElementById("btn-debug");
  btnDebug.hidden = !qaEnabled;
  const btnInteract = document.getElementById("btn-interact");
  const btnSave = document.getElementById("btn-save");
  const btnMute = document.getElementById("btn-mute");
  const touchHint = document.getElementById("touch-hint");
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
  const notice = document.getElementById("game-notice");
  function showNotice(message) {
    notice.textContent = message;
    notice.hidden = !message;
  }
  const episode = await readJson("./data/episode.json");
  const requested = urlParams.get("review");
  const review = requested && Object.hasOwn(episode.reviews || {}, requested) && episode.reviews[requested];
  if (review) useReviewSlot(episode.reviewSlots?.[requested] || review);
  const validZones = new Set(review ? [review] : episode.zones);
  const initialZone = review || episode.startZone;
  const guide = document.getElementById("btn-guide");
  const mapButton = document.getElementById("btn-map");
  let street = null, streetUI = null;
  let destination = 0;
  const previewExits = new Set(episode.previewExits);

  // 1. Load persistent shared assets (documents + 8-dir HD character sprite sheets)
  const [
    documents,
    jusseliaImg, jusseliaMeta, spencerImg, spencerMeta,
  ] = await Promise.all([
    Promise.all(episode.documents.map((id) => readJson(`./data/documents/${id}.json`)))
      .then((bundles) => Object.assign({}, ...bundles)),
    fetchAsset("./assets/sprites/jusselia_iso8.png").then((r) => r.blob()).then(loadPlate),
    readJson("./assets/sprites/jusselia_iso8.json"),
    fetchAsset("./assets/sprites/spencer_quad_iso8.png").then((r) => r.blob()).then(loadPlate),
    readJson("./assets/sprites/spencer_quad_iso8.json"),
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
  let activeBundle = null;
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
  let viewW = 0, viewH = 0, dpr = 1;
  let touch = null;
  let tapFeedback = null;

  fsm.onChange(() => {
    document.body.classList.toggle("paused", !fsm.is(GAME_MODES.EXPLORE));
    keys.clear();
    player.path = [];
    player.pendingInteractable = null;
    touch = null;
    tapFeedback = null;
    touchHint.hidden = !fsm.is(GAME_MODES.EXPLORE);
  });

  function updateClueBadge() {
    if (!saveState) return;
    btnClues.textContent = street ? "Clues" : `Clues (${saveState.clues.length})`;
    streetUI?.refresh();
  }

  async function fetchZoneBundle(zoneId) {
    const zoneBase = `./assets/zones/${zoneId}`;
    const [meta, baseImg, depthImg, dlgs] = await Promise.all([
      readJson(`${zoneBase}/zone_meta.json`),
      fetchAsset(`${zoneBase}/base.png`).then((r) => r.blob()),
      fetchAsset(`${zoneBase}/depth16.png`).then((r) => r.blob()),
      readJson(`./data/dialogue/${zoneId}.json`),
    ]);
    if (meta.zoneId !== zoneId) throw new Error("Zone metadata does not match the requested zone");
    const signImg = meta.signLayer ? await fetchAsset(`${zoneBase}/${meta.signLayer.file}`).then((r) => r.blob()) : null;
    const npc = meta.street ? await readJson(`./data/npcs/${meta.street.npc}.json`) : null;
    return { meta, baseImg, depthImg, signImg, dlgs, npc };
  }

  function stateAtSpawn(state, meta, nextPhysics, spawnId) {
    const sp = Object.hasOwn(meta.spawns, spawnId) && meta.spawns[spawnId];
    if (!sp || !nextPhysics.canStandAt(sp.u, sp.v, player.radius)) {
      throw new Error("Destination spawn is unavailable");
    }
    const companionSpawn = spawnId === "default" ? meta.spawns.spencer_default : null;
    const candidates = [
      companionSpawn,
      { u: sp.u + 0.55, v: sp.v + 0.25 },
      { u: sp.u - 0.55, v: sp.v + 0.25 },
      { u: sp.u + 0.25, v: sp.v + 0.55 },
      { u: sp.u - 0.25, v: sp.v - 0.55 },
      sp,
    ];
    const companion = candidates.find((p) => p && nextPhysics.canStandAt(p.u, p.v, 0.20));
    const facing = sp.facing || "se";
    return {
      ...state,
      zoneId: meta.zoneId,
      party: {
        jusselia: { ...state.party.jusselia, u: sp.u, v: sp.v, z: nextPhysics.getElevation(sp.u, sp.v), facing },
        spencer: {
          u: companion.u, v: companion.v,
          z: nextPhysics.getElevation(companion.u, companion.v),
          facing: companion.facing || facing,
        },
      },
    };
  }

  async function loadPlates(bundle) {
    await renderer.loadZoneBlobs(bundle.meta, bundle, window.createImageBitmap
      ? blob => createImageBitmap(blob) : loadPlate);
  }

  async function loadZone(zoneId, spawnId = "default", options = {}) {
    const { useFade = true, fromSave = false, imported = null, reset = false } = options;
    if (!validZones.has(zoneId)) throw new Error("This zone is unavailable");
    if (fsm.is(GAME_MODES.TRANSITION)) throw new Error("A zone is already loading");
    const previousMode = fsm.mode;
    const previousBundle = activeBundle;
    fsm.setMode(GAME_MODES.TRANSITION);
    showNotice("");
    let replacedPlates = false;
    try {
      if (useFade) {
        zoneFade.style.opacity = "1";
        await waitMs(180);
      }
      const nextBundle = previousBundle?.meta.zoneId === zoneId ? previousBundle : await fetchZoneBundle(zoneId);
      const { meta, dlgs } = nextBundle;
      const nextPhysics = new WorldPhysics(meta);
      const nextCamera = new IsoCamera25D(meta);
      let nextState = imported || fromSave
        ? validateAndSanitizeSave(imported || saveState, meta, nextPhysics, Boolean(imported))
        : stateAtSpawn(reset ? createDefaultSave(meta) : saveState, meta, nextPhysics, spawnId);

      const nextStreet = meta.street ? new StreetLife(meta, nextPhysics, nextBundle.npc,
        jusseliaImg, jusseliaMeta, nextState.clock.phase) : null;
      if (nextBundle !== previousBundle) {
        if (!previousBundle) telemetryLine.textContent = "Opening scene…";
        // Compressed plates are retained for recovery. Only one decoded zone is held by the renderer.
        renderer.disposeZone();
        replacedPlates = true;
        await loadPlates(nextBundle);
      }
      if (!fromSave) nextState = await writeSave(nextState);

      street = nextStreet;
      document.body.classList.toggle("street", !!street);
      guide.hidden = mapButton.hidden = !street;
      btnDebug.hidden = !!street || !qaEnabled;
      streetUI = null;
      zoneMeta = meta;
      activeBundle = nextBundle;
      dialogues = dlgs;
      camera = nextCamera;
      physics = nextPhysics;
      saveState = nextState;
      zoneTitleEl.textContent = meta.displayName;
      activeExitBlockedId = null;
      Object.assign(player, nextState.party.jusselia);
      Object.assign(spencer, nextState.party.spencer);
      if (street) {
        streetUI = new StreetUI(street, player, saveState.flags, approach, (point) => {
          closeMap();
          walkTo(point);
        });
        updateGuide();
      }
      companionAI.reset(player.u, player.v, player.z);
      if (window.__TPC_QA__) Object.assign(window.__TPC_QA__, { zoneMeta, camera, physics, street });
      updateClueBadge();
      resize();
      fsm.setMode(imported || reset ? previousMode : GAME_MODES.EXPLORE);
      audio.playBlip(460, 0.06);
    } catch (error) {
      if (replacedPlates && previousBundle) {
        renderer.disposeZone();
        await loadPlates(previousBundle);
      }
      throw error;
    } finally {
      if (useFade) zoneFade.style.opacity = "0";
      if (fsm.is(GAME_MODES.TRANSITION)) fsm.setMode(previousMode);
    }
  }

  function resize() {
    if (!zoneMeta || !camera) return;
    const rect = canvas.getBoundingClientRect();
    viewW = rect.width;
    viewH = rect.height;
    dpr = Math.min(window.devicePixelRatio || 1, zoneMeta.mobileAutoScale ? 3 : 2);
    const width = Math.floor(viewW * dpr);
    const height = Math.floor(viewH * dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    camera.snapToTarget(player.u, player.v, player.z, viewW, viewH, dpr);
    btnZoom.textContent = street ? "Zoom" : camera.getZoomLabel();
  }
  window.addEventListener("resize", resize);
  new ResizeObserver(resize).observe(canvas);

  // Determine initial zone (URL ?zone=... override > saved zone > Zone 1)
  const urlZone = qaEnabled ? urlParams.get("zone") : null;
  const initialMeta = await readJson(`./assets/zones/${initialZone}/zone_meta.json`);
  saveState = await loadSave(initialMeta, null, (zoneId) => validZones.has(zoneId));
  telemetryLine.textContent = "Downloading scene…";
  if (urlZone && validZones.has(urlZone)) {
    await loadZone(urlZone, "default", { useFade: false });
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
      const task = street?.data.objective;
      if (task && task.parts.every(key => saveState.flags[key])) {
        const lead = documents[task.document].lines.find(line => line.clueId);
        if (!saveState.clues.includes(lead.clueId)) {
          saveState.clues.push(lead.clueId);
          saveState.flags[lead.setsFlag] = true;
          activeDialogue.nodes.push(...dialogues[task.finish].nodes);
        }
      }
      updateClueBadge();
      autosave();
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

  function closeMap() {
    mapModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  }
  document.getElementById("close-map").addEventListener("click",closeMap);

  mapButton.addEventListener("click", () => {
    if (!street || !fsm.is(GAME_MODES.EXPLORE)) return;
    mapModal.querySelector("img").src = `./assets/zones/${zoneMeta.zoneId}/${street.data.plan}`;
    mapModal.hidden = false;
    streetUI.drawMap();
    fsm.setMode(GAME_MODES.INVENTORY);
    document.getElementById("close-map").focus();
  });

  function openClueNotebook() {
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    document.getElementById("btn-record").hidden = streetUI?.stage !== 3;
    clueList.innerHTML = "";
    if (saveState.clues.length === 0) {
      const li = document.createElement("li");
      li.className = "clue-item";
      li.textContent = street?.data.objective.empty || "No clues logged yet. Inspect the parcel on the Post Office counter!";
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

  document.getElementById("btn-record").addEventListener("click", () => {
    if (streetUI?.stage !== 3 || clueModal.hidden) return;
    clueModal.hidden = true;
    openDocumentById(street.data.objective.document);
    docSubtitle.textContent = "Address restored and saved in Clues.";
  });

  function openDialogueById(id) {
    const dlg = dialogues[id];
    if (!dlg || !dlg.nodes?.length) return;
    activeDialogue = { nodes: [...dlg.nodes], index: 0, pendingDoc: null, dismissOnMove: dlg.dismissOnMove === true };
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

  function closeDialogue() {
    activeDialogue = null;
    dialogueBox.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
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

  function interactionTargets() {
    const n = street?.neighbor;
    if (!street) return zoneMeta.interactables;
    const available = street.items.filter(item => !saveState.flags[item.hideFlag]);
    if (n) available.push(n);
    return available;
  }

  function inspect(item) {
    openDialogueById(item.repeatFlag && saveState.flags[item.repeatFlag] ? item.repeatDialogue : item.dialogueId);
  }

  function approach(hit) {
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    tapFeedback = null;
    if (streetUI) streetUI.until = 0;
    if (Math.hypot(player.u - hit.u, player.v - hit.v) <= hit.radiusMeters) {
      inspect(hit);
    } else {
      player.path = physics.findPath(player.u, player.v, hit.approachU ?? hit.u, hit.approachV ?? hit.v, player.radius);
      player.pendingInteractable = player.path.length ? hit : null;
      if (!player.path.length) streetUI?.blocked(hit);
    }
  }

  function walkTo(point, snapCells, target = camera.worldToScene(point.u,point.v,point.z)) {
    player.pendingInteractable = null;
    if (streetUI) {
      streetUI.until = 0;
      snapCells = 2;
    }
    player.path = physics.findPath(player.u, player.v, point.u, point.v, player.radius, snapCells);
    if (!player.path.length) streetUI?.blocked(point);
    tapFeedback = { ...target, blocked: !player.path.length, until: performance.now() + TAP_FEEDBACK_MS };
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
    for (const item of interactionTargets()) {
      const d = Math.hypot(player.u - item.u, player.v - item.v);
      if (d <= item.radiusMeters && d < bestD) {
        bestD = d;
        closest = item;
      }
    }
    if (closest) {
      inspect(closest);
    } else if (streetUI) {
      streetUI.message = "Get closer or tap a name to interact.";
      streetUI.until = performance.now() + 2100;
    }
  }

  async function persistNow() {
    if (!zoneMeta || !saveState || fsm.is(GAME_MODES.TRANSITION)) return;
    for (const [id, actor] of [["jusselia", player], ["spencer", spencer]]) {
      Object.assign(saveState.party[id], { u: actor.u, v: actor.v, z: actor.z, facing: actor.facing });
    }
    await writeSave(saveState);
  }

  function autosave() {
    persistNow().catch(() => showNotice("Progress could not be saved. Use Export to keep a copy."));
  }

  async function importSaveInput(text) {
    const imported = parseSaveInput(text);
    await loadZone(imported?.zoneId, "default", { useFade: false, imported });
    return saveState;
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
    if (unlocked && !previewExits.has(`${zoneMeta.zoneId}/${insideAny.id}`)) {
      if (activeExitBlockedId === insideAny.id) return;
      loadZone(insideAny.targetZone, insideAny.targetSpawnId).catch(() => {
        activeExitBlockedId = insideAny.id;
        showNotice("Could not open the next area. Step away from the exit and try again.");
      });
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
    if (fsm.is(GAME_MODES.TRANSITION)) return;
    if (fsm.is(GAME_MODES.DIALOGUE) && activeDialogue?.dismissOnMove && (MOVEMENT_KEYS.has(k) || k === "escape")) {
      closeDialogue();
      if (k === "escape") return;
      e.preventDefault();
    }
    if (k === "escape") {
      if (!mapModal.hidden) { closeMap(); return; }
      if (!saveModal.hidden) { saveModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
      if (!docModal.hidden) { docModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
      if (!clueModal.hidden) { clueModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
    }
    if (fsm.is(GAME_MODES.SAVE_MODAL) || fsm.is(GAME_MODES.DOCUMENT_INSPECT) || fsm.is(GAME_MODES.INVENTORY) || fsm.is(GAME_MODES.TRANSITION)) return;
    if (fsm.is(GAME_MODES.EXPLORE) && street && k === "m") {
      mapButton.click();
      return;
    }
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

  function handleTap(e) {
    if (!fsm.is(GAME_MODES.EXPLORE) && !fsm.is(GAME_MODES.DIALOGUE)) return;

    const rect = canvas.getBoundingClientRect();
    const { sx, sy } = camera.screenToScene(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    let hit = null;
    let nearest = Infinity;
    const defaultRadius = zoneMeta.sceneW >= 1600 ? 84 : zoneMeta.sceneW >= 1000 ? 56 : 28;
    for (const item of interactionTargets()) {
      const target = item.tapTarget
        || camera.worldToScene(item.u, item.v, (item.z ?? physics.getElevation(item.approachU, item.approachV)) + (item.marker ? 0 : 0.6));
      const distance = Math.hypot(sx - target.sx, sy - target.sy);
      const radius = item.tapTarget?.radiusPx ?? defaultRadius;
      const hitRadius = street ? 23 / camera.scale : e.pointerType === "touch" ? Math.min(radius, 24 / camera.scale) : radius;
      if (distance <= hitRadius && distance < nearest) {
        hit = item;
        nearest = distance;
      }
    }

    if (fsm.is(GAME_MODES.DIALOGUE)) {
      if (!activeDialogue?.dismissOnMove || hit) {
        advanceDialogue();
        return;
      }
      closeDialogue();
    }

    if (hit) return approach(hit);
    const point = camera.sceneToWorldRay(sx, sy, physics);
    walkTo(point, e.pointerType === "touch" ? 2 : undefined, {sx, sy});
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    unlockOnce();
    if (e.pointerType !== "touch") {
      handleTap(e);
      return;
    }
    if (touch || (!fsm.is(GAME_MODES.EXPLORE) && !fsm.is(GAME_MODES.DIALOGUE))) return;
    touch = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, dragging: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (touch?.id !== e.pointerId) return;
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    const distance = Math.hypot(dx, dy);
    if (!touch.dragging && distance < TOUCH_DRAG_THRESHOLD) return;
    if (!touch.dragging && fsm.is(GAME_MODES.DIALOGUE) && activeDialogue?.dismissOnMove) {
      const gesture = touch;
      closeDialogue();
      touch = gesture;
    }
    touch.dragging = true;
    const strength = Math.max(0, Math.min((distance - TOUCH_DRAG_THRESHOLD) / 22, 1));
    const scale = distance > 0 ? strength / distance : 0;
    touch.dx = dx * scale;
    touch.dy = dy * scale;
    player.path = [];
    player.pendingInteractable = null;
    tapFeedback = null;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (touch?.id !== e.pointerId) return;
    const { dragging, x, y } = touch;
    touch = null;
    if (!dragging && Math.hypot(e.clientX - x, e.clientY - y) < TOUCH_DRAG_THRESHOLD) handleTap(e);
  });
  canvas.addEventListener("pointercancel", (e) => {
    if (touch?.id === e.pointerId) touch = null;
  });
  window.addEventListener("blur", () => { touch = null; keys.clear(); });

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
    if (!qaEnabled) return;
    renderer.debugMode = (renderer.debugMode + 1) % DEBUG_LABELS.length;
    btnDebug.textContent = DEBUG_LABELS[renderer.debugMode];
    btnDebug.classList.toggle("active", renderer.debugMode !== 0);
  }
  btnZoom.addEventListener("click", () => {
    camera.cycleZoom();
    camera.snapToTarget(player.u, player.v, player.z, viewW, viewH, dpr);
    btnZoom.textContent = street ? "Zoom" : camera.getZoomLabel();
  });
  btnClues.addEventListener("click", () => {
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    openClueNotebook();
  });
  btnDebug.addEventListener("click", cycleDebug);
  function updateGuide() {
    destination = player.u < street.signal.anchors[1].u ? 1 : 0;
    const label = street.data.guide[destination].label;
    if (guide.textContent !== label) guide.textContent = label;
  }
  guide.addEventListener("click", () => {
    if (!mapModal.hidden) closeMap();
    if (!street || !fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    const goal = street.data.guide[destination];
    walkTo(goal);
  });
  btnInteract.addEventListener("click", handleAction);
  btnMute.addEventListener("click", () => {
    unlockOnce();
    const muted = audio.toggleMute();
    btnMute.textContent = muted ? "Muted" : "Sound";
  });

  // Save Modal
  btnSave.addEventListener("click", async () => {
    unlockOnce();
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    fsm.setMode(GAME_MODES.SAVE_MODAL);
    saveModal.hidden = false;
    await persistNow().then(
      () => { saveStatus.textContent = "Progress saved."; },
      () => { saveStatus.textContent = "Browser storage unavailable. Export a copy of your progress."; },
    );
    saveCodeBox.value = exportSaveCode(saveState);
  });
  document.getElementById("btn-close-modal").addEventListener("click", () => {
    if (!fsm.is(GAME_MODES.SAVE_MODAL)) return;
    saveModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  });
  document.getElementById("btn-export-copy").addEventListener("click", async () => {
    if (!fsm.is(GAME_MODES.SAVE_MODAL)) return;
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
    if (!fsm.is(GAME_MODES.SAVE_MODAL)) return;
    const blob = new Blob([exportSaveJson(saveState)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "travers-park-save.json";
    a.click();
    URL.revokeObjectURL(url);
    saveStatus.textContent = "Downloaded travers-park-save.json!";
  });
  async function importBackup(readBackup) {
    if (!fsm.is(GAME_MODES.SAVE_MODAL)) return;
    try {
      await importSaveInput(await readBackup());
      saveCodeBox.value = exportSaveCode(saveState);
      saveStatus.textContent = "Save imported.";
    } catch (error) {
      saveStatus.textContent = `Import failed: ${error.message}`;
    }
  }
  document.getElementById("btn-import-code").addEventListener("click", () => importBackup(() => saveCodeBox.value));
  const saveFile = document.getElementById("save-file");
  document.getElementById("btn-import-file").addEventListener("click", () => {
    if (fsm.is(GAME_MODES.SAVE_MODAL)) saveFile.click();
  });
  saveFile.addEventListener("change", () => {
    const [file] = saveFile.files;
    saveFile.value = "";
    if (file) importBackup(() => file.text());
  });
  document.getElementById("btn-reset-save").addEventListener("click", async () => {
    if (!fsm.is(GAME_MODES.SAVE_MODAL)) return;
    try {
      await loadZone(initialZone, "default", { useFade: false, reset: true });
      saveCodeBox.value = exportSaveCode(saveState);
      saveStatus.textContent = "Save reset to the starting position.";
    } catch (error) {
      saveStatus.textContent = `Reset failed: ${error.message}`;
    }
  });

  // Fixed 1/60s Simulation Step
  function stepSimulation(dt) {
    if (!zoneMeta || !fsm.is(GAME_MODES.EXPLORE)) {
      player.moving = false;
      spencer.moving = false;
      return;
    }

    street?.step(player,dt);
    let sxIn = 0, syIn = 0;
    if (keys.has("w") || keys.has("arrowup")) syIn -= 1;
    if (keys.has("s") || keys.has("arrowdown")) syIn += 1;
    if (keys.has("a") || keys.has("arrowleft")) sxIn -= 1;
    if (keys.has("d") || keys.has("arrowright")) sxIn += 1;
    const steering = touch?.dragging && sxIn === 0 && syIn === 0;
    if (steering) {
      sxIn = touch.dx;
      syIn = touch.dy;
    }

    if (sxIn !== 0 || syIn !== 0) {
      player.path = [];
      player.pendingInteractable = null;
      const vertical = steering ? syIn * camera.proj.tileW / camera.proj.tileH : syIn;
      const duRaw = vertical + sxIn;
      const dvRaw = vertical - sxIn;
      const len = Math.hypot(duRaw, dvRaw) || 1;
      const speed = player.speed * (steering ? Math.hypot(sxIn, syIn) : 1);
      const du = (duRaw / len) * speed * dt;
      const dv = (dvRaw / len) * speed * dt;
      const res = physics.moveCapsule(player.u, player.v, du, dv, player.radius);
      if (streetUI && Math.hypot(res.u-player.u-du, res.v-player.v-dv) > 0.005) {
        const lead = player.radius / Math.hypot(du,dv);
        streetUI.blocked({u:player.u+du*lead, v:player.v+dv*lead});
      }
      player.u = res.u;
      player.v = res.v;
      player.z = res.z;
      player.moving = res.moved;
      player.facing = vectorToIsoFacing(duRaw, dvRaw);
    } else if (player.pendingInteractable && player.pendingInteractable === street?.neighbor
      && street.neighbor.reacting) {
      player.moving = false;
      inspect(street.neighbor);
    } else if (player.path.length > 0 && !street?.waiting(player)) {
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
            inspect(item);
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

    camera.follow(player.u, player.v, player.z, viewW, viewH, dt, dpr);

    saveTimer += dt;
    if (saveTimer >= 3.0) {
      saveTimer = 0;
      autosave();
    }

    if (street) {
      updateGuide();
      return;
    }
    telemetryLine.textContent =
      `World (${player.u.toFixed(1)}m, ${player.v.toFixed(1)}m, z=${player.z.toFixed(2)}m) · Clues: ${saveState.clues.length}`;
  }

  function renderFrame() {
    if (!zoneMeta || !camera || fsm.is(GAME_MODES.TRANSITION)) return;
    const goal = player.path.at(-1);
    const tapTarget = goal
      ? camera.worldToScene(goal.u, goal.v, physics.getElevation(goal.u, goal.v))
      : tapFeedback?.until > performance.now() ? tapFeedback : null;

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

    if (street) {
      actors.push(...street.actors(saveState.flags));
      streetUI.render(camera, viewW, viewH);
    }
    renderer.render(
      ctx, viewW, viewH,
      camera, actors, tapTarget, physics,
      saveState.clock.phase
    );
  }

  if (qaEnabled) window.__TPC_QA__ = {
    zoneMeta, camera, physics, street, renderer, companionAI, fsm, player, spencer,
    loadZone,
    getSave: () => saveState,
    persistNow,
    exportSaveJson: () => exportSaveJson(saveState),
    exportSaveCode: () => exportSaveCode(saveState),
    importSaveInput,
    setKeys: (arr) => { keys.clear(); for (const k of arr) keys.add(k); },
    stepFixed: (frames, draw = true) => {
      for (let i = 0; i < frames; i++) stepSimulation(FIXED_DT);
      if (draw) renderFrame();
    },
    teleportForVisualQA: (u, v) => {
      player.u = u; player.v = v; player.z = physics.getElevation(u, v);
      camera.snapToTarget(player.u, player.v, player.z, viewW, viewH, dpr);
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
  registerUpdates(persistNow, showNotice).catch(() => showNotice("Offline setup could not be started."));
}

document.dispatchEvent(new Event("tpc:boot-start"));
boot().then(
  () => document.dispatchEvent(new Event("tpc:boot-ready")),
  (err) => {
    document.dispatchEvent(new CustomEvent("tpc:boot-error", { detail: `Could not open the game. ${err.message}.` }));
    console.error("TPC boot failed:", err);
  },
);
