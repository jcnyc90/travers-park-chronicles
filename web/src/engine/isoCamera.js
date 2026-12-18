/**
 * Exact 2:1 Orthographic Isometric Camera & Coordinate Math
 * Matches Cayden's V6.2 / pixel-water-and-25d-layers 640x360 logical scene standard.
 * Azimuth = 45 deg, Elevation = 30 deg (sin 30 = 0.5 -> exact 2:1 pixel ratio).
 */
export class IsoCamera25D {
  constructor(sceneWidth = 640, sceneHeight = 360) {
    this.sceneW = sceneWidth;
    this.sceneH = sceneHeight;
    this.x = sceneWidth * 0.5;
    this.y = sceneHeight * 0.5;
    this.zoomPresets = [
      { label: "2.25×", value: 2.25 },
      { label: "3.2×", value: 3.2 },
      { label: "1.5×", value: 1.5 },
      { label: "Fit", value: 0 }
    ];
    this.presetIndex = 0;
    this.zoom = 2.25;
  }

  cycleZoom() {
    this.presetIndex = (this.presetIndex + 1) % this.zoomPresets.length;
    return this.zoomPresets[this.presetIndex].label;
  }

  getZoomLabel() {
    return this.zoomPresets[this.presetIndex].label;
  }

  computeEffectiveZoom(viewW, viewH) {
    const preset = this.zoomPresets[this.presetIndex];
    if (preset.value === 0) {
      return Math.min(viewW / this.sceneW, viewH / this.sceneH);
    }
    // Scale gracefully on smaller phone viewports while keeping crisp pixels
    const minFit = Math.max(viewW / this.sceneW, viewH / this.sceneH);
    return Math.max(preset.value, minFit * 0.85);
  }

  follow(targetX, targetY, viewW, viewH, dt) {
    this.zoom = this.computeEffectiveZoom(viewW, viewH);
    const lerp = 1 - Math.exp(-8.5 * dt);
    this.x += (targetX - this.x) * lerp;
    this.y += (targetY - this.y) * lerp;

    const halfW = (viewW / this.zoom) * 0.5;
    const halfH = (viewH / this.zoom) * 0.5;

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

  /** Convert scene pixel (sx, sy) -> viewport CSS pixel */
  sceneToScreen(sx, sy, viewW, viewH) {
    return {
      x: (sx - this.x) * this.zoom + viewW * 0.5,
      y: (sy - this.y) * this.zoom + viewH * 0.5
    };
  }

  /** Convert viewport CSS pixel (clientX, clientY) -> logical 640x360 scene pixel */
  screenToScene(clientX, clientY, viewW, viewH) {
    return {
      x: (clientX - viewW * 0.5) / this.zoom + this.x,
      y: (clientY - viewH * 0.5) / this.zoom + this.y
    };
  }

  /**
   * 2:1 Isometric world grid (u, v, z) -> logical scene pixel (sx, sy)
   * tileW = 2 * tileH guarantees exact 2:1 crisp pixel diagonals.
   */
  static isoToScene(u, v, z = 0, originX = 320, originY = 120, tileW = 32, tileH = 16) {
    return {
      x: originX + (u - v) * (tileW * 0.5),
      y: originY + (u + v) * (tileH * 0.5) - z
    };
  }
}
