// Lampion Terbang: setiap ucapan menjadi lampion yang naik pelan. Ucapan baru = lampion besar di depan.
// Lampion digambar sekali ke canvas kecil (sprite), per frame cukup drawImage: ringan untuk berjam-jam.
(() => {
  const { mix, rng } = TV_UTIL;
  window.TV_MODES = window.TV_MODES || {};
  window.TV_MODES.lampion = (canvas, L) => {
    const ctx = canvas.getContext('2d');
    const night = L.dark ? L.bg : mix(L.bg, '#0B1030', 0.85);       // lampion butuh langit gelap; warna klien tetap terasa
    const warm = mix('#F2A33A', L.accent, 0.3);
    let W = 1280, H = 720, sky, sprites = [];
    const lamps = [];           // lampion latar, jumlahnya tetap (maks 30)
    const heroes = [];          // lampion ucapan baru, maks 3 bersamaan
    let ids = [];

    function sprite(s) {
      const c = document.createElement('canvas'); c.width = c.height = s * 2;
      const g = c.getContext('2d'), m = s;
      const glow = g.createRadialGradient(m, m * 1.05, 0, m, m * 1.05, m);
      glow.addColorStop(0, mix(warm, '#FFFFFF', 0.2, 0.55)); glow.addColorStop(0.45, mix(warm, warm, 0, 0.18)); glow.addColorStop(1, mix(warm, warm, 0, 0));
      g.fillStyle = glow; g.fillRect(0, 0, s * 2, s * 2);
      const w = s * 0.5, h = s * 0.66, x = m - w / 2, y = m - h / 2;
      const body = g.createLinearGradient(0, y, 0, y + h);
      body.addColorStop(0, mix(warm, '#7A2E12', 0.35)); body.addColorStop(0.55, mix(warm, '#FFE2A8', 0.35)); body.addColorStop(1, '#FFF2C9');
      g.fillStyle = body;
      g.beginPath();
      g.moveTo(x + w * 0.12, y); g.lineTo(x + w * 0.88, y);
      g.quadraticCurveTo(x + w * 1.08, y + h * 0.55, x + w * 0.84, y + h);
      g.lineTo(x + w * 0.16, y + h);
      g.quadraticCurveTo(x - w * 0.08, y + h * 0.55, x + w * 0.12, y);
      g.fill();
      g.fillStyle = mix(warm, '#4A1A0A', 0.5);
      g.fillRect(x + w * 0.1, y - s * 0.02, w * 0.8, s * 0.04);
      g.fillRect(x + w * 0.2, y + h - s * 0.01, w * 0.6, s * 0.035);
      g.fillStyle = 'rgba(255,255,255,.9)';
      g.beginPath(); g.ellipse(m, y + h * 0.88, w * 0.1, h * 0.06, 0, 0, Math.PI * 2); g.fill();
      return c;
    }
    function build() {
      sky = document.createElement('canvas'); sky.width = W; sky.height = H;
      const g = sky.getContext('2d'), R = rng(11);
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, mix(night, '#000000', 0.25)); grad.addColorStop(0.7, night); grad.addColorStop(1, mix(night, warm, 0.18));
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + R() * 0.6})`; const r = R() * 1.4 + 0.3; g.beginPath(); g.arc(R() * W, R() * H * 0.75, r, 0, 7); g.fill(); }
      // perbukitan + atap rumah di kejauhan
      for (const [k, a] of [[0.86, 0.55], [0.92, 0.75]]) {
        g.fillStyle = mix(night, '#000000', a);
        g.beginPath(); g.moveTo(0, H);
        for (let x = 0; x <= W; x += 8) g.lineTo(x, H * k - 26 * Math.sin(x / 170 + a * 9) - 14 * Math.sin(x / 61));
        g.lineTo(W, H); g.fill();
      }
      sprites = [26, 40, 60, 225].map((s) => sprite(Math.round(s * H / 720 * (s > 200 && W < H ? 0.45 : 1))));
    }
    function reset(l, anywhere) {
      l.depth = Math.random();
      l.size = l.depth < 0.45 ? 0 : l.depth < 0.85 ? 1 : 2;
      l.x = Math.random() * W;
      l.y = anywhere ? Math.random() * H : H + 60 + Math.random() * 120;
      l.v = (10 + l.depth * 22) * H / 720;
      l.ph = Math.random() * 6.3;
      l.id = ids.length ? ids[Math.floor(Math.random() * ids.length)] : null;
    }
    function fill() {
      const n = Math.min(30, Math.max(8, ids.length));
      while (lamps.length < n) { const l = {}; reset(l, true); lamps.push(l); }
      lamps.length = n;
    }
    function launch(w) {
      if (heroes.length >= 3) heroes.shift();
      for (const h of heroes) if (h.diam) { h.diam = false; h.v = H * 0.2; }   // lampion sebelumnya naik lagi, yang baru berdiri di bawah nama
      heroes.push({ id: w.id, diam: W > H, x: W * (W > H ? 0.185 : 0.2 + Math.random() * 0.14), y: H + 160, v: 46 * H / 720, ph: Math.random() * 6 });
      if (!ids.includes(w.id)) { ids.push(w.id); if (ids.length > 1000) ids.shift(); fill(); }
    }
    // Lampion meredup di dekat nama pengantin supaya namanya selalu terbaca.
    let nama = null;
    const redup = (s, x, y) => {
      if (!nama) return 1;
      const jauh = Math.hypot(Math.max(0, nama.l - x, x - nama.r), Math.max(0, nama.t - y, y - nama.b)) - s.width / 4;
      return Math.min(1, Math.max(0.12, jauh / (H * 0.1)));
    };
    const draw = (s, x, y, a) => { ctx.globalAlpha = a * redup(s, x, y); ctx.drawImage(s, Math.round(x - s.width / 2), Math.round(y - s.height / 2)); };

    return {
      cardSide: 'right',
      sceneDark: true,
      resize(w, h) {
        const k = Math.min(1, 1920 / w); W = Math.round(w * k); H = Math.round(h * k);
        canvas.width = W; canvas.height = H; build();
        lamps.forEach((l) => reset(l, true));
      },
      restore(list) { ids = list.map((w) => w.id).slice(-1000); fill(); },
      arrive: launch,
      highlight: launch,
      remove(id) {
        ids = ids.filter((x) => x !== id);
        for (const l of lamps) if (l.id === id) l.id = null;
        for (let i = heroes.length - 1; i >= 0; i--) if (heroes[i].id === id) heroes.splice(i, 1);
        fill();
      },
      frame(dt, t) {
        ctx.globalAlpha = 1; ctx.drawImage(sky, 0, 0);
        const b = document.querySelector('#names')?.getBoundingClientRect(), z = W / innerWidth;
        nama = b?.width ? { l: b.left * z, r: b.right * z, t: (b.top - innerHeight * 0.05) * z, b: b.bottom * z } : null;
        const k = this.calm ? 0.25 : 1;   // kurangi gerakan: naik jauh lebih pelan
        for (const l of lamps) {
          l.y -= l.v * dt * k;
          if (l.y < -80) reset(l, false);
          const flick = 0.82 + 0.18 * Math.sin(t * 3 + l.ph * 5);
          draw(sprites[l.size], l.x + Math.sin(t * 0.5 + l.ph) * 14 * l.depth, l.y, (0.35 + l.depth * 0.6) * flick);
        }
        for (let i = heroes.length - 1; i >= 0; i--) {
          const h = heroes[i];
          if (h.diam) h.y += (H * 0.735 - h.y) * (this.calm ? 1 : 1 - Math.exp(-1.1 * dt));
          else { h.y -= h.v * dt * k; h.v *= 1 - 0.02 * dt; }
          if (h.y < -200) { heroes.splice(i, 1); continue; }
          draw(sprites[3], h.x + Math.sin(t * 0.7 + h.ph) * (h.diam ? 8 : 22), h.y, 0.92 + 0.08 * Math.sin(t * 4 + h.ph));
        }
        ctx.globalAlpha = 1;
      },
    };
  };
})();
