// Siaran Channel Koi (pemilik saja): perpustakaan lagu per station, siarkan ke website Koi/Kolam, kembalikan ke daftar bawaan.
// Login = sesi dasbor pemilik (dk-owner-sesi). Izin sebenarnya diputuskan SQL channel__pemilik (akun Koi berperan pemilik).
import { rpc, r2, urlFile, contoh, GalatChannel } from '../channel/klien.js';
import { tokenPemilik } from '../bersama/api.js';
import { Turntable } from '../bersama/vinyl.js';
import { Pemutar, sesiMedia } from '../bersama/audio.js';
import * as A from '../bersama/album.js';
import { Antrean } from '../bersama/antrean.js';

const C = window.UNDANGAN_CONFIG || {};
const $ = (s, el = document) => el.querySelector(s);
// Satu daftar lagu untuk beranda Koi + Kolam (keputusan pemilik 23 Des: "Kolam pakai lagu yang sama dengan beranda aja").
// Station 'kolam' tetap ada di database (tidak dihapus), tapi tidak diisi dari sini.
const STATION = { koi: 'Website Koi' };
const tab = 'koi';
let token, lib = { koi: [] }, now = {};
let kini = null; // { st, track, ke: { koi: trackId } }
const SUKA = 'suka';
let meta = A.normal(null), grup = null, cari = '', menyusun = false, lihatAlbum = false, diatur = null; // album & suka: siaran.json di folder pribadi pemilik
const q = new Antrean({ acak: localStorage.getItem('siaran-acak') === '1' });
const pemutar = new Pemutar('saku');
const tt = new Turntable($('#tt'), { style: 'acara', onToggle: () => $('#putar').click() });
const id = () => crypto.randomUUID();

function gagal(judul, pesan) { $('#siaran').hidden = true; $('#gagal').hidden = false; $('#gagal-judul').textContent = judul; $('#gagal-pesan').textContent = pesan; }
const status = (t, el = '#status') => { $(el).textContent = t; };
const namaLagu = (file) => { const d = file.replace(/\.[^.]+$/, '').trim(); const [a, ...t] = d.split(' - '); return t.length ? { artist: a.trim(), title: t.join(' - ').trim() } : { artist: '', title: d }; };
// Token diambil ulang setiap panggilan: sesi login habis ±1 jam, tokenPemilik() memperpanjangnya otomatis.
const segar = async () => (token = (await tokenPemilik()) || token);
const perintah = async (stations, op, track = null, offset = 0) => rpc('channel_command', { p_stations: stations, p_cmd_id: id(), p_op: op, p_track: track, p_offset_ms: Math.round(offset) }, await segar());

// ---------- data ----------
async function muat() {
  for (const st of Object.keys(STATION)) {
    const j = await rpc('channel_library', { p_station: st }, await segar());
    lib[st] = j.tracks; now[st] = j;
  }
  $('#pendengar').textContent = `Pendengar sekarang: ${now.koi.listeners} orang`;
  gambarDaftar(); isiAntrean();
}
const laguId = (i) => lib[tab].find((t) => t.id === i);
const tampil = () => lib[tab].filter((t) => !t.hidden);
const isiAlbum = (i) => (i === SUKA ? meta.suka : A.album(meta, i)?.lagu || []).map(laguId).filter(Boolean);
const daftarKini = () => (grup ? isiAlbum(grup) : lib[tab]);
const el = (tag, isi = {}, ...anak) => { const e = Object.assign(document.createElement(tag), isi); e.append(...anak); return e; };
const tombol = (textContent, label, klik, isi = {}) => { const b = el('button', { type: 'button', textContent, ...isi }); if (label) b.setAttribute('aria-label', label); b.addEventListener('click', klik); return b; };
const namaBlok = (judul, kecil) => el('div', { className: 'nama' }, el('b', { textContent: judul }), el('small', { textContent: kecil || '\u00a0' }));

