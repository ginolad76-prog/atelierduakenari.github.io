// Pemutar acara (iPad/proyektor). Mengikuti vinyl_room_state lewat polling 1 detik (lihat CATATAN.md soal Realtime),
// memegang audio, melapor ack / lagu habis, dan menyinkronkan ulang setelah offline (pemutar menang).
// ?layar=1 → layar tanpa suara (proyektor), ?kios=1 → tombol disembunyikan.
// ?kru=1 → mode kru awam: satu tekan (ketuk layar atau tombol remote Bluetooth) = nyalakan + musik jalan; tombol disembunyikan.
import { rpc, urlFile, keadaan, posisiRuang, selisih, slug, qs, siap, contoh, bacaKode, simpanKode, uuid, $, esc, fmtWaktu, jagaLayar } from '../bersama/api.js';
import { Turntable } from '../bersama/vinyl.js';
import { Pemutar, sesiMedia } from '../bersama/audio.js';
import { proses, goyang, ganti } from '../bersama/interaksi.js';
import * as Simpanan from '../bersama/simpanan.js';

const layarSaja = qs.get('layar') === '1';
const modeKru = qs.get('kru') === '1';
if (qs.get('kios') === '1' || modeKru) document.body.classList.add('kios');
const pemutar = layarSaja ? null : new Pemutar('studio');
// Halaman contoh langsung terpasang: tamu demo tidak perlu tahu kode contoh01.
let kode = bacaKode('pemutar') || (contoh ? 'contoh01' : ''), paket = null, versi = -1, tt, online = false, pernahOffline = false, lokal = false, dilaporAkhir = null, antre = Promise.resolve();
const cadangan = new Map(); // alamat file → blob: URL lagu yang sedang/akan diputar
let tersimpan = new Set(), menyimpan = false, sampulKini = null; // alamat file yang sudah ada di perangkat ini

const playlist = () => paket?.playlist || [];
const posisiSekarang = () => (paket ? Math.min(posisiRuang(paket.state), paket.track?.duration_ms || Infinity) : 0);
const siapLokal = (t) => cadangan.has(t.r2_key) || tersimpan.has(t.r2_key);
function pegang(k, b) {
  cadangan.set(k, URL.createObjectURL(b));
  const kini = playlist().find((t) => t.id === pemutar.kunci)?.r2_key;
  for (const [x, u] of cadangan) if (cadangan.size > 3 && x !== k && x !== kini) { URL.revokeObjectURL(u); cadangan.delete(x); }
  return cadangan.get(k);
}
async function urlLagu(t) {
  if (cadangan.has(t.r2_key)) return cadangan.get(t.r2_key);
  const b = tersimpan.has(t.r2_key) && await Simpanan.blob(t.r2_key);
  return b ? pegang(t.r2_key, b) : (await urlFile(kode, [t.r2_key]))[t.r2_key];
}
async function siapkanBerikut(id) {
  const l = playlist(), i = l.findIndex((t) => t.id === id), nx = l[(i + 1) % l.length];
  if (!nx || siapLokal(nx)) return;
  try {
    const r = await fetch((await urlFile(kode, [nx.r2_key]))[nx.r2_key]);
    if (r.ok) pegang(nx.r2_key, await r.blob());
  } catch {}
}
// ---------- simpan semua lagu di perangkat ini ----------
function tampilSimpan() {
  const l = playlist(), n = l.filter((t) => tersimpan.has(t.r2_key)).length, lengkap = l.length > 0 && n === l.length;
  $('#simpan-semua').hidden = $('#simpan-kaki').hidden = layarSaja || !l.length || lengkap || (!online && !!n);
  $('#simpan-semua').textContent = n ? 'Simpan sisanya' : 'Simpan semua lagu';
  $('#simpan-ket').textContent = layarSaja || !l.length ? '' : lengkap ? `Semua ${n} lagu tersimpan. Musik tetap jalan tanpa internet.`
    : n ? `${n} dari ${l.length} lagu tersimpan.` : 'Simpan dulu supaya musik tetap jalan saat internet putus.';
}
async function simpanSemua() {
  if (menyimpan || layarSaja || !playlist().length) return;
  menyimpan = true; Simpanan.simpanKeadaan({ otomatis: true }); navigator.storage?.persist?.().catch(() => {});
  const l = playlist(), ambil = (k) => async () => (await urlFile(kode, [k]))[k];
  try {
    for (const [i, t] of l.entries()) {
      $('#simpan-ket').textContent = `Menyimpan lagu ${i + 1} dari ${l.length}`;
      try { await Simpanan.simpan(t.r2_key, ambil(t.r2_key)); if (t.cover_key) await Simpanan.simpan(t.cover_key, ambil(t.cover_key)).catch(() => {}); } catch (e) { console.warn('simpan', e.message); }
    }
    await Simpanan.rapikan(playlist().flatMap((t) => [t.r2_key, t.cover_key]));
  } finally { tersimpan = await Simpanan.daftar(); menyimpan = false; tampilSimpan(); }
}
const perintah = (cmd, payload = {}) => rpc('vinyl_command', { p_slug: slug, p_code: kode, p_cmd: cmd, p_payload: payload, p_expected: paket?.state.version ?? null, p_cmd_id: uuid(), p_label: 'Pemutar' }).then(terima);
const coba = (p) => p.catch((e) => console.warn(e.message));
// Tombol di layar dan remote Bluetooth: lewat server bila tersambung, langsung ke pemutar bila internet putus.
async function kendali(cmd, payload = {}) {
  const sendiri = () => { if (!paket.state.locked) return perintahLokal(cmd, payload); }; // kunci hanya menahan orang; lagu habis tetap lanjut
  if (pemutar && (lokal || !online) && paket) return sendiri();
  try { return await perintah(cmd, payload); } catch (e) { if (e.status || !pemutar) throw e; return sendiri(); }
}
const kendaliPutar = () => kendali(paket?.state.status === 'playing' ? 'PAUSE' : 'PLAY');
const lapor = (args) => rpc('vinyl_host', { p_slug: slug, p_code: kode, ...args }).catch(() => null);

