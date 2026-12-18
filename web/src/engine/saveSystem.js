const STORAGE_KEY = "tpc_save_v1";

export const DEFAULT_SAVE = {
  version: 1,
  zone: "post_office_lobby_sandbox",
  day: 1,
  timeOfDay: "09:15 AM",
  player: { x: 255, y: 238, facing: "se" },
  spencer: { x: 236, y: 248, facing: "se" },
  clues: [],
  flags: { inspectedRedactedMail: false }
};

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SAVE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_SAVE),
      ...parsed,
      player: { ...DEFAULT_SAVE.player, ...(parsed.player || {}) },
      spencer: { ...DEFAULT_SAVE.spencer, ...(parsed.spencer || {}) },
      flags: { ...DEFAULT_SAVE.flags, ...(parsed.flags || {}) }
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}

export function writeSave(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function exportSaveString(state) {
  return JSON.stringify(state, null, 2);
}

export function importSaveString(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== "object" || !parsed.player) {
    throw new Error("Invalid save format");
  }
  writeSave(parsed);
  return loadSave();
}

export function resetSave() {
  localStorage.removeItem(STORAGE_KEY);
  return structuredClone(DEFAULT_SAVE);
}