function gambarDaftar() {
  if (grup && grup !== SUKA && !A.album(meta, grup)) grup = null;
  const kartu = lihatAlbum && !grup, a = grup && A.album(meta, grup);
  for (const b of document.querySelectorAll('.tab button')) b.setAttribute('aria-selected', String((b.dataset.lihat === 'album') === lihatAlbum));
  $('#album-kepala').hidden = !grup; $('#kartu-album').hidden = !kartu; $('#daftar').hidden = kartu; $('#cari').hidden = kartu; $('#susun').hidden = kartu || grup === SUKA;
  $('#catatan-daftar').hidden = lihatAlbum;
  $('#susun').textContent = menyusun ? 'Selesai mengatur' : 'Atur urutan'; $('#susun').setAttribute('aria-pressed', String(menyusun));
  if (kartu) {
    const buat = (i, nama) => { const n = isiAlbum(i).length; return el('li', {}, el('button', { type: 'button', onclick: () => { grup = i; menyusun = false; gambarDaftar(); } }, el('b', { textContent: nama }), el('small', { textContent: `${n} lagu` }))); };
    $('#kartu-album').replaceChildren(el('li', { className: 'baru' }, el('button', { type: 'button', onclick: () => bukaAlbum() }, el('b', { textContent: '+ Album baru' }), el('small', { textContent: 'Misalnya Pagi, Sore, Hujan' }))), buat(SUKA, 'Lagu Disukai'), ...meta.rak.map((r) => buat(r.id, r.nama)));
    return;
  }
  if (grup) {
    const n = isiAlbum(grup).filter((t) => !t.hidden).length;
    $('#album-nama').textContent = a ? a.nama : 'Lagu Disukai'; $('#album-jumlah').textContent = [`${isiAlbum(grup).length} lagu`, a?.catatan].filter(Boolean).join(' · ');
    $('#album-siar').disabled = $('#album-acak').disabled = !n; $('#album-ubah').hidden = $('#album-pilih').hidden = !a;
  }
  const kata = cari.trim().toLowerCase(), semua = daftarKini(), isi = kata ? semua.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(kata)) : semua;
  const ol = $('#daftar'); ol.replaceChildren();
  if (!isi.length) { ol.append(el('li', { className: 'kosong', textContent: kata ? 'Tidak ada lagu yang cocok.' : grup === SUKA ? 'Belum ada. Ketuk ♡ di lagu yang kamu suka.' : grup ? 'Album ini masih kosong. Ketuk "Pilih lagu".' : 'Belum ada lagu. Tambahkan di bawah.' })); return; }
  isi.forEach((t, i) => {
    const li = el('li'); li.dataset.id = t.id;
    li.classList.toggle('aktif', kini?.track.id === t.id); li.classList.toggle('sembunyi', t.hidden);
    const main = tombol('▶', `Siarkan ${t.title}`, () => mulaiDari(daftarKini(), t), { className: 'main', disabled: t.hidden });
    li.append(main, namaBlok(t.title, [t.artist, t.hidden ? 'disembunyikan' : ''].filter(Boolean).join(' · ')));
    const aksi = el('div', { className: 'aksi-baris' });
    if (menyusun && !kata) {
      aksi.append(tombol('↑', `Naikkan ${t.title}`, () => geserUrutan(t, -1), { className: 'main', disabled: !i }), tombol('↓', `Turunkan ${t.title}`, () => geserUrutan(t, 1), { className: 'main', disabled: i === isi.length - 1 }));
      if (a) aksi.append(tombol('×', `Keluarkan ${t.title} dari album`, () => simpan(A.keluarkan(grup, t.id)), { className: 'main' }));
    } else {
      const ya = meta.suka.includes(t.id), h = tombol(ya ? '♥' : '♡', `Suka ${t.title}`, () => simpan(A.suka(t.id, !ya)), { className: 'main hati' }); h.setAttribute('aria-pressed', String(ya));
      aksi.append(h, tombol('⋯', `Atur ${t.title}`, () => bukaLagu(t), { className: 'main' }));
    }
    li.append(aksi); ol.append(li);
  });
}
let menyimpanUrutan = false;
async function geserUrutan(t, arah) {
  const l = [...daftarKini()], i = l.indexOf(t), j = i + arah;
  if (menyimpanUrutan || i < 0 || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]];
  if (grup) simpan(A.susun(grup, l.map((x) => x.id)));
  else { // urutan daftar bawaan website: disimpan di database lewat channel_track_set
    menyimpanUrutan = true; lib[tab] = l; gambarDaftar();
    try { for (const [k, x] of l.entries()) if (x.position !== k) { await ubahLagu(x.id, { p_position: k }); x.position = k; } }
    catch (e) { status(e.message, '#pustaka-status'); await muat().catch(() => {}); }
    menyimpanUrutan = false;
  }
  [...document.querySelectorAll('#daftar li')].find((x) => x.dataset.id === t.id)?.querySelector(`.aksi-baris button:nth-child(${arah < 0 ? 1 : 2}):not(:disabled)`)?.focus();
}
const ubahLagu = async (p_id, isi) => rpc('channel_track_set', { p_id, p_title: null, p_artist: null, p_hidden: null, p_position: null, ...isi }, await segar());

