import * as THREE from "three";
import geometry from "./geometry.json";
import { WorldPhysics } from "../../web/src/engine/worldPhysics.js";
import { CompanionAI } from "../../web/src/engine/companionAI.js";

const STEP = 1 / 60;
const SPEED = 2.6;
const ELEVATION = Math.PI / 6;
const PIXELS_PER_METER = 96 / Math.sqrt(2);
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

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#222c32");
  scene.add(new THREE.HemisphereLight("#f5f6ed", "#868c97", 2));
  const sunlight = new THREE.DirectionalLight("#fcf9e5", 1.35);
  sunlight.position.set(-30, 90, -65);
  scene.add(sunlight);

  scene.add(surface([[[uMin, vMin], [uMax, vMin], [uMax, vMax], [uMin, vMax]]], 0, "#525a63", -.03));
  for (const item of geometry.sidewalks) scene.add(surface(item.rings, 0, "#87949b"));
  for (const item of geometry.crossings) scene.add(surface(item.rings, 0, "#c9b892", .02));
  const landmarkColor = new Map([["4029915", "#a58970"], ["4029892", "#8f9f8c"]]);
  const buildings = geometry.buildings.map(item => {
    const mesh = surface(item.rings, item.roofM, landmarkColor.get(item.bin) ?? "#7d8286");
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),
      new THREE.LineBasicMaterial({ color: "#465159", transparent: true, opacity: .65 }));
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
  let path = [], guide = 0, pedestrianStop = 1, footTrafficPaused = false;
  let gesture = null, previousTime = performance.now(), elapsed = 0, frames = 0;
  const keys = new Set();
  const movementKeys = new Set(["w", "a", "s", "d", "arrowup", "arrowleft", "arrowdown", "arrowright"]);
  let message = "Head west to 77th St.";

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
    guide = 0;
    walkButton.textContent = "Walk the route";
  }
  walkButton.addEventListener("click", () => {
    if (guide) {
      stopGuide();
      path = [];
      return;
    }
    const remaining = route.findIndex((point, index) => index > 0 &&
      (index === route.length - 1 || point.u < player.u - 1));
    guide = Math.max(1, remaining);
    walkButton.textContent = "Stop walking";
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
    if (ray.ray.intersectPlane(ground, picked) && !aim(picked.x, picked.z)) {
      message = "Tap a sidewalk or the marked crossing.";
    }
  });

  function updateMovement(dt) {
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
      if (!path.length && guide) {
        const next = route[guide++];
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
      pedestrian.mesh.material.color.set(nearby ? "#ffd171" : "#e591b4");
      if (nearby) message = "Neighbor: Morning! Taking the long way?";
    }
    if (!nearby) {
      const [u, v] = geometry.pedestrianStops[pedestrianStop];
      const du = u - pedestrian.u;
      const dv = v - pedestrian.v;
      const distance = Math.hypot(du, dv);
      if (distance < .10) pedestrianStop = 1 - pedestrianStop;
      else Object.assign(pedestrian, physics.moveCapsule(pedestrian.u, pedestrian.v, du / distance * dt, dv / distance * dt, pedestrian.radius));
    }
    if (player.v > 22 && player.u < 5) message = "77th St reached. Turn around to walk back.";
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
  const head = new THREE.Vector3();
  const previousOccluders = new Set();
  function revealWalkers() {
    const occluders = new Set();
    for (const walker of [player, spencer]) {
      head.copy(walker.mesh.position).project(camera);
      sightline.setFromCamera(pointer.set(head.x, head.y), camera);
      const actorDistance = sightline.ray.origin.distanceTo(walker.mesh.position);
      for (const hit of sightline.intersectObjects(buildings, false)) {
        if (hit.distance < actorDistance) occluders.add(hit.object);
      }
    }
    for (const mesh of previousOccluders) {
      if (occluders.has(mesh)) continue;
      mesh.material.opacity = 1;
      mesh.material.transparent = false;
      mesh.material.depthWrite = true;
    }
    previousOccluders.clear();
    for (const mesh of occluders) {
      mesh.material.opacity = .19;
      mesh.material.transparent = true;
      mesh.material.depthWrite = false;
      previousOccluders.add(mesh);
    }
  }

  function draw(now) {
    const dt = Math.min(.05, (now - previousTime) / 1000);
    previousTime = now;
    elapsed += dt;
    while (elapsed >= STEP) {
      updateMovement(STEP);
      elapsed -= STEP;
    }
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
    if (status.textContent !== message) status.textContent = message;
    if (++frames % 4 === 0) drawMap();
    requestAnimationFrame(draw);
  }
  walkButton.disabled = false;
  zoomButton.disabled = false;
  zoomButton.textContent = "Closer view";
  if (new URLSearchParams(location.search).has("qa") && location.hostname === "127.0.0.1") {
    window.__STREET_REVIEW_QA__ = {
      step() { updateMovement(STEP); },
      snapshot() {
        return {
          position: [player.u, player.v],
          safe: physics.canStandAt(player.u, player.v, player.radius) &&
            physics.canStandAt(spencer.u, spencer.v, spencer.radius),
          separation: Math.hypot(player.u - spencer.u, player.v - spencer.v),
          pedestrianU: pedestrian.u,
          reacted: footTrafficPaused,
          atEnd: player.u < 5 && player.v > 30,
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
