// Pemutar acara (iPad/proyektor). Mengikuti vinyl_room_state lewat polling 1 detik (lihat CATATAN.md soal Realtime),
// memegang audio, melapor ack / lagu habis, dan menyinkronkan ulang setelah offline (pemutar menang).
// ?layar=1 → layar tanpa suara (proyektor), ?kios=1 → tombol disembunyikan.
// ?kru=1 → mode kru awam: satu tekan (ketuk layar atau tombol remote Bluetooth) = nyalakan + musik jalan; tombol disembunyikan.
import { rpc, urlFile, keadaan, posisiRuang, slug, qs, siap, contoh, bacaKode, simpanKode, uuid, $, esc, fmtWaktu, jagaLayar } from '../bersama/api.js';
import { Turntable } from '../bersama/vinyl.js';
import { Pemutar, sesiMedia } from '../bersama/audio.js';
import { proses, goyang, ganti } from '../bersama/interaksi.js';

const layarSaja = qs.get('layar') === '1';
const modeKru = qs.get('kru') === '1';
if (qs.get('kios') === '1' || modeKru) document.body.classList.add('kios');
const pemutar = layarSaja ? null : new Pemutar('studio');
// Halaman contoh langsung terpasang: tamu demo tidak perlu tahu kode contoh01.
let kode = bacaKode('pemutar') || (contoh ? 'contoh01' : ''), paket = null, versi = -1, tt, online = false, pernahOffline = false, lokal = false, dilaporAkhir = null, antre = Promise.resolve();
const cadangan = new Map(); // id lagu → blob: URL lagu berikutnya, supaya tetap jalan saat Wi-Fi gedung putus

const playlist = () => paket?.playlist || [];
const posisiSekarang = () => (paket ? Math.min(posisiRuang(paket.state), paket.track?.duration_ms || Infinity) : 0);
const urlLagu = async (t) => cadangan.get(t.id) || (await urlFile(kode, [t.r2_key]))[t.r2_key];
async function siapkanBerikut(id) {
  const l = playlist(), i = l.findIndex((t) => t.id === id), nx = l[(i + 1) % l.length];
  if (!nx || cadangan.has(nx.id)) return;
  try {
    const b = await (await fetch((await urlFile(kode, [nx.r2_key]))[nx.r2_key])).blob();
    cadangan.set(nx.id, URL.createObjectURL(b));
    for (const [k, u] of cadangan) if (cadangan.size > 3 && k !== nx.id && k !== pemutar.kunci) { URL.revokeObjectURL(u); cadangan.delete(k); }
  } catch {}
}
const perintah = (cmd, payload = {}) => rpc('vinyl_command', { p_slug: slug, p_code: kode, p_cmd: cmd, p_payload: payload, p_expected: paket?.state.version ?? null, p_cmd_id: uuid(), p_label: 'Pemutar' }).then(terima);
const coba = (p) => p.catch((e) => console.warn(e.message));
const lapor = (args) => rpc('vinyl_host', { p_slug: slug, p_code: kode, ...args }).catch(() => null);

async function renderInfo() {
  const st = paket.state, tr = paket.track, ev = paket.event, l = playlist();
  // Layar ini dilihat tamu: saat belum ada lagu, sapa tamu (bukan petunjuk untuk kru).
  ganti($('#judul'), tr ? tr.title : 'Sebentar lagi musik dimulai');
  ganti($('#artis'), tr ? tr.artist : '\u00a0');
  $('.info').classList.toggle('kosong', !tr);
  $('#tg').classList.toggle('main', st.status === 'playing');
  const i = l.findIndex((t) => t.id === tr?.id), nx = l.length && tr ? l[(i + 1) % l.length] : null;
  $('#berikut').innerHTML = nx ? `Berikutnya: <b>${esc(nx.title)}</b>` : '';
  const cover = tr?.cover_key ? (await urlFile(kode, [tr.cover_key]).catch(() => ({})))[tr.cover_key] : null;
  tt.setLabel({ title: tr?.title || ev.title, sub: i >= 0 ? `A${i + 1}` : '', cover });
  if (tr) sesiMedia({ title: tr.title, artist: tr.artist, album: ev.title, cover, onPlay: () => coba(perintah('PLAY')), onPause: () => coba(perintah('PAUSE')), onNext: () => coba(perintah('NEXT')), onPrev: () => coba(perintah('PREV')) });
}

function terima(p) {
  if (!p) return;
  const baru = !paket || p.state.version !== paket.state.version || p.track?.id !== paket.track?.id;
  const ev = paket?.event;
  paket = p;
  if (!ev || JSON.stringify(ev) !== JSON.stringify(p.event)) terapkanAcara();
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
      if (Math.abs(pemutar.posisiMs() - posisiSekarang()) > 1500) pemutar.geser(posisiSekarang());
    }
  } else {
    pemutar?.jeda(); tt.setPlaying(false);
    if (st.status === 'stopped' || !tr) tt.angkat(); else tt.turunkan();
  }
  if (!layarSaja && st.version > versi) { versi = st.version; lapor({ p_type: 'ack', p_version: st.version }); }
}

