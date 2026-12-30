// ============================================================
// APP CCAF — Service Worker (PWA)
// Estratégia: cache-first para estáticos (com atualização em
// segundo plano), network-only para /api/. Nunca armazena dados
// pessoais ou respostas de API em cache.
// ============================================================
const CACHE = 'ccaf-static-v3';
const SHELL = [
  '/',
  '/index.html',
  '/css/app.css',
  '/js/app.js',
  '/js/api.js',
  '/js/store.js',
  '/js/ui.js',
  '/manifest.webmanifest',
  '/assets/logo.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;

  // API: sempre rede (dados oficiais no servidor; sem cache de dados pessoais)
  if (url.pathname.startsWith('/api/')) return;

  // JS/CSS/HTML (código do aplicativo): network-first — o usuário recebe
  // sempre a versão mais recente; cache é fallback offline
  const isCode = /\.(js|mjs|css|html)$/.test(url.pathname) || url.pathname === '/';
  if (isCode) {
    e.respondWith(
      fetch(e.request).then((res) => {
        if (res.ok && url.origin === location.origin) {
          const clone = res.clone();
          caches.open(CACHE).then((cache) => cache.put(e.request, clone));
        }
        return res;
      }).catch(() => caches.match(e.request))
    );
    return;
  }

  // Imagens e demais estáticos: cache-first com revalidação em segundo plano
  e.respondWith(
    caches.match(e.request).then((cached) => {
      const fetchPromise = fetch(e.request).then((res) => {
        if (res.ok && url.origin === location.origin) {
          const clone = res.clone();
          caches.open(CACHE).then((cache) => cache.put(e.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});

// ---------- Web Push ----------
self.addEventListener('push', (e) => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { body: e.data ? e.data.text() : '' }; }
  const title = data.title || 'APP CCAF';
  // Link interno vem como rota hash (#/perfil); vira URL do app
  const link = data.link || '#/dashboard';
  const url = link.startsWith('#') ? '/' + link : link;
  e.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.type ? `ccaf-${data.type}` : 'ccaf',
    data: { url },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === location.origin) {
        await client.focus();
        if ('navigate' in client) await client.navigate(url);
        return;
      }
    }
    await clients.openWindow(url);
  })());
});
