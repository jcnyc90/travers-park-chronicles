import { GAME_MODES } from "../engine/stateMachine.js";

const TAP_FEEDBACK_MS = 450;

export function interactionController(game) {
  const { state, actions, fsm, player, unlockOnce } = game;

  function interactionTargets() {
    const n = state.street?.neighbor;
    if (!state.street) return state.zoneMeta.interactables;
    const available = state.street.items.filter(item => !state.saveState.flags[item.hideFlag]);
    if (n) available.push(n);
    return available;
  }

  function inspect(item) {
    actions.openDialogueById(item.repeatFlag && state.saveState.flags[item.repeatFlag] ? item.repeatDialogue : item.dialogueId);
  }

  function approach(hit) {
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    state.tapFeedback = null;
    if (state.streetUI) state.streetUI.until = 0;
    if (Math.hypot(player.u - hit.u, player.v - hit.v) <= hit.radiusMeters) {
      inspect(hit);
    } else {
      player.path = state.physics.findPath(player.u, player.v, hit.approachU ?? hit.u, hit.approachV ?? hit.v, player.radius);
      player.pendingInteractable = player.path.length ? hit : null;
      if (!player.path.length) state.streetUI?.blocked(hit);
    }
  }

  function walkTo(point, snapCells, target = state.camera.worldToScene(point.u,point.v,point.z)) {
    player.pendingInteractable = null;
    if (state.streetUI) {
      state.streetUI.until = 0;
      snapCells = 2;
    }
    player.path = state.physics.findPath(player.u, player.v, point.u, point.v, player.radius, snapCells);
    if (!player.path.length) state.streetUI?.blocked(point);
    state.tapFeedback = { ...target, blocked: !player.path.length, until: performance.now() + TAP_FEEDBACK_MS };
  }

  function handleAction() {
    unlockOnce();
    if (fsm.is(GAME_MODES.DIALOGUE)) {
      actions.advanceDialogue();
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
    } else if (state.streetUI) {
      state.streetUI.message = "Get closer or tap a name to interact.";
      state.streetUI.until = performance.now() + 2100;
    }
  }

  return { interactionTargets, inspect, approach, walkTo, handleAction };
}
