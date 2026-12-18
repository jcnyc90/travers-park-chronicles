/**
 * 2.5D Walkability, Elevation, Wall-Sliding, Tap-to-Walk A*, & Depth Occlusion
 * Implements the exact V2.0 4-layer contract from pixel-water-and-25d-layers:
 *   walkBuffer (RGBA): R >= 128 walkable, G = elev_z * 4, B = surface material ID
 *   depthBuffer (RGBA): A = 255 occluder, R = floor(D/2), G = tag (0 solid, 128 Bayer X-Ray), B = (D & 1)*255
 *   Universal 2.5D Depth Formula: D = y_foot + z_elev
 */
export class Physics25D {
  constructor(width, height, walkData, depthData) {
    this.w = width;
    this.h = height;
    this.walk = walkData;   // Uint8ClampedArray (w * h * 4)
    this.depth = depthData; // Uint8ClampedArray (w * h * 4)
  }

  _idx(x, y) {
    const ix = Math.max(0, Math.min(this.w - 1, Math.round(x)));
    const iy = Math.max(0, Math.min(this.h - 1, Math.round(y)));
    return (iy * this.w + ix) * 4;
  }

  isWalkablePixel(x, y) {
    if (x < 2 || y < 2 || x >= this.w - 2 || y >= this.h - 2) return false;
    return this.walk[this._idx(x, y)] >= 128;
  }

  getElevation(x, y) {
    return this.walk[this._idx(x, y) + 1] / 4.0;
  }

  getSurfaceId(x, y) {
    return this.walk[this._idx(x, y) + 2];
  }

  /** 5-point foot ellipse check (center + 4 perimeter points) for clean doorway sliding */
  canStandAt(x, y, rx = 5, ry = 3) {
    return (
      this.isWalkablePixel(x, y) &&
      this.isWalkablePixel(x - rx, y) &&
      this.isWalkablePixel(x + rx, y) &&
      this.isWalkablePixel(x, y - ry) &&
      this.isWalkablePixel(x, y + ry)
    );
  }

  /** Smooth multi-tangent 2:1 isometric wall sliding */
  moveWithSlide(x, y, dx, dy) {
    if (Math.abs(dx) < 1e-5 && Math.abs(dy) < 1e-5) {
      return { x, y, elev: this.getElevation(x, y), moved: false };
    }
    const curElev = this.getElevation(x, y);
    const maxStep = 6.0; // prevents walking off high ledges except along stairs

    const tryPos = (nx, ny) => {
      if (!this.canStandAt(nx, ny)) return false;
      const nextElev = this.getElevation(nx, ny);
      return Math.abs(nextElev - curElev) <= maxStep;
    };

    if (tryPos(x + dx, y + dy)) {
      return { x: x + dx, y: y + dy, elev: this.getElevation(x + dx, y + dy), moved: true };
    }

    // Try 2:1 isometric wall tangents (+2/+1, +2/-1) and axis slides
    const mag = Math.hypot(dx, dy);
    const candidates = [
      [dx, 0],
      [0, dy],
      [Math.sign(dx || 1) * mag * 0.894, Math.sign(dy || 1) * mag * 0.447],
      [Math.sign(dx || 1) * mag * 0.894, -Math.sign(dy || 1) * mag * 0.447]
    ];

    for (const [cx, cy] of candidates) {
      if (tryPos(x + cx, y + cy)) {
        return { x: x + cx, y: y + cy, elev: this.getElevation(x + cx, y + cy), moved: true };
      }
    }
    return { x, y, elev: curElev, moved: false };
  }

  /** Fast grid A* for iPhone tap-to-walk / mouse click pathfinding (cell = 8px) */
  findPath(startX, startY, goalX, goalY, cell = 8) {
    const cols = Math.floor(this.w / cell);
    const rows = Math.floor(this.h / cell);
    const sx = Math.max(0, Math.min(cols - 1, Math.floor(startX / cell)));
    const sy = Math.max(0, Math.min(rows - 1, Math.floor(startY / cell)));
    let gx = Math.max(0, Math.min(cols - 1, Math.floor(goalX / cell)));
    let gy = Math.max(0, Math.min(rows - 1, Math.floor(goalY / cell)));

    const cellWalkable = (cx, cy) => this.canStandAt(cx * cell + cell * 0.5, cy * cell + cell * 0.5, 4, 2);

    // If user tapped a counter/wall, snap to nearest walkable cell within radius 4
    if (!cellWalkable(gx, gy)) {
      let best = null;
      let bestD = Infinity;
      for (let r = 1; r <= 4; r++) {
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            const nx = gx + ox;
            const ny = gy + oy;
            if (nx >= 0 && ny >= 0 && nx < cols && ny < rows && cellWalkable(nx, ny)) {
              const d = ox * ox + oy * oy;
              if (d < bestD) { bestD = d; best = [nx, ny]; }
            }
          }
        }
        if (best) break;
      }
      if (!best) return [];
      [gx, gy] = best;
    }

    const key = (cx, cy) => cy * cols + cx;
    const open = new Map([[key(sx, sy), { cx: sx, cy: sy, g: 0, f: Math.hypot(gx - sx, gy - sy) }]]);
    const cameFrom = new Map();
    const closed = new Set();

    const dirs = [
      [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
      [1, 1, 1.41], [-1, 1, 1.41], [1, -1, 1.41], [-1, -1, 1.41]
    ];

    let iterations = 0;
    while (open.size > 0 && iterations++ < 1800) {
      let current = null;
      let curKey = -1;
      for (const [k, node] of open) {
        if (!current || node.f < current.f) { current = node; curKey = k; }
      }
      if (current.cx === gx && current.cy === gy) {
        const path = [];
        let ck = curKey;
        while (ck !== undefined && ck !== key(sx, sy)) {
          const py = Math.floor(ck / cols);
          const px = ck % cols;
          path.push({ x: px * cell + cell * 0.5, y: py * cell + cell * 0.5 });
          ck = cameFrom.get(ck);
        }
        path.reverse();
        return path;
      }
      open.delete(curKey);
      closed.add(curKey);

      const curElev = this.getElevation(current.cx * cell + cell * 0.5, current.cy * cell + cell * 0.5);
      for (const [ox, oy, cost] of dirs) {
        const nx = current.cx + ox;
        const ny = current.cy + oy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const nk = key(nx, ny);
        if (closed.has(nk) || !cellWalkable(nx, ny)) continue;
        const nElev = this.getElevation(nx * cell + cell * 0.5, ny * cell + cell * 0.5);
        if (Math.abs(nElev - curElev) > 8.5) continue;

        const g = current.g + cost;
        const existing = open.get(nk);
        if (!existing || g < existing.g) {
          cameFrom.set(nk, curKey);
          open.set(nk, { cx: nx, cy: ny, g, f: g + Math.hypot(gx - nx, gy - ny) });
        }
      }
    }
    return [];
  }

  /**
   * Read V2.0 Depth occluder at pixel (px, py)
   * Returns { occluded: boolean, xray: boolean, depth: number }
   */
  sampleDepthOcclusion(px, py, actorDepth) {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return { occluded: false, xray: false, depth: 0 };
    const i = (iy * this.w + ix) * 4;
    if (this.depth[i + 3] < 128) return { occluded: false, xray: false, depth: 0 };
    const sceneD = this.depth[i] * 2 + (this.depth[i + 2] > 127 ? 1 : 0);
    if (sceneD > actorDepth) {
      const tag = this.depth[i + 1];
      return { occluded: true, xray: tag >= 100 && tag <= 160, depth: sceneD };
    }
    return { occluded: false, xray: false, depth: sceneD };
  }
}
