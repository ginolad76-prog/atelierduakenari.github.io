// Remote WO: membaca keadaan ruang tiap detik, mengirim perintah dengan versi (anti bentrok) dan cmd_id (anti ketuk ganda).
import { rpc, urlFile, keadaan, posisiRuang, slug, siap, contoh, bacaKode, simpanKode, uuid, $, esc, fmtWaktu, kabar } from '../bersama/api.js';
import { proses, tanda, goyang, ganti } from '../bersama/interaksi.js';

// Halaman contoh langsung terpasang: tamu demo tidak perlu tahu kode contoh01.
let kode = bacaKode('remote') || (contoh ? 'contoh01' : ''), label = (() => { try { return localStorage.getItem(`vinyl-label-${slug}`) || 'Remote'; } catch { return 'Remote'; } })();
let paket, ackMaks = 0, menggeser = false, daftarSidik = '';

// el = tombol yang ditekan: spinner selama menunggu, cincin saat berhasil, goyang saat ditolak.
async function perintah(cmd, payload = {}, el = null) {
  try {
    await proses(el, async () => terapkan(await rpc('vinyl_command', { p_slug: slug, p_code: kode, p_cmd: cmd, p_payload: payload, p_expected: paket?.state.version ?? null, p_cmd_id: uuid(), p_label: label })));
    if (['PLAY', 'NEXT', 'PREV'].includes(cmd)) tanda($('#sampul'), 'gores', 600); // goresan DJ di piringan kecil
  } catch (e) { kabar(e.message, /Barusan/.test(e.message) ? 'info' : 'galat'); tarikSekali(); }
}

async function terapkan(p) {
  if (paket && p.state.version < paket.state.version) return;
  paket = p; ackMaks = Math.max(ackMaks, p.state.acked_version);
  const st = p.state, tr = p.track;
  $('#acara').textContent = p.event.title || slug;
  ganti($('#judul'), tr ? tr.title : 'Belum ada lagu');
  ganti($('#artis'), tr ? tr.artist : 'Pilih lagu dari daftar putar');
  $('#status-kini').textContent = { playing: 'Sedang diputar', paused: 'Dijeda', stopped: 'Berhenti' }[st.status];
  $('#tg').classList.toggle('main', st.status === 'playing'); $('#tg').setAttribute('aria-label', st.status === 'playing' ? 'Jeda' : 'Putar');
  $('#sampul').classList.toggle('main', st.status === 'playing');
  const cover = tr?.cover_key ? (await urlFile(kode, [tr.cover_key]).catch(() => ({})))[tr.cover_key] : null;
  $('#sampul').style.setProperty('--label', cover ? `url("${cover}")` : 'var(--accent)');
  if (document.activeElement !== $('#volume')) { $('#volume').value = st.volume; $('#vol-angka').textContent = st.volume; }
  $('#remote').classList.toggle('terkunci', st.locked);
  const c = $('#pemutar'); c.className = `chip ${p.host_online ? 'ok' : 'warn'}`; c.textContent = st.locked ? 'Dikunci pemilik' : p.host_online ? 'Pemutar aktif' : 'Pemutar offline';
  $('#remote').classList.toggle('offline', !p.host_online);
  const s = $('#sinkron'); const ok = ackMaks >= st.version;
  s.dataset.s = p.host_online && ok ? 'ok' : 'tunggu'; s.textContent = !p.host_online ? 'pemutar offline' : ok ? 'tersinkron' : 'mengirim…';
  const sidik = p.playlist.map((t) => t.id + t.title + (t.moment || '')).join();
  if (sidik !== daftarSidik) { daftarSidik = sidik; renderDaftar(); }
  for (const li of document.querySelectorAll('#antre li')) li.classList.toggle('aktif', li.dataset.id === tr?.id);
}
function renderDaftar() {
  const l = paket.playlist;
  $('#antre').innerHTML = l.length ? l.map((t, i) => `<li data-id="${t.id}"><button type="button" data-play="${t.id}"><span class="no">A${i + 1}</span>
    <span><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span><span class="d">${fmtWaktu(t.duration_ms)}</span></button></li>`).join('')
    : '<li class="kosong"><strong>Daftar putar kosong</strong>Pemilik belum mengunggah lagu yang boleh diputar di acara.</li>';
  const m = l.filter((t) => t.moment);
  $('#blok-momen').hidden = !m.length;
  $('#momen').innerHTML = m.map((t) => `<button class="btn" type="button" data-play="${t.id}"><span>${esc(t.moment)}</span>${esc(t.title)}</button>`).join('');
}
function detak() {
  if (paket?.track && !menggeser) {
    const dur = paket.track.duration_ms, pos = Math.min(dur, posisiRuang(paket.state));
    $('#geser').value = dur ? Math.round((pos / dur) * 1000) : 0; $('#pos').textContent = fmtWaktu(pos); $('#dur').textContent = fmtWaktu(dur);
  }
  requestAnimationFrame(detak);
}
async function tarikSekali() { try { await terapkan(await keadaan(kode)); } catch (e) { $('#pemutar').className = 'chip bad'; $('#pemutar').textContent = 'Remote terputus'; } }
async function tarik() { await tarikSekali(); setTimeout(tarik, document.hidden ? 5000 : 1000); }

