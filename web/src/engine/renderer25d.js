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
    this.topOverlayImg = null;
    this.worldProps = [];
    this.peelCanvas = document.createElement("canvas");
    this.peelCtx = this.peelCanvas.getContext("2d", { willReadFrequently: false });
    this.frameCanvas = document.createElement("canvas");
    this.frameCtx = this.frameCanvas.getContext("2d", { willReadFrequently: false });
    this.frameImg = null;
    this.frameU32 = null;
    this.debugMode = 0; // 0 = Live, 1 = NavGrid Walk/Elev, 2 = Depth16
  }

  // Decode plates sequentially. A small scratch strip avoids a second
  // scene-sized backing store, particularly during mobile transitions.
  async loadZoneBlobs(zoneMeta, bundle, decode) {
    this.disposeZone();
    this.w = zoneMeta.sceneW;
    this.h = zoneMeta.sceneH;
    this.zone = zoneMeta;
    const tmp = document.createElement("canvas");
    tmp.width = this.w;
    tmp.height = Math.min(this.h, 128);
    const ctx = tmp.getContext("2d", { willReadFrequently: true });
    const read = async (blob, sign = null) => {
      const img = await decode(blob);
      try {
        if (img.width !== this.w || img.height !== this.h) throw new Error("Plate size mismatch");
        const bytes = new Uint8ClampedArray(this.w * this.h * 4);
        for (let y = 0; y < this.h; y += tmp.height) {
          const h = Math.min(this.h - y, tmp.height);
          ctx.clearRect(0, 0, this.w, h);
          ctx.drawImage(img, 0, y, this.w, h, 0, 0, this.w, h);
          if (sign) ctx.drawImage(sign, zoneMeta.signLayer.x, zoneMeta.signLayer.y - y);
          bytes.set(ctx.getImageData(0, 0, this.w, h).data, y * this.w * 4);
        }
        return bytes;
      } finally { img.close?.(); }
    };
    const sign = bundle.signImg ? await decode(bundle.signImg) : null;
    try {
      this.baseU32 = new Uint32Array((await read(bundle.baseImg, sign)).buffer);
      this.depthBytes = await read(bundle.depthImg);
      this.topOverlayImg = bundle.topOverlayImg ? await decode(bundle.topOverlayImg) : null;
      this.worldProps = [];
      if (Array.isArray(zoneMeta.worldProps) && bundle.propBlobs) {
        const decoded = new Map();
        const pt = document.createElement("canvas");
        const pctx = pt.getContext("2d", { willReadFrequently: true });
        try {
          for (const prop of zoneMeta.worldProps) {
            if (!prop?.file || !bundle.propBlobs[prop.file]) continue;
            if (!decoded.has(prop.file)) {
              const pimg = await decode(bundle.propBlobs[prop.file]);
              try {
                pt.width = pimg.width;
                pt.height = pimg.height;
                pctx.clearRect(0, 0, pimg.width, pimg.height);
                pctx.drawImage(pimg, 0, 0);
                const bytes = pctx.getImageData(0, 0, pimg.width, pimg.height).data;
                decoded.set(prop.file, { w: pimg.width, h: pimg.height, u32: new Uint32Array(bytes.buffer.slice(0)) });
              } finally {
                pimg.close?.();
              }
            }
            const tex = decoded.get(prop.file);
            this.worldProps.push({
              u: prop.u,
              v: prop.v,
              z: prop.z ?? 0,
              anchorX: prop.anchorX ?? Math.round(tex.w / 2),
              anchorY: prop.anchorY ?? tex.h - 4,
              canopyY: prop.canopyY ?? 0,
              swayPx: prop.swayPx ?? 0,
              swayHz: prop.swayHz ?? 1.3,
              phase: prop.phase ?? 0,
              w: tex.w,
              h: tex.h,
              u32: tex.u32,
            });
          }
        } finally {
          pt.width = pt.height = 0;
        }
      }
    } finally {
      sign?.close?.();
      tmp.width = tmp.height = 0;
    }
  }

  // One reusable viewport window. Crossing its bounds never reloads
  // assets or changes camera, path, or simulation state.
  _prepareFrame(camera, viewW, viewH) {
    const w = Math.min(this.w, Math.ceil(viewW / camera.scale) + 2);
    const h = Math.min(this.h, Math.ceil(viewH / camera.scale) + 2);
    if (this.frameCanvas.width !== w || this.frameCanvas.height !== h) {
      this.frameCanvas.width = w;
      this.frameCanvas.height = h;
      this.frameImg = this.frameCtx.createImageData(w, h);
      this.frameU32 = new Uint32Array(this.frameImg.data.buffer);
    }
    this.left = Math.max(0, Math.min(this.w - w, Math.floor(camera.x - w / 2)));
    this.top = Math.max(0, Math.min(this.h - h, Math.floor(camera.y - h / 2)));
    this.stride = w;
    this.bottom = this.top + h;
    for (let y = 0; y < h; y++) {
      const i = (this.top + y) * this.w + this.left;
      this.frameU32.set(this.baseU32.subarray(i, i + w), y * w);
    }
  }

  disposeZone() {
    this.frameCanvas.width = 0;
    this.frameCanvas.height = 0;
    this.peelCanvas.width = 0;
    this.peelCanvas.height = 0;
    this.topOverlayImg?.close?.();
    this.topOverlayImg = null;
    this.worldProps = [];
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
  render(viewportCtx, viewW, viewH, camera, actors, tapTarget, physics, tint = null, simTime = 0) {
    if (!this.baseU32 || !this.depthBytes) return;
    this._prepareFrame(camera, viewW, viewH);

    // 2. Sort actors & Route A world props back-to-front by World (u + v)
    const outlineSoft = this.zone.softOcclusionOutline === true;
    const sortedActors = [...actors].sort((a, b) => (a.u + a.v) - (b.u + b.v));

    // Lay all shadows on the floor before drawing any nearby actor.
    for (const actor of sortedActors) {
      const frame = actor.spriteFrame;
      if (actor.noShadow || !frame?.shadow) continue;
      const { sx, sy } = camera.worldToScene(actor.u, actor.v, actor.z);
      this._blitShadow(Math.round(sx) - frame.anchorX, Math.round(sy) + (frame.shadowOffsetY ?? 0), frame,
        Renderer25D.actorDepth16(actor.u, actor.v));
    }

    const drawList = [
      ...sortedActors.map((item) => ({ kind: "actor", depth: item.u + item.v, item })),
      ...(this.worldProps || []).map((item) => ({ kind: "prop", depth: item.u + item.v, item })),
    ].sort((a, b) => (a.depth - b.depth) || (a.kind === "prop" ? -1 : 1));

    const drawnActors = [];
    for (const entry of drawList) {
      if (entry.kind === "actor") {
        const actor = entry.item;
        const proj = camera.worldToScene(actor.u, actor.v, actor.z);
        const footX = Math.round(proj.sx);
        const footY = Math.round(proj.sy);
        const actorD = Renderer25D.actorDepth16(actor.u, actor.v);

        const frame = actor.spriteFrame;
        if (!frame) continue;
        const drawX = footX - frame.anchorX;
        const drawY = footY - frame.anchorY;
        const srcU32 = frame.u32;
        const sw = frame.w;
        const sh = frame.h;

        for (let sy = 0; sy < sh; sy++) {
          const wy = drawY + sy;
          if (wy < this.top || wy >= this.bottom) continue;
          const rowOff = (wy - this.top) * this.stride - this.left;
          const sRowOff = sy * sw;
          for (let sx = 0; sx < sw; sx++) {
            const wx = drawX + sx;
            if (wx < this.left || wx >= this.left + this.stride) continue;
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
        drawnActors.push({ drawX, drawY, sw, sh, u32: srcU32 });
      } else {
        const prop = entry.item;
        const proj = camera.worldToScene(prop.u, prop.v, prop.z);
        const footX = Math.round(proj.sx);
        const footY = Math.round(proj.sy);
        const drawX = footX - prop.anchorX;
        const drawY = footY - prop.anchorY;
        const sw = prop.w;
        const sh = prop.h;
        const swayX = prop.swayPx ? Math.round(Math.sin(simTime * prop.swayHz + prop.phase) * prop.swayPx) : 0;
        const swayAbs = Math.abs(swayX);
        if (drawX + sw + swayAbs <= this.left || drawX - swayAbs >= this.left + this.stride || drawY + sh <= this.top || drawY >= this.bottom) {
          continue;
        }
        const midSway = swayX > 0 ? Math.floor(swayX / 2) : Math.ceil(swayX / 2);
        const canopyY = prop.canopyY;
        const halfCanopy = canopyY >> 1;
        const propD = Renderer25D.actorDepth16(prop.u, prop.v);
        const srcU32 = prop.u32;
        const behindActors = canopyY > 0
          ? drawnActors.filter((ba) =>
            ba.drawX < drawX + sw + swayAbs && ba.drawX + ba.sw > drawX - swayAbs &&
            ba.drawY < drawY + canopyY && ba.drawY + ba.sh > drawY)
          : [];

        for (let sy = 0; sy < sh; sy++) {
          const wy = drawY + sy;
          if (wy < this.top || wy >= this.bottom) continue;
          const isCanopy = sy < canopyY;
          const rowSway = !isCanopy ? 0 : sy < halfCanopy ? swayX : midSway;
          const rowOff = (wy - this.top) * this.stride - this.left;
          const sRowOff = sy * sw;
          for (let sx = 0; sx < sw; sx++) {
            const px = srcU32[sRowOff + sx];
            const a = px >>> 24;
            if (a === 0) continue;
            const wx = drawX + sx + rowSway;
            if (wx < this.left || wx >= this.left + this.stride) continue;
            if (this.sampleDepthOcclusion(wx, wy, propD) === 1) continue;
            let effA = a;
            if (isCanopy && behindActors.length) {
              for (let k = 0; k < behindActors.length; k++) {
                const ba = behindActors[k];
                const ax = wx - ba.drawX;
                const ay = wy - ba.drawY;
                if (ax >= 0 && ax < ba.sw && ay >= 0 && ay < ba.sh && (ba.u32[ay * ba.sw + ax] >>> 24) >= 96) {
                  effA = Math.round(a * 0.58); // 42% character visibility through foliage
                  break;
                }
              }
            }
            if (effA === 255) {
              this.frameU32[rowOff + wx] = px;
            } else if (effA > 0) {
              const dst = this.frameU32[rowOff + wx];
              const invA = 255 - effA;
              const r = (((px & 255) * effA + (dst & 255) * invA) * 257 + 32768) >>> 16;
              const g = ((((px >>> 8) & 255) * effA + ((dst >>> 8) & 255) * invA) * 257 + 32768) >>> 16;
              const b = ((((px >>> 16) & 255) * effA + ((dst >>> 16) & 255) * invA) * 257 + 32768) >>> 16;
              this.frameU32[rowOff + wx] = 0xff000000 | (b << 16) | (g << 8) | r;
            }
          }
        }
      }
    }

    // Commit Uint32Array frame into offscreen logical canvas
    this.frameCtx.putImageData(this.frameImg, 0, 0);

    // Optional Local Roof-Peel overlay (STUDIO_AUDIT_DECISIONS.md Locked Decision #2)
    if (this.topOverlayImg) {
      const cfg = this.zone?.topOverlay || {};
      const w = this.frameCanvas.width;
      const h = this.frameCanvas.height;
      if (this.peelCanvas.width !== w || this.peelCanvas.height !== h) {
        this.peelCanvas.width = w;
        this.peelCanvas.height = h;
      }
      const pctx = this.peelCtx;
      pctx.globalCompositeOperation = "source-over";
      pctx.clearRect(0, 0, w, h);
      pctx.drawImage(this.topOverlayImg, this.left, this.top, w, h, 0, 0, w, h);
      pctx.globalCompositeOperation = "destination-out";
      const radius = cfg.radiusPx ?? 240;
      const inner = cfg.innerPx ?? Math.round(radius * 0.34);
      const offsetY = cfg.offsetY ?? -72;
      // Peel softly around lead party members (player + companion)
      for (let i = 0; i < Math.min(2, actors.length); i++) {
        const a = actors[i];
        const pt = camera.worldToScene(a.u, a.v, a.z);
        const cx = pt.sx - this.left;
        const cy = pt.sy - this.top + offsetY;
        const r = i === 0 ? radius : radius * 0.72;
        const rIn = i === 0 ? inner : inner * 0.72;
        const grad = pctx.createRadialGradient(cx, cy, rIn, cx, cy, r);
        grad.addColorStop(0, "rgba(0,0,0,0.95)");
        grad.addColorStop(0.62, "rgba(0,0,0,0.72)");
        grad.addColorStop(1, "rgba(0,0,0,0)");
        pctx.fillStyle = grad;
        pctx.beginPath();
        pctx.arc(cx, cy, r, 0, Math.PI * 2);
        pctx.fill();
      }
      pctx.globalCompositeOperation = "source-over";
      this.frameCtx.drawImage(this.peelCanvas, 0, 0);
    }

    if (tint) {
      this.frameCtx.fillStyle = tint;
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

    const topLeft = camera.sceneToScreen(this.left, this.top, viewW, viewH);
    // Smooth anti-aliased scaling for hand-inked storybook art across desktop and phone DPR.
    viewportCtx.imageSmoothingEnabled = true;
    viewportCtx.imageSmoothingQuality = "high";
    const transform = viewportCtx.getTransform();
    viewportCtx.drawImage(
      this.frameCanvas,
      Math.round(topLeft.x * transform.a) / transform.a,
      Math.round(topLeft.y * transform.d) / transform.d,
      this.stride * camera.scale,
      this.frameCanvas.height * camera.scale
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

  _blitShadow(left, footY, frame, actorD) {
    const { alpha, radius } = frame.shadow;
    for (let dy = -radius; dy <= radius; dy++) {
      const wy = footY + dy;
      if (wy < this.top || wy >= this.bottom) continue;
      const row = (dy + radius) * frame.w;
      for (let x = 0; x < frame.w; x++) {
        const a = alpha[row + x];
        const wx = left + x;
        if (!a || wx < this.left || wx >= this.left + this.stride) continue;
        if (this.sampleDepthOcclusion(wx, wy, actorD) !== 0) continue;
        const idx = (wy - this.top) * this.stride + wx - this.left;
        const dst = this.frameU32[idx];
        const r = ((dst & 255) * (256 - a)) >> 8;
        const g = (((dst >>> 8) & 255) * (256 - a)) >> 8;
        const b = (((dst >>> 16) & 255) * (256 - a * 0.86)) >> 8;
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
        this.frameCtx.fillRect(Math.round(sp.sx) - this.left - 1, Math.round(sp.sy) - this.top - 1, 2, 2);
      }
    }
  }

  _drawDepthDebug() {
    const img = this.frameCtx.getImageData(0, 0, this.stride, this.frameCanvas.height);
    const dst = img.data;
    for (let j = 0; j < dst.length; j += 4) {
      const row = Math.floor(j / (4 * this.stride));
      const i = j + 4 * (this.left + this.top * this.w + row * (this.w - this.stride));
      if (this.depthBytes[i + 3] < 128) continue;
      const isSoft = this.depthBytes[i + 1] === 128;
      dst[j] = isSoft ? 80 : 230;
      dst[j + 1] = isSoft ? 220 : 90;
      dst[j + 2] = isSoft ? 180 : 120;
      dst[j + 3] = 255;
    }
    this.frameCtx.putImageData(img, 0, 0);
  }
}
