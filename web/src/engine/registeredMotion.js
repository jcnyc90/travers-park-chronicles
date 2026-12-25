// D05. Each cel carries its own ground origin and anatomy. No silhouette scan.
// Load and validate every cel once, including the idle and transition strips.
function prepare(clip, image) {
  const { w, h, anchorX, anchorY, frames } = clip;
  const fail = (why) => {
    throw new Error(clip.file + " " + why);
  };
  if (
    !frames.length ||
    image.naturalWidth !== w * frames.length ||
    image.naturalHeight !== h ||
    !Number.isInteger(anchorX) ||
    !Number.isInteger(anchorY) ||
    anchorX < 0 ||
    anchorX >= w ||
    anchorY < 0 ||
    anchorY >= h
  )
    fail("registration");
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const cels = frames.map((pose, col) => {
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(image, col * w, 0, w, h, 0, 0, w, h);
    const u32 = new Uint32Array(ctx.getImageData(0, 0, w, h).data.buffer);
    const { plants, liftPx } = pose;
    const valid = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < w && y >= 0 && y < h;
    if (!valid(...pose.pelvis) || !valid(...pose.crown) || !(u32[pose.pelvis[1] * w + pose.pelvis[0]] >>> 24))
      fail(pose.key + " anatomy");
    if (!Number.isInteger(liftPx) || liftPx < 0 || Boolean(liftPx) === Boolean(plants.length))
      fail(pose.key + " inconsistent support and lift");
    const feet = new Set();
    for (const { foot, x, y, stage } of plants) {
      if (
        !foot ||
        feet.has(foot) ||
        !["heel", "flat", "toe"].includes(stage) ||
        !valid(x, y) ||
        u32[y * w + x] >>> 24 < 128
      )
        fail(pose.key + " invalid support " + foot);
      feet.add(foot);
    }
    const support = { col, key: pose.key, plants, airborne: !plants.length, liftPx };
    const radius = Math.ceil(w * 0.14),
      alpha = new Uint8Array((2 * radius + 1) * w);
    function shade(cx, cy, rx, ry, opacity) {
      for (let dy = -radius; dy <= radius; dy++)
        for (let x = 0; x < w; x++) {
          const a = Math.max(0, 1 - ((x - cx) / rx) ** 2 - ((dy - cy) / ry) ** 2);
          const i = (dy + radius) * w + x;
          alpha[i] = Math.max(alpha[i], Math.round(a * a * opacity));
        }
    }
    shade(anchorX, 0, w * 0.235, w * 0.075, plants.length ? 76 : 45);
    for (const p of plants) shade(p.x, p.y - anchorY + 1, 9, 4, 151);
    return { w, h, anchorX, anchorY, u32, shadow: { radius, alpha }, support, pose };
  });
  return { ...clip, cels };
}