// Layar gagal bersama; pesan yang sama tidak dibacakan ulang saat halaman mencoba lagi sendiri.
function gagal(judul, ket, lain) {
  const g = $('#gagal'); if (!g.hidden && g.dataset.ket === ket) return;
  g.hidden = false; g.dataset.ket = ket; DK_GAGAL(g, { judul, ket, taman: true, ...lain });
}
async function awal() {
  if (!siap || !slug) return gagal('Tautan remote belum lengkap', 'Minta tautan remote ke pemilik acara, lalu buka lagi di sini.', { ke: [['Coba remote contoh', '?contoh=1'], ['Buka dasbor pemilik', '../../pemilik/']] });
  if (!kode) { $('#pasang-acara').textContent = slug; $('#pasang').hidden = false; return; }
  try { await terapkan(await keadaan(kode)); $('#nama-hp').textContent = label; $('#gagal').hidden = true; document.documentElement.classList.remove('dk-taman'); $('#remote').hidden = false; $('#remote').removeAttribute('aria-busy'); tarik(); }
  catch (e) {
    // Hanya kode yang ditolak server yang dihapus; sinyal putus saat dibuka tidak melepas ponsel.
    if (!/Kode perangkat/i.test(e.message)) { gagal('Remote belum tersambung', `${e.message} Halaman ini juga mencoba sendiri.`, { ulang: true }); return setTimeout(awal, 3000); }
    $('#gagal').hidden = true; document.documentElement.classList.remove('dk-taman'); simpanKode('remote', ''); kode = ''; $('#pasang-acara').textContent = slug; $('#pasang').hidden = false; $('#pasang-galat').textContent = e.message;
  }
}

$('#pasang').addEventListener('submit', async (e) => {
  e.preventDefault();
  const k = $('#kode').value.trim().toLowerCase();
  try {
    if (!(await proses(e.submitter, () => rpc('vinyl_device_ok', { p_slug: slug, p_code: k }).then((ok) => { if (!ok) throw new Error('kode'); return ok; })).catch(() => false))) throw new Error('Kode salah, acara belum tayang, atau Lagu Acara belum aktif untuk acara ini.');
    label = $('#label').value.trim() || 'Remote';
    try { localStorage.setItem(`vinyl-label-${slug}`, label); } catch {}
    simpanKode('remote', k); kode = k; $('#pasang').hidden = true; awal();
  } catch (err) { $('#pasang-galat').textContent = err.message; goyang($('#kode')); }
});
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-cmd]'); if (c) return perintah(c.dataset.cmd === 'TOGGLE' ? (paket?.state.status === 'playing' ? 'PAUSE' : 'PLAY') : c.dataset.cmd, {}, c);
  const p = e.target.closest('[data-play]'); if (p) return perintah('PLAY', { track_id: p.dataset.play }, p);
});
const geser = $('#geser');
geser.addEventListener('input', () => { menggeser = true; $('#pos').textContent = fmtWaktu((geser.value / 1000) * (paket?.track?.duration_ms || 0)); });
geser.addEventListener('change', () => { menggeser = false; perintah('SEEK', { ms: Math.round((geser.value / 1000) * (paket?.track?.duration_ms || 0)) }); });
$('#volume').addEventListener('input', (e) => { $('#vol-angka').textContent = e.target.value; });
$('#volume').addEventListener('change', (e) => perintah('VOLUME', { volume: Number(e.target.value) }));
// Kode hanya tampil sekali: tanya dulu supaya ponsel tidak terlepas karena salah ketuk.
$('#lepas').addEventListener('click', () => { if (!confirm('Lepas ponsel ini dari acara? Perlu kode perangkat baru dari pemilik untuk memasang lagi.')) return; simpanKode('remote', ''); location.reload(); });
requestAnimationFrame(detak);
awal();
