// Buku Tamu · service worker: halaman tablet/HP/TV tetap terbuka walau sinyal gedung hilang (KONVENSI: offline dulu).
// Jaringan dulu, cadangan dari cache. RPC Supabase, r2-sign, dan R2 tidak pernah di-cache (ditangani antrean IndexedDB).
// start_url sengaja tidak diisi di manifest: tablet yang dipasang ke layar utama membuka alamat persis saat dipasang (?e=&d=).
const CACHE = 'dk-bukutamu-v42';
const INTI = ['../bersama/sentuh.js', '../bersama/sentuh.css', '../bersama/kuncup.css', '../bersama/pegas.js', '../bersama/gagal.js', '../bersama/gagal.css', '../bersama/gagal.webp', '../bersama/huruf/huruf.css', '../bersama/taman-tv.css', '../telepon-pesan-suara/vendor/qrcode-generator-1.4.4.js', '../bersama/qr-hias.js', '../bersama/qr-benda.js', '../bersama/gambar/qr/kenari.webp', '../bersama/gambar/qr/kepala-jambon.webp', '../bersama/gambar/qr/kepala-putih.webp', '../bersama/gambar/kamera.webp', '../bersama/gambar/jelas-setuju.webp', '../bersama/gambar/jelas-pemindai.webp', '../bersama/gambar/untaian-tv.webp', '../bersama/gambar/mekar-tv.webp', '../bersama/gambar/pohon-tv.webp', '../bersama/gambar/pohon-etsa-isi.webp', '../bersama/gambar/pohon-etsa-garis.webp', '../bersama/gambar/kenari-pos.webp', '../bersama/gambar/kenari-kiri.webp', '../bersama/gambar/kenari-kanan.webp', '../bersama/gambar/surat-pos.webp', '../bersama/gambar/bunga-tepi.webp', '../bersama/gambar/bunga-tamu.webp', '../bersama/gambar/pojok-kertas.webp', '../undangan-digital/themes/rumah-kenari/a/rumpun.webp', '../undangan-digital/themes/rumah-kenari/a/rumpun-ka.webp', 'bersama/foto.js', 'bersama/data.js', 'bersama/rasa.js', 'bersama/pindai.js', 'bersama/dasar.css', 'bersama/avatar.js', 'bersama/contoh.js', 'tulis/index.html', 'tulis/tulis.js',
  'tv/index.html', 'tv/tv.js', 'tv/tv.css', 'tv/util.js', 'tv/sambut.js', 'tv/mode-kenari.js', 'tv/mode-lampion.js', 'tv/mode-pohon.js',
  'polaroid/index.html', 'polaroid/polaroid.js', 'polaroid/polaroid.css', 'checkin/index.html', 'checkin/checkin.js', 'gambar/index.html', 'gambar/gambar.js',
  'meja/index.html', 'meja/meja.js', 'meja/meja.css', 'rekap/index.html', 'rekap/rekap.js',
  '../bersama/tema.js', '../undangan-digital/config.js', '../undangan-digital/engine/engine.css', 'ikon-dk-192.png'];

// Pemindai QR iPad (alamat sama persis dengan bersama/pindai.js). Terpisah dari INTI: situs luar yang gagal tidak membatalkan simpanan lain.
const PEMINDAI = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => Promise.all([c.addAll(INTI), c.add(PEMINDAI)].map((p) => p.catch(() => {})))).catch(() => {})));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('dk-bukutamu') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  const boleh = u.origin === location.origin || /fonts\.(googleapis|gstatic)\.com|cdn\.jsdelivr\.net/.test(u.host);
  if (!boleh || u.pathname.includes('/rest/v1/') || u.pathname.includes('/functions/v1/')) return;
  // own pages are cached without ?query: device codes (?d=) and moderation keys (?k=) must not stay in a shared tablet's cache
  const kunci = u.origin === location.origin ? u.origin + u.pathname : r;
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const salin = res.clone(); caches.open(CACHE).then((c) => c.put(kunci, salin)); }
    return res;
  }).catch(() => caches.match(kunci).then((m) => m || Response.error())));
});
