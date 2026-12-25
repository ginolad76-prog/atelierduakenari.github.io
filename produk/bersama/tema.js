// Satu acara = satu tema. Semua produk Dua Kenari memakai file ini untuk menerapkan events.config.theme,
// supaya undangan, telepon, booth, digicam, buku tamu, dan serah terima satu nada untuk klien yang sama.
// Pakai: <script src="../bersama/tema.js"></script> lalu DK_TEMA.terapkan(acara.theme)
// CSS produk memakai var(--tema-bg), var(--tema-fg), var(--tema-aksen), var(--tema-kartu),
// var(--tema-huruf-judul), var(--tema-huruf-teks), dan <html data-motif="..."> untuk ornamen.
(function () {
  // bingkai = the style's frame as an SVG path in a 1x1 box (default: the arch), used for portraits and the monogram.
  const BINGKAI = 'M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z';
  const BAWAAN = { bg: '#FBF6EC', fg: '#2A1A1C', accent: '#5E1C26', card: '#F4F0E2', font_display: 'DM Serif Display', font_body: 'Jost', motif: 'polos', bingkai: BINGKAI };
  const WARNA = /^#[0-9a-fA-F]{3,8}$/;
  const HURUF = /^[A-Za-z0-9 ]{2,40}$/;
  const JALUR = /^[MmLlHhVvCcSsQqTtAaZz0-9 .,-]{4,400}$/; // SVG path letters and numbers only

  // theme.layar = pilihan pelanggan dari tab "Tema" di dasbor (warna, huruf, hiasan). Menang atas warna gaya undangan di SEMUA layar
  // yang memakai file ini; undangan sendiri tetap memakai warna lukisannya. Kosong = ikut gaya undangan.
  const GAMBAR = /^https:\/\/[^\s"'()<>\\]{4,400}$/;
  function bersihkan(asal) {
    const p = asal?.layar && typeof asal.layar === 'object' ? asal.layar : {}, t = { ...(asal || {}), ...p };
    const out = { ...BAWAAN };
    out.hiasan = ['taman', 'polos', 'foto'].includes(p.hiasan) ? p.hiasan : '';
    out.gambar = GAMBAR.test(p.gambar || '') ? p.gambar : '';
    if (out.hiasan === 'foto' && !out.gambar) out.hiasan = 'polos';
    for (const k of ['bg', 'fg', 'accent', 'card']) if (WARNA.test(t?.[k] || '')) out[k] = t[k];
    for (const k of ['font_display', 'font_body']) if (HURUF.test(t?.[k] || '')) out[k] = t[k];
    if (/^[a-z0-9-]{2,30}$/.test(t?.motif || '')) out.motif = t.motif;
    if (JALUR.test(t?.bingkai || '')) out.bingkai = t.bingkai;
    return out;
  }

  // The couple's initials from events.config.names, e.g. ['Sekar', 'Wisnu'] -> ['S', 'W'].
  const inisial = (names) => (Array.isArray(names) ? names : []).map((n) => [...String(n).trim()][0] || '').filter(Boolean).map((c) => c.toLocaleUpperCase('id'));

  // Monogram pattern (moved here from the invitation engine): the initials inside the style frame, repeated in a staggered
  // tile. Returns a CSS url(...) for background-image, so the booth frame, guestbook cover and packaging match the invitation.
  function pola({ huruf = [], bingkai = BINGKAI, warna = '#000', alpha = 0.2 } = {}) {
    const x = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const t = x(huruf.join('&')), w = x(warna), path = x(JALUR.test(bingkai) ? bingkai : BINGKAI);
    const satu = (tx, ty) => `<g transform="translate(${tx} ${ty})"><path d="${path}" transform="scale(34 44)" fill="none" stroke="${w}" stroke-opacity="${alpha}" stroke-width="1" vector-effect="non-scaling-stroke"/>`
      + `<text x="17" y="33" text-anchor="middle" font-family="Georgia,serif" font-size="${t.length > 7 ? 9 : 12}" fill="${w}" fill-opacity="${alpha}">${t}</text></g>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="112" viewBox="0 0 96 112">${satu(7, 6)}${satu(55, 62)}${satu(55, -50)}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }

  // Event badge: monogram in the middle, the couple's names around the top, "EST." + wedding date (+ city) around the bottom.
  // The wedding date is the day the new family is founded. Returns an <svg> string (inline it, or wrap it as a data URL).
  // lencana({ huruf: ['S','W'], nama: ['Sekar','Wisnu'], tanggal: '2027-06-06', kota: 'Samarinda', bingkai, warna, huruf_judul })
  // Draw it at 160 px or larger: below that the ring text is unreadable, so use the plain monogram in the frame instead.
  // Ring text is sized to fit its arc (top about 283 px, bottom about 301 px); long names fall back to each first name,
  // and a long city is dropped from the bottom ring.
  function lencana({ huruf = [], nama = [], tanggal = '', kota = '', bingkai = BINGKAI, warna = '#000', huruf_judul = 'Georgia, serif' } = {}) {
    const x = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(tanggal));
    const tgl = m ? `${m[3]}.${m[2]}.${m[1]}` : '';
    const muat = (teks, busur, maks) => Math.min(maks, Math.floor((busur * 0.92 / Math.max(1, [...teks].length) - 2) / 0.72));
    const nm = (Array.isArray(nama) ? nama : []).map((n) => String(n).trim()).filter(Boolean);
    let atas = nm.join(' & ').toLocaleUpperCase('id').slice(0, 60), fa = muat(atas, 283, 19);
    if (fa < 10) { atas = nm.map((n) => n.split(/\s+/)[0]).join(' & ').toLocaleUpperCase('id').slice(0, 60); fa = Math.max(9, muat(atas, 283, 19)); }
    const k = String(kota || '').trim().toLocaleUpperCase('id').slice(0, 40);
    let bawah = tgl ? `EST. ${tgl}${k ? ` · ${k}` : ''}` : k, fb = muat(bawah, 301, 14);
    if (fb < 10 && tgl) { bawah = `EST. ${tgl}`; fb = muat(bawah, 301, 14); }
    fb = Math.max(9, fb);
    const w = x(warna), path = x(JALUR.test(bingkai) ? bingkai : BINGKAI), f = x(HURUF.test(String(huruf_judul).replace(/[,']/g, '')) ? huruf_judul : 'Georgia, serif');
    const id = 'lc' + [...(atas + bawah)].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7).toString(36);
    const ini = x(huruf.join('&'));
    const label = x([atas, tgl, kota].filter(Boolean).join(', '));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="Lencana ${label}">`
      + `<defs><path id="${id}a" d="M30 120a90 90 0 0 1 180 0"/><path id="${id}b" d="M24 120a96 96 0 0 0 192 0"/></defs>`
      + `<g fill="none" stroke="${w}"><circle cx="120" cy="120" r="116" stroke-width="2"/><circle cx="120" cy="120" r="70" stroke-width="1"/></g>`
      + `<g fill="${w}" font-family="${f}" text-anchor="middle" letter-spacing="2">`
      + `<text font-size="${fa}"><textPath href="#${id}a" startOffset="50%">${x(atas)}</textPath></text>`
      + `<text font-size="${fb}" dominant-baseline="hanging"><textPath href="#${id}b" startOffset="50%">${x(bawah)}</textPath></text>`
      + `<circle cx="22" cy="120" r="2.5"/><circle cx="218" cy="120" r="2.5"/></g>`
      + `<path d="${path}" transform="translate(92 78) scale(56 72)" fill="none" stroke="${w}" stroke-width="1.2" vector-effect="non-scaling-stroke"/>`
      + `<text x="120" y="${ini.length > 7 ? 136 : 140}" text-anchor="middle" font-family="${f}" font-size="${ini.length > 7 ? 18 : 24}" fill="${w}">${ini}</text></svg>`;
  }

  function terapkan(theme, root = document.documentElement) {
    const t = bersihkan(theme);
    const s = root.style;
    s.setProperty('--tema-bg', t.bg); s.setProperty('--tema-fg', t.fg);
    s.setProperty('--tema-aksen', t.accent); s.setProperty('--tema-kartu', t.card);
    s.setProperty('--tema-huruf-judul', `'${t.font_display}', Georgia, serif`);
    s.setProperty('--tema-huruf-teks', `'${t.font_body}', system-ui, sans-serif`);
    root.dataset.motif = t.motif;
    if (t.hiasan) root.dataset.hiasan = t.hiasan; else delete root.dataset.hiasan;
    s.setProperty('--tema-gambar', t.gambar ? `url("${t.gambar}")` : 'none');
    const fam = [...new Set([t.font_display, t.font_body])].map((f) => `family=${f.replace(/ /g, '+')}:wght@400;500;600`).join('&');
    if (!document.querySelector('link[data-tema-huruf]')) {
      const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${fam}&display=swap` });
      l.dataset.temaHuruf = '1'; document.head.appendChild(l);
    }
    return t;
  }

  // ---------- warna: keterbacaan dijamin angka (WCAG), bukan mata ----------
  const rgb = (h) => { const s = h.length === 4 ? [...h.slice(1)].map((x) => x + x).join('') : h.slice(1, 7); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
  const hex = (a) => '#' + a.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('').toUpperCase();
  const campur = (a, b, n) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * n)); };
  const terang = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const kontras = (a, b) => { const [x, y] = [terang(a), terang(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  // Dua warna dari pelanggan (latar + warna utama) menjadi set lengkap yang pasti terbaca: teks >= 7:1, warna utama >= 4,5:1.
  function lengkapi(bg, utama) {
    const gelap = kontras(bg, '#FFFFFF') >= kontras(bg, '#1A1214'), ujung = gelap ? '#FFFFFF' : '#000000';
    const kartu = (w) => campur(w, '#FFFFFF', gelap ? 0.1 : 0.55);
    let latar = campur(bg, bg, 0);
    for (let i = 0; i < 60 && Math.min(kontras(latar, ujung), kontras(kartu(latar), ujung)) < 8; i++) latar = campur(latar, gelap ? '#000000' : '#FFFFFF', 0.08);
    let aksen = campur(utama, utama, 0), fg = campur(ujung, utama, 0.18);
    const card = kartu(latar);
    const cukup = (w, n) => Math.min(kontras(w, latar), kontras(w, card)) >= n;
    for (let i = 0; i < 60 && !cukup(aksen, 4.5); i++) aksen = campur(aksen, ujung, 0.06);
    for (let i = 0; i < 60 && !cukup(fg, 7); i++) fg = campur(fg, ujung, 0.15);
    return { bg: latar, fg, accent: aksen, card };
  }

  window.DK_TEMA = { kontras, campur, lengkapi, BAWAAN, BINGKAI, bersihkan, terapkan, inisial, pola, lencana };
})();
