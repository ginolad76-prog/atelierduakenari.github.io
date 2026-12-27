// QR berhias Dua Kenari: titik membulat menyatu, mata berbingkai bulat dengan bunga di tengah, warna mata ikut tema acara.
// Pakai: QR_HIAS((baris, kolom) => gelap?, jumlahKotak, { label }) → string <svg>. Isi QR tidak berubah, hanya cara menggambarnya.
// Lengkung .35, bingkai mata 1.3, dan kelopak .86 terbaca sebaik QR polos (107 dari 108 percobaan jauh dan kabur). Lebih bulat = lebih sulit dibaca.
// JANGAN dipakai untuk QRIS / QR pembayaran dan QR authenticator (isinya padat): itu tetap polos.
(() => {
  const rgb = (w) => { const m = /^#?([0-9a-f]{6})$/i.exec((w || '').trim()); return m && [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255); };
  const terang = (w) => { const c = rgb(w); if (!c) return null; const [r, g, b] = c.map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
  const kontras = (a, b) => { const x = terang(a), y = terang(b); return x === null || y === null ? 0 : (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  // warna tema hanya dipakai kalau jauh lebih gelap dari alasnya; kalau tidak, marun Kenari
  const warnaMata = (alas) => {
    const s = getComputedStyle(document.documentElement);
    return ['--tema-aksen', '--tema-bg', '--tema-fg'].map((v) => s.getPropertyValue(v).trim()).find((w) => terang(w) < terang(alas) && kontras(w, alas) >= 4.5) || '#5E1C26';
  };
  window.QR_HIAS = (gelap, n, { tinta = '#2A1A1C', alas = '#FFFFFF', mata, label = 'Kode QR' } = {}) => {
    mata = mata || warnaMata(alas);
    const T = 5, u = n + T * 2, R = .35;   // 5 kotak tepi: garis pinggir di kotak terluar, 4 kotak tetap kosong
    const diMata = (r, k) => (r < 7 && (k < 7 || k >= n - 7)) || (r >= n - 7 && k < 7);
    const ada = (r, k) => r >= 0 && k >= 0 && r < n && k < n && !diMata(r, k) && gelap(r, k);
    let d = '';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
      if (!ada(r, k)) continue;
      const a = ada(r - 1, k), b = ada(r + 1, k), i = ada(r, k - 1), o = ada(r, k + 1), x = k + T, y = r + T;
      const p = [a || i ? 0 : R, a || o ? 0 : R, b || o ? 0 : R, b || i ? 0 : R];   // sudut membulat hanya di sisi tanpa tetangga
      d += `M${x + p[0]} ${y}H${x + 1 - p[1]}a${p[1]} ${p[1]} 0 0 1 ${p[1]} ${p[1]}V${y + 1 - p[2]}a${p[2]} ${p[2]} 0 0 1 ${-p[2]} ${p[2]}H${x + p[3]}a${p[3]} ${p[3]} 0 0 1 ${-p[3]} ${-p[3]}V${y + p[0]}a${p[0]} ${p[0]} 0 0 1 ${p[0]} ${-p[0]}z`;
    }
    const bunga = [0, 1, 2, 3, 4].map((i) => { const s = i * Math.PI * .4; return `<circle cx="${(3.5 + Math.sin(s) * 1.02).toFixed(3)}" cy="${(3.5 - Math.cos(s) * 1.02).toFixed(3)}" r=".86"/>`; }).join('');
    const m = (x, y) => `<g transform="translate(${x + T} ${y + T})"><rect x=".5" y=".5" width="6" height="6" rx="1.3" fill="none" stroke="${mata}" stroke-width="1"/><g fill="${mata}">${bunga}<circle cx="3.5" cy="3.5" r=".9"/></g></g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${u} ${u}" role="img" aria-label="${label}"><rect width="${u}" height="${u}" rx="3" fill="${alas}"/>`
      + `<rect x=".45" y=".45" width="${u - .9}" height="${u - .9}" rx="2.6" fill="none" stroke="${mata}" stroke-width=".22" opacity=".55"/>`
      + `<path d="${d}" fill="${tinta}"/>${m(0, 0)}${m(n - 7, 0)}${m(0, n - 7)}</svg>`;
  };
  // untuk halaman yang memakai DK_QR (undangan-digital/engine/qr.js)
  window.QR_HIAS.dari = (teks, label) => { const g = window.DK_QR.matrix(teks); return window.QR_HIAS((r, k) => g[r][k], g.length, { label }); };
})();
