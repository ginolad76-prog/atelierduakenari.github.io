// Siaran Channel Koi (pemilik saja): perpustakaan lagu per station, siarkan ke website Koi/Kolam, kembalikan ke daftar bawaan.
// Login = sesi dasbor pemilik (dk-owner-sesi). Izin sebenarnya diputuskan SQL channel__pemilik (akun Koi berperan pemilik).
import { rpc, r2, urlFile, contoh, GalatChannel } from '../channel/klien.js';
import { tokenPemilik } from '../bersama/api.js';
import { Turntable } from '../bersama/vinyl.js';
import { Pemutar, sesiMedia } from '../bersama/audio.js';

const C = window.UNDANGAN_CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
const STATION = { koi: 'Beranda Koi', kolam: 'Kolam Koi' };
let token, tab = 'koi', lib = { koi: [], kolam: [] }, now = {};
let kini = null; // { st, track, ke: { koi: trackId, kolam: trackId } }
const pemutar = new Pemutar('saku');
const tt = new Turntable($('#tt'), { style: 'acara', onToggle: () => $('#putar').click() });
const id = () => crypto.randomUUID();

function gagal(judul, pesan) { $('#siaran').hidden = true; $('#gagal').hidden = false; $('#gagal-judul').textContent = judul; $('#gagal-pesan').textContent = pesan; }
const status = (t, el = '#status') => { $(el).textContent = t; };
const dicentang = (sel) => [...document.querySelectorAll(`${sel} input:checked`)].map((i) => i.value);
const namaLagu = (file) => { const d = file.replace(/\.[^.]+$/, '').trim(); const [a, ...t] = d.split(' - '); return t.length ? { artist: a.trim(), title: t.join(' - ').trim() } : { artist: '', title: d }; };
const sama = (a, b) => a.title.toLowerCase() === b.title.toLowerCase() && (a.artist || '').toLowerCase() === (b.artist || '').toLowerCase() && Math.abs(a.duration_ms - b.duration_ms) < 1500;
const perintah = (stations, op, track = null, offset = 0) => rpc('channel_command', { p_stations: stations, p_cmd_id: id(), p_op: op, p_track: track, p_offset_ms: Math.round(offset) }, token);

// ---------- data ----------
async function muat() {
  for (const st of Object.keys(STATION)) {
    const j = await rpc('channel_library', { p_station: st }, token);
    lib[st] = j.tracks; now[st] = j;
  }
  const n = Object.keys(STATION).map((st) => `${now[st].listeners} di ${STATION[st]}`).join(' · ');
  $('#pendengar').textContent = `Pendengar sekarang: ${n}`;
  gambarDaftar();
}
function gambarDaftar() {
  const ol = $('#daftar'); ol.replaceChildren();
  if (!lib[tab].length) { ol.append(Object.assign(document.createElement('li'), { className: 'kosong', textContent: 'Belum ada lagu. Tambahkan di bawah.' })); return; }
  for (const t of lib[tab]) {
    const li = document.createElement('li');
    li.classList.toggle('aktif', kini?.ke[tab] === t.id); li.classList.toggle('sembunyi', t.hidden);
    const main = Object.assign(document.createElement('button'), { type: 'button', className: 'main', textContent: '▶' });
    main.setAttribute('aria-label', `Siarkan ${t.title}`); main.disabled = t.hidden;
    main.addEventListener('click', () => siarkan(tab, t));
    const nama = document.createElement('div'); nama.className = 'nama';
    const b = document.createElement('b'); b.textContent = t.title;
    const sm = document.createElement('small'); sm.textContent = [t.artist, t.hidden ? 'disembunyikan' : ''].filter(Boolean).join(' · ') || '\u00a0';
    nama.append(b, sm);
    const sembunyi = Object.assign(document.createElement('button'), { type: 'button', textContent: t.hidden ? 'Tampilkan' : 'Sembunyikan' });
    sembunyi.addEventListener('click', async () => { sembunyi.disabled = true; try { await rpc('channel_track_set', { p_id: t.id, p_title: null, p_artist: null, p_hidden: !t.hidden, p_position: null }, token); await muat(); } catch (e) { status(e.message); sembunyi.disabled = false; } });
    li.append(main, nama, sembunyi); ol.append(li);
  }
}

