// The overview and the tap surface read the same exported grid. Map pixels
// are converted back to metres before a destination reaches the controller.
export class StreetUI {
  constructor(street, player, flags, interact, walk) {
    this.street = street;
    this.player = player;
    this.flags = flags;
    this.task = street.data.objective;
    this.markers = document.getElementById("street-markers");
    this.markers.replaceChildren();
    this.badges = [];
    for (const item of [street.neighbor, ...street.items]) {
      if (!item) continue;
      const badge = document.createElement("button");
      badge.className = "world-label";
      badge.textContent = item.label;
      badge.onclick = () => interact(item);
      this.markers.append(badge);
      this.badges.push({ item, badge });
    }
    const map = (this.map = document.getElementById("walk-map"));
    const p = street.physics;
    map.onclick = (event) => {
      const box = map.getBoundingClientRect();
      const u =
        p.uMin + ((event.clientX - box.left) / box.width) * (p.uMax - p.uMin);
      const v =
        p.vMin + ((event.clientY - box.top) / box.height) * (p.vMax - p.vMin);
      walk({ u, v });
    };
    document.getElementById("map-west").textContent = this.task.labels[0];
    document.getElementById("map-east").textContent = this.task.labels[1];
    this.refresh();
  }

  refresh() {
    const [a, b] = this.task.parts;
    this.stage = Number(!!this.flags[a]) + 2 * Number(!!this.flags[b]);
    const [title, hint] = this.task.stages[this.stage];
    document.getElementById("zone-title").textContent = title;
    document.getElementById("next-action").textContent = hint;
    document.getElementById("telemetry-line").textContent = this.task.preview;
    document
      .getElementById("telemetry-pill")
      .classList.toggle("solved", this.stage === 3);
  }

  blocked({ u, v }) {
    const { physics: p, data } = this.street;
    const messages = this.task.obstacles;
    const [east, west] = this.street.signal.anchors;
    let reason = "blocked";
    if (
      u < p.uMin ||
      u >= p.uMax ||
      (v >= p.vMax && u >= west.u && u <= east.u)
    )
      reason = "edge";
    else if (
      data.pits.some(([x, y]) => Math.abs(u - x) < 0.8 && Math.abs(v - y) < 0.8)
    )
      reason = "pit";
    else if (v < Math.min(west.v, east.v) || (u > west.u && u < east.u))
      reason = "road";
    else if (v > Math.max(west.v, east.v))
      reason = u < west.u ? "yard" : "front";
    this.message = messages[reason];
    this.until = performance.now() + 2100;
  }

  drawMap() {
    const p = this.street.physics,
      map = this.map;
    const ctx = map.getContext("2d");
    const w = map.width / p.cols,
      h = map.height / p.rows;
    ctx.fillStyle = "#354454";
    ctx.fillRect(0, 0, map.width, map.height);
    for (let i = 0; i < p.walkable.length; i++) {
      if (!p.walkable[i]) continue;
      ctx.fillStyle = p.surfaceId[i] === 1 ? "#99e6d0" : "#ffe0a0";
      ctx.fillRect(
        (i % p.cols) * w,
        Math.floor(i / p.cols) * h,
        w + 0.5,
        h + 0.5,
      );
    }
    const dot = (point, color) => {
      const x = ((point.u - p.uMin) / p.cell) * w,
        y = ((point.v - p.vMin) / p.cell) * h;
      ctx.beginPath();
      const ratio =
        map.clientWidth / map.width / (map.clientHeight / map.height);
      ctx.ellipse(x, y, 18, 18 * ratio, 0, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.strokeStyle = "#151d2d";
      ctx.lineWidth = 5;
      ctx.stroke();
    };
    for (const { item } of this.badges) {
      if (!this.flags[item.hideFlag || item.repeatFlag]) dot(item, "#ffc346");
    }
    dot(this.player, "#ffffff");
  }

  render(camera, width, height) {
    const { street, player } = this;
    const hint = document.getElementById("touch-hint");
    const wait =
      street.seconds +
      (street.light.state === "clear" ? street.signal.cycle[0].seconds : 0);
    const status = street.waiting(player)
      ? this.task.wait + " · " + wait + "s"
      : performance.now() < this.until
        ? this.message
        : street.status(player);
    if (hint.textContent !== status) hint.textContent = status;
    const foot = camera.worldToScene(player.u, player.v, player.z);
    const center = camera.sceneToScreen(foot.sx, foot.sy, width, height);
    for (const { item, badge } of this.badges) {
      const z = item.z ?? street.physics.getElevation(item.u, item.v);
      const { sx, sy } = camera.worldToScene(item.u, item.v, z);
      const { x, y } = camera.sceneToScreen(sx, sy, width, height);
      const top = y - (item === street.neighbor ? 134 : 8) * camera.scale;
      badge.hidden =
        !!this.flags[item.hideFlag] ||
        x < 0 ||
        x > width ||
        y < 0 ||
        y > height;
      if (badge.hidden) continue;
      const side =
        top < (height < 480 ? 118 : 149) ||
        (Math.abs(center.x - x) < 90 &&
          top > center.y - 116 * camera.scale &&
          top < center.y + 94);
      const posX = side ? x + (x < center.x ? -86 : 86) : x;
      const posY = side
        ? y - (item === street.neighbor ? 45 : 0) * camera.scale
        : top - 30;
      badge.classList.toggle("beside", side);
      badge.style.left = Math.max(62, Math.min(width - 62, posX)) + "px";
      badge.style.setProperty("--label-y", Math.max(146, Math.min(height - (width < 610 ? 219 : 155), posY)) + "px");
    }
  }
}
