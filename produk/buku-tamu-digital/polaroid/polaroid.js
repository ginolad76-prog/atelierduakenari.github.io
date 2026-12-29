// Tablet polaroid + tanda tangan (tahap 4). Alamat: polaroid/?e=<slug>&d=<kode perangkat>.
// Alur: mulai -> izin -> kamera (hitung mundur) -> nama + tanda tangan -> polaroid jadi -> simpan.
// Tanpa sinyal: polaroid disimpan di tablet (IndexedDB) dan diunggah otomatis begitu online.
(async () => {
  const $ = (s) => document.querySelector(s);
  let ev, L, photo = null, stream = null, idle;

  if (!BT.device) {
    $('#loading').hidden = true; $('#login').hidden = false;
    try { await BT.event(); await BT.look(true); } catch {}
    $('#login').addEventListener('submit', (e) => {
      e.preventDefault();
      const d = $('#code').value.replace(/[^a-z0-9]/gi, '');
      if (d) location.search = new URLSearchParams({ e: BT.slug, d }).toString();
    });
    return;
  }
  try { ev = await BT.event(); L = await BT.look(true); }
  catch (e) { return BT.gagal(e, 'Album polaroidnya tidak ditemukan', 'Periksa link tablet dari tim Dua Kenari.'); }
  if (!BT.paket().polaroid) return BT.blocked('Belum termasuk paket', 'Paket acara ini belum termasuk polaroid + tanda tangan.');
  if (BT.mati('foto')) return BT.blocked('Sedang ditutup', 'Tablet ini belum menerima kiriman. Hubungi kru Dua Kenari.');
  document.title = `Polaroid · ${BT.names()}`;
  $('#names').textContent = BT.names();
  if (BT.bahasa().includes('en') && !BT.bahasa().includes('id')) BT.setLang('en');
  BT.translate();
  $('#minta-hapus').href = BT.url('hapus');
  $('#contoh').hidden = !ev.is_sample;
  $('#loading').hidden = true; $('#app').hidden = false;

  // ---------- layar ----------
  const screens = ['start', 'consent', 'camera', 'sign', 'done'];
  function go(name) {
    screens.forEach((s) => { $(`#s-${s}`).hidden = s !== name; });
    if (name !== 'camera') stopCam();
    if (name === 'start') reset();
    const first = $(`#s-${name}`).querySelector('h1,h2,button');
    first?.focus?.({ preventScroll: true });
    // Tablet ditinggal di tengah jalan: kembali ke awal setelah 90 detik.
    clearTimeout(idle); if (name !== 'start') idle = setTimeout(() => go('start'), 90000);
  }
  addEventListener('pointerdown', () => { if (!$('#s-start').hidden) return; clearTimeout(idle); idle = setTimeout(() => go('start'), 90000); });
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => go('start')));
  $('#go').onclick = () => go('consent');
  $('#agree').onclick = () => { go('camera'); startCam(); };

  // ---------- kamera ----------
  async function startCam() {
    $('#cam-err').hidden = true; review(false);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
      $('#video').srcObject = stream; $('#snap').hidden = false; $('#file-wrap').hidden = true;
    } catch {
      // Tanpa izin kamera / kamera dipakai aplikasi lain: tetap bisa memilih foto dari kamera bawaan tablet.
      $('#cam-err').textContent = 'Kamera belum menyala. Minta bantuan kru, atau pilih foto.';
      $('#cam-err').hidden = false; $('#snap').hidden = true; $('#file-wrap').hidden = false;
    }
  }
  function stopCam() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }
  function review(on) { $('#cam-acts').hidden = on; $('#review-acts').hidden = !on; $('#gaya').hidden = !on; $('#shot').hidden = !on; $('#video').hidden = on; }

  const shot = $('#shot');
  function grab(src, w, h, mirror) {
    const s = Math.min(w, h); shot.width = shot.height = 1080;
    const c = shot.getContext('2d');
    c.save(); if (mirror) { c.translate(1080, 0); c.scale(-1, 1); }
    c.drawImage(src, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 1080, 1080); c.restore();
    asli = c.getImageData(0, 0, 1080, 1080); pilihGaya('asli');
    photo = true; review(true);
  }
  $('#snap').onclick = async () => {
    $('#snap').disabled = true;
    for (const n of [3, 2, 1]) { $('#count').textContent = n; await BT.wait(BT.reduce ? 600 : 1000); }
    $('#count').textContent = '';
    const v = $('#video'); grab(v, v.videoWidth, v.videoHeight, true);
    $('#snap').disabled = false;
  };
  $('#file').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const img = await createImageBitmap(f); grab(img, img.width, img.height, false);
  };
  // ---------- gaya foto: per-pixel (ctx.filter is missing on older iPad Safari) ----------
  let asli = null;
  const GAYA = {
    asli: null,
    hangat: (r, g, b) => [r * 1.08 + 12, g * 1.02 + 5, b * 0.86],
    pudar: (r, g, b) => { const y = 0.3 * r + 0.59 * g + 0.11 * b; return [r, g, b].map((v) => 34 + (v * 0.8 + y * 0.2) * 0.8); },
    klasik: (r, g, b) => { const y = (0.3 * r + 0.59 * g + 0.11 * b - 128) * 1.12 + 128; return [y, y, y]; },
  };
  function pilihGaya(nama) {
    document.querySelectorAll('[data-gaya]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.gaya === nama)));
    if (!asli) return;
    const f = GAYA[nama], out = new ImageData(new Uint8ClampedArray(asli.data), 1080, 1080), d = out.data;
    if (f) for (let i = 0; i < d.length; i += 4) { const [r, g, b] = f(d[i], d[i + 1], d[i + 2]); d[i] = r; d[i + 1] = g; d[i + 2] = b; } // Uint8ClampedArray clamps 0..255
    shot.getContext('2d').putImageData(out, 0, 0);
  }
  document.querySelectorAll('[data-gaya]').forEach((b) => { b.onclick = () => pilihGaya(b.dataset.gaya); });
  $('#retake').onclick = () => { photo = null; review(false); if (!stream) startCam(); };
  $('#use').onclick = () => { go('sign'); sizePad(); $('#name').focus(); };
  $('#back-cam').onclick = () => { go('camera'); startCam(); };

  // ---------- tanda tangan ----------
  const pad = $('#sign'), pc = pad.getContext('2d');
  let strokes = 0, drawing = false;
  function sizePad() {
    const r = pad.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    pad.width = r.width * dpr; pad.height = r.height * dpr; pc.scale(dpr, dpr);
    pc.lineCap = pc.lineJoin = 'round'; pc.lineWidth = 3.5; pc.strokeStyle = '#1C1A19'; strokes = 0;
  }
  const pos = (e) => { const r = pad.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  pad.addEventListener('pointerdown', (e) => { drawing = true; pad.setPointerCapture(e.pointerId); pc.beginPath(); pc.moveTo(...pos(e)); strokes++; });
  pad.addEventListener('pointermove', (e) => { if (!drawing) return; pc.lineTo(...pos(e)); pc.stroke(); });
  addEventListener('pointerup', () => { drawing = false; });
  $('#clear').onclick = () => { pc.clearRect(0, 0, pad.width, pad.height); strokes = 0; };

  // ---------- polaroid jadi (1200x1500, warna tema acara di keterangan) ----------
  function compose(name) {
    const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 1500 }), g = c.getContext('2d');
    g.fillStyle = '#FBF8F2'; g.fillRect(0, 0, 1200, 1500);
    g.drawImage(shot, 60, 60, 1080, 1080);
    // tanda tangan: dipotong ke area yang benar-benar dicoret, lalu dimasukkan ke kotak kiri bawah
    if (strokes) {
      const w = pad.width, h = pad.height, d = pc.getImageData(0, 0, w, h).data;
      let x0 = w, y0 = h, x1 = 0, y1 = 0;
      for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 > x0 && y1 > y0) {
        const bw = 560, bh = 230, k = Math.min(bw / (x1 - x0), bh / (y1 - y0), 2.5);
        g.drawImage(pad, x0, y0, x1 - x0, y1 - y0, 70, 1170 + (bh - (y1 - y0) * k) / 2, (x1 - x0) * k, (y1 - y0) * k);
      }
    }
    g.textAlign = 'right'; g.fillStyle = '#1C1A19';
    g.font = `400 64px ${L.fontDisplay}`; g.fillText(name, 1140, 1260, 520);
    // Kertas polaroid selalu terang: warna aksen tema hanya dipakai bila cukup gelap untuk terbaca.
    const n = parseInt(String(L.accent).replace('#', '').slice(0, 6), 16), lum = ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
    g.fillStyle = lum < 0.55 ? L.accent : '#4A403A'; g.font = `600 30px ${L.fontBody}`;
    g.fillText(BT.names(), 1140, 1320, 520);
    g.fillStyle = '#8A817A'; g.font = `400 26px ${L.fontBody}`;
    g.fillText(BT.fmt(new Date().toISOString(), { day: 'numeric', month: 'long', year: 'numeric' }), 1140, 1362);
    g.font = `400 20px ${L.fontBody}`; g.fillText('dibuat oleh dua kenari', 1140, 1460);
    return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.86));
  }

  $('#save').onclick = async () => {
    const name = $('#name').value.trim(), err = $('#sign-err');
    if (!name) { err.textContent = 'Tulis nama kalian dulu.'; err.hidden = false; $('#name').focus(); return; }
    err.hidden = true; $('#save').disabled = true;
    const blob = await compose(name);
    let msg = 'Polaroid kalian sudah masuk ke buku tamu pengantin.';
    try { await BT.photo.add(blob, name); }
    catch (x) {
      if (x instanceof TypeError || !navigator.onLine) { await BT.photo.queue.add({ blob, name }); msg = 'Sinyal sedang lemah. Polaroid disimpan di tablet dan terkirim otomatis.'; }
      else { err.textContent = BT.ditutup(x) ? 'Kiriman sedang ditutup. Hubungi kru Dua Kenari.' : /perangkat/.test(x.message) ? 'Kode perangkat salah. Hubungi kru Dua Kenari.' : 'Belum tersimpan. Coba lagi.'; err.hidden = false; $('#save').disabled = false; return; }
    }
    $('#save').disabled = false;
    const url = URL.createObjectURL(blob);
    $('#result-wrap').innerHTML = `<img id="result" src="${url}" alt="Polaroid ${BT.esc(name)}">`;
    $('#done-msg').textContent = msg;
    go('done'); queue();
    setTimeout(() => { URL.revokeObjectURL(url); go('start'); }, 8000);
  };
  function reset() { photo = null; $('#name').value = ''; strokes = 0; pc.clearRect(0, 0, pad.width, pad.height); $('#sign-err').hidden = true; }

  // ---------- antrean offline ----------
  let flushing = false;
  async function flush() {
    if (flushing || !navigator.onLine) return; flushing = true;
    try { for (const it of await BT.photo.queue.list()) { try { await BT.photo.add(it.blob, it.name, it.kind || 'polaroid'); await BT.photo.queue.done(it.k); } catch (x) { if (x instanceof TypeError) break; } } }
    finally { flushing = false; queue(); }
  }
  async function queue() {
    const n = (await BT.photo.queue.list()).length, el = $('#queue');
    el.hidden = !n; el.textContent = n ? `${n} polaroid menunggu sinyal untuk diunggah…` : '';
  }
  addEventListener('online', flush); setInterval(flush, 20000); queue(); flush();

  BT.kiosk();   // layar penuh, tidak mati, keluar dengan kode perangkat
  go('start');
})();
