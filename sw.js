// Service worker Rumah Kita: aplikasi tetap bisa dibuka saat sinyal lemah.
const CACHE = 'rumahkita-v28';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon.svg'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin) {
    // Utamakan versi terbaru dari server, pakai salinan bila offline
    e.respondWith(
      // Halaman utama diambil dengan alamat unik supaya tidak tertahan di cache CDN GitHub (sampai 10 menit).
      (e.request.mode === 'navigate'
        ? fetch(new Request(u.pathname + (u.search ? u.search + '&' : '?') + '_v=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' }))
        : fetch(e.request, { cache: 'no-cache' }))
        .then((r) => { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return r; })
        .catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
    );
  } else if (u.hostname === 'cdn.jsdelivr.net' || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') {
    e.respondWith(
      caches.match(e.request).then((r) => r || fetch(e.request).then((res) => {
        const cp = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); return res;
      }))
    );
  }
  // Permintaan ke Supabase tidak disimpan: selalu langsung ke server.
});
