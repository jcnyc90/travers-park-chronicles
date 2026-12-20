import { GAME_MODES } from "../engine/stateMachine.js";

import { bindMovement } from "../ui/movement.js";

const TOUCH_DRAG_THRESHOLD = 12;
const MOVEMENT_KEYS = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"]);

export function bindInput(game) {
  const { state, actions, canvas, mapModal, docModal, clueModal, saveModal, mapButton, fsm, player, keys, unlockOnce } = game;

  bindMovement(game);

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    unlockOnce();
    const k = e.key.toLowerCase();
    if (fsm.is(GAME_MODES.TRANSITION)) return;
    if (fsm.is(GAME_MODES.DIALOGUE) && state.activeDialogue?.dismissOnMove && (MOVEMENT_KEYS.has(k) || k === "escape")) {
      actions.closeDialogue();
      if (k === "escape") return;
      e.preventDefault();
    }
    if (k === "escape") {
      if (!mapModal.hidden) { actions.closeMap(); return; }
      if (!saveModal.hidden) { saveModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
      if (!docModal.hidden) { docModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
      if (!clueModal.hidden) { clueModal.hidden = true; fsm.setMode(GAME_MODES.EXPLORE); return; }
    }
    if (fsm.is(GAME_MODES.SAVE_MODAL) || fsm.is(GAME_MODES.DOCUMENT_INSPECT) || fsm.is(GAME_MODES.INVENTORY) || fsm.is(GAME_MODES.TRANSITION)) return;
    if (fsm.is(GAME_MODES.EXPLORE) && k === "shift") {
      if (!e.repeat) document.getElementById("btn-speed").click();
      return;
    }
    if (fsm.is(GAME_MODES.EXPLORE) && state.street && k === "m") {
      mapButton.click();
      return;
    }
    if (k === "i" || k === "tab") {
      e.preventDefault();
      actions.openClueNotebook();
      return;
    }
    if (k === "l") { actions.cycleDebug(); return; }
    if (k === "e" || k === " " || k === "enter") {
      e.preventDefault();
      actions.handleAction();
      return;
    }
    keys.add(k);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  function handleTap(e) {
    if (!fsm.is(GAME_MODES.EXPLORE) && !fsm.is(GAME_MODES.DIALOGUE)) return;

    const rect = canvas.getBoundingClientRect();
    const { sx, sy } = state.camera.screenToScene(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
    let hit = null;
    let nearest = Infinity;
    const defaultRadius = state.zoneMeta.sceneW >= 1600 ? 84 : state.zoneMeta.sceneW >= 1000 ? 56 : 28;
    for (const item of actions.interactionTargets()) {
      const target = item.tapTarget
        || state.camera.worldToScene(item.u, item.v, (item.z ?? state.physics.getElevation(item.approachU, item.approachV)) + (item.marker ? 0 : 0.6));
      const distance = Math.hypot(sx - target.sx, sy - target.sy);
      const radius = item.tapTarget?.radiusPx ?? defaultRadius;
      const hitRadius = state.street ? 23 / state.camera.scale : e.pointerType === "touch" ? Math.min(radius, 24 / state.camera.scale) : radius;
      if (distance <= hitRadius && distance < nearest) {
        hit = item;
        nearest = distance;
      }
    }

    if (fsm.is(GAME_MODES.DIALOGUE)) {
      if (!state.activeDialogue?.dismissOnMove || hit) {
        actions.advanceDialogue();
        return;
      }
      actions.closeDialogue();
    }

    if (hit) return actions.approach(hit);
    const point = state.camera.sceneToWorldRay(sx, sy, state.physics);
    actions.walkTo(point, e.pointerType === "touch" ? 2 : undefined, {sx, sy});
  }

  canvas.addEventListener("pointerdown", (e) => {
    if (state.stick || e.button !== 0) return;
    unlockOnce();
    if (e.pointerType !== "touch") {
      handleTap(e);
      return;
    }
    if (state.touch || (!fsm.is(GAME_MODES.EXPLORE) && !fsm.is(GAME_MODES.DIALOGUE))) return;
    state.touch = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, dragging: false };
  });
  canvas.addEventListener("pointermove", (e) => {
    if (state.touch?.id !== e.pointerId) return;
    const dx = e.clientX - state.touch.x;
    const dy = e.clientY - state.touch.y;
    const distance = Math.hypot(dx, dy);
    if (!state.touch.dragging && distance < TOUCH_DRAG_THRESHOLD) return;
    if (!state.touch.dragging && fsm.is(GAME_MODES.DIALOGUE) && state.activeDialogue?.dismissOnMove) {
      const gesture = state.touch;
      actions.closeDialogue();
      state.touch = gesture;
    }
    state.touch.dragging = true;
    const strength = Math.max(0, Math.min((distance - TOUCH_DRAG_THRESHOLD) / 22, 1));
    const scale = distance > 0 ? strength / distance : 0;
    state.touch.dx = dx * scale;
    state.touch.dy = dy * scale;
    player.path = [];
    player.pendingInteractable = null;
    state.tapFeedback = null;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (state.touch?.id !== e.pointerId) return;
    const { dragging, x, y } = state.touch;
    state.touch = null;
    if (!dragging && Math.hypot(e.clientX - x, e.clientY - y) < TOUCH_DRAG_THRESHOLD) handleTap(e);
  });
  canvas.addEventListener("pointercancel", (e) => {
    if (state.touch?.id === e.pointerId) state.touch = null;
  });
}
