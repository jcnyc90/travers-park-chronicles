/**
 * Phase 1A Procedural 640x360 2:1 Isometric Sandbox ("Post Office Lobby Proof")
 * Generates the exact 3 buffers that Phase 1B painted PNGs will plug straight into:
 *   1. baseCanvas (640x360 crisp pixel-art base plate)
 *   2. walkData   (V2.0 walk + elevation buffer)
 *   3. depthData  (V2.0 RGBA depth occluder buffer with solid counters + Bayer X-Ray tree)
 */
import { IsoCamera25D } from "../engine/isoCamera.js";

const W = 640;
const H = 360;
const ORIGIN_X = 320;
const ORIGIN_Y = 92;
const TILE_W = 32;
const TILE_H = 16;

function iso(u, v, z = 0) {
  return IsoCamera25D.isoToScene(u, v, z, ORIGIN_X, ORIGIN_Y, TILE_W, TILE_H);
}

function drawPoly(ctx, pts, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(Math.round(pts[0].x), Math.round(pts[0].y));
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(Math.round(pts[i].x), Math.round(pts[i].y));
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

/** Draw a 2:1 isometric 3D box (top + left + right faces) */
function drawIsoBox(ctx, u0, v0, u1, v1, z0, z1, topCol, leftCol, rightCol, outline = "#241d22") {
  const t0 = iso(u0, v0, z1);
  const t1 = iso(u1, v0, z1);
  const t2 = iso(u1, v1, z1);
  const t3 = iso(u0, v1, z1);
  const b1 = iso(u1, v0, z0);
  const b2 = iso(u1, v1, z0);
  const b3 = iso(u0, v1, z0);

  // Left face (south-west facing)
  drawPoly(ctx, [t3, t2, b2, b3], leftCol, outline, 1);
  // Right face (south-east facing)
  drawPoly(ctx, [t2, t1, b1, b2], rightCol, outline, 1);
  // Top face
  drawPoly(ctx, [t0, t1, t2, t3], topCol, outline, 1);
}

/** Encode a polygon into the V2.0 Depth buffer (A=255, R=floor(D/2), G=tag, B=(D&1)*255) */
function paintDepthPoly(depthCtx, pts, depthVal, tag = 0) {
  const d = Math.max(0, Math.min(510, Math.round(depthVal)));
  const r = Math.floor(d / 2);
  const b = (d & 1) ? 255 : 0;
  drawPoly(depthCtx, pts, `rgba(${r},${tag},${b},1)`);
}

function paintDepthIsoBox(depthCtx, u0, v0, u1, v1, z0, z1, tag = 0) {
  const t0 = iso(u0, v0, z1);
  const t1 = iso(u1, v0, z1);
  const t2 = iso(u1, v1, z1);
  const t3 = iso(u0, v1, z1);
  const b1 = iso(u1, v0, z0);
  const b2 = iso(u1, v1, z0);
  const b3 = iso(u0, v1, z0);
  // Ground contact depth D = y_foot + z_elev at the front-most corner
  const footDepth = Math.round(b2.y + z0);
  paintDepthPoly(depthCtx, [t3, t2, b2, b3], footDepth, tag);
  paintDepthPoly(depthCtx, [t2, t1, b1, b2], footDepth, tag);
  paintDepthPoly(depthCtx, [t0, t1, t2, t3], footDepth, tag);
}

export function buildSandboxScene() {
  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = W; baseCanvas.height = H;
  const ctx = baseCanvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;

  const walkCanvas = document.createElement("canvas");
  walkCanvas.width = W; walkCanvas.height = H;
  const wctx = walkCanvas.getContext("2d");
  wctx.imageSmoothingEnabled = false;

  const depthCanvas = document.createElement("canvas");
  depthCanvas.width = W; depthCanvas.height = H;
  const dctx = depthCanvas.getContext("2d");
  dctx.imageSmoothingEnabled = false;

  // Background void
  ctx.fillStyle = "#191522";
  ctx.fillRect(0, 0, W, H);
  // Non-walkable default (R=0)
  wctx.fillStyle = "rgb(0,0,0)";
  wctx.fillRect(0, 0, W, H);

  // 1. Main Lobby Terrazzo Floor (u: 0..10, v: 0..10, z=0)
  for (let u = 0; u < 10; u++) {
    for (let v = 0; v < 10; v++) {
      const checker = (u + v) % 2 === 0;
      const col = checker ? "#c8c2b8" : "#beb7ac";
      drawPoly(
        ctx,
        [iso(u, v, 0), iso(u + 1, v, 0), iso(u + 1, v + 1, 0), iso(u, v + 1, 0)],
        col,
        "#aca59a",
        0.5
      );
    }
  }
  // Mark main floor walkable (R=220, G=0 elev, B=200 stone)
  drawPoly(
    wctx,
    [iso(0.25, 0.25, 0), iso(9.75, 0.25, 0), iso(9.75, 9.75, 0), iso(0.25, 9.75, 0)],
    "rgb(220,0,200)"
  );

  // 2. Back Architectural Walls (North-West & North-East — historic Post Office brick + warm trim)
  drawIsoBox(ctx, -0.35, -0.35, 10, 0, 0, 48, "#6f4a3c", "#8e5b47", "#7c4d3b");
  drawIsoBox(ctx, -0.35, 0, 0, 10, 0, 48, "#6f4a3c", "#98634e", "#7c4d3b");

  // 3. Raised Mail Mezzanine Deck (u: 0.3..4.2, v: 0.3..5.2, z=18px)
  drawIsoBox(ctx, 0.2, 0.2, 4.2, 5.2, 0, 18, "#d4b486", "#9a7650", "#826140");
  // Mark raised deck walkable at elev=18 -> G = 18 * 4 = 72
  drawPoly(
    wctx,
    [iso(0.35, 0.35, 18), iso(4.05, 0.35, 18), iso(4.05, 5.05, 18), iso(0.35, 5.05, 18)],
    "rgb(220,72,40)"
  );
  // Block the sheer drop-off edge under the deck
  drawPoly(
    wctx,
    [iso(0.2, 5.2, 0), iso(4.2, 5.2, 0), iso(4.2, 5.7, 0), iso(0.2, 5.7, 0)],
    "rgb(0,0,0)"
  );

  // 4. Working 2:1 Isometric Staircase (u: 4.2..5.8, v: 2.2..3.8, z: 18 -> 0)
  const steps = 6;
  for (let s = 0; s < steps; s++) {
    const t0 = s / steps;
    const t1 = (s + 1) / steps;
    const u0 = 4.2 + t0 * 1.6;
    const u1 = 4.2 + t1 * 1.6;
    const zTop = Math.round(18 * (1 - t0));
    drawIsoBox(ctx, u0, 2.2, u1, 3.8, 0, zTop, "#c9a574", "#8e6b48", "#79593a");
    const gElev = Math.round(zTop * 4);
    drawPoly(
      wctx,
      [iso(u0 - 0.08, 2.25, zTop), iso(u1 + 0.08, 2.25, zTop), iso(u1 + 0.08, 3.75, zTop), iso(u0 - 0.08, 3.75, zTop)],
      `rgb(220,${gElev},120)`
    );
  }

  // 5. Walk-Behind Wooden Mezzanine Railing (solid occluder on top of z=18 deck!)
  drawIsoBox(ctx, 0.25, 4.95, 4.15, 5.2, 18, 32, "#7d5336", "#5e3d27", "#4c301e");
  paintDepthIsoBox(dctx, 0.25, 4.95, 4.15, 5.2, 18, 32, 0);

  // 6. Central Post Office Service Counter (u: 5.5..8.8, v: 4.6..5.6, z: 0..22) — Walk behind & in front!
  drawIsoBox(ctx, 5.5, 4.6, 8.8, 5.6, 0, 22, "#b5895a", "#7f5838", "#6b482c");
  drawPoly(
    wctx,
    [iso(5.4, 4.5, 0), iso(8.9, 4.5, 0), iso(8.9, 5.7, 0), iso(5.4, 5.7, 0)],
    "rgb(0,0,0)"
  );
  paintDepthIsoBox(dctx, 5.5, 4.6, 8.8, 5.6, 0, 22, 0);

  // Redacted Mail Parcel on the counter (interactable!)
  drawIsoBox(ctx, 6.8, 4.85, 7.5, 5.35, 22, 26, "#e8dcc4", "#c9ba9d", "#b4a386");
  // Tiny red stamp on parcel
  const stamp = iso(7.15, 5.1, 26.5);
  ctx.fillStyle = "#c93b3b";
  ctx.fillRect(Math.round(stamp.x) - 2, Math.round(stamp.y) - 1, 4, 2);

  // 7. Potted Lobby Tree (u: 3.0..3.8, v: 7.2..8.0) — Trunk = Solid, Canopy = 2x2 Bayer X-Ray (tag=128)!
  drawIsoBox(ctx, 3.0, 7.2, 3.8, 8.0, 0, 12, "#8c5b3e", "#6f442c", "#593522");
  drawPoly(
    wctx,
    [iso(2.9, 7.1, 0), iso(3.9, 7.1, 0), iso(3.9, 8.1, 0), iso(2.9, 8.1, 0)],
    "rgb(0,0,0)"
  );
  paintDepthIsoBox(dctx, 3.0, 7.2, 3.8, 8.0, 0, 12, 0);
  // Trunk
  drawIsoBox(ctx, 3.28, 7.48, 3.52, 7.72, 12, 34, "#6b472d", "#543622", "#432a1a");
  paintDepthIsoBox(dctx, 3.28, 7.48, 3.52, 7.72, 12, 34, 0);
  // Canopy (crisp layered pixel circles + tag 128 for 2x2 Bayer X-Ray when Jusselia walks behind!)
  const canopyCenter = iso(3.4, 7.6, 46);
  const canopyBaseDepth = Math.round(iso(3.8, 8.0, 0).y + 2);
  const puffs = [
    { dx: 0, dy: 0, r: 19, col: "#2f6b41" },
    { dx: -10, dy: 4, r: 13, col: "#3d8251" },
    { dx: 10, dy: 3, r: 14, col: "#275936" },
    { dx: -2, dy: -7, r: 14, col: "#4c9961" }
  ];
  for (const p of puffs) {
    ctx.beginPath();
    ctx.arc(Math.round(canopyCenter.x + p.dx), Math.round(canopyCenter.y + p.dy), p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.col;
    ctx.fill();
    ctx.strokeStyle = "#19321f";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Encode canopy into depth buffer with G=128 (Bayer X-Ray tag)
    const r = Math.floor(canopyBaseDepth / 2);
    const b = (canopyBaseDepth & 1) ? 255 : 0;
    dctx.beginPath();
    dctx.arc(Math.round(canopyCenter.x + p.dx), Math.round(canopyCenter.y + p.dy), p.r, 0, Math.PI * 2);
    dctx.fillStyle = `rgba(${r},128,${b},1)`;
    dctx.fill();
  }

  // 8. Front Low Cutaway Wall (u: 0..10, v: 9.7..10, z: 0..14) — always foreground occlusion
  drawIsoBox(ctx, 0, 9.75, 10, 10, 0, 14, "#7a5343", "#5e3d30", "#4d3025");
  paintDepthIsoBox(dctx, 0, 9.75, 10, 10, 0, 14, 0);

  const parcelAnchor = iso(7.15, 5.1, 0);

  return {
    id: "post_office_lobby_sandbox",
    name: "US Post Office Lobby (Phase 1A Sandbox)",
    width: W,
    height: H,
    baseCanvas,
    walkCanvas,
    depthCanvas,
    walkData: wctx.getImageData(0, 0, W, H).data,
    depthData: dctx.getImageData(0, 0, W, H).data,
    interactables: [
      {
        id: "redacted_mail",
        label: "Redacted Mail Parcel",
        x: parcelAnchor.x,
        y: parcelAnchor.y,
        radius: 44,
        speaker: "Jusselia",
        lines: [
          "After five years of waiting... the federal & NYPD records finally arrived. Almost every line is blacked out.",
          "Wait—there's one unredacted address near 79-17 Roosevelt Ave. Spencer, looks like we're taking the long way down 77th St."
        ]
      }
    ]
  };
}
