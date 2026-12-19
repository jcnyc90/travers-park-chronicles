/**
 * High-Performance 2.5D Depth16 Software Compositor (ARCHITECTURE.md §4 & §8)
 * - Pre-allocated Uint32Array frame buffer (zero per-frame canvas allocations or getImageData stalls)
 * - Exact V6.2 uint16 Depth16 occlusion: D = R * 256 + B, G = 0 solid, G = 128 soft fade
 * - Explicit disposeZone() memory unloading for EarthBound-scale iPhone Safari RAM safety
 */
export class Renderer25D {
  constructor() {
    this.zone = null;
    this.w = 0;
    this.h = 0;
    this.baseU32 = null;
    this.depthBytes = null;
    this.frameCanvas = document.createElement("canvas");
    this.frameCtx = this.frameCanvas.getContext("2d", { willReadFrequently: false });
    this.frameImg = null;
    this.frameU32 = null;
    this.debugMode = 0; // 0 = Live, 1 = NavGrid Walk/Elev, 2 = Depth16
  }

  /** Load decoded PNG images into flat typed arrays, disposing any prior zone first */
  loadZone(zoneMeta, baseImg, depthImg, signImg = null) {
    this.disposeZone();
    this.w = zoneMeta.sceneW;
    this.h = zoneMeta.sceneH;
    this.zone = zoneMeta;

    this.frameCanvas.width = this.w;
    this.frameCanvas.height = this.h;
    this.frameCtx.imageSmoothingEnabled = false;

    // Decode base.png once into Uint32Array
    const tmp = document.createElement("canvas");
    tmp.width = this.w;
    tmp.height = this.h;
    const tctx = tmp.getContext("2d", { willReadFrequently: true });
    tctx.imageSmoothingEnabled = false;
    tctx.drawImage(baseImg, 0, 0, this.w, this.h);
    if (signImg) tctx.drawImage(signImg, zoneMeta.signLayer.x, zoneMeta.signLayer.y);
    const baseData = tctx.getImageData(0, 0, this.w, this.h);
    this.baseU32 = new Uint32Array(baseData.data.buffer);

    // Decode depth16.png once into Uint8ClampedArray
    tctx.clearRect(0, 0, this.w, this.h);
    tctx.drawImage(depthImg, 0, 0, this.w, this.h);
    this.depthBytes = tctx.getImageData(0, 0, this.w, this.h).data;
    tmp.width = tmp.height = 0;

    // Pre-allocate reusable output ImageData
    this.frameImg = this.frameCtx.createImageData(this.w, this.h);
    this.frameU32 = new Uint32Array(this.frameImg.data.buffer);
  }

  disposeZone() {
    this.frameCanvas.width = 0;
    this.frameCanvas.height = 0;
    this.zone = null;
    this.baseU32 = null;
    this.depthBytes = null;
    this.frameImg = null;
    this.frameU32 = null;
  }

  /** Monotonic uint16 depth matching pipeline/bake_sandbox_zone.py: D = round(1000 + (u + v) * 16) */
  static actorDepth16(u, v) {
    return Math.max(0, Math.min(65535, Math.round(1000 + (u + v) * 16)));
  }

  /** Sample Depth16 occluder at logical pixel (wx, wy) */
  sampleDepthOcclusion(wx, wy, actorD) {
    if (wx < 0 || wy < 0 || wx >= this.w || wy >= this.h) return 0; // 0 = visible
    const i = (wy * this.w + wx) * 4;
    if (this.depthBytes[i + 3] < 128) return 0;
    const sceneD = (this.depthBytes[i] << 8) | this.depthBytes[i + 2];
    if (sceneD > actorD) {
      const tag = this.depthBytes[i + 1];
      return tag === 128 ? 2 : 1; // 2 = soft fade, 1 = solid occlusion
    }
    return 0;
  }