async function renderInfo() {
  const st = paket.state, tr = paket.track, ev = paket.event, l = playlist();
  // Layar ini dilihat tamu: saat belum ada lagu, sapa tamu (bukan petunjuk untuk kru).
  ganti($('#judul'), tr ? tr.title : ev.vinyl.pesan_kosong || 'Sebentar lagi musik dimulai');
  ganti($('#artis'), tr ? tr.artist : '\u00a0');
  $('.info').classList.toggle('kosong', !tr);
  $('#tg').classList.toggle('main', st.status === 'playing');
  const i = l.findIndex((t) => t.id === tr?.id), nx = l.length && tr ? l[(i + 1) % l.length] : null;
  $('#berikut').innerHTML = nx && !ev.vinyl.tanpa_berikutnya ? `Berikutnya: <b>${esc(nx.title)}</b>` : '';
  let cover = null;
  if (tr?.cover_key && sampulKini?.k === tr.cover_key) cover = sampulKini.u;
  else if (tr?.cover_key) {
    const b = tersimpan.has(tr.cover_key) && await Simpanan.blob(tr.cover_key);
    if (b) { if (sampulKini) URL.revokeObjectURL(sampulKini.u); sampulKini = { k: tr.cover_key, u: URL.createObjectURL(b) }; cover = sampulKini.u; }
    else if (online || !lokal) cover = (await urlFile(kode, [tr.cover_key]).catch(() => ({})))[tr.cover_key];
  }
  tt.setLabel({ title: tr?.title || ev.title, sub: i >= 0 ? `A${i + 1}` : '', cover });
  if (tr) sesiMedia({ title: tr.title, artist: tr.artist, album: ev.title, cover, onPlay: () => coba(kendali('PLAY')), onPause: () => coba(kendali('PAUSE')), onNext: () => coba(kendali('NEXT')), onPrev: () => coba(kendali('PREV')) });
}

