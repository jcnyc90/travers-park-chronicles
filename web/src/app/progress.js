// Episode 1 party schema and walkability checks. Keep the v1 save format intact.
import { CURRENT_SCHEMA_VERSION, computeChecksum, migrateSave, readCandidates } from "../engine/saveSystem.js";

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

export async function loadSave(zoneMeta, physics, acceptsZone = () => true) {
  const candidates = await readCandidates();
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
