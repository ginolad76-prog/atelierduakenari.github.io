// Piringan Pribadi: pemutar lagu pribadi pemilik. Lagu di Cloudflare R2 folder pribadi/<user id>/ lewat r2-sign (mode 'pribadi'),
// login sama dengan dasbor pemilik. Tidak ada link publik; lagu diputar lewat URL bertanda tangan 6 jam.
// Nama file di R2 = base64url("Artis - Judul") + ekstensi; gambar dengan nama sama jadi label piringan.
// rak.json (di folder yang sama) = jenis lagu, lagu disukai, dan album buatan pemilik; bentuknya di album.js.
import { tokenPemilik, contoh, qs, $, esc, fmtWaktu, jagaLayar } from '../bersama/api.js';
import { Turntable } from '../bersama/vinyl.js';
import { Pemutar, sesiMedia } from '../bersama/audio.js';
import { tanda, getar, goyang } from '../bersama/interaksi.js';
import * as A from '../bersama/album.js';
import { Antrean } from '../bersama/antrean.js';

const C = window.UNDANGAN_CONFIG || {};
const AUDIO = /\.(mp3|m4a)$/i, GAMBAR = /\.(jpe?g|png|webp)$/i, MAKS = 30e6, RAK = 'rak.json';
const TANPA = 'Belum dikelompokkan';
const pemutar = new Pemutar('saku');
const SUKA = 'suka', BARU = 'baru'; // id khusus: Lagu Disukai, Terakhir diputar
const q = new Antrean({ acak: localStorage.getItem('piringan-acak') === '1' });
let token, lagu = [], meta = A.normal(null), adaRak = false, menyusun = false;
let kini = null, tab = 'semua', grup = null, cari = '', diatur = null;
let tt, berputar = false, sibuk = false, lirikUntuk;
const urlCache = new Map();

const PESAN = {
  LOGIN: 'Sesi login habis. Masuk lagi di dasbor pemilik.', NOT_OWNER: 'Akun ini bukan akun pemilik Dua Kenari.',
  BAD_SLUG: 'Penjaga pintu R2 belum diperbarui. Tempel ulang TEMPEL-r2-sign.ts di Supabase.', BAD_SIZE: 'file lebih dari 30 MB', BAD_TYPE: 'hanya MP3, M4A, atau gambar',
};
async function r2p(body) {
  token = (await tokenPemilik()) || token; // sesi login habis ±1 jam; diperpanjang otomatis
  let r;
  try { r = await fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'pribadi', ...body }) }); }
  catch { throw new Error('Tidak ada koneksi. Periksa internet lalu coba lagi.'); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(PESAN[j?.error] || j?.error || `Galat ${r.status}`);
  return j;
}
const b64 = (t) => btoa(String.fromCharCode(...new TextEncoder().encode(t))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dariB64 = (t) => { try { return new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))); } catch { return t; } };

// "Artis - Judul" -> { artist, title }
function namaLagu(file) {
  // Nama file Windows tidak boleh berisi / dan ?, jadi pengunduh menggantinya dengan _
  const dasar = file.replace(/\.[^.]+$/, '').replace(/ _ /g, ' / ').replace(/_$/, '?').replace(/\s*[([](official|lyric|audio|video|visualizer)[^)\]]*[)\]]/gi, '').trim();
  const [a, ...t] = dasar.split(' - ');
  return t.length ? { artist: a.trim(), title: t.join(' - ').trim() } : { artist: '', title: dasar };
}

// ---------- data ----------
async function daftarFile() {
  if (contoh) return isiContoh();
  const { files } = await r2p({ op: 'list' });
  adaRak = files.some((f) => f.file === RAK);
  return files.filter((f) => f.file !== RAK).map((f) => { const i = f.file.lastIndexOf('.'); return { path: f.file, size: f.size, name: `${dariB64(f.file.slice(0, i))}${f.file.slice(i)}` }; });
}
async function urlTanda(path) {
  const c = urlCache.get(path); if (c && c.exp > Date.now()) return c.u;
  const { urls } = await r2p({ op: 'get', files: [path] });
  urlCache.set(path, { u: urls[path], exp: Date.now() + 5.5 * 3600e3 }); return urls[path];
}
// Baca rak.json terbaru. Gagal baca = galat, bukan "kosong": kalau dianggap kosong, simpanan berikutnya menghapus semua album.
async function bacaMeta() {
  if (contoh) { try { return A.normal(JSON.parse(localStorage.getItem('piringan-contoh-rak'))); } catch { return A.normal(null); } }
  if (!adaRak) adaRak = (await r2p({ op: 'list' })).files.some((f) => f.file === RAK); // mungkin baru dibuat dari perangkat lain
  if (!adaRak) return A.normal(null);
  const r = await fetch(await urlTanda(RAK), { cache: 'no-store' }).catch(() => null);
  const m = r?.ok ? await r.json().catch(() => null) : null;
  if (!m) throw new Error('Album belum bisa dibaca. Periksa koneksi lalu coba lagi.');
  return A.normal(m);
}
async function tulisMeta(m) {
  const isi = JSON.stringify(m);
  if (contoh) return localStorage.setItem('piringan-contoh-rak', isi);
  const s = await r2p({ op: 'put', name: 'rak', ext: 'json', size: new Blob([isi]).size });
  const r = await fetch(s.url, { method: 'PUT', headers: { 'Content-Type': s.headers['content-type'] }, body: isi }).catch(() => null);
  if (!r?.ok) throw new Error('Album belum tersimpan. Periksa koneksi lalu coba lagi.');
  adaRak = true;
}
const simpanAlbumMeta = A.penyimpan({ baca: bacaMeta, tulis: tulisMeta, dapat: () => meta, pasang: (m) => { meta = m; render(); tandaiSuka(); }, galat: (e) => { $('#unggah-status').textContent = e.message; getar([20, 40, 20]); } });
async function simpan(fn, pesan = '') { const ok = await simpanAlbumMeta(fn); if (ok && pesan) $('#unggah-status').textContent = pesan; return ok; }

async function muatSemua() {
  const semua = await daftarFile();
  const sampul = new Map(semua.filter((f) => GAMBAR.test(f.name)).map((f) => [f.name.replace(/\.[^.]+$/, ''), f.path]));
  lagu = semua.filter((f) => AUDIO.test(f.name)).map((f) => ({ ...f, ...namaLagu(f.name), cover: sampul.get(f.name.replace(/\.[^.]+$/, '')) || null }))
    .map((t) => ({ ...t, ukuranSampul: semua.find((f) => f.path === t.cover)?.size }))
    .sort((x, y) => x.title.localeCompare(y.title, 'id'));
  try { meta = await bacaMeta(); } catch (e) { $('#unggah-status').textContent = e.message; }
  // sampul kecil di daftar: satu permintaan tanda tangan untuk semua sampul sekaligus
  const perlu = [...lagu.map((t) => t.cover), ...meta.rak.map((r) => r.sampul)].filter((c) => c && !(urlCache.get(c)?.exp > Date.now()));
  while (perlu.length) try { const { urls } = await r2p({ op: 'get', files: perlu.splice(0, 200) }); for (const [f, u] of Object.entries(urls)) urlCache.set(f, { u, exp: Date.now() + 5.5 * 3600e3 }); } catch { break; }
  if (!lagu.some((t) => t.path === kini)) kini = lagu[0]?.path || null;
  $('#putar').disabled = !lagu.length;
  $('#petunjuk').textContent = '';
  render();
  await tampilkan();
}

