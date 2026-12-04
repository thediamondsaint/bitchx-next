const key = "bx-client-shell-8";
const shell = ["/","/app.mjs","/irc.mjs","/images.mjs","/sasl.mjs","/style.css","/manifest.webmanifest","/icon.svg","/icon-192.png","/icon-512.png","/icon-maskable.png","/apple-touch-icon.png","/legacy-art-license.txt"];
self.addEventListener("install", e => e.waitUntil(caches.open(key).then(c => c.addAll(shell)).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => /^bx-(client|demo)-shell-/.test(k) && k !== key).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !shell.includes(u.pathname)) return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match(u.pathname,{cacheName:key})) || Response.error()));
});
