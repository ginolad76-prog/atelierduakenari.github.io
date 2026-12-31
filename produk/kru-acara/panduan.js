// Panduan kru: isinya hanya di database (supabase/panduan.sql), dibuka dengan kode kru yang sudah tersimpan di HP ini. Satu layar satu langkah.
// Isi tidak disimpan di HP dan hanya ditulis lewat textContent / img.src, tidak pernah innerHTML. Nama kru tertulis samar di layar.
(() => {
  'use strict';
  const C = window.UNDANGAN_CONFIG || {}, IMG = '../../website/assets/img/', G = '../bersama/gambar/';
  const L = (n) => `${IMG}lay-${n}.webp`, J = (n) => `${G}jelas-${n}.webp`;
  const LUKISAN = { 'terima-tugas': L('undangan'), 'cek-tas': L('digicam'), 'pasang-tv': J('tv'), 'pasang-halo': L('telepon'), 'pasang-booth': L('booth'), 'pasang-layar': J('kuis'), 'sambut-tamu': L('bukutamu'), 'masalah-acara': J('jaga'), 'selesai-acara': L('serah') };
  const isi = document.getElementById('isi'), cap = document.getElementById('cap'), balik = document.getElementById('kembali');
  const el = (tag, at = {}, ...anak) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(at)) if (v != null && v !== false) { if (k === 'klik') e.addEventListener('click', v); else e.setAttribute(k, v === true ? '' : v); } e.append(...anak.flat().filter((x) => x != null && x !== false)); return e; };
  const kode = () => { try { return JSON.parse(localStorage.getItem('cb-kode')) || ''; } catch { return ''; } };
  // Pemilik yang sedang masuk dasbor di HP ini membuka tanpa kode; server yang memutuskan ia memang pemilik.
  const sesi = () => { try { const s = JSON.parse(localStorage.getItem('dk-owner-sesi')); return s?.exp > Date.now() ? s.access_token : null; } catch { return null; } };
  let topik = null, urut = 0;

  async function ambil(hal, langkah = 0) {
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), 15000);
    let r;
    try {
      r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/panduan_buka`, { method: 'POST', signal: ab.signal, cache: 'no-store', headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${sesi() || C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_kode: kode(), p_hal: hal, p_langkah: langkah }) });
      const d = await r.json().catch(() => null);
      if (r.ok && d) return d;
      throw new Error(d?.message || 'server');
    } catch (e) { throw r ? e : new Error('sinyal'); } finally { clearTimeout(t); }
  }

  function tandai(nama, jam) {
    const NS = 'http://www.w3.org/2000/svg', s = (n, a, t) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; return e; };
    const svg = s('svg', {}), d = s('defs', {}), p = s('pattern', { id: 'cap-pola', width: 210, height: 120, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-20)' });
    p.append(s('text', { x: 10, y: 40 }, String(nama).slice(0, 18)), s('text', { x: 10, y: 60 }, jam)); d.append(p); svg.append(d, s('rect', { width: '100%', height: '100%', fill: 'url(#cap-pola)' })); cap.replaceChildren(svg);
  }

  const GAGAL = [[/Kode kru salah/, 'Kodenya sudah tidak berlaku', 'Tanyakan kode baru ke manajer atau pemilik.', 'jelas-jaga', ['Masukkan kode', './']],
    [/sedang ditutup/, 'Panduan sedang ditutup', 'Tanyakan ke manajer atau pemilik.', 'jelas-jaga'], [/Terlalu banyak/, 'Istirahat sebentar', 'Terlalu banyak langkah dibuka. Coba lagi nanti.', 'jelas-waktu'],
    [/sinyal/, 'Belum ada sinyal', 'Panduan ini butuh sinyal. Ada masalah di acara? Lembar ini tetap bisa dibaca.', 'jelas-waktu', ['Kalau ada masalah', 'rusak.html']],
    [/tidak ditemukan/, 'Panduannya sudah dipindah', 'Pilih lagi dari daftar.', 'jelas-surat', ['Semua panduan', '#']], [/./, 'Panduan belum bisa dibuka', 'Coba lagi sebentar.', 'jelas-waktu']];
  function gagal(e) {
    const [, judul, teks, g, tujuan] = GAGAL.find(([p]) => p.test(e.message));
    cap.replaceChildren(); balik.textContent = 'Tugasku'; balik.href = './';
    isi.replaceChildren(el('div', { class: 'tutup-panduan', role: 'alert' }, el('img', { src: `${G}${g}.webp`, alt: '' }), el('h1', {}, judul), el('p', {}, teks),
      tujuan && el('a', { class: 'tombol utama', href: tujuan[1] }, tujuan[0]), el('button', { type: 'button', class: 'tombol', klik: buka }, 'Coba lagi')));
  }

  function daftar(d) {
    balik.textContent = 'Tugasku'; balik.href = './'; cap.replaceChildren();
    if (!d.topik.length) return isi.replaceChildren(el('div', { class: 'tutup-panduan' }, el('img', { src: `${G}jelas-surat.webp`, alt: '' }), el('h1', {}, 'Belum ada panduan'), el('p', {}, 'Nanti muncul di sini.')));
    isi.replaceChildren(el('h1', { tabindex: '-1' }, 'Mau lihat cara apa?'), el('ul', { class: 'galeri' }, d.topik.map((t) => el('li', {}, el('a', { href: `#${t.hal}` },
      el('span', { class: 'lukis' }, el('img', { src: LUKISAN[t.hal] || L('undangan'), alt: '' })), el('span', { class: 'pelat' }, t.judul))))));
  }

  function langkah(t, l, d) {
    const n = t.langkah.length, biasa = t.langkah.filter((g) => !g).length;
    balik.textContent = 'Semua panduan'; balik.href = '#'; tandai(d.nama, d.jam);
    const gambar = /^data:image\/(webp|png|jpeg|svg\+xml);base64,/.test(d.gambar) ? el('img', { class: 'gambar-langkah', src: d.gambar, alt: d.kalimat, draggable: 'false' }) : null;
    const judul = el('h1', { tabindex: '-1' }, d.kalimat);
    isi.replaceChildren(el('article', { class: 'langkah' },
      el('div', { class: 'titik' }, t.langkah.map((g, i) => el('i', { class: `${g ? 'gagal' : ''}${i < l ? ' sudah' : ''}` }))),
      el('p', { class: 'titik' }, d.gagal ? `${t.judul} · kalau gagal` : `${t.judul} · langkah ${l} dari ${biasa}`),
      l === 1 && t.catatan ? el('p', { class: 'pesan-pemilik' }, el('b', {}, 'Pesan pemilik'), t.catatan) : null,
      judul, gambar, d.rinci ? el('p', { class: 'rinci' }, d.rinci) : null),
    el('nav', { class: 'arah', 'aria-label': 'Pindah langkah' }, el('a', { class: 'tombol', href: l > 1 ? `#${t.hal}/${l - 1}` : '#' }, l > 1 ? 'Sebelumnya' : 'Tutup'),
      el('a', { class: 'tombol utama', href: l < n ? `#${t.hal}/${l + 1}` : '#' }, l === n ? 'Selesai' : t.langkah[l] && !d.gagal ? 'Kalau gagal?' : 'Berikutnya')));
    judul.focus({ preventScroll: true });
  }

  async function buka() {
    const n = ++urut, [hal, l] = decodeURIComponent(location.hash.slice(1)).split('/');
    if (hal === 'isi') return;
    if (!kode() && !sesi()) return gagal(new Error('Kode kru salah'));
    isi.setAttribute('aria-busy', 'true');
    try {
      if (!hal) { const d = await ambil(null); if (n === urut) { topik = null; daftar(d); } }
      else {
        const t = topik?.hal === hal ? topik : await ambil(hal), i = Math.min(Math.max(parseInt(l, 10) || 1, 1), Math.max(t.langkah.length, 1)), d = await ambil(hal, i);
        if (n === urut) { topik = t; langkah(t, i, d); }
      }
      if (n === urut) scrollTo(0, 0);
    } catch (e) { if (n === urut) { topik = null; gagal(e); } } finally { if (n === urut) isi.removeAttribute('aria-busy'); }
  }
  addEventListener('hashchange', buka);
  document.addEventListener('visibilitychange', () => document.body.classList.toggle('gelap', document.hidden)); // tidak ikut terlihat di daftar aplikasi HP
  buka();
})();
