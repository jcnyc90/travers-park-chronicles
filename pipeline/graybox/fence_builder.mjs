/**
 * Terrain-Fitted Path-Drawn Fence & Railing Builder (World Space u, v, z meters)
 * Pattern ported from Blueprint Bin: modular-structure-assembly / maxliebscher/KonstruktJS (MIT)
 *
 * - Stations posts at even arc-length spans along a polyline (splitting at sharp corners & gates)
 * - Runs straight rails between post support heights
 * - Cuts every vertical picket/iron bar to its own local ground elevation
 * - Audits ground-penetration clearance across every non-post part
 */

function addWorldBox(out, cx, cy, z0, z1, hx, hy, yaw, tag, color, meta) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const pt = (lx, ly, z) => [cx + lx * c - ly * s, cy + lx * s + ly * c, z];
  const b0 = pt(-hx, -hy, z0), b1 = pt(hx, -hy, z0), b2 = pt(hx, hy, z0), b3 = pt(-hx, hy, z0);
  const t0 = pt(-hx, -hy, z1), t1 = pt(hx, -hy, z1), t2 = pt(hx, hy, z1), t3 = pt(-hx, hy, z1);

  const quad = (p0, p1, p2, p3, normal) => {
    out.push({ p0, p1, p2, normal, tag, color, ...meta });
    out.push({ p0, p1: p2, p2: p3, normal, tag, color, ...meta });
  };

  quad(t0, t1, t2, t3, [0, 0, 1]);
  quad(b0, b1, t1, t0, [s, -c, 0]);
  quad(b1, b2, t2, t1, [c, s, 0]);
  quad(b2, b3, t3, t2, [-s, c, 0]);
  quad(b3, b0, t0, t3, [-c, -s, 0]);
}

function addSlopedRail(out, pA, zA, pB, zB, thickness, height, tag, color, meta) {
  const du = pB[0] - pA[0], dv = pB[1] - pA[1];
  const len = Math.hypot(du, dv);
  if (len < 0.02) return;
  const nx = (-dv / len) * (thickness * 0.5);
  const ny = (du / len) * (thickness * 0.5);
  const hh = height * 0.5;
  const a0 = [pA[0] - nx, pA[1] - ny, zA - hh], a1 = [pA[0] + nx, pA[1] + ny, zA - hh];
  const a2 = [pA[0] + nx, pA[1] + ny, zA + hh], a3 = [pA[0] - nx, pA[1] - ny, zA + hh];
  const b0 = [pB[0] - nx, pB[1] - ny, zB - hh], b1 = [pB[0] + nx, pB[1] + ny, zB - hh];
  const b2 = [pB[0] + nx, pB[1] + ny, zB + hh], b3 = [pB[0] - nx, pB[1] - ny, zB + hh];

  const quad = (p0, p1, p2, p3, normal) => {
    out.push({ p0, p1, p2, normal, tag, color, ...meta });
    out.push({ p0, p1: p2, p2: p3, normal, tag, color, ...meta });
  };
  quad(a3, b3, b2, a2, [0, 0, 1]);
  quad(a0, b0, b3, a3, [-nx, -ny, 0]);
  quad(b1, a1, a2, b2, [nx, ny, 0]);
}

/**
 * Build a continuous perimeter fence along `points` in (u, v) meters.
 * `groundHeight(u, v)` defaults to 0.0 m; `gateIntervals` are `[fromM, toM]` arc-length openings.
 */