  /** Render complete logical 2.5D frame and blit with crisp integer pixel scaling onto viewport */
  render(viewportCtx, viewW, viewH, camera, actors, tapTarget, physics, lightingPreset = "sunny_morning") {
    if (!this.baseU32 || !this.frameU32) return;

    // 1. Copy base plate in one fast typed-array memcpy
    this.frameU32.set(this.baseU32);

    // 2. Sort actors back-to-front by World (u + v)
    const outlineSoft = this.zone.softOcclusionOutline === true;
    const sorted = [...actors].sort((a, b) => (a.u + a.v) - (b.u + b.v));

    // 3. Blit contact shadows + depth16-tested actor sprites
    for (const actor of sorted) {
      const proj = camera.worldToScene(actor.u, actor.v, actor.z);
      const footX = Math.round(proj.sx);
      const footY = Math.round(proj.sy);
      const actorD = Renderer25D.actorDepth16(actor.u, actor.v);

      // Soft dark contact shadow on ground surface (only where not occluded)
      this._blitShadowEllipse(footX, footY, actor.shadowRx || 6, actor.shadowRy || 3, actorD);

      const frame = actor.spriteFrame;
      if (!frame) continue;
      const drawX = footX - frame.anchorX;
      const drawY = footY - frame.anchorY;
      const srcU32 = frame.u32;
      const sw = frame.w;
      const sh = frame.h;

      for (let sy = 0; sy < sh; sy++) {
        const wy = drawY + sy;
        if (wy < 0 || wy >= this.h) continue;
        const rowOff = wy * this.w;
        const sRowOff = sy * sw;
        for (let sx = 0; sx < sw; sx++) {
          const wx = drawX + sx;
          if (wx < 0 || wx >= this.w) continue;
          const px = srcU32[sRowOff + sx];
          const a = px >>> 24;
          const edge = outlineSoft && a < 96
            && ((sx > 0 && (srcU32[sRowOff + sx - 1] >>> 24) >= 96)
              || (sx < sw - 1 && (srcU32[sRowOff + sx + 1] >>> 24) >= 96)
              || (sy > 0 && (srcU32[sRowOff + sx - sw] >>> 24) >= 96)
              || (sy < sh - 1 && (srcU32[sRowOff + sx + sw] >>> 24) >= 96));
          if (a === 0 && !edge) continue;

          const occ = this.sampleDepthOcclusion(wx, wy, actorD);
          if (occ === 1) continue;
          const rim = occ === 2 && edge;
          const color = rim ? 0xffcfe6ff : px;
          const effA = rim ? 208 : occ === 2 ? Math.round(a * 0.42) : a;
          if (effA === 0) continue;
          if (effA === 255) {
            this.frameU32[rowOff + wx] = px;
          } else {
            const dst = this.frameU32[rowOff + wx];
            const invA = 255 - effA;
            const r = (((color & 255) * effA + (dst & 255) * invA) * 257 + 32768) >>> 16;
            const g = ((((color >>> 8) & 255) * effA + ((dst >>> 8) & 255) * invA) * 257 + 32768) >>> 16;
            const b = ((((color >>> 16) & 255) * effA + ((dst >>> 16) & 255) * invA) * 257 + 32768) >>> 16;
            this.frameU32[rowOff + wx] = 0xff000000 | (b << 16) | (g << 8) | r;
          }
        }
      }
    }

    // Commit Uint32Array frame into offscreen logical canvas
    this.frameCtx.putImageData(this.frameImg, 0, 0);

    // Optional Lighting/Mood overlay (clean pass-through in sunny_morning per ARCHITECTURE.md)
    if (lightingPreset === "moody_grey") {
      this.frameCtx.fillStyle = "rgba(42, 52, 72, 0.28)";
      this.frameCtx.fillRect(0, 0, this.w, this.h);
    } else if (lightingPreset === "dim_interior") {
      this.frameCtx.fillStyle = "rgba(26, 20, 40, 0.22)";
      this.frameCtx.fillRect(0, 0, this.w, this.h);
    }

    // Optional Dev-Only Debug Overlay
    if (this.debugMode === 1 && physics) {
      this._drawNavGridDebug(camera, physics);
    } else if (this.debugMode === 2) {
      this._drawDepthDebug();
    }

    // Blit edge-to-edge onto viewport with exact integer pixel scaling
    viewportCtx.fillStyle = "#14111b";
    viewportCtx.fillRect(0, 0, viewW, viewH);

    const topLeft = camera.sceneToScreen(0, 0, viewW, viewH);
    viewportCtx.imageSmoothingEnabled = this.w >= 1600;
    if (viewportCtx.imageSmoothingEnabled) viewportCtx.imageSmoothingQuality = "high";
    viewportCtx.drawImage(
      this.frameCanvas,
      Math.round(topLeft.x),
      Math.round(topLeft.y),
      Math.round(this.w * camera.scale),
      Math.round(this.h * camera.scale)
    );

    if (tapTarget) {
      const { x, y } = camera.sceneToScreen(tapTarget.sx, tapTarget.sy, viewW, viewH);
      viewportCtx.beginPath();
      if (tapTarget.blocked) {
        viewportCtx.moveTo(x - 5, y - 5);
        viewportCtx.lineTo(x + 5, y + 5);
        viewportCtx.moveTo(x + 5, y - 5);
        viewportCtx.lineTo(x - 5, y + 5);
      } else {
        viewportCtx.ellipse(x, y, 11, 6, 0, 0, Math.PI * 2);
      }
      viewportCtx.lineWidth = 4;
      viewportCtx.strokeStyle = "#14111b";
      viewportCtx.stroke();
      viewportCtx.lineWidth = 2;
      viewportCtx.strokeStyle = tapTarget.blocked ? "#ffd782" : "#7cf0d4";
      viewportCtx.stroke();
    }
  }

