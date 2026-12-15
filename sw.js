/* PocketMind service worker — caches ONLY the small app shell so the page
   itself opens offline. Model files live in Transformers.js's own
   "transformers-cache" and are never touched here: activate deletes only
   old pocketmind-* shell caches, never other caches. Cross-origin requests
   (Hugging Face model downloads, CDN libraries) are never intercepted. */
var CACHE = "pocketmind-v8";
var CORE = ["./", "./index.html", "./app.js", "./helpers.js", "./icons.js",
  "./manifest.webmanifest", "./icon-192.png", "./icon-512.png",
  "./apple-touch-icon.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); })
    .then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) {
      /* only our own old shell caches — NEVER "transformers-cache" */
      return (k !== CACHE && k.indexOf("pocketmind-") === 0)
        ? caches.delete(k) : null;
    }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET") return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; /* models/CDN: hands off */
  e.respondWith(
    fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(e.request).then(function (hit) {
        return hit || caches.match("./index.html");
      });
    })
  );
});
