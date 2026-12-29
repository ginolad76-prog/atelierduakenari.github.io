// Layar Acara: simpan kerangka halaman supaya layar tetap menyala ulang tanpa internet.
// Pola: tampilkan yang tersimpan, perbarui diam-diam dari jaringan (stale-while-revalidate). Data acara disimpan layar.js di localStorage.
const CACHE = 'layar-acara-v7';
const KERANGKA = ['./', 'layar.css?v=8', 'layar.js?v=8', '../bersama/taman-tv.css?v=2', '../bersama/gambar/untaian-tv.webp', '../bersama/gambar/taman-antik.webp', '../bersama/huruf/huruf.css?v=1',
  ...['rumpun', 'rumpun-ka', 'kenari'].map((n) => `../undangan-digital/themes/rumah-kenari/a/${n}.webp`),
  ...['kenari', 'kepala-jambon', 'kepala-putih', 'kepala-merah', 'mata-mawar'].map((n) => `../bersama/gambar/qr/${n}.webp`),
  '../undangan-digital/config.js', '../bersama/situs.js?v=2', '../bersama/tema.js', '../undangan-digital/engine/qr.js', '../bersama/qr-hias.js?v=1', '../bersama/qr-benda.js?v=1', '../ipadbooth-acara/ikon-dk.svg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(KERANGKA)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('layar-acara-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase & font tidak disimpan di sini
  const kerangka = u.pathname.includes('/layar-acara/') || KERANGKA.some((p) => u.pathname.endsWith(p.replace('../', '/').split('?')[0]));
  if (!kerangka) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const lama = await c.match(e.request, { ignoreSearch: u.pathname.endsWith('/') });
    const baru = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => lama);
    return lama || baru;
  }));
});
