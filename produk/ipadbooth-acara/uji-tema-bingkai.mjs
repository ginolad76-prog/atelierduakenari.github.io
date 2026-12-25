// Bingkai booth memakai tema acara: nama panjang utuh, tulisan selalu terbaca. Tanpa browser. Jalankan: node produk/ipadbooth-acara/uji-tema-bingkai.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
globalThis.window = globalThis;
let tulis = [];
const kanvas = () => { const c = { width: 0, height: 0 }, x = { canvas: c, font: '10px x', fillStyle: '#000',
  measureText: (t) => ({ width: String(t).length * Number(/(\d+)px/.exec(x.font)[1]) * 0.5 }),
  fillText: (t, a, b, maks) => tulis.push({ t: String(t), warna: x.fillStyle, lebar: x.measureText(t).width, maks }),
  createLinearGradient: () => ({ addColorStop() {} }), getImageData: () => ({ data: new Uint8ClampedArray(4) }) };
  c.getContext = () => new Proxy(x, { get: (o, k) => k in o ? o[k] : () => {}, set: (o, k, v) => { o[k] = v; return true; } }); return c; };
globalThis.document = { createElement: kanvas };
globalThis.BOOTH_CONFIG = { merek: 'dk' };
for (const f of ['../bersama/tema.js', 'inti.js', 'acara.js', 'komposisi.js']) (0, eval)(readFileSync(new URL(f, import.meta.url), 'utf8'));
const { BoothAcara, BoothKomposisi, BoothInti, DK_TEMA } = globalThis;
assert.notEqual(BoothInti.MEREK, 'koi', 'uji ini untuk booth acara');
const PANJANG = ['Muhammad Nurhidayatullah Ramadhan', 'Siti Khairunnisa Maharani'], MARUN = { bg: '#FBF6EC', fg: '#2A1A1C', accent: '#5E1C26', card: '#F4F0E2' };
const gambar = (layout, names, layar) => { tulis = []; const t = BoothAcara.temaDariAcara({ names, date: '2027-02-14', theme: { layar } }); BoothKomposisi.rangkai({ layout, shots: [], config: t.config, teks: 'Bahagia selalu', tanggal: true }); return t.config; };
for (const l of ['strip2', 'strip3', 'strip4', 'single', 'grid4', 'tiket']) {
  gambar(l, PANJANG, MARUN); const semua = tulis.map((x) => x.t).join(' ');
  for (const n of PANJANG) assert.ok(semua.includes(n.split(' ').at(-1)), `${l}: "${n}" tampil sampai kata terakhir`);
  const nama = tulis.filter((x) => /Muhammad|Khairunnisa/.test(x.t)); assert.ok(nama[0].lebar <= nama[0].maks * 1.02, `${l}: nama dikecilkan, bukan digepengkan`);
}
gambar('single', ['Sekar', 'Wisnu'], MARUN); assert.ok(tulis.some((x) => x.t === 'Sekar & Wisnu'), 'nama pendek tetap satu baris');
gambar('poster', ['Sekar', 'Wisnu'], MARUN);
for (const x of tulis.filter((x) => /Bahagia|TAYANG/.test(x.t))) assert.ok(DK_TEMA.kontras(x.warna, '#0b0f0d') >= 4.5, `poster: "${x.t}" terbaca di latar hitam (${x.warna})`);
for (const layar of [{ bg: '#101A33', fg: '#F8E9C8', card: '#F4F0E2' }, { bg: '#FFFFFF', fg: '#D9CFC4', card: '#FFFDFA' }, { bg: '#101A33', fg: '#2A1A1C', card: '#1C2A4D' }]) {
  const c = gambar('single', ['Sekar', 'Wisnu'], layar); assert.ok(DK_TEMA.kontras(c.ink, c.paper) >= 4.5, `tinta ${c.ink} terbaca di kertas ${c.paper}`); }
assert.equal(gambar('single', ['Sekar', 'Wisnu'], MARUN).ink, '#2A1A1C', 'warna yang sudah terbaca tidak diubah');
gambar('receipt', ['Sekar', 'Wisnu'], MARUN); let isi = tulis.map((x) => x.t).join(' ');
assert.match(isi, /Doa buat kalian berdua/); assert.doesNotMatch(isi, /teh tarik/i, 'struk acara bukan struk kedai teh');
gambar('receipt', ['Alya'], MARUN); isi = tulis.map((x) => x.t).join(' '); assert.doesNotMatch(isi, /teh tarik|berdua/i, 'satu nama: bukan kata-kata pernikahan');
console.log('uji-tema-bingkai: lulus');
