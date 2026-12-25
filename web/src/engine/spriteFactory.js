/**
 * Pre-Baked 8-Direction (360°) Sprite Sheet Cache (ARCHITECTURE.md §4)
 * Slices real nb3-pixel-character-craft PNG sprite sheets (iso8 / quad_iso8) once at startup
 * into cached Uint32Array buffers with explicit foot anchors for zero-GC pixel-exact Depth16 blitting.
 */
export const ISO8_DIRS = ["s", "se", "e", "ne", "n", "nw", "w", "sw"];
export const CONTACT_STAGES = ["heel", "flat", "toe"];

function isValidContactPoint(point, cellW, cellH, frame, label) {
  if (!point || typeof point !== "object") {
    throw new Error(`Missing contact descriptor: ${label}`);
  }
  const { stage, x, y } = point;
  if (!CONTACT_STAGES.includes(stage)) {
    throw new Error(`Invalid contact stage "${stage}": ${label}`);
  }
  if (!Number.isInteger(x) || x < 0 || x >= cellW || !Number.isInteger(y) || y < 0 || y >= cellH) {
    throw new Error(`Contact point out of bounds (${x}, ${y}): ${label}`);
  }
  if ((frame.u32[y * cellW + x] >>> 24) < 128) {
    throw new Error(`Contact point (${x}, ${y}) is transparent: ${label}`);
  }
}

/**
 * Validates authored rest and rolling gait contacts against grounded cached frames.
 * Returns pre-frozen lookup structures so runtime contact queries allocate zero objects.
 */
export function validateSpriteContacts(byDir, idle, meta) {
  const { cellW, cellH, cols, dirs, idleFrames, contacts, restContacts } = meta;
  if (!Array.isArray(contacts) || contacts.length === 0) {
    throw new Error("Missing or empty sprite contacts array");
  }
  if (!restContacts || typeof restContacts !== "object" || Array.isArray(restContacts)) {
    throw new Error("Missing sprite restContacts map");
  }

  const restByDir = {};
  for (let row = 0; row < dirs.length; row++) {
    const dir = dirs[row];
    const rc = Object.hasOwn(restContacts, dir) ? restContacts[dir] : null;
    if (!rc || typeof rc.foot !== "string" || !rc.foot.trim()) {
      throw new Error(`Missing rest contact foot for direction "${dir}"`);
    }
    const idleFrame = idle[dir];
    if (!idleFrame) throw new Error(`Missing grounded idle frame for direction "${dir}"`);
    isValidContactPoint(rc, cellW, cellH, idleFrame, `rest ${dir}`);
    restByDir[dir] = Object.freeze({
      foot: rc.foot,
      stage: rc.stage,
      x: rc.x,
      y: rc.y,
      col: idleFrames?.[row] ?? 0,
      startPhase: 0,
      liftPhase: 1,
    });
  }
  Object.freeze(restByDir);

  let prevLift = 0;
  const intervals = [];
  for (let i = 0; i < contacts.length; i++) {
    const entry = contacts[i];
    if (!entry || typeof entry.foot !== "string" || !entry.foot.trim()) {
      throw new Error(`Contact interval ${i} missing foot name`);
    }
    const { foot, startPhase, liftPhase, poses } = entry;
    if (!Number.isFinite(startPhase) || !Number.isFinite(liftPhase) || startPhase < 0 || liftPhase > 1 || !(startPhase < liftPhase)) {
      throw new Error(`Contact interval ${i} has invalid phase bounds [${startPhase}, ${liftPhase}]`);
    }
    if (startPhase < prevLift - 1e-9) {
      throw new Error(`Contact interval ${i} overlaps previous interval ending at ${prevLift}`);
    }
    if (i === 0 && startPhase > 1e-9) {
      throw new Error(`Contact intervals must start at phase 0 (got ${startPhase})`);
    }
    prevLift = liftPhase;

    if (!poses || typeof poses !== "object" || Array.isArray(poses)) {
      throw new Error(`Contact interval ${i} missing poses map`);
    }
    const posesByDir = {};
    for (const dir of dirs) {
      const strip = byDir[dir];
      const list = Object.hasOwn(poses, dir) ? poses[dir] : null;
      if (!Array.isArray(list) || list.length === 0) {
        throw new Error(`Contact interval ${i} missing pose contacts for direction "${dir}"`);
      }
      let prevUntil = startPhase;
      const frozenPoses = [];
      for (let j = 0; j < list.length; j++) {
        const pose = list[j];
        const label = `interval ${i} (${foot}) ${dir}[${j}]`;
        if (!Number.isInteger(pose?.col) || pose.col < 0 || pose.col >= cols) {
          throw new Error(`Invalid pose column "${pose?.col}": ${label}`);
        }
        if (!Number.isFinite(pose.untilPhase) || !(pose.untilPhase > prevUntil) || pose.untilPhase > liftPhase + 1e-9) {
          throw new Error(`Invalid pose untilPhase "${pose.untilPhase}": ${label}`);
        }
        isValidContactPoint(pose, cellW, cellH, strip[pose.col], label);
        prevUntil = pose.untilPhase;
        frozenPoses.push(Object.freeze({
          foot,
          stage: pose.stage,
          x: pose.x,
          y: pose.y,
          col: pose.col,
          startPhase,
          liftPhase,
          untilPhase: pose.untilPhase,
        }));
      }
      if (Math.abs(prevUntil - liftPhase) > 1e-9) {
        throw new Error(`Contact interval ${i} ${dir} poses must end at liftPhase ${liftPhase} (got ${prevUntil})`);
      }
      posesByDir[dir] = Object.freeze(frozenPoses);
    }
    intervals.push(Object.freeze({
      foot,
      startPhase,
      liftPhase,
      poses: Object.freeze(posesByDir),
    }));
  }
  if (prevLift < 1 - 1e-9) {
    throw new Error(`Contact intervals must cover phase 1 (ended at ${prevLift})`);
  }
  return Object.freeze({ restByDir, intervals: Object.freeze(intervals) });
}

