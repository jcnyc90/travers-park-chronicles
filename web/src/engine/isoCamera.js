/**
 * Exact 30.0° 2:1 Orthographic Isometric Camera (ARCHITECTURE.md §2 & §7)
 * Pure read-only projection from World Space (u, v, z) meters -> logical scene pixels (sx, sy)
 * and integer crisp pixel scaling for Mac + iPhone Portrait/Landscape.
 */
export class IsoCamera25D {
  constructor(zoneMeta) {
    this.setZone(zoneMeta);
    this.presets = ["Auto Crisp", "Close", "Wide"];
    this.presetIndex = 0;
    this.x = this.sceneW * 0.5;
    this.y = this.sceneH * 0.5;
    this.scale = 2; // integer CSS-pixel-aligned scale factor
  }

  setZone(zoneMeta) {
    this.mobileAutoScale = zoneMeta.mobileAutoScale;
    this.deadzone = zoneMeta.cameraDeadzone || null;
    this.sceneW = zoneMeta.sceneW;
    this.sceneH = zoneMeta.sceneH;
    this.proj = { ...zoneMeta.projection };
    this.floorLevels = [...new Set(zoneMeta.navGrid?.floorZ ?? [0])].sort((a, b) => b - a);
    this.x = this.sceneW * 0.5;
    this.y = this.sceneH * 0.5;
  }

  cycleZoom() {
    this.presetIndex = (this.presetIndex + 1) % this.presets.length;
    return this.presets[this.presetIndex];
  }

  getZoomLabel() {
    return `${this.presets[this.presetIndex]} (${Number(this.scale.toFixed(2))}×)`;
  }

  /**
   * Compute integer crisp pixel zoom based on viewport size and devicePixelRatio.
   * Guarantees every logical pixel maps to an exact block of device pixels (zero shimmering).
   */
  computeIntegerScale(viewW, viewH, dpr = 1) {
    const mode = this.presets[this.presetIndex];
    const minDim = Math.min(viewW, viewH);
    const isFHD = this.sceneW >= 1600;
    const isHD = this.sceneW >= 1000;

    let target;
    if (isFHD) {
      const autoBase = minDim < 820 ? (this.mobileAutoScale ?? 0.75) : 1.0;
      target = autoBase;
      if (mode === "Close") target = Math.min(1.75, autoBase + 0.5);
      else if (mode === "Wide") target = Math.max(this.mobileAutoScale ? 1 / dpr : 0.5, autoBase - 0.25);
    } else if (isHD) {
      const autoBase = minDim < 500 ? 1 : minDim < 820 ? 1 : 1.5;
      target = autoBase;
      if (mode === "Close") target = Math.min(2.5, autoBase + 0.5);
      else if (mode === "Wide") target = Math.max(0.5, autoBase - 0.5);
    } else {
      const autoBase = minDim < 500 ? 2 : minDim < 820 ? 2 : 3;
      target = autoBase;
      if (mode === "Close") target = Math.min(4, autoBase + 1);
      else if (mode === "Wide") target = Math.max(1, autoBase - 1);
    }

    // Ensure exact whole-device-pixel alignment (zero subpixel shimmer on Retina/4K)
    const deviceStep = Math.max(1, Math.round(target * dpr));
    return deviceStep / dpr;
  }

  /** Project World Space (u, v, z) meters -> logical scene pixel (sx, sy) */
  worldToScene(u, v, z = 0) {
    const { originX, originY, tileW, tileH, zScalePxPerMeter } = this.proj;
    return {
      sx: originX + (u - v) * (tileW * 0.5),
      sy: originY + (u + v) * (tileH * 0.5) - z * zScalePxPerMeter,
    };
  }

  /** Unproject logical scene pixel (sx, sy) at a known elevation z -> World (u, v) */
  sceneToWorldAtZ(sx, sy, z = 0) {
    const { originX, originY, tileW, tileH, zScalePxPerMeter } = this.proj;
    const dx = (sx - originX) / (tileW * 0.5);
    const dy = (sy + z * zScalePxPerMeter - originY) / (tileH * 0.5);
    return {
      u: 0.5 * (dx + dy),
      v: 0.5 * (dy - dx),
    };
  }

