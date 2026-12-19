import * as THREE from "three";
import geometry from "./geometry.json";
import { WorldPhysics } from "../../web/src/engine/worldPhysics.js";
import { CompanionAI } from "../../web/src/engine/companionAI.js";

const STEP = 1 / 60;
const SPEED = 2.6;
const ELEVATION = Math.PI / 6;
const PIXELS_PER_METER = 96 / Math.sqrt(2);
const WALKERS_LAYER = 1;
const CUTAWAY_LAYER = 2;
const [uMin, vMin, uMax, vMax] = geometry.bounds;
const { cell, cols, rows, walkableBits } = geometry.grid;
const bits = atob(walkableBits);
const count = rows * cols;
const physics = new WorldPhysics({
  worldBounds: { uMin, vMin, uMax, vMax },
  navGrid: {
    cellSizeMeters: cell, cols, rows,
    walkable: Uint8Array.from({ length: count }, (_, i) => (bits.charCodeAt(i >> 3) >> (i % 8)) & 1),
    floorZ: new Float32Array(count),
    surfaceId: new Uint8Array(count),
  },
});

function makeShape(rings) {
  const fromRing = (ring) => ring.map(([u, v]) => new THREE.Vector2(u, -v));
  const shape = new THREE.Shape(fromRing(rings[0]));
  shape.holes = rings.slice(1).map(ring => new THREE.Path(fromRing(ring)));
  return shape;
}

function surface(rings, height, color, z = 0) {
  const shape = makeShape(rings);
  const buffer = height
    ? new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
    : new THREE.ShapeGeometry(shape);
  buffer.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(buffer, new THREE.MeshLambertMaterial({ color }));
  mesh.position.y = z;
  return mesh;
}

function actor(scene, point, color, radius, height) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(radius * 2, height, radius * 2),
    new THREE.MeshLambertMaterial({ color }));
  mesh.layers.set(WALKERS_LAYER);
  scene.add(mesh);
  const [u, v] = point;
  return { u, v, z: 0, radius, height, mesh, speed: SPEED };
}

