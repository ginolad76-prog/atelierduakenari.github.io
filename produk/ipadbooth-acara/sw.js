/* iPadBooth Acara · service worker: aplikasi tetap terbuka walau sinyal gedung hilang (KONVENSI: offline dulu).
   Jaringan dulu, cadangan dari cache. Unggahan & RPC tidak pernah di-cache (ditangani antrean kirim.js). */
const CACHE = "dk-booth-v13";
const INTI = ["uji/", "uji/index.html", "uji/uji.css", "uji/layar.js", "uji/kamera.html", "config.js", "kirim.js", "inti.js", "acara.js",
  "kamera.js", "komposisi.js", "cetak.js", "gif.js", "mp4-kecil.js", "struk-hidup.js", "vendor/qrcode-generator-1.4.4.js", "../bersama/tema.js", "../bersama/sentuh.js", "../bersama/sentuh.css", "../bersama/gerak.js", "../bersama/gerak.css", "../bersama/kuncup.css", "../bersama/tema-preset.json", "ikon-dk.svg"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(INTI)).catch(() => {})));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith("dk-booth-") && n !== CACHE).map((n) => caches.delete(n))))));
self.addEventListener("fetch", (e) => {
  const r = e.request;
  if (r.method !== "GET") return;
  const u = new URL(r.url);
  const boleh = u.origin === location.origin || /fonts\.(googleapis|gstatic)\.com|cdnjs\.cloudflare\.com/.test(u.host);
  if (!boleh) return; // Supabase, r2-sign, R2: selalu langsung ke jaringan
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const salin = res.clone(); caches.open(CACHE).then((c) => c.put(r, salin)); }
    return res;
  }).catch(() => caches.match(r).then((m) => m || Response.error())));
});
