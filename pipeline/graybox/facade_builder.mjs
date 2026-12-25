/**
 * Footprint-Driven Modular Facade Builder (World Space u, v, z meters)
 * Pattern ported from Blueprint Bin: building-generation / Syomus/ProceduralToolkit (MIT)
 *
 * - Validates negative-signed-area (CW in +u East, +v South) footprint rings
 * - Classifies reflex corners and reserves corner margins
 * - Deterministically knapsack-packs 3.0 m & 2.5 m architectural bays + equal end buffers
 * - Stacks ground-floor socle/storefront bays (recessed glazing, doors, awnings),
 *   upper-floor recessed windows with frames/mullions, cornice/parapet, and flat roof
 * - Emits world-space 3D triangles tagged by material + depth/roof-peel flags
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

export function signedAreaUV(ring) {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [u1, v1] = ring[i];
    const [u2, v2] = ring[(i + 1) % ring.length];
    area += (u1 * v2 - u2 * v1) * 0.5;
  }
  return area;
}

export function normalizeRing(rawRing) {
  const pts = [];
  for (const pt of rawRing) {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(pt[0] - prev[0], pt[1] - prev[1]) > 1e-4) {
      pts.push([pt[0], pt[1]]);
    }
  }
  if (pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) <= 1e-4) {
    pts.pop();
  }
  if (pts.length < 3) throw new Error("Footprint ring requires at least 3 distinct points");
  return pts;
}

/**
 * Deterministic bay packer (ProceduralToolkit step 2):
 * Enumerates 3.0 m bays from 0..floor(capacity/3), fills remainder with 2.5 m bays,
 * keeps widest total width (ties prefer more 3.0 m bays).
 */
export function packBays(capacity, bayWide = 3.0, bayNarrow = 2.5) {
  if (capacity < bayNarrow - 1e-5) return [];
  let best = { width: -1, wide: 0, narrow: 0 };
  const maxWide = Math.floor((capacity + 1e-5) / bayWide);
  for (let w = 0; w <= maxWide; w++) {
    const rem = capacity - w * bayWide;
    const n = Math.max(0, Math.floor((rem + 1e-5) / bayNarrow));
    const total = w * bayWide + n * bayNarrow;
    if (total > best.width + 1e-5 || (Math.abs(total - best.width) <= 1e-5 && w > best.wide)) {
      best = { width: total, wide: w, narrow: n };
    }
  }
  const bays = [];
  for (let i = 0; i < best.wide; i++) bays.push(bayWide);
  for (let i = 0; i < best.narrow; i++) bays.push(bayNarrow);
  return bays;
}

/** Ear-clipping triangulation for simple planar (u, v) polygons (CW negative area) */
export function triangulatePolygonUV(ring) {
  const idx = ring.map((_, i) => i);
  const tris = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const ptInTri = (p, a, b, c) => {
    const c1 = cross(a, b, p), c2 = cross(b, c, p), c3 = cross(c, a, p);
    return c1 <= 1e-7 && c2 <= 1e-7 && c3 <= 1e-7;
  };
  let guard = idx.length * idx.length;
  while (idx.length > 3 && guard-- > 0) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const iPrev = idx[(i - 1 + idx.length) % idx.length];
      const iCurr = idx[i];
      const iNext = idx[(i + 1) % idx.length];
      const a = ring[iPrev], b = ring[iCurr], c = ring[iNext];
      if (cross(a, b, c) >= -1e-7) continue; // reflex or collinear in CW negative-area frame
      let hasInside = false;
      for (let j = 0; j < idx.length; j++) {
        const k = idx[j];
        if (k === iPrev || k === iCurr || k === iNext) continue;
        if (ptInTri(ring[k], a, b, c)) {
          hasInside = true;
          break;
        }
      }
      if (!hasInside) {
        tris.push([a, b, c]);
        idx.splice(i, 1);
        clipped = true;
        break;
      }
    }
    if (!clipped) break;
  }
  if (idx.length === 3) tris.push([ring[idx[0]], ring[idx[1]], ring[idx[2]]]);
  return tris;
}

