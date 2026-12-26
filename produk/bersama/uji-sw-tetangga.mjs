// Tiap service worker hanya boleh menghapus simpanan versi lama miliknya sendiri, bukan milik aplikasi Kenari lain. Jalankan: node uji-sw-tetangga.mjs
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';
import assert from 'node:assert';
const produk = new URL('../', import.meta.url);
const daftar = readdirSync(produk).filter((d) => existsSync(new URL(d + '/sw.js', produk)));
const kode = (d) => readFileSync(new URL(d + '/sw.js', produk), 'utf8');
const versi = (d) => kode(d).match(/const CACHE = ['"]([^'"]+)['"]/)[1];
assert(daftar.length >= 6, 'sw.js tidak ditemukan');
for (const d of daftar) test('simpanan tetangga aman: ' + d, async () => {
  const milik = versi(d), lama = milik.replace(/\d+$/, '1'), dengar = {};
  assert.notEqual(lama, milik);
  const tetangga = daftar.filter((x) => x !== d).map(versi);
  const ada = new Set([milik, lama, ...tetangga]);
  runInNewContext(kode(d), {
    URL, Response, Promise, location: { origin: 'https://contoh.test' },
    self: { addEventListener: (n, f) => { dengar[n] = f; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { keys: async () => [...ada], delete: async (n) => ada.delete(n) },
  });
  let selesai; dengar.activate({ waitUntil: (p) => { selesai = p; } }); await selesai;
  assert.deepEqual([...ada].sort(), [milik, ...tetangga].sort());
});
