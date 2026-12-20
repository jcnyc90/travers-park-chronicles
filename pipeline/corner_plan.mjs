// Plan and north elevation for Director review. All plan layers use the
// same metre transform, including the independent OSM comparison points.
export function drawPlan(createCanvas, source, zone, pits, grid, bounds) {
  const canvas = createCanvas(1620, 1050),
    g = canvas.getContext("2d");
  const ink = "#213746",
    paper = "#f8f6ed",
    cream = "#f5e4c4",
    blue = "#125b79",
    amber = "#a64c2c";
  const box = (x, y, w, h, c) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  function text(s, x, y, size = 22, color = ink, bold = false) {
    g.font = (bold ? "bold " : "") + size + "px Helvetica";
    g.fillStyle = color;
    g.fillText(s, x, y);
  }
  function polygon(points, color, line, width) {
    g.beginPath();
    for (const pt of points) g.lineTo(...pt);
    g.closePath();
    if (color) {
      g.fillStyle = color;
      g.fill();
    }
    if (line) {
      g.strokeStyle = line;
      g.lineWidth = width;
      g.stroke();
    }
  }
  function dot(x, y, r, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, 2 * Math.PI);
    g.fill();
  }
  box(0, 0, 1620, 1050, paper);
  text("37th Avenue   /   Post Office to 78th Street", 48, 66, 42, ink, true);
  text("ZONE 2    •    BLOCKOUT", 1290, 63, 21, blue, true);
  const x = (u) => 48 + (u - 54) * 15,
    y = (v) => 210 + v * 15;
  g.save();
  g.beginPath();
  g.rect(48, 103, 1524, 476);
  g.clip();
  box(48, 103, 1524, 476, "#c3d5c3");
  g.save();
  g.setTransform(15, 0, 0, 15, x(0), y(0));
  box(40, -10, 130, 19, "#536876");
  box(78, -10, 14, 45, "#536876");
  for (const s of source.sidewalks) polygon(s.rings[0], paper, "#829095", 0.06);
  for (const b of source.buildings.filter((b) => ["4029915", "4029892"].includes(b.bin)))
    polygon(b.rings[0], b.bin === "4029915" ? "#c8896c" : "#87a492", ink, 0.11);
  for (let i = 0; i < grid.walkable.length; i++)
    if (grid.walkable[i])
      box(
        bounds.uMin + (i % grid.cols) * 0.25,
        bounds.vMin + Math.floor(i / grid.cols) * 0.25,
        0.25,
        0.25,
        grid.surfaceId[i] === 3 ? "#da9b39" : "#83cccc",
      );
  for (const [u, v] of pits) box(u - 0.625, v - 0.625, 1.25, 1.25, ink);
  polygon(source.crossings[0].rings[0], "#f3b657", ink, 0.08);
  for (const { u, v } of zone.street.signal.anchors) dot(u, v, 0.38, ink);
  for (const [u, v] of [
    [80.909, 8.987],
    [85.205, 9.05],
    [89.576, 9.123],
  ])
    dot(u, v, 0.29, "#c74155");
  g.restore();
  text("37 AV    /    EASTBOUND", x(99), y(2), 22, paper, true);
  text("78 ST", x(83), y(2), 22, paper, true);
  text("28419", x(76), y(6.25), 20, cream, true);
  text("28433", x(89), y(6.25), 20, cream, true);
  text("P.S. 69 yard", x(64), y(15.5), 22, ink, true);
  text("1288", x(64), y(17.35), 20);
  text("78–02   /   Post Office", x(114), y(19), 27, ink, true);
  text("1289    •    BIN 4029915", x(114), y(21.4), 20);
  text("≈ steps", x(134), y(16.8), 19, ink, true);
  text("10 m", x(95), y(21.8), 19);
  box(x(95), y(22.5), 150, 4, ink);
  box(x(95), y(22.5) - 7, 3, 12, ink);
  box(x(105), y(22.5) - 7, 3, 12, ink);
  g.restore();
  for (const [left, color, name] of [
    [50, "#65b9ba", "Playable sidewalk"],
    [315, "#e3a443", "DOT ramp link / estimated steps"],
    [735, "#c74155", "OSM curb and crossing"],
    [1060, ink, "2015 tree sites"],
    [1310, "#c8896c", "NYC footprint"],
  ]) {
    box(left, 605, 19, 19, color);
    text(name, left + 31, 622, 21);
  }
  text("North entrance   /   measured roof height, estimated details", 48, 700, 31, ink, true);
  // A diagram of the central portion, not an invented bay count for the wings.
  const base = 971,
    m = 36,
    center = 390,
    top = base - m * 6.20268;
  box(48, top, 684, base - top, "#ae6c55");
  box(48, base - 18, 684, 18, "#c6b496");
  box(48, top + 16, 684, 6, "#825e50");
  polygon(
    [
      [center - 168, top + 18],
      [center, top - 24],
      [center + 168, top + 18],
    ],
    cream,
    ink,
    2,
  );
  box(center - 168, top + 18, 336, 26, cream);
  text("UNITED STATES POST OFFICE", center - 133, top + 38, 18, ink, true);
  for (const i of [-2, -1, 1, 2]) {
    const cx = center + i * 111;
    box(cx - 25, base - 125, 50, 89, cream);
    box(cx - 20, base - 120, 40, 79, blue);
    for (let k = 1; k < 4; k++) box(cx - 20 + 10 * k, base - 120, 1.5, 79, cream);
    for (let k = 1; k < 6; k++) box(cx - 20, base - 120 + 13 * k, 40, 1.5, cream);
  }
  dot(center, base - 108, 45, cream);
  dot(center, base - 108, 38, blue);
  box(center - 45, base - 109, 90, 89, cream);
  box(center - 31, base - 98, 62, 78, blue);
  box(center, base - 98, 2, 78, cream);
  for (let i = 0; i < 4; i++) box(center - 73 - i * 5, base - 20 + i * 5, 146 + i * 10, 4, cream);
  box(48, base, 684, 3, ink);
  text("Central bays only    •    Looking south from 37th Avenue", 48, 1011, 21);
  text("6.20 m    /    One storey", 797, 764, 25, blue, true);
  text("The street view cuts away the foreground above 0.66 m.", 797, 800);
  text("Photos show an arched fanlight, pediment and four rises.", 797, 834);
  text("The door changed between the 2019 and 2026 views.", 797, 868);
  text("Placement still to check", 797, 924, 25, amber, true);
  text("Door centre, step dimensions, sign supports and stripe limits.", 797, 960);
  text("The ramp line sits about 1.1 m south of the OSM crossing.", 797, 994);
  return canvas.toBuffer("image/png");
}