// ---------- album & lagu disukai (siaran.json, folder pribadi pemilik) ----------
const FILE = 'siaran.json';
async function bacaMeta() {
  if (contoh) { try { return A.normal(JSON.parse(localStorage.getItem('siaran-contoh-album'))); } catch { return A.normal(null); } }
  if (!(await r2Pribadi({ op: 'list' })).files.some((f) => f.file === FILE)) return A.normal(null);
  const { urls } = await r2Pribadi({ op: 'get', files: [FILE] });
  const r = await fetch(urls[FILE], { cache: 'no-store' }).catch(() => null), m = r?.ok ? await r.json().catch(() => null) : null;
  if (!m) throw new GalatChannel('Album belum bisa dibaca. Periksa koneksi lalu coba lagi.');
  return A.normal(m);
}
async function tulisMeta(m) {
  const isi = JSON.stringify(m);
  if (contoh) return localStorage.setItem('siaran-contoh-album', isi);
  const s = await r2Pribadi({ op: 'put', name: 'siaran', ext: 'json', size: new Blob([isi]).size });
  const r = await fetch(s.url, { method: 'PUT', headers: { 'Content-Type': s.headers['content-type'] }, body: isi }).catch(() => null);
  if (!r?.ok) throw new GalatChannel('Album belum tersimpan. Periksa koneksi lalu coba lagi.');
}
const simpanMeta = A.penyimpan({ baca: bacaMeta, tulis: tulisMeta, dapat: () => meta, pasang: (m) => { meta = m; gambarDaftar(); }, galat: (e) => status(e.message, '#pustaka-status') });
async function simpan(fn, pesan = '') { const ok = await simpanMeta(fn); if (ok) status(pesan, '#pustaka-status'); return ok; }

let albumDiubah = null;
function bukaAlbum(i = null) {
  const a = i && A.album(meta, i); albumDiubah = a ? i : null;
  $('#album-judul').textContent = a ? 'Ubah album' : 'Album baru'; $('#album-isi-nama').value = a?.nama || ''; $('#album-isi-catatan').value = a?.catatan || '';
  $('#album-hapus').hidden = !a; $('#album-simpan').textContent = a ? 'Simpan' : 'Lanjut pilih lagu'; $('#lembar-album').showModal();
}
$('#form-album').addEventListener('submit', () => {
  const nama = $('#album-isi-nama').value.trim(), catatan = $('#album-isi-catatan').value.trim(); if (!nama) return;
  if (albumDiubah) return void simpan(A.ubah(albumDiubah, { nama, catatan }), 'Album tersimpan.');
  grup = id(); lihatAlbum = true; simpan(A.buat(grup, nama, catatan)); bukaPilih();
});
$('#album-hapus').addEventListener('click', () => { const a = A.album(meta, albumDiubah); if (!a || !confirm(`Hapus album "${a.nama}"? Lagunya tetap ada di perpustakaan.`)) return; $('#lembar-album').close(); grup = null; simpan(A.buang(a.id), 'Album dihapus. Lagunya tetap ada.'); });
const dipilih = new Set();
function bukaPilih() { dipilih.clear(); $('#pilih-cari').value = ''; $('#pilih-judul').textContent = `Pilih lagu untuk ${A.album(meta, grup)?.nama || 'album'}`; gambarPilih(); $('#lembar-pilih').showModal(); }
function calon() { const punya = new Set(A.album(meta, grup)?.lagu), k = $('#pilih-cari').value.trim().toLowerCase(); return lib[tab].filter((t) => !punya.has(t.id) && (!k || `${t.title} ${t.artist}`.toLowerCase().includes(k))); }
function gambarPilih() {
  const l = calon(), semua = l.length > 0 && l.every((t) => dipilih.has(t.id));
  $('#pilih-daftar').replaceChildren(...(l.length ? l.map((t) => el('li', {}, el('label', {}, el('input', { type: 'checkbox', checked: dipilih.has(t.id), onchange: (e) => { if (e.target.checked) dipilih.add(t.id); else dipilih.delete(t.id); hitungPilih(); } }), namaBlok(t.title, t.artist)))) : [el('li', { className: 'kosong', textContent: 'Tidak ada lagu lain.' })]));
  $('#pilih-semua').hidden = !l.length; $('#pilih-semua').textContent = semua ? 'Batal pilih semua' : `Pilih semua (${l.length})`; hitungPilih();
}
function hitungPilih() { $('#pilih-simpan').disabled = !dipilih.size; $('#pilih-simpan').textContent = dipilih.size ? `Masukkan ${dipilih.size} lagu` : 'Masukkan'; }
$('#pilih-cari').addEventListener('input', gambarPilih);
$('#pilih-cari').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
$('#pilih-semua').addEventListener('click', () => { const l = calon(), semua = l.every((t) => dipilih.has(t.id)); for (const t of l) if (semua) dipilih.delete(t.id); else dipilih.add(t.id); gambarPilih(); });
$('#form-pilih').addEventListener('submit', () => { if (dipilih.size) simpan(A.masukkan(grup, lib[tab].filter((t) => dipilih.has(t.id)).map((t) => t.id)), `${dipilih.size} lagu masuk album.`); });

