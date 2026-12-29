// Sinyal mati: halaman yang pernah dibuka tetap tampil dari simpanan, tanpa menyimpan ?d= / ?k=. Jalankan: node uji-sw.mjs
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert';
const simpan = new Map(), dengar = {};
const nama = (k) => (typeof k === 'string' ? k : k.url);
const cache = { put: async (k, v) => simpan.set(nama(k), v), addAll: async () => {} };
let sinyal = true;
runInNewContext(readFileSync(new URL('sw.js', import.meta.url), 'utf8'), {
  URL, Response, Promise, location: { origin: 'https://contoh.test' },
  self: { addEventListener: (n, f) => { dengar[n] = f; }, skipWaiting() {}, clients: { claim() {} } },
  caches: { open: async () => cache, match: async (k) => simpan.get(nama(k)), keys: async () => [], delete: async () => true },
  fetch: async () => { if (!sinyal) throw new TypeError('offline'); return new Response('halaman meja'); },
});
const buka = (url) => { let j; dengar.fetch({ request: { method: 'GET', url }, respondWith: (p) => { j = p; } }); return j; };
const meja = 'https://contoh.test/meja/index.html?e=x&d=rahasia';
await buka(meja);
await new Promise((r) => setTimeout(r, 20));
assert(![...simpan.keys()].some((k) => k.includes('rahasia')), 'kode perangkat tersimpan di cache');
sinyal = false;
assert.equal(await (await buka(meja)).text(), 'halaman meja');
assert.equal((await buka('https://contoh.test/belum-pernah.html')).type, 'error');
console.log('uji-sw: lolos');
// Layar TV dimuat ulang tanpa internet: semua skripnya harus milik sendiri dan ada di daftar simpan (QR pernah jadi teks alamat).
const inti = [...readFileSync(new URL('sw.js', import.meta.url), 'utf8').match(/const INTI = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => new URL(m[1], import.meta.url).href);
for (const [, src] of readFileSync(new URL('tv/index.html', import.meta.url), 'utf8').matchAll(/<script[^>]*\ssrc="([^"]+)"/g)) {
  const u = new URL(src, new URL('tv/', import.meta.url)); u.search = '';
  assert(inti.includes(u.href), `skrip TV tidak tersimpan untuk luring: ${src}`);
}
console.log('uji-sw: skrip TV tersimpan semua');
// Pemindai check-in/meja di iPad (tanpa BarcodeDetector) memuat jsQR dari CDN: sw.js harus menyimpannya, dan CDN yang gagal tidak boleh membatalkan simpanan lain.
const jsqr = readFileSync(new URL('bersama/pindai.js', import.meta.url), 'utf8').match(/https:\/\/[^']+jsQR\.js/)[0];
for (const cdn of [true, false]) {
  const isi = new Set(), acara = {}, tolak = (u) => { if (!cdn && u.startsWith('https:')) throw new TypeError('CDN gagal'); };
  const c = { addAll: async (d) => { d.forEach(tolak); d.forEach((u) => isi.add(u)); }, add: async (u) => { tolak(u); isi.add(u); } };
  runInNewContext(readFileSync(new URL('sw.js', import.meta.url), 'utf8'), { URL, Promise, location: { origin: 'https://contoh.test' }, self: { addEventListener: (n, f) => { acara[n] = f; } }, caches: { open: async () => c } });
  let pasang; acara.install({ waitUntil: (p) => { pasang = p; } }); await pasang;
  assert(isi.has('checkin/index.html'), 'daftar simpan batal karena CDN gagal');
  assert.equal(isi.has(jsqr), cdn, 'jsQR tidak tersimpan untuk luring');
}
console.log('uji-sw: pemindai iPad tersimpan');