/**
 * Push a world-space quad (2 triangles) defined in local facade basis:
 * Origin at A, +x along unit tangent T (from A to B), +y along +z (up), +d inward (-N).
 */
function addFacadeQuad(out, A, T, N, x0, x1, z0, z1, d0, d1, tag, color, meta) {
  const map = (x, z, d) => [
    A[0] + x * T[0] - d * N[0],
    A[1] + x * T[1] - d * N[1],
    z,
  ];
  const p0 = map(x0, z0, d0);
  const p1 = map(x1, z0, d0);
  const p2 = map(x1, z1, d1);
  const p3 = map(x0, z1, d1);
  // Compute outward face normal from vertices
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
  const nx = e1[1] * e2[2] - e1[2] * e2[1];
  const ny = e1[2] * e2[0] - e1[0] * e2[2];
  const nz = e1[0] * e2[1] - e1[1] * e2[0];
  const len = Math.hypot(nx, ny, nz) || 1;
  const normal = [nx / len, ny / len, nz / len];
  out.push({ p0, p1, p2, normal, tag, color, ...meta });
  out.push({ p0, p1: p2, p2: p3, normal, tag, color, ...meta });
}

function addBoxUVZ(out, A, T, N, x0, x1, z0, z1, dOut, dIn, tag, color, meta) {
  // Front face (facing outward along +N)
  addFacadeQuad(out, A, T, N, x0, x1, z0, z1, -dOut, -dOut, tag, color, meta);
  // Top face (horizontal cap facing +Z)
  const map = (x, z, d) => [A[0] + x * T[0] - d * N[0], A[1] + x * T[1] - d * N[1], z];
  const t0 = map(x0, z1, dIn), t1 = map(x1, z1, dIn), t2 = map(x1, z1, -dOut), t3 = map(x0, z1, -dOut);
  out.push({ p0: t0, p1: t1, p2: t2, normal: [0, 0, 1], tag, color, ...meta });
  out.push({ p0: t0, p1: t2, p2: t3, normal: [0, 0, 1], tag, color, ...meta });
  // Left & Right side caps
  const l0 = map(x0, z0, dIn), l1 = map(x0, z0, -dOut), l2 = map(x0, z1, -dOut), l3 = map(x0, z1, dIn);
  out.push({ p0: l0, p1: l1, p2: l2, normal: [-T[0], -T[1], 0], tag, color, ...meta });
  out.push({ p0: l0, p1: l2, p2: l3, normal: [-T[0], -T[1], 0], tag, color, ...meta });
  const r0 = map(x1, z0, -dOut), r1 = map(x1, z0, dIn), r2 = map(x1, z1, dIn), r3 = map(x1, z1, -dOut);
  out.push({ p0: r0, p1: r1, p2: r2, normal: [T[0], T[1], 0], tag, color, ...meta });
  out.push({ p0: r0, p1: r2, p2: r3, normal: [T[0], T[1], 0], tag, color, ...meta });
}

/**
 * Build one complete full-height modular building from a real NYC footprint ring + dossier metadata.
 */