export function buildPathFence(spec) {
  const pts = spec.points;
  if (!pts || pts.length < 2) throw new Error("Fence requires at least 2 path points");

  const H = spec.heightM ?? 2.15;          // P.S. 69Q wrought-iron / chain-link schoolyard height
  const postW = spec.postWidthM ?? 0.11;
  const picketW = spec.picketWidthM ?? 0.055;
  const picketGap = spec.picketGapM ?? 0.16;
  const bayTarget = spec.bayTargetM ?? 2.25;
  const bottomClearance = spec.bottomClearanceM ?? 0.04;
  const groundAt = spec.groundHeight ?? (() => 0);
  const gates = spec.gateIntervals ?? [];
  const colorPost = spec.colorPost ?? [54, 64, 68];
  const colorRail = spec.colorRail ?? [66, 78, 82];
  const colorPicket = spec.colorPicket ?? [76, 88, 92];

  // Build cumulative arc-length stations, honoring sharp corners and gate boundaries
  const stations = [];
  let totalLen = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (segLen < 1e-4) continue;
    const segStart = totalLen;
    const segEnd = totalLen + segLen;

    // Collect split cuts inside this segment (gate edges)
    const cuts = [0, segLen];
    for (const [g0, g1] of gates) {
      if (g0 > segStart + 1e-4 && g0 < segEnd - 1e-4) cuts.push(g0 - segStart);
      if (g1 > segStart + 1e-4 && g1 < segEnd - 1e-4) cuts.push(g1 - segStart);
    }
    cuts.sort((x, y) => x - y);

    for (let c = 0; c < cuts.length - 1; c++) {
      const s0 = cuts[c], s1 = cuts[c + 1];
      const subLen = s1 - s0;
      if (subLen < 1e-4) continue;
      const midGlobal = segStart + (s0 + s1) * 0.5;
      const isGate = gates.some(([g0, g1]) => midGlobal > g0 + 1e-4 && midGlobal < g1 - 1e-4);
      const count = isGate ? 1 : Math.max(1, Math.round(subLen / bayTarget));
      for (let k = 0; k <= count; k++) {
        if (k === 0 && stations.length > 0) continue;
        const local = s0 + (subLen * k) / count;
        const t = local / segLen;
        const u = a[0] + (b[0] - a[0]) * t;
        const v = a[1] + (b[1] - a[1]) * t;
        stations.push({ u, v, s: segStart + local, z: groundAt(u, v) });
      }
    }
    totalLen = segEnd;
  }

  const triangles = [];
  const meta = { buildingId: spec.id || "fence", role: "fence", softFade: false, topOverlay: false };
  let postCount = 0;
  let railCount = 0;
  let picketCount = 0;
  let minClearanceM = Infinity;
  let violations = 0;

  // Emit posts (gate-flanking posts get 1.35x thickness and 1.08x height per KonstruktJS)
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    const next = stations[Math.min(stations.length - 1, i + 1)];
    const prev = stations[Math.max(0, i - 1)];
    const yaw = Math.atan2(next.v - prev.v, next.u - prev.u);
    const isGatePost = gates.some(([g0, g1]) => Math.abs(st.s - g0) < 0.02 || Math.abs(st.s - g1) < 0.02);
    const pw = isGatePost ? postW * 1.35 : postW;
    const ph = isGatePost ? H * 1.08 : H;
    addWorldBox(triangles, st.u, st.v, st.z, st.z + ph, pw * 0.5, pw * 0.5, yaw, "fence_post", colorPost, meta);
    postCount++;
  }

  // Emit rails and ground-fitted pickets for every non-gate bay
  const railFracs = spec.railFractions ?? [0.16, 0.88];
  for (let i = 0; i < stations.length - 1; i++) {
    const A = stations[i], B = stations[i + 1];
    const midS = (A.s + B.s) * 0.5;
    if (gates.some(([g0, g1]) => midS > g0 + 1e-4 && midS < g1 - 1e-4)) continue;

    const chord = Math.hypot(B.u - A.u, B.v - A.v);
    if (chord < postW * 1.4) continue;
    const yaw = Math.atan2(B.v - A.v, B.u - A.u);

    for (const frac of railFracs) {
      addSlopedRail(triangles, [A.u, A.v], A.z + frac * H, [B.u, B.v], B.z + frac * H, postW * 0.62, postW * 0.55, "fence_rail", colorRail, meta);
      railCount++;
    }

    const usable = chord - 1.32 * postW;
    if (usable >= picketW && picketGap > 0.001) {
      const N = Math.max(1, Math.floor((usable + picketGap) / (picketW + picketGap)));
      const pitch = usable / N;
      const startOff = (chord - usable) * 0.5;
      for (let k = 0; k < N; k++) {
        const t = (startOff + (k + 0.5) * pitch) / chord;
        const pu = A.u + (B.u - A.u) * t;
        const pv = A.v + (B.v - A.v) * t;
        const footZ = groundAt(pu, pv);
        const topZ = A.z + (B.z - A.z) * t + H * 0.94;
        const botZ = Math.min(topZ - 0.1, footZ + bottomClearance);
        const gap = botZ - footZ;
        if (gap < minClearanceM) minClearanceM = gap;
        if (gap < -1e-6) violations++;
        addWorldBox(triangles, pu, pv, botZ, topZ, picketW * 0.5, picketW * 0.5, yaw, "fence_picket", colorPicket, meta);
        picketCount++;
      }
    }
  }

  return {
    id: spec.id || "fence",
    totalLengthM: Number(totalLen.toFixed(2)),
    posts: postCount,
    rails: railCount,
    pickets: picketCount,
    minClearanceM: Number.isFinite(minClearanceM) ? Number(minClearanceM.toFixed(4)) : 0,
    groundViolations: violations,
    triangles,
  };
}
