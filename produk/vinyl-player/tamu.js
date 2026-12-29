// Halaman tamu: ?acara=<slug>&k=<kunci dengar>. Tema acara dari events.config.theme (DK_TEMA). Mode audio "saku":
// tetap bunyi saat layar HP terkunci.
import { rpc, urlFile, slug, qs, siap, contoh, $, esc, fmtWaktu } from './bersama/api.js';
import { Turntable } from './bersama/vinyl.js';
import { Pemutar, sesiMedia } from './bersama/audio.js';
import { tanda, getar, ganti } from './bersama/interaksi.js';

const kunci = qs.get('k') || (contoh ? 'contoh1234' : '');
const FASE = { live: 'Lagu untuk hari kami', keepsake: 'Piringan kenangan', ended: 'Arsip sudah ditutup' };
const pemutar = new Pemutar('saku');
let data, lagu = [], idx = 0, url = {}, tt, berputar = false, sibuk = false;

async function render() {
  const ev = data.event, th = DK_TEMA.terapkan(ev.theme);
  document.body.style.setProperty('--pola', DK_TEMA.pola({ huruf: DK_TEMA.inisial(ev.names), bingkai: th.bingkai, warna: th.fg, alpha: 0.05 }));
  const [a, b] = ev.names || [];
  document.title = `${[a, b].filter(Boolean).join(' & ') || 'Lagu Acara'} · Lagu Acara`;
  $('#fase').textContent = FASE[data.phase];
  $('#nama').innerHTML = b ? `${esc(a)}<span class="dan">&amp;</span>${esc(b)}` : esc(a || 'Lagu Acara');
  $('#pesan').textContent = (data.phase === 'live' ? ev.vinyl.pesan_sambut : ev.vinyl.pesan_tutup) || '';
  $('#contoh').hidden = !ev.is_sample;
  $("#kredit").hidden = ev.kredit === false;
  lagu = data.tracks;
  idx = Math.max(0, lagu.findIndex((t) => t.id === ev.vinyl.lagu_tema));
  url = lagu.length ? await urlFile(kunci, lagu.map((t) => t.cover_key)) : {};
  $('#judul-sisi').textContent = data.phase === 'keepsake' ? 'Sisi A · Kenangan' : 'Sisi A';
  $('#daftar').innerHTML = lagu.length ? lagu.map((t, i) => `<li data-i="${i}"><button type="button"><span class="no">A${i + 1}</span>
      <span class="t"><strong>${esc(t.title)}</strong><small>${t.moment ? `<span class="momen">${esc(t.moment)}</span> · ` : ''}${esc(t.artist)}</small></span>
      <span class="d">${fmtWaktu(t.duration_ms)}</span></button></li>`).join('')
    : `<li class="kosong">${data.phase === 'ended' ? 'Masa simpan piringan ini sudah berakhir.' : 'Lagu belum dipilih oleh pasangan.'}</li>`;
  $('#putar').disabled = !lagu.length;
  if (!lagu.length) $('#petunjuk').textContent = '';
  tt.setStyle(ev.vinyl.gaya || 'acara');
  tt.el.style.setProperty('--tt-font', getComputedStyle(document.documentElement).getPropertyValue('--tema-huruf-judul'));
  tampilkan();
  document.querySelector('.sampul').removeAttribute('aria-busy');
  // Bilah browser di HP ikut warna latar tema acara.
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--tema-bg').trim() || '#17120F';
}

function tampilkan() {
  const t = lagu[idx];
  ganti($('#judul'), t ? t.title : '—');
  const cover = t && url[t.cover_key];
  tt.setLabel({ title: t ? t.title : '', sub: t ? `A${idx + 1}` : '', cover });
  tandaiDaftar();
  if (t) sesiMedia({ title: t.title, artist: t.artist, album: document.title, cover, onPlay: () => mulai(), onPause: () => jeda(), onNext: () => pilih(idx + 1), onPrev: () => pilih(idx - 1) });
}
function tandaiDaftar() {
  for (const li of document.querySelectorAll('#daftar li[data-i]')) { const ya = Number(li.dataset.i) === idx; li.classList.toggle('aktif', ya); li.classList.toggle('berputar', ya && berputar); }
}
function setMain(on) {
  berputar = on; tandaiDaftar(); $('#putar').classList.toggle('main', on); $('#putar').setAttribute('aria-label', on ? 'Jeda' : 'Putar');
  tt.setPlaying(on); if (on) $('#petunjuk').classList.add('hilang');
}
const urlLagu = async (t) => (await urlFile(kunci, [t.r2_key]))[t.r2_key];

