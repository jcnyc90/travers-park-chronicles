/**
 * Versioned World-Space Save System (ARCHITECTURE.md §6)
 * - IndexedDB primary store (`tpc_saves_db`) + localStorage fallback mirror
 * - navigator.storage.persist() on first user gesture for iOS Safari durability
 * - Sequential schema migrations, FNV-1a checksum validation, and .json / Save Code Export/Import
 */
const DB_NAME = "tpc_saves_db";
const STORE_NAME = "saves";
const SLOT_KEY = "autosave";
const LS_MIRROR_KEY = "tpc_save_schema_v1";
export const CURRENT_SCHEMA_VERSION = 1;

export function createDefaultSave(zoneMeta) {
  const pSpawn = zoneMeta.spawns.default;
  const sSpawn = zoneMeta.spawns.spencer_default || { u: pSpawn.u - 0.7, v: pSpawn.v + 0.2, facing: pSpawn.facing };
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    episode: 1,
    savedAt: new Date().toISOString(),
    checksum: "",
    zoneId: zoneMeta.zoneId,
    clock: { day: 1, phase: zoneMeta.lighting?.preset || "sunny_morning" },
    party: {
      jusselia: { u: pSpawn.u, v: pSpawn.v, z: 0, facing: pSpawn.facing || "ne", resolve: 40, maxResolve: 40 },
      spencer: { u: sSpawn.u, v: sSpawn.v, z: 0, facing: sSpawn.facing || "ne" },
    },
    inventory: [],
    clues: [],
    flags: {},
  };
}

/** Deterministic FNV-1a 32-bit checksum (8 hex chars) over payload excluding `checksum` */
export function computeChecksum(saveObj) {
  const copy = { ...saveObj, checksum: "" };
  const str = JSON.stringify(copy);
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const MIGRATIONS = {
  // Future migrations: 1: (data) => ({ ...data, schemaVersion: 2 })
};

function migrateSave(raw, fallbackZoneMeta) {
  let data = structuredClone(raw);
  while ((data.schemaVersion || 0) < CURRENT_SCHEMA_VERSION) {
    const fn = MIGRATIONS[data.schemaVersion];
    if (!fn) return createDefaultSave(fallbackZoneMeta);
    data = fn(data);
  }
  return data;
}

function openDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function requestDurableStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      await navigator.storage.persist();
    }
  } catch {
    // Non-fatal on browsers without persist()
  }
}

export async function writeSave(state) {
  const payload = {
    ...state,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    savedAt: new Date().toISOString(),
  };
  payload.checksum = computeChecksum(payload);
  const serialized = JSON.stringify(payload);

  try {
    localStorage.setItem(LS_MIRROR_KEY, serialized);
  } catch {
    // Ignore quota error on mirror
  }

  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(payload, SLOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback mirror already written
  }
  return payload;
}

export async function loadSave(zoneMeta, physics) {
  let parsed = null;
  try {
    const db = await openDB();
    parsed = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(SLOT_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
  } catch {
    parsed = null;
  }

  if (!parsed) {
    try {
      const raw = localStorage.getItem(LS_MIRROR_KEY);
      if (raw) parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (!parsed || typeof parsed !== "object") {
    return createDefaultSave(zoneMeta);
  }

  return validateAndSanitizeSave(parsed, zoneMeta, physics, false);
}

export function validateAndSanitizeSave(raw, zoneMeta, physics, strictChecksum = true) {
  if (!raw || typeof raw !== "object" || !raw.party || !raw.party.jusselia) {
    throw new Error("Invalid save payload structure");
  }
  if (strictChecksum && raw.checksum && raw.checksum !== computeChecksum(raw)) {
    throw new Error("Save checksum mismatch — file may be corrupted");
  }

  const migrated = migrateSave(raw, zoneMeta);
  const defaults = createDefaultSave(zoneMeta);
  const merged = {
    ...defaults,
    ...migrated,
    clock: { ...defaults.clock, ...(migrated.clock || {}) },
    party: {
      jusselia: { ...defaults.party.jusselia, ...(migrated.party?.jusselia || {}) },
      spencer: { ...defaults.party.spencer, ...(migrated.party?.spencer || {}) },
    },
    inventory: Array.isArray(migrated.inventory) ? migrated.inventory : [],
    clues: Array.isArray(migrated.clues) ? migrated.clues : [],
    flags: migrated.flags && typeof migrated.flags === "object" ? migrated.flags : {},
  };

  // Safety guard: never spawn inside a wall if a zone was updated
  if (physics && merged.zoneId === zoneMeta.zoneId) {
    const j = merged.party.jusselia;
    if (!physics.canStandAt(j.u, j.v, 0.28)) {
      j.u = defaults.party.jusselia.u;
      j.v = defaults.party.jusselia.v;
    }
    j.z = physics.getElevation(j.u, j.v);

    const s = merged.party.spencer;
    if (!physics.canStandAt(s.u, s.v, 0.20)) {
      s.u = defaults.party.spencer.u;
      s.v = defaults.party.spencer.v;
    }
    s.z = physics.getElevation(s.u, s.v);
  }
  return merged;
}

export function exportSaveJson(state) {
  const stamped = { ...state, schemaVersion: CURRENT_SCHEMA_VERSION };
  stamped.checksum = computeChecksum(stamped);
  return JSON.stringify(stamped, null, 2);
}

export function exportSaveCode(state) {
  const json = exportSaveJson(state);
  return "TPC1:" + btoa(unescape(encodeURIComponent(json)));
}

export async function importSaveInput(text, zoneMeta, physics) {
  const trimmed = text.trim();
  let jsonText = trimmed;
  if (trimmed.startsWith("TPC1:")) {
    jsonText = decodeURIComponent(escape(atob(trimmed.slice(5))));
  }
  const parsed = JSON.parse(jsonText);
  const validated = validateAndSanitizeSave(parsed, zoneMeta, physics, true);
  return await writeSave(validated);
}

export async function resetSave(zoneMeta) {
  try {
    localStorage.removeItem(LS_MIRROR_KEY);
  } catch {}
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(SLOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {}
  return createDefaultSave(zoneMeta);
}
