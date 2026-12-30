// Kru Acara: halaman tetap terbuka tanpa sinyal (gedung). Jaringan dulu (batas 3 detik), cadangan dari cache. Supabase tidak disentuh.
const CACHE = 'kru-acara-v6';
const INTI = ['./', 'index.html', 'kru.css?v=5', 'kru.js?v=6', '../bersama/pintu.css?v=1', '../bersama/gambar/taman-antik.webp', 'rusak.html', 'panduan.html', 'panduan.css?v=1', 'panduan.js?v=1', '../undangan-digital/config.js', 'manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(INTI)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('kru-acara-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      const r = await Promise.race([fetch(q), new Promise((_, no) => setTimeout(() => no(new Error('lambat')), 3000))]);
      if (r.ok) c.put(q, r.clone());
      return r;
    } catch { return (await c.match(q, { ignoreSearch: false })) || (await c.match(q, { ignoreSearch: true })) || Response.error(); }
  })());
});
