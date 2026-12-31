// Dasbor pemilik Lagu Acara: ?acara=<slug>. Login dari dasbor pemilik (dk-owner-sesi). Data dijaga RLS (events.owner).
// Unggah memakai kode perangkat khusus dasbor (device_new) karena r2-sign PUT menerima kode perangkat.
import { rpc, rest, r2, tokenPemilik, slug, siap, contoh, $, esc, fmtWaktu, kabar } from '../bersama/api.js';
import { proses, tanda, goyang } from '../bersama/interaksi.js';

const C = window.UNDANGAN_CONFIG || {};
const HAK = { private_event: 'Lagu umum · acara privat', original_artist_owned: 'Karya sendiri', royalty_free_certified: 'Bebas royalti', commercial_licensed: 'Berlisensi LMKN', personal_private: 'Hanya pribadi' };
const VENUE = new Set(['private_event', 'commercial_licensed', 'original_artist_owned', 'royalty_free_certified']);
const PUBLIK = new Set(['private_event', 'original_artist_owned', 'royalty_free_certified']);
const GAYA = {
  acara: { nama: 'Tema acara', bg: '#d9d4c8', arm: '#8d8d88', lbl: '#5E1C26' },
  walnut: { nama: 'Walnut & kuningan', bg: 'repeating-linear-gradient(92deg,#5b3a22 0 6px,#4e3120 6px 14px)', arm: '#d6b46a', lbl: '#efe4cc' },
  minimal: { nama: 'Minimalis', bg: '#e9e7e1', arm: '#1d1d1f', lbl: '#e2531c' },
  kissaten: { nama: 'Kissaten', bg: '#3b2a1e', arm: '#b89a63', lbl: '#e9e1cf' },
};
let token, ev, lagu = [], sembunyi = [], bisaGanti = false, sampul = {}, worker, kerja = 0;
const antre = [];
const kodeDasbor = () => { try { return localStorage.getItem(`vinyl-kode-dasbor-${slug}`) || ''; } catch { return ''; } };

async function urlPemilik(files) {
  const perlu = files.filter((f) => f && !sampul[f]);
  if (!perlu.length) return;
  const r = await fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'pemilik', slug, files: perlu.slice(0, 200) }) }).catch(() => null);
  if (r?.ok) Object.assign(sampul, (await r.json()).urls);
}

async function muatAcara() {
  const a = await rest(`events?slug=eq.${encodeURIComponent(slug)}&select=id,config,status`, { token });
  if (!a?.length) throw new Error('Acara tidak ditemukan atau bukan milik akun ini.');
  ev = a[0];
}
async function muatLagu() {
  const semua = await rest(`vinyl_tracks?event_id=eq.${ev.id}&order=position,created_at`, { token });
  lagu = semua.filter((t) => !t.hidden); sembunyi = semua.filter((t) => t.hidden);
  bisaGanti = semua.some((t) => 'sebelum' in t); // kolom ini ada setelah supabase/ganti-lagu.sql dipasang; sebelum itu tombolnya tidak muncul
  await urlPemilik(semua.map((t) => t.cover_key)).catch(() => {});
  renderLagu();
}
async function muatRuang() {
  const r = (await rest(`vinyl_room_state?event_id=eq.${ev.id}&select=status,track_id,locked,host_seen_at`, { token }).catch(() => []))[0];
  const t = lagu.find((x) => x.id === r?.track_id), on = r?.host_seen_at && Date.now() - Date.parse(r.host_seen_at) < 10e3;
  $('#kini-judul').textContent = t ? t.title : 'Belum ada yang diputar';
  $('#kini-artis').textContent = t ? `${{ playing: 'Sedang diputar', paused: 'Dijeda', stopped: 'Berhenti' }[r.status]} · ${t.artist}` : '';
  $('#piring-mini').classList.toggle('main', r?.status === 'playing');
  $('#piring-mini').style.setProperty('--label', t?.cover_key && sampul[t.cover_key] ? `url("${sampul[t.cover_key]}")` : 'var(--accent)');
  const c = $('#status-pemutar'); c.className = `chip ${on ? 'ok' : 'warn'}`; c.textContent = on ? 'Pemutar aktif' : 'Pemutar offline';
  if (document.activeElement !== $('#kunci')) $('#kunci').checked = !!r?.locked;
}