// ---------- siaran ----------
async function siarkan(st, t) {
  const tujuan = dicentang('.dek .ke');
  if (!tujuan.length) return status('Centang dulu website tujuan siaran.');
  status('Memulai siaran…'); kunci(true);
  const ke = {}, lewat = [];
  for (const s of tujuan) { const m = s === st ? t : lib[s].find((x) => !x.hidden && sama(x, t)); if (m) ke[s] = m.id; else lewat.push(STATION[s]); }
  try {
    for (const [s, tid] of Object.entries(ke)) await perintah([s], 'putar', tid, 0);
    const { [t.r2_key]: url } = await urlFile(st, [t.r2_key]);
    kini = { st, track: t, ke };
    await pemutar.putar({ kunci: t.id, url, offsetMs: 0 });
    tampilKini();
    status(lewat.length ? `Disiarkan. ${lewat.join(' & ')} dilewati karena lagu ini belum ada di perpustakaannya.` : 'Sedang disiarkan.');
  } catch (e) { status(e.message || 'Siaran belum mulai. Coba lagi.'); }
  kunci(false);
}
function tampilKini() {
  const t = kini?.track, main = !!t && pemutar.sedangMain();
  $('#mode').textContent = t ? `Siaran ke ${Object.keys(kini.ke).map((s) => STATION[s]).join(' & ')}` : 'Daftar lagu Koi sedang diputar bergiliran';
  $('#judul').textContent = t ? t.title : (now[tab]?.now?.track?.title || 'Belum ada lagu');
  $('#artis').textContent = t ? (t.artist || '\u00a0') : (now[tab]?.now?.track?.artist || '\u00a0');
  $('#putar').textContent = !t ? 'Mulai siaran' : main ? 'Jeda' : 'Lanjutkan';
  $('#berikut').disabled = !t; $('#selesai').disabled = !t; $('#putar').disabled = !lib[tab].some((x) => !x.hidden) && !t;
  tt.setPlaying(main); if (main && tt.armState === 'rest') tt.turunkan(); if (!t) tt.angkat(); tt.setLabel({ title: 'Koi', sub: t ? 'Siaran' : '33⅓' });
  if (t) sesiMedia({ title: t.title, artist: t.artist, album: 'Siaran Channel Koi', onPlay: () => $('#putar').click(), onPause: () => $('#putar').click(), onNext: () => berikut() });
  gambarDaftar();
}
function kunci(on) { for (const b of ['#putar', '#berikut', '#selesai']) $(b).disabled = on || (b !== '#putar' && !kini); }
async function berikut() {
  if (!kini) return;
  const daftar = lib[kini.st].filter((x) => !x.hidden);
  if (!daftar.length) return;
  const i = daftar.findIndex((x) => x.id === kini.track.id);
  await siarkan(kini.st, daftar[(i + 1) % daftar.length]);
}
pemutar.onended = () => berikut();
$('#putar').addEventListener('click', async () => {
  if (!kini) { const t = lib[tab].find((x) => !x.hidden); if (t) await siarkan(tab, t); return; }
  kunci(true);
  try {
    if (pemutar.sedangMain()) { pemutar.jeda(); await perintah(Object.keys(kini.ke), 'jeda', null, pemutar.posisiMs()); status('Siaran dijeda. Pendengar ikut berhenti.'); }
    else { await pemutar.lanjut(); await perintah(Object.keys(kini.ke), 'lanjut'); status('Sedang disiarkan.'); }
  } catch (e) { status(e.message); }
  kunci(false); tampilKini();
});
$('#berikut').addEventListener('click', () => berikut());
$('#selesai').addEventListener('click', async () => {
  kunci(true);
  try { await perintah(Object.keys(kini?.ke || STATION), 'selesai'); pemutar.jeda(); kini = null; status('Siaran selesai. Website kembali memutar daftar bawaan.'); await muat(); }
  catch (e) { status(e.message); }
  kunci(false); tampilKini();
});
// Detak: selama halaman ini terbuka dan siaran jalan. HP mati/diam > 2 menit → website otomatis kembali ke daftar bawaan.
setInterval(() => { if (kini && pemutar.sedangMain()) perintah(Object.keys(kini.ke), 'detak').catch(() => {}); }, 60e3);
setInterval(() => { const t = kini?.track; if (t) $('#garis').style.transform = `scaleX(${Math.min(1, pemutar.posisiMs() / t.duration_ms)})`; }, 250);
setInterval(() => { if (document.visibilityState === 'visible') muat().then(tampilKini).catch(() => {}); }, 30e3);

for (const b of document.querySelectorAll('.tab button')) b.addEventListener('click', () => {
  tab = b.dataset.st; for (const x of document.querySelectorAll('.tab button')) x.setAttribute('aria-selected', String(x === b)); tampilKini();
});