function boot() {
  const canvas = document.getElementById("view");
  const status = document.getElementById("status");
  const walkButton = document.getElementById("walk");
  const zoomButton = document.getElementById("zoom");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor("#222c32");

  const scene = new THREE.Scene();
  const ambient = new THREE.HemisphereLight("#f5f6ed", "#868c97", 2);
  const sunlight = new THREE.DirectionalLight("#fcf9e5", 1.35);
  sunlight.position.set(-30, 90, -65);
  for (const light of [ambient, sunlight]) {
    light.layers.enable(WALKERS_LAYER);
    scene.add(light);
  }

  scene.add(surface([[[uMin, vMin], [uMax, vMin], [uMax, vMax], [uMin, vMax]]], 0, "#525a63", -.03));
  for (const item of geometry.sidewalks) scene.add(surface(item.rings, 0, "#87949b"));
  for (const item of geometry.crossings) scene.add(surface(item.rings, 0, "#c9b892", .02));
  const landmarkColor = new Map([["4029915", "#a58970"], ["4029892", "#8f9f8c"]]);
  const buildings = geometry.buildings.map(item => {
    const mesh = surface(item.rings, item.roofM, landmarkColor.get(item.bin) ?? "#7d8286");
    mesh.material.side = THREE.DoubleSide;
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),
      new THREE.LineBasicMaterial({ color: "#465159", transparent: true, opacity: .65, depthWrite: false }));
    mesh.add(edges);
    scene.add(mesh);
    return mesh;
  });

  const camera = new THREE.OrthographicCamera(0, 0, 0, 0, .2, 900);
  const cameraOffset = new THREE.Vector3(Math.cos(ELEVATION) / Math.sqrt(2), Math.sin(ELEVATION),
    Math.cos(ELEVATION) / Math.sqrt(2)).multiplyScalar(300);
  const focus = new THREE.Vector3(geometry.route[0][0], .5, geometry.route[0][1]);
  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const pointer = new THREE.Vector2();
  const picked = new THREE.Vector3();
  let width, height, wide = true;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    renderer.setSize(width, height, false);
    const scale = PIXELS_PER_METER * (wide ? .40 : .72);
    camera.left = -width / (2 * scale);
    camera.right = -camera.left;
    camera.top = height / (2 * scale);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  new ResizeObserver(resize).observe(canvas);
  resize();

  const player = actor(scene, geometry.route[0], "#4bdfee", .28, 1.65);
  const spencer = actor(scene, [player.u + .65, player.v], "#ffd171", .20, .62);
  const pedestrian = actor(scene, geometry.pedestrianStops[0], "#e591b4", .28, 1.65);
  const companion = new CompanionAI(spencer.radius);
  companion.reset(player.u, player.v, player.z);

  const target = new THREE.Mesh(new THREE.RingGeometry(.17, .25, 24),
    new THREE.MeshBasicMaterial({ color: "#70f4da", side: THREE.DoubleSide }));
  target.layers.set(WALKERS_LAYER);
  target.rotation.x = -Math.PI / 2;
  target.visible = false;
  scene.add(target);

  const captions = geometry.landmarks.map(({ label, anchor }) => {
    const element = document.createElement("span");
    element.textContent = label;
    element.className = "callout";
    document.getElementById("callouts").append(element);
    return { element, point: new THREE.Vector3(anchor[0], anchor[2], anchor[1]) };
  });

  const map = document.getElementById("map").getContext("2d");
  const route = geometry.route.map(([u, v]) => ({ u, v }));
  let path = [], guide = null, direction = 1, returning = false;
  let pedestrianStop = 1, footTrafficPaused = false, blockedNotice = 0;
  let gesture = null, previousTime = performance.now(), elapsed = 0, frames = 0;
  const keys = new Set();
  const movementKeys = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"]);
  const distanceTo = ({u, v}) => Math.hypot(u - player.u, v - player.v);
  const reached77th = () => distanceTo(route.at(-1)) < .4;
  const reachedPostOffice = () => distanceTo(route[0]) < .4;

  function aim(u, v) {
    path = physics.findPath(player.u, player.v, u, v, player.radius, 2);
    const last = path.at(-1);
    target.visible = Boolean(last);
    if (last) target.position.set(last.u, .04, last.v);
    return path.length !== 0;
  }
  function steer(du, dv, dt) {
    const length = Math.hypot(du, dv);
    if (length <= 0) return;
    Object.assign(player, physics.moveCapsule(player.u, player.v, du / length * SPEED * dt, dv / length * SPEED * dt, player.radius));
  }
  function stopGuide() {
    guide = null;
  }
  walkButton.addEventListener("click", () => {
    if (guide !== null) {
      stopGuide();
      path = [];
      return;
    }
    direction = returning ? -1 : 1;
    const closest = route.reduce((best, point, i) => distanceTo(point) < distanceTo(route[best]) ? i : best, 0);
    guide = distanceTo(route[closest]) < .4 ? closest + direction : closest;
  });
  zoomButton.addEventListener("click", () => {
    wide = !wide;
    zoomButton.textContent = wide ? "Closer view" : "Wider view";
    resize();
  });

  addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (!movementKeys.has(key)) return;
    event.preventDefault();
    keys.add(key);
  });
  addEventListener("keyup", event => keys.delete(event.key.toLowerCase()));
  addEventListener("blur", () => { keys.clear(); gesture = null; });
  canvas.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || gesture) return;
    canvas.setPointerCapture(event.pointerId);
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0, dragging: false };
  });
  canvas.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    gesture.dx = event.clientX - gesture.x;
    gesture.dy = event.clientY - gesture.y;
    if (Math.hypot(gesture.dx, gesture.dy) >= 12) gesture.dragging = true;
  });
  canvas.addEventListener("pointercancel", () => { gesture = null; });
  canvas.addEventListener("pointerup", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const tap = !gesture.dragging;
    gesture = null;
    if (!tap) return;
    stopGuide();
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, camera);
    if (ray.ray.intersectPlane(ground, picked)) blockedNotice = aim(picked.x, picked.z) ? 0 : 2;
  });

  function updateMovement(dt) {
    blockedNotice = Math.max(0, blockedNotice - dt);
    let x = Number(keys.has("d") || keys.has("arrowright")) - Number(keys.has("a") || keys.has("arrowleft"));
    let y = Number(keys.has("s") || keys.has("arrowdown")) - Number(keys.has("w") || keys.has("arrowup"));
    if (gesture?.dragging && Math.hypot(gesture.dx, gesture.dy) > 12) {
      x = gesture.dx;
      y = gesture.dy * 2;
    }
    if (x || y) {
      path = [];
      stopGuide();
      steer(x + y, y - x, dt);
    } else {
      if (!path.length && guide !== null) {
        const next = route[guide];
        guide += direction;
        if (!next || !aim(next.u, next.v)) stopGuide();
      }
      const next = path[0];
      if (next) {
        const du = next.u - player.u;
        const dv = next.v - player.v;
        const distance = Math.hypot(du, dv);
        if (distance < .08) path.shift();
        else steer(du, dv, Math.min(dt, distance / SPEED));
      }
    }

    target.visible = path.length > 0;
    companion.update(spencer, player, physics, dt);
    const nearby = Math.hypot(pedestrian.u - player.u, pedestrian.v - player.v) < 2.6;
    if (nearby !== footTrafficPaused) {
      footTrafficPaused = nearby;
      pedestrian.mesh.material.color.set(nearby ? "#f6c0d6" : "#e591b4");
    }
    if (!nearby) {
      const [u, v] = geometry.pedestrianStops[pedestrianStop];
      const du = u - pedestrian.u;
      const dv = v - pedestrian.v;
      const distance = Math.hypot(du, dv);
      if (distance < .10) pedestrianStop = 1 - pedestrianStop;
      else Object.assign(pedestrian, physics.moveCapsule(pedestrian.u, pedestrian.v, du / distance * dt, dv / distance * dt, pedestrian.radius));
    }
    if (reached77th()) returning = true;
    if (reachedPostOffice()) returning = false;
  }

  function statusMessage() {
    if (blockedNotice > 0) return "Tap a sidewalk or the marked crossing.";
    if (footTrafficPaused) return "Neighbor: Morning! Taking the long way?";
    if (reached77th()) return "77th St reached. Tap Walk back to return.";
    if (returning) return "Returning to the Post Office.";
    return "Head west to 77th St.";
  }

  const mapTransform = (u, v) => [(u - uMin) / (uMax - uMin) * 274 + 11, (v - vMin) / (vMax - vMin) * 176 + 12];
  function drawMap() {
    map.clearRect(0, 0, 296, 200);
    map.strokeStyle = "#646e72";
    map.lineWidth = 4;
    map.beginPath();
    for (const [index, position] of [[uMin, 0], [uMax, 0], [85, vMin], [85, vMax]].entries()) {
      map[index % 2 === 0 ? "moveTo" : "lineTo"](...mapTransform(...position));
    }
    map.stroke();
    map.beginPath();
    route.forEach(({ u, v }, i) => map[i === 0 ? "moveTo" : "lineTo"](...mapTransform(u, v)));
    map.strokeStyle = "#e4c988";
    map.stroke();
    map.beginPath();
    map.fillStyle = "#4bdfee";
    map.arc(...mapTransform(player.u, player.v), 6, 0, 2 * Math.PI);
    map.fill();
    map.fillStyle = "#edf4ef";
    map.font = "bold 20px system-ui";
    map.fillText("77 ST", 13, 187);
    map.fillText("POST OFFICE", 115, 187);
  }

  const screen = new THREE.Vector3();
  const sightline = new THREE.Raycaster();
  sightline.layers.enable(CUTAWAY_LAYER);
  const towardsCamera = cameraOffset.clone().normalize();
  const streetProbe = new THREE.Vector3();
  const probeOffsets = [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]];
  const hits = [];
  const previousOccluders = new Set();
  function revealWalkers() {
    const occluders = new Set();
    for (const [u, v] of probeOffsets) {
      streetProbe.set(player.u + u, .05, player.v + v);
      if (!physics.isWalkablePoint(streetProbe.x, streetProbe.z)) continue;
      sightline.set(streetProbe, towardsCamera);
      hits.length = 0;
      for (const hit of sightline.intersectObjects(buildings, false, hits)) {
        occluders.add(hit.object);
      }
    }
    for (const mesh of previousOccluders) {
      if (!occluders.has(mesh)) mesh.layers.set(0);
    }
    previousOccluders.clear();
    for (const mesh of occluders) {
      mesh.layers.set(CUTAWAY_LAYER);
      previousOccluders.add(mesh);
    }
  }

  function drawScene(dt) {
    for (const object of [player, spencer, pedestrian]) {
      object.mesh.position.set(object.u, object.z + object.height / 2, object.v);
    }
    const ease = 1 - Math.exp(-9 * dt);
    focus.x += (player.u - focus.x) * ease;
    focus.z += (player.v - focus.z) * ease;
    camera.position.copy(focus).add(cameraOffset);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    revealWalkers();
    renderer.render(scene, camera);
    // The review markers retain their silhouettes even under a roof edge.
    renderer.autoClear = false;
    renderer.clearDepth();
    camera.layers.set(WALKERS_LAYER);
    renderer.render(scene, camera);
    camera.layers.set(0);
    renderer.autoClear = true;
  }

  function draw(now) {
    const dt = Math.min(.05, (now - previousTime) / 1000);
    previousTime = now;
    elapsed += dt;
    while (elapsed >= STEP) {
      updateMovement(STEP);
      elapsed -= STEP;
    }
    drawScene(dt);

    for (const { element, point } of captions) {
      screen.copy(point).project(camera);
      const x = (.5 + screen.x / 2) * width;
      const y = (.5 - screen.y / 2) * height;
      element.hidden = x < 0 || y < 90 || x > width || y > height - 55;
      if (!element.hidden) {
        const pad = element.offsetWidth / 2 + 8;
        element.style.left = Math.max(pad, Math.min(width - pad, x)) + "px";
        element.style.top = y + "px";
      }
    }
    const message = statusMessage();
    if (status.textContent !== message) status.textContent = message;
    const action = guide !== null ? "Stop walking" : returning ? "Walk back" : "Walk the route";
    if (walkButton.textContent !== action) walkButton.textContent = action;
    if (++frames % 4 === 0) drawMap();
    requestAnimationFrame(draw);
  }
  walkButton.disabled = false;
  zoomButton.disabled = false;
  zoomButton.textContent = "Closer view";
  if (new URLSearchParams(location.search).has("qa") && location.hostname === "127.0.0.1") {
    function markerPixel(object) {
      const gl = renderer.getContext();
      const pixel = new Uint8Array(4);
      screen.copy(object.mesh.position).project(camera);
      const x = Math.floor((screen.x + 1) / 2 * gl.drawingBufferWidth);
      const y = Math.floor((screen.y + 1) / 2 * gl.drawingBufferHeight);
      gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return Array.from(pixel);
    }
    window.__STREET_REVIEW_QA__ = {
      step() { updateMovement(STEP); },
      renderProof() {
        drawScene(1);
        return { player: markerPixel(player), spencer: markerPixel(spencer), cutaways: previousOccluders.size };
      },
      snapshot() {
        return {
          position: [player.u, player.v],
          safe: physics.canStandAt(player.u, player.v, player.radius) &&
            physics.canStandAt(spencer.u, spencer.v, spencer.radius),
          separation: Math.hypot(player.u - spencer.u, player.v - spencer.v),
          pedestrianU: pedestrian.u,
          reacted: footTrafficPaused,
          atEnd: reached77th(),
          atStart: reachedPostOffice(),
          guiding: guide !== null,
          status: statusMessage(),
        };
      },
    };
  }
  draw(previousTime);
}

try {
  boot();
} catch (error) {
  console.error(error);
  document.getElementById("status").textContent = "The blockout could not start on this device.";
  const restart = document.getElementById("restart");
  restart.hidden = false;
  restart.onclick = () => location.reload();
}
