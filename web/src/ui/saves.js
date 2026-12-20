import { GAME_MODES } from "../engine/stateMachine.js";
import { parseSaveInput, writeSave, exportSaveCode, exportSaveJson } from "../engine/saveSystem.js";

export function saveController(game) {
  const { state, actions, btnSave, saveModal, saveCodeBox, saveStatus, showNotice, fsm, player, spencer, initialZone, unlockOnce } = game;

  async function persistNow() {
    if (!state.zoneMeta || !state.saveState || fsm.is(GAME_MODES.TRANSITION)) return;
    for (const [id, actor] of [["jusselia", player], ["spencer", spencer]]) {
      Object.assign(state.saveState.party[id], { u: actor.u, v: actor.v, z: actor.z, facing: actor.facing });
    }
    await writeSave(state.saveState);
  }

  function autosave() {
    persistNow().catch(() => showNotice("Progress could not be saved. Use Export to keep a copy."));
  }

  async function importSaveInput(text) {
    const imported = parseSaveInput(text);
    await actions.loadZone(imported?.zoneId, "default", { useFade: false, imported });
    return state.saveState;
  }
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
    saveCodeBox.value = exportSaveCode(state.saveState);
  });
  document.getElementById("btn-close-modal").addEventListener("click", () => {
    if (!fsm.is(GAME_MODES.SAVE_MODAL)) return;
    saveModal.hidden = true;
    fsm.setMode(GAME_MODES.EXPLORE);
  });
  document.getElementById("btn-export-copy").addEventListener("click", async () => {
    if (!fsm.is(GAME_MODES.SAVE_MODAL)) return;
    const code = exportSaveCode(state.saveState);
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
    const blob = new Blob([exportSaveJson(state.saveState)], { type: "application/json" });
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
      saveCodeBox.value = exportSaveCode(state.saveState);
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
      await actions.loadZone(initialZone, "default", { useFade: false, reset: true });
      saveCodeBox.value = exportSaveCode(state.saveState);
      saveStatus.textContent = "Save reset to the starting position.";
    } catch (error) {
      saveStatus.textContent = `Reset failed: ${error.message}`;
    }
  });

  return { persistNow, autosave, importSaveInput };
}
