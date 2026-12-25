/**
 * Pure-Node Orthographic 2:1 Isometric CPU 3D Rasterizer (32.0 ortho-px/m)
 * Emits aligned lossless RGBA plates with IoU = 1.000:
 *   - base.png               (full-height scene + cool-grey ground R - B <= 18)
 *   - depth16.png            (V6.2 uint16 Depth16: D = R*256 + B, G = 0 solid / 128 soft fade)
 *   - 04_top_overlay_rgba.png (south-curb roof-peel layer above z = 2.6 m)
 */

export const PROJECTION_32 = {
  tileW: 32.0,
  tileH: 16.0,
  zScalePxPerMeter: 27.7128, // 32.0 * cos(30 deg)
  camForwardZ: -0.5,
};

export function actorDepth16(uPlusV) {
  return Math.max(0, Math.min(65535, Math.round(1000 + uPlusV * 16)));
}

export function projectUVZ(u, v, z, proj) {
  return [
    proj.originX + (u - v) * (proj.tileW * 0.5),
    proj.originY + (u + v) * (proj.tileH * 0.5) - z * proj.zScalePxPerMeter,
  ];
}

// Upper-left warm morning directional key light (aligned with VISUAL_GLUE.md)
const LIGHT_DIR = (() => {
  const lx = -0.35, ly = 0.45, lz = 0.82;
  const len = Math.hypot(lx, ly, lz);
  return [lx / len, ly / len, lz / len];
})();

function shadeColor(baseRGB, normal, tag) {
  const [r, g, b] = baseRGB;
  const dot = Math.max(0, normal[0] * LIGHT_DIR[0] + normal[1] * LIGHT_DIR[1] + normal[2] * LIGHT_DIR[2]);
  // Quantized soft storybook shading bands + directional face differentiation
  let mult = 0.72 + 0.34 * dot;
  if (normal[2] > 0.85) mult = 1.03; // roofs slightly brighter
  else if (normal[0] > 0.7) mult = 0.80; // east faces cooler mid-shadow
  else if (normal[1] > 0.7) mult = 0.96; // south faces warm sunlit
  if (tag === "glass") mult = 0.92;
  if (tag === "door") mult = 0.78;
  return [
    Math.max(0, Math.min(255, Math.round(r * mult))),
    Math.max(0, Math.min(255, Math.round(g * mult))),
    Math.max(0, Math.min(255, Math.round(b * mult))),
  ];
}

