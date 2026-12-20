import { signalFace, paperMarker } from "./markers.js";
import { vectorToIsoFacing } from "../engine/companionAI.js";
import { loadSpriteSheetSet } from "../engine/spriteFactory.js";

const distance = (a, b) => Math.hypot(a.u - b.u, a.v - b.v);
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
