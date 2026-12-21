import { zoneController, applyPilotSpawns } from "./app/zones.js";
import { interactionController } from "./app/interaction.js";
import { bindInput } from "./app/input.js";
import { startLoop } from "./app/loop.js";
import { elements } from "./ui/elements.js";
import { storyController } from "./ui/story.js";
import { hudController } from "./ui/hud.js";
import { saveController } from "./ui/saves.js";
import { registerUpdates, urlParams, qaEnabled, readJson, fetchAsset, loadPlate, loadSpriteClips, loadMotionStudy } from "./app/assets.js";
import { loadSave } from "./app/progress.js";
import { useReviewSlot, requestDurableStorage } from "./engine/saveSystem.js";
import { CompanionAI } from "./engine/companionAI.js";
import { Renderer25D } from "./engine/renderer25d.js";
import { GAME_MODES, GameStateMachine } from "./engine/stateMachine.js";
import { AudioBus } from "./engine/audioBus.js";
import { buildStrideRig } from "./engine/strideRig.js";
import { buildWalkStudy } from "./engine/groundedWalk.js";
import { loadSpriteSheetSet } from "./engine/spriteFactory.js";

async function boot() {
  const ui = elements();
  const { telemetryLine, showNotice, touchHint } = ui;
  const episode = await readJson("./data/episode.json");
  const requested = urlParams.get("review");
  const review = requested && Object.hasOwn(episode.reviews || {}, requested) && episode.reviews[requested];
  const requestedPilot = review ? urlParams.get("pilot") : null;
  const pilot = requestedPilot && Object.hasOwn(episode.reviewPilots || {}, requestedPilot)
    ? episode.reviewPilots[requestedPilot]
    : null;
  // The retired strips remain available only to the local QA comparison.
  const baseline = qaEnabled && urlParams.has("baseline") && pilot ? requestedPilot : null;
  const slot = pilot?.slot || episode.reviewSlots?.[requested] || review;
  if (review) useReviewSlot(baseline ? slot + "_baseline" : slot);
  const validZones = new Set(review ? [review] : episode.zones);
  const initialZone = review || episode.startZone;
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
  const jMetaEff = pilot?.clipKey && !baseline && jusseliaMeta[pilot.clipKey]
    ? { ...jusseliaMeta, gaitClips: jusseliaMeta[pilot.clipKey] } : jusseliaMeta;
  const sMetaEff = pilot?.clipKey && !baseline && spencerMeta[pilot.clipKey]
    ? { ...spencerMeta, gaitClips: spencerMeta[pilot.clipKey] } : spencerMeta;
  const clipDir = baseline || pilot?.clipDir || null;
  const [jusseliaClipImgs, spencerClipImgs, walkRig] = await Promise.all([
    loadSpriteClips(jMetaEff, clipDir),
    loadSpriteClips(sMetaEff, clipDir),
    pilot?.walkRig && !baseline ? readJson(`./data/${pilot.walkRig}`) : null,
  ]);
  const jusseliaSprites = loadSpriteSheetSet(jusseliaImg, jMetaEff, jusseliaClipImgs);
  const spencerSprites = loadSpriteSheetSet(spencerImg, sMetaEff, spencerClipImgs);

  const player = {
    u: 0, v: 0, z: 0, facing: "nw",
    speed: 2.6, radius: 0.28,
    path: [], pendingInteractable: null,
    animT: 0, moving: false,
    stridePhase: 0, strideCount: 0, distanceMeters: 0,
    gait: "walk", strideMeters: jusseliaSprites.strideLength("walk"),
    support: null, lastLift: null, liftCount: 0,
  };
  jusseliaSprites.syncActor(player);
  const spencer = {
    u: 0, v: 0, z: 0, facing: "nw",
    animT: 0, moving: false,
    stridePhase: 0, strideCount: 0, distanceMeters: 0,
    gait: "walk", strideMeters: spencerSprites.strideLength("walk"),
    lastStepMeters: 0, support: null, lastLift: null, liftCount: 0,
  };
  spencerSprites.syncActor(spencer);

  const keys = new Set();
  function unlockOnce() {
    audio.unlock();
    requestDurableStorage();
  }

  // Keep stable services separate from mutable per-zone and input state.
  const state = {
    street: null, streetUI: null, destination: 0, zoneMeta: null, activeBundle: null,
    camera: null, physics: null, dialogues: {}, saveState: null, activeExitBlockedId: null,
    boost: false, stick: null, activeDialogue: null, viewW: 0, viewH: 0, dpr: 1, touch: null, tapFeedback: null,
  };
  const lighting = episode.lighting || {};
  const look = urlParams.get("light");
  const previewLight = review && Object.hasOwn(lighting, look) ? look : null;
  const actions = {};
  const game = {
    ...ui, state, actions, lighting, previewLight, pilot, emptyNotebook: episode.emptyNotebook, renderer, companionAI, fsm, audio, player, spencer, keys,
    jusseliaSprites, spencerSprites, documents, initialZone, validZones, previewExits,
    jusseliaImg, jusseliaMeta, unlockOnce,
  };
  for (const controller of [zoneController, storyController, interactionController, hudController, saveController]) {
    Object.assign(actions, controller(game));
  }
  fsm.onChange(() => {
    document.body.classList.toggle("paused", !fsm.is(GAME_MODES.EXPLORE));
    keys.clear();
    player.path = [];
    player.pendingInteractable = null;
    state.touch = null;
    state.tapFeedback = null;
    touchHint.hidden = !fsm.is(GAME_MODES.EXPLORE);
  });

  // Determine initial zone (URL ?zone=... override > saved zone > Zone 1)
  const urlZone = qaEnabled ? urlParams.get("zone") : null;
  const initialMetaRaw = await readJson(`./assets/zones/${initialZone}/zone_meta.json`);
  const initialMeta = applyPilotSpawns(initialMetaRaw, pilot);
  if (pilot?.registration && !baseline) await loadMotionStudy(pilot.registration, initialMeta.projection, { jusselia: jusseliaSprites, spencer: spencerSprites });
  if (walkRig) buildStrideRig(jusseliaSprites, walkRig, initialMeta.projection);
  if (walkRig?.walkStudy) buildWalkStudy(jusseliaSprites, spencerSprites, walkRig, initialMeta.projection);
  state.saveState = await loadSave(initialMeta, null, (zoneId) => validZones.has(zoneId));
  telemetryLine.textContent = "Downloading scene…";
  if (urlZone && validZones.has(urlZone)) {
    await actions.loadZone(urlZone, "default", { useFade: false });
  } else {
    await actions.loadZone(state.saveState.zoneId, "default", { useFade: false, fromSave: true });
  }

  bindInput(game);
  startLoop(game);
  registerUpdates(actions.persistNow, showNotice).catch(() => showNotice("Offline setup could not be started."));
}

document.dispatchEvent(new Event("tpc:boot-start"));
boot().then(
  () => document.dispatchEvent(new Event("tpc:boot-ready")),
  (err) => {
    document.dispatchEvent(new CustomEvent("tpc:boot-error", { detail: `Could not open the game. ${err.message}.` }));
    console.error("TPC boot failed:", err);
  },
);
