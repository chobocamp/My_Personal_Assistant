const CACHE = "today-assistant-v4";
const FILES = ["./", "./index.html", "./manifest.json", "./assistant-icon.svg"];
self.addEventListener("install", event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES))));
self.addEventListener("activate", event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))));
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.pathname.includes("/.netlify/functions/")) return;
  if (url.origin === self.location.origin) event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
});
