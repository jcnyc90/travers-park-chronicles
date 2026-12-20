import { stridePose } from "./stridePose.js";

// Coordinates describe the existing sheet at its original resolution. Sample
// the original ink along a limb's centerline between the authored joints.
function between(a, b, t) { return a + (b - a) * t; }
function sample(curve, y) {
  const i = curve.findIndex(p => p[0] >= y);
  if (i < 0) return curve.at(-1).slice(1);
  if (!i) return curve[0].slice(1);
  const a = curve[i - 1], b = curve[i];
  return b.slice(1).map((v, k) => between(a[k+1], v, (y - a[0]) / (b[0] - a[0])));
}
export function readPart(source, spec) {
  const frame = source[spec.dir][spec.col];
  const rows = [];
  for (let y = spec.path[0][0]; y <= spec.path.at(-1)[0]; y++) {
    const [cx, radius] = sample(spec.path, y);
    const row = [];
    for (let x = -Math.round(radius); x <= Math.round(radius); x++) {
      const color = frame.u32[y * frame.w + Math.round(cx) + x];
      if (color >>> 24 >= 128) row.push([x, color]);
    }
    rows.push(row);
  }
  return rows;
}

export function drawLimb(put, rows, a, b, c, flip, far) {
  // Scan the two bone spans from joint to joint, including the knee/elbow.
  const height = Math.round(c[1]) - Math.round(a[1]);
  const joint = Math.max(1, Math.min(height - 1, Math.round(b[1]) - Math.round(a[1])));
  for (let i = 0; i <= height; i++) {
    const t = i < joint ? i / joint : (i - joint) / (height - joint);
    const x = Math.round(i < joint ? between(a[0], b[0], t) : between(b[0], c[0], t));
    const row = rows[Math.round(((i < joint ? 0 : 1) + t) * (rows.length - 1) / 2)];
    for (const [dx, pixel] of row) {
      put(x + dx * flip, Math.round(a[1]) + i, pixel, far);
    }
  }
}

function footShadow(w, pose, rig) {
  const radius = rig.shadowRadius, alpha = new Uint8Array((2 * radius + 1) * w);
  function shade(x, y, rx, ry, intensity) {
    for (let j = Math.max(-radius, Math.ceil(y - ry)); j <= Math.min(radius, y + ry); j++) {
      for (let i = Math.max(0, Math.ceil(x - rx)); i <= Math.min(w - 1, x + rx); i++) {
        const d = 1 - ((i-x)/rx) ** 2 - ((j-y)/ry) ** 2;
        const k = (j + radius) * w + i;
        if (d > 0) alpha[k] = Math.max(alpha[k], Math.round(intensity * d * d));
      }
    }
  }
  shade(w/2, -2, 27, 13, 73);
  for (const leg of pose.legs) shade(w/2 + leg.ankleX, leg.groundY, 10, 4 + leg.lift * 3, 180 - 145 * leg.lift);
  return {alpha, radius};
}

