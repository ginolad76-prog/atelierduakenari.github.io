// QR yang menjadi benda di dunia Dua Kenari (disetujui pemilik 27 Des 2026): labirin taman = Layar Acara, teka-teki silang = Kuis,
// kamera jadul = Digicam, telepon putar = Halo Pengantin, sulaman = kartu meja cetak.
// Pakai: QR_BENDA.kamera((baris, kolom) => gelap?, jumlahKotak, { label }) → string <svg>. silang juga menerima { acara } (nama, kota, tanggal).
// Satuan gambar: 1 = satu kotak QR. Tepi kosong 4 kotak di tiap sisi dan mata yang gelap serta persegi JANGAN diubah: itu yang membuatnya terbaca.
// Mata terlalu bulat atau hiasan terang di tengah mata = gagal dibaca. JANGAN dipakai untuk QRIS dan QR authenticator.
(() => {
const GAMBAR = new URL('gambar/qr/', document.currentScript.src).href, ringan = () => document.documentElement.classList.contains('ringan');
const M = (m, n) => { const mata = (r, k) => (r < 7 && (k < 7 || k >= n - 7)) || (r >= n - 7 && k < 7); return (r, k) => r >= 0 && k >= 0 && r < n && k < n && !mata(r, k) && m(r, k); };
const jalur = (ada, n, R) => { let d = ''; for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (ada(r, k)) { const a = ada(r - 1, k), b = ada(r + 1, k), i = ada(r, k - 1), o = ada(r, k + 1), p = [a || i ? 0 : R, a || o ? 0 : R, b || o ? 0 : R, b || i ? 0 : R];
  d += `M${k + p[0]} ${r}H${k + 1 - p[1]}a${p[1]} ${p[1]} 0 0 1 ${p[1]} ${p[1]}V${r + 1 - p[2]}a${p[2]} ${p[2]} 0 0 1 ${-p[2]} ${p[2]}H${k + p[3]}a${p[3]} ${p[3]} 0 0 1 ${-p[3]} ${-p[3]}V${r + p[0]}a${p[0]} ${p[0]} 0 0 1 ${p[0]} ${-p[0]}z`; } return d; };
const mata3 = (n, f) => [[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y]) => `<g transform="translate(${x} ${y})">${f}</g>`).join('');
const acak = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const emas = `<linearGradient id="em" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F3DD9C"/><stop offset=".45" stop-color="#C39A3F"/><stop offset=".7" stop-color="#8E6A22"/><stop offset="1" stop-color="#E6C875"/></linearGradient>`;
const g = (src, x, y, w, h, t = '', c = 0) => `<image href="${GAMBAR}${src}.webp" x="${x}" y="${y}" width="${w}" height="${h}" transform="${c ? `translate(${2 * x + w} 0) scale(-1 1)` : ''} ${t}"/>`;
// id dibuat unik tiap gambar: beberapa QR bisa ada di satu halaman, dan yang tersembunyi tidak boleh mematikan warna yang lain
let ke = 0;
const svg = (x, y, w, h, isi, label = 'Kode QR') => { const u = `qb${++ke}`; if (ringan()) isi = isi.replace(/ filter="url\(#(daun|ks)\)"/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" role="img" aria-label="${label}">${isi.replace(/ id="/g, ` id="${u}`).replace(/url\(#/g, `url(#${u}`)}</svg>`; };
const aman = (t) => String(t).replace(/[&<>"]/g, (h) => `&#${h.charCodeAt(0)};`);

window.QR_BENDA = {
  labirin(m, n, { label } = {}) {
    const ada = M(m, n), d = jalur(ada, n, .3), a = acak(7), T = 7, L = n + T * 2, w = 2.6;
    const cincin = `M1.1 0H5.9A1.1 1.1 0 0 1 7 1.1V5.9A1.1 1.1 0 0 1 5.9 7H1.1A1.1 1.1 0 0 1 0 5.9V1.1A1.1 1.1 0 0 1 1.1 0ZM1.2 1V6H5.8V1Z`;
    const petak = `<path d="${cincin}" fill-rule="evenodd" fill="#17412A" filter="url(#daun)"/><path d="${cincin}" fill-rule="evenodd" fill="none" stroke="#0C2517" stroke-width=".1"/><circle cx="3.5" cy="3.5" r="1.62" fill="#3A0D16"/>` + g('mata-mawar', 2.02, 2.24, 2.96, 2.52).replace('/>', ' clip-path="url(#bulat)"/>');
    const pagar = `M${-T - w} ${-T - w}H${n + T + w}V${n + T + w}H${n / 2 + 3}V${n + T}H${n + T}V${-T}H${-T}V${n + T}H${n / 2 - 3}V${n + T + w}H${-T - w}Z`;
    let kuntum = ''; const tepi = -T - w / 2, uj = n + T + w / 2;
    for (let i = 0; i < 84; i++) { const s = i % 4, p = -T + a() * L, j = (a() - .5) * 1.3, [x, y] = s === 0 ? [p, tepi + j] : s === 1 ? [uj + j, p] : s === 2 ? [tepi + j, p] : [p, uj + j]; if (s === 3 && Math.abs(x - n / 2) < 5.6) continue; const u = 1.5 + a() * 1.5; kuntum += g(['kepala-jambon', 'kepala-putih', 'kepala-merah'][i % 3], x - u / 2, y - u / 2, u, u); }
    const topi = (x, y, r) => `<ellipse cx="${x + .4}" cy="${y + .7}" rx="${r}" ry="${r}" fill="#0004"/><circle cx="${x}" cy="${y}" r="${r}" fill="#1D5234" filter="url(#daun)"/><circle cx="${x - r * .25}" cy="${y - r * .3}" r="${r * .55}" fill="#4E8A58" opacity=".5" filter="url(#daun)"/>`;
    return svg(-T - w - 1.6, -T - w - 4.6, L + w * 2 + 3.2, L + w * 2 + 8, `<defs>${emas}<clipPath id="bulat"><circle cx="3.5" cy="3.5" r="1.5"/></clipPath>
      <filter id="daun" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.9" numOctaves="2" seed="4" result="t"/><feColorMatrix in="t" values="0 0 0 0 .02  0 0 0 0 .1  0 0 0 0 .05  1.6 0 0 0 -.62" result="b"/><feComposite in="b" in2="SourceGraphic" operator="in" result="c"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="c"/></feMerge></filter></defs>
      <rect x="${-T - w}" y="${-T - w}" width="${L + w * 2}" height="${L + w * 2}" rx=".8" fill="#F6EDD8"/>
      <path d="${pagar}" fill="#0A1F13" transform="translate(.25 .5)" opacity=".35"/><path d="${pagar}" fill="#1D5234" filter="url(#daun)"/>
      <path d="M${n / 2 - 3} ${n + T}H${n / 2 + 3}V${n + T + w + 1.2}H${n / 2 - 3}Z" fill="#F6EDD8"/>
      <path d="${d}" fill="#0B1F14" transform="translate(.1 .16)" opacity=".45"/><path d="${d}" fill="#17412A" filter="url(#daun)"/>${mata3(n, petak)}${kuntum}
      ${topi(-T - w / 2, -T - w / 2, 2.1)}${topi(n + T + w / 2, -T - w / 2, 2.1)}${topi(-T - w / 2, n + T + w / 2, 2.1)}${topi(n + T + w / 2, n + T + w / 2, 2.1)}${topi(n / 2 - 4.3, n + T + w / 2, 1.5)}${topi(n / 2 + 4.3, n + T + w / 2, 1.5)}<path d="M${n / 2 - 3} ${n + T + w + .9}V${n + T + .6}A3 3 0 0 1 ${n / 2 + 3} ${n + T + .6}V${n + T + w + .9}" fill="none" stroke="url(#em)" stroke-width=".5"/><path d="M${n / 2 - 1.5} ${n + T + w + .9}V${n + T - 1.9}M${n / 2} ${n + T + w + .9}V${n + T - 2.4}M${n / 2 + 1.5} ${n + T + w + .9}V${n + T - 1.9}M${n / 2 - 3} ${n + T + 1.6}H${n / 2 + 3}" stroke="url(#em)" stroke-width=".22"/>
      ${g('kenari', n / 2 - 10, -T - w - 4.4, 9.4, 6.4)}${g('kenari', n / 2 + .6, -T - w - 4.4, 9.4, 6.4, '', 1)}`, label);
  },
  silang(m, n, { label, acara = {} } = {}) {
    const ada = M(m, n); let d = '', garis = '', huruf = '', no = '', nomor = 0; const pakai = new Set();
    const nama = (acara.names || []).flatMap((x) => String(x).toUpperCase().split(/[^A-Z]+/)).filter((x) => x.length > 2), isi = [...nama, 'CINTA', 'SETIA', 'RINDU', 'JODOH', 'SAH', 'KITA', 'SATU', 'IYA', 'DUA', 'AYO'];
    const t0 = new Date(acara.date || NaN), tgl = [acara.city, isNaN(t0) ? '' : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: acara.timezone || 'Asia/Makassar' }).format(t0)].filter(Boolean).join(', ');
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) { if (ada(r, k)) d += `M${k} ${r}h1v1h-1z`; }
    for (let i = 0; i <= n; i++) garis += `M0 ${i}H${n}M${i} 0V${n}`;
    const bebas = (r, k) => !m(r, k) && !((r < 8 && (k < 8 || k > n - 9)) || (r > n - 9 && k < 8));
    for (let r = 1; r < n; r++) for (let k = 0; k < n;) { let p = 0; while (k + p < n && bebas(r, k + p)) p++; if (p >= 3) { const kata = isi.find((x) => !pakai.has(x) && (x.length === p || (x.length < p && nama.includes(x)))); nomor++; no += `<text x="${k + .08}" y="${r + .3}" font-size=".3" fill="#9A8C74">${nomor}</text>`;
      if (kata) { pakai.add(kata); [...kata].forEach((h, i) => { huruf += `<text x="${k + i + .5}" y="${r + .8}" font-size=".82" text-anchor="middle" fill="#A9B4CC" font-family="Segoe Print, Chalkboard SE, cursive">${h}</text>`; }); } } k += p + 1; }
    const mt = `<path d="M0 0H7V7H0ZM1 1V6H6V1Z" fill-rule="evenodd" fill="#1C1614"/><rect x="2" y="2" width="3" height="3" fill="#1C1614"/><path d="M3.5 4.45C2.3 3.6 2.75 2.65 3.5 3.2C4.25 2.65 4.7 3.6 3.5 4.45Z" fill="#8E2B3C"/>`;
    const W = n + 10, t = (x, y, u, s, e = '') => `<text x="${x}" y="${y}" font-size="${u}" fill="#241C1A" ${e}>${s}</text>`;
    return svg(-5.6, -11.4, W + 1.6, n + 24.4, `<defs><filter id="ks"><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="3" seed="2"/><feColorMatrix values="0 0 0 0 .45 0 0 0 0 .33 0 0 0 0 .18 0 0 0 .16 0"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in2="SourceGraphic" mode="multiply"/></filter></defs>
      <path d="M-5 -11H${n + 5}V${n + 11.4}l-1.2 .5-2 -.4-2.6 .6-3 -.5-2.4 .4-3.1 -.5-2.8 .6-3 -.3-3 .4-3.2 -.6-3 .5-3 -.4-3.1 .5-2.6 -.5L-5 ${n + 11.6}Z" fill="#F7EFDC" filter="url(#ks)"/><rect x="-4" y="-4" width="${n + 8}" height="${n + 8}" fill="#FBF6EA"/>
      <path d="M-4 -10H${n + 4}M-4 -9.7H${n + 4}M-4 -5.1H${n + 4}" stroke="#241C1A" stroke-width=".12"/>${t(n / 2, -6.5, 3.1, 'Kabar Pengantin', 'text-anchor="middle" font-family="DM Serif Display"')}${t(-4, -5.5, .82, 'Edisi paling bahagia', 'font-family="Jost"')}${t(n + 4, -5.5, .82, aman(tgl.length > 34 ? tgl.slice(tgl.lastIndexOf(',') + 2) : tgl), 'text-anchor="end" font-family="Jost"')}
      <path d="${garis}" stroke="#CFC3AA" stroke-width=".05"/>${no}${huruf}<path d="${d}" fill="#1C1614"/>${mata3(n, mt)}<path d="M0 0H${n}V${n}H0Z" fill="none" stroke="#CFC3AA" stroke-width=".07"/>
      <path d="M-4 ${n + 4.3}H${n + 4}M${n / 2} ${n + 5}V${n + 10}" stroke="#241C1A" stroke-width=".1"/>
      ${t(-4, n + 6.1, 1.25, 'Mendatar', 'font-family="DM Serif Display"')}${t(-4, n + 7.8, 1.05, 'Siapa yang jatuh cinta duluan?', 'font-family="Jost"')}${t(-4, n + 9.4, 1.05, 'Siapa yang lebih jago masak?', 'font-family="Jost"')}
      ${t(n / 2 + 1, n + 6.1, 1.25, 'Menurun', 'font-family="DM Serif Display"')}${t(n / 2 + 1, n + 7.8, 1.05, 'Siapa yang paling lama dandan?', 'font-family="Jost"')}${t(n / 2 + 1, n + 9.4, 1.05, 'Siapa yang duluan minta maaf?', 'font-family="Jost"')}
      <g transform="translate(${n - 9} ${n + 12.1}) rotate(-7)"><path d="M0 0H11V1.5H0Z" fill="#8E2B3C"/><path d="M0 .5H11V1H0Z" fill="#B5495B"/><path d="M11 0H12.2V1.5H11Z" fill="#C9A24B"/><path d="M11 0H12V1.5H11Z" fill="#C9A24B"/><path d="M12 0H13V1.5H12Z" fill="#E7A3A8"/><path d="M0 0V1.5L-2 .75Z" fill="#E9CFA0"/><path d="M-1.3 .49V1.01L-2 .75Z" fill="#1C1614"/></g>`, label);
  },
  // Lensa tanpa kilau putih: kilau di tengah mata membuat zxing gagal membaca di 6-8 px per kotak.
  kamera(m, n, { label } = {}) {
    const ada = M(m, n), d = jalur(ada, n, .3), T = 4, x0 = -T, L = n + T * 2, bw = L + 13, bx = -T - 2.4, by = -T - 6, bh = L + 9.4, px = n + T + 5.6;
    const lensa = `<path d="M2.1 0H4.9A2.1 2.1 0 0 1 7 2.1V4.9A2.1 2.1 0 0 1 4.9 7H2.1A2.1 2.1 0 0 1 0 4.9V2.1A2.1 2.1 0 0 1 2.1 0ZM2.2 1A1.2 1.2 0 0 0 1 2.2V4.8A1.2 1.2 0 0 0 2.2 6H4.8A1.2 1.2 0 0 0 6 4.8V2.2A1.2 1.2 0 0 0 4.8 1Z" fill-rule="evenodd" fill="#17181F"/><rect x="1.98" y="1.98" width="3.04" height="3.04" rx="1.1" fill="#0B0C12"/><circle cx="3.5" cy="3.5" r="1.4" fill="url(#kaca)"/>`;
    return svg(bx - 3.4, by - 6.4, bw + 6, bh + 9.6, `<defs>${emas}<linearGradient id="bodi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7C9D0"/><stop offset=".12" stop-color="#E99FAE"/><stop offset=".85" stop-color="#D07F92"/><stop offset="1" stop-color="#A85B70"/></linearGradient><radialGradient id="kaca" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#3C3A7A"/><stop offset=".5" stop-color="#23184C"/><stop offset="1" stop-color="#0A0A18"/></radialGradient>
      <linearGradient id="senja" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4A1038"/><stop offset=".45" stop-color="#2A1A5E"/><stop offset="1" stop-color="#0C3A4A"/></linearGradient><linearGradient id="krom" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#B9B4B8"/><stop offset="1" stop-color="#EFEAEC"/></linearGradient></defs>
      <path d="M${bx + 5} ${by}v-1.3a.8 .8 0 0 1 .8 -.8h5.4a.8 .8 0 0 1 .8 .8v1.3z" fill="url(#krom)"/><path d="M${bx + bw - 12} ${by}v-.8a.6 .6 0 0 1 .6 -.6h7a.6 .6 0 0 1 .6 .6v.8z" fill="#B96A7E"/>
      <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="4" fill="url(#bodi)"/><rect x="${bx + .5}" y="${by + .5}" width="${bw - 1}" height="${bh - 1}" rx="3.6" fill="none" stroke="#fff" stroke-width=".22" opacity=".55"/>
      <text x="${bx + 3}" y="${by + 3.3}" font-family="DM Serif Display" font-size="2.2" fill="#6B2338">duakenari</text><text x="${n + T}" y="${by + 3.1}" text-anchor="end" font-family="Jost" font-weight="600" font-size="1.15" fill="#6B2338">KAMERA JADUL</text>
      <rect x="${x0 - 1}" y="${-T - 1}" width="${L + 2}" height="${L + 2}" rx="1.4" fill="#24202A"/><rect x="${x0}" y="${-T}" width="${L}" height="${L}" rx=".5" fill="#FAFCFB"/>
      <path d="M${x0 + .8} ${-T + 2.6}v-1.8h1.8M${n + T - 2.6} ${-T + .8}h1.8v1.8M${x0 + .8} ${n + T - 2.6}v1.8h1.8M${n + T - 2.6} ${n + T - .8}h1.8v-1.8" fill="none" stroke="#B9C2C6" stroke-width=".22"/>
      <path d="${d}" fill="url(#senja)"/>${mata3(n, lensa)}
      <g transform="translate(${px} 0)"><circle cy="1.5" r="1.5" fill="url(#krom)"/><circle cy="1.5" r=".6" fill="#D23B4E"/><circle cy="12" r="4" fill="url(#krom)"/><circle cy="12" r="3.9" fill="none" stroke="#8E8389" stroke-width=".12"/><circle cy="12" r="1.55" fill="#E99FAE" stroke="#8E8389" stroke-width=".12"/><path d="M0 8.9l.5 .8h-1zM0 15.1l.5 -.8h-1zM-3.1 12l.8 .5v-1zM3.1 12l-.8 .5v-1z" fill="#6B2338"/>
      <rect x="-2.6" y="19.4" width="5.2" height="2" rx="1" fill="url(#krom)"/><path d="M-.6 19.9l1.3 .5-1.3 .5z" fill="#6B2338"/><rect x="-2.6" y="23" width="5.2" height="2" rx="1" fill="url(#krom)"/><path d="M0 24.6c-1.1-.7-.7-1.5 0-1 .7-.5 1.1 .3 0 1z" fill="#A8324A"/></g>
      <path d="M${bx + bw - .6} ${by + 5}c4 1.5 3.4 9 1 13" fill="none" stroke="#6B2338" stroke-width=".5"/>${g('kepala-jambon', bx + bw - 1.6, by + 16.6, 4.6, 3.3)}${g('kenari', bx + 14, by - 5.6, 8.6, 5.85)}
      ${g('kepala-jambon', bx - 2, by + bh - 4.2, 7, 5)}${g('kepala-putih', bx + 3.2, by + bh - 2.6, 5, 3.7)}`, label);
  },
  telepon(m, n, { label } = {}) {
    const ada = M(m, n), d = jalur(ada, n, .35), T = 4, L = n + T * 2;
    let lubang = ''; for (let i = 0; i < 12; i++) { const s = i * Math.PI / 6; const j = 3 / Math.max(Math.abs(Math.sin(s)), Math.abs(Math.cos(s)), .82); lubang += `<circle cx="${(3.5 + Math.sin(s) * j).toFixed(2)}" cy="${(3.5 - Math.cos(s) * j).toFixed(2)}" r=".13" fill="#C99A5A"/>`; }
    const putar = `<path d="M2.1 0H4.9A2.1 2.1 0 0 1 7 2.1V4.9A2.1 2.1 0 0 1 4.9 7H2.1A2.1 2.1 0 0 1 0 4.9V2.1A2.1 2.1 0 0 1 2.1 0ZM2.2 1A1.2 1.2 0 0 0 1 2.2V4.8A1.2 1.2 0 0 0 2.2 6H4.8A1.2 1.2 0 0 0 6 4.8V2.2A1.2 1.2 0 0 0 4.8 1Z" fill-rule="evenodd" fill="#5E1C26"/>${lubang}<rect x="2" y="2" width="3" height="3" rx="1" fill="#5E1C26"/><path d="M3.5 4.3C2.6 3.65 2.9 2.95 3.5 3.35C4.1 2.95 4.4 3.65 3.5 4.3Z" fill="#8E3546"/>`;
    const a = -T - 2, b = n + T + 2, c = n / 2; let tali = `M${b + 1.6} ${-T - 4.6}`; for (let i = 0; i < 17; i++) tali += `c3.4 -.6 3.6 2.5 1.2 2.6c-2 0 -2 -2.2 -.95 -.75`;
    return svg(a - 6.5, -T - 14.5, b - a + 16.5, L + 25, `<defs>${emas}<linearGradient id="mr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A23A4C"/><stop offset=".25" stop-color="#7A2434"/><stop offset="1" stop-color="#43111A"/></linearGradient><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B4495B"/><stop offset=".4" stop-color="#6E1F2D"/><stop offset="1" stop-color="#36100F"/></linearGradient></defs>
      <path d="M${a + 6} ${-T - 7.5}C${a + 2} ${-T - 6} ${a} ${-T - 2} ${a - .5} 2L${a - 3.5} ${n + T + 4}Q${a - 3.8} ${n + T + 6.6} ${a} ${n + T + 6.6}H${b}Q${b + 3.8} ${n + T + 6.6} ${b + 3.5} ${n + T + 4}L${b + .5} 2C${b} ${-T - 2} ${b - 2} ${-T - 6} ${b - 6} ${-T - 7.5}Z" fill="url(#mr)"/>
      <path d="${tali}" fill="none" stroke="#2E0C13" stroke-width=".62"/><path d="${tali}" fill="none" stroke="#9C3546" stroke-width=".3"/><path d="M${a - 2.9} ${n + T + 3.6}H${b + 2.9}" stroke="url(#em)" stroke-width=".55"/><path d="M${a + 6.6} ${-T - 6.6}C${a + 3} ${-T - 5.4} ${a + 1.2} ${-T - 1.6} ${a + .5} 2.4L${a - 2.2} ${n + T + 2.6}M${b - 6.6} ${-T - 6.6}C${b - 3} ${-T - 5.4} ${b - 1.2} ${-T - 1.6} ${b - .5} 2.4L${b + 2.2} ${n + T + 2.6}" fill="none" stroke="url(#em)" stroke-width=".3"/>
      <path d="M${c - 12} ${-T - 6.6}v-3h3v2h18v-2h3v3z" fill="url(#em)"/>
      <path d="M${a - 3} ${-T - 9.6}C${a - 5.6} ${-T - 4} ${a + 5.4} ${-T - 3} ${a + 6.4} ${-T - 8.2}C${c - 6} ${-T - 10.4} ${c + 6} ${-T - 10.4} ${b - 6.4} ${-T - 8.2}C${b - 5.4} ${-T - 3} ${b + 5.6} ${-T - 4} ${b + 3} ${-T - 9.6}C${b} ${-T - 13.4} ${a} ${-T - 13.4} ${a - 3} ${-T - 9.6}Z" fill="url(#gg)"/><path d="M${a} ${-T - 10.4}C${a + 8} ${-T - 12.6} ${b - 8} ${-T - 12.6} ${b} ${-T - 10.4}" fill="none" stroke="#fff" stroke-width=".4" opacity=".28" stroke-linecap="round"/>
      <rect x="${-T - .8}" y="${-T - .8}" width="${L + 1.6}" height="${L + 1.6}" rx="2.6" fill="url(#em)"/><rect x="${-T}" y="${-T}" width="${L}" height="${L}" rx="1.9" fill="#FFFBF1"/><path d="${d}" fill="#3A1118"/>${mata3(n, putar)}
      <text x="${c}" y="${n + T + 2.9}" text-anchor="middle" font-family="DM Serif Display" font-size="1.9" fill="#F3DD9C">halo, pengantin?</text>
      ${g('kepala-jambon', a - 5.6, n + T + 1.2, 8.4, 5.9)}${g('kepala-putih', a - 1, n + T + 3.6, 6, 4.4)}${g('kepala-jambon', b - 2.8, n + T + 1.2, 8.4, 5.9, '', 1)}${g('kepala-putih', b - 5, n + T + 3.6, 6, 4.4, '', 1)}`, label);
  },
  sulam(m, n, { label } = {}) {
    const c = n / 2, r = n * .82, ada = M(m, n), a = acak(11), lebar = r + 2.6, alas = {}, bawah = {}, atas = {};
    const tusuk = (x, y, u, w1, w2) => { const f = (v) => +v.toFixed(2), a1 = u * .17, l = f(u * .66); (alas[w1] ??= []).push(`M${f(x)} ${f(y)}h${u}v${u}h-${u}z`);
      (bawah[`${w1}|${f(u * .4)}`] ??= []).push(`M${f(x + a1)} ${f(y + a1)}l${l} ${l}`); (atas[`${w2}|${f(u * .3)}`] ??= []).push(`M${f(x + a1)} ${f(y + u * .83)}l${l} -${l}`); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (ada(y, x)) { const v = a(); tusuk(x, y, 1, '#4E1420', v < .33 ? '#7A2636' : v < .66 ? '#702232' : '#822B3B'); }
    for (const [mx, my] of [[0, 0], [n - 7, 0], [0, n - 7]]) for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (m(my + y, mx + x)) tusuk(mx + x, my + y, 1, '#14273A', x > 1 && x < 5 && y > 1 && y < 5 ? '#24506B' : '#1F3F57');
    const W = { k: ['#A8741E', '#D9A53A'], K: ['#7A4F12', '#A8741E'], h: ['#2A1A1C', '#2A1A1C'], o: ['#C4632B', '#E58A4A'], g: ['#2F5B3C', '#4C8259'], r: ['#9E2B40', '#CF5468'], p: ['#D98A98', '#F0B4BC'], y: ['#C99A2E', '#EFCB62'], b: ['#5B2A1A', '#7D4028'] };
    const pola = (s, x, y, u, balik) => s.forEach((b, j) => [...(balik ? [...b].reverse() : b)].forEach((h, i) => W[h] && tusuk(x + i * u, y + j * u, u, ...W[h])));
    const kenari = ['......kkkk..', '.....kkhkko.', '.....kkkkk..', 'K...kkkkkk..', 'KKkkKKkkkk..', '.KKkKKKkkk..', '..KKkKKkk...', '....kkkk....', '.....b.b....', 'bbbbbbbbbbbb'], mawar = ['..rrr..', '.rpprr.', 'rrpyprr', 'rrppprr', '.rrrrr.', 'g.rrr.g', 'gg.g.gg', '.ggggg.', '...g...'], sulur = ['..r...p...r...p...r..', '.rrr.ppp.rrr.ppp.rrr.', 'g.r.g.p.g.r.g.p.g.r.g', '.ggg.ggg.ggg.ggg.ggg.'];
    const u = .56; pola(kenari, c - 7.6, -4.6 - 10 * u, u); pola(kenari, c + 7.6 - 12 * u, -4.6 - 10 * u, u, 1); pola(mawar, c - 3.5 * u, -5 - 9 * u, u);
    pola(sulur, c - 10.5 * u, n + 4.8, u); pola(mawar, -5 - 7 * u, c - 4.5 * u - 3, u); pola(mawar, -5 - 7 * u, c + 1.2, u); pola(mawar, n + 5, c - 4.5 * u - 3, u); pola(mawar, n + 5, c + 1.2, u);
    return svg(c - lebar - .8, c - lebar - 4.6, lebar * 2 + 1.6, lebar * 2 + 5.8, `<defs><linearGradient id="ky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F0CE97"/><stop offset=".5" stop-color="#C08E4E"/><stop offset="1" stop-color="#8A5C2B"/></linearGradient><pattern id="tenun" width=".5" height=".5" patternUnits="userSpaceOnUse"><rect width=".5" height=".5" fill="#FBF5E8"/><path d="M0 .12H.5M.12 0V.5" stroke="#EADFC8" stroke-width=".07"/></pattern><linearGradient id="kn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#C9A24B"/><stop offset="1" stop-color="#7A5716"/></linearGradient></defs>
      <rect x="${c - 1.7}" y="${c - lebar - 3}" width="3.4" height="3.8" rx=".5" fill="url(#ky)"/><rect x="${c - 3.6}" y="${c - lebar - 2.2}" width="7.2" height="1" rx=".5" fill="url(#kn)"/><circle cx="${c + 4.2}" cy="${c - lebar - 1.7}" r="1.1" fill="url(#kn)"/>
      <circle cx="${c}" cy="${c}" r="${r + 1.3}" fill="none" stroke="url(#ky)" stroke-width="2.6"/><circle cx="${c}" cy="${c}" r="${r + 1.3}" fill="none" stroke="#6B431B" stroke-width=".12" opacity=".6"/><circle cx="${c}" cy="${c}" r="${r}" fill="url(#tenun)"/><circle cx="${c}" cy="${c}" r="${r - .15}" fill="none" stroke="#8A6A3A" stroke-width=".5" opacity=".25"/>
      ${Object.entries(alas).map(([w, d]) => `<path d="${d.join('')}" fill="${w}"/>`).join('')}<g fill="none" stroke-linecap="round">${[bawah, atas].flatMap((x) => Object.entries(x)).map(([k, d]) => { const [w, t] = k.split('|'); return `<path d="${d.join('')}" stroke="${w}" stroke-width="${t}"/>`; }).join('')}</g>`, label);
  },
};
// untuk halaman yang memakai DK_QR (undangan-digital/engine/qr.js)
window.QR_BENDA.dari = (benda, teks, pilihan) => { const q = window.DK_QR.matrix(teks); return window.QR_BENDA[benda]((r, k) => q[r][k], q.length, pilihan); };
})();
