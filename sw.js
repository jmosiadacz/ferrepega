// Guarda una copia del sitio para que abra aunque la señal esté mala.
// Siempre intenta la red primero, así nunca muestra una versión vieja si hay conexión.
// No toca nada de otros dominios: los envíos a Supabase pasan directo.
var CACHE = "ferrepega-v2";
var BASE = ["./", "index.html", "styles.css", "app.js", "config.js", "favicon.svg", "icono-192.png", "manifest.webmanifest"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(BASE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(r).then(function (res) {
      if (res.ok) { var copia = res.clone(); caches.open(CACHE).then(function (c) { c.put(r, copia); }); }
      return res;
    }).catch(function () {
      return caches.match(r).then(function (m) { return m || (r.mode === "navigate" ? caches.match("index.html") : Response.error()); });
    })
  );
});