function terima(p) {
  if (!p) return;
  const baru = !paket || p.state.version !== paket.state.version || p.track?.id !== paket.track?.id;
  const ev = paket?.event, daftarLama = JSON.stringify(paket?.playlist), daftarBaru = JSON.stringify(p.playlist) !== daftarLama;
  const acaraBaru = !ev || JSON.stringify(ev) !== JSON.stringify(p.event);
  paket = p;
  if (acaraBaru) { terapkanAcara(); if (!baru) renderInfo(); }
  if (baru || acaraBaru || daftarBaru) Simpanan.simpanKeadaan({ paket: p });
  if (daftarBaru) { tampilSimpan(); if (Simpanan.bacaKeadaan().otomatis) simpanSemua(); }
  if (baru) antre = antre.then(() => jalankan(p)).catch((e) => console.warn('terapkan', e));
}
function terapkanAcara() {
  const ev = paket.event;
  DK_TEMA.terapkan(ev.theme);
  tt.setStyle(ev.vinyl.gaya || 'acara');
  tt.el.style.setProperty('--tt-font', getComputedStyle(document.documentElement).getPropertyValue('--tema-huruf-judul'));
  $('#acara').textContent = ev.title; $('#mulai-acara').textContent = ev.title;
  $('#pesan').textContent = (paket.phase === 'live' ? ev.vinyl.pesan_sambut : ev.vinyl.pesan_tutup) || '';
  document.title = `Pemutar · ${ev.title}`;
}
async function jalankan(p) {
  if (p !== paket || lokal) return;
  await terapkan(p);
  if (!layarSaja && p.state.version > versi) { versi = p.state.version; lapor({ p_type: 'ack', p_version: versi }); }
}
async function terapkan(p) {
  const st = p.state, tr = p.track;
  await renderInfo();
  pemutar?.setVolume(st.volume / 100);
  if (st.status === 'playing' && tr) {
    tt.setPlaying(true); const jatuh = tt.turunkan();
    if (pemutar) {
      if (pemutar.kunci !== tr.id) {
        await jatuh;
        await pemutar.putar({ kunci: tr.id, url: await urlLagu(tr), offsetMs: posisiSekarang(), crossfadeMs: p.event.vinyl.crossfade_ms ?? 3000 });
        dilaporAkhir = null; siapkanBerikut(tr.id);
      } else if (!pemutar.sedangMain()) await pemutar.lanjut();
      if (Math.abs(pemutar.posisiMs() - posisiSekarang()) > 1500) { pemutar.geser(posisiSekarang()); dilaporAkhir = null; }
    }
  } else {
    pemutar?.jeda(); tt.setPlaying(false);
    if (st.status === 'stopped' || !tr) tt.angkat(); else tt.turunkan();
  }
}

// Tanpa internet: pemutar memutuskan sendiri dan hanya memilih lagu yang ada di perangkat. Begitu tersambung, server mengikuti (resync).
function perintahLokal(cmd, { ms = 0 } = {}) {
  const l = playlist(), st = paket.state, main = st.status === 'playing', i = l.findIndex((t) => t.id === st.track_id);
  let t = l[i], offset = pemutar.kunci === t?.id ? pemutar.posisiMs() : st.offset_ms;
  if (cmd === 'NEXT' || cmd === 'PREV' || !t) {
    const arah = cmd === 'PREV' ? -1 : 1, urut = l.map((_, n) => l[(((i < 0 && arah > 0 ? -1 : i) + arah * (n + 1)) % l.length + l.length) % l.length]);
    t = urut.find(siapLokal) || t; offset = 0;
  }
  if (!t) return;
  if (cmd === 'SEEK') offset = ms;
  const jalan = cmd === 'PLAY' || (main && cmd !== 'PAUSE');
  lokal = true; // dilaporAkhir dibiarkan: lagu lama yang benar-benar habis saat lagu baru dimuat tidak boleh dihitung dua kali
  const p = paket = { ...paket, track: t, state: { ...st, track_id: t.id, status: jalan ? 'playing' : 'paused', offset_ms: offset, started_at: jalan ? Date.now() + selisih : null } };
  return (antre = antre.then(() => p === paket && terapkan(p)).catch((e) => console.warn('lokal', e)));
}
function akhirLagu(k) {
  if (!k || dilaporAkhir === k) return;
  dilaporAkhir = k;
  if (online && !lokal) lapor({ p_type: 'ended', p_track_id: k }).then((r) => (r ? terima(r) : perintahLokal('NEXT'))); else perintahLokal('NEXT');
}

