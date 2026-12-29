// Pemutar Lagu Acara: kerangka halaman disimpan supaya bisa dibuka ulang tanpa internet. File lagu diurus bersama/simpanan.js.
// Jaringan dulu (kode selalu terbaru); salinan dipakai bila jaringan gagal atau diam lebih dari 4 detik.
const CACHE = 'pemutar-lagu-v1';
const KERANGKA = ['./', 'pemutar.js?v=3', 'pemutar.css?v=2', '../bersama/api.js', '../bersama/contoh.js', '../bersama/vinyl.js', '../bersama/audio.js', '../bersama/interaksi.js', '../bersama/simpanan.js',
  '../bersama/vinyl.css', '../bersama/interaksi.css', '../../undangan-digital/config.js', '../../bersama/tema.js', '../../bersama/sentuh.css', '../../bersama/sentuh.js'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(KERANGKA)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('pemutar-lagu-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== 'GET' || u.origin !== location.origin || q.headers.has('range') || u.pathname.endsWith('.mp3')) return;
  const kunci = q.mode === 'navigate' ? new URL('./', self.registration.scope).href : q; // alamat halaman berisi nama acara: satu salinan untuk semua
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const jaringan = fetch(q).then((r) => { if (r.status === 200) c.put(kunci, r.clone()).catch(() => {}); return r; });
    jaringan.catch(() => {});
    const lama = await c.match(kunci);
    if (!lama) return jaringan;
    return Promise.race([jaringan.catch(() => lama), new Promise((ok) => setTimeout(ok, 4000, lama))]);
  }));
});