// Dipanggil langsung dari ketukan, supaya iOS menganggap play() dari tamu.
async function mulai() {
  if (sibuk || !lagu.length) return;
  sibuk = true;
  const tombol = $('#putar'), tunggu = setTimeout(() => tombol.classList.add('memuat'), 150); // spinner bila lagu lambat dimuat
  try {
    const t = lagu[idx];
    if (pemutar.kunci === t.id) { const p = pemutar.lanjut(); tt.turunkan(); await p; }
    else { tt.turunkan(); await pemutar.putar({ kunci: t.id, url: await urlLagu(t) }); }
    setMain(true); tanda(tombol, 'berhasil');
  } catch {
    tanda(tombol, 'gagal', 500); getar([20, 40, 20]);
    setMain(false); tt.angkat(); $('#petunjuk').classList.remove('hilang');
    $('#petunjuk').textContent = 'Lagu belum bisa diputar. Periksa koneksi lalu ketuk lagi.';
  } finally { sibuk = false; clearTimeout(tunggu); tombol.classList.remove('memuat'); }
}
function jeda() { pemutar.jeda(); setMain(false); }
const toggle = () => (berputar ? jeda() : mulai());
async function pilih(i) { if (!lagu.length) return; idx = (i + lagu.length) % lagu.length; tampilkan(); pemutar.kunci = null; await mulai(); }

function detak() {
  const t = lagu[idx];
  if (t) {
    const pos = pemutar.kunci === t.id ? pemutar.posisiMs() : 0, dur = pemutar.durasiMs() || t.duration_ms;
    tt.setProgress(dur ? pos / dur : 0, dur); $('#garis').style.transform = `scaleX(${dur ? Math.min(1, pos / dur) : 0})`; $('#waktu').textContent = `${fmtWaktu(pos)} / ${fmtWaktu(dur)}`;
  }
  requestAnimationFrame(detak);
}
async function venue() {
  if (data?.phase !== 'live' || document.hidden) return;
  try { const r = await rpc('vinyl_public', { p_slug: slug, p_key: kunci }); const np = r?.now_playing; $('#venue').hidden = !np; if (np) $('#venue').innerHTML = `Sedang diputar di ruang acara: <b>${esc(np.title)}</b>`; } catch {}
}
// Tautan salah: mencoba lagi tidak menolong, jadi beri contoh dan jalan ke website. Selain itu: coba lagi tanpa memuat ulang halaman.
function gagal(judul, ket, tautanSalah) {
  document.querySelector('.sampul').hidden = true; $('#gagal').hidden = false;
  document.querySelector('meta[name=theme-color]').content = '#3A1219';
  DK_GAGAL($('#gagal-isi'), { judul, ket, ...(tautanSalah ? { ke: [['Dengar contohnya', '?contoh=1'], ['Lihat Atelier Dua Kenari', '../../website/?dari=lagu-acara']] } : { ulang: muat }) });
}

async function muat() {
  if (!siap) return gagal('Lagu belum bisa dibuka', 'Layanan belum tersambung. Coba lagi sebentar lagi.');
  if (!slug || !kunci) return gagal('Tautan lagunya belum lengkap', 'Buka lagi dari undangan, atau pindai ulang QR di tempat acara.', true);
  try {
    data = await rpc('vinyl_public', { p_slug: slug, p_key: kunci });
    if (!data) return gagal('Tautan ini sudah tidak berlaku', 'Minta tautan terbaru ke pengantin.', true);
    if (data.event.vinyl.tamu_tutup) return gagal('Lagunya sedang ditutup', 'Pengantin menutup daftar lagu ini dulu. Coba buka lagi nanti.');
    $('#gagal').hidden = true; document.querySelector('.sampul').hidden = false;
    await render();
    if (lagu.length) urlLagu(lagu[idx]).then((u) => pemutar.putar({ kunci: lagu[idx].id, url: u, main: false })).catch(() => {});
    venue(); setInterval(venue, 20e3);
  } catch (e) { gagal('Lagu belum bisa dibuka', e.message); }
}

tt = new Turntable($('#tt'), { onToggle: toggle, onSeek: (ms) => { if (pemutar.kunci === lagu[idx]?.id) pemutar.geser(ms); } });
$('#putar').addEventListener('click', toggle);
$('#daftar').addEventListener('click', (e) => { const li = e.target.closest('li[data-i]'); if (li) pilih(Number(li.dataset.i)); });
pemutar.onended = () => { if (idx < lagu.length - 1) pilih(idx + 1); else { setMain(false); tt.angkat(); } };
requestAnimationFrame(detak);
muat();