  /**
   * Unproject screen tap (sx, sy) against the zone's multi-elevation NavGrid.
   * Tests candidate elevations from highest down to 0m so tapping a raised mezzanine
   * or staircase selects the elevated surface instead of the floor underneath.
   */
  sceneToWorldRay(sx, sy, physics) {
    // The painted stair treads project at the authored height of each cell.
    for (const z of this.floorLevels) {
      const { u, v } = this.sceneToWorldAtZ(sx, sy, z);
      if (!physics.isWalkablePoint(u, v)) continue;
      const { col, row } = physics.worldToCell(u, v);
      if (Math.abs(physics.getCellElevation(col, row) - z) < 1e-6) return { u, v, z };
    }
    // An interpolated slope can fall between the authored levels.
    let best = null;
    let bestErr = Infinity;
    const maxZ = this.floorLevels[0];
    const minZ = this.floorLevels.at(-1);
    for (let z = maxZ; z >= minZ; z -= 0.125) {
      const { u, v } = this.sceneToWorldAtZ(sx, sy, z);
      if (!physics.isInsideBounds(u, v)) continue;
      if (!physics.isWalkablePoint(u, v)) continue;
      const floorZ = physics.getElevation(u, v);
      const err = Math.abs(floorZ - z);
      if (err <= 0.16 && err < bestErr) {
        bestErr = err;
        best = { u, v, z: floorZ };
        if (err < 0.04) break;
      }
    }
    if (best) return best;
    const flat = this.sceneToWorldAtZ(sx, sy, 0);
    return { u: flat.u, v: flat.v, z: 0 };
  }

  _focusY(sy, viewH) {
    // Give standing sprites headroom below the top controls on short screens.
    return this.mobileAutoScale && viewH < 480 ? sy - viewH * 0.135 / this.scale : sy;
  }

  snapToTarget(u, v, z, viewW, viewH, dpr = 1) {
    this.scale = this.computeIntegerScale(viewW, viewH, dpr);
    const pt = this.worldToScene(u, v, z);
    this.x = pt.sx;
    this.y = this._focusY(pt.sy, viewH);
    this._clamp(viewW, viewH);
  }

  follow(u, v, z, viewW, viewH, dt, dpr = 1) {
    this.scale = this.computeIntegerScale(viewW, viewH, dpr);
    const pt = this.worldToScene(u, v, z);
    const focusY = this._focusY(pt.sy, viewH);
    let targetX = pt.sx;
    let targetY = focusY;
    // Optional viewport-fraction dead-zone (raysan5/raylib pattern: e.g. x:0.10, y:0.10 -> 40%-60% box)
    if (this.deadzone) {
      const dzX = (viewW / this.scale) * (this.deadzone.x ?? 0.1);
      const dzY = (viewH / this.scale) * (this.deadzone.y ?? 0.1);
      const dx = pt.sx - this.x;
      const dy = focusY - this.y;
      targetX = Math.abs(dx) <= dzX ? this.x : pt.sx - Math.sign(dx) * dzX;
      targetY = Math.abs(dy) <= dzY ? this.y : focusY - Math.sign(dy) * dzY;
    }
    const lerp = 1 - Math.exp(-9.0 * dt);
    this.x += (targetX - this.x) * lerp;
    this.y += (targetY - this.y) * lerp;
    this._clamp(viewW, viewH);
  }

  _clamp(viewW, viewH) {
    const halfW = (viewW / this.scale) * 0.5;
    const halfH = (viewH / this.scale) * 0.5;

    if (halfW * 2 >= this.sceneW) {
      this.x = this.sceneW * 0.5;
    } else {
      this.x = Math.max(halfW, Math.min(this.sceneW - halfW, this.x));
    }

    if (halfH * 2 >= this.sceneH) {
      this.y = this.sceneH * 0.5;
    } else {
      this.y = Math.max(halfH, Math.min(this.sceneH - halfH, this.y));
    }
  }

  sceneToScreen(sx, sy, viewW, viewH) {
    return {
      x: (sx - this.x) * this.scale + viewW * 0.5,
      y: (sy - this.y) * this.scale + viewH * 0.5,
    };
  }

  screenToScene(clientX, clientY, viewW, viewH) {
    return {
      sx: (clientX - viewW * 0.5) / this.scale + this.x,
      sy: (clientY - viewH * 0.5) / this.scale + this.y,
    };
  }
}
