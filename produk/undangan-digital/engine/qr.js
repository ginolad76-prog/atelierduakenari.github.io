// Small local QR generator (byte mode, error correction M, versions 1–10), so a guest's code never goes to a third-party
// service. Follows the standard algorithm (ISO/IEC 18004), structured like Project Nayuki's reference implementation.
// Pakai: DK_QR.svg('https://...', { dark: '#000', light: '#fff' }) → string <svg>. DK_QR.matrix(text, mask?) → boolean[][].
(() => {
  const ECC = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26]; // ECC codewords per block, level M
  const BLK = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5]; // number of blocks, level M
  const FORMAT_M = 0;

  const rawModules = (v) => {
    let r = (16 * v + 128) * v + 64;
    if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  };
  const dataCodewords = (v) => Math.floor(rawModules(v) / 8) - ECC[v] * BLK[v];
  const gfMul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; };
  const rsDivisor = (deg) => {
    const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1;
    for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = gfMul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = gfMul(root, 2); }
    return r;
  };
  const rsRemainder = (data, div) => {
    const r = new Array(div.length).fill(0);
    for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); }
    return r;
  };
  const alignPositions = (v) => {
    if (v === 1) return [];
    const n = Math.floor(v / 7) + 2, size = v * 4 + 17, step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
    const r = [6]; for (let p = size - 7; r.length < n; p -= step) r.splice(1, 0, p);
    return r;
  };

  function encode(text) {
    const bytes = [...new TextEncoder().encode(text)];
    let v = 1;
    for (; v <= 10; v++) if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= dataCodewords(v) * 8) break;
    if (v > 10) throw new Error('Teks terlalu panjang untuk QR');
    const bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
    const cap = dataCodewords(v) * 8;
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
    for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    // split into blocks, add Reed–Solomon ECC, interleave
    const nb = BLK[v], el = ECC[v], raw = Math.floor(rawModules(v) / 8), short = nb - (raw % nb), shortLen = Math.floor(raw / nb), div = rsDivisor(el);
    const blocks = []; let k = 0;
    for (let i = 0; i < nb; i++) {
      const d = data.slice(k, k + shortLen - el + (i < short ? 0 : 1)); k += d.length;
      const e = rsRemainder(d, div); if (i < short) d.push(0); blocks.push(d.concat(e));
    }
    const out = [];
    for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= short) out.push(b[i]); });
    return { v, codewords: out };
  }

  function matrix(text, forceMask) {
    const { v, codewords } = encode(text), size = v * 4 + 17;
    const m = Array.from({ length: size }, () => new Array(size).fill(false));
    const fn = Array.from({ length: size }, () => new Array(size).fill(false));
    const set = (x, y, dark) => { m[y][x] = dark; fn[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]])
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    const ap = alignPositions(v), last = ap.length - 1;
    ap.forEach((ay, i) => ap.forEach((ax, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
    const format = (mask) => {
      const d = (FORMAT_M << 3) | mask; let r = d;
      for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      const b = ((d << 10) | r) ^ 0x5412, bit = (i) => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, bit(i));
      set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
      for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
      for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
      set(8, size - 8, true);
    };
    format(0);
    if (v >= 7) {
      let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
      const b = (v << 12) | r;
      for (let i = 0; i < 18; i++) { const dark = ((b >>> i) & 1) === 1, a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, dark); set(c, a, dark); }
    }
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
        const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fn[y][x] && i < codewords.length * 8) { m[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
      }
    }
    const masked = (mask) => {
      const r = m.map((row) => row.slice());
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        if (fn[y][x]) continue;
        const inv = [(x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0, (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
          ((x * y) % 2) + ((x * y) % 3) === 0, (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (((x + y) % 2) + ((x * y) % 3)) % 2 === 0][mask];
        if (inv) r[y][x] = !r[y][x];
      }
      return r;
    };
    // Pick the mask with the lowest penalty (runs, 2x2 blocks, finder-like patterns, dark balance).
    const penalty = (g) => {
      let p = 0, dark = 0;
      const line = (get) => {
        for (let a = 0; a < size; a++) {
          let run = 1;
          for (let b = 1; b <= size; b++) {
            if (b < size && get(a, b) === get(a, b - 1)) run++;
            else { if (run >= 5) p += run - 2; run = 1; }
          }
          for (let b = 0; b + 7 <= size; b++) {
            const s = [0, 1, 2, 3, 4, 5, 6].map((k2) => get(a, b + k2));
            if (s.join() === 'true,false,true,true,true,false,true') {
              const before = b >= 4 && [1, 2, 3, 4].every((k2) => !get(a, b - k2));
              const after = b + 11 <= size && [7, 8, 9, 10].every((k2) => !get(a, b + k2));
              if (before || after) p += 40;
            }
          }
        }
      };
      line((a, b) => g[a][b]); line((a, b) => g[b][a]);
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
        const c = g[y][x]; if (c === g[y][x + 1] && c === g[y + 1][x] && c === g[y + 1][x + 1]) p += 3;
      }
      g.forEach((row) => row.forEach((c) => { if (c) dark++; }));
      return p + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
    };
    let best = forceMask ?? 0, bestP = Infinity;
    if (forceMask === undefined) for (let mk = 0; mk < 8; mk++) { format(mk); const p = penalty(masked(mk)); if (p < bestP) { bestP = p; best = mk; } }
    format(best);
    return masked(best);
  }

  function svg(text, { dark = '#000', light = '#fff', label = 'QR code', gambar } = {}) {
    const g = matrix(text), size = g.length, q = 4, n = size + q * 2;
    // gambar = (gelap(x, y), size) => svg: a theme draws the modules itself. The caller must keep ink dark on light; the quiet zone stays here.
    if (gambar) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-q} ${-q} ${n} ${n}" role="img" aria-label="${label}"><rect x="${-q}" y="${-q}" width="${n}" height="${n}" fill="${light}"/>${gambar((x, y) => !!g[y]?.[x], size)}</svg>`;
    let d = '';
    g.forEach((row, y) => row.forEach((c, x) => { if (c) d += `M${x + q} ${y + q}h1v1h-1z`; }));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
  }

  // Theme helpers. hias({ titik(x, y, ada), mata, tinta }) => `gambar` for svg(): titik returns the path of one dark module (ada(dx, dy) = is that
  // neighbour dark too), mata = one eye drawn around 0,0 in a 7x7 box, tinta = one or more dark inks spread over the modules (groups .qb-t0, .qb-t1 …).
  const hias = ({ titik, mata, tinta }) => (gelap, n) => {
    const pojok = [[0, 0], [n - 7, 0], [0, n - 7]], diMata = (x, y) => pojok.some(([a, b]) => x >= a && x < a + 7 && y >= b && y < b + 7);
    const ada = (x, y) => gelap(x, y) && !diMata(x, y), d = tinta.map(() => '');
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (ada(x, y)) d[(x * 7 + y * 13 + (x * y) % 5) % d.length] += titik(x, y, (dx, dy) => ada(x + dx, y + dy));
    return d.map((p, i) => `<path class="qb-t${i}" d="${p}" fill="${tinta[i]}"/>`).join('') + pojok.map(([a, b]) => `<g class="qb-mata" transform="translate(${a + 3.5} ${b + 3.5})">${mata}</g>`).join('');
  };
  // pasang({ kelas, judul, teks, atas, bawah }) => theme.qr.pasang: builds the object around the QR and lets it appear (.qb-tunggu, then .qb-muncul) when first seen
  const pasang = ({ kelas, judul, teks, atas = '', bawah = '' }) => (w, { nama, kode }) => {
    w.classList.add('qb-wadah'); w.querySelector('h3').textContent = judul; w.querySelector('.muted').textContent = teks;
    const b = document.createElement('div'); b.className = `qb ${kelas}`;
    b.innerHTML = `${atas}<div class="qb-isi"><p class="qb-nama${nama.length > 32 ? ' qb-panjang' : ''}">${nama}</p></div>${bawah}`;
    const isi = b.querySelector('.qb-isi'); isi.append(w.querySelector('#qr')); isi.insertAdjacentHTML('beforeend', `<p class="qb-kode">Kode <b>${kode}</b></p>`);
    w.querySelector('h3').after(b);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    b.classList.add('qb-tunggu');
    const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { b.classList.replace('qb-tunggu', 'qb-muncul'); io.disconnect(); } }, { rootMargin: '0px 0px -20% 0px' });
    io.observe(w);
  };

  const api = { matrix, svg, encode, hias, pasang };
  if (typeof module !== 'undefined') module.exports = api; else window.DK_QR = api;
})();
