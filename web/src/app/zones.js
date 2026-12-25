import { GAME_MODES } from "../engine/stateMachine.js";
import { StreetUI } from "../ui/streetUI.js";
import { StreetLife } from "../review/streetLife.js";
import { IsoCamera25D } from "../engine/isoCamera.js";
import { WorldPhysics } from "../engine/worldPhysics.js";
import { createDefaultSave, validateAndSanitizeSave } from "./progress.js";
import { writeSave } from "../engine/saveSystem.js";
import { fetchAsset, loadPlate, readJson, waitMs, qaEnabled } from "./assets.js";

export function applyPilotSpawns(meta, pilot) {
  if (!pilot) return meta;
  return {
    ...meta,
    spawns: { ...meta.spawns, default: pilot.jusselia, spencer_default: pilot.spencer },
  };
}

export function zoneController(game) {
  const { state, actions, pilot, zoneFade, telemetryLine, zoneTitleEl, btnDebug, showNotice, guide, mapButton, renderer, companionAI, fsm, audio, player, spencer, previewExits, validZones, jusseliaSprites, spencerSprites, jusseliaImg, jusseliaMeta } = game;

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
    const topOverlayImg = meta.topOverlay?.file ? await fetchAsset(`${zoneBase}/${meta.topOverlay.file}`).then((r) => r.blob()) : null;
    const npc = meta.street ? await readJson(`./data/npcs/${meta.street.npc}.json`) : null;
    const propBlobs = {};
    if (Array.isArray(meta.worldProps) && meta.worldProps.length) {
      const uniqueFiles = [...new Set(meta.worldProps.map((p) => p?.file).filter(Boolean))];
      await Promise.all(uniqueFiles.map(async (file) => {
        propBlobs[file] = await fetchAsset(`./${file}`).then((r) => r.blob());
      }));
    }
    return { meta, baseImg, depthImg, signImg, topOverlayImg, propBlobs, dlgs, npc };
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
    const previousBundle = state.activeBundle;
    fsm.setMode(GAME_MODES.TRANSITION);
    showNotice("");
    let replacedPlates = false;
    try {
      if (useFade) {
        zoneFade.style.opacity = "1";
        await waitMs(180);
      }
      const nextBundle = previousBundle?.meta.zoneId === zoneId ? previousBundle : await fetchZoneBundle(zoneId);
      const meta = pilot && nextBundle.meta.zoneId === zoneId
        ? applyPilotSpawns(nextBundle.meta, pilot)
        : nextBundle.meta;
      const { dlgs } = nextBundle;
      const nextPhysics = new WorldPhysics(meta);
      const nextCamera = new IsoCamera25D(meta);
      let nextState = imported || fromSave
        ? validateAndSanitizeSave(imported || state.saveState, meta, nextPhysics, Boolean(imported))
        : stateAtSpawn(reset ? createDefaultSave(meta) : state.saveState, meta, nextPhysics, spawnId);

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

      state.street = nextStreet;
      document.body.classList.toggle("street", !!state.street);
      guide.hidden = mapButton.hidden = !state.street;
      btnDebug.hidden = !!state.street || !qaEnabled;
      state.streetUI = null;
      state.zoneMeta = meta;
      state.activeBundle = nextBundle;
      state.dialogues = dlgs;
      state.camera = nextCamera;
      state.physics = nextPhysics;
      state.saveState = nextState;
      zoneTitleEl.textContent = meta.displayName;
      state.activeExitBlockedId = null;
      Object.assign(player, nextState.party.jusselia);
      player.walkSpeed = meta.street?.walkSpeed ?? 2.6;
      player.runSpeed = meta.street?.runSpeed ?? player.walkSpeed;
      player.speed = player.walkSpeed;
      player.moving = false;
      player.path = [];
      player.pendingInteractable = null;
      player.stridePhase = 0;
      player.strideCount = 0;
      player.distanceMeters = 0;
      player.gait = "walk";
      player.lastLift = null;
      player.liftCount = 0;
      jusseliaSprites.syncActor(player);
      Object.assign(spencer, nextState.party.spencer);
      spencer.moving = false;
      spencer.stridePhase = 0;
      spencer.strideCount = 0;
      spencer.distanceMeters = 0;
      spencer.gait = "walk";
      spencer.lastStepMeters = 0;
      spencer.lastLift = null;
      spencer.liftCount = 0;
      spencerSprites.syncActor(spencer);
      if (state.street) {
        state.streetUI = new StreetUI(state.street, player, state.saveState.flags, actions.approach, (point) => {
          actions.closeMap();
          actions.walkTo(point);
        });
        actions.updateGuide();
      }
      companionAI.reset(player.u, player.v, player.z);
      if (window.__TPC_QA__) Object.assign(window.__TPC_QA__, { zoneMeta: state.zoneMeta, camera: state.camera, physics: state.physics, street: state.street });
      actions.updateClueBadge();
      actions.resize();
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
  function checkExitTriggers() {
    if (!state.zoneMeta || !fsm.is(GAME_MODES.EXPLORE)) return;
    let insideAny = null;
    for (const ex of state.zoneMeta.exits || []) {
      const [u0, v0, u1, v1] = ex.boundsUV;
      if (player.u >= u0 && player.u <= u1 && player.v >= v0 && player.v <= v1) {
        insideAny = ex;
        break;
      }
    }
    if (!insideAny) {
      state.activeExitBlockedId = null;
      return;
    }
    const unlocked = !insideAny.requiresFlag || Boolean(state.saveState.flags[insideAny.requiresFlag]);
    if (unlocked && !previewExits.has(`${state.zoneMeta.zoneId}/${insideAny.id}`)) {
      if (state.activeExitBlockedId === insideAny.id) return;
      loadZone(insideAny.targetZone, insideAny.targetSpawnId).catch(() => {
        state.activeExitBlockedId = insideAny.id;
        showNotice("Could not open the next area. Step away from the exit and try again.");
      });
      return;
    }
    if (state.activeExitBlockedId !== insideAny.id && insideAny.lockedDialogueId) {
      state.activeExitBlockedId = insideAny.id;
      actions.openDialogueById(insideAny.lockedDialogueId);
    }
  }

  return { loadZone, checkExitTriggers };
}
