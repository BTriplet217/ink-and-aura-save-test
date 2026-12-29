// Ink & Aura in 3D: takes over from the first game's sw.js, at the same address.
// Network first: online always gets the newest build. A copy of the page is kept for when there is no signal.
// The large files (game/**/*.txt) are kept by the game itself (game/load.js, IndexedDB), so they are not stored a second time here.
var CACHE = "ink-and-aura-save-test-3d", OLD = "ink-and-aura-save-test";
var CORE = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png", "icon-maskable-512.png",
  "game/engine.js", "game/load.js", "game/brain.js", "game/brainui.js", "game/three.js", "game/engine.audio.worklet.js", "game/engine.audio.position.worklet.js", "game/poster.jpg", "game/poster-tall.jpg"];
self.addEventListener("install", function (e) {
  // Chrome otherwise asks for the page by itself while this file is starting, and takes a copy up to 10 minutes old.
  try { if (e.addRoutes) e.waitUntil(e.addRoutes({ condition: { requestMode: "navigate" }, source: "fetch-event" }).catch(function () {})); } catch (x) {}
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE.map(function (u) { return new Request(u, { cache: "no-cache" }); })); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) { e.waitUntil(caches.delete(OLD).then(function () { return self.clients.claim(); })); });
self.addEventListener("fetch", function (e) {
  var req = e.request; if (req.method !== "GET") return;
  var u = new URL(req.url), same = u.origin === location.origin;
  if (same && /\.txt$/.test(u.pathname)) return;
  if (req.mode === "navigate") e.waitUntil(caches.delete(OLD));   // the first game's copy, about to be of no use
  e.respondWith(fetch(same ? new Request(req, { cache: "no-cache" }) : req).then(function (res) {
    if (res && (res.ok || res.type === "opaque")) { var copy = res.clone(); e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(req, copy); }).catch(function () {})); }
    return res;
  }).catch(function () { return caches.open(CACHE).then(function (c) { return c.match(req, { ignoreSearch: true }).then(function (r) { return r || (req.mode === "navigate" ? c.match("index.html") : Response.error()); }); }); }));
});
