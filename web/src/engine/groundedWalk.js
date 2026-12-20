// Bake a stance and swing for each limb once. All displacement comes from
// the same ground-plane projection as the walker's distance clock.
import { drawLimb, readPart } from "./strideRig.js";

const tau = 2 * Math.PI;
const smooth = (x) => x * x * (3 - 2 * x);

function curve(points, t) {
  let i = 1;
  while (i < points.length - 1 && t > points[i][0]) i++;
  const [a, b] = points[i - 1],
    [c, d] = points[i];
  return b + (d - b) * smooth(Math.max(0, Math.min(1, (t - a) / (c - a))));
}

function composite(base, radius) {
  const { w, anchorX, anchorY } = base,
    h = base.h + radius;
  const u32 = new Uint32Array(w * h);
  const alpha = new Uint8Array((2 * radius + 1) * w);
  function put(x, y, pixel, far = false) {
    if (!(pixel >>> 24)) return;
    x = Math.round(x);
    y = Math.round(y);
    if (x < 0 || x >= w || y < 0 || y >= h) throw Error("Walk pose clipped");
    u32[y * w + x] = far
      ? (pixel & 0xff000000) | (((pixel >>> 1) & 0x7f7f7f) + ((pixel >>> 2) & 0x3f3f3f))
      : pixel;
  }
  function shade(x, y, rx, ry, strength) {
    for (let j = Math.max(-radius, Math.ceil(y - anchorY - ry)); j <= Math.min(radius, y - anchorY + ry); j++)
      for (let i = Math.max(0, Math.ceil(x - rx)); i <= Math.min(w - 1, x + rx); i++) {
        const k = (j + radius) * w + i;
        const m = 1 - ((i - x) / rx) ** 2 - ((j + anchorY - y) / ry) ** 2;
        if (m > 0) alpha[k] = Math.max(alpha[k], Math.round(strength * m * m));
      }
  }
  shade(anchorX, anchorY - 2, w * 0.26, w * 0.12, 67);
  return { put, shade, frame: { w, h, anchorX, anchorY, u32, shadow: { radius, alpha } } };
}

// Keep a real sole pixel pinned through the roll. The ankle follows an arc
// about the heel on arrival and the toe on release. Inverse sampling avoids
// holes when rotating the small shoe patch.
function rollShoe(base, spec, px, py, pivot, angle) {
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const [u, v] = pivot;
  const dx = spec.ankle[0] - u,
    dy = spec.ankle[1] - v;
  const ankle = [px + dx * c - dy * s, py + dx * s + dy * c];
  function paint(put, far) {
    for (let y = -16; y <= 16; y++)
      for (let x = -16; x <= 16; x++) {
        const i = u + Math.round(x * c + y * s),
          j = v + Math.round(y * c - x * s);
        if (i < spec.x || i >= spec.x + spec.width || j < spec.y || j >= spec.y + spec.height) continue;
        put(px + x, py + y, base.u32[j * base.w + i], far);
      }
  }
  return { ankle, paint };
}

// Sample clothing or fur along each bone in its own coordinates. A bent
// shin must keep its full thickness even when it is nearly horizontal.
function bone(put, rows, a, b, lo, hi, far) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const cos = (b[1] - a[1]) / length,
    sin = (b[0] - a[0]) / length;
  const x0 = Math.floor(Math.min(a[0], b[0])) - 7,
    x1 = Math.ceil(Math.max(a[0], b[0])) + 7;
  const y0 = Math.floor(Math.min(a[1], b[1])) - 7,
    y1 = Math.ceil(Math.max(a[1], b[1])) + 7;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const t = (x - a[0]) * sin + (y - a[1]) * cos;
      const dx = Math.round((x - a[0]) * cos - (y - a[1]) * sin);
      const cap = Math.max(-t, t - length, 0);
      if (cap > 0 && ((hi === 1 && t > length + 0.4) || cap * cap + dx * dx > 13)) continue;
      const s = Math.max(0, Math.min(1, t / length));
      const row = rows[Math.round((lo + (hi - lo) * s) * (rows.length - 1))];
      const sample = row.find(([offset]) => offset === dx);
      if (sample) put(x, y, sample[1], far);
    }
}

