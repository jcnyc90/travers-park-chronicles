import { GAME_MODES } from "../engine/stateMachine.js";
import { qaEnabled } from "../app/assets.js";

export function hudController(game) {
  const { state, actions, canvas, ctx, btnZoom, btnClues, mapModal, btnDebug, btnInteract, btnMute, guide, mapButton, renderer, fsm, audio, player, unlockOnce } = game;

  function resize() {
    if (!state.zoneMeta || !state.camera) return;
    const rect = canvas.getBoundingClientRect();
    state.viewW = rect.width;
    state.viewH = rect.height;
    state.dpr = Math.min(window.devicePixelRatio || 1, state.zoneMeta.mobileAutoScale ? 3 : 2);
    const width = Math.floor(state.viewW * state.dpr);
    const height = Math.floor(state.viewH * state.dpr);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    state.camera.snapToTarget(player.u, player.v, player.z, state.viewW, state.viewH, state.dpr);
    btnZoom.textContent = state.street ? "Zoom" : state.camera.getZoomLabel();
  }
  window.addEventListener("resize", resize);
  new ResizeObserver(resize).observe(canvas);
  function closeMap() {
    mapModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  }
  document.getElementById("close-map").addEventListener("click",closeMap);

  mapButton.addEventListener("click", () => {
    if (!state.street || !fsm.is(GAME_MODES.EXPLORE)) return;
    mapModal.querySelector("img").src = `./assets/zones/${state.zoneMeta.zoneId}/${state.street.data.plan}`;
    mapModal.hidden = false;
    state.streetUI.drawMap();
    fsm.setMode(GAME_MODES.INVENTORY);
    document.getElementById("close-map").focus();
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
    state.camera.cycleZoom();
    state.camera.snapToTarget(player.u, player.v, player.z, state.viewW, state.viewH, state.dpr);
    btnZoom.textContent = state.street ? "Zoom" : state.camera.getZoomLabel();
  });
  btnClues.addEventListener("click", () => {
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    actions.openClueNotebook();
  });
  btnDebug.addEventListener("click", cycleDebug);
  function updateGuide() {
    state.destination = player.u < state.street.signal.anchors[1].u ? 1 : 0;
    const label = state.street.data.guide[state.destination].label;
    if (guide.textContent !== label) guide.textContent = label;
  }
  guide.addEventListener("click", () => {
    if (!mapModal.hidden) closeMap();
    if (!state.street || !fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    const goal = state.street.data.guide[state.destination];
    actions.walkTo(goal);
  });
  document.getElementById("next-action").addEventListener("click", () => {
    if (!state.streetUI || !fsm.is(GAME_MODES.EXPLORE)) return;
    const { task, stage } = state.streetUI;
    const target = task.targets[stage];
    if (!target) {
      actions.openClueNotebook();
      document.getElementById("btn-record").click();
      return;
    }
    const item = actions.interactionTargets().find(hit => (hit.hideFlag || hit.repeatFlag) === target);
    if (item) actions.approach(item);
  });
  btnInteract.addEventListener("click", actions.handleAction);
  btnMute.addEventListener("click", () => {
    unlockOnce();
    const muted = audio.toggleMute();
    btnMute.textContent = muted ? "Muted" : "Sound";
  });

  return { resize, closeMap, cycleDebug, updateGuide };
}