/**
 * Evaluates ground drift across continuous flat-foot support intervals.
 * Skips accelerated boost and recovery snap samples and compensates stair elevation delta.
 */
export function measureContactDrift(samples, camera) {
  if (!Array.isArray(samples) || samples.length === 0) {
    throw new Error("Contact drift measurement requires a non-empty samples array");
  }
  const zScale = camera.proj?.zScalePxPerMeter ?? 0;
  let maxFlatDriftScenePx = 0;
  let flatRuns = 0;
  const stagesSeen = new Set();
  let activeRun = null;

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    if (sample?.boost || sample?.recovery || sample?.support?.airborne) {
      activeRun = null;
      continue;
    }
    const { u, v, z = 0, support, anchorX, anchorY } = sample || {};
    if (!support || typeof support.foot !== "string" || !support.foot.trim()) {
      throw new Error(`Sample ${i} missing support foot`);
    }
    if (!CONTACT_STAGES.includes(support.stage)) {
      throw new Error(`Sample ${i} has invalid support stage "${support.stage}"`);
    }
    if (!Number.isFinite(support.x) || !Number.isFinite(support.y)) {
      throw new Error(`Sample ${i} has invalid support coordinates`);
    }
    stagesSeen.add(support.stage);
    const surface = camera.worldToScene(u, v, z);
    const sx = surface.sx + (support.x - anchorX);
    const sy = surface.sy + (support.y - anchorY);

    if (support.stage === "flat") {
      if (!activeRun || activeRun.foot !== support.foot) {
        activeRun = { foot: support.foot, sx, sy, z };
        flatRuns++;
      } else {
        const adjSy = sy + (z - activeRun.z) * zScale;
        const driftScenePx = Math.hypot(sx - activeRun.sx, adjSy - activeRun.sy);
        if (driftScenePx > maxFlatDriftScenePx) maxFlatDriftScenePx = driftScenePx;
      }
    } else {
      activeRun = null;
    }
  }

  const orthoPxPerMeter = camera.proj.tileW / Math.SQRT2;
  const prodScale = orthoPxPerMeter / 32;
  const maxFlatDriftProdPx = prodScale > 0 ? maxFlatDriftScenePx / prodScale : 0;
  return { maxFlatDriftScenePx, maxFlatDriftProdPx, flatRuns, stagesSeen: [...stagesSeen] };
}

