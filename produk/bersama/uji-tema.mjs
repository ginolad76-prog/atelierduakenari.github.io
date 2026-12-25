// Tes kecil tema.js tanpa browser. Jalankan: node produk/bersama/uji-tema.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const props = {}, head = [];
globalThis.document = {
  documentElement: { style: { setProperty: (k, v) => { props[k] = v; } }, dataset: {} },
  querySelector: () => head[0] || null,
  createElement: () => ({ dataset: {} }),
  head: { appendChild: (el) => head.push(el) },
};
globalThis.window = globalThis;
eval(readFileSync(new URL('./tema.js', import.meta.url), 'utf8'));
const t = window.DK_TEMA.terapkan({ bg: '#1D2742', accent: 'red;}body{display:none', font_display: 'Cormorant Garamond', font_body: '</style>', motif: 'jawa' });
assert.equal(t.bg, '#1D2742');
assert.equal(t.accent, '#5E1C26', 'warna tidak valid diganti bawaan');
assert.equal(t.font_body, 'Jost', 'nama huruf tidak valid diganti bawaan');
assert.equal(props['--tema-huruf-judul'], "'Cormorant Garamond', Georgia, serif");
assert.equal(document.documentElement.dataset.motif, 'jawa');
assert.match(head[0].href, /family=Cormorant\+Garamond/);
// Pilihan pelanggan (theme.layar) menang di semua layar; nilai berbahaya dibuang.
{
  const L = window.DK_TEMA.bersihkan({ bg: '#111111', accent: '#222222', motif: 'jawa', layar: { bg: '#FFE4EC', accent: '#B0003A', hiasan: 'foto', gambar: 'https://x.test/a.jpg' } });
  assert.equal(L.bg, '#FFE4EC'); assert.equal(L.accent, '#B0003A'); assert.equal(L.motif, 'jawa'); assert.equal(L.hiasan, 'foto'); assert.equal(L.gambar, 'https://x.test/a.jpg');
  for (const jahat of ['javascript:alert(1)', 'https://x.test/a") , url("https://y', "https://x.test/a'b", 'http://x.test/a.jpg', 5]) {
    const B = window.DK_TEMA.bersihkan({ layar: { hiasan: 'foto', gambar: jahat } }); assert.equal(B.gambar, ''); assert.equal(B.hiasan, 'polos'); }
  assert.equal(window.DK_TEMA.bersihkan({ bg: '#111111', layar: 'rusak' }).bg, '#111111');
  assert.equal(window.DK_TEMA.bersihkan({}).hiasan, '', 'tanpa pilihan = ikut gaya');
  // warna apa pun dari pelanggan tetap terbaca
  let acak = 7; const satu = () => { acak = (acak * 1103515245 + 12345) % 2147483648; return '#' + (acak % 16777216).toString(16).padStart(6, '0'); };
  const K = window.DK_TEMA.kontras, coba = [['#FFFFFF', '#FFFFFF'], ['#000000', '#000000'], ['#808080', '#808080'], ['#FFFF00', '#FFFF00'], ['#FF0000', '#FF0000']];
  for (let i = 0; i < 2000; i++) coba.push([satu(), satu()]);
  for (const [b, w] of coba) { const s = window.DK_TEMA.lengkapi(b, w);
    for (const d of [s.bg, s.card]) { assert.ok(K(s.fg, d) >= 7, `teks ${b} ${w}`); assert.ok(K(s.accent, d) >= 4.45, `aksen ${b} ${w} ${K(s.accent, d)}`); } }
  assert.ok(Math.abs(K('#000000', '#FFFFFF') - 21) < 0.01);
}
// Frame and monogram pattern shared by every service.
const T = window.DK_TEMA, gunungan = 'M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z';
assert.equal(T.bersihkan({ bingkai: gunungan }).bingkai, gunungan);
assert.equal(T.bersihkan({ bingkai: '"/><script>' }).bingkai, T.BINGKAI, 'bingkai tidak valid diganti bawaan');
assert.deepEqual(T.inisial(['sekar', ' Wisnu', '']), ['S', 'W']);
const p = decodeURIComponent(T.pola({ huruf: ['S', '<W>'], bingkai: gunungan, warna: '#845E1C' }));
assert.match(p, /^url\("data:image\/svg\+xml,<svg /);
assert.ok(p.includes(gunungan) && p.includes('S&amp;&lt;W&gt;') && !p.includes('<W>'), 'huruf di-escape, bingkai dipakai');
assert.ok(decodeURIComponent(T.pola({ bingkai: 'x"/><script>' })).includes(T.BINGKAI), 'bingkai jahat diganti bawaan');
// Event badge: names on top, "EST. dd.mm.yyyy · KOTA" below, monogram in the frame; everything escaped.
const L = T.lencana({ huruf: ['S', 'W'], nama: ['Sekar', 'Wisnu'], tanggal: '2027-06-06T09:00:00+08:00', kota: 'Samarinda', bingkai: gunungan, warna: '#845E1C' });
assert.match(L, /^<svg [^>]*role="img"/);
assert.ok(L.includes('SEKAR &amp; WISNU') && L.includes('EST. 06.06.2027 · SAMARINDA') && L.includes(gunungan), 'nama, tanggal, kota, bingkai');
const jahat = T.lencana({ huruf: ['<'], nama: ['<script>'], kota: '"/><x', tanggal: 'bukan tanggal', bingkai: '"/>', warna: '"/><y', huruf_judul: "x'/><z" });
assert.ok(!/<script|<x|<y|<z/.test(jahat) && jahat.includes(T.BINGKAI) && !jahat.includes('EST.'), 'semua isian di-escape, tanpa tanggal tidak ada EST.');
const fs = (svg) => [...svg.matchAll(/font-size="(\d+)"[^>]*><textPath/g)].map((m) => +m[1]);
assert.ok(fs(L)[0] === 19 && fs(L)[1] >= 10 && fs(L)[1] <= 14, 'nama pendek memakai ukuran penuh, busur bawah menyesuaikan panjang');
const panjang = T.lencana({ nama: ['Andi Nurul Fadhilah', 'Muhammad Rizal'], tanggal: '2027-01-20', kota: 'Kutai Kartanegara' });
assert.ok(panjang.includes('>ANDI NURUL FADHILAH &amp; MUHAMMAD RIZAL<') || panjang.includes('>ANDI &amp; MUHAMMAD<'), 'nama panjang utuh atau kata pertama');
assert.ok(fs(panjang).every((n) => n >= 10), 'huruf cincin tidak lebih kecil dari 10');
const sangat = T.lencana({ nama: ['Raden Ajeng Sekar Ayuningtyas Kusumawardhani', 'Raden Mas Wisnu Aji Pradana Hadiningrat'], tanggal: '2027-01-20', kota: 'Kabupaten Kutai Kartanegara Kalimantan Timur' });
assert.ok(sangat.includes('>RADEN &amp; RADEN<') && sangat.includes('>EST. 20.01.2027<'), 'nama sangat panjang pakai kata pertama, kota panjang dibuang');
console.log('OK tema.js');