function detak() {
  const tr = paket?.track;
  if (tr) {
    const pos = pemutar && pemutar.kunci === tr.id ? pemutar.posisiMs() : posisiSekarang(), dur = pemutar?.durasiMs() || tr.duration_ms;
    tt.setProgress(dur ? pos / dur : 0, dur);
    $('#bar').style.width = `${dur ? Math.min(100, (pos / dur) * 100) : 0}%`;
    $('#pos').textContent = fmtWaktu(pos); $('#dur').textContent = fmtWaktu(dur);
    const cf = paket.event.vinyl.crossfade_ms ?? 3000;
    if (pemutar && paket.state.status === 'playing' && dur && pemutar.sedangMain() && pos >= dur - cf - 250) akhirLagu(pemutar.kunci);
  }
  const lv = pemutar?.level();
  document.documentElement.style.setProperty('--level', lv == null ? (paket?.state.status === 'playing' ? 0.25 : 0) : Math.min(1, lv * 1.6).toFixed(3));
  requestAnimationFrame(detak);
}

async function tarik() {
  try {
    if (lokal && pemutar) {
      // Tersambung lagi setelah putus: pemutar menang, server mengikuti keadaan nyata.
      const r = await lapor({ p_type: 'resync', p_track_id: pemutar.kunci, p_status: pemutar.sedangMain() ? 'playing' : 'paused', p_position_ms: pemutar.posisiMs() });
      if (!r) throw new Error('offline');
      lokal = false; terima(r);
    } else {
      const r = await keadaan(kode, !layarSaja);
      if (pernahOffline && pemutar?.kunci && pemutar.sedangMain()) { lokal = true; pernahOffline = false; return tarik(); }
      if (!lokal) terima(r);
    }
    online = true; pernahOffline = false;
    $('#koneksi').dataset.s = 'ok'; $('#koneksi').textContent = layarSaja ? 'Layar tersambung' : 'Pemutar tersambung';
  } catch {
    online = false; pernahOffline = true;
    $('#koneksi').dataset.s = 'putus'; $('#koneksi').textContent = 'Koneksi putus · musik tetap jalan';
  }
  setTimeout(tarik, document.hidden && layarSaja ? 5000 : 1000);
}

let mulaiPutus = false; // dibuka tanpa internet dan musik tadinya sedang jalan: langsung lanjut
async function nyalakan() {
  $('#mulai-galat').textContent = '';
  try {
    await pemutar?.buka(); await jagaLayar(); $('#mulai').hidden = true; $('#panggung').hidden = false; tarik();
    // Mode kru: tekan yang sama langsung memutar. Setelah restart di tengah lagu, server sudah 'playing' jadi lagu lanjut dari posisinya.
    if (mulaiPutus) { mulaiPutus = false; perintahLokal('PLAY'); } else if (modeKru && !layarSaja && paket?.state.status !== 'playing') coba(kendali('PLAY'));
  }
  catch (e) { $('#mulai-galat').textContent = `Belum berhasil: ${e.message}. Ketuk sekali lagi.`; }
}

async function awal() {
  tt ||= new Turntable($('#tt'), { onToggle: () => coba(kendaliPutar()), onSeek: (ms) => coba(kendali('SEEK', { ms })) });
  if (!siap || !slug) { $('#mulai').hidden = false; $('#mulai-galat').textContent = 'Tautan pemutar belum lengkap. Minta ke pemilik acara.'; $('#nyalakan').disabled = true; return; }
  if (!kode) { $('#pasang-acara').textContent = slug; $('#pasang').hidden = false; $('#kode').focus(); return; }
  tersimpan = await Simpanan.daftar();
  try {
    try { paket = await keadaan(kode, false); online = true; Simpanan.simpanKeadaan({ paket }); }
    catch (e) {
      const p = Simpanan.bacaKeadaan().paket;
      if (e.status || layarSaja || !p?.playlist?.some((t) => tersimpan.has(t.r2_key))) throw e;
      online = false; mulaiPutus = p.state.status === 'playing' || modeKru;
      paket = { ...p, state: { ...p.state, status: 'paused', offset_ms: 0, started_at: null } };
      $('#mulai-galat').textContent = 'Internet putus. Lagu yang tersimpan tetap bisa diputar.';
    }
    terapkanAcara(); await renderInfo(); tampilSimpan();
    if (online && Simpanan.bacaKeadaan().otomatis) simpanSemua();
    if (layarSaja) $('#mulai-ket').textContent = 'Layar ini tanpa suara.';
    else if (modeKru) { $('#mulai-ket').textContent = 'Ketuk layar atau tekan tombol remote.'; $('#nyalakan').textContent = 'Mulai musik'; }
    $('#mulai').hidden = false;
  } catch (e) {
    // Hanya kode yang ditolak server yang dihapus; sinyal putus saat dibuka tidak melepas pemutar.
    if (!/Kode perangkat/i.test(e.message)) { $('#mulai').hidden = false; $('#mulai-galat').textContent = `${e.message} Mencoba lagi…`; $('#nyalakan').disabled = true; return setTimeout(() => { $('#nyalakan').disabled = false; $('#mulai').hidden = true; awal(); }, 3000); }
    simpanKode('pemutar', ''); kode = ''; Simpanan.hapusSemua(); $('#pasang-acara').textContent = slug; $('#pasang').hidden = false; $('#pasang-galat').textContent = e.message;
  }
}

