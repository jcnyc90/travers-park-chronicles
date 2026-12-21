export async function registerUpdates(persist, showNotice) {
  const worker = navigator.serviceWorker;
  if (!worker) return;
  const banner = document.getElementById("update-banner");
  let controlled = Boolean(worker.controller);
  worker.addEventListener("controllerchange", () => {
    if (controlled) location.reload();
    controlled = Boolean(worker.controller);
  });
  const registration = await worker.register("./sw.js");
  function showUpdate() {
    banner.hidden = !registration.waiting;
  }
  showUpdate();
  registration.addEventListener("updatefound", () => {
    registration.installing?.addEventListener("statechange", showUpdate);
  });
  banner.addEventListener("click", async () => {
    try {
      await persist();
      registration.waiting?.postMessage("ACTIVATE_RELEASE");
    } catch {
      showNotice("Progress could not be saved before updating.");
    }
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export async function fetchAsset(path) {
  const response = await fetch(path, { signal: AbortSignal.timeout?.(30_000) });
  if (!response.ok) throw new Error(`Could not load ${path}`);
  return response;
}

export async function readJson(path) {
  return (await fetchAsset(path)).json();
}

export async function loadPlate(blob) {
  const url = URL.createObjectURL(blob);
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function loadSpriteClips(meta, pilotDirection) {
  // Extra gait strips are still under review. Only decode the requested pilot.
  const groups = pilotDirection === "*" ? Object.values(meta.gaitClips || {}) : [meta.gaitClips?.[pilotDirection]];
  const files = new Set();
  for (const gaits of groups) {
    for (const clip of Object.values(gaits || {})) {
      if (clip?.file) files.add(clip.file);
    }
  }
  const entries = await Promise.all([...files].map(async (file) => [
    file,
    await fetchAsset(`./assets/sprites/${file}`).then((r) => r.blob()).then(loadPlate),
  ]));
  return Object.fromEntries(entries);
}

export const urlParams = new URLSearchParams(location.search);
export const qaEnabled = urlParams.has("qa") && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

export function waitMs(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function loadMotionStudy(file, projection, sets) {
  const { registeredMotion, createMultiHeadingMotion } = await import("../engine/registeredMotion.js");
  const models = await readJson(`./assets/sprites/${file}`);
  const byActor = {};
  for (const model of models) {
    if (!Object.hasOwn(sets, model.id)) throw Error(`Unknown actor in motion study: ${model.id}`);
    (byActor[model.id] ||= []).push(model);
  }
  if (!Object.keys(sets).every(id => byActor[id]?.length)) {
    throw Error("Motion study needs at least one heading model per actor");
  }
  await Promise.all(Object.entries(byActor).map(async ([id, list]) => {
    const built = {};
    for (const model of list) {
      const images = await loadSpriteClips({ gaitClips: { [model.heading]: model.clips } }, model.heading);
      built[model.heading] = registeredMotion(model, images, projection);
    }
    sets[id].motion = list.length === 1
      ? built[list[0].heading]
      : createMultiHeadingMotion(built);
  }));
}
