/* Telepon Pesan Suara · service worker: aplikasi tetap terbuka walau sinyal gedung hilang (KONVENSI: offline dulu).
   Pola sama dengan iPadBooth: jaringan dulu, cadangan dari cache. Supabase, r2-sign, dan R2 tidak pernah di-cache. */
const CACHE = 'dk-telepon-v14';
const INTI = ['./', 'index.html', 'app.css', 'app.js', 'sapaan.js', 'gagang.js', 'video-lokal.js', 'bahasa.js', 'vendor/qrcode-generator-1.4.4.js', 'ikon-dk.svg', 'ikon-dk-192.png', 'hiasan/mawar-putih.webp', 'hiasan/mawar-merah.webp', 'hiasan/sudut-antik.webp',
  '../bersama/tema.js', '../bersama/qr-hias.js?v=1', '../bersama/qr-benda.js?v=1', '../bersama/gambar/qr/kepala-jambon.webp', '../bersama/gambar/qr/kepala-putih.webp', '../bersama/huruf/huruf.css?v=1', '../bersama/huruf/dm-serif-display.woff2', '../bersama/sentuh.js', '../bersama/sentuh.css', '../bersama/kuncup.css', '../bersama/pegas.js', '../bersama/bunyi.js', '../undangan-digital/config.js', '../bersama/situs.js?v=2', '../bersama/gagal.css?v=4', '../bersama/situs.css?v=2', '../../website/assets/img/lay-telepon.webp'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(INTI)).catch(() => {})));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('dk-telepon-') && n !== CACHE).map((n) => caches.delete(n))))));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (!(u.origin === location.origin || /fonts\.(googleapis|gstatic)\.com/.test(u.host))) return;
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const salin = res.clone(); caches.open(CACHE).then((c) => c.put(r, salin)); }
    return res;
  }).catch(() => caches.match(r, { ignoreSearch: u.pathname.endsWith('/') || u.pathname.endsWith('index.html') }).then((m) => m || Response.error())));
});
