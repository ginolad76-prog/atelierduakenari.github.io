// Kuis Pengantin · bantuan bersama untuk HP tamu, HP kru, dan layar TV.
// Data dari server hanya ditulis lewat textContent, tidak pernah innerHTML. Keamanan di server (supabase/kuis.sql).
window.KUIS = (() => {
  'use strict';
  const C = window.UNDANGAN_CONFIG || {};
  const q = new URLSearchParams(location.search);
  const slug = (q.get('e') || '').toLowerCase();
  // Warna + bentuk, supaya tamu buta warna tetap bisa mencocokkan tombol HP dengan kotak di TV.
  const BENTUK = [
    { nama: 'Merah', ikon: '▲', kelas: 'p0' }, { nama: 'Biru', ikon: '◆', kelas: 'p1' },
    { nama: 'Kuning', ikon: '●', kelas: 'p2' }, { nama: 'Hijau', ikon: '■', kelas: 'p3' }];
  const el = (tag, at = {}, ...anak) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(at)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
      else if (k === 'class') e.className = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...anak.flat().filter((x) => x != null && x !== false));
    return e;
  };
  const lokal = {
    baca: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    tulis: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    hapus: (k) => { try { localStorage.removeItem(k); } catch {} },
  };
  class Gagal extends Error { constructor(m, jaringan) { super(m); this.jaringan = jaringan; } }
  // Selisih jam HP dengan jam server (ms), supaya hitung mundur sama di TV dan semua HP.
  let selisih = 0;
  async function rpc(fn, args) {
    if (!C.SUPABASE_URL || !C.SUPABASE_ANON_KEY) throw new Gagal('Halaman belum tersambung ke server.', false);
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), 10000), t0 = Date.now();
    let r;
    try {
      r = await fetch(`${C.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${fn}`, { method: 'POST', signal: ab.signal, cache: 'no-store',
        headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_slug: slug, ...args }) });
    } catch { throw new Gagal('Sinyal putus. Mencoba lagi…', true); } finally { clearTimeout(t); }
    const d = await r.json().catch(() => null);
    if (!r.ok) throw new Gagal(d?.message || `Server sibuk (${r.status}). Coba lagi.`, r.status >= 500 && d?.code !== 'PT503'); // PT503 = layanan ditutup pemilik (tutup.sql), bukan gangguan sinyal
    if (d?.sekarang) selisih = Date.parse(d.sekarang) + (Date.now() - t0) / 2 - Date.now();
    return d;
  }
  const kini = () => Date.now() + selisih;
  // Detik tersisa: baca (3 dtk sebelum tombol muncul) lalu jawab (15 dtk). Negatif = habis.
  function waktu(st) {
    const m = Date.parse(st?.soal?.mulai || '');
    if (!m) return { baca: 0, sisa: 0 };
    const lewat = (kini() - m) / 1000;
    return { baca: Math.max(0, st.baca - lewat), sisa: st.baca + st.jawab - lewat };
  }
  async function acara() {
    if (!/^[a-z0-9-]{3,60}$/.test(slug)) return null;
    try { return await rpc('get_event', { p_code: null }); } catch { return null; }
  }
  const nama = (ev) => (ev?.names || []).join(' & ') || ev?.label || 'Acara Dua Kenari';
  const reduksi = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { C, q, slug, BENTUK, el, lokal, Gagal, rpc, kini, waktu, acara, nama, reduksi };
})();