export function registeredMotion(model, images, projection) {
  if (
    model.surface !== "localFloorZ" ||
    !(model.pushMeters > 0) ||
    !(model.lockRadiusPx >= 0) ||
    !Array.isArray(model.axis) ||
    Math.abs(Math.hypot(...model.axis) - 1) > 1e-6
  )
    throw Error("Invalid ground registration");
  for (const [field, n] of Object.entries(model.projection)) {
    if (Math.abs(n - projection[field]) > 0.001 || !Number.isFinite(projection[field]))
      throw Error("Motion projection mismatch");
  }
  const clips = {};
  for (const name of ["idle", "start", "stop", "walk", "jog"]) {
    const clip = model.clips[name];
    if (name === "walk" || name === "jog") {
      if (!(clip.strideMeters > 0 && clip.fps > 0)) throw Error("Missing travel timing");
    } else
      for (const [i, f] of clip.frames.entries()) {
        if (f.opens) {
          if (
            name !== "start" ||
            !i ||
            i !== clip.frames.length - 1 ||
            !model.clips.walk.frames.some((p) => p.key === f.opens)
          )
            throw Error("Invalid first step");
        } else if (!Number.isInteger(f.ticks) || f.ticks < 1) throw Error("Invalid pose duration");
      }
    clips[name] = prepare(clip, images[clip.file]);
  }
  const states = new WeakMap();
  const { originX, originY, tileW, tileH } = projection;
  const [du, dv] = model.axis;
  const travelX = ((du - dv) * tileW) / 2,
    travelY = ((du + dv) * tileH) / 2;
  const applies = (actor) => actor.facing === model.heading;

  function sample(actor, distance, seconds, boost) {
    let state = states.get(actor);
    if (!state || !seconds) {
      state = { moving: false, ticks: 0, startMeters: 0, frame: {} };
      states.set(actor, state);
    }
    const moving = distance > 0;
    if (moving !== state.moving) {
      state.opening = null;
      state.index = 0;
      state.ticks = 0;
      state.startMeters = 0;
      state.transition = moving ? "start" : "stop";
      state.moving = moving;
    }
    const gait = boost ? "jog" : "walk";
    const clip = clips[gait];
    actor.gait = gait;
    actor.strideMeters = clip.strideMeters;
    if (moving) {
      const phase = actor.stridePhase + distance / clip.strideMeters;
      actor.strideCount += Math.floor(phase);
      actor.stridePhase = phase % 1;
      actor.distanceMeters += distance;
    }

    let name = state.transition || (moving ? gait : "idle");
    let cel,
      frac = 0;
    if (state.transition || !moving) {
      const cels = clips[name].cels;
      cel = cels[state.index ?? 0];
      state.ticks += seconds * 60;
      state.startMeters += distance;
      if (state.ticks >= cel.pose.ticks - 1e-8 || (name === "start" && state.startMeters >= model.pushMeters)) {
        state.ticks = 0;
        state.index = ((state.index ?? 0) + 1) % cels.length;
        if (cels[state.index].pose.opens) {
          state.opening = cels[state.index];
          state.index = 0;
        }
        if (state.index === 0) state.transition = null;
      }
    } else {
      const beat = actor.stridePhase * clip.cels.length;
      cel = clip.cels[Math.floor(beat)];
      frac = beat % 1;
    }
    // Centre each planted drawing on its distance interval. Compensate only
    // on the ground plane. Terrain still follows the real capsule at 60 Hz.
    // Free flight travels with the body, never with the shadow of a foot.
    const travel = moving && name === gait;
    // Use the authored first step only for its matching beat. No added
    // ticks or reset of the distance clock on a restart or speed change.
    if (state.opening) {
      if (travel && cel.pose.key === state.opening.pose.opens) {
        cel = state.opening;
        name = "start";
      } else if (travel) state.opening = null;
    }
    const airborne = cel.support.airborne;
    const hold = travel ? clip.strideMeters / clip.cels.length : 0;
    const lead = !travel && name === "start" ? -state.startMeters : airborne ? 0 : (0.5 - frac) * hold;
    const x = Math.round(originX + ((actor.u - actor.v) * tileW) / 2);
    const y = Math.round(originY + ((actor.u + actor.v) * tileH) / 2);
    let dx = Math.round(lead * travelX),
      dy = Math.round(lead * travelY);
    const lift = airborne ? Math.round(cel.pose.liftPx * Math.sin(Math.PI * frac)) : 0;
    const frame = state.frame;
    // Retain the planted pad or heel when the next drawing carries it.
    // Never chase a distant point after an interrupted stride or a turn.
    // At a speed change a pad can already be loaded before the centre
    // of the new, longer beat. Keep that contact for the rest of this
    // drawing only, within half a beat. Retain the original gait phase.
    const carry = travel && clips[frame.clip]?.strideMeters > 0 && frame.clip !== name;
    if (frame.support !== cel.support) state.carry = false;
    if (!airborne && frame.support) {
      for (const point of cel.support.plants) {
        const old = frame.support.plants.find((p) => p.foot === point.foot);
        if (!old || old.stage === "toe" || point.stage === "toe") continue;
        const tx = state.x + old.x - point.x - x;
        const ty = state.y + old.y - point.y - y;
        const radius =
          carry || state.carry
            ? Math.max(model.lockRadiusPx, (hold * Math.hypot(travelX, travelY)) / 2)
            : model.lockRadiusPx;
        const refDx = !moving ? state.x - x : dx;
        const refDy = !moving ? state.y - y : dy;
        if (Math.hypot(tx - refDx, ty - refDy) <= radius) {
          if (carry) state.carry = true;
          dx = tx;
          dy = ty;
          break;
        }
      }
    }
    if (frame.support !== cel.support) {
      const lost = frame.support?.plants.find((p) => !cel.support.plants.some((q) => q.foot === p.foot));
      if (lost) {
        actor.liftCount++;
        actor.lastLift = {
          foot: lost.foot,
          liftPhase: actor.stridePhase,
          strideCount: actor.strideCount,
          u: actor.u,
          v: actor.v,
          z: actor.z,
        };
      }
      Object.assign(frame, cel);
      frame.clip = name;
    }
    frame.anchorX = cel.anchorX - dx;
    frame.anchorY = cel.anchorY - dy + lift;
    frame.shadowOffsetY = dy;
    state.x = x + dx;
    state.y = y + dy;
    actor.support = frame.support;
  }
  function support(phase, moving, gait) {
    if (!moving) return clips.idle.cels[0].support;
    const { cels } = clips[gait];
    return cels[Math.floor((((phase % 1) + 1) % 1) * cels.length)].support;
  }
  return {
    model,
    clips,
    hasHeading: (heading) => heading === model.heading,
    clipsFor: () => clips,
    applies,
    sample,
    support,
    reset: (actor) => states.delete(actor),
    frame: (actor) => states.get(actor)?.frame,
  };
}

/**
 * Multi-heading wrapper so SE, NW, E, W, N, S, NE, and SW plug straight into
 * the same engine API without rewriting callers or discarding single-heading pilots.
 */
export function createMultiHeadingMotion(motionsByHeading) {
  const entries = Object.entries(motionsByHeading).filter(([, m]) => Boolean(m));
  if (!entries.length) throw Error("createMultiHeadingMotion requires at least one heading");
  const active = new WeakMap();
  const byHeading = Object.fromEntries(entries);
  const pick = (heading) => Object.hasOwn(byHeading, heading) ? byHeading[heading] : null;
  const first = entries[0][1];
  return {
    model: first.model,
    clips: first.clips,
    headings: Object.keys(byHeading),
    hasHeading: (heading) => Boolean(pick(heading)),
    clipsFor: (heading) => pick(heading)?.clips ?? null,
    applies: (actor) => Boolean(pick(actor.facing)),
    sample(actor, distance, seconds, boost) {
      const m = pick(actor.facing);
      if (!m) return;
      const prev = active.get(actor);
      if (prev && prev !== m) prev.reset(actor);
      active.set(actor, m);
      return m.sample(actor, distance, seconds, boost);
    },
    support: (phase, moving, gait, heading) => (pick(heading) ?? first).support(phase, moving, gait),
    reset(actor) {
      active.delete(actor);
      for (const [, m] of entries) m.reset(actor);
    },
    frame: (actor) => (active.get(actor) ?? pick(actor.facing))?.frame(actor),
  };
}
