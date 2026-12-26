// Pohon Berbunga: pohon sudah berkuncup sejak awal, setiap ucapan mekar jadi satu bunga. TV_TREE juga dipakai halaman poster.
(() => {
  const { mix, rng } = TV_UTIL;

  // Bentuk pohon (koordinat 0..1, akar di 0,0, ke atas = negatif) dibuat sekali dengan seed tetap.
  const SHAPE = (() => {
    const R = rng(2027), branches = [], slots = [];
    const grow = (x, y, ang, len, wid, d) => {
      const x2 = x + Math.cos(ang) * len, y2 = y + Math.sin(ang) * len;
      branches.push({ x, y, x2, y2, wid, d });
      if (d >= 4) for (let i = 0; i < 16; i++) {
        const a = R() * 6.283, r = Math.sqrt(R()) * 0.085;
        slots.push({ x: x2 + Math.cos(a) * r, y: y2 + Math.sin(a) * r * 0.8, rot: R() * 3.14, c: R() });
      }
      if (d >= 6) return;
      const kids = d < 2 ? 2 : R() > 0.4 ? 3 : 2;
      for (let i = 0; i < kids; i++) {
        const spread = (kids === 2 ? (i ? 1 : -1) : i - 1) * (0.32 + R() * 0.25);
        grow(x2, y2, ang + spread + (R() - 0.5) * 0.15, len * (0.7 + R() * 0.1), wid * 0.66, d + 1);
      }
    };
    grow(0, 0, -Math.PI / 2, 0.3, 0.055, 0);
    // Normalisasi: tinggi pohon (termasuk daun) = 1, supaya `size` = tinggi sebenarnya di layar.
    const top = -Math.min(...slots.map((p) => p.y), ...branches.map((b) => b.y2));
    for (const b of branches) { b.x /= top; b.y /= top; b.x2 /= top; b.y2 /= top; b.wid /= top; }
    for (const p of slots) { p.x /= top; p.y /= top; }
    // Urutan daun diacak supaya pohon rimbun merata, bukan dari satu sisi.
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    return { branches, slots };
  })();

  const growth = (n) => 0.55 + 0.45 * Math.min(1, n / 150);
  const leafColors = (L) => [mix('#3F7D3A', L.accent, 0.12), mix('#5E9E4C', L.accent, 0.18), mix('#2F6532', L.fg, 0.1), mix('#86B85A', L.accent, 0.2), L.accent];
  const trunkColor = (L) => mix('#6B4A2B', L.fg, 0.25);

  // Posisi daun ke-i di layar.
  function slot(i, x0, y0, size, n) {
    const s = SHAPE.slots[i % SHAPE.slots.length], k = size * growth(n), j = Math.floor(i / SHAPE.slots.length);
    return { x: x0 + (s.x + j * 0.013) * k, y: y0 + (s.y - j * 0.011) * k, rot: s.rot + j, c: s.c };
  }
  function leaf(ctx, p, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.55, p.rot, 0, 6.283); ctx.fill();
  }
  // Gambar pohon dengan daun di posisi `filled` (array boolean/ids; yang kosong dilewati).
  function draw(ctx, x0, y0, size, filled, L) {
    const n = filled.filter(Boolean).length, k = size * growth(n);
    dahan(ctx, x0, y0, k, L);
    const cols = leafColors(L), r = Math.max(3, 0.03 * k);
    filled.forEach((f, i) => { if (!f) return; const p = slot(i, x0, y0, size, n); leaf(ctx, p, r, cols[i % 9 === 4 ? 4 : Math.floor(p.c * 4)]); });
  }
  function dahan(ctx, x0, y0, k, L) {
    ctx.lineCap = 'round'; ctx.strokeStyle = trunkColor(L);
    for (const b of SHAPE.branches) {
      ctx.lineWidth = Math.max(1, b.wid * k);
      ctx.beginPath(); ctx.moveTo(x0 + b.x * k, y0 + b.y * k); ctx.lineTo(x0 + b.x2 * k, y0 + b.y2 * k); ctx.stroke();
    }
  }
  window.TV_TREE = { draw, slot, growth, leafColors, count: SHAPE.slots.length };

  window.TV_MODES = window.TV_MODES || {};
  window.TV_MODES.pohon = (canvas, L) => {
    const ctx = canvas.getContext('2d');
    let W = 1280, H = 720, cache, x0, y0, size;
    let leaves = [];            // id per posisi daun (null = disembunyikan); maks 1000 ucapan dari tv.js
    let flying = null, pulse = null;
    const petals = Array.from({ length: 7 }, () => ({}));
    const n = () => leaves.filter(Boolean).length;
    // Di TV pohonnya sudah besar sejak ucapan pertama (poster memakai draw() di atas, tidak berubah).
    const besar = () => size * (0.86 + 0.14 * Math.min(1, n() / 150));
    const tempat = (i) => { const s = SHAPE.slots[i % SHAPE.slots.length], k = besar(), j = Math.floor(i / SHAPE.slots.length); return { x: x0 + (s.x + j * 0.013) * k, y: y0 + (s.y - j * 0.011) * k, rot: s.rot + j }; };
    const jari = () => besar() * (0.056 - 0.026 * Math.min(1, n() / 400));
    const mekar = new Image(); mekar.onload = () => { if (cache) rebuild(); }; mekar.src = '../../bersama/gambar/mekar-tv.webp';
    function bunga(g, p, i, r) {
      if (!mekar.naturalWidth) { g.fillStyle = '#C9677A'; g.beginPath(); g.arc(p.x, p.y, r * 0.8, 0, 6.283); g.fill(); return; }
      const s = mekar.naturalHeight;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.drawImage(mekar, (i % (mekar.naturalWidth / s)) * s, 0, s, s, -r, -r, r * 2, r * 2); g.restore();
    }
    // Kuncup dan daun kecil: pohon tidak terlihat gundul walau ucapannya baru sedikit.
    function kuncup(g, p, i, r) {
      leaf(g, { x: p.x - r, y: p.y + r * 0.5, rot: p.rot }, r * 1.5, i % 2 ? '#7E9A76' : '#A3B690');
      g.fillStyle = ['#D98C97', '#F0CDC8', '#A6424F', '#FBF3E6'][i % 4];
      g.beginPath(); g.ellipse(p.x, p.y, r, r * 0.8, p.rot, 0, 6.283); g.fill();
    }
    // Dahan berbunga di tepi atas: tempat kertas ucapan diikat pita (tv.css memasang pitanya di 8% dan 92% lebar kartu).
    function dahanAtas(g) {
      const tegak = W < H, U = tegak ? W * 0.8 : H, a = tegak ? 0 : W * 0.43, y = U * 0.03, R = rng(5), px = W * (tegak ? 0.9 : 0.5), kiri = tegak ? W * 0.05 : W * 0.45;
      g.strokeStyle = trunkColor(L); g.lineCap = 'round';
      for (const [w0, x1, y1, x2, y2] of [[0.014, W + 20, y * 0.7, a, y * 1.25]]) {
        g.lineWidth = U * w0; g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo((x1 + x2) / 2, Math.max(y1, y2) + U * 0.008, x2, y2); g.stroke();
      }
      for (let i = 0; i < 110; i++) kuncup(g, { x: a + R() * (W - a), y: y + (R() - 0.35) * U * 0.05, rot: R() * 3 }, i, U * 0.008);
      for (let i = 0; i < 24; i++) bunga(g, { x: a + (i + 0.2 + R() * 0.6) / 24 * (W - a), y: y + (R() - 0.3) * U * 0.045, rot: R() * 6 }, i, U * (0.02 + R() * 0.014));
      for (const f of [0.08, 0.92]) {   // simpul pita marun
        const x = kiri + px * f, r = U * 0.021, yy = U * 0.045;
        g.fillStyle = '#6E1F2B';
        for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + s * r * 0.9, yy - r * 1.3, x + s * r * 1.7, yy - r * 0.5); g.quadraticCurveTo(x + s * r * 1.7, yy + r * 0.8, x, yy); g.fill(); }
        g.fillStyle = '#8A2B39'; g.beginPath(); g.arc(x, yy, r * 0.42, 0, 6.283); g.fill();
      }
    }

    function rebuild() {
      cache = cache || document.createElement('canvas');   // dipakai ulang: tidak membuat canvas baru tiap daun
      if (cache.width !== W || cache.height !== H) { cache.width = W; cache.height = H; }
      const g = cache.getContext('2d');
      g.fillStyle = L.bg; g.fillRect(0, 0, W, H);
      const halo = g.createRadialGradient(x0, y0 - size * 0.5, 0, x0, y0 - size * 0.5, size * 0.9);
      halo.addColorStop(0, mix(L.bg, L.accent, 0.12)); halo.addColorStop(1, mix(L.bg, L.accent, 0));
      g.fillStyle = halo; g.fillRect(0, 0, W, H);
      g.fillStyle = mix(L.bg, L.fg, 0.08);
      g.beginPath(); g.ellipse(x0, y0 + 6, size * 0.55, size * 0.05, 0, 0, 6.283); g.fill();
      dahan(g, x0, y0, besar(), L);
      const r = jari(), kr = Math.max(3, besar() * 0.011);
      for (let i = 0; i < SHAPE.slots.length; i += 2) kuncup(g, tempat(i), i, kr);
      leaves.forEach((id, i) => { if (id && id !== flying?.id) bunga(g, tempat(i), i, r); });
      dahanAtas(g);
    }
    function petal(p, first) {
      p.x = Math.random() * W * 0.7; p.y = first ? Math.random() * H : -20; p.v = 18 + Math.random() * 20; p.ph = Math.random() * 6; p.r = 3 + Math.random() * 3;
    }
    petals.forEach((p) => petal(p, true));

    return {
      cardSide: 'right',
      resize(w, h) {
        const k = Math.min(1, 1920 / w); W = Math.round(w * k); H = Math.round(h * k);
        canvas.width = W; canvas.height = H;
        // Pohon berdiri di tengah kolom kiri, pucuknya berhenti di bawah nama pengantin.
        const b = document.querySelector('#head')?.getBoundingClientRect(), atas = b?.height ? b.bottom * W / innerWidth : H * 0.2;
        x0 = W * 0.235; y0 = H * 0.95; size = Math.min(y0 - atas - H * 0.03, W * 0.42);
        if (W < H) { x0 = W * 0.762; y0 = H * 0.905; size = W * 0.425; }   // TV tegak: pohon utuh di kanan kotak QR
        rebuild();
      },
      restore(list) { leaves = list.map((w) => w.id).slice(-1000); rebuild(); },
      arrive(w) {
        if (leaves.includes(w.id)) return this.highlight(w);
        leaves.push(w.id); if (leaves.length > 1000) leaves.shift();
        const i = leaves.length - 1, to = tempat(i);
        flying = { id: w.id, i, t: 0, from: { x: W * 0.72, y: H * 0.5 }, to };
        rebuild();
      },
      highlight(w) {
        const i = leaves.indexOf(w.id);
        if (i < 0) return this.arrive(w);
        pulse = { p: tempat(i), t: 0 };
      },
      remove(id) { const i = leaves.indexOf(id); if (i >= 0) { leaves[i] = null; rebuild(); } },
      frame(dt, t) {
        ctx.drawImage(cache, 0, 0);
        const r = jari();
        if (flying) {
          flying.t += this.calm ? 1 : dt / 2.4;
          const k = Math.min(1, flying.t), e = 1 - (1 - k) ** 3, u = 1 - e, f = flying.from, to = flying.to;
          const cx = (f.x + to.x) / 2, cy = Math.min(f.y, to.y) - H * 0.25;
          const p = { x: u * u * f.x + 2 * u * e * cx + e * e * to.x, y: u * u * f.y + 2 * u * e * cy + e * e * to.y, rot: to.rot + (1 - k) * 6 };
          bunga(ctx, p, flying.i, r * (1.8 - 0.8 * k));
          if (k >= 1) { pulse = { p: to, t: 0 }; flying = null; rebuild(); }
        }
        if (pulse) {
          pulse.t += dt;
          if (pulse.t > 2.4) pulse = null;
          else {
            ctx.strokeStyle = L.accent; ctx.globalAlpha = 1 - pulse.t / 2.4; ctx.lineWidth = 3;
            ctx.beginPath(); ctx.arc(pulse.p.x, pulse.p.y, r * (1.1 + (pulse.t % 1.2) * 1.4), 0, 6.283); ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
        ctx.fillStyle = mix(L.accent, L.bg, 0.15, 0.7);
        if (!this.calm) for (const p of petals) {
          p.y += p.v * dt; if (p.y > H + 10) petal(p);
          ctx.beginPath(); ctx.ellipse(p.x + Math.sin(t + p.ph) * 22, p.y, p.r, p.r * 0.6, t + p.ph, 0, 6.283); ctx.fill();
        }
      },
    };
  };
})();
