// Mode khas Dua Kenari: setiap ucapan menjadi kenari pixel yang terbang membawa surat lalu hinggap di pohon.
// Digambar di canvas kecil (tinggi 180 px) lalu diperbesar tajam oleh CSS, jadi ringan di laptop lama.
(() => {
  const SPR = {
    perch: ['...yyy...', '..yyyyk..', '..yyyyyoo', '.wwyyyy..', 'wwwybbb..', '.wwbbbb..', '...l.l...'],
    up:    ['.w.......', '.ww.yyy..', '..wyyyyk.', '..yyyyyoo', '...ybbb..', '....bb...'],
    down:  ['....yyy..', '...yyyyk.', '..wyyyyoo', '.wwwbbb..', '.ww.bb...', 'w........'],
    mail:  ['eeeee', 'edede', 'eedee', 'eeeee'],
    heart: ['.r.r.', 'rrrrr', '.rrr.', '..r..'],
  };
  const PAL = { y: '#E8B83A', b: '#F6D77A', w: '#B8862B', k: '#1A1A1A', o: '#E07A2E', l: '#7A4A1E', e: '#FFFFFF', d: '#C9C2B8', r: '#E0455A' };
  // Sprite -> canvas kecil sekali saja (normal + dibalik), lalu cukup drawImage per frame.
  const bake = (rows, flip) => {
    const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
    const x = c.getContext('2d');
    rows.forEach((row, j) => [...row].forEach((ch, i) => { if (PAL[ch]) { x.fillStyle = PAL[ch]; x.fillRect(flip ? row.length - 1 - i : i, j, 1, 1); } }));
    return c;
  };
  const S = {}; for (const k in SPR) S[k] = [bake(SPR[k], false), bake(SPR[k], true)];

  const { rng } = TV_UTIL, mix = (a, b, t) => TV_UTIL.mix(a, b, t);

  window.TV_MODES = window.TV_MODES || {};
  window.TV_MODES.kenari = (canvas, L) => {
    canvas.classList.add('pixel');
    const ctx = canvas.getContext('2d');
    const H = 180;
    let W = 320, bg, spots = [], stars = [], clouds = [];
    const birds = new Map();   // id -> bird
    const hearts = [];         // paling banyak beberapa buah, dibuang saat selesai
    let order = 0, hopT = 2;

    const sky = L.bg, darkSky = L.dark;
    const ground = mix(L.bg, '#2C5A35', darkSky ? 0.55 : 0.75);

    function build() {
      bg = document.createElement('canvas'); bg.width = W; bg.height = H;
      const g = bg.getContext('2d'), R = rng(7);
      // langit bergaris (banding) ala 16-bit
      for (let i = 0; i < 6; i++) { g.fillStyle = mix(sky, darkSky ? '#000000' : '#FFFFFF', 0.08 * (5 - i)); g.fillRect(0, Math.floor(i * H / 7), W, Math.ceil(H / 7) + 1); }
      g.fillStyle = sky; g.fillRect(0, Math.floor(6 * H / 7), W, H);
      stars = [];
      if (darkSky) for (let i = 0; i < 70; i++) { const s = [Math.floor(R() * W), Math.floor(R() * H * 0.6)]; g.fillStyle = R() > 0.8 ? '#FFC857' : '#FFFFFF'; g.fillRect(s[0], s[1], 1, 1); stars.push(s); }
      // bulan / matahari
      const mx = Math.round(W * 0.55), my = 22;
      g.fillStyle = darkSky ? '#F7F1E3' : '#FFE29A';
      for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) if (x * x + y * y <= 81) g.fillRect(mx + x, my + y, 1, 1);
      if (darkSky) { g.fillStyle = mix(sky, '#000', 0.08); for (let y = -9; y <= 9; y++) for (let x = -9; x <= 9; x++) if ((x - 4) * (x - 4) + (y + 2) * (y + 2) <= 49) g.fillRect(mx + x, my + y, 1, 1); }
      // bukit
      g.fillStyle = mix(ground, sky, 0.45);
      for (let x = 0; x < W; x++) { const h = 20 + Math.round(8 * Math.sin(x / 23) + 5 * Math.sin(x / 9 + 1)); g.fillRect(x, H - 14 - h, 1, h); }
      g.fillStyle = ground; g.fillRect(0, H - 14, W, 14);
      g.fillStyle = mix(ground, '#FFFFFF', 0.25); g.fillRect(0, H - 14, W, 2);
      // pohon di kanan
      const tx = Math.round(W * 0.74), base = H - 14;
      const trunk = '#6B4A2B', trunkHi = '#8A6238';
      g.fillStyle = trunk; g.fillRect(tx - 4, base - 70, 9, 70);
      g.fillStyle = trunkHi; g.fillRect(tx - 4, base - 70, 2, 70);
      const branch = (x, y, dx, dy, n) => { for (let i = 0; i < n; i++) { g.fillStyle = trunk; g.fillRect(Math.round(x + dx * i), Math.round(y + dy * i), 3, 3); } };
      branch(tx, base - 60, -1.3, -0.8, 34); branch(tx, base - 55, 1.3, -0.9, 30); branch(tx, base - 75, -0.6, -1, 22); branch(tx, base - 75, 0.7, -1, 20);
      const blobs = [[tx - 44, base - 92, 22], [tx + 40, base - 88, 21], [tx - 16, base - 112, 25], [tx + 18, base - 110, 24], [tx, base - 132, 20], [tx - 62, base - 70, 14], [tx + 60, base - 66, 13]];
      const greens = ['#2C7A45', '#3DA35D', '#57C26F'];
      for (const [cx, cy, r] of blobs) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
        const d = x * x + y * y; if (d > r * r) continue;
        const shade = y < -r * 0.35 ? 2 : y < r * 0.3 ? 1 : 0;           // atas terang, bawah gelap
        g.fillStyle = greens[((x + y) & 1) && R() > 0.6 ? Math.max(0, shade - 1) : shade];   // dither
        g.fillRect(cx + x, cy + y, 1, 1);
      }
      // titik hinggap = tepi atas tajuk yang tidak tertutup tajuk lain
      spots = [];
      for (const [cx, cy, r] of blobs) for (let a = -2.7; a <= -0.45; a += 9 / r) {
        const x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r);
        if (blobs.some(([bx, by, br]) => (bx !== cx || by !== cy) && (x - bx) ** 2 + (y - by) ** 2 < (br - 1) ** 2)) continue;
        if (spots.some((s) => Math.abs(s.x - x) < 10 && Math.abs(s.y - y) < 6)) continue;
        spots.push({ x, y, used: null });
      }
      spots.sort(() => R() - 0.5);
      clouds = [0, 1, 2].map((i) => ({ x: W * (0.25 + R() * 0.35), y: 12 + i * 16 + R() * 6, w: 18 + Math.floor(R() * 16), v: 1 + R() * 1.5 }));
    }

    const free = () => spots.find((s) => !s.used);
    function evictOldest() {
      let old = null;
      for (const b of birds.values()) if (b.state === 'perch' && (!old || b.order < old.order)) old = b;
      if (old) leave(old);
      return old?.spot;
    }
    function leave(b) {
      if (b.spot) b.spot.used = null;
      b.state = 'leave'; b.t = 0; b.spot = null;
      b.from = { x: b.x, y: b.y }; b.to = { x: W + 20, y: -10 + Math.random() * 40 }; b.ctrl = { x: (b.x + W) / 2, y: b.y - 40 }; b.dur = 3.5;
    }
    function fly(w, spot) {
      const b = birds.get(w.id) || { id: w.id };
      b.order = ++order; b.state = 'fly'; b.t = 0; b.spot = spot; spot.used = w.id; b.mail = true;
      b.from = { x: -12, y: 20 + Math.random() * (H * 0.45) };
      b.to = { x: spot.x - 4, y: spot.y - 7 };
      b.ctrl = { x: W * (0.3 + Math.random() * 0.2), y: Math.min(b.from.y, b.to.y) - 30 - Math.random() * 20 };
      b.dur = 4.5 + Math.random();
      b.x = b.from.x; b.y = b.from.y; b.face = 0;
      birds.set(w.id, b);
    }
    function perchNow(w, spot) {
      spot.used = w.id;
      birds.set(w.id, { id: w.id, order: ++order, state: 'perch', spot, x: spot.x - 4, y: spot.y - 7, face: Math.random() > 0.5 ? 1 : 0, hop: 0, flap: 0 });
    }
    const heart = (x, y) => { hearts.push({ x, y, t: 0 }); if (hearts.length > 12) hearts.shift(); };

    return {
      cardSide: 'left',
      resize(w, h) {
        W = Math.max(240, Math.round(H * w / h));
        canvas.width = W; canvas.height = H;
        const keep = [...birds.values()].filter((b) => b.state !== 'leave').sort((a, b) => a.order - b.order).map((b) => ({ id: b.id }));
        birds.clear(); build(); ctx.imageSmoothingEnabled = false;
        keep.slice(-spots.length).forEach((w) => perchNow(w, free()));
      },
      restore(list) { list.slice(-spots.length).forEach((w) => { const s = free(); if (s) perchNow(w, s); }); },
      arrive(w) {
        const old = birds.get(w.id);
        if (old && old.state === 'perch') return this.highlight(w);
        fly(w, free() || evictOldest() || spots[0]);
      },
      highlight(w) {
        const b = birds.get(w.id);
        if (!b || b.state === 'leave') return this.arrive({ ...w, id: w.id }); // sudah terbang pergi -> datang lagi
        if (b.state === 'perch') { b.flap = 2.2; heart(b.x + 3, b.y - 6); }
      },
      remove(id) { const b = birds.get(id); if (b && b.state !== 'leave') leave(b); },
      frame(dt, t) {
        ctx.drawImage(bg, 0, 0);
        if (stars.length) { ctx.fillStyle = '#FFFFFF'; for (let i = 0; i < 6; i++) { const s = stars[(Math.floor(t * 2) * 7 + i * 11) % stars.length]; ctx.fillRect(s[0] - 1, s[1], 3, 1); ctx.fillRect(s[0], s[1] - 1, 1, 3); } }
        ctx.fillStyle = darkSky ? 'rgba(247,241,227,.18)' : 'rgba(255,255,255,.85)';
        for (const c of clouds) {
          c.x += c.v * dt; if (c.x > W * 0.62) c.x = W * 0.22;
          const x = Math.round(c.x), y = Math.round(c.y);
          ctx.fillRect(x, y, c.w, 4); ctx.fillRect(x + 4, y - 3, c.w - 10, 3); ctx.fillRect(x + 2, y + 4, c.w - 4, 2);
        }
        // sesekali satu kenari melompat kecil atau menoleh
        if (!this.calm && (hopT -= dt) < 0) {
          hopT = 1.5 + Math.random() * 2.5;
          const perched = [...birds.values()].filter((b) => b.state === 'perch');
          const b = perched[Math.floor(Math.random() * perched.length)];
          if (b) Math.random() > 0.5 ? (b.hop = 0.35) : (b.face ^= 1);
        }
        const flapFrame = Math.floor(t * 8) % 2 ? 'up' : 'down';
        for (const b of birds.values()) {
          if (b.state === 'fly' || b.state === 'leave') {
            b.t += this.calm ? 1 : dt / b.dur;   // kurangi gerakan: langsung hinggap / pergi
            const k = Math.min(1, b.t), e = b.state === 'fly' ? 1 - (1 - k) ** 2 : k * k, u = 1 - e;
            const nx = u * u * b.from.x + 2 * u * e * b.ctrl.x + e * e * b.to.x;
            const ny = u * u * b.from.y + 2 * u * e * b.ctrl.y + e * e * b.to.y + Math.sin(t * 6 + b.order) * 1.2 * (1 - k);
            b.face = nx < b.x ? 1 : 0; b.x = nx; b.y = ny;
            if (k >= 1) {
              if (b.state === 'leave') { birds.delete(b.id); continue; }
              b.state = 'perch'; b.x = b.to.x; b.y = b.to.y; b.flap = 0.6; b.hop = 0; b.mail = false; heart(b.x + 3, b.y - 6);
            }
            ctx.drawImage(S[flapFrame][b.face], Math.round(b.x), Math.round(b.y));
            if (b.mail) ctx.drawImage(S.mail[0], Math.round(b.x + 2), Math.round(b.y + 6));
          } else {
            if (b.hop > 0) b.hop -= dt;
            if (b.flap > 0) b.flap -= dt;
            const spr = b.flap > 0 ? S[flapFrame][b.face] : S.perch[b.face];
            ctx.drawImage(spr, Math.round(b.x), Math.round(b.y - (b.hop > 0 ? 2 : 0) - (b.flap > 0 ? 1 : 0)));
          }
        }
        for (let i = hearts.length - 1; i >= 0; i--) {
          const h = hearts[i]; h.t += dt;
          if (h.t > 1.4) { hearts.splice(i, 1); continue; }
          ctx.globalAlpha = 1 - h.t / 1.4;
          ctx.drawImage(S.heart[0], Math.round(h.x), Math.round(h.y - h.t * 10));
          ctx.globalAlpha = 1;
        }
      },
    };
  };
})();