function flex(put, rows, hip, knee, ankle, far) {
  bone(put, rows, hip, knee, 0, 0.5, far);
  bone(put, rows, knee, ankle, 0.5, 1, far);
}

function walkerPose(sheet, rig, dir, spec, project) {
  const base = sheet.idle[dir],
    view = rig.views[dir];
  const arm = readPart(sheet.byDir, spec.sleeve);
  const leg = readPart(sheet.byDir, view.leg),
    inside = readPart(sheet.byDir, view.inside);
  const { stance, shoe } = spec;
  const [, d] = view.axis;
  const body = [];
  const left = view.body.map(([a, b]) => [a, b]);
  const right = view.body.map(([a, , b]) => [a, b]);
  for (let y = 0; y <= view.body.at(-1)[0]; y++) {
    const l = Math.round(curve(left, y));
    const r = Math.round(curve(right, y));
    for (let x = l; x <= r; x++) body.push([x, y, base.u32[y * base.w + x]]);
  }
  return (phase) => {
    const { frame, put, shade } = composite(base, rig.shadowRadius);
    const sway = Math.round(-Math.sin(tau * phase) * rig.sway);
    const shoulderTurn = Math.cos(tau * (phase - 0.05));
    const down = Math.round(1.45 * Math.cos(2 * tau * (phase - 0.045)));
    const contacts = [];
    function drawLeg(side) {
      const far = side < 0,
        start = far ? 0.5 : 0;
      const t = (phase - start + 1) % 1;
      const swing = Math.max(0, (t - stance) / (1 - stance));
      const lift = Math.sin(swing * Math.PI) ** 2;
      const forward = 0.245 - t + smooth(swing) + 0.056 * Math.sin(tau * swing);
      const [x, y] = project(forward, side * spec.track);
      const stage = t < 0.09 ? "heel" : t < 0.34 ? "flat" : "toe";
      const pivot = stage === "heel" || t > 0.83 ? shoe.heel : shoe.toe;
      const angle = curve(spec.roll, t);
      const px = Math.round(base.anchorX + x + pivot[0] - shoe.center[0]);
      const py = Math.round(base.anchorY + spec.groundOffset + y + pivot[1] - shoe.center[1] - 6 * lift);
      const foot = rollShoe(base, shoe, px, py, pivot, angle);
      const twist = 2.3 * Math.cos(tau * (t - 0.025));
      const hip = [base.anchorX + sway - d * side * spec.track + twist, rig.hip + down - 2];
      const bend = curve(spec.knee, t);
      const knee = [hip[0] + bend, rig.hip + down + 15 + bend * 0.38 - 4 * lift + side * 1.4];
      flex(put, far ? inside : leg, hip, knee, foot.ankle, far);
      foot.paint(put, far);
      shade(px, py + 6 * lift, 10, 4, 190 - 157 * lift);
      if (t < stance)
        contacts.push({
          foot: far ? "left" : "right",
          stage,
          x: px,
          y: py,
          startPhase: start,
          liftPhase: start + stance,
          age: t,
          pivot: pivot === shoe.heel ? "heel" : "toe",
        });
    }
    function drawArm(side) {
      const amount = -side * shoulderTurn;
      const x = base.anchorX + sway - side * d * (rig.shoulder + 2);
      const y = rig.armTop + down + side * 2;
      drawLimb(
        put,
        arm,
        [x, y],
        [x + amount * 6 - 2 * side - 3, y + 16],
        [x + amount * 12 - 3 * side + 3, y + 33 + amount - 3 * amount ** 2],
        side,
        side < 0,
      );
    }
    drawArm(-1);
    drawLeg(-1);
    drawLeg(1);
    for (const [x, y, p] of body) {
      const turn = y < 40 ? 0 : Math.round(shoulderTurn * Math.sin((Math.PI * (y - 40)) / 34));
      put(x + sway + turn, y + down, p);
    }
    drawArm(1);
    return { frame, contacts };
  };
}

