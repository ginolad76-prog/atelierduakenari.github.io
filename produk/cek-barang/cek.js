// Cek Barang Rutin: satu berkas untuk Toko Teh Tjap Dua Koi (kasir/cek-barang/) dan Atelier Dua Kenari (produk/cek-barang/).
// Salinan di kedua repo harus SAMA; perbedaan hanya di window.CEK (lihat cek-config.js tiap repo).
// Karyawan: pilih tas -> centang Ada/Rusak/Hilang -> foto isi tas dari kamera -> Kirim.
// Cek disimpan dulu di HP (IndexedDB), lalu dikirim saat ada sinyal. Id cek dibuat HP, jadi kirim ulang tidak membuat dobel.
// Pemilik: ringkasan hari ini (foto cek di samping foto patokan), atur tas & barang, jadwal, dan (Dua Kenari) kode kru.
// Keamanan ada di server (RLS + fungsi cb_*). Data dari server hanya ditulis lewat textContent, tidak pernah innerHTML.
(() => {
  'use strict';
  const C = window.CEK || {};
  const KENARI = C.mode === 'kenari';
  const WITA = 'Asia/Makassar';
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, at = {}, ...anak) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(at)) {
      if (v == null || v === false) continue;
      if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
      else if (k === 'class') e.className = v;
      else if (k === 'value' || (k in e && typeof v !== 'string')) e[k] = v; // textarea.value hanya lewat properti
      else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...anak.flat().filter((x) => x != null && x !== false).map((x) => (typeof x === 'object' ? x : String(x))));
    return e;
  };
  // Ikon garis satu keluarga (stroke 2, sudut membulat), pengganti emoji. Dekoratif: aria-hidden; nama ada di tombolnya.
  const IKON = { bel: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0', bisu: 'M6 8a6 6 0 0 1 9.5-4.9M18 8c0 7 3 9 3 9H9M10.3 21a1.9 1.9 0 0 0 3.4 0M3 3l18 18',
    kamera: 'M14.5 4h-5L7.5 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.5zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    kiri: 'M15 18l-6-6 6-6', kanan: 'M9 18l6-6-6-6', cek: 'M20 6L9 17l-5-5', seru: 'M12 8v5M12 16.5v.5M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z', silang: 'M18 6L6 18M6 6l12 12', naik: 'M18 15l-6-6-6 6', turun: 'M6 9l6 6 6-6' };
  const ikon = (n) => { const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('class', 'ikon'); v.setAttribute('aria-hidden', 'true'); v.setAttribute('focusable', 'false');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', IKON[n]); v.append(p); return v; };
  const ganti = (n, ...k) => n.replaceChildren(...k.flat().filter((x) => x != null && x !== false));
  const jam = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: WITA });
  const tglJam = (t) => new Date(t).toLocaleString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: WITA });
  const hariIni = () => new Date().toLocaleDateString('sv-SE', { timeZone: WITA });
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));
  const lokal = { baca: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, tulis: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }, hapus: (k) => { try { localStorage.removeItem(k); } catch {} } };

  // ---------- rasa: getar 12 ms + bunyi halus, bisa dibisukan ----------
  let bisu = lokal.baca('cb-bisu', false), ac = null;
  const getar = (p = 12) => { if (!bisu) try { navigator.vibrate?.(p); } catch {} };
  function bunyi(nada = 660, lama = 0.07) {
    if (bisu) return;
    try {
      ac ||= new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = 'sine'; o.frequency.value = nada; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + lama);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + lama + 0.02);
    } catch {}
  }
  document.addEventListener('click', (e) => { if (e.target.closest('button, .tombol, [role="tab"]')) getar(); }, true);
  function tombolBisu() {
    const b = el('button', { type: 'button', class: 'ikon-tombol', 'aria-pressed': String(bisu), 'aria-label': 'Bisukan bunyi dan getar', title: 'Bunyi & getar' });
    const isi = () => { b.replaceChildren(ikon(bisu ? 'bisu' : 'bel')); b.setAttribute('aria-pressed', String(bisu)); };
    b.addEventListener('click', () => { bisu = !bisu; lokal.tulis('cb-bisu', bisu); isi(); bunyi(880); });
    isi(); return b;
  }
  const kabar = (teks, jenis = '') => {
    const t = $('#kabar'); if (!t) return;
    t.textContent = teks; t.className = `kabar ${jenis}`; t.hidden = !teks;
    clearTimeout(kabar.w); if (teks && jenis !== 'gagal') kabar.w = setTimeout(() => { t.hidden = true; }, 4500);
  };

  // ---------- IndexedDB: draf cek yang sedang diisi + antrean kirim ----------
  const idb = (() => {
    let p;
    const buka = () => (p ||= new Promise((ok, gagal) => {
      const r = indexedDB.open('cek-barang', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('antre', { keyPath: 'id' }); };
      r.onsuccess = () => ok(r.result); r.onerror = () => gagal(r.error);
    }));
    const tx = async (store, mode, fn) => { const d = await buka(); return new Promise((ok, gagal) => { const t = d.transaction(store, mode); const r = fn(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = () => gagal(t.error); t.onabort = () => gagal(t.error); }); };
    return {
      get: (k) => tx('kv', 'readonly', (s) => s.get(k)), set: (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k)), del: (k) => tx('kv', 'readwrite', (s) => s.delete(k)),
      antre: () => tx('antre', 'readonly', (s) => s.getAll()), simpan: (v) => tx('antre', 'readwrite', (s) => s.put(v)), buang: (id) => tx('antre', 'readwrite', (s) => s.delete(id)),
    };
  })();

  // ---------- masuk ----------
  // Koi: sesi akun Kasir (supabase-js, kunci "kasir-auth"). Dua Kenari: sesi dasbor pemilik ("dk-owner-sesi") atau kode kru.
  let sb = null, sesiDk = null;
  if (!KENARI && window.supabase) sb = window.supabase.createClient(C.url, C.key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: (document.body.dataset.halaman === 'pemilik' && C.kunciPemilik) || 'kasir-auth' } });
  async function segarkanDk() {
    if (!sesiDk?.refresh_token) return false;
    const r = await fetch(`${C.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: C.key, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: sesiDk.refresh_token }) }).catch(() => null);
    if (!r?.ok) return false;
    const j = await r.json();
    sesiDk = { ...sesiDk, access_token: j.access_token, refresh_token: j.refresh_token || sesiDk.refresh_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
    lokal.tulis('dk-owner-sesi', sesiDk); return true;
  }
  async function token() {
    if (sb) return (await sb.auth.getSession()).data.session?.access_token || null;
    sesiDk ||= lokal.baca('dk-owner-sesi', null);
    if (!sesiDk) { try { const t = sessionStorage.getItem('dk-owner'); if (t) sesiDk = { access_token: t, exp: Date.now() + 3e6 }; } catch {} }
    if (sesiDk && sesiDk.exp - Date.now() < 60000) await segarkanDk();
    return sesiDk?.access_token || null;
  }
  const klaim = (t) => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; } };
  const kodeKru = () => lokal.baca('cb-kode', '');

  // ---------- jaringan (batas 20 detik: sinyal buruk tidak menggantung) ----------
  class GagalServer extends Error {} // ditolak server (data salah, kode dicabut): kirim ulang tidak akan menolong
  async function minta(path, opt = {}, pakaiToken = true) {
    const t = pakaiToken ? await token() : null;
    const ab = new AbortController(), w = setTimeout(() => ab.abort(), 20000);
    let r;
    try { r = await fetch(C.url + path, { ...opt, signal: ab.signal, headers: { ...(path.startsWith('/rest/v1/') ? C.skema : null), apikey: C.key, Authorization: `Bearer ${t || C.key}`, ...(opt.body && !(opt.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}) } }); }
    catch { throw new Error('Sinyal lemah. Coba lagi.'); } finally { clearTimeout(w); }
    if (r.status === 401 && KENARI && pakaiToken && await segarkanDk()) return minta(path, opt, pakaiToken);
    const j = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok) { const m = j?.message || j?.error || `Gagal (${r.status})`; throw r.status >= 500 ? new Error(m) : Object.assign(new GagalServer(m), { status: r.status, kode: j?.code }); }
    return j;
  }
  const rpc = (f, args = {}) => minta(`/rest/v1/rpc/${f}`, { method: 'POST', body: JSON.stringify(KENARI && ['cb_data', 'cb_mulai', 'cb_kirim'].includes(f) ? { p_kode: kodeKru() || null, ...args } : args) });
  const rest = (path, method = 'GET', body) => minta(`/rest/v1/${path}`, { method, body: body && JSON.stringify(body), headers: method === 'GET' ? {} : { Prefer: 'return=representation' } });
  async function unggah(path, blob) {
    try { await minta(`/storage/v1/object/${C.bucket || 'cek-barang'}/${path}`, { method: 'POST', body: blob, headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' } }); }
    catch (e) { if (!(e instanceof GagalServer && /exist|duplicate/i.test(e.message))) throw e; } // sudah terunggah di percobaan sebelumnya
  }
  const urlCache = new Map();
  async function tandatangan(paths) {
    const baru = [...new Set(paths.filter((p) => p && !urlCache.has(p)))];
    if (baru.length) {
      const r = await minta(`/storage/v1/object/sign/${C.bucket || 'cek-barang'}`, { method: 'POST', body: JSON.stringify({ expiresIn: 3600, paths: baru }) }).catch(() => []);
      for (const x of r || []) if (x.signedURL) urlCache.set(x.path, `${C.url}/storage/v1${x.signedURL}`);
    }
    return (p) => urlCache.get(p) || '';
  }

  // ---------- foto: dari kamera, dikecilkan ke JPEG sisi terpanjang 1280 px (<= ~200 KB) ----------
  function ambilFoto({ kamera = true } = {}) {
    return new Promise((ok, gagal) => {
      const i = el('input', { type: 'file', accept: 'image/*', hidden: true });
      if (kamera) i.setAttribute('capture', 'environment');
      document.body.append(i);
      i.addEventListener('change', () => { const f = i.files?.[0]; i.remove(); f ? ok(f) : gagal(new Error('batal')); });
      i.addEventListener('cancel', () => { i.remove(); gagal(new Error('batal')); });
      i.click();
    });
  }
  async function kecilkan(file) {
    let im; try { im = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { im = await new Promise((ok, gagal) => { const u = URL.createObjectURL(file), x = new Image(); x.onload = () => ok(x); x.onerror = () => gagal(new Error('Foto tidak bisa dibaca')); x.src = u; }); }
    let s = Math.min(1, 1280 / Math.max(im.width, im.height)), hasil = null;
    for (let i = 0; i < 4; i++) {
      const c = el('canvas', { width: Math.round(im.width * s), height: Math.round(im.height * s) });
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
      for (const q of [0.72, 0.6, 0.5]) { hasil = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q)); if (hasil && hasil.size <= 200 * 1024) return hasil; }
      s *= 0.8;
    }
    return hasil;
  }
  // Foto harus baru dari kamera. Browser yang mengabaikan "capture" membuka galeri: foto lama (> 15 menit) ditolak.
  async function fotoKamera() {
    const f = await ambilFoto();
    if (f.lastModified && Date.now() - f.lastModified > 15 * 60e3) throw new Error('Foto harus baru diambil dari kamera, bukan dari galeri.');
    return kecilkan(f);
  }

  // ---------- antrean kirim ----------
  let mengirim = null;
  function sinkron() { return (mengirim ||= kirimSemua().finally(() => { mengirim = null; tampilAntre(); })); }
  async function kirimSemua() {
    for (const c of await idb.antre()) {
      if (c.gagal) continue;
      try {
        if (!c.folder) { c.folder = await rpc('cb_mulai'); await idb.simpan(c); }
        const path = (n) => `cek/${c.folder}/${c.id}-${n}.jpg`;
        try { for (const [n, b] of Object.entries(c.foto)) await unggah(path(n), b); }
        catch (e) { if (e instanceof GagalServer && e.status !== 413) { c.folder = null; await idb.simpan(c); } throw e; } // izin unggah kedaluwarsa: minta folder baru lain kali
        const r = await rpc('cb_kirim', { p_cek: { ...c.data, foto: path(0), barang: c.data.barang.map((b) => ({ ...b, foto: b.foto == null ? null : path(b.foto) })) } });
        await idb.buang(c.id);
        c.waktu = r.waktu;
        document.dispatchEvent(new CustomEvent('cb-terkirim', { detail: c }));
      } catch (e) {
        if (e instanceof GagalServer && !/belum terunggah/.test(e.message)) { c.gagal = e.message; await idb.simpan(c); }
        else break; // sinyal: coba lagi nanti
      }
    }
  }
  addEventListener('online', () => sinkron());
  setInterval(() => { if (navigator.onLine) sinkron(); }, 30000);
  async function tampilAntre() {
    const t = $('#antre'); if (!t) return;
    const a = await idb.antre().catch(() => []);
    ganti(t, ); t.hidden = !a.length;
    const tunggu = a.filter((x) => !x.gagal).length;
    if (tunggu) t.append(el('p', { class: 'antre-baris' }, el('span', { class: 'titik', 'aria-hidden': 'true' }), `${tunggu} cek aman di HP, menunggu sinyal`, el('button', { type: 'button', class: 'tombol kecil', on: { click: () => sinkron() } }, 'Kirim sekarang')));
    for (const x of a.filter((y) => y.gagal)) {
      t.append(el('p', { class: 'antre-baris gagal' }, `Cek ${x.namaTas} ditolak: ${x.gagal}`,
        el('button', { type: 'button', class: 'tombol kecil', on: { click: async () => { x.gagal = null; await idb.simpan(x); sinkron(); } } }, 'Coba lagi'),
        el('button', { type: 'button', class: 'tombol kecil', on: { click: async () => { if (confirm(`Buang cek ${x.namaTas} dari HP ini?`)) { await idb.buang(x.id); tampilAntre(); } } } }, 'Buang')));
    }
  }

  // =====================================================================
  // HALAMAN KARYAWAN
  // =====================================================================
  let data = null, sedang = null; // sedang = draf cek yang sedang diisi (disimpan ke IndexedDB tiap perubahan)
  const simpanDraf = () => (sedang ? idb.set('sedang', sedang) : idb.del('sedang')).catch(() => {});

  async function mulaiKru() {
    $('#alat').append(tombolBisu());
    tampilAntre(); sinkron();
    document.addEventListener('cb-terkirim', (e) => { kabar(`Terkirim: ${e.detail.namaTas}, diterima server ${jam(e.detail.waktu)}.`, 'ok'); bunyi(990, 0.12); if (data) muatData(); });
    sedang = await idb.get('sedang').catch(() => null) || null;
    addEventListener('hashchange', gambarKru);
    await muatData();
  }
  async function muatData() {
    const isi = $('#isi');
    if (!KENARI && !(await token())) return ganti(isi, kosong('Masuk dulu di Kasir', 'Sesudah masuk, buka lagi Cek Barang.', el('a', { class: 'tombol utama', href: C.masuk }, 'Buka Kasir')));
    if (KENARI && !kodeKru() && !(await token())) return formKode();
    try {
      data = await rpc('cb_data');
      lokal.tulis('cb-data', data); // tetap bisa dicek tanpa sinyal
      gambar('sinyal'); // disimpan selagi ada sinyal
    } catch (e) {
      if (e instanceof GagalServer && (e.kode === '28000' || /Kode kru|Khusus/.test(e.message))) {
        if (KENARI) { lokal.hapus('cb-kode'); return formKode(e.message); }
        return ganti(isi, kosong('Akun ini bukan karyawan', e.message, el('a', { class: 'tombol', href: C.masuk }, 'Buka Kasir')));
      }
      data = lokal.baca('cb-data', null);
      if (!data) return ganti(isi, kosongGambar(/Sinyal lemah/.test(e.message) ? 'sinyal' : '', 'Belum bisa memuat daftar tas', e.message, el('button', { type: 'button', class: 'tombol utama', on: { click: muatData } }, 'Coba lagi')));
      kabar('Sinyal lemah: memakai daftar terakhir.', 'info');
    }
    $('#siapa').textContent = data.nama ? `Masuk sebagai ${data.nama}` : '';
    gambarKru();
  }
  function formKode(pesan = '') {
    const inp = el('input', { id: 'kode', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', inputmode: 'text', maxlength: '40', required: true, 'aria-describedby': 'kode-ket' });
    ganti($('#isi'), el('section', { class: 'kartu sempit dk-pintu' },
      el('h1', {}, 'Masukkan kode kru'),
      el('p', { id: 'kode-ket', class: 'samar' }, 'Kode diberikan pemilik. Cukup sekali di HP ini.'),
      el('form', { on: { submit: (e) => { e.preventDefault(); lokal.tulis('cb-kode', inp.value.trim().toLowerCase()); muatData(); } } },
        el('label', {}, 'Kode kru', inp), el('button', { class: 'tombol utama lebar' }, 'Masuk')),
      pesan && el('p', { class: 'kabar gagal', role: 'alert' }, pesan)));
    inp.focus();
  }
  const kosong = (judul, teks, ...aksi) => el('section', { class: 'kartu sempit kosong dk-pintu' }, el('h1', {}, judul), el('p', { class: 'samar' }, teks), el('div', { class: 'baris-tombol' }, ...aksi));
  // Ilustrasi penjelas dari cek-config.js (C.gambar). Tidak termuat = hilang sendiri, layarnya tetap utuh.
  const gambar = (n, kelas = 'gambar-layar') => (C.gambar?.[n] ? el('img', { class: kelas, src: C.gambar[n], alt: '', on: { error: (e) => e.target.remove() } }) : null);
  const kosongGambar = (n, ...a) => { const k = kosong(...a), g = gambar(n); if (g) { k.prepend(g); k.classList.add('bergambar'); } return k; };

  function gambarKru() {
    if (!data) return;
    const m = location.hash.match(/^#tas\/([0-9a-f-]{36})$/);
    const tas = m && data.tas.find((t) => t.id === m[1]);
    if (tas) return gambarCek(tas);
    if (m) { history.replaceState(null, '', location.pathname); }
    gambarDaftar();
  }

  function gambarDaftar() {
    const isi = $('#isi');
    if (data.tutup != null) return ganti(isi, kosongGambar('kosong', 'Cek Barang sedang ditutup', data.tutup));
    const pilih = lokal.baca('cb-pilih', {});
    if (!data.jadwal.some((j) => j.id === pilih.jadwal)) pilih.jadwal = tebakJadwal();
    const chip = (j) => el('button', { type: 'button', role: 'radio', class: 'chip', 'aria-checked': String(pilih.jadwal === j.id), on: { click: () => { pilih.jadwal = j.id; lokal.tulis('cb-pilih', pilih); bunyi(720); gambarDaftar(); } } }, j.nama);
    const acara = KENARI && data.acara?.length ? el('label', { class: 'pilih-acara' }, 'Untuk acara (boleh kosong)',
      el('select', { on: { change: (e) => { pilih.acara = e.target.value; lokal.tulis('cb-pilih', pilih); } } },
        el('option', { value: '' }, 'Bukan untuk acara tertentu'),
        data.acara.map((a) => el('option', { value: a.id, selected: pilih.acara === a.id }, `${a.nama} · ${a.tanggal ? new Date(a.tanggal).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: WITA }) : ''}`)))) : null;
    const kartu = (t) => {
      const hari = t.terakhir && new Date(t.terakhir).toLocaleDateString('sv-SE', { timeZone: WITA }) === hariIni();
      const lanjut = sedang?.tas === t.id;
      return el('li', {}, el('a', { class: 'kartu-tas', href: `#tas/${t.id}`, on: { click: () => { if (!lanjut) mulaiDraf(t, pilih); } } },
        el('span', { class: 'tas-nama' }, t.nama),
        el('span', { class: 'samar' }, [t.tempat, `${t.barang.length} barang`].filter(Boolean).join(' · ')),
        el('span', { class: `lencana ${lanjut ? 'draf' : hari ? 'ok' : ''}` }, lanjut ? 'Lanjutkan' : t.terakhir ? `Dicek ${tglJam(t.terakhir)}` : 'Belum pernah dicek'),
        el('span', { class: 'panah', 'aria-hidden': 'true' }, ikon('kanan'))));
    };
    ganti(isi, 
      el('h1', {}, 'Cek barang'),
      data.jadwal.length ? el('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'Jadwal cek' }, data.jadwal.map(chip)) : null,
      acara,
      data.tas.length ? el('ul', { class: 'daftar-tas' }, data.tas.map(kartu))
        : kosongGambar('kosong', 'Belum ada tas', 'Minta pemilik mengisinya di layar Atur tas.'));
  }
  // Jadwal yang paling mungkin: harian Koi = buka sebelum jam 18, tutup sesudahnya; lainnya = yang pertama.
  function tebakJadwal() { const j = data.jadwal; if (!j.length) return null; const h = Number(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: WITA })); return (j.length === 2 && !KENARI && h >= 20 ? j[1] : j[0]).id; }

  function mulaiDraf(t, pilih) {
    sedang = { id: uuid(), tas: t.id, jadwal: (data.jadwal.some((j) => j.id === pilih.jadwal) ? pilih.jadwal : tebakJadwal()), acara: pilih.acara || null, dimuat: data.sekarang, mulai: new Date().toISOString(), barang: {}, foto: {}, catatan: '' };
    simpanDraf();
  }

  function gambarCek(tas) {
    if (sedang?.tas !== tas.id) mulaiDraf(tas, lokal.baca('cb-pilih', {}));
    const d = sedang;
    const isi = $('#isi');
    const jad = data.jadwal.find((j) => j.id === d.jadwal);
    const selesai = () => tas.barang.every((b) => d.barang[b.id]?.status && (d.barang[b.id].status !== 'rusak' || (d.barang[b.id].catatan?.trim() && d.barang[b.id].foto != null))) && d.foto[0];
    const kurang = () => { const n = tas.barang.filter((b) => !d.barang[b.id]?.status).length, r = tas.barang.filter((b) => { const s = d.barang[b.id]; return s?.status === 'rusak' && !(s.catatan?.trim() && s.foto != null); });
      return [n && `${n} barang`, r.length && (r.length > 1 ? `${r.length} barang rusak belum lengkap` : `catatan & foto ${r[0].nama}`), !d.foto[0] && 'foto isi tas'].filter(Boolean); };
    const kirim = el('button', { type: 'button', class: 'tombol utama lebar', on: { click: () => kirimCek(tas, kirim) } }, 'Kirim cek');
    const perbaruiKirim = () => { hitungBilah(); const ok = selesai(); kirim.disabled = !ok; sisa.textContent = ok ? 'Siap dikirim' : `Kurang: ${kurang().join(' · ')}`; };
    const sisa = el('p', { class: 'samar', 'aria-live': 'polite' });
    const isiBilah = el('span'), bilah = el('div', { class: 'kemajuan', role: 'progressbar', 'aria-label': 'Barang yang sudah dicentang', 'aria-valuemin': '0', 'aria-valuemax': String(tas.barang.length) }, isiBilah);
    const hitungBilah = () => { const n = tas.barang.filter((b) => d.barang[b.id]?.status).length; bilah.setAttribute('aria-valuenow', String(n)); bilah.setAttribute('aria-valuetext', `${n} dari ${tas.barang.length} barang`); isiBilah.style.transform = `scaleX(${tas.barang.length ? n / tas.barang.length : 1})`; };
    const ubah = () => { simpanDraf(); perbaruiKirim(); };

    const baris = (b) => {
      const s = (d.barang[b.id] ||= {});
      const li = el('li', { class: `barang ${s.status || ''}` });
      const gambar = () => {
        li.className = `barang ${s.status || ''}`;
        const pilihStatus = (v, label) => el('button', { type: 'button', role: 'radio', class: `status-${v}`, 'aria-checked': String(s.status === v),
          on: { click: () => { s.status = v; if (v === 'hilang') s.ada = 0; else if (s.ada == null || s.ada === 0) s.ada = b.jumlah; bunyi(v === 'ada' ? 760 : 520); gambar(); ubah(); } } }, ikon({ ada: 'cek', rusak: 'seru', hilang: 'silang' }[v]), label);
        ganti(li, 
          el('div', { class: 'barang-kepala' }, el('span', { class: 'barang-nama' }, b.nama, b.jumlah > 1 || b.satuan ? el('small', {}, ` × ${b.jumlah}${b.satuan ? ` ${b.satuan}` : ''}`) : null), b.catatan ? el('span', { class: 'samar kecil' }, b.catatan) : null),
          el('div', { class: 'segmen', role: 'radiogroup', 'aria-label': `Keadaan ${b.nama}` }, pilihStatus('ada', 'Ada'), pilihStatus('rusak', 'Rusak'), pilihStatus('hilang', 'Hilang')),
          b.jumlah > 1 && s.status && s.status !== 'hilang' ? el('div', { class: 'jumlah' }, el('span', {}, 'Ada'),
            el('button', { type: 'button', class: 'ikon-tombol', 'aria-label': `Kurangi jumlah ${b.nama}`, on: { click: () => { s.ada = Math.max(0, (s.ada ?? b.jumlah) - 1); gambar(); ubah(); } } }, '−'),
            el('output', { 'aria-live': 'polite' }, String(s.ada ?? b.jumlah)),
            el('button', { type: 'button', class: 'ikon-tombol', 'aria-label': `Tambah jumlah ${b.nama}`, on: { click: () => { s.ada = Math.min(b.jumlah, (s.ada ?? b.jumlah) + 1); gambar(); ubah(); } } }, '+'),
            el('span', { class: 'samar' }, `dari ${b.jumlah}`)) : null,
          s.status === 'rusak' ? el('div', { class: 'rusak-isi' },
            el('label', {}, 'Apa yang rusak?', el('textarea', { rows: 2, maxlength: 200, value: s.catatan || '', on: { input: (e) => { s.catatan = e.target.value; ubah(); } } })),
            tombolFoto(d, s.foto, (n) => { s.foto = n; gambar(); ubah(); }, 'Foto bagian yang rusak')) : null);
      };
      gambar(); return li;
    };

    const patokan = el('div', { class: 'patokan', hidden: true });
    if (tas.patokan || data.tas.find((t) => t.id === tas.id)?.patokan) tandatangan([tas.patokan]).then((u) => { if (u(tas.patokan)) { patokan.hidden = false; ganti(patokan, el('img', { src: u(tas.patokan), alt: `Contoh susunan isi ${tas.nama}`, loading: 'lazy' }), el('span', { class: 'samar kecil' }, 'Susun seperti foto ini')); } });

    const fotoUtama = el('div', { class: 'foto-utama' });
    const gambarFotoUtama = () => ganti(fotoUtama, 
      d.foto[0] ? null : gambar('foto', 'gambar-foto'), el('h2', {}, 'Foto isi tas'), el('p', { class: 'samar' }, 'Jajarkan semua, foto dari atas.'),
      tombolFoto(d, d.foto[0] ? 0 : null, () => { gambarFotoUtama(); ubah(); }, 'Ambil foto isi tas', 0));
    gambarFotoUtama();

    ganti(isi, 
      el('div', { class: 'kepala-cek' }, el('a', { class: 'kembali', href: '#', 'aria-label': 'Kembali ke daftar tas' }, ikon('kiri')),
        el('div', {}, el('h1', {}, tas.nama), el('p', { class: 'samar' }, [jad?.nama, tas.tempat].filter(Boolean).join(' · ')))),
      patokan,
      tas.barang.length ? el('ul', { class: 'daftar-barang' }, tas.barang.map(baris)) : el('p', { class: 'samar' }, 'Tas ini belum punya daftar barang.'),
      el('div', { class: 'semua-ada' }, el('button', { type: 'button', class: 'tombol', on: { click: () => { for (const b of tas.barang) { const s = (d.barang[b.id] ||= {}); if (!s.status) { s.status = 'ada'; s.ada = b.jumlah; } } bunyi(760); gambarCek(tas); simpanDraf(); } } }, 'Tandai sisanya Ada')),
      fotoUtama,
      el('label', { class: 'catatan-umum' }, 'Catatan (boleh kosong)', el('textarea', { rows: 2, maxlength: 300, value: d.catatan, on: { input: (e) => { d.catatan = e.target.value; simpanDraf(); } } })),
      el('div', { class: 'kaki-kirim' }, bilah, sisa, kirim),
      el('p', { class: 'tengah' }, el('button', { type: 'button', class: 'tombol teks', on: { click: () => { if (confirm('Batalkan cek ini? Centang dan foto akan dihapus dari HP.')) { sedang = null; simpanDraf(); location.hash = ''; } } } }, 'Batalkan cek ini')));
    perbaruiKirim();
  }

  // Tombol kamera + pratinjau. Foto disimpan sebagai Blob di draf (IndexedDB), nomor 0 = foto isi tas.
  function tombolFoto(d, n, setelah, label, nomor) {
    const wadah = el('div', { class: 'ambil-foto' });
    const ada = n != null && d.foto[n];
    if (ada) { const u = URL.createObjectURL(d.foto[n]); wadah.append(el('img', { src: u, alt: label, class: 'pratinjau', on: { load: () => setTimeout(() => URL.revokeObjectURL(u), 1000) } })); }
    const b = el('button', { type: 'button', class: `tombol ${ada ? '' : 'utama'}`, on: { click: async () => {
      b.disabled = true; b.textContent = 'Memproses foto…';
      try {
        const blob = await fotoKamera();
        const k = nomor ?? (n != null ? n : Math.max(0, ...Object.keys(d.foto).map(Number)) + 1);
        d.foto[k] = blob; bunyi(880); setelah(k);
      } catch (e) { if (e.message !== 'batal') { kabar(e.message, 'gagal'); getar([15, 60, 15]); } setelah(n); }
    } } }, ikon('kamera'), ada ? 'Foto ulang' : label);
    wadah.append(b); return wadah;
  }

  async function kirimCek(tas, tombol) {
    if (tombol.disabled) return; // tekan dua kali: diabaikan
    tombol.disabled = true; tombol.textContent = 'Menyimpan…';
    const d = sedang;
    const pakai = new Set([0, ...Object.values(d.barang).filter((s) => s.status === 'rusak').map((s) => s.foto)]);
    const c = { id: d.id, namaTas: tas.nama, folder: null, gagal: null,
      foto: Object.fromEntries(Object.entries(d.foto).filter(([k]) => pakai.has(Number(k)))),
      data: { id: d.id, tas: tas.id, jadwal: d.jadwal, acara: d.acara, catatan: d.catatan, waktu_hp: new Date().toISOString(), dimuat: d.dimuat,
        barang: tas.barang.map((b) => { const s = d.barang[b.id]; return { id: b.id, status: s.status, ada: s.status === 'hilang' ? 0 : s.ada ?? b.jumlah, catatan: s.catatan || '', foto: s.status === 'rusak' ? s.foto : null }; }) } };
    try { await idb.simpan(c); } catch { tombol.disabled = false; tombol.textContent = 'Kirim cek'; return kabar('HP penuh: cek tidak bisa disimpan. Kosongkan ruang lalu coba lagi.', 'gagal'); }
    sedang = null; await simpanDraf();
    location.hash = '';
    kabar('Tersimpan di HP. Mengirim…', 'info');
    sinkron().then(async () => { if ((await idb.antre()).some((x) => x.id === c.id && !x.gagal)) kabar('Aman di HP. Terkirim sendiri saat ada sinyal.', 'info'); });
  }

  // =====================================================================
  // HALAMAN PEMILIK
  // =====================================================================
  async function mulaiPemilik() {
    $('#alat').append(tombolBisu());
    const isi = $('#isi');
    const t = await token();
    if (!t || (KENARI && klaim(t).aal !== 'aal2' && !(klaim(t).amr || []).some((a) => a.method === 'oauth'))) { ganti(isi, kosong('Masuk dulu', KENARI ? 'Sesudah masuk, halaman ini terbuka lagi sendiri.' : (C.teksMasukPemilik || 'Masuk di Kasir sebagai pemilik (dengan kode 2 langkah), lalu buka lagi halaman ini.'), el('a', { class: 'tombol utama', href: C.masukPemilik || C.masuk }, KENARI ? 'Buka Dasbor Pemilik' : (C.tombolMasukPemilik || 'Buka Kasir')))); return window.DK_GOOGLE?.pasang(isi.querySelector('a.utama')); }
    if (!KENARI && klaim(t).aal !== 'aal2') return ganti(isi, kosong('Perlu kode 2 langkah', C.teksMasukPemilik || 'Buka Kasir, masuk ke menu Pemilik dan masukkan kode 2 langkah. Setelah itu buka lagi halaman ini.', el('a', { class: 'tombol utama', href: C.masukPemilik || C.masuk }, C.tombolMasukPemilik || 'Buka Kasir')));
    addEventListener('hashchange', gambarPemilik);
    gambarPemilik();
  }
  const TAB = [['ringkas', 'Ringkasan'], ['atur', 'Atur tas'], ['jadwal', 'Jadwal'], ...(KENARI ? [['kru', 'Kode kru']] : []), ['riwayat', 'Riwayat']];
  async function gambarPemilik() {
    const [v, arg] = location.hash.slice(1).split('/');
    const aktif = TAB.some(([k]) => k === v) ? v : 'ringkas';
    ganti($('#tab'), ...TAB.map(([k, l]) => el('a', { href: `#${k}`, role: 'tab', 'aria-selected': String(k === aktif), class: 'tab' }, l)));
    $('#tab [aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const isi = $('#isi');
    // Pemuat bersama "Tehnya lagi ditarik" (assets/gerak.js); tanpa gerak.js: teks berkedip lama.
    const pm = document.createElement('div'); pm.innerHTML = window.Gerak && Gerak.pemuat ? Gerak.pemuat('Membuka daftar barang…') : '';
    ganti(isi, pm.firstChild || el('p', { class: 'samar memuat' }, 'Memuat…'));
    try {
      if (aktif === 'ringkas') await gambarRingkas(arg);
      else if (aktif === 'atur') await (arg ? gambarTas(arg) : gambarAtur());
      else if (aktif === 'jadwal') await gambarJadwal();
      else if (aktif === 'riwayat') await gambarRiwayat();
      else await gambarKru2();
    } catch (e) {
      ganti(isi, kosongGambar(/Sinyal lemah/.test(e.message) ? 'sinyal' : '', /Khusus|row-level|permission/.test(e.message) ? 'Akun ini bukan pemilik' : 'Belum bisa memuat', e.message, el('button', { type: 'button', class: 'tombol utama', on: { click: gambarPemilik } }, 'Coba lagi')));
    }
  }

  // Penjelasan disembunyikan di balik tombol "?" di samping judul. g = { src, langkah } mengganti teks dengan ilustrasi; teksnya jadi teks alternatif.
  function bantu(judul, teks, g, buka = false) {
    const p = g ? el('figure', { class: 'bantu-isi bantu-gambar', hidden: !buka }, el('img', { src: g.src, alt: teks, width: '780', height: '400' }), el('figcaption', {}, el('div', { class: 'bantu-langkah' }, g.langkah.map((l) => el('span', {}, l))), el('p', { class: 'samar' }, g.kalimat)))
      : el('p', { class: 'samar bantu-isi', hidden: !buka }, teks);
    const b = el('button', { type: 'button', class: 'bantu', 'aria-expanded': String(buka), 'aria-label': `Penjelasan: ${judul.textContent}`, on: { click: () => { p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden)); } } }, el('span', { 'aria-hidden': 'true' }, '?'));
    return el('div', { class: 'judul-bantu' }, judul, b, p);
  }

  // ---------- ringkasan ----------
  const labelStatus = (m) => (m.status === 'rusak' ? 'Rusak' : m.status === 'hilang' ? 'Hilang' : m.status === 'belum' ? 'Belum dicek' : `Kurang ${m.jumlah - m.ada} dari ${m.jumlah}`);
  async function gambarRingkas(tgl) {
    const hari = /^\d{4}-\d{2}-\d{2}$/.test(tgl || '') ? tgl : hariIni();
    const [r, [setel]] = await Promise.all([rpc('cb_ringkas', { p_tanggal: hari }), rest('cb_setelan?select=nyala')]);
    if (!setel.nyala && hari === hariIni()) r.belum = [];
    const u = await tandatangan([...r.cek.flatMap((c) => [c.foto, c.patokan, ...c.masalah.map((m) => m.foto)]), ...r.masalah.map((m) => m.foto)]);
    const geser = (n) => { const x = new Date(`${hari}T12:00:00+08:00`); x.setDate(x.getDate() + n); return x.toLocaleDateString('sv-SE', { timeZone: WITA }); };
    const judulHari = new Date(`${hari}T12:00:00+08:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: WITA });
    const foto = (p, alt) => (p && u(p) ? el('button', { type: 'button', class: 'foto-btn', 'aria-label': `Perbesar ${alt}`, on: { click: () => perbesar(u(p), alt) } }, el('img', { src: u(p), alt, loading: 'lazy' })) : el('div', { class: 'foto-kosong' }, alt.startsWith('Patokan') ? 'Belum ada patokan' : 'Foto belum ada'));
    const tertunda = (c) => c.waktu_hp && new Date(c.waktu) - new Date(c.waktu_hp) > 10 * 60e3 ? el('span', { class: 'samar kecil' }, ` · dicek ${jam(c.waktu_hp)}, telat terkirim`) : null;
    const petak = (n, label, id, jenis) => el('button', { type: 'button', class: `petak ${n || jenis === 'netral' ? jenis : 'ok'}`, disabled: !n, on: { click: () => document.getElementById(id)?.scrollIntoView({ block: 'start' }) } }, el('b', {}, String(n)), el('span', {}, label));
    ganti($('#isi'), 
      el('div', { class: 'nav-hari' },
        el('a', { class: 'ikon-tombol', href: `#ringkas/${geser(-1)}`, 'aria-label': 'Hari sebelumnya' }, ikon('kiri')),
        el('h1', {}, hari === hariIni() ? 'Hari ini' : judulHari, hari === hariIni() ? el('small', {}, judulHari) : null),
        hari < hariIni() ? el('a', { class: 'ikon-tombol', href: `#ringkas/${geser(1)}`, 'aria-label': 'Hari berikutnya' }, ikon('kanan')) : el('span', { class: 'ikon-tombol', 'aria-hidden': 'true' })),
      setel.nyala ? null : el('p', { class: 'kartu' }, 'Cek Barang sedang dimatikan. ', el('a', { href: '#jadwal' }, 'Nyalakan di Jadwal')),
      el('div', { class: 'petak-petak' }, petak(r.masalah.length, 'Rusak / hilang', 'h-masalah', 'buruk'), petak(r.belum.length, 'Belum dicek', 'h-belum', 'waspada'), petak(r.cek.length, 'Cek masuk', 'h-cek', 'netral')),
      setel.nyala && r.cek.length && !r.masalah.length && !r.belum.length ? el('div', { class: 'beres' }, gambar('beres'), el('b', {}, 'Semua beres')) : null,
      r.masalah.length ? el('section', { class: 'blok masalah', 'aria-labelledby': 'h-masalah' },
        el('h2', { id: 'h-masalah' }, 'Rusak atau hilang', el('span', { class: 'hitung' }, String(r.masalah.length))),
        el('ul', { class: 'daftar-masalah' }, r.masalah.map((m) => el('li', { class: `status-${m.status}` },
          m.foto && u(m.foto) ? foto(m.foto, `Foto ${m.barang} rusak`) : null,
          el('div', {}, el('b', {}, m.barang), el('span', { class: 'lencana' }, labelStatus(m)), el('p', { class: 'samar' }, `${m.tas} · ${m.oleh} · ${tglJam(m.waktu)}`), m.catatan ? el('p', {}, m.catatan) : null))))) : null,
      r.belum.length ? el('section', { class: 'blok', 'aria-labelledby': 'h-belum' },
        el('h2', { id: 'h-belum' }, 'Belum dicek', el('span', { class: 'hitung' }, String(r.belum.length))),
        el('ul', { class: 'daftar-belum' }, [...new Set(r.belum.map((b) => b.jadwal))].map((j) => el('li', { class: 'per-jadwal' }, el('span', { class: 'samar' }, j), el('b', {}, r.belum.filter((b) => b.jadwal === j).map((b) => b.tas).join(', ')))))) : null,
      r.cek.length ? el('section', { class: 'blok', 'aria-labelledby': 'h-cek' },
        el('h2', { id: 'h-cek' }, 'Cek yang masuk', el('span', { class: 'hitung' }, String(r.cek.length))),
        el('ul', { class: 'daftar-cek' }, r.cek.map((c) => el('li', { class: 'kartu-cek' },
          el('div', { class: 'cek-kepala' }, el('b', {}, c.tas), el('span', { class: `lencana ${c.masalah.length ? 'buruk' : 'ok'}` }, c.masalah.length ? `${c.masalah.length} masalah` : `${c.jml} barang lengkap`)),
          el('p', { class: 'samar' }, [c.jadwal, c.acara].filter(Boolean).join(' · ') || 'Tanpa jadwal', ' · ', el('b', {}, c.oleh), ` · jam ${jam(c.waktu)}`, tertunda(c)),
          el('div', { class: 'banding' }, el('figure', {}, foto(c.patokan, `Patokan ${c.tas}`), el('figcaption', {}, 'Patokan')), el('figure', {}, foto(c.foto, `Foto cek ${c.tas}`), el('figcaption', {}, `Cek ${jam(c.waktu)}`))),
          c.masalah.length ? el('ul', { class: 'masalah-kecil' }, c.masalah.map((m) => el('li', {}, el('b', {}, m.nama), `: ${labelStatus(m)}`, m.catatan ? ` (${m.catatan})` : '', m.foto && u(m.foto) ? el('button', { type: 'button', class: 'tombol teks', on: { click: () => perbesar(u(m.foto), m.nama) } }, 'Lihat foto') : null))) : null,
          c.catatan ? el('p', { class: 'catatan' }, c.catatan) : null)))) : null);
  }
  function perbesar(src, alt) {
    const d = el('dialog', { class: 'lihat', on: { close: () => d.remove(), click: (e) => { if (e.target === d) d.close(); } } },
      el('img', { src, alt }), el('form', { method: 'dialog' }, el('button', { class: 'tombol' }, 'Tutup')));
    document.body.append(d); d.showModal();
  }

  // ---------- urutan (tas, barang, jadwal) ----------
  // Tiap geseran langsung tersimpan, berurutan. Ditutup = layar digambar ulang dengan urutan baru.
  function aturUrutan(jenis, daftar, ulang) {
    if (daftar.length < 2) return null;
    let kirim = Promise.resolve(), berubah = false;
    const ul = el('ul', { class: 'daftar-urut' });
    const geser = (i, n) => {
      const x = daftar.splice(i, 1)[0]; daftar.splice(i + n, 0, x); isi(); berubah = true;
      const arah = ul.children[i + n].querySelectorAll('button'); (n < 0 ? [arah[0], arah[1]] : [arah[1], arah[0]]).find((b) => !b.disabled).focus();
      const ids = daftar.map((y) => y.id);
      kirim = kirim.then(() => rpc('cb_urutkan', { p_jenis: jenis, p_ids: ids })).then(() => kabar('Urutan tersimpan', 'ok'), (e) => { berubah = false; ulang(); kabar(e.message, 'gagal'); });
    };
    const isi = () => ganti(ul, daftar.map((x, i) => el('li', {}, el('span', {}, x.nama),
      el('button', { type: 'button', class: 'ikon-tombol', disabled: i === 0, 'aria-label': `Naikkan ${x.nama}`, on: { click: () => geser(i, -1) } }, ikon('naik')),
      el('button', { type: 'button', class: 'ikon-tombol', disabled: i === daftar.length - 1, 'aria-label': `Turunkan ${x.nama}`, on: { click: () => geser(i, 1) } }, ikon('turun')))));
    isi();
    return el('details', { class: 'arsip', on: { toggle: (e) => { if (!e.target.open && berubah) kirim.then(() => { if (berubah) ulang(); }); } } }, el('summary', {}, 'Ubah urutan'), ul);
  }

  // ---------- riwayat ----------
  // Satu baris = satu perubahan. Kembalikan hanya membatalkan baris itu dan ikut tercatat. Bentuk data sama dengan riwayat di layar lain.
  const JENIS = { tas: 'Tas', barang: 'Barang', jadwal: 'Jadwal', setelan: 'Sakelar' };
  async function gambarRiwayat() {
    const daftar = await rpc('cb_riwayat_daftar');
    const foto = (u) => u.kunci === 'foto_patokan';
    const nilai = (v) => (v === true ? 'ya' : v === false ? 'tidak' : v == null || v === '' ? 'kosong' : String(v));
    const baris = (r) => {
      const baru = r.perubahan[0].sebelum === null && r.perubahan[0].kunci === 'nama', kata = baru ? 'Batalkan' : 'Kembalikan';
      const beda = r.perubahan.filter((u) => u.sekarang !== u.sebelum);
      const timpa = beda.filter((u) => u.sekarang !== u.sesudah);
      return el('li', { class: 'kartu-cek' },
        el('div', { class: 'cek-kepala' }, el('b', {}, r.judul), r.dikembalikan_dari ? el('span', { class: 'lencana' }, 'Dikembalikan') : null),
        el('p', { class: 'samar' }, [r.tas || JENIS[r.jenis], r.oleh, tglJam(r.pada)].filter(Boolean).join(' · ')),
        el('div', { class: 'ubahan' }, r.perubahan.map((u) => (baru ? el('p', {}, `${JENIS[r.jenis]} ditambahkan`) : foto(u) ? el('p', {}, u.sebelum ? 'Foto patokan diganti' : 'Foto patokan ditambahkan')
          : el('p', {}, `${u.nama}: `, el('s', {}, nilai(u.sebelum)), ' menjadi ', el('b', {}, nilai(u.sesudah))))),
        baru ? null : timpa.map((u) => el('p', { class: 'timpa' }, foto(u) ? 'Foto patokan sudah diganti lagi. Kalau dikembalikan, foto lama yang dipakai.' : `${u.nama} sekarang ${nilai(u.sekarang)}. Kalau dikembalikan, jadi ${nilai(u.sebelum)}.`))),
        !beda.length ? el('p', { class: 'samar' }, baru ? 'Sudah dibatalkan' : 'Isinya sudah kembali')
          : el('button', { type: 'button', class: 'tombol kecil', 'aria-label': `${kata} ubahan ${r.judul}, ${tglJam(r.pada)}`, on: { click: async (e) => { if (await simpan(e.currentTarget, () => rpc('cb_riwayat_kembalikan', { p_id: r.id }), baru ? 'Sudah dibatalkan' : 'Sudah dikembalikan')) gambarRiwayat(); } } }, kata));
    };
    ganti($('#isi'), el('h1', {}, 'Riwayat'), daftar.length ? el('ul', { class: 'daftar-cek' }, daftar.map(baris))
      : kosongGambar('kosong', 'Belum ada ubahan', 'Salah simpan nanti bisa dikembalikan dari sini.'));
  }

  // ---------- atur tas ----------
  async function gambarAtur() {
    const semua = await rest('cb_tas?select=*,cb_barang(id,arsip)&order=urut,nama');
    const u = await tandatangan(semua.map((t) => t.foto_patokan));
    const aktif = semua.filter((t) => !t.arsip), arsip = semua.filter((t) => t.arsip);
    const nama = el('input', { maxlength: 60, required: true, placeholder: 'Misalnya: Tas iPad 1' }), tempat = el('input', { maxlength: 80, placeholder: 'Misalnya: rak belakang' });
    const kartu = (t) => el('li', {}, el('a', { class: 'kartu-tas', href: `#atur/${t.id}` },
      t.foto_patokan && u(t.foto_patokan) ? el('img', { class: 'mini', src: u(t.foto_patokan), alt: '' }) : el('span', { class: 'mini tanpa-foto', 'aria-hidden': 'true' }, ikon('kamera')),
      el('span', { class: 'tas-nama' }, t.nama), el('span', { class: 'samar' }, [t.tempat, `${t.cb_barang.filter((b) => !b.arsip).length} barang`, t.foto_patokan ? '' : 'belum ada foto'].filter(Boolean).join(' · ')),
      el('span', { class: 'panah', 'aria-hidden': 'true' }, ikon('kanan'))));
    ganti($('#isi'), 
      bantu(el('h1', {}, 'Atur tas'), 'Satu tas = satu kelompok barang yang dicek bersama, boleh juga kotak atau rak. Isi barangnya, lalu ambil satu foto patokan saat isinya lengkap. Foto cek kru dibandingkan dengan foto itu.', C.gambar?.atur, !aktif.length),
      aktif.length ? el('ul', { class: 'daftar-tas' }, aktif.map(kartu)) : el('p', { class: 'kosong-teks' }, 'Belum ada tas'),
      aturUrutan('tas', [...aktif], gambarAtur),
      el('form', { class: 'kartu form-tambah', on: { submit: async (e) => { e.preventDefault(); await simpan(e.submitter, async () => { const [t] = await rest('cb_tas', 'POST', { nama: nama.value.trim(), tempat: tempat.value.trim(), urut: Math.max(0, ...semua.map((x) => x.urut)) + 1 }); location.hash = `#atur/${t.id}`; }); } } },
        el('h2', {}, 'Tambah tas'), el('label', {}, 'Nama tas / kotak / tempat', nama), el('label', {}, 'Disimpan di mana (boleh kosong)', tempat), el('button', { class: 'tombol utama' }, 'Tambah tas')),
      arsip.length ? el('details', { class: 'arsip' }, el('summary', {}, `Tas yang diarsipkan (${arsip.length})`), el('ul', { class: 'daftar-tas' }, arsip.map(kartu))) : null);
  }
  async function simpan(tombol, fn, pesan = 'Tersimpan') {
    if (tombol) { if (tombol.disabled) return; tombol.disabled = true; }
    try { await fn(); kabar(pesan, 'ok'); bunyi(880); return true; }
    catch (e) { kabar(e.message, 'gagal'); getar([15, 60, 15]); return false; }
    finally { if (tombol?.isConnected) tombol.disabled = false; }
  }
  async function gambarTas(id) {
    const [[t], semuaTas] = await Promise.all([rest(`cb_tas?id=eq.${encodeURIComponent(id)}&select=*,cb_barang(*)`), rest('cb_tas?arsip=eq.false&select=id,nama&order=urut,nama')]);
    if (!t) { location.hash = '#atur'; return; }
    const u = await tandatangan([t.foto_patokan]);
    const barang = t.cb_barang.sort((a, b) => a.urut - b.urut || a.nama.localeCompare(b.nama));
    const f = { nama: el('input', { maxlength: 60, required: true, value: t.nama }), tempat: el('input', { maxlength: 80, value: t.tempat }) };
    const baris = (b) => {
      const n = el('input', { maxlength: 80, required: true, value: b.nama, 'aria-label': 'Nama barang' }), j = el('input', { type: 'number', min: 1, max: 999, required: true, value: b.jumlah, inputmode: 'numeric', 'aria-label': 'Jumlah' }), c = el('input', { maxlength: 200, value: b.catatan, placeholder: 'Catatan (boleh kosong)', 'aria-label': 'Catatan barang' });
      const s = el('input', { maxlength: 12, value: b.satuan, placeholder: 'pcs', autocapitalize: 'none' }), di = el('select', {}, semuaTas.map((x) => el('option', { value: x.id, selected: x.id === t.id }, x.nama)));
      const kepala = el('summary', {}), tulisKepala = () => ganti(kepala, el('span', { class: 'atur-nama' }, n.value.trim(), c.value.trim() ? el('small', { class: 'samar' }, c.value.trim()) : null), el('b', { class: 'atur-jumlah' }, `× ${j.value} ${s.value.trim()}`.trim()), ikon('kanan'));
      tulisKepala();
      return el('li', { class: `atur-barang ${b.arsip ? 'diarsip' : ''}` }, el('details', {}, kepala,
        el('form', { on: { submit: async (e) => { e.preventDefault(); const pindah = !t.arsip && di.value !== t.id; if (await simpan(e.submitter, () => rest(`cb_barang?id=eq.${b.id}`, 'PATCH', { nama: n.value.trim(), jumlah: Number(j.value), satuan: s.value.trim(), catatan: c.value.trim(), ...(pindah ? { tas_id: di.value } : {}) }), pindah ? `Dipindah ke ${di.selectedOptions[0].textContent}` : 'Tersimpan')) { if (pindah) gambarTas(id); else tulisKepala(); } } } },
          el('label', { class: 'label-kecil penuh' }, 'Nama barang', n), el('label', { class: 'label-kecil' }, 'Jumlah', j), el('label', { class: 'label-kecil' }, 'Satuan', s), el('label', { class: 'label-kecil penuh' }, 'Catatan', c), !t.arsip && semuaTas.length > 1 ? el('label', { class: 'label-kecil penuh' }, 'Ada di tas', di) : null,
          el('div', { class: 'baris-tombol penuh' }, el('button', { class: 'tombol kecil' }, 'Simpan'),
            el('button', { type: 'button', class: 'tombol kecil teks', on: { click: async (e) => { if (await simpan(e.currentTarget, () => rest(`cb_barang?id=eq.${b.id}`, 'PATCH', { arsip: !b.arsip }), b.arsip ? 'Dikembalikan' : 'Diarsipkan')) gambarTas(id); } } }, b.arsip ? 'Kembalikan' : 'Arsipkan')))));
    };
    const bn = el('input', { maxlength: 80, required: true, placeholder: 'Nama barang' }), bj = el('input', { type: 'number', min: 1, max: 999, value: 1, required: true, inputmode: 'numeric', 'aria-label': 'Jumlah' }), bc = el('input', { maxlength: 200, placeholder: 'Catatan (boleh kosong)', 'aria-label': 'Catatan' }), bs = el('input', { maxlength: 12, placeholder: 'pcs', autocapitalize: 'none' });
    const ambilPatokan = async (kamera, tombol) => simpan(tombol, async () => {
      let file; try { file = await ambilFoto({ kamera }); } catch { return; }
      const blob = await kecilkan(file), path = `patokan/${t.id}-${Date.now()}.jpg`;
      await unggah(path, blob); await rest(`cb_tas?id=eq.${t.id}`, 'PATCH', { foto_patokan: path }); gambarTas(id);
    }, 'Foto patokan tersimpan');
    ganti($('#isi'), 
      el('div', { class: 'kepala-cek' }, el('a', { class: 'kembali', href: '#atur', 'aria-label': 'Kembali ke daftar tas' }, ikon('kiri')), el('h1', {}, t.nama)),
      el('form', { class: 'kartu', on: { submit: async (e) => { e.preventDefault(); await simpan(e.submitter, () => rest(`cb_tas?id=eq.${t.id}`, 'PATCH', { nama: f.nama.value.trim(), tempat: f.tempat.value.trim() })); } } },
        el('label', {}, 'Nama', f.nama), el('label', {}, 'Disimpan di mana', f.tempat), el('button', { class: 'tombol' }, 'Simpan nama')),
      el('section', { class: 'kartu' }, bantu(el('h2', {}, 'Foto patokan'), 'Foto isi tas saat lengkap dan tersusun rapi. Foto cek kru ditaruh di sampingnya di Ringkasan.', C.gambar?.patokan),
        t.foto_patokan && u(t.foto_patokan) ? el('button', { type: 'button', class: 'foto-btn besar', on: { click: () => perbesar(u(t.foto_patokan), 'Foto patokan') } }, el('img', { src: u(t.foto_patokan), alt: `Foto patokan ${t.nama}` })) : el('div', { class: 'foto-kosong pendek' }, 'Belum ada foto'),
        el('div', { class: 'baris-tombol' }, el('button', { type: 'button', class: 'tombol utama', on: { click: (e) => ambilPatokan(true, e.currentTarget) } }, ikon('kamera'), 'Ambil foto'), el('button', { type: 'button', class: 'tombol', on: { click: (e) => ambilPatokan(false, e.currentTarget) } }, 'Pilih dari galeri'))),
      el('section', { class: 'kartu' }, el('h2', {}, `Barang di ${t.nama}`),
        el('ul', { class: 'daftar-atur' }, barang.filter((b) => !b.arsip).map(baris)),
        aturUrutan('barang', barang.filter((b) => !b.arsip), () => gambarTas(id)),
        el('form', { class: 'tambah-barang', on: { submit: async (e) => { e.preventDefault(); if (await simpan(e.submitter, () => rest('cb_barang', 'POST', { tas_id: t.id, nama: bn.value.trim(), jumlah: Number(bj.value), satuan: bs.value.trim(), catatan: bc.value.trim(), urut: Math.max(0, ...barang.map((x) => x.urut)) + 1 }), 'Barang ditambahkan')) gambarTas(id); } } },
          el('h3', { class: 'penuh' }, 'Tambah barang'), el('label', { class: 'label-kecil penuh' }, 'Nama barang', bn), el('label', { class: 'label-kecil' }, 'Jumlah', bj), el('label', { class: 'label-kecil' }, 'Satuan', bs), el('label', { class: 'label-kecil penuh' }, 'Catatan', bc), el('button', { class: 'tombol utama penuh' }, 'Tambah barang')),
        barang.some((b) => b.arsip) ? el('details', { class: 'arsip' }, el('summary', {}, `Barang diarsipkan (${barang.filter((b) => b.arsip).length})`), el('ul', { class: 'daftar-atur' }, barang.filter((b) => b.arsip).map(baris))) : null),
      el('div', { class: 'baris-tombol' }, el('button', { type: 'button', class: 'tombol teks', on: { click: async (e) => { if (!t.arsip && !confirm(`Arsipkan ${t.nama}? Riwayat cek tetap tersimpan dan bisa dikembalikan.`)) return; if (await simpan(e.currentTarget, () => rest(`cb_tas?id=eq.${t.id}`, 'PATCH', { arsip: !t.arsip }), t.arsip ? 'Dikembalikan' : 'Diarsipkan')) location.hash = '#atur'; } } }, t.arsip ? 'Kembalikan tas ini' : 'Arsipkan tas ini')));
  }

  // ---------- jadwal ----------
  async function gambarJadwal() {
    const [j, [setel]] = await Promise.all([rest('cb_jadwal?select=*&order=urut,nama'), rest('cb_setelan?select=*')]);
    const nyala = el('input', { type: 'checkbox', checked: setel.nyala }), pesan = el('input', { maxlength: 120, value: setel.pesan });
    const sakelar = el('form', { class: 'kartu', on: { submit: async (e) => { e.preventDefault(); await simpan(e.submitter, () => rpc('cb_setelan_simpan', { p_nyala: nyala.checked, p_pesan: pesan.value.trim() }), nyala.checked ? 'Cek Barang dipakai' : 'Cek Barang dimatikan'); } } },
      el('label', { class: 'centang' }, nyala, 'Cek Barang dipakai'), el('label', {}, 'Tulisan untuk kru saat dimatikan', pesan), el('button', { class: 'tombol kecil' }, 'Simpan'));
    const baris = (x) => {
      const n = el('input', { maxlength: 40, required: true, value: x.nama, 'aria-label': 'Nama jadwal' });
      const h = el('input', { type: 'checkbox', checked: x.harian }), a = el('input', { type: 'checkbox', checked: x.aktif });
      return el('li', { class: 'kartu' }, el('form', { on: { submit: async (e) => { e.preventDefault(); await simpan(e.submitter, () => rest(`cb_jadwal?id=eq.${x.id}`, 'PATCH', { nama: n.value.trim(), harian: h.checked, aktif: a.checked })); } } },
        n, el('label', { class: 'centang' }, h, 'Wajib setiap hari'), el('label', { class: 'centang' }, a, 'Dipakai'), el('button', { class: 'tombol kecil' }, 'Simpan')));
    };
    const n = el('input', { maxlength: 40, required: true, placeholder: 'Misalnya: Sebelum berangkat' });
    ganti($('#isi'), bantu(el('h1', {}, 'Jadwal cek'), KENARI ? '"Wajib setiap hari" mati = hanya wajib di hari yang ada acaranya.' : 'Jadwal yang wajib setiap hari muncul di "Belum dicek" kalau terlewat.', C.gambar?.jadwal),
      el('ul', { class: 'daftar-jadwal' }, j.map(baris)),
      aturUrutan('jadwal', [...j], gambarJadwal),
      el('form', { class: 'kartu form-tambah', on: { submit: async (e) => { e.preventDefault(); if (await simpan(e.submitter, () => rest('cb_jadwal', 'POST', { nama: n.value.trim(), harian: !KENARI, urut: Math.max(0, ...j.map((x) => x.urut)) + 1 }), 'Jadwal ditambahkan')) gambarJadwal(); } } },
        el('h2', {}, 'Tambah jadwal'), el('label', {}, 'Nama jadwal', n), el('button', { class: 'tombol utama' }, 'Tambah jadwal')), sakelar);
  }

  // ---------- kode kru (Dua Kenari) ----------
  async function gambarKru2() {
    const k = await rest('cb_kru?select=id,nama,aktif,dibuat&order=dibuat');
    const n = el('input', { maxlength: 40, required: true, placeholder: 'Nama panggilan kru' });
    const hasil = el('div', { 'aria-live': 'polite' });
    const link = new URL('./', location.href).href;
    ganti($('#isi'), bantu(el('h1', {}, 'Kode kru'), 'Satu kode untuk satu orang, dan kode hanya tampil sekali. Kalau kru keluar, tekan Cabut.', C.gambar?.kode),
      hasil,
      k.length ? el('ul', { class: 'daftar-belum' }, k.map((x) => el('li', {}, el('b', {}, x.nama), el('span', { class: 'samar' }, x.aktif ? 'aktif' : 'dicabut'),
        el('button', { type: 'button', class: 'tombol kecil teks', on: { click: async (e) => { if (x.aktif && !confirm(`Cabut kode ${x.nama}? HP-nya tidak bisa mengirim cek lagi.`)) return; if (await simpan(e.currentTarget, () => rest(`cb_kru?id=eq.${x.id}`, 'PATCH', { aktif: !x.aktif }))) gambarKru2(); } } }, x.aktif ? 'Cabut' : 'Aktifkan')))) : el('p', { class: 'kosong-teks' }, 'Belum ada kru.'),
      el('form', { class: 'kartu form-tambah', on: { submit: async (e) => { e.preventDefault(); let kode; if (await simpan(e.submitter, async () => { kode = await rpc('cb_kru_baru', { p_nama: n.value.trim() }); }, 'Kode dibuat')) {
        const pesan = `Cek Barang Dua Kenari\nBuka: ${link}\nKode kru: ${kode}`;
        ganti(hasil, el('div', { class: 'kartu kode-baru' }, el('p', {}, `Kode untuk ${n.value.trim()}:`), el('p', { class: 'kode' }, kode), el('p', { class: 'samar' }, 'Kirim sekarang. Kode ini tidak bisa dilihat lagi.'),
          el('div', { class: 'baris-tombol' }, el('button', { type: 'button', class: 'tombol utama', on: { click: () => navigator.clipboard?.writeText(pesan).then(() => kabar('Disalin', 'ok')) } }, 'Salin pesan'),
            el('a', { class: 'tombol', href: `https://wa.me/?text=${encodeURIComponent(pesan)}`, target: '_blank', rel: 'noopener' }, 'Kirim lewat WhatsApp'))));
        n.value = ''; setTimeout(() => gambarKru2().then(() => $('#isi').insertBefore(hasil, $('#isi').children[2])), 0);
      } } } }, el('h2', {}, 'Tambah kru'), el('label', {}, 'Nama', n), el('button', { class: 'tombol utama' }, 'Buat kode')));
  }

  // ---------- mulai ----------
  if (!C.url) { const i = $('#isi'); if (i) i.textContent = 'Supabase belum disambungkan.'; return; }
  (document.body.dataset.halaman === 'pemilik' ? mulaiPemilik : mulaiKru)().catch((e) => kabar(e.message, 'gagal'));
  if ('serviceWorker' in navigator && C.sw) navigator.serviceWorker.register(C.sw).catch(() => {});
})();