function bukaLagu(t) {
  diatur = t; $('#lagu-judul').value = t.title; $('#lagu-artis').value = t.artist || ''; $('#lagu-album-baru').value = '';
  $('#lagu-sembunyi').textContent = t.hidden ? 'Tampilkan lagi' : 'Sembunyikan dari website';
  $('#lagu-depan').disabled = $('#lagu-antre').disabled = t.hidden;
  $('#lagu-album').replaceChildren(...meta.rak.map((r) => el('label', {}, el('input', { type: 'checkbox', value: r.id, checked: r.lagu.includes(t.id) }), r.nama)));
  $('#lembar-lagu').showModal();
}
$('#form-lagu').addEventListener('submit', async () => {
  const t = diatur, judul = $('#lagu-judul').value.trim(), artis = $('#lagu-artis').value.trim(), langkah = [];
  for (const x of document.querySelectorAll('#lagu-album input')) if (x.checked !== !!A.album(meta, x.value)?.lagu.includes(t.id)) langkah.push(x.checked ? A.masukkan(x.value, [t.id]) : A.keluarkan(x.value, t.id));
  const baru = $('#lagu-album-baru').value.trim(); if (baru) langkah.push(A.buat(id(), baru, '', [t.id]));
  if (langkah.length) simpan((m) => langkah.forEach((f) => f(m)), 'Tersimpan.');
  if ((judul && judul !== t.title) || artis !== (t.artist || '')) try { await ubahLagu(t.id, { p_title: judul, p_artist: artis }); await muat(); status('Tersimpan.', '#pustaka-status'); } catch (e) { status(e.message, '#pustaka-status'); }
});
$('#lagu-sembunyi').addEventListener('click', async () => { const t = diatur; $('#lembar-lagu').close(); try { await ubahLagu(t.id, { p_hidden: !t.hidden }); await muat(); tampilKini(); } catch (e) { status(e.message, '#pustaka-status'); } });
for (const [b, depan] of [['#lagu-depan', true], ['#lagu-antre', false]]) $(b).addEventListener('click', () => {
  $('#lembar-lagu').close(); if (!q.daftar.length) q.mulai(tampil().map((t) => t.id), kini?.track.id || null); q.tambah([diatur.id], depan); isiAntrean();
  status(`${diatur.title} ${depan ? 'disiarkan setelah lagu ini' : 'masuk antrean'}.`, '#pustaka-status');
});
for (const b of document.querySelectorAll('[data-tutup]')) b.addEventListener('click', () => b.closest('dialog').close());

