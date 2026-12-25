import { GAME_MODES } from "../engine/stateMachine.js";
import { vectorToIsoFacing } from "../engine/companionAI.js";
import { exportSaveCode, exportSaveJson } from "../engine/saveSystem.js";
import { qaEnabled } from "./assets.js";

const FIXED_DT = 1 / 60;

export function startLoop(game) {
  const { state, actions, lighting, previewLight, ctx, telemetryLine, renderer, companionAI, fsm, player, spencer, keys, jusseliaSprites, spencerSprites } = game;

  let saveTimer = 0;
  let simTime = 0;
  // Fixed 1/60s Simulation Step
  function stepSimulation(dt) {
    if (!state.zoneMeta || !fsm.is(GAME_MODES.EXPLORE)) {
      player.moving = false;
      spencer.moving = false;
      jusseliaSprites.syncActor(player);
      spencerSprites.syncActor(spencer);
      return;
    }

    simTime += dt;
    state.street?.step(player, dt);
    // Separate cozy Walk from natural Run when the zone defines runSpeed;
    // avoid triple-stepping the street into a 24 mph teleport-sprint.
    const hasRunSpeed = (player.runSpeed ?? player.speed) > (player.walkSpeed ?? player.speed);
    if (hasRunSpeed) {
      player.speed = state.boost ? player.runSpeed : player.walkSpeed;
      moveParty(dt);
    } else {
      const steps = state.boost ? 3 : 1;
      for (let i = 0; i < steps && fsm.is(GAME_MODES.EXPLORE); i++) {
        moveParty(dt);
      }
    }
    updateView(dt);
  }

  function moveParty(dt) {
    const prevU = player.u;
    const prevV = player.v;
    let sxIn = 0, syIn = 0;
    if (keys.has("w") || keys.has("arrowup")) syIn -= 1;
    if (keys.has("s") || keys.has("arrowdown")) syIn += 1;
    if (keys.has("a") || keys.has("arrowleft")) sxIn -= 1;
    if (keys.has("d") || keys.has("arrowright")) sxIn += 1;
    const axis = state.stick ?? (state.touch?.dragging ? state.touch : null);
    const steering = axis && sxIn === 0 && syIn === 0;
    if (steering) {
      sxIn = axis.dx;
      syIn = axis.dy;
    }

    if (sxIn !== 0 || syIn !== 0) {
      player.path = [];
      player.pendingInteractable = null;
      const vertical = steering ? syIn * state.camera.proj.tileW / state.camera.proj.tileH : syIn;
      const duRaw = vertical + sxIn;
      const dvRaw = vertical - sxIn;
      const len = Math.hypot(duRaw, dvRaw) || 1;
      const speed = player.speed * (steering ? Math.hypot(sxIn, syIn) : 1);
      const du = (duRaw / len) * speed * dt;
      const dv = (dvRaw / len) * speed * dt;
      const res = state.physics.moveCapsule(player.u, player.v, du, dv, player.radius);
      if (state.streetUI && Math.hypot(res.u-player.u-du, res.v-player.v-dv) > 0.005) {
        const lead = player.radius / Math.hypot(du,dv);
        state.streetUI.blocked({u:player.u+du*lead, v:player.v+dv*lead});
      }
      player.u = res.u;
      player.v = res.v;
      player.z = res.z;
      player.moving = res.moved;
      player.facing = vectorToIsoFacing(duRaw, dvRaw);
    } else if (player.pendingInteractable && player.pendingInteractable === state.street?.neighbor
      && state.street.neighbor.reacting) {
      player.moving = false;
      actions.inspect(state.street.neighbor);
    } else if (player.path.length > 0 && !state.street?.waiting(player)) {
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
            actions.inspect(item);
          }
        }
      } else {
        const step = Math.min(dist, player.speed * dt);
        const res = state.physics.moveCapsule(player.u, player.v, (vu / dist) * step, (vv / dist) * step, player.radius);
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

    const movedMeters = player.moving ? Math.hypot(player.u - prevU, player.v - prevV) : 0;
    const hasRunSpeed = (player.runSpeed ?? player.speed) > (player.walkSpeed ?? player.speed);
    const animDt = hasRunSpeed ? dt : dt / (state.boost ? 3 : 1);
    const scaleStride = hasRunSpeed ? false : state.boost;
    if (movedMeters > 0) jusseliaSprites.advanceActor(player, movedMeters, animDt, state.boost, scaleStride);
    else jusseliaSprites.syncActor(player, animDt);
    companionAI.update(spencer, player, state.physics, dt);
    if (spencer.lastStepMeters > 0) spencerSprites.advanceActor(spencer, spencer.lastStepMeters, animDt, state.boost, scaleStride);
    else spencerSprites.syncActor(spencer, animDt);
    actions.checkExitTriggers();
  }

  function updateView(dt) {
    state.camera.follow(player.u, player.v, player.z, state.viewW, state.viewH, dt, state.dpr);

    saveTimer += dt;
    if (saveTimer >= 3.0) {
      saveTimer = 0;
      actions.autosave();
    }

    if (state.street) {
      actions.updateGuide();
      return;
    }
    telemetryLine.textContent =
      `World (${player.u.toFixed(1)}m, ${player.v.toFixed(1)}m, z=${player.z.toFixed(2)}m) · Clues: ${state.saveState.clues.length}`;
  }

  function renderFrame() {
    if (!state.zoneMeta || !state.camera || fsm.is(GAME_MODES.TRANSITION)) return;
    const goal = player.path.at(-1);
    const tapTarget = goal
      ? state.camera.worldToScene(goal.u, goal.v, state.physics.getElevation(goal.u, goal.v))
      : state.tapFeedback?.until > performance.now() ? state.tapFeedback : null;

    const actors = [
      {
        u: player.u, v: player.v, z: player.z,
        spriteFrame: jusseliaSprites.getFrameForActor(player),
      },
      {
        u: spencer.u, v: spencer.v, z: spencer.z,
        spriteFrame: spencerSprites.getFrameForActor(spencer),
      },
    ];

    if (state.street) {
      actors.push(...state.street.actors(state.saveState.flags));
      state.streetUI.render(state.camera, state.viewW, state.viewH);
    }
    renderer.render(
      ctx, state.viewW, state.viewH,
      state.camera, actors, tapTarget, state.physics,
      lighting[previewLight ?? state.saveState.clock.phase],
      simTime
    );
  }

  if (qaEnabled) window.__TPC_QA__ = {
    zoneMeta: state.zoneMeta, camera: state.camera, physics: state.physics, street: state.street, renderer, companionAI, fsm, player, spencer, jusseliaSprites, spencerSprites,
    actions: { walkTo: actions.walkTo },
    loadZone: actions.loadZone,
    getSave: () => state.saveState,
    persistNow: actions.persistNow,
    exportSaveJson: () => exportSaveJson(state.saveState),
    exportSaveCode: () => exportSaveCode(state.saveState),
    importSaveInput: actions.importSaveInput,
    setKeys: (arr) => { keys.clear(); for (const k of arr) keys.add(k); },
    stepFixed: (frames, draw = true) => {
      for (let i = 0; i < frames; i++) stepSimulation(FIXED_DT);
      if (draw) renderFrame();
    },
    teleportForVisualQA: (u, v) => {
      player.u = u; player.v = v; player.z = state.physics.getElevation(u, v);
      player.moving = false;
      jusseliaSprites.syncActor(player);
      state.camera.snapToTarget(player.u, player.v, player.z, state.viewW, state.viewH, state.dpr);
      renderFrame();
    },
    triggerInspect: actions.handleAction,
    advanceDialogue: actions.advanceDialogue,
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