  _blitShadowEllipse(cx, cy, rx, ry, actorD) {
    for (let dy = -ry; dy <= ry; dy++) {
      const wy = cy + dy;
      if (wy < 0 || wy >= this.h) continue;
      for (let dx = -rx; dx <= rx; dx++) {
        const wx = cx + dx;
        if (wx < 0 || wx >= this.w) continue;
        if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) > 1) continue;
        if (this.sampleDepthOcclusion(wx, wy, actorD) !== 0) continue;
        const idx = wy * this.w + wx;
        const dst = this.frameU32[idx];
        const r = ((dst & 255) * 170) >> 8;
        const g = (((dst >>> 8) & 255) * 165) >> 8;
        const b = (((dst >>> 16) & 255) * 178) >> 8;
        this.frameU32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
      }
    }
  }

  _drawNavGridDebug(camera, physics) {
    for (let r = 0; r < physics.rows; r++) {
      for (let c = 0; c < physics.cols; c++) {
        if (!physics.isCellWalkable(c, r)) continue;
        const pt = physics.cellToWorld(c, r);
        const z = physics.getCellElevation(c, r);
        const sp = camera.worldToScene(pt.u, pt.v, z);
        this.frameCtx.fillStyle = z > 0.05 ? "rgba(255, 200, 80, 0.55)" : "rgba(80, 230, 160, 0.42)";
        this.frameCtx.fillRect(Math.round(sp.sx) - 1, Math.round(sp.sy) - 1, 2, 2);
      }
    }
  }

  _drawDepthDebug() {
    const img = this.frameCtx.getImageData(0, 0, this.w, this.h);
    const dst = img.data;
    for (let i = 0; i < this.depthBytes.length; i += 4) {
      if (this.depthBytes[i + 3] < 128) continue;
      const isSoft = this.depthBytes[i + 1] === 128;
      dst[i] = isSoft ? 80 : 230;
      dst[i + 1] = isSoft ? 220 : 90;
      dst[i + 2] = isSoft ? 180 : 120;
      dst[i + 3] = 255;
    }
    this.frameCtx.putImageData(img, 0, 0);
  }
}
