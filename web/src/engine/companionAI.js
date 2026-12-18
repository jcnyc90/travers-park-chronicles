/**
 * Snag-Proof Companion Follow AI (ARCHITECTURE.md §3)
 * 3-tier distance-sampled breadcrumb queue + A* reroute + safe teleport recovery.
 */
export class CompanionAI {
  constructor(radius = 0.20) {
    this.radius = radius;
    this.breadcrumbs = [];
    this.reroutePath = [];
    this.stuckTimer = 0;
    this.hardStuckTimer = 0;
    this.breadcrumbSpacing = 0.25; // meters
    this.leashStart = 0.85;        // meters
    this.leashStop = 0.70;         // meters
    this.maxSeparation = 6.0;      // meters
  }

  reset(leaderU, leaderV, leaderZ) {
    this.breadcrumbs = [{ u: leaderU, v: leaderV, z: leaderZ }];
    this.reroutePath = [];
    this.stuckTimer = 0;
    this.hardStuckTimer = 0;
  }

  recordLeaderStep(u, v, z) {
    const last = this.breadcrumbs[this.breadcrumbs.length - 1];
    if (!last || Math.hypot(u - last.u, v - last.v) >= this.breadcrumbSpacing) {
      this.breadcrumbs.push({ u, v, z });
      if (this.breadcrumbs.length > 96) this.breadcrumbs.shift();
    }
  }

  update(companion, leader, physics, dt) {
    this.recordLeaderStep(leader.u, leader.v, leader.z);

    const distToLeader = Math.hypot(leader.u - companion.u, leader.v - companion.v);
    if (distToLeader <= this.leashStop) {
      companion.moving = false;
      this.reroutePath = [];
      this.stuckTimer = 0;
      this.hardStuckTimer = 0;
      return;
    }

    if (distToLeader > this.maxSeparation) {
      this._snapBehindLeader(companion, leader, physics);
      return;
    }

    if (!companion.moving && distToLeader < this.leashStart) {
      return;
    }

    // Pop breadcrumbs already reached or very close to companion
    while (
      this.breadcrumbs.length > 1 &&
      Math.hypot(this.breadcrumbs[0].u - companion.u, this.breadcrumbs[0].v - companion.v) < 0.28
    ) {
      this.breadcrumbs.shift();
    }

    // Determine active target waypoint (A* reroute takes priority if active)
    let target = null;
    if (this.reroutePath.length > 0) {
      while (
        this.reroutePath.length > 0 &&
        Math.hypot(this.reroutePath[0].u - companion.u, this.reroutePath[0].v - companion.v) < 0.22
      ) {
        this.reroutePath.shift();
      }
      target = this.reroutePath[0] || null;
    }
    if (!target) {
      target = this.breadcrumbs.length > 1 ? this.breadcrumbs[0] : leader;
    }

    const vu = target.u - companion.u;
    const vv = target.v - companion.v;
    const d = Math.hypot(vu, vv);
    if (d < 1e-4) {
      companion.moving = false;
      return;
    }

    const speed = leader.speed * 1.05;
    const step = Math.min(d, speed * dt);
    const prevU = companion.u;
    const prevV = companion.v;

    const res = physics.moveCapsule(companion.u, companion.v, (vu / d) * step, (vv / d) * step, this.radius);
    companion.u = res.u;
    companion.v = res.v;
    companion.z = res.z;
    companion.moving = res.moved;

    const progress = Math.hypot(companion.u - prevU, companion.v - prevV);
    if (progress < 0.05 * dt * 10) {
      this.stuckTimer += dt;
      this.hardStuckTimer += dt;
      if (this.stuckTimer >= 0.35) {
        this.stuckTimer = 0;
        this.reroutePath = physics.findPath(companion.u, companion.v, leader.u, leader.v, this.radius);
      }
      if (this.hardStuckTimer >= 2.5) {
        this._snapBehindLeader(companion, leader, physics);
      }
    } else {
      this.stuckTimer = 0;
      this.hardStuckTimer = 0;
      companion.facing = vectorToIsoFacing(vu, vv);
      companion.animT += dt;
    }
  }

  _snapBehindLeader(companion, leader, physics) {
    // Pick the furthest valid breadcrumb behind leader, or leader's own position
    for (let i = Math.max(0, this.breadcrumbs.length - 4); i < this.breadcrumbs.length; i++) {
      const b = this.breadcrumbs[i];
      if (physics.canStandAt(b.u, b.v, this.radius)) {
        companion.u = b.u;
        companion.v = b.v;
        companion.z = physics.getElevation(b.u, b.v);
        this.reroutePath = [];
        this.stuckTimer = 0;
        this.hardStuckTimer = 0;
        return;
      }
    }
    companion.u = leader.u;
    companion.v = leader.v;
    companion.z = leader.z;
    this.reroutePath = [];
    this.stuckTimer = 0;
    this.hardStuckTimer = 0;
  }
}

export function vectorToIsoFacing(du, dv) {
  // Convert world (du, dv) to screen (dx, dy) for 8-direction sprite facing
  const sx = du - dv;
  const sy = du + dv;
  const angle = Math.atan2(sy, sx); // -PI..PI, 0=E, PI/2=S
  const octant = Math.round((8 * angle) / (2 * Math.PI) + 8) % 8;
  return ["e", "se", "s", "sw", "w", "nw", "n", "ne"][octant];
}
