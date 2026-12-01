/* Service worker: rende la pagina installabile e consultabile anche senza rete.
   Nessun dato dell'utente viene salvato: la cache contiene solo i file dell'app. */
var VERSIONE = "cura-v22";
var FILE = [
  "./",
  "./index.html",
  "./informazioni.html",
  "./video.html",
  "./style.css",
  "./app.js",
  "./pdf.js",
  "./data.json",
  "./studi.json",
  "./studi_spiegati.json",
  "./manifest.webmanifest",
  "./icone/icona.svg",
  "./icone/icona-192.png",
  "./icone/icona-512.png",
  "./font/titillium.css",
  "./font/titillium-400-latin.woff2",
  "./font/titillium-600-latin.woff2",
  "./font/titillium-700-latin.woff2"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSIONE).then(function (c) { return c.addAll(FILE); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (chiavi) {
    return Promise.all(chiavi.filter(function (k) { return k !== VERSIONE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // Prima la rete (dati freschi), poi la cache se la rete manca
  e.respondWith(
    fetch(e.request, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("risposta " + r.status);
      var copia = r.clone();
      caches.open(VERSIONE).then(function (c) { c.put(e.request, copia); });
      return r;
    }).catch(function () {
      return caches.match(e.request).then(function (r) { return r || caches.match("./index.html"); });
    })
  );
});
