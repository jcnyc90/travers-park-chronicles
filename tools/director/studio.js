const el = id => document.getElementById(id);
let light = "sunny_morning";
let latest;
function setLink(id, url) {
  const link = el(id);
  if (url) link.setAttribute("href", url);
  else link.removeAttribute("href");
  link.setAttribute("aria-disabled", String(!url));
}
function update() {
  const {health, writer, phone, qr, lighting} = latest;
  const ok = health.status === "passed";
  const ready = writer.light === "green";
  el("writer").textContent = ready ? "●  Editor available" : "●  Editing · " + writer.owner;
  el("score").dataset.status = health.status;
  el("score").textContent = ({
    running:"Checking game…", passed:"✓ 7/7 passed", failed:"Checks failed", changed:"Build changed",
    interrupted:"Checks stopped", unchecked:"Awaiting checks", offline:"Desk disconnected",
  })[health.status];
  el("checked").textContent = health.date
    ? "Chrome · " + new Date(health.date).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})
    : "A fresh test is required before play.";
  el("check").disabled = !ready || health.status === "running";
  el("reason").textContent = !ready ? "Testing is reserved for the active editor." :
    ok ? "Physical iPhone review is still pending." : "";
  const extra = light === "sunny_morning" ? "" : "&light=" + light;
  setLink("play", ok && "/play/?review=37th"+extra);
  setLink("story", ok && "/play/");
  setLink("legacy", ok && "/play/?review=corner"+extra);
  setLink("scene", ok && "/painted-"+el("view").value+".png?v="+encodeURIComponent(health.date));
  el("still").hidden = !ok;
  el("empty").hidden = ok;
  el("empty").textContent = "Capture available after all checks pass.";
  if (ok && el("still").src !== el("scene").href) el("still").src = el("scene").href;
  el("scene").style.setProperty("--tint",ok && lighting[light] || "transparent");
  el("wifi").textContent = !ok ? "The link opens after all checks pass." :
    !phone ? "Connect the Mac to Wi-Fi and restart the Desk." :
    "Use the same Wi-Fi as this Mac. " + (qr ? "Scan to play painted 37th Ave." : "Open the link on your phone.");
  el("qr").hidden = !ok || !phone || !qr;
  el("link").hidden = !ok || !phone;
  if (ok && phone) {
    const image = "/code.svg?light="+light;
    if (qr && el("qr").getAttribute("src") !== image) el("qr").src = image;
    el("link").href = phone+extra;
    el("link").textContent = new URL(phone).host+" ↗";
  } else el("link").removeAttribute("href");
}
document.querySelectorAll("[data-light]").forEach(button => {
  button.onclick = () => {
    light = button.dataset.light;
    for (const btn of document.querySelectorAll("[data-light]")) btn.setAttribute("aria-pressed", String(button === btn));
    if (latest) update();
  };
});
el("location").onchange = event => {
  const school = event.target.value === "school";
  el("photo").src = el("photo-link").href = school ? "/school.jpg" : "/photo.jpg";
  el("photo").alt = school ? "School corner at 78th Street" : "Post Office facade";
  el("date").textContent = school ? "2016" : "Nov 2019";
};
el("view").onchange = () => latest && update();
async function refresh() {
  try {
    const response = await fetch("/status", {cache:"no-store"});
    if (!response.ok) throw Error("Unavailable");
    latest = await response.json();
  } catch {
    latest = {health:{status:"offline"},writer:{owner:"Unavailable"}};
  }
  update();
}
el("check").onclick = async () => {
  el("check").disabled = true;
  try { await fetch("/check", {method:"POST",headers:{"X-Studio":"check"}}); }
  finally { await refresh(); }
};
refresh();
setInterval(() => { if (!document.hidden) refresh(); }, 6000);
window.addEventListener("focus",refresh);
