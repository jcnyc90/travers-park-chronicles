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

export function migrateSave(raw) {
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

export async function readCandidates() {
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
  return candidates;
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