function tampilLink(l) { $('#tautan-tamu').textContent = l; $('#tautan-tamu').hidden = $('#salin-link').hidden = false; $('#buat-link').textContent = 'Ganti link'; }
function render() {
  const cfg = ev.config || {}, v = cfg.vinyl || {}, names = cfg.names || [];
  const judul = names.filter(Boolean).join(' & ') || slug;
  document.title = `Lagu Acara · ${judul}`; $('#judul-acara').textContent = judul;
  const aktif = cfg.paket && 'vinyl-player' in cfg.paket;
  $('#peringatan-paket').hidden = aktif && ev.status === 'live';
  $('#peringatan-paket').textContent = !aktif ? 'Lagu Acara belum ada di paket acara ini. Tambahkan di dasbor pemilik.' : 'Acara belum tayang, jadi lagu belum bisa diunggah atau diputar.';
  for (const [id, p, x] of [['#ke-pemutar', 'pemutar/', ''], ['#ke-kru', 'pemutar/', '&kru=1'], ['#ke-layar', 'pemutar/', '&layar=1'], ['#ke-remote', 'remote/', '']]) $(id).href = `../${p}?e=${slug}${x}${contoh ? '&contoh=1' : ''}`;
  try { const l = localStorage.getItem(`vinyl-link-${slug}`); if (l) tampilLink(l); } catch {}
  $('#s-tamu').checked = !v.tamu_tutup; $('#s-berikut').checked = !v.tanpa_berikutnya;
  $('#ke-riwayat').href = `../../pemilik/#acara/${slug}/riwayat`;
  if ($('#form-atur').dataset.kotor !== '1') {
    const lokal = (iso) => { if (!iso) return ''; const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 16); };
    $('#f-sambut').value = v.pesan_sambut || ''; $('#f-tutup').value = v.pesan_tutup || ''; $('#f-kosong').value = v.pesan_kosong || '';
    $('#f-selesai').value = lokal(v.selesai); $('#f-kenangan').value = lokal(v.kenangan_sampai);
    $('#f-cf').value = Math.round((v.crossfade_ms ?? 3000) / 1000); $('#cf-angka').textContent = `${$('#f-cf').value} dtk`;
    $('#gaya').innerHTML = Object.entries(GAYA).map(([k, g]) => `<label class="opsi"><input type="radio" name="gaya" value="${k}" ${k === (v.gaya || 'acara') ? 'checked' : ''}>
      <span class="cuplik-gaya" style="background:${g.bg};--arm:${g.arm};--lbl:${g.lbl}"></span>${g.nama}</label>`).join('');
  }
}

