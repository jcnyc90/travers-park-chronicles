import { vectorToIsoFacing } from "./companionAI.js";
import { loadSpriteSheetSet } from "./spriteFactory.js";

const distance = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);

// Draw the review signal faces once. These are anchored to surveyed
// crossings, independent of pole placement, and share the sprite depth pass.
function signalFace(state) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  const walk = state === "walk";
  const ink = walk ? "#fcfff7" : "#ff8342";
  ctx.fillStyle = "#eda944";
  ctx.beginPath();
  ctx.roundRect(1, 1, 62, 60, 9);
  ctx.fill();
  ctx.fillStyle = "#202936";
  ctx.beginPath();
  ctx.roundRect(5, 5, 54, 52, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(25, 60);
  ctx.lineTo(39, 60);
  ctx.lineTo(32, 69);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ctx.fillStyle = ink;
  function line(...points) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  }
  if (walk) {
    ctx.beginPath();
    ctx.arc(35, 15, 5, 0, 2 * Math.PI);
    ctx.fill();
    line([20, 31], [31, 22], [40, 30], [46, 30]);
    line([31, 22], [29, 34], [38, 40], [40, 48]);
    line([29, 34], [24, 44], [18, 47]);
  } else {
    for (let i = 0; i < 4; i++)
      line([24 + i * 6, 33], [24 + i * 6, [17, 12, 14, 20][i]]);
    line([24, 39], [16, 29]);
    ctx.beginPath();
    ctx.roundRect(21.5, 26, 23, 22, 8);
    ctx.fill();
  }
  return {
    w: 64,
    h: 72,
    anchorX: 32,
    anchorY: 68,
    u32: new Uint32Array(ctx.getImageData(0, 0, 64, 72).data.buffer),
  };
}

// Temporary ground marker, composited in the same depth pass as actors.
function paperMarker() {
  const canvas = document.createElement("canvas");
  canvas.width = 50;
  canvas.height = 32;
  const c = canvas.getContext("2d");
  c.transform(1, 0.5, -1, 0.5, 25, 3);
  c.fillStyle = "#fff4c7";
  c.strokeStyle = "#784325";
  c.lineWidth = 2;
  c.beginPath();
  for (const [x, y] of [
    [0, 0],
    [20, 0],
    [20, 22],
    [15, 19],
    [10, 23],
    [5, 20],
    [0, 22],
  ])
    c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = "#513829";
  for (const y of [5, 10, 15]) c.fillRect(4, y, y === 15 ? 7 : 12, 2);
  return {
    w: 50,
    h: 32,
    anchorX: 25,
    anchorY: 16,
    u32: new Uint32Array(c.getImageData(0, 0, 50, 32).data.buffer),
  };
}

export class StreetLife {
  constructor(meta, physics, npc, image, sheet, phase) {
    this.data = meta.street;
    this.items = meta.interactables;
    this.markers = { paper: paperMarker() };
    this.physics = physics;
    this.signal = this.data.signal;
    this.faces = { walk: signalFace("walk"), stop: signalFace("stop") };
    this.tick = this.index = 0;
    const entry = npc.schedule.find(
      (s) => s.zoneId === meta.zoneId && s.phase === phase,
    );
    if (!entry) return;
    // Reuse the human rig as a visibly distinct blockout pedestrian.
    const sprite = document.createElement("canvas");
    sprite.width = image.naturalWidth;
    sprite.height = image.naturalHeight;
    const ctx = sprite.getContext("2d");
    ctx.drawImage(image, 0, 0);
    ctx.globalCompositeOperation = "source-atop";
    ctx.globalAlpha = 0.68;
    ctx.fillStyle = npc.tint;
    // Leave the face, hair and feet untinted on the reused review sheet.
    for (let y = 0; y < sprite.height; y += sheet.cellH)
      ctx.fillRect(0, y + sheet.cellH * 0.39, sprite.width, sheet.cellH * 0.3);
    this.sprites = loadSpriteSheetSet(sprite, sheet);
    this.neighbor = {
      ...entry,
      z: physics.getElevation(entry.u, entry.v),
      animT: 0,
      moving: false,
      reacting: false,
      target: 0,
      radiusMeters: entry.approach,
    };
  }

  get light() {
    return this.signal.cycle[this.index];
  }
  get seconds() {
    return Math.ceil(this.light.seconds - this.tick / 60);
  }

  step(player, dt) {
    if (++this.tick >= Math.round(this.light.seconds / dt)) {
      this.tick = 0;
      this.index = (this.index + 1) % this.signal.cycle.length;
    }
    const n = this.neighbor;
    if (!n) return;
    n.reacting = distance(n, player) < (n.reacting ? n.resume : n.approach);
    n.moving = false;
    if (n.reacting) {
      n.facing = vectorToIsoFacing(player.u - n.u, player.v - n.v);
      return;
    }
    const goal = n.patrolWaypoints[n.target];
    const d = distance(n, goal);
    if (d < 0.03) {
      n.target = (n.target + 1) % n.patrolWaypoints.length;
      return;
    }
    const k = Math.min((n.speed * dt) / d, 1);
    n.facing = vectorToIsoFacing(goal.u - n.u, goal.v - n.v);
    const next = this.physics.moveCapsule(
      n.u,
      n.v,
      (goal.u - n.u) * k,
      (goal.v - n.v) * k,
      0.28,
    );
    Object.assign(n, next);
    n.moving = next.moved;
    if (n.moving) n.animT += dt;
  }

  // Hold the existing path only on entry. A changed signal must never
  // strand someone already on the crossing. Manual steering stays available.
  waiting(player) {
    const goal = player.path.at(-1);
    if (!goal || this.light.state === "walk") return false;
    return this.signal.anchors.some((a, i) => {
      const b = this.signal.anchors[1 - i];
      const along = (p) =>
        ((p.u - a.u) * (b.u - a.u) + (p.v - a.v) * (b.v - a.v)) /
        distance(a, b);
      return (
        distance(player, a) < this.signal.approachRadius &&
        along(player) <= 0 &&
        along(goal) > 1
      );
    });
  }

  actors(flags) {
    const flash = this.light.state === "clear" && this.tick % 60 < 24;
    const actors = flash
      ? []
      : this.signal.anchors.map((a) => ({
          ...a,
          z: this.physics.getElevation(a.u, a.v) + this.signal.height,
          spriteFrame:
            this.faces[this.light.state === "walk" ? "walk" : "stop"],
          noShadow: true,
        }));
    const n = this.neighbor;
    if (n)
      actors.push({
        ...n,
        shadowRx: 18,
        shadowRy: 9,
        spriteFrame: this.sprites.getFrame(n.facing, n.animT, n.moving),
      });
    for (const item of this.items) {
      if (item.marker && !flags[item.hideFlag])
        actors.push({
          ...item,
          z: this.physics.getElevation(item.u, item.v),
          spriteFrame: this.markers[item.marker],
          noShadow: true,
        });
    }
    return actors;
  }

  status(player) {
    if (this.neighbor?.reacting) return this.neighbor.greeting;
    if (this.signal.anchors.some((a) => distance(player, a) < 8))
      return (
        this.data.crossing + " · " + this.light.label + " " + this.seconds + "s"
      );
    if (distance(player, this.data.guide[1]) < 5 && player.moving)
      return this.data.frontage;
    return this.data.hint;
  }
}