// ---------- antrean ----------
const antreanTampil = () => q.berikutnya(Infinity).map((x, ke) => ({ ...x, ke, t: laguId(x.id) })).filter((x) => x.t && !x.t.hidden).slice(0, 30);
function isiAntrean() {
  const l = antreanTampil();
  $('#antrean').replaceChildren(...(l.length ? l.map((x) => el('li', {}, tombol('▶', `Siarkan ${x.t.title} sekarang`, () => { let i; for (let k = 0; k <= x.ke; k++) i = q.lanjut(); siarkan(laguId(i)); }, { className: 'main' }), namaBlok(x.t.title, [x.sisip ? 'Antrean kamu' : '', x.t.artist].filter(Boolean).join(' · ')), tombol('×', `Buang ${x.t.title} dari antrean`, () => { q.buang(x.ke); isiAntrean(); }, { className: 'main' })))
    : [el('li', { className: 'kosong', textContent: 'Antrean terisi saat siaran mulai. Bisa juga lewat ⋯ di lagu.' })]));
  $('#antrean-simpan').disabled = !l.length;
}
$('#antrean-simpan').addEventListener('click', () => {
  const isi = [kini?.track.id, ...antreanTampil().map((x) => x.id)].filter(Boolean), i = id();
  simpan(A.buat(i, `Antrean ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long' })}`, '', isi), 'Antrean tersimpan jadi album.');
  lihatAlbum = true; grup = i; gambarDaftar(); bukaAlbum(i);
});

