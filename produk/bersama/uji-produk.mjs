// Tes daftar produk bersama + pembuat link acara. Jalankan: node produk/bersama/uji-produk.mjs
// Patokan: fungsi tautan() lama dari dasbor pemilik (disalin apa adanya di bawah) supaya link tidak berubah.
import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
globalThis.window = globalThis;
eval(readFileSync(new URL('./produk.js', import.meta.url), 'utf8'));
const P = window.DK_PRODUK;
const BASIS = 'https://kenari.dkandco.id/produk/pemilik/';
const u = (p) => new URL(`../${p}`, BASIS).href;
// ---- patokan lama (salinan dari produk/pemilik/app.js, 22 Des 2026) ----
function lama(a, kode = {}) {
    const e = encodeURIComponent(a.slug), pk = a.config?.paket || {}, L = [['Undangan', u(`undangan-digital/u/?e=${e}`)]];
    if (kode.tamu) L.push(['Undangan pribadi tamu uji', u(`undangan-digital/u/?e=${e}&u=${kode.tamu}`)]);
    if (kode.tamu && (pk['telepon-pesan-suara']?.tambahan || []).includes('pesan-jauh')) L.push(['Pesan suara dari jauh (tamu uji)', u(`telepon-pesan-suara/jauh/?e=${e}&u=${kode.tamu}`)]);
    if (pk['buku-tamu-digital']) {
      // ?dc= = kode QR Digicam (khusus kamera, sudah tercetak di meja tamu): TV, check-in & meja menampilkan QR kamera acara
      const dc = pk['qr-digicam'] && kode.digidev ? `&dc=${kode.digidev}` : '';
      L.push(['Buku tamu: formulir tamu', u(`buku-tamu-digital/tulis/?e=${e}${dc}`)], ['Buku tamu: layar TV', u(`buku-tamu-digital/tv/?e=${e}${dc}`)]); // mode TV mengikuti tema acara
      if (kode.dev && (pk['buku-tamu-digital'].tambahan || []).includes('checkin')) L.push(['Check-in tamu (tablet)', u(`buku-tamu-digital/checkin/?e=${e}&d=${kode.dev}${dc}`)]);
      if (kode.dev && pk['buku-tamu-digital'].pilihan === 'meja-tamu') L.push(['Meja penerima tamu (QR pos / tablet)', u(`buku-tamu-digital/meja/?e=${e}&d=${kode.dev}${dc}`)]);
      if (pk['buku-tamu-digital'].pilihan === 'meja-tamu') L.push(['HP kru penerima tamu: setujui / cabut (pemilik)', u(`buku-tamu-digital/hp/?e=${e}`)]);
      if (kode.dev && pk['buku-tamu-digital'].pilihan === 'polaroid') L.push(['Polaroid buku tamu (tablet)', u(`buku-tamu-digital/polaroid/?e=${e}&d=${kode.dev}`)]);
      if (kode.gb) L.push(['Moderasi buku tamu (pengantin)', u(`buku-tamu-digital/moderasi/?e=${e}&k=${kode.gb}`)], ['Rekap tamu & hadiah (pengantin)', u(`buku-tamu-digital/rekap/?e=${e}&k=${kode.gb}`)]);
    }
    // QR meja dibagikan ke tamu, jadi memakai kode KHUSUS digicam (digidev), bukan kode perangkat umum (keamanan).
    if (pk['qr-digicam'] && kode.digidev) L.push(['Digicam: QR meja tamu', u(`qr-digicam/?e=${e}&k=${kode.digidev}`)], ['Digicam: layar TV', u(`qr-digicam/tv/?e=${e}&k=${kode.digidev}`)], ['Digicam: cetak kartu meja (PDF)', u(`qr-digicam/kartu/?e=${e}&k=${kode.digidev}`)]);
    if (pk['qr-digicam'] && kode.digi) L.push(['Digicam: album pengantin', u(`qr-digicam/moderasi/?e=${e}&m=${kode.digi}`)]);
    if (pk['telepon-pesan-suara']) L.push([`Telepon: tablet${kode.dev ? ` (kode ${kode.dev})` : ' (isi kode perangkat)'}`, u(`telepon-pesan-suara/?e=${e}`)], ['Telepon: halaman pemilik', u(`telepon-pesan-suara/pemilik/?e=${e}`)]);
    if (pk['telepon-pesan-suara'] && kode.suara) L.push(['Telepon: kotak suara pengantin', u(`telepon-pesan-suara/pengantin/?e=${e}&k=${kode.suara}`)]);
    if (pk['ipadbooth-acara']) L.push([`iPadBooth: pasang ke acara ${a.slug}${kode.dev ? `, kode ${kode.dev}` : ''}`, u('ipadbooth-acara/')]);
    if (pk['serah-terima']) L.push(['Serah terima: halaman pemilik', u(`serah-terima/pemilik.html?e=${e}`)]);
    if (pk['kuis-pengantin']) L.push(['Kuis: layar TV', u(`kuis-pengantin/tv/?e=${e}`)], ['Kuis: HP kru (kode kuis di tab Kuis)', u(`kuis-pengantin/kru/?e=${e}`)], ['Kuis: HP tamu', u(`kuis-pengantin/?e=${e}`)]);
    L.push(['Lagu Acara: kelola lagu acara', u(`vinyl-player/kelola/?acara=${e}`)]); // Lagu Acara memakai ?acara=, bukan ?e=
    return L;
  }