export function buildModularBuilding(spec) {
  const ring = normalizeRing(spec.ring);
  const area = signedAreaUV(ring);
  if (area >= -1e-4) {
    throw new Error(`Building ${spec.id || spec.bin}: expected CW negative signed area in (u,v), got ${area.toFixed(3)}`);
  }

  const roofM = Math.max(2.6, Number(spec.roofM) || 4.5);
  const floors = Math.max(1, Math.round(spec.floors || Math.max(1, roofM / 3.4)));
  const rng = mul32(spec.seed ?? 1337);
  const palette = {
    wall: spec.palette?.wall ?? [186, 134, 108],
    socle: spec.palette?.socle ?? [138, 134, 130],
    trim: spec.palette?.trim ?? [224, 214, 198],
    glass: spec.palette?.glass ?? [86, 118, 138],
    door: spec.palette?.door ?? [68, 56, 52],
    awning: spec.palette?.awning ?? [142, 70, 62],
    roof: spec.palette?.roof ?? [122, 126, 130],
    parapet: spec.palette?.parapet ?? [164, 154, 140],
  };

  const triangles = [];
  const edgeStats = [];
  const role = spec.role || "commercial";
  const isSouthCurb = Boolean(spec.southCurb);
  const peelThresholdZ = spec.peelThresholdZ ?? 2.6;

  // Floor vertical stack summing strictly to roofM (parapet sits above roofM by parapetH)
  const parapetH = spec.parapetH ?? 0.35;
  const groundH = floors === 1 ? Math.max(2.8, roofM - 0.55) : Math.min(3.8, roofM * 0.34);
  const upperBandH = Math.max(0, roofM - groundH - 0.35);
  const upperFloors = Math.max(0, floors - 1);
  const upperFloorH = upperFloors > 0 ? upperBandH / upperFloors : 0;

  // Classify reflex corners (cross(prev->curr, curr->next) > 0 in CW negative-area frame)
  const n = ring.length;
  const reflex = ring.map((_, i) => {
    const prev = ring[(i - 1 + n) % n];
    const curr = ring[i];
    const next = ring[(i + 1) % n];
    const cr = (curr[0] - prev[0]) * (next[1] - curr[1]) - (curr[1] - prev[1]) * (next[0] - curr[0]);
    return cr > 1e-4;
  });

  const makeMeta = (zBottom, zTop, softFade = false) => ({
    buildingId: spec.id || spec.bin,
    role,
    softFade,
    topOverlay: isSouthCurb && zTop > peelThresholdZ,
    zBottom,
    zTop,
  });

  for (let i = 0; i < n; i++) {
    const A = ring[i];
    const B = ring[(i + 1) % n];
    const du = B[0] - A[0];
    const dv = B[1] - A[1];
    const len = Math.hypot(du, dv);
    if (len < 0.15) continue;

    const T = [du / len, dv / len];
    // Outward normal for CW negative-area polygon in (+u East, +v South):
    const N = [-T[1], T[0]];

    // Determine if this edge faces 37th Ave or a cross street (77th/78th/79th St)
    const midU = (A[0] + B[0]) * 0.5;
    const midV = (A[1] + B[1]) * 0.5;
    const facesAvenue = (midV < 0 && N[1] > 0.7) || (midV > 0 && N[1] < -0.7);
    const facesCrossStreet = Math.abs(N[0]) > 0.7 && len >= 4.0;
    const isStorefrontEdge = (role === "commercial" && facesAvenue) || (role === "post_office" && facesAvenue);
    const isDetailedEdge = facesAvenue || facesCrossStreet;

    const cornerMarginStart = reflex[i] ? 1.5 : 0.45;
    const cornerMarginEnd = reflex[(i + 1) % n] ? 1.5 : 0.45;
    const capacity = Math.max(0, len - cornerMarginStart - cornerMarginEnd);
    const bayWide = spec.bayWide ?? (role === "commercial" ? 3.2 : role === "school" ? 3.0 : 3.0);
    const bayNarrow = spec.bayNarrow ?? (role === "commercial" ? 2.6 : 2.5);
    const bays = isDetailedEdge ? packBays(capacity, bayWide, bayNarrow) : [];

    // Deterministic shuffle only for non-landmark commercial rhythms
    if (role === "commercial" && bays.length > 2) {
      for (let k = bays.length - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        [bays[k], bays[j]] = [bays[j], bays[k]];
      }
    }

    const totalBayW = bays.reduce((a, b) => a + b, 0);
    const residual = Math.max(0, len - totalBayW);
    const leftBuf = residual * 0.5;

    // Choose entrance bay indices (ProceduralToolkit integration formula)
    const entranceSet = new Set();
    if (isStorefrontEdge && bays.length > 0) {
      const interval = role === "commercial" ? 7.0 : 14.0;
      const E = Math.min(bays.length, Math.max(1, Math.floor(len / interval)));
      if (role === "post_office") {
        entranceSet.add(Math.floor(bays.length / 2));
      } else {
        for (let j = 0; j < E; j++) {
          const idxBay = Math.min(bays.length - 1, Math.floor(((j + 1) * (bays.length - E)) / (E + 1)) + j);
          entranceSet.add(idxBay);
        }
      }
    }

    // 1. Base solid wall backing split at peelThresholdZ so south-curb roofs peel cleanly above 2.6m!
    const zSplits = [0];
    if (isSouthCurb && peelThresholdZ > 0.2 && peelThresholdZ < roofM - 0.1) zSplits.push(peelThresholdZ);
    zSplits.push(roofM);

    for (let s = 0; s < zSplits.length - 1; s++) {
      const zs0 = zSplits[s], zs1 = zSplits[s + 1];
      const wallCol = zs1 <= 0.65 ? palette.socle : palette.wall;
      addFacadeQuad(triangles, A, T, N, 0, len, zs0, zs1, 0, 0, "wall", wallCol, makeMeta(zs0, zs1));
    }

    // Stone socle plinth band (0..0.55 m)
    addBoxUVZ(triangles, A, T, N, 0, len, 0, Math.min(0.55, roofM), 0.04, 0, "socle", palette.socle, makeMeta(0, 0.55));

    // Cornice / belt band at top of ground floor & top of roof
    if (floors > 1 && isDetailedEdge) {
      addBoxUVZ(triangles, A, T, N, 0, len, groundH - 0.14, groundH + 0.08, 0.10, 0, "trim", palette.trim, makeMeta(groundH - 0.14, groundH + 0.08));
    }
    // Roofline parapet + coping cap
    addBoxUVZ(triangles, A, T, N, 0, len, roofM - 0.12, roofM + parapetH, 0.12, 0.22, "parapet", palette.parapet, makeMeta(roofM - 0.12, roofM + parapetH));

    // 2. Modular bays along this edge
    let cursor = leftBuf;
    for (let bIdx = 0; bIdx < bays.length; bIdx++) {
      const bw = bays[bIdx];
      const bx0 = cursor;
      const bx1 = cursor + bw;
      cursor = bx1;

      const isEnt = entranceSet.has(bIdx);

      // Ground-floor module
      if (isStorefrontEdge) {
        const margin = 0.22;
        const gx0 = bx0 + margin, gx1 = bx1 - margin;
        const gz0 = isEnt ? 0.08 : 0.62;
        const gz1 = Math.min(groundH - 0.25, isEnt ? 2.45 : 2.65);
        // Frame trim
        addBoxUVZ(triangles, A, T, N, gx0 - 0.07, gx1 + 0.07, gz0 - 0.06, gz1 + 0.07, 0.05, 0, "trim", palette.trim, makeMeta(gz0, gz1));
        // Glazing or recessed entrance door
        addFacadeQuad(
          triangles, A, T, N, gx0, gx1, gz0, gz1, -0.06, -0.06,
          isEnt ? "door" : "glass",
          isEnt ? palette.door : palette.glass,
          makeMeta(gz0, gz1),
        );
        // Commercial storefront awning canopy (tagged G=128 soft fade in Depth16!)
        if (role === "commercial" && gz1 + 0.45 < roofM) {
          const awCol = spec.awningColors
            ? spec.awningColors[bIdx % spec.awningColors.length]
            : palette.awning;
          addBoxUVZ(triangles, A, T, N, bx0 + 0.08, bx1 - 0.08, gz1 + 0.06, gz1 + 0.48, 0.95, 0, "awning", awCol, makeMeta(gz1 + 0.06, gz1 + 0.48, true));
        }
      } else if (isDetailedEdge && groundH >= 2.2) {
        // Non-storefront ground window (school / side street)
        const wx0 = bx0 + 0.55, wx1 = bx1 - 0.55;
        const wz0 = 1.0, wz1 = Math.min(groundH - 0.4, 2.45);
        if (wx1 > wx0 + 0.3 && wz1 > wz0 + 0.4) {
          addBoxUVZ(triangles, A, T, N, wx0 - 0.07, wx1 + 0.07, wz0 - 0.07, wz0 + 0.04, 0.09, 0, "trim", palette.trim, makeMeta(wz0 - 0.07, wz0 + 0.04));
          addFacadeQuad(triangles, A, T, N, wx0, wx1, wz0, wz1, -0.05, -0.05, "glass", palette.glass, makeMeta(wz0, wz1));
        }
      }

      // Upper-floor windows
      for (let f = 0; f < upperFloors; f++) {
        const fBase = groundH + f * upperFloorH;
        const wx0 = bx0 + 0.52, wx1 = bx1 - 0.52;
        const wz0 = fBase + Math.max(0.55, upperFloorH * 0.24);
        const wz1 = Math.min(roofM - 0.32, fBase + upperFloorH * 0.80);
        if (wx1 > wx0 + 0.3 && wz1 > wz0 + 0.45) {
          // Sill & lintel trim
          addBoxUVZ(triangles, A, T, N, wx0 - 0.08, wx1 + 0.08, wz0 - 0.08, wz0 + 0.04, 0.08, 0, "trim", palette.trim, makeMeta(wz0 - 0.08, wz0 + 0.04));
          addBoxUVZ(triangles, A, T, N, wx0 - 0.08, wx1 + 0.08, wz1, wz1 + 0.10, 0.06, 0, "trim", palette.trim, makeMeta(wz1, wz1 + 0.10));
          // Window glass
          addFacadeQuad(triangles, A, T, N, wx0, wx1, wz0, wz1, -0.04, -0.04, "glass", palette.glass, makeMeta(wz0, wz1));
        }
      }
    }

    // Classical Post Office central pediment along its 37th Ave frontage (78-02)
    if (role === "post_office" && facesAvenue && len > 20) {
      const pedW = 12.0;
      const px0 = len * 0.5 - pedW * 0.5;
      const px1 = len * 0.5 + pedW * 0.5;
      addBoxUVZ(triangles, A, T, N, px0, px1, roofM - 0.15, roofM + 0.85, 0.20, 0, "trim", palette.trim, makeMeta(roofM - 0.15, roofM + 0.85));
      // Triangular gable peak
      const map = (x, z, d) => [A[0] + x * T[0] - d * N[0], A[1] + x * T[1] - d * N[1], z];
      const pL = map(px0, roofM + 0.85, -0.20);
      const pR = map(px1, roofM + 0.85, -0.20);
      const pTop = map(len * 0.5, roofM + 2.15, -0.20);
      triangles.push({ p0: pL, p1: pR, p2: pTop, normal: [N[0], N[1], 0], tag: "trim", color: palette.trim, ...makeMeta(roofM + 0.85, roofM + 2.15) });
    }

    edgeStats.push({ edge: i, lengthM: Number(len.toFixed(2)), bays: bays.length, entrances: entranceSet.size, facesAvenue });
  }

  // 3. Flat roof slab at z = roofM (triangulated via ear clipping)
  const roofTris = triangulatePolygonUV(ring);
  for (const [a, b, c] of roofTris) {
    triangles.push({
      p0: [a[0], a[1], roofM],
      p1: [b[0], b[1], roofM],
      p2: [c[0], c[1], roofM],
      normal: [0, 0, 1],
      tag: "roof",
      color: palette.roof,
      ...makeMeta(roofM, roofM + parapetH),
    });
  }

  return {
    id: spec.id || spec.bin,
    bin: spec.bin || null,
    roofM,
    floors,
    ring,
    triangles,
    edgeStats,
  };
}