async function lanjutLokal() {
  const l = playlist(), i = l.findIndex((t) => t.id === pemutar.kunci), nx = l[(i + 1) % l.length];
  if (!nx) return;
  lokal = true;
  paket = { ...paket, track: nx, state: { ...paket.state, track_id: nx.id, status: 'playing', offset_ms: 0, started_at: Date.now() } };
  renderInfo();
  await pemutar.putar({ kunci: nx.id, url: await urlLagu(nx), crossfadeMs: paket.event.vinyl.crossfade_ms ?? 3000 }).catch(() => {});
  dilaporAkhir = null; siapkanBerikut(nx.id);
}
function akhirLagu(k) {
  if (!k || dilaporAkhir === k) return;
  dilaporAkhir = k;
  if (online) lapor({ p_type: 'ended', p_track_id: k }).then(terima); else lanjutLokal();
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
      terima(r);
    }
    online = true; pernahOffline = false;
    $('#koneksi').dataset.s = 'ok'; $('#koneksi').textContent = layarSaja ? 'Layar tersambung' : 'Pemutar tersambung';
  } catch {
    online = false; pernahOffline = true;
    $('#koneksi').dataset.s = 'putus'; $('#koneksi').textContent = 'Koneksi putus · musik tetap jalan';
  }
  setTimeout(tarik, document.hidden && layarSaja ? 5000 : 1000);
}

async function nyalakan() {
  $('#mulai-galat').textContent = '';
  try {
    await pemutar?.buka(); await jagaLayar(); $('#mulai').hidden = true; $('#panggung').hidden = false; tarik();
    // Mode kru: tekan yang sama langsung memutar. Setelah restart di tengah lagu, server sudah 'playing' jadi lagu lanjut dari posisinya.
    if (modeKru && !layarSaja && paket?.state.status !== 'playing') coba(perintah('PLAY'));
  }
  catch (e) { $('#mulai-galat').textContent = `Belum berhasil: ${e.message}. Ketuk sekali lagi.`; }
}

async function awal() {
  tt ||= new Turntable($('#tt'), { onToggle: () => coba(perintah(paket?.state.status === 'playing' ? 'PAUSE' : 'PLAY')), onSeek: (ms) => coba(perintah('SEEK', { ms })) });
  if (!siap || !slug) { $('#mulai').hidden = false; $('#mulai-galat').textContent = 'Alamat pemutar tidak lengkap (?e=...).'; $('#nyalakan').disabled = true; return; }
  if (!kode) { $('#pasang-acara').textContent = slug; $('#pasang').hidden = false; $('#kode').focus(); return; }
  try {
    paket = await keadaan(kode, false); terapkanAcara(); await renderInfo();
    if (layarSaja) $('#mulai-ket').textContent = 'Mode layar: tanpa suara, menampilkan lagu yang sedang diputar.';
    else if (modeKru) { $('#mulai-ket').textContent = 'Tekan tombol remote atau ketuk di mana saja. Musik langsung jalan.'; $('#nyalakan').textContent = 'Mulai musik'; }
    $('#mulai').hidden = false;
  } catch (e) {
    // Hanya kode yang ditolak server yang dihapus; sinyal putus saat dibuka tidak melepas pemutar.
    if (!/Kode perangkat/i.test(e.message)) { $('#mulai').hidden = false; $('#mulai-galat').textContent = `${e.message} Mencoba lagi…`; $('#nyalakan').disabled = true; return setTimeout(() => { $('#nyalakan').disabled = false; $('#mulai').hidden = true; awal(); }, 3000); }
    simpanKode('pemutar', ''); kode = ''; $('#pasang-acara').textContent = slug; $('#pasang').hidden = false; $('#pasang-galat').textContent = e.message;
  }
}

$('#form-pasang').addEventListener('submit', async (e) => {
  e.preventDefault();
  const k = $('#kode').value.trim().toLowerCase();
  try {
    if (!(await proses(e.submitter, () => rpc('vinyl_device_ok', { p_slug: slug, p_code: k }).then((ok) => { if (!ok) throw new Error('kode'); return ok; })).catch(() => false))) throw new Error('Kode salah, acara belum tayang, atau Lagu Acara belum aktif untuk acara ini.');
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
  coba(perintah(c === 'TOGGLE' ? (paket?.state.status === 'playing' ? 'PAUSE' : 'PLAY') : c));
});
$('#transport').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const c = b.dataset.cmd; coba(proses(b, () => perintah(c === 'TOGGLE' ? (paket?.state.status === 'playing' ? 'PAUSE' : 'PLAY') : c))); });
$('#hemat').addEventListener('click', (e) => { const on = e.currentTarget.getAttribute('aria-pressed') !== 'true'; e.currentTarget.setAttribute('aria-pressed', String(on)); tt.setHemat(on); });
$('#penuh').addEventListener('click', () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); });
// Lepas = kode dihapus dari perangkat ini; kode hanya tampil sekali, jadi tanya dulu supaya tidak terlepas di tengah acara.
$('#lepas').addEventListener('click', () => { if (!confirm('Lepas pemutar ini dari acara? Musik berhenti dan perlu kode perangkat baru dari pemilik untuk memasang lagi.')) return; simpanKode('pemutar', ''); location.reload(); });
if (pemutar) {
  pemutar.onended = (k) => akhirLagu(k);
  pemutar.onstate = (s) => { if (s !== 'running') { $('#mulai').hidden = false; $('#mulai-ket').textContent = 'Suara berhenti karena sistem (misalnya panggilan masuk). Ketuk untuk melanjutkan.'; } };
}
requestAnimationFrame(detak);
awal();
