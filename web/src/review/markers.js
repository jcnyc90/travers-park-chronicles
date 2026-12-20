// Draw the review signal faces once. These are anchored to surveyed
// crossings, independent of pole placement, and share the sprite depth pass.
export function signalFace(state) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 72;
  const ctx = canvas.getContext("2d");
  const walk = state === "walk";
  const ink = walk ? "#fcfff7" : "#ff8342";
  ctx.fillStyle = "#eda944";
  ctx.beginPath();
  ctx.roundRect(1, 1, 62, 60, 9);
  ctx.fill();
  ctx.fillStyle = "#202936";
  ctx.beginPath();
  ctx.roundRect(5, 5, 54, 52, 6);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(25, 60);
  ctx.lineTo(39, 60);
  ctx.lineTo(32, 69);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = ctx.fillStyle = ink;
  function line(...points) {
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  }
  if (walk) {
    ctx.beginPath();
    ctx.arc(35, 15, 5, 0, 2 * Math.PI);
    ctx.fill();
    line([20, 31], [31, 22], [40, 30], [46, 30]);
    line([31, 22], [29, 34], [38, 40], [40, 48]);
    line([29, 34], [24, 44], [18, 47]);
  } else {
    for (let i = 0; i < 4; i++)
      line([24 + i * 6, 33], [24 + i * 6, [17, 12, 14, 20][i]]);
    line([24, 39], [16, 29]);
    ctx.beginPath();
    ctx.roundRect(21.5, 26, 23, 22, 8);
    ctx.fill();
  }
  return {
    w: 64,
    h: 72,
    anchorX: 32,
    anchorY: 68,
    u32: new Uint32Array(ctx.getImageData(0, 0, 64, 72).data.buffer),
  };
}

// Temporary ground marker, composited in the same depth pass as actors.
export function paperMarker() {
  const canvas = document.createElement("canvas");
  canvas.width = 50;
  canvas.height = 32;
  const c = canvas.getContext("2d");
  c.transform(1, 0.5, -1, 0.5, 25, 3);
  c.fillStyle = "#fff4c7";
  c.strokeStyle = "#784325";
  c.lineWidth = 2;
  c.beginPath();
  for (const [x, y] of [
    [0, 0],
    [20, 0],
    [20, 22],
    [15, 19],
    [10, 23],
    [5, 20],
    [0, 22],
  ])
    c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.stroke();
  c.fillStyle = "#513829";
  for (const y of [5, 10, 15]) c.fillRect(4, y, y === 15 ? 7 : 12, 2);
  return {
    w: 50,
    h: 32,
    anchorX: 25,
    anchorY: 16,
    u32: new Uint32Array(c.getImageData(0, 0, 50, 32).data.buffer),
  };
}
