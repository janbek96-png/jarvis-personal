const CACHE = "jarvis-v3-3";

const ASSETS = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./icon.svg",
  "./apple-touch-icon.png",
  "./voice.js"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);

    await Promise.all(ASSETS.map(async path => {
      const request = new Request(path, { cache: "reload" });
      const response = await fetch(request);

      if (!response.ok) {
        throw new Error("Не удалось загрузить " + path);
      }

      await cache.put(path, response);
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys
        .filter(key => key.startsWith("jarvis-") && key !== CACHE)
        .map(key => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  // Страницу всегда сначала загружаем из сети.
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);

        if (response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put("./index.html", response.clone());
        }

        return response;
      } catch {
        return (await caches.match("./index.html")) ||
          new Response("JARVIS временно недоступен без сети.", {
            status: 503,
            headers: {
              "Content-Type": "text/plain; charset=utf-8"
            }
          });
      }
    })());

    return;
  }

  // Файлы приложения сначала проверяем в сети.
  // Если сети нет — используем сохранённую копию.
  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: "no-cache" });

      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }

      return response;
    } catch {
      return (await caches.match(request)) ||
        new Response("", { status: 503 });
    }
  })());
});