function companionPose(sheet, rig, dir, spec, project) {
  const base = sheet.idle[dir];
  const fore = readPart(sheet.byDir, spec.fore),
    hind = readPart(sheet.byDir, spec.hind);
  const body = [];
  for (let x = 0; x < base.w; x++) {
    const end = Math.round(curve(spec.belly, x));
    for (let y = 0; y <= end; y++) body.push([x, y, base.u32[y * base.w + x]]);
  }
  return (phase) => {
    const { frame, put, shade } = composite(base, 14);
    const contacts = [];
    const down = Math.round(Math.cos(2 * tau * (phase - 0.08)));
    function drawLeg({ foot, start, hip, plant, rear, far }) {
      const t = (phase - start + 1) % 1;
      const swing = Math.max(0, (t - spec.stance) / (1 - spec.stance));
      const lift = Math.sin(Math.PI * swing) ** 2;
      const [dx, dy] = project(spec.stance / 2 - t + smooth(swing), 0);
      const x = Math.round(plant[0] + dx),
        y = Math.round(plant[1] + dy - 3 * lift);
      const root = [hip[0], hip[1] + down];
      const joint = [
        root[0] + dx * 0.32 + (rear ? -3 : 1) + (rear ? -1 : 4) * lift,
        root[1] + (y - root[1]) * 0.57,
      ];
      flex(put, rear ? hind : fore, root, joint, [x - 1, y - 2], far);
      for (let i = 0; i < 4; i++)
        for (const [offset, color] of fore.at(i - 4)) put(x + offset, y - 3 + i, color, far);
      shade(x, y + 3 * lift, 7, 3.5, 180 - 150 * lift);
      if (t < spec.stance)
        contacts.push({
          foot,
          x,
          y,
          age: t,
          startPhase: start,
          liftPhase: start + spec.stance,
          stage: "flat",
          pivot: "pad",
        });
    }
    for (const limb of spec.legs) if (limb.far) drawLeg(limb);
    for (const [x, y, p] of body) {
      const curl =
        x < spec.tail[0] && y < spec.tail[1]
          ? Math.round((spec.tail[1] - y) * 0.14 * Math.sin(tau * phase - 0.09 * y))
          : 0;
      put(x + curl, y + down, p);
    }
    for (const limb of spec.legs) if (!limb.far) drawLeg(limb);
    return { frame, contacts };
  };
}

export function buildWalkStudy(walker, companion, rig, projection) {
  const { dir, walker: human, companion: dog } = rig.walkStudy;
  const [f, d] = rig.views[dir].axis;
  const scale = projection.tileW / Math.SQRT2,
    pitch = projection.tileH / projection.tileW;
  for (const [sheet, spec, make] of [
    [walker, human, walkerPose],
    [companion, dog, companionPose],
  ]) {
    function project(travel, lateral) {
      const reach = travel * spec.strideMeters * scale;
      return [f * reach - d * lateral, pitch * (d * reach + f * lateral)];
    }
    const pose = make(sheet, rig, dir, spec, project);
    const frames = [],
      supports = [];
    for (let col = 0; col < spec.count; col++) {
      const { frame, contacts } = pose((col + 0.5) / spec.count);
      contacts.sort((a, b) => a.age - b.age);
      if (!contacts.length) throw Error("Walk has an unsupported pose");
      frames.push(frame);
      supports.push({ ...contacts[0], col, plants: contacts });
    }
    const restContact = sheet.resolveSupport(dir, 0, false);
    const group = (sheet.clipsByDir[dir] ||= {});
    group.walk = {
      frames,
      strideMeters: spec.strideMeters,
      idleFrame: sheet.idle[dir],
      contacts: { supports, restContact },
    };
  }
}
