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
    this.leashStart = 1.05;        // meters
    this.leashStop = 0.88;         // meters
    this.maxSeparation = 6.0;      // meters
    this.sideOffset = 0.72;        // meters lateral sidewalk offset in wide space (keeps clear of legs)
    this.sideSign = 1;
    this.lastLeaderU = null;
    this.lastLeaderV = null;
    this.lastHeadingU = 0;
    this.lastHeadingV = 0;
  }

  reset(leaderU, leaderV, leaderZ) {
    this.breadcrumbs = [{ u: leaderU, v: leaderV, z: leaderZ }];
    this.reroutePath = [];
    this.stuckTimer = 0;
    this.hardStuckTimer = 0;
    this.lastLeaderU = leaderU;
    this.lastLeaderV = leaderV;
    this.lastHeadingU = 0;
    this.lastHeadingV = 0;
  }

  recordLeaderStep(u, v, z) {
    const last = this.breadcrumbs[this.breadcrumbs.length - 1];
    if (!last || Math.hypot(u - last.u, v - last.v) >= this.breadcrumbSpacing) {
      this.breadcrumbs.push({ u, v, z });
      if (this.breadcrumbs.length > 96) this.breadcrumbs.shift();
    }
  }

  update(companion, leader, physics, dt) {
    companion.lastStepMeters = 0;
    const hu = this.lastLeaderU === null ? 0 : leader.u - this.lastLeaderU;
    const hv = this.lastLeaderV === null ? 0 : leader.v - this.lastLeaderV;
    const leaderMoved = Math.hypot(hu, hv);
    this.lastLeaderU = leader.u;
    this.lastLeaderV = leader.v;
    if (leaderMoved > 1e-6) {
      this.lastHeadingU = hu / leaderMoved;
      this.lastHeadingV = hv / leaderMoved;
    }

    this.recordLeaderStep(leader.u, leader.v, leader.z);

    const distToLeader = Math.hypot(leader.u - companion.u, leader.v - companion.v);
    if (distToLeader > this.maxSeparation) {
      this._snapBehindLeader(companion, leader, physics);
      return;
    }

    const clearToLeader = this.reroutePath.length === 0
      && physics.hasLineOfSight(companion.u, companion.v, leader.u, leader.v, this.radius);

    // Drop stale breadcrumbs behind the companion on open-path reversals.
    if (clearToLeader && this.breadcrumbs.length > 1) {
      const toLeaderU = leader.u - companion.u;
      const toLeaderV = leader.v - companion.v;
      while (this.breadcrumbs.length > 1) {
        const b = this.breadcrumbs[0];
        if ((b.u - companion.u) * toLeaderU + (b.v - companion.v) * toLeaderV <= 0.05) {
          this.breadcrumbs.shift();
        } else {
          break;
        }
      }
    }

    if (leaderMoved < 1e-6) {
      if (distToLeader <= this.leashStop || (!companion.moving && distToLeader < this.leashStart)) {
        companion.moving = false;
        this.reroutePath = [];
        this.stuckTimer = 0;
        this.hardStuckTimer = 0;
        return;
      }
    } else if (!companion.moving && distToLeader < this.leashStart) {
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

    let usingSide = false;
    const hasHeading = Math.hypot(this.lastHeadingU, this.lastHeadingV) > 0.5;
    if (!target && clearToLeader && hasHeading) {
      const fu = this.lastHeadingU;
      const fv = this.lastHeadingV;
      const perpU = -fv;
      const perpV = fu;
      const relSide = (companion.u - leader.u) * perpU + (companion.v - leader.v) * perpV;
      if (Math.abs(relSide) > 0.08) this.sideSign = relSide >= 0 ? 1 : -1;
      const su = leader.u - fu * 0.78 + perpU * this.sideSign * this.sideOffset;
      const sv = leader.v - fv * 0.78 + perpV * this.sideSign * this.sideOffset;
      if (physics.canStandAt(su, sv, 0.52) && physics.hasLineOfSight(companion.u, companion.v, su, sv, this.radius)) {
        target = { u: su, v: sv };
        usingSide = true;
      }
    }
    if (!target) {
      target = (!clearToLeader && this.breadcrumbs.length > 1) ? this.breadcrumbs[0] : leader;
    }

    const vu = target.u - companion.u;
    const vv = target.v - companion.v;
    const d = Math.hypot(vu, vv);
    if (d < 1e-4 || (leaderMoved < 1e-6 && usingSide && d < 0.06)) {
      companion.moving = false;
      return;
    }

    // On reversal in clear open space, wait cleanly for leader to pass rather than backtracking.
    if (clearToLeader && leaderMoved > 1e-6 && (vu * hu + vv * hv) <= 0) {
      companion.moving = false;
      companion.facing = vectorToIsoFacing(hu, hv);
      return;
    }

    const targetingLeader = target === leader;
    const maxSpeed = leader.speed * 1.05;
    let speed;
    if (leaderMoved > 1e-6) {
      const leaderPace = leaderMoved / dt;
      const desiredDist = targetingLeader ? 0.74 : 0;
      const err = d - desiredDist;
      if (targetingLeader && err <= 0) {
        speed = leaderPace * Math.max(0.25, 1 + err / 0.35);
      } else {
        speed = Math.min(maxSpeed, leaderPace + Math.max(0, err) * 1.8);
      }
    } else {
      speed = maxSpeed;
    }

    const maxStep = targetingLeader
      ? Math.max(0, d - (leaderMoved < 1e-6 ? this.leashStop * 0.95 : 0))
      : d;
    const step = Math.min(maxStep, speed * dt);
    if (step < 1e-5) {
      companion.moving = false;
      return;
    }

    const prevU = companion.u;
    const prevV = companion.v;
    const res = physics.moveCapsule(companion.u, companion.v, (vu / d) * step, (vv / d) * step, this.radius);
    companion.u = res.u;
    companion.v = res.v;
    companion.z = res.z;
    companion.moving = res.moved;

    const progress = Math.hypot(companion.u - prevU, companion.v - prevV);
    const stuck = !res.moved || (progress < 0.05 * dt * 10 && d > 0.35);
    if (stuck) {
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
      if (progress > 1e-6) {
        // When drifting laterally into the open side lane while moving forward,
        // keep facing the leader's travel heading instead of flickering sideways.
        const keepLeaderFacing = usingSide && hasHeading && (vu * this.lastHeadingU + vv * this.lastHeadingV) > 0;
        companion.facing = keepLeaderFacing
          ? vectorToIsoFacing(this.lastHeadingU, this.lastHeadingV)
          : vectorToIsoFacing(vu, vv);
        companion.lastStepMeters = progress;
        companion.animT += dt;
      }
    }
  }

  _snapBehindLeader(companion, leader, physics) {
    companion.lastStepMeters = 0;
    companion.moving = false;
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
