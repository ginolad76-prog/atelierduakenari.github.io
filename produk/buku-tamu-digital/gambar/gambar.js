// 176. Gambar tangan / stiker tamu. HANYA di tablet berkode perangkat (?d=), bukan HP tamu (keputusan chat utama).
// Hasil disimpan seperti polaroid (jenis "gambar"): antrean offline IndexedDB, unggah lewat r2-sign, muncul di moderasi & buku.
(async () => {
  const $ = (s) => document.querySelector(s);
  let ev, L;
  if (!BT.device) {
    $('#loading').hidden = true; $('#login').hidden = false;
    try { await BT.event(); await BT.look(true); } catch {}
    $('#login').addEventListener('submit', (e) => {
      e.preventDefault();
      const d = $('#dev').value.replace(/[^a-z0-9]/gi, '');
      if (d) location.search = new URLSearchParams({ e: BT.slug, d }).toString();
    });
    return;
  }
  try { ev = await BT.event(); L = await BT.look(true); }
  catch (e) { return BT.gagal(e, 'Buku gambarnya tidak ditemukan', 'Periksa link tablet dari tim Dua Kenari.'); }
  if (!BT.paket().polaroid) return BT.blocked('Belum termasuk paket', 'Paket acara ini belum termasuk tablet polaroid & gambar.');
  if (BT.mati('foto')) return BT.blocked('Sedang ditutup', 'Tablet ini belum menerima kiriman. Hubungi kru Dua Kenari.');
  document.title = `Gambar · ${BT.names()}`;
  $('#names').textContent = BT.names();
  $('#contoh').hidden = !ev.is_sample;
  $('#minta-hapus').href = BT.url('hapus');
  const bisu = $('.bt-bisu'); if (bisu) $('#undo').before(bisu);   // tombol suara ikut baris alat: tidak menimpa kertas atau tombol lain
  $('#loading').hidden = true; $('#main').hidden = false;
  BT.kiosk();

  // ---------- alat: warna (tema acara + warna dasar) & stiker ----------
  const WARNA = [...new Set([L.fg, L.accent, '#1C1A19', '#C0392B', '#E67E22', '#F1C40F', '#27AE60', '#2E86C1', '#8E44AD', '#EC7AA8'])].slice(0, 9);
  const STIKER = {
    hati: (g, s) => { g.beginPath(); g.moveTo(0, s * .35); g.bezierCurveTo(-s, -s * .35, -s * .45, -s, 0, -s * .45); g.bezierCurveTo(s * .45, -s, s, -s * .35, 0, s * .35); g.fill(); },
    bintang: (g, s) => { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? s * .42 : s, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); },
    bunga: (g, s) => { for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.beginPath(); g.ellipse(Math.cos(a) * s * .5, Math.sin(a) * s * .5, s * .38, s * .25, a, 0, 7); g.fill(); } g.fillStyle = '#F6D77A'; g.beginPath(); g.arc(0, 0, s * .28, 0, 7); g.fill(); },
    cincin: (g, s) => { g.lineWidth = s * .16; g.strokeStyle = g.fillStyle; g.beginPath(); g.arc(-s * .3, s * .1, s * .45, 0, 7); g.stroke(); g.beginPath(); g.arc(s * .3, s * .1, s * .45, 0, 7); g.stroke(); },
    kenari: (g, s) => { // kenari bulat Dua Kenari (sederhana)
      g.fillStyle = '#E8B83A'; g.beginPath(); g.arc(0, 0, s * .6, 0, 7); g.fill(); g.beginPath(); g.arc(s * .45, -s * .45, s * .35, 0, 7); g.fill();
      g.fillStyle = '#E07A2E'; g.beginPath(); g.moveTo(s * .78, -s * .5); g.lineTo(s * 1.05, -s * .42); g.lineTo(s * .78, -s * .34); g.fill();
      g.fillStyle = '#1A1A1A'; g.beginPath(); g.arc(s * .55, -s * .52, s * .06, 0, 7); g.fill(); g.fillStyle = '#B8862B'; g.beginPath(); g.ellipse(-s * .1, s * .05, s * .35, s * .2, -.4, 0, 7); g.fill(); },
  };
  const ikon = (name) => { const c = document.createElement('canvas'); c.width = c.height = 52; const g = c.getContext('2d'); g.translate(26, 28); g.fillStyle = L.accent; STIKER[name](g, 18); return c.toDataURL(); };
  let warna = WARNA[0], alat = 'pena';
  $('#warna').innerHTML = WARNA.map((w, i) => `<button type="button" class="warna" data-w="${w}" aria-label="Warna ${i + 1}" style="background:${w}"></button>`).join('')
    + '<button type="button" data-tebal="1">Tipis</button><button type="button" data-tebal="2">Tebal</button>';
  $('#stiker').innerHTML = Object.keys(STIKER).map((n) => `<button type="button" data-s="${n}" aria-label="Stiker ${n}"><img src="${ikon(n)}" alt="" width="26" height="26"></button>`).join('');
  let tebal = 1;
  const tandai = () => document.querySelectorAll('[data-w],[data-s],[data-tebal]').forEach((b) =>
    b.setAttribute('aria-pressed', b.dataset.w === warna && alat === 'pena' || b.dataset.s === alat || +b.dataset.tebal === tebal));
  document.querySelectorAll('[data-w]').forEach((b) => b.onclick = () => { warna = b.dataset.w; alat = 'pena'; tandai(); });
  document.querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { alat = b.dataset.s; tandai(); });
  document.querySelectorAll('[data-tebal]').forEach((b) => b.onclick = () => { tebal = +b.dataset.tebal; alat = 'pena'; tandai(); });
  tandai();

  // ---------- kertas: coretan disimpan sebagai daftar langkah (bisa diurungkan) ----------
  const cv = $('#papan'), g = cv.getContext('2d');
  let langkah = [], cur = null;
  const titik = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 1080 / r.width, (e.clientY - r.top) * 1080 / r.height]; };
  function gambarSemua() {
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, 1080, 1080);
    for (const l of langkah) {
      if (l.s) { g.save(); g.translate(l.x, l.y); g.rotate(l.r); g.fillStyle = l.w; STIKER[l.s](g, 70); g.restore(); continue; }
      g.strokeStyle = l.w; g.lineWidth = l.t; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); l.p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (l.p.length === 1) g.lineTo(l.p[0][0] + .1, l.p[0][1]); g.stroke();
    }
  }
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    const [x, y] = titik(e);
    if (alat !== 'pena') { langkah.push({ s: alat, x, y, r: (Math.random() - .5) * .5, w: alat === 'kenari' ? '#E8B83A' : warna }); return gambarSemua(); }
    cur = { w: warna, t: tebal === 1 ? 8 : 22, p: [[x, y]] }; langkah.push(cur); gambarSemua();
  });
  cv.addEventListener('pointermove', (e) => { if (!cur) return; cur.p.push(titik(e)); gambarSemua(); });
  addEventListener('pointerup', () => { cur = null; });
  $('#undo').onclick = () => { langkah.pop(); gambarSemua(); };
  $('#bersih').onclick = () => { langkah = []; gambarSemua(); };
  gambarSemua();

  // ---------- simpan: kartu 1200x1400 (gambar + nama + nama pengantin) ----------
  function kartu(name) {
    const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 1400 }), k = c.getContext('2d');
    k.fillStyle = '#FBF8F2'; k.fillRect(0, 0, 1200, 1400); k.drawImage(cv, 60, 60, 1080, 1080);
    k.textAlign = 'center'; k.fillStyle = '#1C1A19'; k.font = `400 60px ${L.fontDisplay}`; k.fillText(name, 600, 1240, 1000);
    k.fillStyle = '#6B6460'; k.font = `400 28px ${L.fontBody}`; k.fillText(`untuk ${BT.names()}`, 600, 1300, 1000);
    k.font = `400 20px ${L.fontBody}`; k.fillText('dibuat oleh dua kenari', 600, 1370);
    return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
  }
  $('#save').onclick = async () => {
    const name = $('#name').value.trim(), err = $('#err');
    if (!langkah.length) { err.textContent = 'Kertasnya masih kosong. Gambar sesuatu dulu, ya.'; err.hidden = false; return; }
    if (!name) { err.textContent = 'Tulis nama kalian dulu.'; err.hidden = false; $('#name').focus(); return; }
    err.hidden = true; $('#save').disabled = true;
    const blob = await kartu(name);
    let msg = 'Gambar kalian sudah masuk ke buku tamu pengantin.';
    try { await BT.photo.add(blob, name, 'gambar'); }
    catch (x) {
      if (x instanceof TypeError || !navigator.onLine) { await BT.photo.queue.add({ blob, name, kind: 'gambar' }); msg = 'Sinyal sedang lemah. Gambar disimpan di tablet dan terkirim otomatis.'; }
      else { err.textContent = BT.ditutup(x) ? 'Kiriman sedang ditutup. Hubungi kru Dua Kenari.' : /perangkat/.test(x.message) ? 'Kode perangkat salah. Hubungi kru Dua Kenari.' : 'Belum tersimpan. Coba lagi.'; err.hidden = false; $('#save').disabled = false; return; }
    }
    $('#save').disabled = false;
    const url = URL.createObjectURL(blob);
    $('#hasil-wrap').innerHTML = `<img src="${url}" alt="Gambar dari ${BT.esc(name)}">`;
    $('#done-msg').textContent = msg;
    $('#s-draw').hidden = true; $('#s-done').hidden = false; $('#s-done').focus();
    setTimeout(() => { URL.revokeObjectURL(url); langkah = []; gambarSemua(); $('#name').value = ''; $('#s-done').hidden = true; $('#s-draw').hidden = false; }, 8000);
    queue();
  };

  // ---------- antrean offline (sama dengan polaroid) ----------
  let flushing = false;
  async function flush() {
    if (flushing || !navigator.onLine) return; flushing = true;
    try { for (const it of await BT.photo.queue.list()) { try { await BT.photo.add(it.blob, it.name, it.kind || 'polaroid'); await BT.photo.queue.done(it.k); } catch (x) { if (x instanceof TypeError) break; } } }
    finally { flushing = false; queue(); }
  }
  async function queue() { const n = (await BT.photo.queue.list()).length; $('#queue').hidden = !n; $('#queue').textContent = n ? `${n} kiriman menunggu sinyal…` : ''; }
  addEventListener('online', flush); setInterval(flush, 20000); queue(); flush();
})();