// ---------- kelompok ----------
const laguDari = (path) => lagu.find((t) => t.path === path);
const jenisDari = (t) => meta.jenis[t.path] || '';
function kelompokan() {
  const g = new Map(), tambah = (nama, t) => { if (!g.has(nama)) g.set(nama, []); g.get(nama).push(t); };
  if (tab === 'artis') for (const t of lagu) tambah(t.artist || 'Tanpa nama artis', t);
  if (tab === 'jenis') for (const t of lagu) tambah(jenisDari(t) || TANPA, t);
  return [...g.entries()].sort(([a], [b]) => (a === TANPA) - (b === TANPA) || a.localeCompare(b, 'id'));
}
let terakhir = []; try { terakhir = JSON.parse(localStorage.getItem('piringan-terakhir')) || []; } catch {}
function catatPutar(path) { terakhir = [path, ...terakhir.filter((p) => p !== path)].slice(0, 30); try { localStorage.setItem('piringan-terakhir', JSON.stringify(terakhir)); } catch {} if (tab === 'rak' && (grup === null || grup === BARU)) render(); }
const isiAlbum = (id) => (id === SUKA ? meta.suka : id === BARU ? terakhir : A.album(meta, id)?.lagu || []).map(laguDari).filter(Boolean);
let urutkan = localStorage.getItem('piringan-urut') === 'artis' ? 'artis' : 'judul';
const adaDiSuka = (path) => meta.suka.includes(path);
function laguTampil() {
  let daftar = lagu;
  if (tab === 'rak' && grup !== null) daftar = isiAlbum(grup);
  else if (tab !== 'semua' && grup !== null) daftar = (kelompokan().find(([n]) => n === grup)?.[1]) || [];
  const kata = cari.trim().toLocaleLowerCase('id');
  if (kata) daftar = daftar.filter((t) => `${t.title} ${t.artist} ${jenisDari(t)}`.toLocaleLowerCase('id').includes(kata));
  // album punya urutan sendiri; daftar lain ikut pilihan "Urutkan"
  return urutkan === 'artis' && !(tab === 'rak' && grup !== null) ? [...daftar].sort((a, b) => a.artist.localeCompare(b.artist, 'id') || a.title.localeCompare(b.title, 'id')) : daftar;
}

// Sampul album: foto pilihan sendiri, atau 4 sampul berbeda dari lagunya, atau satu sampul. Ukuran file sama = gambar sama.
const urlSampul = (f) => (f && urlCache.get(f)?.u) || '';
const latar = (u) => ` style="background-image:url(&quot;${esc(u)}&quot;)"`;
function htmlSampul(id) {
  const a = A.album(meta, id), sendiri = urlSampul(a?.sampul);
  if (id === BARU && !isiAlbum(BARU).length) return '<span class="sampul-album">♪</span>';
  if (id === SUKA) return `<span class="sampul-album hati">${IK_HATI}</span>`;
  if (sendiri) return `<span class="sampul-album"${latar(sendiri)}></span>`;
  const beda = new Map(); for (const t of isiAlbum(id)) { const u = urlSampul(t.cover); if (u && !beda.has(t.ukuranSampul ?? u)) beda.set(t.ukuranSampul ?? u, u); }
  const g = [...beda.values()];
  if (g.length >= 4) return `<span class="sampul-album petak">${g.slice(0, 4).map((u) => `<i${latar(u)}></i>`).join('')}</span>`;
  return g.length ? `<span class="sampul-album"${latar(g[0])}></span>` : '<span class="sampul-album">♪</span>';
}
const IK_HATI = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.3 13a5 5 0 0 1 7.1-7l.6.6.6-.6a5 5 0 0 1 7.1 7z"/></svg>';
const kartuAlbum = (id, nama, n) => `<li><button type="button" class="kartu-album" data-grup="${esc(id)}">${htmlSampul(id)}<strong>${esc(nama)}</strong><small>${n} lagu</small></button></li>`;
function tandaiSuka() {
  const ya = !!kini && adaDiSuka(kini), b = $('#suka-kini');
  b.hidden = !laguDari(kini); b.setAttribute('aria-pressed', String(ya)); b.setAttribute('aria-label', ya ? 'Hapus dari Lagu Disukai' : 'Tambah ke Lagu Disukai');
}
function gantiSuka(path) { const ya = !adaDiSuka(path); getar(10); simpan(A.suka(path, ya)); }