const ikonAtas = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 7l6 7H6z"/></svg>', ikonBawah = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 17 6 10h12z"/></svg>';
const terbuka = new Set(); // baris lagu yang sedang diatur tetap terbuka setelah daftar digambar ulang
function renderLagu() {
  const tema = ev.config?.vinyl?.lagu_tema || lagu[0]?.id;
  $('#kuota').textContent = `${lagu.length + sembunyi.length}/40 lagu · ${([...lagu, ...sembunyi].reduce((a, t) => a + t.bytes, 0) / 1048576).toFixed(1)} MB`;
  $('#daftar-lagu').innerHTML = lagu.length ? lagu.map((t, i) => `<li data-id="${t.id}" class="${terbuka.has(t.id) ? 'buka' : ''}">
    <div class="urut"><button type="button" data-geser="-1" aria-label="Naikkan ${esc(t.title)}" ${i === 0 ? 'disabled' : ''}>${ikonAtas}</button><button type="button" data-geser="1" aria-label="Turunkan ${esc(t.title)}" ${i === lagu.length - 1 ? 'disabled' : ''}>${ikonBawah}</button></div>
    <div class="sampul" style="${t.cover_key && sampul[t.cover_key] ? `background-image:url('${esc(sampul[t.cover_key])}')` : ''}"></div>
    <div class="info-lagu">
      <input class="judul-lagu" type="text" value="${esc(t.title)}" data-asli="${esc(t.title)}" aria-label="Judul lagu" maxlength="120">
      <div class="label-lagu"><span class="mono">A${i + 1} · ${fmtWaktu(t.duration_ms)}</span><span>${esc(t.artist || 'Tanpa artis')}</span>
        ${t.id === tema ? '<span class="chip polos">★ Lagu tema</span>' : ''}${t.moment ? `<span class="chip polos">${esc(t.moment)}</span>` : ''}
        ${VENUE.has(t.rights_class) ? '' : '<span class="chip bad">Tidak di acara</span>'}${PUBLIK.has(t.rights_class) && t.guest_visible ? '' : '<span class="chip warn">Tamu tidak lihat</span>'}</div>
    </div>
    <button type="button" class="btn kecil" data-atur aria-expanded="${terbuka.has(t.id)}" aria-controls="atur-${t.id}" aria-label="Atur ${esc(t.title)}">Atur</button>
    <div class="atur" id="atur-${t.id}">
      <button type="button" class="bintang" data-tema aria-pressed="${t.id === tema}"><svg viewBox="0 0 24 24" fill="currentColor"><path d="m12 3 2.6 5.9 6.4.6-4.8 4.3 1.4 6.3L12 16.9 6.4 20.1l1.4-6.3L3 9.5l6.4-.6z"/></svg>${t.id === tema ? 'Lagu tema' : 'Jadikan lagu tema'}</button>
      <label class="cek small"><input type="checkbox" data-tampil ${t.guest_visible ? 'checked' : ''} ${PUBLIK.has(t.rights_class) ? '' : 'disabled'}> Tampil ke tamu</label>
      <input type="text" class="momen" data-momen value="${esc(t.moment || '')}" placeholder="Momen, misalnya Dansa" aria-label="Nama momen" maxlength="40">
      <select data-hak aria-label="Status hak">${Object.entries(HAK).map(([k, v]) => `<option value="${k}" ${k === t.rights_class ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <input type="text" class="momen" data-artis value="${esc(t.artist || '')}" placeholder="Nama artis" aria-label="Nama artis" maxlength="120">
      ${bisaGanti ? `<label class="btn kecil pilih-file">Ganti sampul<input type="file" class="vh" accept="image/*" data-file-sampul></label>
      <label class="btn kecil pilih-file">Ganti file lagu<input type="file" class="vh" accept=".mp3,.m4a,audio/mpeg,audio/mp4" data-file-lagu></label>` : ''}
      <button type="button" class="btn kecil hapus" data-hapus>Sembunyikan</button>
      ${bisaGanti && t.sebelum ? '<button type="button" class="btn kecil" data-batal-ganti>Kembalikan file sebelumnya</button>' : ''}
    </div></li>`).join('') : '<li class="kosong">Belum ada lagu.</li>';
  $('#tersembunyi').hidden = !sembunyi.length; $('#tersembunyi summary').textContent = `Disembunyikan (${sembunyi.length})`;
  $('#daftar-sembunyi').innerHTML = sembunyi.map((t) => `<li><span class="nama"><b>${esc(t.title)}</b> ${esc(t.artist)}</span><button type="button" class="btn kecil" data-tampilkan="${t.id}" aria-label="Tampilkan lagi ${esc(t.title)}">Tampilkan lagi</button></li>`).join('');
}

const ubahLagu = async (id, body, pesan) => {
  try { await rest(`vinyl_tracks?id=eq.${id}`, { method: 'PATCH', body, token: (token = await tokenPemilik()), prefer: 'return=minimal' }); await muatLagu(); if (pesan) kabar(pesan, 'ok'); }
  catch (e) { kabar(e.message, 'galat'); }
};
async function ubahVinyl(isi, pesan) {
  token = await tokenPemilik(); await muatAcara();      // baca config terbaru dulu supaya isian dasbor lain tidak tertimpa
  const config = { ...ev.config, vinyl: { ...(ev.config.vinyl || {}), ...isi } };
  await rest(`events?id=eq.${ev.id}`, { method: 'PATCH', body: { config }, token, prefer: 'return=minimal' });
  ev.config = config; render(); renderLagu(); if (pesan) kabar(pesan, 'ok');
}

// ---------- unggah ----------
function siapkanWorker() { worker = new Worker('../bersama/meta-worker.js'); const t = new Map(); worker.onmessage = (e) => { t.get(e.data.id)?.(e.data); t.delete(e.data.id); }; worker.baca = (file) => new Promise((r) => { const id = Math.random().toString(36).slice(2); t.set(id, r); worker.postMessage({ id, file }); }); }
const durasi = (file) => new Promise((ok) => { const a = new Audio(), u = URL.createObjectURL(file); a.preload = 'metadata'; a.onloadedmetadata = () => { ok(Number.isFinite(a.duration) ? Math.round(a.duration * 1000) : 0); URL.revokeObjectURL(u); }; a.onerror = () => { ok(0); URL.revokeObjectURL(u); }; a.src = u; });
const put = (url, headers, body, onprog) => new Promise((ok, no) => {
  const x = new XMLHttpRequest(); x.open('PUT', url); x.setRequestHeader('Content-Type', headers['content-type']);
  x.upload.onprogress = (e) => e.lengthComputable && onprog?.(e.loaded / e.total);
  x.onload = () => (x.status < 300 ? ok() : no(new Error(`Unggah gagal (${x.status})`))); x.onerror = () => no(new Error('Koneksi putus saat mengunggah.')); x.send(body);
});
function barisAntre(file) {
  const li = document.createElement('li');
  li.innerHTML = `<span class="nama">${esc(file.name)}</span><span class="st">Membaca…</span><progress max="1" value="0"></progress>`;
  $('#antrean').prepend(li);
  return { set: (t, k = '') => { const s = li.querySelector('.st'); s.textContent = t; s.className = `st ${k}`; }, prog: (v) => { li.querySelector('progress').value = v; }, selesai: () => setTimeout(() => li.remove(), 6000) };
}
async function pastikanKode() {
  let k = kodeDasbor();
  if (k && (await rpc('vinyl_device_ok', { p_slug: slug, p_code: k }).catch(() => false))) return k;
  k = await rpc('device_new', { p_slug: slug, p_label: 'Lagu Acara · dasbor' }, (token = await tokenPemilik()));
  try { localStorage.setItem(`vinyl-kode-dasbor-${slug}`, k); } catch {}
  return k;
}
async function kirimLagu(file, kode, b) { // baca, periksa, unggah; null = lagu yang sama sudah ada
    if (file.size > 30e6) throw new Error('Lebih dari 30 MB.');
    const [m, dur] = await Promise.all([worker.baca(file), durasi(file)]);
    if (m.error) throw new Error(m.error);
    if (!dur) throw new Error('Durasi lagu tidak terbaca.');
    b.set('Memeriksa…');
    const ada = await rpc('vinyl_track_exists', { p_slug: slug, p_code: kode, p_sha256: m.sha256 });
    if (ada) { b.set(sembunyi.some((t) => t.id === ada.id) ? 'Sudah ada, sedang disembunyikan' : 'Sudah ada di daftar', 'ok'); b.prog(1); b.selesai(); return null; }
    const ext = m.mime === 'audio/mpeg' ? 'mp3' : 'm4a';
    if (m.mime === 'audio/aac') throw new Error('AAC mentah belum didukung. Pakai MP3 atau M4A.');
    const s = await r2({ mode: 'put', code: kode, ext, size: file.size });
    await put(s.url, s.headers, file, (v) => { b.prog(v * 0.95); b.set(`Mengunggah ${Math.round(v * 100)}%`); });
    let cover = null;
    if (m.cover) { try { const c = await r2({ mode: 'put', code: kode, ext: 'webp', size: m.cover.size }); await put(c.url, c.headers, m.cover); cover = c.key; } catch {} }
    return { judul: m.title || file.name.replace(/\.[^.]+$/, ''), artis: m.artist, isi: { p_r2_key: s.key, p_cover_key: cover, p_duration_ms: dur, p_mime: m.mime, p_bytes: file.size, p_sha256: m.sha256 } };
}
async function unggahSatu(file, hak, kode) {
  const b = barisAntre(file);
  try {
    const h = await kirimLagu(file, kode, b); if (!h) return;
    await rpc('vinyl_track_add', { p_slug: slug, p_code: kode, p_title: h.judul, p_artist: h.artis, ...h.isi, p_rights_class: hak, p_attest: true });
    b.prog(1); b.set('Siap diputar', 'ok'); b.selesai();
  } catch (e) { b.set(e.message, 'bad'); }
}
// Ganti file atau sampul: judul, artis, momen, urutan tetap. File lama tetap ada di server supaya bisa dikembalikan.
async function gantiFile(id, file) {
  const b = barisAntre(file);
  try {
    const h = await kirimLagu(file, await pastikanKode(), b); if (!h) return;
    if (lagu.find((t) => t.id === id)?.cover_key) h.isi.p_cover_key = null; // sampul yang sudah ada tidak ditimpa
    await rpc('vinyl_ganti', { p_id: id, ...h.isi, p_attest: true }, (token = await tokenPemilik()));
    b.prog(1); b.set('File diganti', 'ok'); b.selesai(); await muatLagu();
  } catch (e) { b.set(e.message, 'bad'); }
}
async function potongKotak(file) { // tengah gambar, 600 x 600
  const img = new Image(), u = URL.createObjectURL(file);
  try {
    img.src = u; await img.decode();
    const s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 600;
    c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 600, 600);
    return await new Promise((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error())), 'image/jpeg', 0.85));
  } catch { throw new Error('Gambar tidak terbaca. Coba foto lain.'); } finally { URL.revokeObjectURL(u); }
}
async function gantiSampul(id, file) {
  const x = await potongKotak(file), s = await r2({ mode: 'put', code: await pastikanKode(), ext: 'jpg', size: x.size });
  await put(s.url, s.headers, x);
  await rpc('vinyl_ganti', { p_id: id, p_cover_key: s.key }, (token = await tokenPemilik()));
  await muatLagu(); kabar('Sampul diganti.', 'ok');
}
async function prosesFile(files) {
  if (!$('#setuju').checked) { goyang($('#setuju').closest('label')); kabar('Centang dulu bahwa kamu berhak memutar lagunya.', 'galat'); return; }
  let kode; try { kode = await pastikanKode(); } catch (e) { return kabar(e.message, 'galat'); }
  const hak = $('#hak-unggah').value;
  antre.push(...[...files].map((f) => () => unggahSatu(f, hak, kode)));
  const jalan = async () => { while (antre.length) await antre.shift()(); kerja--; if (!kerja) muatLagu().catch(() => {}); };
  while (kerja < 2 && antre.length) { kerja++; jalan(); }
}

let fileBaru = null; // file pengganti yang menunggu pernyataan hak
function pasang() {
  $('#file').addEventListener('change', (e) => { prosesFile(e.target.files); e.target.value = ''; });
  const s = $('#seret');
  ['dragenter', 'dragover'].forEach((t) => s.addEventListener(t, (e) => { e.preventDefault(); s.classList.add('atas'); }));
  ['dragleave', 'drop'].forEach((t) => s.addEventListener(t, (e) => { e.preventDefault(); s.classList.remove('atas'); }));
  s.addEventListener('drop', (e) => prosesFile(e.dataTransfer.files));
  $('#setuju').addEventListener('change', (e) => $('#unggah').classList.toggle('terkunci', !e.target.checked));
  $('#unggah').classList.add('terkunci');
  // Kotak unggah yang terkunci tetap menjawab ketukan: tunjukkan pernyataan yang perlu dicentang.
  s.addEventListener('click', (e) => { if ($('#setuju').checked) return; e.preventDefault(); goyang($('#setuju').closest('label')); kabar('Centang dulu bahwa kamu berhak memutar lagunya.', 'galat'); });

  $('#daftar-lagu').addEventListener('click', async (e) => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    const id = li.dataset.id, g = e.target.closest('[data-geser]');
    if (g) {
      const ids = lagu.map((t) => t.id), i = ids.indexOf(id), j = i + Number(g.dataset.geser);
      [ids[i], ids[j]] = [ids[j], ids[i]];
      token = await tokenPemilik();
      try { await proses(g, async () => { await Promise.all([i, j].map((x) => rest(`vinyl_tracks?id=eq.${ids[x]}`, { method: 'PATCH', body: { position: x + 1 }, token, prefer: 'return=minimal' }))); await muatLagu(); }); tanda($(`#daftar-lagu li[data-id="${id}"]`), 'berhasil'); } catch (err) { kabar(err.message, 'galat'); }
      return;
    }
    const tb = e.target.closest('[data-tema]');
    if (tb) return proses(tb, () => ubahVinyl({ lagu_tema: id }, 'Lagu tema diganti.')).then(() => tanda($(`#daftar-lagu li[data-id="${id}"] [data-tema]`), 'berhasil')).catch((err) => kabar(err.message, 'galat'));
    const at = e.target.closest('[data-atur]');
    if (at) { const on = li.classList.toggle('buka'); at.setAttribute('aria-expanded', on); on ? terbuka.add(id) : terbuka.delete(id); return; }
    if (e.target.closest('[data-hapus]')) {
      if (li.querySelector('.konfirmasi')) return;
      const k = document.createElement('div'); k.className = 'konfirmasi';
      k.innerHTML = '<span>Sembunyikan lagu ini? Kamu bisa menampilkannya lagi nanti.</span><button class="btn kecil hapus" type="button" data-ya>Ya, sembunyikan</button><button class="btn kecil" type="button" data-batal>Batal</button>';
      li.append(k); return;
    }
    if (e.target.closest('[data-batal]')) return e.target.closest('.konfirmasi').remove();
    if (e.target.closest('[data-ya]')) { li.classList.add('keluar'); return ubahLagu(id, { hidden: true }, 'Lagu disembunyikan.'); }
    if (e.target.closest('[data-ya-ganti]')) {
      if (!li.querySelector('[data-setuju-ganti]').checked) { goyang(li.querySelector('.konfirmasi .cek')); return kabar('Centang dulu bahwa kamu berhak memutar lagunya.', 'galat'); }
      li.querySelector('.konfirmasi').remove(); return gantiFile(id, fileBaru);
    }
    const bg = e.target.closest('[data-batal-ganti]');
    if (bg) return proses(bg, async () => { await rpc('vinyl_ganti_batal', { p_id: id }, (token = await tokenPemilik())); await muatLagu(); }).then(() => kabar('File sebelumnya dipakai lagi.', 'ok')).catch((err) => kabar(err.message, 'galat'));
    if (e.target.closest('[data-simpan-hak]')) {
      if (!li.querySelector('[data-setuju-hak]').checked) { goyang(li.querySelector('.konfirmasi .cek')); return kabar('Centang dulu bahwa kamu berhak memutar lagunya.', 'galat'); }
      return ubahLagu(id, { rights_class: li.querySelector('[data-hak]').value, attested_at: new Date().toISOString() }, 'Status hak diubah.');
    }
  });
  $('#daftar-lagu').addEventListener('change', (e) => {
    const li = e.target.closest('li[data-id]'); if (!li) return;
    if (e.target.matches('[data-tampil]')) return ubahLagu(li.dataset.id, { guest_visible: e.target.checked });
    if (e.target.matches('[data-momen]')) return ubahLagu(li.dataset.id, { moment: e.target.value.trim() || null }, 'Momen disimpan.');
    if (e.target.matches('[data-artis]')) return ubahLagu(li.dataset.id, { artist: e.target.value.trim() }, 'Artis disimpan.');
    if (e.target.matches('[data-file-sampul]') && e.target.files[0]) { const f = e.target.files[0], l = e.target.closest('label'); e.target.value = ''; return proses(l, () => gantiSampul(li.dataset.id, f)).catch((err) => kabar(err.message, 'galat')); }
    if (e.target.matches('[data-file-lagu]') && e.target.files[0]) {
      fileBaru = e.target.files[0]; e.target.value = ''; li.querySelector('.konfirmasi')?.remove();
      const k = document.createElement('div'); k.className = 'konfirmasi';
      k.innerHTML = `<label class="cek"><input type="checkbox" data-setuju-ganti> <span>Saya berhak memutar ${esc(fileBaru.name)}.</span></label><button class="btn kecil utama" type="button" data-ya-ganti>Ganti</button><button class="btn kecil" type="button" data-batal>Batal</button>`;
      li.append(k); return;
    }
    if (e.target.matches('[data-hak]')) {
      li.querySelector('.konfirmasi')?.remove();
      const k = document.createElement('div'); k.className = 'konfirmasi';
      k.innerHTML = `<label class="cek"><input type="checkbox" data-setuju-hak> Saya berhak memutar lagu ini: ${esc(HAK[e.target.value])}.</label><button class="btn kecil utama" type="button" data-simpan-hak>Simpan</button><button class="btn kecil" type="button" data-batal>Batal</button>`;
      li.append(k);
    }
  });
  $('#daftar-lagu').addEventListener('focusout', (e) => { if (e.target.matches('.judul-lagu') && e.target.value.trim() && e.target.value.trim() !== e.target.dataset.asli) ubahLagu(e.target.closest('li').dataset.id, { title: e.target.value.trim() }, 'Judul disimpan.'); });
  $('#daftar-lagu').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('.judul-lagu, [data-momen], [data-artis]')) e.target.blur(); });

  $('#daftar-sembunyi').addEventListener('click', (e) => { const b = e.target.closest('[data-tampilkan]'); if (b) proses(b, () => ubahLagu(b.dataset.tampilkan, { hidden: false }, 'Lagu ditampilkan lagi.')); });
  for (const [id, kunci, nyala, mati] of [['#s-tamu', 'tamu_tutup', 'Link tamu dibuka.', 'Link tamu ditutup.'], ['#s-berikut', 'tanpa_berikutnya', 'Judul berikutnya tampil.', 'Judul berikutnya disembunyikan.']])
    $(id).addEventListener('change', async (e) => { const s = e.target, on = s.checked; try { await proses(s.closest('label'), () => ubahVinyl({ [kunci]: !on }, on ? nyala : mati)); } catch (err) { s.checked = !on; kabar(err.message, 'galat'); } });

  const f = $('#form-atur');
  f.addEventListener('input', (e) => { f.dataset.kotor = '1'; $('#simpan-status').textContent = 'Belum disimpan'; if (e.target.id === 'f-cf') $('#cf-angka').textContent = `${e.target.value} dtk`; });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const iso = (id) => ($(id).value ? new Date($(id).value).toISOString() : null);
    const selesai = iso('#f-selesai'), kenangan = iso('#f-kenangan');
    if (selesai && kenangan && kenangan < selesai) { goyang($('#f-kenangan')); return kabar('Kenangan harus berakhir sesudah acara selesai.', 'galat'); }
    f.dataset.kotor = '0';
    try { await proses(f.querySelector('button[type=submit]'), () => ubahVinyl({ pesan_sambut: $('#f-sambut').value.trim(), pesan_tutup: $('#f-tutup').value.trim(), pesan_kosong: $('#f-kosong').value.trim(), selesai, kenangan_sampai: kenangan, crossfade_ms: Number($('#f-cf').value) * 1000, gaya: f.querySelector('input[name=gaya]:checked')?.value || 'acara' }, 'Pengaturan disimpan.')); $('#simpan-status').textContent = 'Tersimpan'; }
    catch (err) { f.dataset.kotor = '1'; kabar(err.message, 'galat'); }
  });

  $('#kunci').addEventListener('change', async (e) => { const lbl = e.target.closest('label'); try { token = await tokenPemilik(); await proses(lbl, () => rpc('vinyl_lock', { p_slug: slug, p_locked: e.target.checked }, token)); kabar(e.target.checked ? 'Remote dikunci.' : 'Kunci dibuka.', 'ok'); } catch (err) { kabar(err.message, 'galat'); e.target.checked = !e.target.checked; } });
  $('#buat-link').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try {
      token = await tokenPemilik();
      const k = await proses(b, () => rpc('vinyl_listen_key_new', { p_slug: slug }, token));
      const link = `${location.origin}${location.pathname.replace(/kelola\/?(index\.html)?$/, '')}?acara=${slug}&k=${k}${contoh ? '&contoh=1' : ''}`;
      tampilLink(link); tanda($('#tautan-tamu'), 'muncul', 700);
      try { localStorage.setItem(`vinyl-link-${slug}`, link); } catch {}
      kabar('Link baru siap. QR lama tidak berlaku.', 'ok');
    } catch (err) { kabar(err.message, 'galat'); }
  });
  $('#salin-link').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try { await proses(b, () => navigator.clipboard.writeText($('#tautan-tamu').textContent)); const asli = b.textContent; b.textContent = 'Tersalin'; setTimeout(() => { b.textContent = asli; }, 1600); }
    catch { kabar('Tekan lama link di atas, lalu salin.', 'galat'); }
  });
  $('#buat-kode').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    try { token = await tokenPemilik(); const k = await proses(b, () => rpc('device_new', { p_slug: slug, p_label: $('#label-perangkat').value.trim() || 'Perangkat Lagu Acara' }, token)); $('#kode-isi').textContent = k; $('#kode-baru').hidden = false; tanda($('#kode-baru'), 'muncul', 700); }
    catch (err) { kabar(err.message, 'galat'); }
  });
}

function gagal(judul, ket, ulang) {
  $('#app').hidden = true; $('#gagal').hidden = false;
  DK_GAGAL($('#gagal'), { judul, ket, ulang, taman: true, ke: [['Buka dasbor pemilik', '../../pemilik/']] });
}
async function mulai() {
  if (!siap || !slug) return gagal('Acaranya belum dipilih', 'Buka dasbor pemilik, pilih acaranya, lalu ketuk Lagu Acara.');
  token = await tokenPemilik();
  if (!token) { gagal('Masuk dulu', 'Sesudah masuk, halaman ini terbuka lagi sendiri.'); return window.DK_GOOGLE?.pasang($('#gagal a')); }
  try {
    await muatAcara(); $('#app').hidden = false; render(); siapkanWorker(); pasang();
    await muatLagu(); await muatRuang(); setInterval(() => muatRuang(), 5000);
  } catch (e) { gagal('Acara belum bisa dibuka', e.message, true); }
}
mulai();
