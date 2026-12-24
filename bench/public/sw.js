// Keeps nothing of the application, so it can never show an old one. It only has a page to say that Patchbay is not running.
const KEPT = ["/off.html", "/off.js", "/off.css", "/start.css", "/ground.js", "/fonts/schibsted-grotesk.woff2"];
addEventListener("install", (e) => { skipWaiting(); e.waitUntil(caches.open("off").then((c) => c.addAll(KEPT.map((k) => new Request(k, { cache: "reload" }))))); });
addEventListener("activate", (e) => e.waitUntil(clients.claim()));
addEventListener("fetch", (e) => {
  const page = e.request.mode === "navigate", path = new URL(e.request.url).pathname; if (e.request.method !== "GET" || !page && !KEPT.includes(path)) return;
  e.respondWith(fetch(e.request).catch(async () => (await caches.match(page ? "/off.html" : path)) ?? Response.error()));
});
