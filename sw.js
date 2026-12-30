/* Offline support: everything the app needs is cached on install.
 * The recorded voice (voice/*.pack) is kept by js/voice.js in a cache of its
 * own ("hebrew-voice") that survives new versions; old packs are removed there. */
const CACHE = "aleph-v13"; // raise at every release
const VOICE = "hebrew-voice";
const SHELL = [
  "./",
  "index.html",
  "css/app.css",
  "js/data.js",
  "js/speech.js",
  "js/audio.js",
  "js/store.js",
  "js/daily-words.js",
  "js/daily.js",
  "js/trace.js",
  "js/app.js",
  "js/splash.js",
  "js/voice-bridge.js",
  "js/voice.js",
  "js/player.js",
  "voice/clips.json",
  "manifest.webmanifest",
  "icons/icon.svg",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/icon-maskable-192.png",
  "icons/icon-maskable-512.png",
  "icons/favicon-32.png",
  "fonts/noto-sans-hebrew-hebrew.woff2",
  "fonts/noto-sans-hebrew-latin.woff2",
  "fonts/baloo2-sugigames.woff2",
];

self.addEventListener("install", (e) => {
  // "reload": from the site itself, or a file of the last version could come from the browser's own cache and stay.
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== VOICE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.endsWith(".pack") || url.search === "?now") return; // js/voice.js handles these
  if (url.pathname.endsWith("/listen.html")) return e.respondWith(fetch(url, { cache: "no-cache" })); // never an old one
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(
      (hit) =>
        hit ||
        fetch(e.request).then((res) => {
          if (res.ok && url.origin === location.origin) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(e.request, copy));
          }
          return res;
        })
    )
  );
});
