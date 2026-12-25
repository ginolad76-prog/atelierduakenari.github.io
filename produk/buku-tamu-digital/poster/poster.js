// Poster akhir mode Pohon Tumbuh: pohon dengan satu daun per ucapan + nama semua tamu (yang memilih anonim tidak dicantumkan).
(async () => {
  const $ = (s) => document.querySelector(s);
  let ev, L;
  try {
    if (!BT.key) throw new Error('Kode moderasi salah');
    ev = await BT.book(); L = await BT.look(true);
  } catch (e) {
    return BT.gagal(e, 'Posternya belum bisa dibuka', 'Buka poster dari halaman moderasi.', 'Halo Dua Kenari, poster buku tamu kami tidak bisa dibuka.');
  }
  $('#contoh').hidden = !ev.is_sample;
  document.title = `Poster · ${BT.names()}`;

  const names = [...new Set(ev.wishes.map((w) => (w.name || '').trim()).filter(Boolean))];
  const cv = $('#cv'), c = cv.getContext('2d'), W = cv.width, H = cv.height;
  const font = (px, fam, w = 400) => `${w} ${px}px ${fam}`;

  // latar + bingkai
  c.fillStyle = L.bg; c.fillRect(0, 0, W, H);
  c.strokeStyle = TV_UTIL.mix(L.accent, L.bg, 0.4); c.lineWidth = 6; c.strokeRect(90, 90, W - 180, H - 180);

  // judul
  c.textAlign = 'center'; c.fillStyle = L.accent;
  c.font = font(54, L.fontBody, 600); c.fillText('POHON DOA & UCAPAN', W / 2, 300);
  c.fillStyle = L.fg; c.font = font(150, L.fontDisplay); c.fillText(BT.names(), W / 2, 480, W - 400);
  if (ev.date) { c.font = font(56, L.fontBody); c.fillStyle = L.muted; c.fillText(BT.fmt(ev.date, { day: 'numeric', month: 'long', year: 'numeric' }), W / 2, 580); }

  // pohon: semua ucapan = daun
  c.fillStyle = TV_UTIL.mix(L.bg, L.fg, 0.08);
  c.beginPath(); c.ellipse(W / 2, 2060, 700, 46, 0, 0, 6.283); c.fill();
  TV_TREE.draw(c, W / 2, 2050, 1380, ev.wishes.map(() => true), L);

  // nama: ukuran huruf mengecil sesuai jumlah supaya semua muat di area bawah
  const top = 2200, bottom = H - 330, left = 230, right = W - 230;
  let size = 52, lines;
  const layout = (s) => {
    c.font = font(s, L.fontBody);
    const out = [[]]; let w = 0; const sep = '  ·  ', sw = c.measureText(sep).width;
    for (const n of names) {
      const nw = c.measureText(n).width;
      if (w && w + sw + nw > right - left) { out.push([]); w = 0; }
      w += (w ? sw : 0) + nw; out[out.length - 1].push(n);
    }
    return out.map((l) => l.join(sep));
  };
  for (; size >= 18; size -= 2) { lines = layout(size); if (lines.length * size * 1.55 <= bottom - top) break; }
  c.fillStyle = L.fg; c.font = font(size, L.fontBody);
  lines.forEach((l, i) => c.fillText(l, W / 2, top + size + i * size * 1.55));

  c.font = font(40, L.fontBody); c.fillStyle = L.muted;
  c.fillText(`${ev.wishes.length} ucapan · ${names.length} nama`, W / 2, H - 230);
  c.font = font(34, L.fontBody); c.fillText('dibuat oleh dua kenari', W / 2, H - 160);

  $('#info').textContent = `${ev.wishes.length} ucapan, ${names.length} nama tamu. Tamu yang menyembunyikan namanya tetap menjadi daun, tapi namanya tidak ditulis.`;
  $('#loading').hidden = true; $('#main').hidden = false;
  $('#png').onclick = () => cv.toBlob((b) => {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: 'poster-pohon.png' });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }, 'image/png');
  $('#print').onclick = () => print();
})();