function assemble(base, parts, rig, view, pose, mirror) {
  // Pad the buffer below the anchor for the nearer shoe on sloping screen axes.
  const { w, anchorX, anchorY } = base, h = base.h + rig.shadowRadius;
  const u32 = new Uint32Array(w * h);
  function put(x, y, color, far = false) {
    if (x < 0 || x >= w || y < 0 || y >= h) throw Error("Stride exceeds sprite buffer");
    const i = y * w + (mirror ? w - 1 - x : x);
    u32[i] = far ? (color & 0xff000000) | ((color >>> 1) & 0x7f7f7f) + ((color >>> 2) & 0x3f3f3f) : color;
  }
  const { rise, sway, legs } = pose, [forward, depth] = view.axis;
  const legX = leg => anchorX + Math.round(leg.ankleX);
  const legY = leg => anchorY + Math.round(leg.soleY);
  function drawLeg(leg) {
    const far = leg.side < 0 && forward > 0;
    const flip = leg.side < 0 && forward < 1 ? -1 : 1;
    const hip = [anchorX + leg.hipX, rig.hip + rise - 2];
    const knee = [anchorX + leg.kneeX, rig.hip + leg.kneeY];
    const ankle = [legX(leg), legY(leg) - parts.shoe.length + 2];
    const inside = leg.side < 0 && parts.inside;
    drawLimb(put, inside || parts.leg, hip, knee, ankle, inside ? 1 : flip, far);
    for (const [j, row] of parts.shoe.entries()) {
      for (const [dx, pixel] of row) put(legX(leg) + dx * (forward ? 1 : flip), legY(leg) + j - parts.shoe.length + 1, pixel, far);
    }
  }
  function drawArm(leg) {
    const side = leg.side;
    const shoulder = [anchorX + sway - side * depth * rig.shoulder, rig.armTop + rise + side * forward * 2];
    const elbow = [shoulder[0] + forward * (leg.arm * .52 - 2) - depth * side * 2, shoulder[1] + 16];
    const hand = [shoulder[0] + forward * leg.arm - depth * side * 4,
      shoulder[1] + 35 - leg.arm ** 2 / 48 + depth * leg.arm * .42];
    drawLimb(put, parts.arm, shoulder, elbow, hand, side, side < 0 && forward > 0);
  }
  drawArm(legs[1]);
  drawLeg(legs[1]);
  drawLeg(legs[0]);
  for (const [x, y, color] of parts.body) put(x + sway, y + rise, color);
  drawArm(legs[0]);
  const lead = legs.find(leg => leg.t < .5);
  const sole = parts.shoe.at(-1);
  const contactX = legX(lead) + sole[Math.floor(sole.length / 2)][0] * (forward ? 1 : lead.side);
  const x = mirror ? w - 1 - contactX : contactX, y = legY(lead);
  if (u32[y * w + x] >>> 24 < 128) throw Error("Missing shoe contact");
  const cameraPose = mirror ? { legs: legs.map(leg => ({...leg, ankleX: -leg.ankleX - 1})) } : pose;
  const shadow = footShadow(w, cameraPose, rig);
  return {frame: {w, h, anchorX, anchorY, u32, shadow}, x, y};
}

// Bake the review poses once at scene load. Rendering and collision stay independent.
export function buildStrideRig(sprites, rig, projection) {
  const { byDir, idle } = sprites;
  const arm = readPart(byDir, rig.arm);
  for (const [dir, spec] of Object.entries(rig.views)) {
    const mirror = typeof spec === "string";
    const view = mirror ? rig.views[spec] : spec;
    const base = idle[dir];
    const parts = {arm, body: [], inside: view.inside && readPart(byDir, view.inside), leg: readPart(byDir, view.leg), shoe: readPart(byDir, view.shoe)};
    for (let y = 0; y <= view.body.at(-1)[0]; y++) {
      const [left, right] = sample(view.body, y);
      for (let x = Math.round(left); x <= Math.round(right); x++) {
        const pixel = base.u32[y * base.w + (mirror ? base.w - 1 - x : x)];
        if (pixel >>> 24) parts.body.push([x, y, pixel]);
      }
    }
    const restContact = sprites.resolveSupport(dir, 0, false);
    const group = sprites.clipsByDir[dir] = {};
    for (const [name, gait] of Object.entries(rig.gaits)) {
      if (rig.walkStudy?.dir === dir && name === "walk") continue;
      const frames = [], supports = [];
      for (let col = 0; col < gait.count; col++) {
        const phase = (col + .5) / gait.count;
        const pose = stridePose(rig, projection, view, gait, mirror ? (phase + .5) % 1 : phase);
        const {frame, x, y} = assemble(base, parts, rig, view, pose, mirror);
        frames.push(frame);
        const half = phase < .5 ? 0 : .5, t = phase - half;
        const stage = t < gait.roll ? "heel" : t < gait.stance - gait.roll ? "flat" : "toe";
        supports.push({
          x, y, stage, col, foot: half === 0 ? "right" : "left",
          startPhase: half, liftPhase: half + gait.stance, airborne: t >= gait.stance,
        });
      }
      group[name] = { frames, strideMeters: gait.strideMeters, idleFrame: idle[dir], contacts: { restContact, supports } };
    }
  }
}
