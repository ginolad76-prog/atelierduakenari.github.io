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