function render() {
  for (const b of document.querySelectorAll('.tab-rak [data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  if (tab === 'rak' && grup !== null && grup !== SUKA && grup !== BARU && !A.album(meta, grup)) grup = null; // album dihapus dari perangkat lain
  const diGrup = tab !== 'semua' && grup !== null, kartu = tab !== 'semua' && grup === null && !cari.trim(), diAlbum = diGrup && tab === 'rak';
  if (!diAlbum) menyusun = false;
  $('#kepala-grup').hidden = !diGrup || diAlbum;
  $('#kepala-album').hidden = !diAlbum;
  $('#kelompok').hidden = !kartu;
  $('#kelompok').classList.toggle('album', tab === 'rak');
  $('#daftar').hidden = kartu;
  $('#urutkan').hidden = kartu || diAlbum;
  if (kartu) {
    if (tab === 'rak') {
      $('#kelompok').innerHTML = '<li class="baru"><button type="button" class="kartu-album" data-rak-baru><span class="sampul-album tambah-album">+</span><strong>Album baru</strong><small>Pilih lagunya sendiri</small></button></li>'
        + kartuAlbum(SUKA, 'Lagu Disukai', isiAlbum(SUKA).length) + (isiAlbum(BARU).length ? kartuAlbum(BARU, 'Terakhir diputar', isiAlbum(BARU).length) : '') + meta.rak.map((r) => kartuAlbum(r.id, r.nama, isiAlbum(r.id).length)).join('');
      return;
    }
    const g = kelompokan();
    $('#kelompok').innerHTML = g.map(([nama, isi]) => `<li><button type="button" data-grup="${esc(nama)}"><strong>${esc(nama)}</strong><small>${isi.length} lagu</small></button></li>`).join('') || '<li class="kosong">Belum ada lagu.</li>';
    return;
  }
  const isi = laguTampil();
  if (diAlbum) {
    const a = A.album(meta, grup), n = isiAlbum(grup).length;
    $('#album-sampul').innerHTML = htmlSampul(grup);
    $('#album-nama').textContent = a ? a.nama : grup === BARU ? 'Terakhir diputar' : 'Lagu Disukai';
    $('#album-catatan').textContent = a ? a.catatan : grup === BARU ? '30 lagu terakhir di perangkat ini.' : 'Semua lagu yang kamu beri hati.';
    $('#album-jumlah').textContent = `${n} lagu`;
    for (const x of ['#album-putar', '#album-acak']) $(x).disabled = !n;
    $('#album-ubah').hidden = $('#album-tambah').hidden = !a;
    $('#album-susun').hidden = !a || n < 2; $('#album-susun').setAttribute('aria-pressed', String(menyusun)); $('#album-susun').textContent = menyusun ? 'Selesai' : 'Atur urutan';
  } else if (diGrup) { $('#nama-grup').textContent = grup; $('#jumlah-grup').textContent = `${isi.length} lagu`; $('#putar-grup').disabled = !isi.length; }
  const urut = menyusun && !cari.trim();
  $('#daftar').innerHTML = isi.length ? isi.map((t, i) => {
    const u = urlSampul(t.cover), p = esc(t.path), j = esc(t.title);
    return `<li data-path="${p}"${urut ? ' class="menyusun"' : ''}><button type="button" class="pilih"><span class="no sampul-kecil"${u ? latar(u) : ''}>${u ? '' : '♪'}</span>
      <span class="t"><strong>${j}</strong><small>${jenisDari(t) ? `<span class="label-jenis">${esc(jenisDari(t))}</span> · ` : ''}${esc(t.artist || '—')}</small></span><span class="d"></span></button>
      ${urut ? `<button type="button" class="atur" data-geser="-1" aria-label="Naikkan ${j}"${i ? '' : ' disabled'}>↑</button><button type="button" class="atur" data-geser="1" aria-label="Turunkan ${j}"${i < isi.length - 1 ? '' : ' disabled'}>↓</button><button type="button" class="atur" data-keluar aria-label="Keluarkan ${j} dari album">×</button>`
      : `<button type="button" class="atur suka" data-suka aria-pressed="${adaDiSuka(t.path)}" aria-label="Suka ${j}">${IK_HATI}</button><button type="button" class="atur" data-atur="${p}" aria-label="Atur ${j}">⋯</button>`}</li>`;
  }).join('')
    : `<li class="kosong">${!lagu.length ? 'Belum ada lagu. Ketuk "+ Tambah lagu".' : cari.trim() ? 'Tidak ada lagu yang cocok.' : grup === SUKA && diAlbum ? 'Belum ada. Ketuk tanda hati di lagu yang kamu suka.' : diAlbum ? 'Album ini masih kosong. Ketuk "Pilih lagu".' : 'Belum ada lagu.'}</li>`;
  tandaiDaftar();
}
function tandaiDaftar() {
  for (const li of document.querySelectorAll('#daftar li[data-path]')) { const ya = li.dataset.path === kini; li.classList.toggle('aktif', ya); li.classList.toggle('berputar', ya && berputar); }
}

// ---------- pemutar ----------
async function tampilkan() {
  const t = laguDari(kini);
  if (t?.path !== judulAnim) { judulAnim = t?.path; masuk([$('.dek .sekarang'), $('.tv-info'), $('#tv-cover')]); }
  $('#judul').textContent = t ? t.title : '—';
  $('#artis-kini').textContent = t?.artist || ''; tandaiSuka();
  if (t?.path !== lirikUntuk) { lirikUntuk = t?.path; muatLirik(); }
  const cover = t?.cover ? await urlTanda(t.cover).catch(() => null) : null;
  tt.setLabel({ title: t ? t.title : 'Piringan Pribadi', sub: t?.artist || '', cover });
  $('#mini-judul').textContent = t?.title || ''; $('#mini-artis').textContent = t?.artist || ''; bg($('#mini-sampul'), cover);
  isiAntrean();
  tandaiDaftar();
  isiTv(t, cover);
  if (t) sesiMedia({ title: t.title, artist: t.artist, album: 'Piringan Pribadi', cover,
    // Android TV bisa mengirim "play" dari sesi media lama saat aplikasi dibuka; abaikan sebelum ada sentuhan/tombol dari orang
    onPlay: () => { if (navigator.userActivation?.hasBeenActive === false) return; mulai(); }, onPause: () => jeda(), onNext: () => geser(1), onPrev: () => geser(-1) });
}
function setMain(on) {
  berputar = on; tandaiDaftar(); $('#putar').classList.toggle('main', on); $('#putar').setAttribute('aria-label', on ? 'Jeda' : 'Putar');
  tt.setPlaying(on); if (on) $('#petunjuk').classList.add('hilang');
  $('#mini-putar').classList.toggle('main', on); $('#mini-putar').setAttribute('aria-label', on ? 'Jeda' : 'Putar');
  $('#tv').classList.toggle('main', on); $('#tv-putar').setAttribute('aria-label', on ? 'Jeda' : 'Putar');
}
// Latar Mode TV: satu gradasi rata dari warna rata-rata sampul ke gelap (tanpa gambar buram yang belang).
async function warnaLatar(url) {
  let w = [74, 47, 26];
  if (url) try {
    // ambil ulang tanpa cache: gambar yang sama sudah dimuat sebagai latar CSS tanpa CORS, dan salinan itu membuat canvas "tercemar"
    const blob = await (await fetch(url, { mode: 'cors', cache: 'no-store' })).blob();
    const img = new Image(), src = URL.createObjectURL(blob); img.src = src; await img.decode(); URL.revokeObjectURL(src);
    const c = document.createElement('canvas'); c.width = c.height = 12; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 12, 12);
    const d = g.getImageData(0, 0, 12, 12).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4, k = 150 / Math.max(1, Math.max(r, gg, b) / n); // samakan terangnya supaya teks tetap terbaca
    w = [r, gg, b].map((v) => Math.round(Math.min(255, (v / n) * Math.min(k, 1.6))));
  } catch {} // sampul tanpa izin CORS: pakai cokelat hangat
  $('#tv').style.setProperty('--warna', `rgb(${w.join(',')})`);
}
// Mode layar: judul, sampul, dan lagu berikutnya di antrean.
const bg = (el, url) => { el.style.backgroundImage = url ? `url("${url}")` : ''; };
async function isiTv(t, cover) {
  $('#tv-judul').textContent = t ? t.title : 'Belum ada lagu';
  $('#tv-artis').textContent = t?.artist || '';
  for (const el of [$('#tv-cover'), $('#tv-label'), $('#tv-label-besar')]) bg(el, cover);
  warnaLatar(cover);
  $('#tv-cover').classList.toggle('ada', !!cover);
  if (kini && !q.daftar.length) q.mulai(lagu.map((x) => x.path), kini);
  const nx = laguDari(q.berikutnya(1)[0]?.id);
  $('#tv-berikut').hidden = !nx;
  if (nx) { $('#tv-berikut-judul').textContent = `${nx.title}${nx.artist ? ` · ${nx.artist}` : ''}`; bg($('#tv-berikut-cover'), nx.cover ? await urlTanda(nx.cover).catch(() => null) : null); }
}
const urlLagu = (t) => (t.contohUrl ? Promise.resolve(t.contohUrl) : urlTanda(t.path));

// Dipanggil langsung dari ketukan, supaya iOS mengizinkan play().
async function mulai() {
  const t = laguDari(kini);
  if (sibuk || !t) return;
  sibuk = true;
  if (q.kini !== kini) q.mulai(lagu.map((x) => x.path), kini);
  const tombol = $('#putar'), tunggu = setTimeout(() => tombol.classList.add('memuat'), 150);
  try {
    if (pemutar.kunci === t.path) { const p = pemutar.lanjut(); tt.turunkan(); await p; }
    else { tt.turunkan(); setTimeout(() => { krek(); getar(15); }, kurangGerak.matches ? 0 : 600); await pemutar.putar({ kunci: t.path, url: await urlLagu(t) }); }
    setMain(true); tanda(tombol, 'berhasil'); catatPutar(t.path);
  } catch {
    tanda(tombol, 'gagal', 500); getar([20, 40, 20]);
    setMain(false); tt.angkat(); $('#petunjuk').classList.remove('hilang');
    $('#petunjuk').textContent = 'Lagu belum bisa diputar. Periksa koneksi lalu ketuk lagi.';
  } finally { sibuk = false; clearTimeout(tunggu); tombol.classList.remove('memuat'); }
}
function jeda() { pemutar.jeda(); setMain(false); }
const toggle = () => (berputar ? jeda() : mulai());
// Putar satu lagu; antrean = daftar yang sedang terlihat (semua, satu artis, satu jenis, atau satu rak).
async function putarDari(path, daftar) { q.mulai(daftar.map((t) => t.path), path); kini = path; putaranKe = 1; tandaAcakUlang(); pemutar.kunci = null; await tampilkan(); await mulai(); }
async function geser(arah) {
  if (!q.daftar.length) q.mulai(lagu.map((t) => t.path), kini);
  const baru = arah > 0 ? q.lanjut() : q.mundur();
  if (!baru) return;
  kini = baru;
  putaranKe = 1; tandaAcakUlang(); pemutar.kunci = null; await tampilkan(); await mulai();
}

// ---------- acak & ulang lagu ini (diingat di perangkat) ----------
const ULANG = [1, 2, 3, Infinity]; // 1 = tidak diulang
let ulang = Number(localStorage.getItem('piringan-ulang')) || 1, putaranKe = 1;
if (!ULANG.includes(ulang)) ulang = 1;
function tandaAcakUlang() {
  for (const b of [$('#acak'), $('#tv-acak')]) b.setAttribute('aria-pressed', String(q.acak));
  const teks = ulang === 1 ? 'Ulang' : ulang === Infinity ? 'Ulang ∞' : `Ulang ${putaranKe}/${ulang}`;
  for (const b of [$('#ulang'), $('#tv-ulang')]) { b.setAttribute('aria-pressed', String(ulang !== 1)); b.querySelector('.ulang-teks').textContent = teks; b.dataset.angka = ulang === 1 ? '' : ulang === Infinity ? '∞' : `${putaranKe}/${ulang}`; b.setAttribute('aria-label', teks === 'Ulang' ? 'Ulang lagu ini: mati' : teks); }
}
function setAcak() { q.setAcak(!q.acak); localStorage.setItem('piringan-acak', q.acak ? '1' : '0'); tandaAcakUlang(); isiAntrean(); tampilkan(); }
function setUlang() { ulang = ULANG[(ULANG.indexOf(ulang) + 1) % ULANG.length]; putaranKe = 1; localStorage.setItem('piringan-ulang', String(ulang)); tandaAcakUlang(); }
// ---------- antrean ----------
function isiAntrean() {
  if (!$('#lembar-antrean').open) return;
  const t = laguDari(kini), l = q.berikutnya(), baris = (x, i) => { const y = laguDari(x.id); if (!y) return ''; const u = urlSampul(y.cover);
    return `<li><button type="button" class="pilih" data-ke="${i}"><span class="sampul-kecil"${u ? latar(u) : ''}>${u ? '' : '♪'}</span><span class="t"><strong>${esc(y.title)}</strong><small>${x.sisip ? '<span class="label-jenis">Antrean kamu</span> · ' : ''}${esc(y.artist || '—')}</small></span></button><button type="button" class="atur" data-buang="${i}" aria-label="Buang ${esc(y.title)} dari antrean">×</button></li>`; };
  $('#antrean-kini').textContent = t ? `Sekarang: ${t.title}${t.artist ? ` · ${t.artist}` : ''}` : 'Belum ada lagu yang diputar.';
  $('#antrean-daftar').innerHTML = l.map(baris).join('') || '<li class="kosong">Antrean kosong. Ketuk ⋯ di lagu, lalu "Putar berikutnya".</li>';
  $('#antrean-simpan').disabled = !l.length;
}
function antrekan(path, depan) {
  if (!kini) kini = path;
  if (!q.daftar.length) q.mulai(lagu.map((t) => t.path), kini);
  q.tambah([path], depan); isiAntrean(); tampilkan();
  $('#unggah-status').textContent = `${laguDari(path).title} ${depan ? 'diputar setelah lagu ini' : 'masuk antrean'}.`;
}
// ---------- timer tidur ----------
let tidur = null; // jam berhenti (ms), atau 'lagu' = setelah lagu ini
function setTidur(v) { tidur = v === '0' ? null : v === 'lagu' ? 'lagu' : Date.now() + Number(v) * 60e3; $('#lembar-timer').close(); tampilTidur(); }
function tampilTidur() {
  const teks = !tidur ? 'Timer tidur' : tidur === 'lagu' ? 'Mati habis lagu ini' : `Mati ${Math.max(1, Math.ceil((tidur - Date.now()) / 60e3))} menit lagi`;
  if ($('#timer-teks').textContent !== teks) $('#timer-teks').textContent = teks;
  $('#timer').setAttribute('aria-pressed', String(!!tidur)); $('#timer-mati').hidden = !tidur;
}
setInterval(() => { if (typeof tidur === 'number' && Date.now() >= tidur) { tidur = null; jeda(); } tampilTidur(); }, 5000);

function laguSelesai() {
  if (tidur === 'lagu') { tidur = null; tampilTidur(); jeda(); return; }
  // ulang lagu ini sesuai pilihan, lalu lanjut di antrean
  if (putaranKe < ulang) { putaranKe++; tandaAcakUlang(); barisKini = -2; pemutar.geser(0); pemutar.lanjut().catch(() => geser(1)); }
  else geser(1);
}

function detak() {
  const t = laguDari(kini);
  if (t) {
    const ya = pemutar.kunci === t.path, pos = ya ? pemutar.posisiMs() : 0, dur = ya ? pemutar.durasiMs() : 0;
    tt.setProgress(dur ? pos / dur : 0, dur); if (!menggeser) $('#waktu').textContent = `${fmtWaktu(pos)} / ${dur ? fmtWaktu(dur) : '–:––'}`;
    for (const g of [$('#geser'), $('#tv-geser')]) if (g !== menggeser) { g.value = dur ? Math.round((pos / dur) * 1000) : 0; g.style.setProperty('--isi', `${g.value / 10}%`); }
    if (!menggeser) $('#tv-pos').textContent = fmtWaktu(pos);
    $('#tv-dur').textContent = dur ? fmtWaktu(dur) : '–:––';
    if (karaoke) jalanLirik(pos);
  }
  requestAnimationFrame(detak);
}

// ---------- rasa nyata: bunyi krek jarum (sangat pelan, bisa dibisukan) + animasi ganti lagu ----------
const kurangGerak = matchMedia('(prefers-reduced-motion: reduce)');
let sfx = localStorage.getItem('piringan-sfx') !== '0', ctxSfx = null, judulAnim;
function krek(kuat = 1) { // derau pendek tersaring (jarum menyentuh alur) + dentum rendah; total < 0,2 detik, volume sekitar 3%
  if (!sfx) return;
  try {
    ctxSfx = ctxSfx || new (window.AudioContext || window.webkitAudioContext)();
    if (ctxSfx.state !== 'running') ctxSfx.resume();
    const c = ctxSfx, t = c.currentTime, n = Math.floor(c.sampleRate * 0.16), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3) * (Math.random() < 0.04 ? 3 : 1);
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 0.8; g.gain.value = 0.035 * kuat;
    src.buffer = buf; src.connect(bp).connect(g).connect(c.destination); src.start(t);
    const o = c.createOscillator(), og = c.createGain(); o.frequency.value = 70; og.gain.setValueAtTime(0.05 * kuat, t); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(og).connect(c.destination); o.start(t); o.stop(t + 0.1);
  } catch {}
}
function tandaBunyi() { $('#bunyi').setAttribute('aria-pressed', String(sfx)); $('#bunyi').setAttribute('aria-label', sfx ? 'Bunyi efek jarum: nyala' : 'Bunyi efek jarum: bisu'); }
function masuk(els) { // judul & sampul masuk halus saat lagu berganti (hanya opacity + transform)
  if (kurangGerak.matches) return;
  for (const el of els) el?.animate?.([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
}

// ---------- bilah waktu & lompat ----------
let menggeser = null; // bilah yang sedang diseret (jangan ditimpa oleh detak)
function lompat(ms) { // maju/mundur relatif, untuk remote dan keyboard
  const t = laguDari(kini); if (!t || pemutar.kunci !== t.path) return;
  pemutar.geser(Math.min(Math.max(0, pemutar.durasiMs() - 500), Math.max(0, pemutar.posisiMs() + ms)));
}
for (const g of [$('#geser'), $('#tv-geser')]) {
  g.addEventListener('input', () => { // pratinjau waktu selama menyeret
    menggeser = g; const dur = pemutar.durasiMs(), ms = (g.value / 1000) * dur;
    g.style.setProperty('--isi', `${g.value / 10}%`);
    $('#waktu').textContent = `${fmtWaktu(ms)} / ${dur ? fmtWaktu(dur) : '–:––'}`; $('#tv-pos').textContent = fmtWaktu(ms);
  });
  g.addEventListener('change', () => { const t = laguDari(kini); getar(12); krek(0.5); if (t && pemutar.kunci === t.path) pemutar.geser((g.value / 1000) * pemutar.durasiMs()); menggeser = null; });
  g.addEventListener('pointerup', () => setTimeout(() => { if (menggeser === g) menggeser = null; }, 0)); // seret tanpa perubahan
  g.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); lompat(e.key === 'ArrowRight' ? 10000 : -10000); } });
}