function sliceClip(img, clip) {
  const { cellW, cellH, cols, anchorX, anchorY, frameLiftPx = [] } = clip;
  const full = document.createElement("canvas");
  full.width = img.naturalWidth || img.width;
  full.height = img.naturalHeight || img.height;
  const fctx = full.getContext("2d", { willReadFrequently: true });
  fctx.imageSmoothingEnabled = false;
  fctx.drawImage(img, 0, 0);
  const frames = [];
  for (let col = 0; col < cols; col++) {
    const data = fctx.getImageData(col * cellW, 0, cellW, cellH).data;
    const u32 = new Uint32Array(data.buffer);
    const liftPx = frameLiftPx[col] ?? 0;
    const shadow = groundFrame(u32, cellW, cellH, anchorX, anchorY, liftPx);
    frames.push({ w: cellW, h: cellH, anchorX, anchorY, u32, shadow });
  }
  return frames;
}

function validateClipContacts(frames, clip, label) {
  const { cellW, cellH, cols, idleCol = 0, restContact, contacts } = clip;
  if (!Number.isInteger(idleCol) || idleCol < 0 || idleCol >= cols) {
    throw new Error(`Invalid idleCol "${idleCol}" in clip ${label}`);
  }
  if (!restContact || typeof restContact.foot !== "string" || !restContact.foot.trim()) {
    throw new Error(`Missing restContact foot in clip ${label}`);
  }
  isValidContactPoint(restContact, cellW, cellH, frames[idleCol], `${label} rest`);
  const frozenRest = Object.freeze({
    foot: restContact.foot,
    stage: restContact.stage,
    x: restContact.x,
    y: restContact.y,
    col: idleCol,
    startPhase: 0,
    liftPhase: 1,
  });
  if (!Array.isArray(contacts) || contacts.length === 0) {
    throw new Error(`Missing or empty contacts in clip ${label}`);
  }
  let prevLift = 0;
  const intervals = [];
  for (let i = 0; i < contacts.length; i++) {
    const entry = contacts[i];
    const { foot, startPhase, liftPhase, poses } = entry || {};
    if (typeof foot !== "string" || !foot.trim()) {
      throw new Error(`Clip ${label} interval ${i} missing foot`);
    }
    if (!Number.isFinite(startPhase) || !Number.isFinite(liftPhase) || startPhase < 0 || liftPhase > 1 || !(startPhase < liftPhase)) {
      throw new Error(`Clip ${label} interval ${i} invalid bounds [${startPhase}, ${liftPhase}]`);
    }
    if (startPhase < prevLift - 1e-9 || (i === 0 && startPhase > 1e-9)) {
      throw new Error(`Clip ${label} interval ${i} misaligned phase bounds`);
    }
    prevLift = liftPhase;
    if (!Array.isArray(poses) || poses.length === 0) {
      throw new Error(`Clip ${label} interval ${i} missing poses`);
    }
    let prevUntil = startPhase;
    const frozenPoses = [];
    for (let j = 0; j < poses.length; j++) {
      const pose = poses[j];
      const pl = `${label} interval ${i} pose ${j}`;
      if (!Number.isInteger(pose?.col) || pose.col < 0 || pose.col >= cols) {
        throw new Error(`Invalid pose col "${pose?.col}": ${pl}`);
      }
      if (!Number.isFinite(pose.untilPhase) || !(pose.untilPhase > prevUntil) || pose.untilPhase > liftPhase + 1e-9) {
        throw new Error(`Invalid pose untilPhase "${pose.untilPhase}": ${pl}`);
      }
      isValidContactPoint(pose, cellW, cellH, frames[pose.col], pl);
      prevUntil = pose.untilPhase;
      frozenPoses.push(Object.freeze({
        foot,
        stage: pose.stage,
        x: pose.x,
        y: pose.y,
        col: pose.col,
        startPhase,
        liftPhase,
        untilPhase: pose.untilPhase,
      }));
    }
    if (Math.abs(prevUntil - liftPhase) > 1e-9) {
      throw new Error(`Clip ${label} interval ${i} poses must end at ${liftPhase}`);
    }
    intervals.push(Object.freeze({ foot, startPhase, liftPhase, poses: Object.freeze(frozenPoses) }));
  }
  if (prevLift < 1 - 1e-9) {
    throw new Error(`Clip ${label} contacts must cover phase 1`);
  }
  return Object.freeze({ restContact: frozenRest, intervals: Object.freeze(intervals) });
}

