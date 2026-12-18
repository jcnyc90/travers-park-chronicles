/**
 * Global Game Mode State Machine (ARCHITECTURE.md §5)
 * Ensures only the active mode receives input and transitions cleanly clear held keys/paths.
 */
export const GAME_MODES = Object.freeze({
  EXPLORE: "EXPLORE",
  TRANSITION: "TRANSITION",
  DIALOGUE: "DIALOGUE",
  DOCUMENT_INSPECT: "DOCUMENT_INSPECT",
  INVENTORY: "INVENTORY",
  ENCOUNTER: "ENCOUNTER",
  SAVE_MODAL: "SAVE_MODAL",
});

export class GameStateMachine {
  constructor(initialMode = GAME_MODES.EXPLORE) {
    this.mode = initialMode;
    this.listeners = [];
  }

  is(mode) {
    return this.mode === mode;
  }

  setMode(nextMode, payload = null) {
    if (this.mode === nextMode) return;
    const prev = this.mode;
    this.mode = nextMode;
    for (const fn of this.listeners) {
      fn(nextMode, prev, payload);
    }
  }

  onChange(fn) {
    this.listeners.push(fn);
  }
}
