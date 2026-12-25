/**
 * Orthogonal Road-Graph Lot Filling + Landmark Buffer Exclusion (World Space u, v meters)
 * Pattern ported from Blueprint Bin: city-town-generation / bridge-mind/leonida (MIT)
 *
 * - Consumes authored orthogonal street/avenue centerlines
 * - Insets enclosed 4-sided Queens grid cells by half-road + sidewalk width
 * - Expands every hero / GIS-verified landmark footprint by `bufferM` (default 3.0 m per side)
 *   and rejects any background lot touching or overlapping a buffer (including edge contact)
 * - Guarantees filler massing on surrounding background blocks NEVER overwrites authored hero blocks
 */

function mul32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function aabbOfRing(ring) {
  let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
  for (const [u, v] of ring) {
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }
  return { uMin, uMax, vMin, vMax };
}

/** Reject overlap INCLUDING edge contact (Leonida strict landmark buffer rule) */
export function overlapsInclusive(a, b, eps = 1e-6) {
  return !(a.uMax < b.uMin - eps || a.uMin > b.uMax + eps || a.vMax < b.vMin - eps || a.vMin > b.vMax + eps);
}

/**
 * Find enclosed orthogonal blocks covered on all 4 sides by authored road lines,
 * inset them by half road width + sidewalk width, partition perimeter lots,
 * and filter every candidate lot against expanded landmark exclusion buffers.
 */
export function fillBackgroundBlocks({ roads, landmarks = [], bufferM = 3.0, seed = 4242, district = {} }) {
  const rng = mul32(seed);
  const tol = 0.05;

  // Expand every landmark AABB by bufferM per side
  const buffers = landmarks.map((lm) => {
    const box = lm.bounds ? { ...lm.bounds } : aabbOfRing(lm.ring);
    return {
      id: lm.id || lm.bin || "landmark",
      raw: box,
      expanded: {
        uMin: box.uMin - bufferM,
        uMax: box.uMax + bufferM,
        vMin: box.vMin - bufferM,
        vMax: box.vMax + bufferM,
      },
    };
  });

  // Collect unique fixed U (north-south streets) and V (east-west avenues) lines
  const uLines = roads.filter((r) => r.axis === "v"); // fixed u, runs along v
  const vLines = roads.filter((r) => r.axis === "u"); // fixed v, runs along u
  const uniq = (arr) => [...new Set(arr.map((x) => Math.round(x * 100) / 100))].sort((a, b) => a - b);
  const us = uniq(uLines.map((r) => r.fixed));
  const vs = uniq(vLines.map((r) => r.fixed));

  const cover = (lines, fixed, a, b) =>
    lines.find((r) => Math.abs(r.fixed - fixed) <= tol && r.start <= a + tol && r.end >= b - tol);

  const blocks = [];
  const lots = [];
  const rejectedLots = [];

  const minLotW = district.minLotWidthM ?? 10.0;
  const maxLotW = district.maxLotWidthM ?? 16.0;
  const lotDepthMax = district.lotDepthM ?? 14.0;
  const setbackStreet = district.setbackStreetM ?? 0.4;
  const setbackSide = district.setbackSideM ?? 0.6;
  const minFloors = district.minFloors ?? 3;
  const maxFloors = district.maxFloors ?? 6;
  const floorHeight = district.floorHeightM ?? 3.15;

  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < vs.length - 1; j++) {
      const u0 = us[i], u1 = us[i + 1];
      const v0 = vs[j], v1 = vs[j + 1];
      const west = cover(uLines, u0, v0, v1);
      const east = cover(uLines, u1, v0, v1);
      const north = cover(vLines, v0, u0, u1);
      const south = cover(vLines, v1, u0, u1);
      if (!west || !east || !north || !south) continue;

      const inset = {
        uMin: u0 + west.width * 0.5 + (west.sidewalk ?? 3.0),
        uMax: u1 - east.width * 0.5 - (east.sidewalk ?? 3.0),
        vMin: v0 + north.width * 0.5 + (north.sidewalk ?? 3.0),
        vMax: v1 - south.width * 0.5 - (south.sidewalk ?? 3.0),
      };
      const w = inset.uMax - inset.uMin;
      const d = inset.vMax - inset.vMin;
      if (w < 8 || d < 8) continue;

      blocks.push({ raw: { uMin: u0, uMax: u1, vMin: v0, vMax: v1 }, inset });

      // Perimeter lot strip along South (facing 37th Ave) and North edges
      const depth = Math.min(lotDepthMax, Math.floor(Math.min(w, d) / 2) - 1);
      if (depth < 6) continue;

      const emitStrip = (facing, vA, vB) => {
        let cursor = inset.uMin;
        while (inset.uMax - cursor >= 0.8 * minLotW) {
          let span = minLotW + rng() * (maxLotW - minLotW);
          if (inset.uMax - (cursor + span) < 0.8 * minLotW) span = inset.uMax - cursor;
          const rawLot = { uMin: cursor, uMax: cursor + span, vMin: vA, vMax: vB };
          cursor += span;

          // Landmark exclusion check BEFORE building footprint generation
          const hit = buffers.find((b) => overlapsInclusive(rawLot, b.expanded));
          if (hit) {
            rejectedLots.push({ lot: rawLot, facing, blockedBy: hit.id });
            continue;
          }

          // Apply modest building setbacks inside accepted lot
          const bBox = {
            uMin: rawLot.uMin + setbackSide,
            uMax: rawLot.uMax - setbackSide,
            vMin: rawLot.vMin + (facing === "north" ? setbackStreet : setbackSide),
            vMax: rawLot.vMax - (facing === "south" ? setbackStreet : setbackSide),
          };
          if (bBox.uMax - bBox.uMin < 6 || bBox.vMax - bBox.vMin < 6) continue;

          const floors = minFloors + Math.floor(rng() * (maxFloors - minFloors + 1));
          // CW negative-area ring in (+u East, +v South)
          const ring = [
            [bBox.uMin, bBox.vMax],
            [bBox.uMax, bBox.vMax],
            [bBox.uMax, bBox.vMin],
            [bBox.uMin, bBox.vMin],
          ];
          lots.push({
            id: `bg_lot_${lots.length + 1}`,
            facing,
            bounds: bBox,
            ring,
            floors,
            roofM: Number((floors * floorHeight).toFixed(2)),
          });
        }
      };

      emitStrip("south", inset.vMax - depth, inset.vMax);
      if (d >= depth * 2 + 4) emitStrip("north", inset.vMin, inset.vMin + depth);
    }
  }

  return { blocks, lots, rejectedLots, buffers };
}
