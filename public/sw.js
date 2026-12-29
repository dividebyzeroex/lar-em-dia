// Service worker do Lustrei: guarda o app no celular (abre rápido e sem internet) e mostra os avisos.
const VERSION = "lustrei-v2";
// O app sem o texto de nenhuma página: é ele que abre sem internet.
const SHELL = ["/app.html", "/manifest.webmanifest", "/icon-192.png", "/favicon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  // Só o próprio site; dados (Supabase, /api, Stripe) sempre vêm da internet.
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/") || url.pathname.startsWith("/_vercel/")) return;

  // Telas: tenta a internet; sem sinal, abre a última versão guardada.
  if (request.mode === "navigate") {
    // O painel é um app separado, com o próprio HTML.
    const shell = /^\/admin\/?$/.test(url.pathname) ? "/admin" : "/app.html";
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Página com texto próprio (vite.config.ts) não serve de tela para as outras: guarda o app no lugar dela.
          const ready = /^\/((faxina|servico)\/.*|(sou-diarista|agenda-gratis|negocios|temporada|pedir|empresas|termos|privacidade|codigo-de-conduta|excluir-conta)\/?)?$/.test(url.pathname);
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => (ready ? cache.add(shell) : cache.put(shell, copy))).catch(() => undefined);
          }
          return response;
        })
        .catch(() => caches.match(shell).then((cached) => cached || caches.match("/app.html")).then((cached) => cached || Response.error())),
    );
    return;
  }

  // Arquivos do app (nunca mudam de conteúdo com o mesmo nome): primeiro o guardado.
  if (url.pathname.startsWith("/assets/") || /\.(png|svg|webmanifest|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});

// O app manda a lista do que já carregou antes de o service worker assumir, para guardar também.
self.addEventListener("message", (event) => {
  const urls = event.data && event.data.type === "guardar" && Array.isArray(event.data.urls) ? event.data.urls : [];
  const own = urls.filter((url) => typeof url === "string" && url.startsWith(self.location.origin + "/assets/"));
  if (own.length) event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(own)).catch(() => undefined));
});

const isPanel = (path) => /^\/admin(?:[/?#]|$)/.test(String(path || ""));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Lustrei";
  const panel = isPanel(data.url);
  // Painel: número no ícone do app e a tela aberta atualiza na hora.
  if (panel && Number.isInteger(data.badge) && self.navigator.setAppBadge) {
    event.waitUntil((data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge()).catch(() => undefined));
  }
  if (panel) {
    event.waitUntil(
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
        for (const client of windows) if (isPanel(new URL(client.url).pathname)) client.postMessage({ type: "painel-novidade" });
      }),
    );
  }
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: panel ? "/painel-192.png" : "/icon-192.png",
      badge: panel ? "/painel-aviso.png" : "/icon-192.png",
      tag: data.tag || undefined,
      renotify: Boolean(data.tag),
      data: { url: data.url || "/" },
      vibrate: [120, 60, 120],
      lang: "pt-BR",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        // Aviso do painel abre no painel; os outros não tomam o lugar dele.
        const same = isPanel(new URL(client.url).pathname) === isPanel(new URL(target).pathname);
        if (same && client.url.startsWith(self.location.origin) && "focus" in client) {
          return client.focus().then((focused) => (focused && "navigate" in focused ? focused.navigate(target) : undefined));
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