export class IsoSceneBuffer {
  constructor(w, h, proj, bgRGB = [144, 152, 154]) {
    this.w = w;
    this.h = h;
    this.proj = proj;
    this.color = new Uint8ClampedArray(w * h * 4);
    this.zBuf = new Float32Array(w * h).fill(-1e9);
    this.idBuf = new Uint16Array(w * h); // for crisp 1px structural ink edges

    this.depth16 = new Uint8ClampedArray(w * h * 4); // RGBA V6.2 Depth16
    this.topColor = new Uint8ClampedArray(w * h * 4); // 04_top_overlay_rgba.png
    this.topZBuf = new Float32Array(w * h).fill(-1e9);

    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      this.color[o] = bgRGB[0];
      this.color[o + 1] = bgRGB[1];
      this.color[o + 2] = bgRGB[2];
      this.color[o + 3] = 255;
    }
  }

  /** Orthographic camera-space depth key (larger = closer to SE->NW camera eye) */
  static viewDepth(u, v, z) {
    // Camera eye sits along (+1, +1, +sqrt(2/3)) direction
    return (u + v) * 0.70710678 + z * 0.81649658;
  }

  /** Draw flat ground polygon at z = 0..elev (never writes to depth16 occluders!) */
  fillGroundPolygon(ring, rgb, z = 0) {
    if (ring.length < 3) return;
    // Fan or ear-clipping via simple triangle fan for convex/star or provided tris
    const pts = ring.map(([u, v]) => [...projectUVZ(u, v, z, this.proj), u, v, z]);
    let minX = this.w, maxX = 0, minY = this.h, maxY = 0;
    for (const p of pts) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(this.h - 1, Math.ceil(maxY));
    const x0 = Math.max(0, Math.floor(minX));
    const x1 = Math.min(this.w - 1, Math.ceil(maxX));
    if (x0 > x1 || y0 > y1) return;

    // Scanline polygon fill (handles non-convex NYC sidewalk polygons accurately!)
    const n = pts.length;
    for (let y = y0; y <= y1; y++) {
      const sy = y + 0.5;
      const xs = [];
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const yi = pts[i][1], yj = pts[j][1];
        if ((yi > sy) !== (yj > sy)) {
          const xi = pts[i][0], xj = pts[j][0];
          xs.push(xi + ((sy - yi) * (xj - xi)) / (yj - yi));
        }
      }
      if (xs.length < 2) continue;
      xs.sort((a, b) => a - b);
      const rowOff = y * this.w;
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const sx0 = Math.max(x0, Math.ceil(xs[k] - 0.5));
        const sx1 = Math.min(x1, Math.floor(xs[k + 1] - 0.5));
        for (let x = sx0; x <= sx1; x++) {
          const o = (rowOff + x) * 4;
          this.color[o] = rgb[0];
          this.color[o + 1] = rgb[1];
          this.color[o + 2] = rgb[2];
          this.color[o + 3] = 255;
        }
      }
    }
  }

  /** Rasterize one 3D triangle into base.png, depth16.png, and optional 04_top_overlay_rgba.png */
  drawTriangle3D(tri, objectId = 1, writeDepth16 = true, skipTopOverlayDepth16 = false) {
    const [ax, ay] = projectUVZ(tri.p0[0], tri.p0[1], tri.p0[2], this.proj);
    const [bx, by] = projectUVZ(tri.p1[0], tri.p1[1], tri.p1[2], this.proj);
    const [cx, cy] = projectUVZ(tri.p2[0], tri.p2[1], tri.p2[2], this.proj);

    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(area) < 1e-4) return;

    const loX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const hiX = Math.min(this.w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const loY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const hiY = Math.min(this.h - 1, Math.ceil(Math.max(ay, by, cy)));
    if (loX > hiX || loY > hiY) return;

    const vda = IsoSceneBuffer.viewDepth(tri.p0[0], tri.p0[1], tri.p0[2]);
    const vdb = IsoSceneBuffer.viewDepth(tri.p1[0], tri.p1[1], tri.p1[2]);
    const vdc = IsoSceneBuffer.viewDepth(tri.p2[0], tri.p2[1], tri.p2[2]);

    const uva = tri.p0[0] + tri.p0[1];
    const uvb = tri.p1[0] + tri.p1[1];
    const uvc = tri.p2[0] + tri.p2[1];
    const maxZ = Math.max(tri.p0[2], tri.p1[2], tri.p2[2]);

    const shaded = shadeColor(tri.color, tri.normal, tri.tag);
    const invArea = 1 / area;
    const isSoft = Boolean(tri.softFade);
    const isTop = Boolean(tri.topOverlay);

    for (let y = loY; y <= hiY; y++) {
      const py = y + 0.5;
      const rowOff = y * this.w;
      for (let x = loX; x <= hiX; x++) {
        const px = x + 0.5;
        const w0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) * invArea;
        if (w0 < -1e-5) continue;
        const w1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) * invArea;
        if (w1 < -1e-5 || w0 + w1 > 1 + 1e-5) continue;
        const w2 = 1 - w0 - w1;

        const vd = w0 * vda + w1 * vdb + w2 * vdc;
        const idx = rowOff + x;
        const o = idx * 4;

        // 1. Main base buffer (excludes south-curb roof-peel massing so local Roof-Peel reveals sidewalk cleanly!)
        if (!isTop && vd >= this.zBuf[idx] - 1e-4) {
          this.zBuf[idx] = vd;
          this.idBuf[idx] = objectId;
          this.color[o] = shaded[0];
          this.color[o + 1] = shaded[1];
          this.color[o + 2] = shaded[2];
          this.color[o + 3] = 255;
        }

        // 2. Depth16 occluder buffer (only vertical occluders above floor z > 0.02m;
        //    optionally skip topOverlay roofs so Roof-Peel halo reveals characters underneath!)
        if (writeDepth16 && maxZ > 0.02 && !(skipTopOverlayDepth16 && isTop)) {
          const d16 = actorDepth16(w0 * uva + w1 * uvb + w2 * uvc);
          const prevD = this.depth16[o + 3] >= 128 ? (this.depth16[o] << 8) | this.depth16[o + 2] : -1;
          if (d16 >= prevD) {
            this.depth16[o] = (d16 >> 8) & 255;
            this.depth16[o + 1] = isSoft ? 128 : 0;
            this.depth16[o + 2] = d16 & 255;
            this.depth16[o + 3] = 255;
          }
        }

        // 3. Separate south-curb Roof-Peel overlay (04_top_overlay_rgba.png)
        if (isTop && vd >= this.topZBuf[idx] - 1e-4) {
          this.topZBuf[idx] = vd;
          this.topColor[o] = shaded[0];
          this.topColor[o + 1] = shaded[1];
          this.topColor[o + 2] = shaded[2];
          this.topColor[o + 3] = 255;
        }
      }
    }
  }

  /** Apply crisp 1px #241d22 structural ink outline along building/depth silhouettes (ply2d pattern) */
  applyStructuralOutlines() {
    const ink = [36, 29, 34]; // ARCHITECTURE.md §4 #241d22 structural ink
    const w = this.w, h = this.h;
    const marks = [];
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        const id = this.idBuf[idx];
        if (id === 0) continue;
        const z = this.zBuf[idx];
        // Silhouette against empty ground or closer object boundary
        if (
          this.idBuf[idx + 1] !== id && z > this.zBuf[idx + 1] + 0.25 ||
          this.idBuf[idx - 1] !== id && z > this.zBuf[idx - 1] + 0.25 ||
          this.idBuf[idx + w] !== id && z > this.zBuf[idx + w] + 0.25 ||
          this.idBuf[idx - w] !== id && z > this.zBuf[idx - w] + 0.25
        ) {
          marks.push(idx);
        }
      }
    }
    for (const idx of marks) {
      const o = idx * 4;
      this.color[o] = ink[0];
      this.color[o + 1] = ink[1];
      this.color[o + 2] = ink[2];
    }

    // Crisp 1px structural outline on 04_top_overlay_rgba.png outer silhouette
    const topMarks = [];
    for (let y = 1; y < h - 1; y++) {
      const row = y * w;
      for (let x = 1; x < w - 1; x++) {
        const idx = row + x;
        if (this.topColor[idx * 4 + 3] < 128) continue;
        if (
          this.topColor[(idx + 1) * 4 + 3] < 128 ||
          this.topColor[(idx - 1) * 4 + 3] < 128 ||
          this.topColor[(idx + w) * 4 + 3] < 128 ||
          this.topColor[(idx - w) * 4 + 3] < 128
        ) {
          topMarks.push(idx);
        }
      }
    }
    for (const idx of topMarks) {
      const o = idx * 4;
      this.topColor[o] = ink[0];
      this.topColor[o + 1] = ink[1];
      this.topColor[o + 2] = ink[2];
    }
  }

  /** Build depth-correct full-height composite (base + 04_top_overlay_rgba.png) */
  buildFullHeightComposite() {
    const out = new Uint8ClampedArray(this.color);
    const total = this.w * this.h;
    for (let idx = 0; idx < total; idx++) {
      const o = idx * 4;
      if (this.topColor[o + 3] >= 128 && this.topZBuf[idx] >= this.zBuf[idx] - 1e-4) {
        out[o] = this.topColor[o];
        out[o + 1] = this.topColor[o + 1];
        out[o + 2] = this.topColor[o + 2];
        out[o + 3] = 255;
      }
    }
    return out;
  }
}