/**
 * Slices an 8-direction PNG sprite sheet + JSON metadata into cached Uint32Array frames.
 * Optionally attaches higher-frame-count per-direction/gait clips via extraImages[clip.file].
 * @param {HTMLImageElement} img
 * @param {{ cellW: number, cellH: number, cols: number, rows: number, dirs: string[], anchorX: number, anchorY: number, idleFrames?: number[], fps?: number, strideMeters?: number, boostStrideScale?: number, gaits?: object, restContacts?: object, contacts?: Array, frameLiftPx?: number[][], gaitClips?: object }} meta
 * @param {Record<string, HTMLImageElement>} [extraImages]
 */
export function loadSpriteSheetSet(img, meta, extraImages = {}) {
  const { cellW, cellH, cols, dirs, anchorX, anchorY, fps = 8 } = meta;
  const full = document.createElement("canvas");
  full.width = img.naturalWidth || img.width;
  full.height = img.naturalHeight || img.height;
  const fctx = full.getContext("2d", { willReadFrequently: true });
  fctx.imageSmoothingEnabled = false;
  fctx.drawImage(img, 0, 0);

  const byDir = {}, idle = {};
  for (let row = 0; row < dirs.length; row++) {
    const dir = dirs[row];
    byDir[dir] = [];
    for (let col = 0; col < cols; col++) {
      const data = fctx.getImageData(col * cellW, row * cellH, cellW, cellH).data;
      const u32 = new Uint32Array(data.buffer);
      const liftPx = meta.frameLiftPx?.[row]?.[col] ?? 0;
      const shadow = groundFrame(u32, cellW, cellH, anchorX, anchorY, liftPx);
      byDir[dir].push({
        w: cellW,
        h: cellH,
        anchorX,
        anchorY,
        u32, shadow,
      });
    }
    idle[dir] = byDir[dir][meta.idleFrames?.[row] ?? 0] ?? byDir[dir][0];
  }

  const validatedContacts = (meta.contacts !== undefined || meta.restContacts !== undefined)
    ? validateSpriteContacts(byDir, idle, meta)
    : null;

  const clipsByDir = {};
  if (meta.gaitClips && typeof meta.gaitClips === "object") {
    for (const [dir, gaits] of Object.entries(meta.gaitClips)) {
      if (!gaits || typeof gaits !== "object") continue;
      for (const [gaitName, clip] of Object.entries(gaits)) {
        const clipImg = extraImages[clip.file];
        if (!clipImg) continue;
        const frames = sliceClip(clipImg, clip);
        const clipContacts = validateClipContacts(frames, clip, `${meta.id || "sprite"}:${dir}:${gaitName}`);
        clipsByDir[dir] ||= {};
        clipsByDir[dir][gaitName] = {
          frames,
          strideMeters: clip.strideMeters,
          idleFrame: frames[clip.idleCol ?? 0] ?? frames[0],
          contacts: clipContacts,
        };
      }
    }
  }

  function pickClip(facing, gait) {
    const group = Object.hasOwn(clipsByDir, facing) ? clipsByDir[facing] : null;
    if (!group) return null;
    if (gait) return Object.hasOwn(group, gait) ? group[gait] : null;
    return group.walk || Object.values(group)[0] || null;
  }

  return {
    dirs: [...dirs],
    byDir,
    idle,
    clipsByDir,
    meta,
    getFrame(facing, animT, moving) {
      if (!moving) return idle[facing] || idle.s;
      const strip = byDir[facing] || byDir.s;
      return strip[Math.floor(animT * fps) % strip.length];
    },
    strideLength(gait = "walk", facing = "s") {
      if (this.motion?.hasHeading?.(facing) ?? (this.motion?.model.heading === facing)) {
        return (this.motion.clipsFor?.(facing) ?? this.motion.clips)[gait].strideMeters;
      }
      return clipsByDir[facing]?.[gait]?.strideMeters
        ?? meta.gaits?.[gait]?.strideMeters
        ?? meta.strideMeters
        ?? 1.36;
    },
    resolveGait(currentGait = "walk", paceMetersPerSec = 0) {
      if (!meta.gaits) return "walk";
      if (currentGait === "jog") {
        return paceMetersPerSec <= (meta.gaits.walk?.enterBelow ?? 2.9) ? "walk" : "jog";
      }
      return paceMetersPerSec >= (meta.gaits.jog?.enterAbove ?? 3.1) ? "jog" : "walk";
    },
    resolveSupport(facing, phase = 0, moving = false, gait = "walk") {
      if (this.motion?.hasHeading?.(facing) ?? (this.motion?.model.heading === facing)) {
        return this.motion.support(phase, moving, gait, facing);
      }
      const clip = pickClip(facing, moving ? gait : "walk");
      if (clip) {
        if (!moving) return clip.contacts.restContact;
        const p = ((phase % 1) + 1) % 1;
        const { intervals, supports } = clip.contacts;
        if (supports) return supports[Math.floor(p * supports.length)];
        let interval = intervals[0];
        for (let i = 0; i < intervals.length; i++) {
          if (p >= intervals[i].startPhase && p < intervals[i].liftPhase) {
            interval = intervals[i];
            break;
          }
        }
        const list = interval.poses;
        for (let i = 0; i < list.length; i++) {
          if (p < list[i].untilPhase) return list[i];
        }
        return list[list.length - 1];
      }
      if (!validatedContacts) return null;
      const dir = Object.hasOwn(byDir, facing) ? facing : "s";
      if (!moving) return validatedContacts.restByDir[dir];
      const p = ((phase % 1) + 1) % 1;
      const { intervals } = validatedContacts;
      let interval = intervals[0];
      for (let i = 0; i < intervals.length; i++) {
        if (p >= intervals[i].startPhase && p < intervals[i].liftPhase) {
          interval = intervals[i];
          break;
        }
      }
      const list = interval.poses[dir];
      for (let i = 0; i < list.length; i++) {
        if (p < list[i].untilPhase) return list[i];
      }
      return list[list.length - 1];
    },
    syncActor(actor, dt = 0) {
      if (this.motion?.applies(actor)) return this.motion.sample(actor, 0, dt, false);
      this.motion?.reset(actor);
      actor.gait = actor.gait || "walk";
      actor.strideMeters = this.strideLength(actor.gait, actor.facing);
      actor.support = this.resolveSupport(actor.facing, actor.stridePhase ?? 0, Boolean(actor.moving), actor.gait);
    },
    advanceActor(actor, movedMeters, dt, boost = false, scaleStride = boost) {
      if (this.motion?.applies(actor)) return this.motion.sample(actor, movedMeters, scaleStride ? dt / 3 : dt, boost);
      this.motion?.reset(actor);
      if (!(movedMeters > 0)) {
        this.syncActor(actor);
        return;
      }
      const pace = dt > 0 ? movedMeters / dt : 0;
      const prevPhase = (((actor.stridePhase ?? 0) % 1) + 1) % 1;
      const prevSupport = actor.support ?? this.resolveSupport(actor.facing, prevPhase, true, actor.gait || "walk");
      const nextGait = boost ? "jog" : this.resolveGait(actor.gait || "walk", pace);
      const baseCycle = this.strideLength(nextGait, actor.facing);
      const cycle = scaleStride ? baseCycle * (meta.boostStrideScale ?? 2.2) : baseCycle;
      const deltaPhase = movedMeters / cycle;
      const rawNext = prevPhase + deltaPhase;
      const wraps = Math.floor(rawNext);
      const nextPhase = rawNext - wraps;

      actor.gait = nextGait;
      actor.strideMeters = cycle;
      actor.distanceMeters = (actor.distanceMeters ?? 0) + movedMeters;
      actor.strideCount = (actor.strideCount ?? 0) + wraps;
      actor.stridePhase = nextPhase;

      const nextSupport = this.resolveSupport(actor.facing, nextPhase, true, nextGait);
      // A new landing can precede the release of the other foot.
      // Only count a lift when that specific contact leaves the ground.
      const rolling = prevSupport?.plants && nextSupport?.plants;
      const released = rolling
        ? prevSupport.plants.find(p => !nextSupport.plants.some(q => q.foot === p.foot))
        : prevSupport;
      if (released && nextSupport && !released.airborne &&
          (rolling || nextSupport.airborne || released.foot !== nextSupport.foot || deltaPhase >= released.liftPhase - released.startPhase)) {
        actor.liftCount = (actor.liftCount ?? 0) + 1;
        actor.lastLift = {
          foot: released.foot,
          liftPhase: released.liftPhase % 1 || 1,
          strideCount: actor.strideCount,
          u: actor.u,
          v: actor.v,
          z: actor.z,
        };
      }
      actor.support = nextSupport;
    },
    getFrameForActor(actor) {
      if (this.motion?.applies(actor)) return this.motion.frame(actor);
      const clip = pickClip(actor.facing, actor.moving ? actor.gait : "walk");
      if (clip) {
        if (!actor.moving) return clip.idleFrame;
        if (actor.support && Number.isInteger(actor.support.col) && actor.support.col < clip.frames.length) {
          return clip.frames[actor.support.col];
        }
        const p = (((actor.stridePhase ?? 0) % 1) + 1) % 1;
        return clip.frames[Math.floor(p * clip.frames.length) % clip.frames.length];
      }
      if (!actor.moving) return idle[actor.facing] || idle.s;
      const strip = byDir[actor.facing] || byDir.s;
      if (actor.support && Number.isInteger(actor.support.col)) {
        return strip[actor.support.col];
      }
      const p = (((actor.stridePhase ?? 0) % 1) + 1) % 1;
      return strip[Math.floor(p * strip.length) % strip.length];
    },
  };
}