$('#form-pasang').addEventListener('submit', async (e) => {
  e.preventDefault();
  const k = $('#kode').value.trim().toLowerCase();
  try {
    if (!(await proses(e.submitter, () => rpc('vinyl_device_ok', { p_slug: slug, p_code: k }).then((ok) => { if (!ok) throw new Error('kode'); return ok; })).catch(() => false))) throw new Error('Kode salah atau acaranya belum siap.');
    simpanKode('pemutar', k); kode = k; $('#pasang').hidden = true; awal();
  } catch (err) { $('#pasang-galat').textContent = err.message; goyang($('#kode')); }
});
const tekanNyalakan = () => { const b = $('#nyalakan'); if (b.disabled || b.classList.contains('memuat')) return; b.classList.add('memuat'); nyalakan().finally(() => b.classList.remove('memuat')); };
$('#nyalakan').addEventListener('click', tekanNyalakan);
// Satu tombol untuk kru: ketuk di mana saja di layar mulai, atau tekan tombol apa pun di remote Bluetooth/clicker
// (tekan tombol = izin bunyi dari browser). Tab/Escape dibiarkan untuk navigasi.
$('#mulai').addEventListener('click', (e) => { if (modeKru && !e.target.closest('button')) tekanNyalakan(); });
const TOMBOL = { ' ': 'TOGGLE', Enter: 'TOGGLE', MediaPlayPause: 'TOGGLE', k: 'TOGGLE', ArrowRight: 'NEXT', PageDown: 'NEXT', MediaTrackNext: 'NEXT', ArrowLeft: 'PREV', PageUp: 'PREV', MediaTrackPrevious: 'PREV' };
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, select')) return;
  if (!$('#mulai').hidden) { if (TOMBOL[e.key] || e.key === 'Unidentified') { e.preventDefault(); tekanNyalakan(); } return; }
  if ($('#panggung').hidden || layarSaja || !TOMBOL[e.key] || e.target.closest?.('button')) return;
  e.preventDefault(); const c = TOMBOL[e.key];
  coba(c === 'TOGGLE' ? kendaliPutar() : kendali(c));
});
$('#simpan-semua').addEventListener('click', simpanSemua); $('#simpan-kaki').addEventListener('click', (e) => proses(e.currentTarget, simpanSemua));
$('#transport').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const c = b.dataset.cmd; coba(proses(b, () => (c === 'TOGGLE' ? kendaliPutar() : kendali(c)))); });
$('#hemat').addEventListener('click', (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); tt.setHemat(on); });
$('#penuh').addEventListener('click', () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); });
// Lepas = kode dihapus dari perangkat ini; kode hanya tampil sekali, jadi tanya dulu supaya tidak terlepas di tengah acara.
$('#lepas').addEventListener('click', async () => { if (!confirm('Lepas pemutar ini? Musik berhenti, lagu tersimpan dihapus, dan memasang lagi butuh kode baru dari pemilik.')) return; simpanKode('pemutar', ''); await Simpanan.hapusSemua(); location.reload(); });
if (pemutar) {
  pemutar.onended = (k) => akhirLagu(k);
  pemutar.onstate = (s) => { if (s !== 'running') { $('#mulai').hidden = false; $('#mulai-ket').textContent = 'Suara terhenti. Ketuk untuk melanjutkan.'; } };
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
requestAnimationFrame(detak);
awal();