// ---------- siaran ----------
function mulaiDari(daftar, t) { q.mulai(daftar.filter((x) => !x.hidden).map((x) => x.id), t.id); return siarkan(t); }
async function siarkan(t, offset = 0) {
  if (!t) return;
  status('Memulai siaran…'); kunci(true);
  try {
    const { [t.r2_key]: url } = await urlFile(tab, [t.r2_key]);
    await perintah([tab], 'putar', t.id, offset);
    kini = { st: tab, track: t, ke: { [tab]: t.id } };
    await pemutar.putar({ kunci: t.id, url, offsetMs: offset });
    status('Sedang disiarkan.');
  } catch (e) { status(e.message || 'Siaran belum mulai. Coba lagi.'); }
  tampilKini(); kunci(false);
}
function tampilKini() {
  const t = kini?.track, main = !!t && pemutar.sedangMain();
  $('#mode').textContent = t ? 'Sedang disiarkan ke website Koi' : 'Daftar lagu Koi sedang diputar bergiliran';
  $('#judul').textContent = t ? t.title : (now[tab]?.now?.track?.title || 'Belum ada lagu');
  $('#artis').textContent = t ? (t.artist || '\u00a0') : (now[tab]?.now?.track?.artist || '\u00a0');
  $('#putar').textContent = !t ? 'Mulai siaran' : main ? 'Jeda' : 'Lanjutkan';
  $('#berikut').disabled = !t; $('#selesai').disabled = !t; $('#putar').disabled = !lib[tab].some((x) => !x.hidden) && !t;
  tt.setPlaying(main); if (main && tt.armState === 'rest') tt.turunkan(); if (!t) tt.angkat(); tt.setLabel({ title: 'Koi', sub: t ? 'Siaran' : '33⅓' });
  if (!t) { $('#geser').value = 0; $('#waktu').textContent = ''; }
  if (t) sesiMedia({ title: t.title, artist: t.artist, album: 'Siaran Channel Koi', onPlay: () => $('#putar').click(), onPause: () => $('#putar').click(), onNext: () => berikut(), onPrev: () => sebelum() });
  $('#sebelum').disabled = !t; $('#geser').disabled = !t; $('#mini-judul').textContent = t?.title || ''; $('#mini-putar').textContent = main ? 'Jeda' : 'Lanjutkan';
  $('#acak').setAttribute('aria-pressed', String(q.acak)); $('#ulang').setAttribute('aria-pressed', String(ulang));
  gambarDaftar(); isiAntrean();
}
function kunci(on) { for (const b of ['#putar', '#sebelum', '#berikut', '#selesai']) $(b).disabled = on || (b !== '#putar' && !kini); }
// Lagu yang disembunyikan atau sudah tidak ada dilewati.
function cariLagu(langkah) { for (let i = 0; i < 400; i++) { const t = laguId(langkah()); if (t && !t.hidden) return t; } return null; }
async function berikut() { if (kini) await siarkan(cariLagu(() => q.lanjut())); }
async function sebelum() { if (kini) await siarkan(pemutar.posisiMs() > 4000 ? kini.track : cariLagu(() => q.mundur())); }
let ulang = false, tidur = null; // tidur: jam berhenti (ms) atau 'lagu'
pemutar.onended = () => {
  if (tidur === 'lagu') { tidur = null; tampilTidur(); akhiri('Siaran berhenti otomatis. Website kembali ke daftar bawaan.'); return; }
  if (ulang && kini) siarkan(kini.track); else berikut();
};
$('#ulang').addEventListener('click', () => { ulang = !ulang; tampilKini(); });
$('#acak').addEventListener('click', () => { q.setAcak(!q.acak); localStorage.setItem('siaran-acak', q.acak ? '1' : '0'); tampilKini(); });
$('#sebelum').addEventListener('click', sebelum);
function tampilTidur() {
  $('#timer').value = tidur === null ? '0' : $('#timer').value;
  $('#timer-sisa').textContent = tidur === null ? '' : tidur === 'lagu' ? 'Berhenti setelah lagu ini.' : `Berhenti ${Math.max(1, Math.ceil((tidur - Date.now()) / 60e3))} menit lagi.`;
}
$('#timer').addEventListener('change', (e) => { const v = e.target.value; tidur = v === '0' ? null : v === 'lagu' ? 'lagu' : Date.now() + Number(v) * 60e3; tampilTidur(); });
setInterval(() => { if (typeof tidur === 'number' && Date.now() >= tidur) { tidur = null; if (kini) akhiri('Siaran berhenti otomatis. Website kembali ke daftar bawaan.'); } tampilTidur(); }, 5000);
let menggeser = false;
$('#geser').addEventListener('input', (e) => { menggeser = true; $('#waktu').textContent = `${menit((e.target.value / 1000) * (kini?.track.duration_ms || 0))} / ${menit(kini?.track.duration_ms || 0)}`; });
$('#geser').addEventListener('change', async (e) => {
  menggeser = false; if (!kini) return;
  const ms = Math.min(kini.track.duration_ms - 1000, (e.target.value / 1000) * kini.track.duration_ms), main = pemutar.sedangMain();
  try { pemutar.geser(ms); await perintah([tab], main ? 'putar' : 'jeda', main ? kini.track.id : null, ms); } catch (err) { status(err.message); }
});
const menit = (ms) => `${Math.floor(ms / 60e3)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
$('#putar').addEventListener('click', async () => {
  if (!kini) { const l = grup && isiAlbum(grup).some((x) => !x.hidden) ? isiAlbum(grup) : lib[tab], bisa = l.filter((x) => !x.hidden); if (bisa.length) await mulaiDari(l, q.acak ? bisa[Math.floor(Math.random() * bisa.length)] : bisa[0]); return; }
  kunci(true);
  try {
    if (pemutar.sedangMain()) { pemutar.jeda(); await perintah(Object.keys(kini.ke), 'jeda', null, pemutar.posisiMs()); status('Siaran dijeda. Pendengar ikut berhenti.'); }
    else { await pemutar.lanjut(); await perintah(Object.keys(kini.ke), 'lanjut'); status('Sedang disiarkan.'); }
  } catch (e) { status(e.message); }
  kunci(false); tampilKini();
});
$('#berikut').addEventListener('click', () => berikut());
async function akhiri(pesan = 'Siaran selesai. Website kembali memutar daftar bawaan.') {
  kunci(true);
  try { await perintah(Object.keys(kini?.ke || STATION), 'selesai'); pemutar.jeda(); kini = null; status(pesan); await muat(); }
  catch (e) { status(e.message); }
  kunci(false); tampilKini();
}
$('#selesai').addEventListener('click', () => akhiri());
$('#album-siar').addEventListener('click', () => { const l = isiAlbum(grup), t = l.find((x) => !x.hidden); if (t) { if (q.acak) q.setAcak(false); localStorage.setItem('siaran-acak', '0'); mulaiDari(l, t); } });
$('#album-acak').addEventListener('click', () => { const l = isiAlbum(grup), b = l.filter((x) => !x.hidden); if (b.length) { q.setAcak(true); localStorage.setItem('siaran-acak', '1'); mulaiDari(l, b[Math.floor(Math.random() * b.length)]); } });
$('#album-kembali').addEventListener('click', () => { grup = null; menyusun = false; gambarDaftar(); });
$('#album-ubah').addEventListener('click', () => bukaAlbum(grup)); $('#album-pilih').addEventListener('click', () => bukaPilih());
$('#susun').addEventListener('click', () => { menyusun = !menyusun; gambarDaftar(); });
$('#cari').addEventListener('input', (e) => { cari = e.target.value; gambarDaftar(); });
$('#mini-putar').addEventListener('click', () => $('#putar').click()); $('#mini-berikut').addEventListener('click', berikut);
$('#mini-judul').addEventListener('click', () => scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
new IntersectionObserver(([e]) => { $('#mini').classList.toggle('tampil', !e.isIntersecting && e.boundingClientRect.top < 0 && !!kini); }).observe($('#putar'));
// Detak: selama halaman ini terbuka dan siaran jalan. HP mati/diam > 2 menit → website otomatis kembali ke daftar bawaan.
setInterval(() => { if (kini && pemutar.sedangMain()) perintah(Object.keys(kini.ke), 'detak').catch(() => {}); }, 60e3);
setInterval(() => { const t = kini?.track; if (!t || menggeser) return; const ms = Math.min(t.duration_ms, pemutar.posisiMs()); $('#geser').value = Math.round((ms / t.duration_ms) * 1000); $('#waktu').textContent = `${menit(ms)} / ${menit(t.duration_ms)}`; }, 250);
setInterval(() => { if (document.visibilityState === 'visible' && !menyusun) muat().then(tampilKini).catch(() => {}); }, 30e3);

for (const b of document.querySelectorAll('.tab button')) b.addEventListener('click', () => { lihatAlbum = b.dataset.lihat === 'album'; grup = null; menyusun = false; cari = $('#cari').value = ''; gambarDaftar(); });

// ---------- tambah lagu ----------
const durasi = (blob) => new Promise((ok, no) => {
  const a = new Audio(), u = URL.createObjectURL(blob);
  a.preload = 'metadata'; a.onloadedmetadata = () => { URL.revokeObjectURL(u); ok(Math.round(a.duration * 1000)); }; a.onerror = () => { URL.revokeObjectURL(u); no(new Error('File lagu tidak bisa dibaca.')); };
  a.src = u;
});
async function tambah(blob, namaFile) {
  const hak = $('#hak').value, tujuan = Object.keys(STATION);
  if (!hak) throw new GalatChannel('Pilih dulu hak lagunya.');
  const ext = /\.m4a$/i.test(namaFile) ? 'm4a' : 'mp3', mime = ext === 'm4a' ? 'audio/mp4' : 'audio/mpeg';
  if (blob.size > 30e6) throw new GalatChannel(`${namaFile}: lebih dari 30 MB.`);
  const ms = await durasi(blob), nm = namaLagu(namaFile);
  for (const st of tujuan) {
    const s = await r2({ op: 'unggah', station: st, ext, size: blob.size }, await segar());
    if (s.url) { const r = await fetch(s.url, { method: 'PUT', headers: s.headers, body: blob }).catch(() => null); if (!r?.ok) throw new GalatChannel('Unggah putus. Periksa koneksi lalu coba lagi.'); }
    await rpc('channel_track_add', { p_station: st, p_r2_key: s.key, p_r2_key_hemat: null, p_cover_key: null, p_title: nm.title.slice(0, 120), p_artist: nm.artist.slice(0, 120), p_duration_ms: ms, p_mime: mime, p_bytes: blob.size, p_rights: hak }, await segar());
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
  if (contoh) return body.op === 'lama' ? { folder: [] } : body.op === 'list' ? { files: [{ file: 'RHVhIEtvaSAtIExhZ3UgUHJpYmFkaQ.mp3' }] } : { urls: Object.fromEntries(body.files.map((f) => [f, '../contoh/lagu-contoh.mp3'])) };
  const r = await fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await segar()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'pribadi', ...body }) }).catch(() => null);
  const j = await r?.json().catch(() => null);
  if (!r) throw new GalatChannel('Tidak ada koneksi. Periksa internet lalu coba lagi.');
  if (!r.ok) throw new GalatChannel({ LOGIN: 'Sesi login habis. Masuk lagi di dasbor pemilik, lalu buka halaman ini lagi.', NOT_OWNER: 'Akun ini bukan akun pemilik Dua Kenari.' }[j?.error] || `Piringan Pribadi belum bisa dibuka (${j?.error || r.status}). Coba lagi.`);
  return j;
}
$('#dari-pribadi').addEventListener('click', async () => {
  const ol = $('#daftar-pribadi'); ol.replaceChildren(Object.assign(document.createElement('li'), { className: 'kosong', textContent: 'Memuat rak pribadi…' }));
  $('#hak-lembar').value = $('#hak').value; status('', '#lembar-status');
  $('#lembar').showModal();
  try {
    const { files } = await r2Pribadi({ op: 'list' });
    const lagu = files.filter((f) => /\.(mp3|m4a)$/i.test(f.file)).map((f) => ({ file: f.file, nama: dariB64(f.file.replace(/\.[^.]+$/, '')) + f.file.slice(f.file.lastIndexOf('.')) }));
    ol.replaceChildren();
    if (!lagu.length) {
      ol.append(Object.assign(document.createElement('li'), { className: 'kosong', textContent: 'Mencari lagu di folder akun lama…' }));
      // Pindahan database Des 2026 mengganti id akun; lagu lama bisa tertinggal di folder lama.
      const { folder } = await r2Pribadi({ op: 'lama' });
      const ada = folder.filter((f) => f.lagu > 0);
      ol.replaceChildren();
      if (!ada.length) ol.append(Object.assign(document.createElement('li'), { className: 'kosong', textContent: 'Rak pribadi di akun ini kosong, dan tidak ada lagu di folder akun lama. Unggah lagunya lewat tombol "Pilih file MP3/M4A".' }));
      for (const f of ada) {
        const li = document.createElement('li'), nama = document.createElement('div'), b = document.createElement('b');
        nama.className = 'nama'; b.textContent = `${f.lagu} lagu di folder akun lama`; nama.append(b);
        const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Pindahkan' });
        btn.addEventListener('click', async () => {
          btn.disabled = true; btn.textContent = 'Memindahkan…'; status('Menyalin lagu ke akunmu sekarang…', '#lembar-status');
          try {
            const h = await r2Pribadi({ op: 'salin-lama', dari: f.dari });
            status(`${h.disalin} file sudah dipindah. Daftar lagu dimuat ulang…`, '#lembar-status');
            $('#lembar').close(); $('#dari-pribadi').click();
          } catch (e) { btn.disabled = false; btn.textContent = 'Pindahkan'; status(e.message, '#lembar-status'); }
        });
        li.append(document.createElement('span'), nama, btn); ol.append(li);
      }
    }
    for (const l of lagu) {
      const li = document.createElement('li'), nama = document.createElement('div'), b = document.createElement('b');
      nama.className = 'nama'; b.textContent = l.nama.replace(/\.[^.]+$/, ''); nama.append(b);
      const btn = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Masukkan' });
      btn.addEventListener('click', async () => {
        $('#hak').value = $('#hak-lembar').value;
        if (!$('#hak').value) { status('Pilih dulu hak lagunya di atas.', '#lembar-status'); $('#hak-lembar').focus(); return; }
        btn.disabled = true; btn.textContent = 'Menyalin…'; status(`Menyalin ${b.textContent}…`, '#lembar-status');
        try {
          const { urls } = await r2Pribadi({ op: 'get', files: [l.file] });
          const res = await fetch(urls[l.file]).catch(() => null);
          if (!res?.ok) throw new GalatChannel('File lagu tidak bisa diambil dari rak pribadi. Coba lagi.');
          const blob = await res.blob();
          await tambah(blob, l.nama); btn.textContent = 'Sudah masuk'; status(`${b.textContent} sudah masuk Channel.`, '#lembar-status'); await muat(); tampilKini();
        } catch (e) { btn.disabled = false; btn.textContent = 'Masukkan'; status(e.message || 'Gagal menyalin. Coba lagi.', '#lembar-status'); }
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
  bacaMeta().then((m) => { meta = m; gambarDaftar(); }).catch((e) => status(e.message, '#pustaka-status'));
  $('#siaran').hidden = false; $('#siaran').removeAttribute('aria-busy'); tampilKini();
})();