// Register each walking pose once. Transparent cell padding varies, even
// within one direction. The projected world foot stays fixed through a turn.
export function groundFrame(pixels, w, h, anchorX, anchorY, liftPx = 0) {
  const soles = new Int16Array(w).fill(-1);
  let bottom = -1;
  for (let x = 0; x < w; x++) {
    for (let y = h - 1; y >= 0; y--) {
      if ((pixels[y * w + x] >>> 24) < 128) continue;
      soles[x] = y;
      bottom = Math.max(bottom, y);
      break;
    }
  }
  if (bottom < 0) return null;
  const clampedLift = Math.max(0, Math.trunc(liftPx));
  const targetBottom = anchorY - clampedLift;
  const shift = (targetBottom - bottom) * w;
  if (shift > 0) pixels.copyWithin(shift, 0).fill(0, 0, shift);
  if (shift < 0) pixels.copyWithin(0, -shift).fill(0, shift);

  // Cache a soft footprint and a tighter contact patch along the lower
  // contour. Raised toes cast less shade. Overlapping patches use max
  // opacity so a wide shoe never becomes a solid black mark.
  const radius = Math.round(w * 0.15);
  const liftScale = clampedLift > 0 ? Math.max(0.25, 1 - clampedLift / Math.max(1, 2 * radius)) : 1;
  const alpha = new Uint8Array(w * (2 * radius + 1));
  function shade(cx, cy, rx, ry, strength) {
    for (let y = Math.max(-radius, cy - ry); y <= Math.min(radius, cy + ry); y++) {
      for (let x = Math.max(0, cx - rx); x <= Math.min(w - 1, cx + rx); x++) {
        const fade = 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2;
        if (fade <= 0) continue;
        const i = (y + radius) * w + x;
        alpha[i] = Math.max(alpha[i], Math.round(strength * fade * fade));
      }
    }
  }
  shade(anchorX, -2, 2 * radius, radius, 75 * liftScale);
  for (let x = 0; x < w; x++) {
    const lift = bottom - soles[x];
    if (soles[x] < 0 || lift >= radius) continue;
    shade(x, 1 - lift, 7, 4, 155 * (1 - lift / radius) * liftScale);
  }
  return { alpha, radius };
}
