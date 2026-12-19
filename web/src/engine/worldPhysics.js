/**
 * World-Space (u, v, z) Physics, Elevation, Separate-Axis Wall Sliding & A* Pathfinding
 * Implements ARCHITECTURE.md §2 & §3 verbatim — ZERO 2D screen-pixel physics.
 */
export class WorldPhysics {
  constructor(zoneMeta) {
    this.uMin = zoneMeta.worldBounds.uMin;
    this.uMax = zoneMeta.worldBounds.uMax;
    this.vMin = zoneMeta.worldBounds.vMin;
    this.vMax = zoneMeta.worldBounds.vMax;

    const g = zoneMeta.navGrid;
    this.cell = g.cellSizeMeters;
    this.cols = g.cols;
    this.rows = g.rows;
    this.walkable = g.walkable;
    this.floorZ = g.floorZ;
    this.surfaceId = g.surfaceId;
    this.maxStepHeight = 0.32; // meters per step — climbs stairs/curbs, blocks ledges

    // Precompute wall-proximity penalty so A* hugs centers of hallways/sidewalks
    this.wallBias = new Float32Array(this.cols * this.rows);
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const idx = r * this.cols + c;
        if (!this.walkable[idx]) continue;
        let nearWall = false;
        for (let dr = -1; dr <= 1 && !nearWall; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc;
            if (nr < 0 || nc < 0 || nr >= this.rows || nc >= this.cols || !this.walkable[nr * this.cols + nc]) {
              nearWall = true;
              break;
            }
          }
        }
        this.wallBias[idx] = nearWall ? 0.35 : 0.0;
      }
    }
  }

  isInsideBounds(u, v) {
    return u >= this.uMin && u < this.uMax && v >= this.vMin && v < this.vMax;
  }

  worldToCell(u, v) {
    const col = Math.floor((u - this.uMin) / this.cell);
    const row = Math.floor((v - this.vMin) / this.cell);
    return { col, row };
  }

  cellToWorld(col, row) {
    return {
      u: this.uMin + (col + 0.5) * this.cell,
      v: this.vMin + (row + 0.5) * this.cell,
    };
  }

  isCellWalkable(col, row) {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return false;
    return this.walkable[row * this.cols + col] === 1;
  }

  isWalkablePoint(u, v) {
    const { col, row } = this.worldToCell(u, v);
    return this.isCellWalkable(col, row);
  }

  getCellElevation(col, row) {
    if (col < 0 || row < 0 || col >= this.cols || row >= this.rows) return 0;
    return this.floorZ[row * this.cols + col];
  }

  /** Bilinear elevation interpolation across 4 nearest walkable cells for smooth stair climbing */
  getElevation(u, v) {
    const gx = (u - this.uMin) / this.cell - 0.5;
    const gy = (v - this.vMin) / this.cell - 0.5;
    const c0 = Math.floor(gx);
    const r0 = Math.floor(gy);
    const fx = Math.max(0, Math.min(1, gx - c0));
    const fy = Math.max(0, Math.min(1, gy - r0));

    const samples = [
      [c0, r0, (1 - fx) * (1 - fy)],
      [c0 + 1, r0, fx * (1 - fy)],
      [c0, r0 + 1, (1 - fx) * fy],
      [c0 + 1, r0 + 1, fx * fy],
    ];

    let zSum = 0;
    let wSum = 0;
    for (const [c, r, w] of samples) {
      if (this.isCellWalkable(c, r)) {
        zSum += this.getCellElevation(c, r) * w;
        wSum += w;
      }
    }
    if (wSum > 0) return zSum / wSum;
    const { col, row } = this.worldToCell(u, v);
    return this.getCellElevation(col, row);
  }

  /** Circular world-space capsule check (center + 8 perimeter points) */
  canStandAt(u, v, radius = 0.28, refZ = null) {
    if (!this.isWalkablePoint(u, v)) return false;
    const centerZ = this.getElevation(u, v);
    if (refZ !== null && Math.abs(centerZ - refZ) > this.maxStepHeight) return false;

    const diag = radius * 0.7071;
    const pts = [
      [u + radius, v],
      [u - radius, v],
      [u, v + radius],
      [u, v - radius],
      [u + diag, v + diag],
      [u - diag, v + diag],
      [u + diag, v - diag],
      [u - diag, v - diag],
    ];
    for (const [pu, pv] of pts) {
      if (!this.isWalkablePoint(pu, pv)) return false;
      const pz = this.getElevation(pu, pv);
      if (Math.abs(pz - centerZ) > this.maxStepHeight * 1.15) return false;
    }
    return true;
  }

  /**
   * Separate-axis + doorway corner-assist world-space movement.
   * Resolves u first, then v independently — zero diagonal wall deadlocks.
   */
  moveCapsule(u, v, du, dv, radius = 0.28) {
    if (Math.abs(du) < 1e-6 && Math.abs(dv) < 1e-6) {
      return { u, v, z: this.getElevation(u, v), moved: false };
    }
    const startU = u;
    const startV = v;
    let curU = u;
    let curV = v;
    let curZ = this.getElevation(curU, curV);

    // 1. Resolve U axis
    if (Math.abs(du) > 1e-6) {
      if (this.canStandAt(curU + du, curV, radius, curZ)) {
        curU += du;
        curZ = this.getElevation(curU, curV);
      } else {
        // Doorway corner-assist nudge along V if open within 0.22m
        const nudge = Math.min(Math.abs(du) * 0.75, 0.08);
        if (this.canStandAt(curU + du, curV + 0.22, radius, curZ) && this.canStandAt(curU, curV + nudge, radius, curZ)) {
          curV += nudge;
        } else if (this.canStandAt(curU + du, curV - 0.22, radius, curZ) && this.canStandAt(curU, curV - nudge, radius, curZ)) {
          curV -= nudge;
        }
      }
    }

    // 2. Resolve V axis
    if (Math.abs(dv) > 1e-6) {
      if (this.canStandAt(curU, curV + dv, radius, curZ)) {
        curV += dv;
        curZ = this.getElevation(curU, curV);
      } else {
        // Doorway corner-assist nudge along U if open within 0.22m
        const nudge = Math.min(Math.abs(dv) * 0.75, 0.08);
        if (this.canStandAt(curU + 0.22, curV + dv, radius, curZ) && this.canStandAt(curU + nudge, curV, radius, curZ)) {
          curU += nudge;
        } else if (this.canStandAt(curU - 0.22, curV + dv, radius, curZ) && this.canStandAt(curU - nudge, curV, radius, curZ)) {
          curU -= nudge;
        }
      }
    }

    curZ = this.getElevation(curU, curV);
    const moved = Math.hypot(curU - startU, curV - startV) > 1e-5;
    return { u: curU, v: curV, z: curZ, moved };
  }

  /** Line-of-sight check between two world points for path string-pulling */
  hasLineOfSight(u0, v0, u1, v1, radius = 0.24) {
    const dist = Math.hypot(u1 - u0, v1 - v0);
    const steps = Math.max(2, Math.ceil(dist / 0.14));
    let prevZ = this.getElevation(u0, v0);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = u0 + (u1 - u0) * t;
      const v = v0 + (v1 - v0) * t;
      if (!this.canStandAt(u, v, radius, prevZ)) return false;
      prevZ = this.getElevation(u, v);
    }
    return true;
  }

  /** 8-direction World-Space A* on 0.25m NavGrid with corner-cut prevention & string-pulling */
  findPath(startU, startV, goalU, goalV, radius = 0.24, maxGoalSnapCells = 6) {
    const startCell = this.worldToCell(startU, startV);
    let goalCell = this.worldToCell(goalU, goalV);

    const cellOk = (c, r) => {
      if (!this.isCellWalkable(c, r)) return false;
      const pt = this.cellToWorld(c, r);
      return this.canStandAt(pt.u, pt.v, radius);
    };

    // Snap imprecise goals to a nearby cell within the caller's tolerance.
    if (!cellOk(goalCell.col, goalCell.row)) {
      let best = null;
      let bestD = Infinity;
      for (let rad = 1; rad <= maxGoalSnapCells; rad++) {
        for (let dr = -rad; dr <= rad; dr++) {
          for (let dc = -rad; dc <= rad; dc++) {
            const nc = goalCell.col + dc;
            const nr = goalCell.row + dr;
            if (cellOk(nc, nr)) {
              const d = dc * dc + dr * dr;
              if (d < bestD) {
                bestD = d;
                best = { col: nc, row: nr };
              }
            }
          }
        }
        if (best) break;
      }
      if (!best) return [];
      goalCell = best;
    }

    const key = (c, r) => r * this.cols + c;
    const startKey = key(startCell.col, startCell.row);
    const goalKey = key(goalCell.col, goalCell.row);
    if (startKey === goalKey) return [this.cellToWorld(goalCell.col, goalCell.row)];

    const open = new Map([[startKey, { c: startCell.col, r: startCell.row, g: 0, f: Math.hypot(goalCell.col - startCell.col, goalCell.row - startCell.row) }]]);
    const cameFrom = new Map();
    const closed = new Set();

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
    ];

    let iter = 0;
    while (open.size > 0 && iter++ < 4000) {
      let cur = null;
      let curKey = -1;
      for (const [k, node] of open) {
        if (!cur || node.f < cur.f) { cur = node; curKey = k; }
      }
      if (curKey === goalKey) {
        const raw = [];
        let ck = curKey;
        while (ck !== undefined && ck !== startKey) {
          const r = Math.floor(ck / this.cols);
          const c = ck % this.cols;
          raw.push(this.cellToWorld(c, r));
          ck = cameFrom.get(ck);
        }
        raw.reverse();
        return this._smoothPath(startU, startV, raw, radius);
      }

      open.delete(curKey);
      closed.add(curKey);
      const curZ = this.getCellElevation(cur.c, cur.r);

      for (const [dc, dr, stepCost] of dirs) {
        const nc = cur.c + dc;
        const nr = cur.r + dr;
        if (!cellOk(nc, nr)) continue;

        // Disallow diagonal corner-cutting if either cardinal neighbor is blocked
        if (dc !== 0 && dr !== 0) {
          if (!this.isCellWalkable(cur.c + dc, cur.r) || !this.isCellWalkable(cur.c, cur.r + dr)) {
            continue;
          }
        }

        const nZ = this.getCellElevation(nc, nr);
        if (Math.abs(nZ - curZ) > this.maxStepHeight) continue;

        const nk = key(nc, nr);
        if (closed.has(nk)) continue;

        const g = cur.g + stepCost + this.wallBias[nk];
        const prev = open.get(nk);
        if (!prev || g < prev.g) {
          cameFrom.set(nk, curKey);
          open.set(nk, { c: nc, r: nr, g, f: g + Math.hypot(goalCell.col - nc, goalCell.row - nr) });
        }
      }
    }
    return [];
  }

  _smoothPath(startU, startV, pts, radius) {
    if (pts.length <= 2) return pts;
    const out = [];
    let anchorU = startU;
    let anchorV = startV;
    let i = 0;
    while (i < pts.length) {
      let furthest = i;
      for (let j = pts.length - 1; j > i; j--) {
        if (this.hasLineOfSight(anchorU, anchorV, pts[j].u, pts[j].v, radius)) {
          furthest = j;
          break;
        }
      }
      out.push(pts[furthest]);
      anchorU = pts[furthest].u;
      anchorV = pts[furthest].v;
      i = furthest + 1;
    }
    return out;
  }
}
