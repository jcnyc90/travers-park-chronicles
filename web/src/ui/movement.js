import { GAME_MODES } from "../engine/stateMachine.js";

// Circular dead zone, then proportional travel. Direction stays continuous.
export function stickVector(dx, dy, radius) {
  const distance = Math.hypot(dx, dy);
  const strength = Math.min(1, Math.max(0, (distance / radius - 0.14) / 0.86));
  const gain = strength / (distance || 1);
  return { dx: dx * gain, dy: dy * gain };
}

export function bindMovement({ state, fsm, player, unlockOnce, audio, keys }) {
  const pad = document.getElementById("move-pad");
  const knob = pad.querySelector(".knob");
  const boost = document.getElementById("btn-speed");
  const label = boost.querySelector("small");
  let pointer = null;

  function releasePad() {
    if (pointer !== null && pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
    pointer = null;
    state.stick = null;
    pad.classList.remove("held");
    knob.style.transform = "";
  }

  function reset() {
    releasePad();
    state.touch = null;
    keys.clear();
  }

  function steer(event) {
    if (event.pointerId !== pointer) return;
    const rect = pad.getBoundingClientRect();
    const range = rect.width * 0.31;
    const axis = stickVector(event.clientX - rect.left - rect.width / 2,
      event.clientY - rect.top - rect.height / 2, range);
    state.stick = axis;
    knob.style.transform = `translate(${axis.dx * range}px, ${axis.dy * range}px)`;
  }

  pad.addEventListener("pointerdown", event => {
    if (pointer !== null || event.button !== 0 || !fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    pointer = event.pointerId;
    pad.setPointerCapture(pointer);
    pad.classList.add("held");
    state.touch = state.tapFeedback = player.pendingInteractable = null;
    player.path = [];
    steer(event);
  });
  pad.addEventListener("pointermove", steer);
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    pad.addEventListener(name, event => { if (event.pointerId === pointer) releasePad(); });
  }
  pad.addEventListener("contextmenu", event => event.preventDefault());
  fsm.onChange(reset);
  window.addEventListener("blur", reset);
  window.addEventListener("resize", reset);
  document.addEventListener("visibilitychange", reset);

  boost.addEventListener("click", () => {
    if (!fsm.is(GAME_MODES.EXPLORE)) return;
    unlockOnce();
    state.boost = !state.boost;
    boost.setAttribute("aria-pressed", String(state.boost));
    label.textContent = state.boost ? "ON" : "Speed";
    audio.playBlip(state.boost ? 700 : 420, 0.045);
  });
}
