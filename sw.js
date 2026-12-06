// Кэш оболочки приложения: открывается даже при плохом интернете.
// Всегда сначала берём свежую версию из сети (минуя кэш браузера), при её отсутствии — из кэша.
const CACHE = "pomoshnik-v159", CACHE_PREV = "pomoshnik-v158";
const SHELL = ["./", "index.html", "style.css", "app.js", "i18n.js", "config.json", "icon.svg", "manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  // музыку отдаёт сам браузер (iPhone просит её кусками, через кэш это ломается)
  if (/\/music\/.+\.mp3/.test(req.url)) return;
  const key = req.url.split("?")[0];
  // страница: запрос с уникальным хвостом, мимо кэша сервера (иначе старый index.html мог прийти к новому app.js)
  const page = req.mode === "navigate" || /\/(index\.html)?$/.test(key);
  e.respondWith(
    (page ? fetch(key + "?_=" + Date.now(), { cache: "no-store" }) : fetch(req, { cache: "no-cache" })).then((res) => {
      if (page && !res.ok) throw new Error("страница " + res.status);
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(key, copy));
      return res;
    }).catch(() => caches.match(key).then((r) => r || caches.match("index.html")))
  );
});

// нажатие на уведомление «Ролик готов» открывает приложение
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const c = list.find((x) => x.url.startsWith(self.registration.scope));
    return c ? c.focus() : self.clients.openWindow("./");
  }));
});