// ---------- karaoke ----------
// Lirik bertanda waktu dari LRCLIB (lrclib.net, layanan lirik terbuka), dicari dari artis + judul; tidak disimpan di server kita.
let karaoke = localStorage.getItem('piringan-karaoke') === '1', lirik = null, barisKini = -1;
const cacheLirik = new Map();
function uraiLrc(teks) {
  const baris = [];
  for (const l of String(teks || '').split(/\r?\n/)) {
    const cap = [...l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)], isi = l.replace(/\[[^\]]*\]/g, '').trim();
    for (const c of cap) baris.push({ t: (Number(c[1]) * 60 + Number(c[2])) * 1000, teks: isi });
  }
  return baris.sort((a, b) => a.t - b.t);
}
async function cariLirik(t) {
  if (cacheLirik.has(t.path)) return cacheLirik.get(t.path);
  const p = new URLSearchParams({ artist_name: t.artist, track_name: t.title });
  let j = t.artist ? await fetch(`https://lrclib.net/api/get?${p}`).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
  if (!j?.syncedLyrics) {
    const hasil = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(`${t.artist} ${t.title}`.trim())}`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    j = (Array.isArray(hasil) ? hasil : []).find((x) => x.syncedLyrics) || j;
  }
  const baris = j?.syncedLyrics ? uraiLrc(j.syncedLyrics) : [];
  if (j) cacheLirik.set(t.path, baris);
  return baris;
}
async function muatLirik() {
  const t = laguDari(kini);
  barisKini = -1; lirik = null; $('#lirik-baris').innerHTML = ''; $('#lirik-baris').style.transform = '';
  if (!karaoke || !t) return;
  tampilOffset();
  $('#lirik-info').textContent = 'Mencari lirik…';
  const baris = await cariLirik(t);
  if (laguDari(kini) !== t) return; // lagu sudah berganti
  lirik = baris;
  $('#lirik-info').textContent = baris.length ? '' : 'Liriknya belum ditemukan. Cek judul dan artisnya.';
  $('#lirik-baris').innerHTML = baris.map((b) => `<li class="${b.teks ? '' : 'jeda'}">${esc(b.teks)}</li>`).join('');
}
function jalanLirik(pos) {
  if (!lirik?.length) return;
  const p = pos + MAJU_LIRIK + (offsetLirik[kini] || 0);
  let i = -1; while (i + 1 < lirik.length && lirik[i + 1].t <= p) i++;
  const li = $('#lirik-baris').children;
  if (i !== barisKini) {
    barisKini = i;
    for (let k = 0; k < li.length; k++) { li[k].classList.toggle('kini', k === i); li[k].classList.toggle('lewat', k < i); }
    const el = li[Math.max(0, i)], kotak = $('#lirik');
    if (el) $('#lirik-baris').style.transform = `translateY(${kotak.clientHeight / 2 - el.offsetTop - el.offsetHeight / 2}px)`;
  }
  // Sapuan emas kata demi kata. LRC hanya punya waktu per baris, jadi lama nyanyi diperkirakan dari panjang teks
  // (± 70 ms per huruf), dibatasi oleh awal baris berikutnya.
  if (i >= 0 && li[i]) {
    const a = lirik[i].t, b = lirik[i + 1]?.t ?? a + 6000, lama = Math.min(b - a, Math.max(1200, lirik[i].teks.length * 70));
    li[i].style.setProperty('--isi', `${Math.min(100, Math.max(0, ((p - a) / lama) * 100))}%`);
  }
}
// Pengatur waktu lirik per lagu (diingat): + = lirik muncul lebih cepat. MAJU_LIRIK = baris tampil sedikit sebelum dinyanyikan.
const MAJU_LIRIK = 300;
let offsetLirik = {};
try { offsetLirik = JSON.parse(localStorage.getItem('piringan-offset-lirik')) || {}; } catch {}
function tampilOffset() {
  const o = offsetLirik[kini] || 0;
  $('#lirik-offset').textContent = o ? `Lirik ${o > 0 ? '+' : '−'}${(Math.abs(o) / 1000).toLocaleString('id-ID', { minimumFractionDigits: 1 })} dtk` : 'Waktu lirik pas';
}
function geserLirik(ms) {
  if (!kini) return;
  offsetLirik[kini] = Math.max(-5000, Math.min(5000, (offsetLirik[kini] || 0) + ms));
  if (!offsetLirik[kini]) delete offsetLirik[kini];
  try { localStorage.setItem('piringan-offset-lirik', JSON.stringify(offsetLirik)); } catch {}
  barisKini = -2; tampilOffset();
}
function setKaraoke(on) {
  karaoke = on; localStorage.setItem('piringan-karaoke', on ? '1' : '0');
  $('#karaoke').setAttribute('aria-pressed', String(on)); $('#tv-karaoke').setAttribute('aria-pressed', String(on)); $('#lirik-blok').hidden = !on; tampilOffset();
  $('#tv').classList.toggle('karaoke', on);
  muatLirik();
}

// ---------- mode layar (iPad, proyektor, TV) ----------
let tDiam;
function setLayar(on, penuh = true) {
  document.body.classList.toggle('layar', on); $('#tv').hidden = !on;
  // satu kotak lirik dipakai bersama: pindah ke layar TV dan kembali
  if (on) $('#tv-lirik-tempat').append($('#lirik-blok')); else $('#petunjuk').before($('#lirik-blok'));
  if (on) setTimeout(() => $('#tv-putar').focus(), 50);
  $('#layar').setAttribute('aria-pressed', String(on)); $('#layar-teks').textContent = on ? 'Keluar layar' : 'Mode layar';
  if (on) { jagaLayar(); if (penuh && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); bangun(); }
  else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  if (karaoke) requestAnimationFrame(() => { barisKini = -2; }); // hitung ulang posisi lirik di ukuran baru
}
function bangun() { document.body.classList.remove('diam'); clearTimeout(tDiam); if (document.body.classList.contains('layar')) tDiam = setTimeout(() => document.body.classList.add('diam'), 3000); }

// ---------- atur lagu (jenis, rak, hapus) ----------
function bukaLembar(path) {
  const t = laguDari(path); if (!t) return;
  diatur = path;
  $('#lembar-artis').textContent = t.artist || 'Tanpa nama artis';
  $('#lembar-judul').textContent = t.title;
  $('#isi-jenis').value = jenisDari(t);
  $('#daftar-jenis').innerHTML = [...new Set(['Pop', 'R&B', 'Jazz', 'Akustik', 'Indie', 'Dangdut', 'Klasik', ...Object.values(meta.jenis)])].map((j) => `<option value="${esc(j)}">`).join('');
  $('#pilih-rak').innerHTML = meta.rak.map((r) => `<label><input type="checkbox" value="${esc(r.id)}" ${r.lagu.includes(path) ? 'checked' : ''}> ${esc(r.nama)}</label>`).join('') || '<span>Belum ada album.</span>';
  $('#rak-baru').value = '';
  $('#hapus-lagu').hidden = contoh;
  $('#lembar').showModal();
}
function simpanLembar() {
  const path = diatur, jenis = $('#isi-jenis').value.trim().slice(0, 40), langkah = [A.setJenis(path, jenis)];
  for (const x of document.querySelectorAll('#pilih-rak input')) if (x.checked !== !!A.album(meta, x.value)?.lagu.includes(path)) langkah.push(x.checked ? A.masukkan(x.value, [path]) : A.keluarkan(x.value, path));
  const baru = $('#rak-baru').value.trim();
  if (baru) langkah.push(A.buat(crypto.randomUUID(), baru, '', [path]));
  simpan((m) => langkah.forEach((f) => f(m)), 'Tersimpan.');
}

// ---------- album: buat, ubah, pilih lagu ----------
let albumDiubah = null, sampulBaru = null; // sampulBaru: Blob JPEG 600 px, atau '' = kembali ke sampul otomatis
function bukaAlbum(id = null) {
  const a = id && A.album(meta, id); albumDiubah = a ? id : null; sampulBaru = null;
  $('#album-judul').textContent = a ? 'Ubah album' : 'Album baru';
  $('#album-isi-nama').value = a?.nama || ''; $('#album-isi-catatan').value = a?.catatan || '';
  $('#album-hapus').hidden = !a; $('#album-foto-blok').hidden = !a; $('#album-foto-hapus').hidden = !a?.sampul; $('#album-foto-info').textContent = '';
  $('#album-simpan').textContent = a ? 'Simpan' : 'Lanjut pilih lagu';
  $('#lembar-album').showModal(); if (!a) $('#album-isi-nama').focus();
}
async function kecilkan(file) { // potong tengah jadi persegi 600 px
  const img = new Image(), u = URL.createObjectURL(file);
  try {
    img.src = u; await img.decode();
    const s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 600;
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 600, 600);
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error())), 'image/jpeg', 0.85));
  } finally { URL.revokeObjectURL(u); }
}
async function unggahSampul(blob) {
  const nama = `album-${crypto.randomUUID()}`;
  if (contoh) { urlCache.set(`${nama}.jpg`, { u: URL.createObjectURL(blob), exp: Infinity }); return `${nama}.jpg`; }
  const s = await r2p({ op: 'put', name: nama, ext: 'jpg', size: blob.size });
  const r = await fetch(s.url, { method: 'PUT', headers: { 'Content-Type': s.headers['content-type'] }, body: blob }).catch(() => null);
  if (!r?.ok) throw new Error('Foto sampul belum terunggah. Periksa koneksi lalu coba lagi.');
  await urlTanda(s.file); return s.file;
}
async function simpanAlbum() {
  const nama = $('#album-isi-nama').value.trim(), catatan = $('#album-isi-catatan').value.trim();
  if (!nama) return;
  if (!albumDiubah) { const id = crypto.randomUUID(); grup = id; simpan(A.buat(id, nama, catatan)); bukaPilih(id); return; }
  const id = albumDiubah, lama = A.album(meta, id)?.sampul, isi = { nama, catatan }, baru = sampulBaru;
  try { if (baru !== null) { if (baru) $('#unggah-status').textContent = 'Mengunggah foto sampul…'; isi.sampul = baru ? await unggahSampul(baru) : ''; } }
  catch (e) { $('#unggah-status').textContent = e.message; getar([20, 40, 20]); return; }
  const ok = await simpan(A.ubah(id, isi), 'Album tersimpan.');
  if (ok && baru !== null && lama && !contoh) r2p({ op: 'hapus', files: [lama] }).catch(() => {});
}
async function hapusAlbum() {
  const id = albumDiubah, a = A.album(meta, id);
  if (!a || !confirm(`Hapus album "${a.nama}"? Lagunya tetap ada di daftar Semua.`)) return;
  $('#lembar-album').close(); grup = null;
  if (await simpan(A.buang(id), 'Album dihapus. Lagunya tetap ada.') && a.sampul && !contoh) r2p({ op: 'hapus', files: [a.sampul] }).catch(() => {});
}
let pilihUntuk = null; const dipilih = new Set();
function bukaPilih(id) { pilihUntuk = id; dipilih.clear(); $('#pilih-cari').value = ''; $('#pilih-judul').textContent = `Pilih lagu untuk ${A.album(meta, id)?.nama || 'album'}`; gambarPilih(); $('#lembar-pilih').showModal(); }
function calonLagu() {
  const punya = new Set(A.album(meta, pilihUntuk)?.lagu), q = $('#pilih-cari').value.trim().toLocaleLowerCase('id');
  return lagu.filter((t) => !punya.has(t.path) && (!q || `${t.title} ${t.artist} ${jenisDari(t)}`.toLocaleLowerCase('id').includes(q)));
}
function gambarPilih() {
  const l = calonLagu();
  $('#pilih-daftar').innerHTML = l.map((t) => { const u = urlSampul(t.cover); return `<li><label><input type="checkbox" value="${esc(t.path)}"${dipilih.has(t.path) ? ' checked' : ''}><span class="sampul-kecil"${u ? latar(u) : ''}>${u ? '' : '♪'}</span><span class="t"><strong>${esc(t.title)}</strong><small>${esc(t.artist || '—')}</small></span></label></li>`; }).join('')
    || `<li class="kosong">${$('#pilih-cari').value.trim() ? 'Tidak ada lagu yang cocok.' : 'Semua lagu sudah ada di album ini.'}</li>`;
  hitungPilih();
}
function hitungPilih() {
  const l = calonLagu(), semua = l.length > 0 && l.every((t) => dipilih.has(t.path));
  $('#pilih-semua').hidden = !l.length; $('#pilih-semua').textContent = semua ? 'Batal pilih semua' : `Pilih semua (${l.length})`;
  $('#pilih-simpan').disabled = !dipilih.size; $('#pilih-simpan').textContent = dipilih.size ? `Masukkan ${dipilih.size} lagu` : 'Masukkan';
}
function geserLagu(path, arah) {
  const l = isiAlbum(grup).map((t) => t.path), i = l.indexOf(path), j = i + arah;
  if (i < 0 || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]]; simpan(A.susun(grup, l));
  const li = [...document.querySelectorAll('#daftar li')].find((x) => x.dataset.path === path); // fokus ikut lagunya, supaya bisa ditekan berkali-kali
  (li?.querySelector(`[data-geser="${arah}"]:not(:disabled)`) || li?.querySelector('[data-geser]:not(:disabled)'))?.focus();
}

// ---------- contoh (pratinjau tanpa login) ----------
function isiContoh() {
  const gbr = (a, b) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><rect width="60" height="60" fill="${a}"/><circle cx="38" cy="26" r="17" fill="${b}"/></svg>`)}`;
  const w = [['#7A2E2A', '#E7B75A'], ['#1F4A4D', '#E9DCC3'], ['#C98B3B', '#3A2016'], ['#3B4A2F', '#D9C27A'], ['#2C3557', '#D98F73']];
  return ['Dua Kenari - Lagu Contoh', 'Dua Kenari - Sore di Teras', 'Dua Kenari - Hujan di Mahakam', 'Tepian - Lampu Kota', 'Tepian - Pulang Malam', 'Tepian - Kopi Terakhir', 'Rumah Kayu - Pelan-pelan Saja', 'Rumah Kayu - Surat untuk Ibu'].flatMap((n, i) => {
    urlCache.set(`contoh-s${i}`, { u: gbr(...w[i % 5]), exp: Infinity });
    return [{ path: `contoh-${i + 1}`, name: `${n}.mp3`, contohUrl: '../contoh/lagu-contoh.mp3' }, { path: `contoh-s${i}`, name: `${n}.jpg`, size: i % 5 }];
  });
}

// ---------- unggah & hapus ----------
async function unggah(files) {
  if (contoh) return void ($('#unggah-status').textContent = 'Mode contoh: unggah dimatikan.');
  const pilihan = [...files].filter((f) => AUDIO.test(f.name) || GAMBAR.test(f.name));
  const ditolak = [...files].length - pilihan.length;
  const label = $('#tambah'); label.setAttribute('aria-disabled', 'true');
  let ok = 0; const gagal = [];
  for (const [i, f] of pilihan.entries()) {
    $('#unggah-status').textContent = `Mengunggah ${i + 1} dari ${pilihan.length}: ${f.name}`;
    if (f.size > MAKS) { gagal.push(`${f.name} (lebih dari 30 MB)`); continue; }
    const ext = f.name.split('.').pop().toLowerCase().replace('jpeg', 'jpg');
    const tampil = f.name.replace(/\.[^.]+$/, '').normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 100) || `Lagu ${Date.now()}`;
    try {
      const s = await r2p({ op: 'put', name: b64(tampil), ext, size: f.size });
      let r; try { r = await fetch(s.url, { method: 'PUT', headers: { 'Content-Type': s.headers['content-type'] }, body: f }); } catch { throw new Error('koneksi putus'); }
      if (!r.ok) throw new Error(`R2 ${r.status}`);
      ok++; urlCache.delete(s.file);
    } catch (e) { gagal.push(`${f.name} (${e.message})`); }
  }
  label.removeAttribute('aria-disabled');
  $('#unggah-status').textContent = [ok ? `${ok} file masuk.` : '', ditolak ? `${ditolak} file dilewati (bukan MP3/M4A/gambar; video MP4 ubah dulu jadi M4A).` : '', gagal.length ? `Gagal: ${gagal.join(', ')}` : ''].filter(Boolean).join(' ');
  if (gagal.length || !ok) goyang(label); else tanda(label, 'berhasil');
  await muatSemua().catch((e) => ($('#unggah-status').textContent = e.message));
}
async function hapus(path) {
  const t = laguDari(path);
  if (!t || contoh || !confirm(`Hapus "${t.title}" dari piringan pribadi? File di cloud ikut terhapus.`)) return;
  try {
    if (pemutar.kunci === t.path) { jeda(); pemutar.kunci = null; }
    await r2p({ op: 'hapus', files: [t.path, ...(t.cover ? [t.cover] : [])] });
    lagu = lagu.filter((x) => x.path !== path); q.lupakan(path);
    await simpan(A.lupakan(path));
    await muatSemua();
  } catch (e) { $('#unggah-status').textContent = e.message; getar([20, 40, 20]); }
}

// ---------- awal ----------
function gagalTampil(judul, pesan, masuk = false) {
  document.querySelector('.sampul').hidden = true; $('#gagal').hidden = false;
  if (masuk) { $('#gagal').className = ''; DK_GAGAL($('#gagal'), { taman: true, judul, ket: pesan, ke: [['Buka dasbor pemilik', '../../pemilik/']] }); return window.DK_GOOGLE?.pasang($('#gagal a')); }
  $('#gagal-judul').textContent = judul; $('#gagal-pesan').textContent = pesan;
}
async function muat() {
  if (!contoh && !C.SUPABASE_URL) return gagalTampil('Belum tersambung', 'Layanan belum tersambung.');
  token = await tokenPemilik();
  if (!token) return gagalTampil('Masuk dulu', 'Sesudah masuk, halaman ini terbuka lagi sendiri.', true);
  try {
    $('#gagal').hidden = true; document.querySelector('.sampul').hidden = false;
    $('#contoh').hidden = !contoh;
    await muatSemua();
    document.querySelector('.sampul').removeAttribute('aria-busy');
  } catch (e) { gagalTampil('Lagu belum bisa dibuka', e.message, e.message === PESAN.LOGIN); }
}

tt = new Turntable($('#tt'), { style: 'walnut', onToggle: toggle, onSeek: (ms) => { getar(12); krek(0.5); if (pemutar.kunci === kini) pemutar.geser(ms); } });
$('#putar').addEventListener('click', toggle);
$('#daftar').addEventListener('click', (e) => {
  const a = e.target.closest('[data-atur]'); if (a) return bukaLembar(a.dataset.atur);
  const li = e.target.closest('li[data-path]');
  if (e.target.closest('[data-suka]')) {
    const p = li.dataset.path, i = [...li.parentNode.children].indexOf(li); gantiSuka(p);
    const l = document.querySelectorAll('#daftar li'); l[Math.min(i, l.length - 1)]?.querySelector('[data-suka]')?.focus({ preventScroll: true }); return;
  }
  if (e.target.closest('[data-keluar]')) return void simpan(A.keluarkan(grup, li.dataset.path));
  const gs = e.target.closest('[data-geser]'); if (gs) return geserLagu(li.dataset.path, Number(gs.dataset.geser));
  if (li) putarDari(li.dataset.path, laguTampil());
});
$('#kelompok').addEventListener('click', (e) => {
  if (e.target.closest('[data-rak-baru]')) return bukaAlbum();
  const b = e.target.closest('[data-grup]'); if (b) { grup = b.dataset.grup; render(); }
});
document.querySelector('.tab-rak').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; grup = null; render(); } });
$('#kembali').addEventListener('click', () => { grup = null; render(); });
$('#putar-grup').addEventListener('click', () => { const isi = laguTampil(); if (isi.length) putarDari(isi[0].path, isi); });
$('#album-kembali').addEventListener('click', () => { grup = null; render(); });
$('#album-putar').addEventListener('click', () => { const l = isiAlbum(grup); if (l.length) putarDari(l[0].path, l); });
$('#album-acak').addEventListener('click', () => { const l = isiAlbum(grup); if (!l.length) return; if (!q.acak) setAcak(); putarDari(l[Math.floor(Math.random() * l.length)].path, l); });
$('#album-tambah').addEventListener('click', () => bukaPilih(grup));
$('#album-ubah').addEventListener('click', () => bukaAlbum(grup));
$('#album-susun').addEventListener('click', () => { menyusun = !menyusun; render(); });
$('#form-album').addEventListener('submit', () => simpanAlbum());
$('#album-batal').addEventListener('click', () => $('#lembar-album').close());
$('#album-hapus').addEventListener('click', hapusAlbum);
$('#album-foto').addEventListener('change', async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { sampulBaru = await kecilkan(f); $('#album-foto-info').textContent = 'Foto siap. Ketuk Simpan.'; } catch { $('#album-foto-info').textContent = 'Foto ini tidak bisa dibaca. Coba JPG atau PNG.'; } });
$('#album-foto-hapus').addEventListener('click', () => { sampulBaru = ''; $('#album-foto-info').textContent = 'Sampul kembali otomatis setelah disimpan.'; });
$('#pilih-cari').addEventListener('input', gambarPilih);
$('#pilih-cari').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); }); // Enter di kotak cari jangan menutup lembar
$('#pilih-daftar').addEventListener('change', (e) => { if (e.target.checked) dipilih.add(e.target.value); else dipilih.delete(e.target.value); hitungPilih(); });
$('#pilih-semua').addEventListener('click', () => { const l = calonLagu(), semua = l.every((t) => dipilih.has(t.path)); for (const t of l) if (semua) dipilih.delete(t.path); else dipilih.add(t.path); gambarPilih(); });
$('#form-pilih').addEventListener('submit', () => { const n = dipilih.size; if (n) simpan(A.masukkan(pilihUntuk, lagu.filter((t) => dipilih.has(t.path)).map((t) => t.path)), `${n} lagu masuk album.`); });
$('#pilih-batal').addEventListener('click', () => $('#lembar-pilih').close());
$('#lembar-depan').addEventListener('click', () => { $('#lembar').close(); antrekan(diatur, true); });
$('#lembar-antre').addEventListener('click', () => { $('#lembar').close(); antrekan(diatur, false); });
$('#antrean').addEventListener('click', () => { if (kini && !q.daftar.length) q.mulai(lagu.map((t) => t.path), kini); $('#lembar-antrean').showModal(); isiAntrean(); });
$('#antrean-tutup').addEventListener('click', () => $('#lembar-antrean').close());
$('#antrean-daftar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-buang]'), k = e.target.closest('[data-ke]');
  if (b) { q.buang(Number(b.dataset.buang)); tampilkan(); return; }
  if (!k) return;
  const n = Number(k.dataset.ke), l = q.berikutnya(), id = l[n]?.id; if (!id) return; // lompat: antrean di atasnya dilewati
  for (let i = 0; i <= n; i++) kini = q.lanjut();
  putaranKe = 1; tandaAcakUlang(); pemutar.kunci = null; tampilkan().then(mulai);
});
$('#antrean-simpan').addEventListener('click', () => {
  const isi = [kini, ...q.berikutnya(Infinity).map((x) => x.id)].filter((x) => laguDari(x)), id = crypto.randomUUID();
  const tgl = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long' });
  $('#lembar-antrean').close(); tab = 'rak'; grup = id; simpan(A.buat(id, `Antrean ${tgl}`, '', isi), 'Antrean tersimpan jadi album.'); bukaAlbum(id);
});
$('#timer').addEventListener('click', () => $('#lembar-timer').showModal());
$('#timer-tutup').addEventListener('click', () => $('#lembar-timer').close());
$('#lembar-timer').addEventListener('click', (e) => { const b = e.target.closest('[data-tidur]'); if (b) setTidur(b.dataset.tidur); });
$('#urutkan').value = urutkan;
$('#urutkan').addEventListener('change', (e) => { urutkan = e.target.value; localStorage.setItem('piringan-urut', urutkan); render(); });
// Bar kecil di bawah layar saat piringan tergulir ke atas.
new IntersectionObserver(([e]) => { $('#mini').classList.toggle('tampil', !e.isIntersecting && e.boundingClientRect.top < 0 && !!kini); }).observe($('.dek .transport'));
$('#mini-putar').addEventListener('click', toggle); $('#mini-berikut').addEventListener('click', () => geser(1));
$('#mini-info').addEventListener('click', () => scrollTo({ top: 0, behavior: kurangGerak.matches ? 'auto' : 'smooth' }));
$('#suka-kini').addEventListener('click', () => { if (kini) gantiSuka(kini); });
$('#cari').addEventListener('input', (e) => { cari = e.target.value; render(); });
$('#form-lembar').addEventListener('submit', () => simpanLembar());
$('#batal-lembar').addEventListener('click', () => $('#lembar').close());
$('#hapus-lagu').addEventListener('click', () => { $('#lembar').close(); hapus(diatur); });
$('#file').addEventListener('change', (e) => { if (e.target.files.length) unggah(e.target.files).finally(() => (e.target.value = '')); });
$('#coba-lagi').addEventListener('click', muat);
$('#keluar').addEventListener('click', () => { jeda(); try { localStorage.removeItem('dk-owner-sesi'); } catch {} location.reload(); });
$('#sebelum').addEventListener('click', () => geser(-1));
$('#tv-sebelum').addEventListener('click', () => geser(-1));
$('#tv-berikut-btn').addEventListener('click', () => geser(1));
$('#tv-putar').addEventListener('click', toggle);
$('#tv-karaoke').addEventListener('click', () => setKaraoke(!karaoke));
$('#tv-rak').addEventListener('click', () => setLayar(false));
$('#berikut').addEventListener('click', () => geser(1));
$('#karaoke').addEventListener('click', () => setKaraoke(!karaoke));
$('#layar').addEventListener('click', () => setLayar(!document.body.classList.contains('layar')));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('layar')) setLayar(false); });
for (const e of ['pointermove', 'pointerdown', 'keydown']) document.addEventListener(e, bangun, { passive: true });
// Remote TV (D-pad) / keyboard. WebView Android tidak punya navigasi spasial, jadi fokus dipindah sendiri MENURUT POSISI
// DI LAYAR: panah = elemen terdekat ke arah itu (kolom/baris yang lurus diutamakan). Kiri/kanan tanpa tombol terpilih =
// ganti lagu; OK/Enter tanpa tombol terpilih = putar/jeda; spasi = putar/jeda; K = karaoke; L = mode layar.
const BISA_FOKUS = 'button:not([disabled]), input:not([type=file]):not(.haptik), a[href]';
function pindahArah(arah) { // 'kiri' | 'kanan' | 'atas' | 'bawah'
  const ruang = document.querySelector('dialog[open]') || (document.body.classList.contains('layar') ? $('#tv') : document);
  const l = [...ruang.querySelectorAll(BISA_FOKUS)].filter((x) => x.getClientRects().length);
  const kini = document.activeElement;
  if (!l.includes(kini)) { (l.find((x) => x.id === 'tv-putar' || x.id === 'putar') || l[0])?.focus(); return; }
  const a = kini.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let terbaik = null, skor = Infinity;
  for (const x of l) {
    if (x === kini) continue;
    const b = x.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const s = arah === 'bawah' ? (by > a.bottom - 2 ? by - ay + Math.abs(bx - ax) * 2 : Infinity)
      : arah === 'atas' ? (by < a.top + 2 ? ay - by + Math.abs(bx - ax) * 2 : Infinity)
      : arah === 'kanan' ? (bx > a.right - 2 ? bx - ax + Math.abs(by - ay) * 3 : Infinity)
      : (bx < a.left + 2 ? ax - bx + Math.abs(by - ay) * 3 : Infinity);
    if (s < skor) { skor = s; terbaik = x; }
  }
  if (terbaik) { terbaik.focus(); terbaik.scrollIntoView?.({ block: 'nearest' }); }
}
// Tombol Back/Escape: tutup lembar atur, lalu keluar mode layar, lalu kembali dari satu kelompok. true = sudah ditangani;
// false = tidak ada yang ditutup (pembungkus TV boleh menutup aplikasi). Dipanggil juga oleh pembungkus WebView.
window.piringanKembali = () => {
  const d = document.querySelector('dialog[open]'); if (d) { d.close(); return true; }
  if (document.body.classList.contains('layar')) { setLayar(false); return true; }
  if (tab !== 'semua' && grup !== null) { grup = null; render(); return true; }
  return false;
};
// Tombol OK yang dipakai membuka aplikasi TV (atau OK yang ditahan) jangan sampai langsung memutar lagu.
const dimuat = performance.now();
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && (e.repeat || performance.now() - dimuat < 1500)) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') { if (window.piringanKembali()) e.preventDefault(); return; }
  const media = { MediaRewind: () => lompat(-10000), MediaFastForward: () => lompat(10000), MediaTrackNext: () => geser(1), MediaTrackPrevious: () => geser(-1) }[e.key];
  if (media) { e.preventDefault(); return media(); }
  if (e.target.classList?.contains('geser') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return; // ditangani bilah waktu
  const k = e.key.toLowerCase(), el = document.activeElement, adaFokus = el && el !== document.body;
  const ketik = e.target.closest?.('input:not([type=checkbox]), textarea');
  if (k === 'arrowdown' && el?.id === 'tv-geser') { e.preventDefault(); return $('#tv-putar').focus(); } // TV: turun dari bilah waktu = Putar
  if (k === 'arrowdown' || k === 'arrowup') { e.preventDefault(); return pindahArah(k === 'arrowdown' ? 'bawah' : 'atas'); }
  if (ketik) return; // di kolom isian, kiri/kanan/huruf tetap untuk mengetik
  if (k === 'arrowright' || k === 'arrowleft') { e.preventDefault(); return adaFokus || document.querySelector('dialog[open]') ? pindahArah(k === 'arrowright' ? 'kanan' : 'kiri') : geser(k === 'arrowright' ? 1 : -1); }
  if (document.querySelector('dialog[open]')) return;
  if ((k === 'enter' && !adaFokus) || (k === ' ' && el?.tagName !== 'BUTTON') || k === 'mediaplaypause') { e.preventDefault(); toggle(); }
  else if (k === 'k') setKaraoke(!karaoke);
  else if (k === 'l') setLayar(!document.body.classList.contains('layar'));
});
window.addEventListener('resize', () => { barisKini = -2; });
$('#karaoke').setAttribute('aria-pressed', String(karaoke)); $('#tv-karaoke').setAttribute('aria-pressed', String(karaoke)); $('#lirik-blok').hidden = !karaoke; $('#tv').classList.toggle('karaoke', karaoke);
if (qs.get('layar') === '1') setLayar(true, false); // buka langsung di mode layar (tanpa layar penuh: browser butuh ketukan)
pemutar.onended = laguSelesai; // ulang sesuai pilihan, lalu lanjut di antrean yang sama (kembali ke awal setelah lagu terakhir)
for (const b of [$('#acak'), $('#tv-acak')]) b.addEventListener('click', setAcak);
for (const b of [$('#ulang'), $('#tv-ulang')]) b.addEventListener('click', setUlang);
$('#lirik-cepat').addEventListener('click', () => geserLirik(500));
$('#lirik-lambat').addEventListener('click', () => geserLirik(-500));
tandaAcakUlang(); tandaBunyi();
$('#bunyi').addEventListener('click', () => { sfx = !sfx; localStorage.setItem('piringan-sfx', sfx ? '1' : '0'); tandaBunyi(); if (sfx) krek(); });
requestAnimationFrame(detak);
muat();