// ---- acara uji: semua layanan, semua tambahan ----
const paket = JSON.parse(readFileSync(new URL('./paket.json', import.meta.url), 'utf8')).layanan;
const penuh = {};
for (const [id, v] of Object.entries(paket)) penuh[id] = { pilihan: (v.pilihan || [])[0]?.id || 'x', tambahan: (v.tambahan || []).map((t) => t.id || t) };
const variasi = [
  { slug: 'uji-a', config: { paket: penuh } },
  { slug: 'uji-b', config: { paket: { ...penuh, 'buku-tamu-digital': { pilihan: 'meja-tamu', tambahan: ['checkin'] } } } },
  { slug: 'uji-c', config: { paket: { ...penuh, 'buku-tamu-digital': { pilihan: 'polaroid', tambahan: [] } } } },
  { slug: 'kosong', config: {} },
];
const kodeLengkap = { tamu: 'T1', dev: 'D1', digidev: 'G1', gb: 'K1', digi: 'M1', suara: 'S1' };
for (const a of variasi) for (const kode of [{}, kodeLengkap]) {
  const baru = P.tautanAcara(a, kode, BASIS);
  assert.deepEqual(baru.map(([n, h]) => [n, h]), lama(a, kode), `link ${a.slug} ${JSON.stringify(kode)} sama dengan versi lama`);
  for (const [n, h, peran] of baru) {
    assert.ok(['pemilik', 'kru', 'pengantin', 'tamu'].includes(peran), `${n}: peran jelas`);
    const path = new URL(h).pathname.replace(/^\/produk\//, '');
    const file = path.endsWith('/') ? `${path}index.html` : path;
    assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), `${n}: halaman ${file} ada`);
  }
}
// ---- daftar produk: semua layanan di paket terdaftar, tiap halaman di daftar benar-benar ada ----
for (const id of Object.keys(paket)) assert.ok(P.daftar.some((p) => p.id === id), `${id} terdaftar`);
for (const p of P.daftar) {
  assert.ok(p.nama && p.ringkas && p.ikon, `${p.id}: nama, ringkasan, ikon`);
  for (const peran of ['pemilik', 'kru', 'pengantin']) for (const l of p[peran] || []) {
    const file = l.path.split('?')[0].replace(/\/$/, '/index.html');
    assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), `${p.id} ${peran}: ${file} ada`);
  }
}
console.log('uji-produk: semua lolos');
