/**
 * Versioned World-Space Save System (ARCHITECTURE.md §6)
 * - IndexedDB primary store (`tpc_saves_db`) + localStorage fallback mirror
 * - navigator.storage.persist() on first user gesture for iOS Safari durability
 * - Sequential schema migrations, FNV-1a checksum validation, and .json / Save Code Export/Import
 */
const DB_NAME = "tpc_saves_db";
const STORE_NAME = "saves";
let SLOT_KEY = "autosave";
let LS_MIRROR_KEY = "tpc_save_schema_v1";
// Called at boot, before opening either store. Review progress stays separate.
export function useReviewSlot(id) {
  SLOT_KEY = 'review:' + id;
  LS_MIRROR_KEY = 'tpc_save_schema_v1:' + SLOT_KEY;
}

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

function migrateSave(raw) {
  if (!Number.isInteger(raw.schemaVersion) || raw.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error("Unsupported save version");
  }
  let data = structuredClone(raw);
  while ((data.schemaVersion || 0) < CURRENT_SCHEMA_VERSION) {
    const fn = MIGRATIONS[data.schemaVersion];
    if (!fn) throw new Error("Unsupported save version");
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

let pendingWrite = Promise.resolve();

export function writeSave(state) {
  const payload = structuredClone(state);
  payload.schemaVersion = CURRENT_SCHEMA_VERSION;
  payload.savedAt = new Date().toISOString();
  payload.checksum = computeChecksum(payload);
  const write = pendingWrite.then(() => storeSave(payload));
  pendingWrite = write.catch(() => {});
  return write;
}

async function storeSave(payload) {
  let stored = false;
  let db;
  try {
    db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(payload, SLOT_KEY);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error);
    });
    stored = true;
  } catch {
    // The mirror can keep saving when IndexedDB is unavailable.
  } finally {
    db?.close();
  }
  try {
    localStorage.setItem(LS_MIRROR_KEY, JSON.stringify(payload));
    stored = true;
  } catch {
    // IndexedDB is sufficient when browser storage denies a mirror write.
  }
  if (!stored) throw new Error("Browser storage is unavailable");
  return payload;
}

export async function loadSave(zoneMeta, physics, acceptsZone = () => true) {
  const candidates = [];
  let db;
  try {
    db = await openDB();
    const saved = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(SLOT_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.onabort = () => reject(tx.error);
    });
    if (saved) candidates.push(saved);
  } catch {
    // The mirror may still be available.
  } finally {
    db?.close();
  }
  try {
    const mirror = localStorage.getItem(LS_MIRROR_KEY);
    if (mirror) candidates.push(JSON.parse(mirror));
  } catch {
    // IndexedDB may still be available.
  }
  candidates.sort((a, b) => (Date.parse(b?.savedAt) || 0) - (Date.parse(a?.savedAt) || 0));
  for (const candidate of candidates) {
    try {
      if (!acceptsZone(candidate.zoneId)) continue;
      return validateAndSanitizeSave(candidate, zoneMeta, physics);
    } catch {
      // Try the other storage copy.
    }
  }
  if (candidates.length) throw new Error("Saved progress could not be opened");
  return createDefaultSave(zoneMeta);
}

export function validateAndSanitizeSave(raw, zoneMeta, physics, strictChecksum = true) {
  if (!raw || typeof raw !== "object" || !raw.party || !raw.party.jusselia) {
    throw new Error("Invalid save payload structure");
  }
  if (strictChecksum && raw.checksum && raw.checksum !== computeChecksum(raw)) {
    throw new Error("Save checksum mismatch — file may be corrupted");
  }

  const migrated = migrateSave(raw);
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
    if (!Number.isFinite(j.u) || !Number.isFinite(j.v) || !physics.canStandAt(j.u, j.v, 0.28)) {
      j.u = defaults.party.jusselia.u;
      j.v = defaults.party.jusselia.v;
    }
    j.z = physics.getElevation(j.u, j.v);

    const s = merged.party.spencer;
    if (!Number.isFinite(s.u) || !Number.isFinite(s.v) || !physics.canStandAt(s.u, s.v, 0.20)) {
      s.u = defaults.party.spencer.u;
      s.v = defaults.party.spencer.v;
      if (!physics.canStandAt(s.u, s.v, 0.20)) {
        s.u = j.u;
        s.v = j.v;
      }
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

export function parseSaveInput(text) {
  const trimmed = text.trim();
  const json = trimmed.startsWith("TPC1:")
    ? decodeURIComponent(escape(atob(trimmed.slice(5))))
    : trimmed;
  return JSON.parse(json);
}