// ---------- tambah lagu ----------
const durasi = (blob) => new Promise((ok, no) => {
  const a = new Audio(), u = URL.createObjectURL(blob);
  a.preload = 'metadata'; a.onloadedmetadata = () => { URL.revokeObjectURL(u); ok(Math.round(a.duration * 1000)); }; a.onerror = () => { URL.revokeObjectURL(u); no(new Error('File lagu tidak bisa dibaca.')); };
  a.src = u;
});
async function tambah(blob, namaFile) {
  const hak = $('#hak').value, tujuan = dicentang('#tujuan-unggah');
  if (!hak) throw new GalatChannel('Pilih dulu hak lagunya.');
  if (!tujuan.length) throw new GalatChannel('Centang dulu website tujuan.');
  const ext = /\.m4a$/i.test(namaFile) ? 'm4a' : 'mp3', mime = ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
  if (blob.size > 30e6) throw new GalatChannel(`${namaFile}: lebih dari 30 MB.`);
  const ms = await durasi(blob), nm = namaLagu(namaFile);
  for (const st of tujuan) {
    const s = await r2({ op: 'unggah', station: st, ext, size: blob.size }, token);
    if (s.url) { const r = await fetch(s.url, { method: 'PUT', headers: s.headers, body: blob }).catch(() => null); if (!r?.ok) throw new GalatChannel('Unggah putus. Periksa koneksi lalu coba lagi.'); }
    await rpc('channel_track_add', { p_station: st, p_r2_key: s.key, p_r2_key_hemat: null, p_cover_key: null, p_title: nm.title.slice(0, 120), p_artist: nm.artist.slice(0, 120), p_duration_ms: ms, p_mime: mime, p_bytes: blob.size, p_rights: hak }, token);
  }
}
$('#file').addEventListener('change', async (e) => {
  const files = [...e.target.files].filter((f) => /\.(mp3|m4a)$/i.test(f.name)); e.target.value = '';
  let n = 0;
  for (const f of files) {
    status(`Mengunggah ${n + 1} dari ${files.length}: ${f.name}`, '#unggah-status');
    try { await tambah(f, f.name); n++; } catch (err) { status(err.message, '#unggah-status'); return; }
  }
  status(`${n} lagu masuk perpustakaan Channel.`, '#unggah-status'); await muat(); tampilKini();
});

// Piringan Pribadi → Channel: salin file dari rak pribadi (folder pribadi/<id>/) ke folder channel/.
const dariB64 = (t) => { try { return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))); } catch { return t; } };
async function r2Pribadi(body) {
  if (contoh) return body.op === 'list' ? { files: [{ file: 'RHVhIEtvaSAtIExhZ3UgUHJpYmFkaQ.mp3' }] } : { urls: Object.fromEntries(body.files.map((f) => [f, '../contoh/lagu-contoh.mp3'])) };
  const r = await fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'pribadi', ...body }) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r?.ok) throw new GalatChannel('Piringan Pribadi belum bisa dibuka. Coba lagi.');
  return j;
}
$('#dari-pribadi').addEventListener('click', async () => {
  const ol = $('#daftar-pribadi'); ol.replaceChildren(Object.assign(document.createElement('li'), { className: 'kosong', textContent: 'Memuat rak pribadi…' }));
  $('#lembar').showModal();
  try {
    const { files } = await r2Pribadi({ op: 'list' });
    const lagu = files.filter((f) => /\.(mp3|m4a)$/i.test(f.file)).map((f) => ({ file: f.file, nama: dariB64(f.file.replace(/\.[^.]+$/, '')) + f.file.slice(f.file.lastIndexOf('.')) }));
    ol.replaceChildren();
    if (!lagu.length) ol.append(Object.assign(document.createElement('li'), { className: 'kosong', textContent: 'Rak pribadi masih kosong.' }));
    for (const l of lagu) {
      const li = document.createElement('li'), nama = document.createElement('div'), b = document.createElement('b');
      nama.className = 'nama'; b.textContent = l.nama.replace(/\.[^.]+$/, ''); nama.append(b);
      const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Masukkan' });
      btn.addEventListener('click', async () => {
        btn.disabled = true; btn.textContent = 'Menyalin…';
        try {
          const { urls } = await r2Pribadi({ op: 'get', files: [l.file] });
          const blob = await (await fetch(urls[l.file])).blob();
          await tambah(blob, l.nama); btn.textContent = 'Sudah masuk'; await muat(); tampilKini();
        } catch (e) { btn.disabled = false; btn.textContent = 'Masukkan'; status(e.message, '#unggah-status'); }
      });
      li.append(document.createElement('span'), nama, btn); ol.append(li);
    }
  } catch (e) { ol.replaceChildren(Object.assign(document.createElement('li'), { className: 'kosong', textContent: e.message })); }
});

// ---------- mulai ----------
(async () => {
  token = await tokenPemilik();
  if (!token) return gagal('Masuk dulu', 'Halaman siaran hanya untuk pemilik. Masuk di dasbor pemilik, lalu buka halaman ini lagi.');
  try { await muat(); }
  catch (e) { return gagal('Belum bisa dibuka', /pemilik/i.test(e.message) ? 'Akun ini bukan akun pemilik Koi.' : e.message); }
  $('#siaran').hidden = false; $('#siaran').removeAttribute('aria-busy'); tampilKini();
})();
