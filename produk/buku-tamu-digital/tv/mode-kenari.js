// Mode khas Dua Kenari: setiap ucapan diantar kenari pos ke pohon oak di taman; suratnya tetap tergantung di dahan.
// Pohon: etsa Jacob George Strutt (Wellcome Collection, CC BY 4.0), diubah. Semua gambar dibuat RANCANGAN tv-kenari-lukis/buat.py.
(() => {
  const { rng } = TV_UTIL, mix = (a, b, t) => TV_UTIL.mix(a, b, t);
  const POHON = [1500, 1163];   // ukuran gambar pohon; HINGGAP memakai koordinat yang sama, urut tersebar
  const HINGGAP = [[609,619],[1419,214],[60,763],[744,70],[1131,772],[294,250],[996,403],[1437,574],[1149,70],[339,808],[600,295],[879,637],[195,484],[699,844],[1257,358],[906,844],[978,178],[366,574],[1086,592],[438,358],[474,178],[501,844],[852,475],[1302,97],[753,313],[1230,538],[591,70],[537,466],[1320,655],[744,682],[1158,259],[501,709],[1122,448],[204,349],[123,646],[267,700],[330,421],[1374,331],[861,151],[870,340],[987,529],[708,205],[744,565],[987,682],[1365,484],[681,403],[645,745],[798,790],[483,556],[1104,169],[1014,304],[996,79],[996,781],[1302,196],[1167,682],[1122,349]];
  const DUDUK = [0, 103, 420, 317], TERBANG = [430, 233, 572, 187], SAYAP = [1060, 0, 474, 414], BAHU = [400, 370];   // letak di kenari-pos.webp

  window.TV_MODES = window.TV_MODES || {};
  window.TV_MODES.kenari = (canvas, L) => {
    const ctx = canvas.getContext('2d'), G = '../../bersama/gambar/', gelap = L.dark;
    let W = 1280, H = 720, tegak = false, B = 80, bg, depan, S, spots = [], bintang = [], siap = false;
    const birds = new Map();   // id -> kenari
    const hearts = [];         // paling banyak beberapa buah, dibuang saat selesai
    let order = 0, hopT = 2;
    const muat = (n) => { const i = new Image(); i.onload = () => { if (siap) mode.resize(innerWidth, innerHeight); }; i.src = G + n; return i; };
    const isi = muat('pohon-etsa-isi.webp'), garis = muat('pohon-etsa-garis.webp'), burung = muat('kenari-pos.webp'), surat = muat('surat-pos.webp'), bunga = muat('bunga-tepi.webp');
    const kain = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
    const daunTua = gelap ? mix('#1B3A32', L.bg, 0.25) : '#234736', daunMuda = gelap ? mix('#7FAA92', L.bg, 0.25) : '#B9C99E';
    const rumput = gelap ? mix('#2C5346', L.bg, 0.45) : mix('#8FA57F', L.bg, 0.3), tinta = gelap ? mix(L.fg, L.bg, 0.55) : mix(L.accent, L.bg, 0.45);

    // Pohon dua lapis: bidang daun (abu-abunya = terang/gelap) diwarnai, lalu garis etsa di atasnya.
    function pohon(w, tua, muda, garisnya, tebal) {
      const c = kain(w, w * POHON[1] / POHON[0]), g = c.getContext('2d');
      if (!isi.naturalWidth || !garis.naturalWidth) return c;
      g.drawImage(isi, 0, 0, c.width, c.height);
      g.globalCompositeOperation = 'multiply'; g.fillStyle = muda; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'lighten'; g.fillStyle = tua; g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(isi, 0, 0, c.width, c.height);
      const l = kain(c.width, c.height), x = l.getContext('2d'); x.drawImage(garis, 0, 0, l.width, l.height); x.globalCompositeOperation = 'source-in'; x.fillStyle = garisnya; x.fillRect(0, 0, l.width, l.height);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = tebal; g.drawImage(l, 0, 0);
      return c;
    }
    const potong = ([x, y, w, h], skala, balik) => {
      const c = kain(w * skala, h * skala), g = c.getContext('2d');
      if (balik) { g.translate(c.width, 0); g.scale(-1, 1); }
      if (burung.naturalWidth) { g.imageSmoothingQuality = 'high'; g.drawImage(burung, x, y, w, h, 0, 0, w * skala, h * skala); }
      return c;
    };

    function build() {
      const R = rng(7); bg = kain(W, H); const g = bg.getContext('2d'), U = tegak ? W * 0.9 : H;
      const la = g.createLinearGradient(0, 0, 0, H * 0.8); la.addColorStop(0, gelap ? mix(L.bg, '#000000', 0.25) : mix(L.bg, '#FFFFFF', 0.35)); la.addColorStop(1, gelap ? mix(L.bg, '#FFFFFF', 0.07) : mix(L.bg, '#E9B79A', 0.22));
      g.fillStyle = la; g.fillRect(0, 0, W, H);
      // langit beretsa: garis pendek mendatar bergerombol
      g.strokeStyle = tinta; g.lineCap = 'round';
      for (let i = 0; i < 11; i++) {
        const cx = R() * W, cy = H * (0.05 + R() * 0.52), n = 9 + R() * 9; if (tegak ? cy < H * 0.17 : cy < H * 0.24 && cx < W * 0.62) continue;   // jangan melintasi nama pengantin
        for (let j = 0; j < n; j++) { const p = U * (0.05 + R() * 0.13), x = cx + (R() - 0.5) * U * 0.34, y = cy + (j - n / 2) * U * 0.0062; g.globalAlpha = 0.12 + R() * 0.14; g.lineWidth = Math.max(1, U * 0.0012); g.beginPath(); g.moveTo(x - p / 2, y); g.quadraticCurveTo(x, y + U * 0.002, x + p / 2, y); g.stroke(); }
      }
      g.globalAlpha = 1; bintang = [];
      if (gelap) {
        for (let i = 0; i < 80; i++) { const s = [R() * W, R() * H * 0.55, U * (0.0011 + R() * 0.0016)]; g.fillStyle = i % 5 ? '#FFFFFF' : '#FFD98A'; g.globalAlpha = 0.35 + R() * 0.5; g.beginPath(); g.arc(s[0], s[1], s[2], 0, 6.283); g.fill(); bintang.push(s); }
        g.globalAlpha = 1; const mx = W * (tegak ? 0.9 : 0.57), my = H * (tegak ? 0.05 : 0.11), r = U * 0.045, h = g.createRadialGradient(mx, my, r * 0.8, mx, my, r * 4); h.addColorStop(0, 'rgba(255,236,190,.35)'); h.addColorStop(1, 'rgba(255,236,190,0)');
        g.fillStyle = h; g.fillRect(mx - r * 4, my - r * 4, r * 8, r * 8); g.fillStyle = '#F8EBCB'; g.beginPath(); g.arc(mx, my, r, 0, 6.283); g.fill();
      }
      // hutan jauh yang samar, lalu dua lereng rumput
      const kaki = H * (tegak ? 0.9 : 0.845), jauh = [0.18, 0.3, 0.42].map((t) => pohon(U * 0.52, mix(L.bg, daunTua, t), mix(L.bg, daunMuda, t + 0.18), mix(L.bg, daunTua, t + 0.2), 0.5));
      for (let k = 0; k < 3; k++) for (let i = -1; i < (tegak ? 5 : 8); i++) { const c = jauh[k], z = 0.62 + R() * 0.45, x = (i + k * 0.35 + R() * 0.3) * W / (tegak ? 4 : 7); g.save(); g.translate(x + c.width / 2, kaki - U * 0.045 + k * U * 0.012); g.scale(R() > 0.5 ? z : -z, z * (0.55 + k * 0.05)); g.drawImage(c, -c.width / 2, -c.height); g.restore(); }
      const lereng = (y0, a, warna, isiArsir) => {
        const f = (x) => y0 - Math.sin(x / W * 3.1 + a) * U * 0.03 - Math.sin(x / W * 7 + a * 2) * U * 0.008;
        g.fillStyle = warna; g.beginPath(); g.moveTo(0, H); for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, f(x)); g.lineTo(W, H); g.fill();
        g.strokeStyle = isiArsir; g.lineWidth = Math.max(1, U * 0.0013);
        for (let i = 0; i < 2600; i++) { const x = R() * W, y = f(x) + U * 0.004 + R() ** 1.4 * (H - f(x)), t = U * (0.004 + R() * 0.007) * (0.6 + (y - f(x)) / (H - f(x))); g.globalAlpha = 0.18 + R() * 0.34; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + t * 0.15, y - t * 0.7, x + t * (R() - 0.3), y - t); g.stroke(); }
        g.globalAlpha = 1;
      };
      lereng(kaki - U * 0.03, 0.4, mix(rumput, L.bg, 0.35), mix(rumput, daunTua, 0.45)); lereng(kaki + U * 0.02, 2.4, rumput, mix(rumput, daunTua, 0.7));
      // pohon utama di kanan; TV tegak: di samping kotak QR
      const pw = tegak ? W * 0.98 : Math.min(W * 0.6, H * 1.06), px = tegak ? W * 1.03 - pw * 0.8 : W * 0.765 - pw * 0.53, py = kaki + U * 0.03 - pw * POHON[1] / POHON[0], k = pw / POHON[0];
      const by = g.createRadialGradient(0, 0, 0, 0, 0, 1); by.addColorStop(0, gelap ? 'rgba(0,0,0,.4)' : 'rgba(35,71,54,.42)'); by.addColorStop(1, 'rgba(35,71,54,0)');
      g.save(); g.translate(px + pw * 0.53, kaki + U * 0.022); g.scale(pw * 0.36, U * 0.035); g.fillStyle = by; g.fillRect(-1, -1, 2, 2); g.restore();
      g.drawImage(pohon(pw, daunTua, daunMuda, gelap ? mix('#0E211C', L.bg, 0.2) : '#1B3A2C', 0.66), px, py);
      if (tegak) hamparan(g, px + pw * 0.34, px + pw * 0.74, kaki + U * 0.055, U * 0.085);   // bunga di pangkal pohon
      B = U * (tegak ? 0.098 : 0.088); const z = B / DUDUK[2];
      S = [0, 1].map((f) => ({ duduk: potong(DUDUK, z, f), terbang: potong(TERBANG, z * 0.95, f), sayap: potong(SAYAP, z * 0.86, f) }));
      spots = []; for (const [hx, hy] of HINGGAP) { const x = px + hx * k, y = py + hy * k; if (x < W - B * 0.55 && (tegak ? x > W * 0.6 && y > H * 0.53 && y < H * 0.83 : x > W * 0.6 && y > B && (x < W * 0.605 || y < H * 0.565)) && spots.every((s) => Math.hypot(s.x - x, (s.y - y) * 1.2) >= B * 1.12)) spots.push({ x, y, used: null }); }
      // bunga di tepi bawah; di sisi kiri merendah supaya jumlah ucapan dan kredit tetap terbaca
      depan = kain(W, U * 0.16); hamparan(depan.getContext('2d'), tegak ? -W * 0.3 : W * 0.2, W * 1.3, depan.height + U * (tegak ? 0.045 : 0.012), U * 0.13);
    }

    // deretan bunga dari x0 sampai x1, kedua ujungnya melandai masuk ke rumput
    function hamparan(g, x0, x1, dasar, t) {
      if (!bunga.naturalWidth) return;
      const l = t * 1600 / 300, p = Math.min(t * 2.2, (x1 - x0) / 2), R = rng(3);
      for (let x = Math.floor(x0); x < x1; x += 2) {
        const u = Math.min(1, (x - x0) / p, (x1 - x) / p), turun = t * (1 - Math.sin(u * 1.571)) * 0.82, sx = ((x - x0) % l) / l * 1600, h = t - turun;
        if (x > -2 && x < g.canvas.width) g.drawImage(bunga, sx, 0, 2 / l * 1600, 300 * h / t, x, dasar - h, 2.6, h);
      }
      g.strokeStyle = mix(rumput, daunTua, 0.45); g.lineCap = 'round'; g.lineWidth = Math.max(1, t * 0.014);
      for (let i = 0; i < (x1 - x0) / 5; i++) { const x = x0 + R() * (x1 - x0), y = dasar + t * 0.03, h = t * (0.06 + R() * 0.12); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * 0.6, x + h * (R() - 0.5), y - h); g.stroke(); }
    }
    const kosong = () => spots.find((s) => !s.used);
    function leave(b) {
      if (b.spot) b.spot.used = null;
      b.state = 'leave'; b.t = 0; b.spot = null; b.surat = false;
      b.from = { x: b.x, y: b.y }; b.to = { x: W + B, y: H * Math.random() * 0.2 - B * 0.5 }; b.ctrl = { x: (b.x + W) / 2, y: b.y - H * 0.22 }; b.dur = 3.5;
    }
    function evictOldest() {
      let old = null;
      for (const b of birds.values()) if (b.state === 'perch' && (!old || b.order < old.order)) old = b;
      const s = old?.spot; if (old) leave(old);
      return s;
    }
    function fly(w, spot) {
      const b = birds.get(w.id) || { id: w.id };
      b.order = ++order; b.state = 'fly'; b.t = 0; b.spot = spot; spot.used = w.id; b.surat = true;
      // lewat padang di bawah kartu, supaya tidak pernah menutupi nama pengantin; TV tegak: dari tepi kanan
      const r = Math.random(); b.from = tegak ? { x: W + B, y: H * (0.84 + r * 0.05) } : { x: -B, y: H * (0.82 + r * 0.05) }; b.to = { x: spot.x, y: spot.y };
      b.ctrl = tegak ? { x: W * 0.72, y: H * 0.86 } : { x: W * (0.49 + r * 0.05), y: H * 0.97 };
      b.dur = 4.5 + Math.random(); b.x = b.from.x; b.y = b.from.y; b.face = 0; b.flap = b.hop = 0;
      birds.set(w.id, b);
    }
    function perchNow(w, spot) {
      spot.used = w.id;
      birds.set(w.id, { id: w.id, order: ++order, state: 'perch', spot, x: spot.x, y: spot.y, face: Math.random() > 0.5 ? 1 : 0, hop: 0, flap: 0, surat: true });
    }
    const heart = (x, y) => { hearts.push({ x, y, t: 0 }); if (hearts.length > 12) hearts.shift(); };
    function hati(x, y, r) { ctx.fillStyle = '#B3263C'; ctx.beginPath(); ctx.moveTo(x, y + r * 0.9); ctx.bezierCurveTo(x - r * 1.5, y - r * 0.2, x - r * 0.7, y - r * 1.2, x, y - r * 0.35); ctx.bezierCurveTo(x + r * 0.7, y - r * 1.2, x + r * 1.5, y - r * 0.2, x, y + r * 0.9); ctx.fill(); }
    // kenari terbang: badan + dua sayap yang mengepak (sayap jauh lebih gelap, di belakang badan)
    function terbang(b, kepak, miring) {
      const f = b.face, s = S[f], a = f ? -1 : 1, z = B / DUDUK[2] * 0.86, bx = BAHU[0] * z, by = BAHU[1] * z;
      ctx.save(); ctx.translate(b.x, b.y - B * 0.3); ctx.rotate(miring * a);
      const sayap = (dx, dy, k, al) => { ctx.save(); ctx.globalAlpha = al; ctx.translate(dx * a, dy); ctx.scale(1, k); ctx.drawImage(s.sayap, f ? bx - s.sayap.width : -bx, -by); ctx.restore(); };
      sayap(B * 0.34, -B * 0.1, kepak * 0.85, 0.72);
      ctx.drawImage(s.terbang, -s.terbang.width / 2, -s.terbang.height / 2);
      sayap(B * 0.24, -B * 0.05, kepak, 1);
      ctx.restore();
    }
    function gantung(x, y, t, n) {   // surat berpita di bawah dahan
      const w = B * 0.4, h = w * 110 / 150, tali = B * 0.16; if (!surat.naturalWidth) return;
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(t * 0.9 + n * 1.7) * 0.07); ctx.strokeStyle = '#A82234'; ctx.lineWidth = Math.max(1, B * 0.018);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-w * 0.36, tali); ctx.moveTo(0, 0); ctx.lineTo(w * 0.36, tali); ctx.stroke(); ctx.drawImage(surat, -w / 2, tali - h * 0.08, w, h); ctx.restore();
    }

    const mode = {
      cardSide: 'left',
      resize(w, h) {
        siap = true; tegak = h > w; const k = Math.min(1, 1920 / Math.max(w, h)); W = Math.round(w * k); H = Math.round(h * k); canvas.width = W; canvas.height = H; ctx.imageSmoothingQuality = 'high';
        const keep = [...birds.values()].filter((b) => b.state !== 'leave').sort((a, b) => a.order - b.order).map((b) => ({ id: b.id }));
        birds.clear(); build(); keep.slice(-spots.length).forEach((b) => perchNow(b, kosong()));
      },
      restore(list) { list.slice(-spots.length).forEach((w) => { const s = kosong(); if (s) perchNow(w, s); }); },
      arrive(w) {
        const old = birds.get(w.id);
        if (old && old.state === 'perch') return this.highlight(w);
        fly(w, kosong() || evictOldest() || spots[0]);
      },
      highlight(w) {
        const b = birds.get(w.id);
        if (!b || b.state === 'leave') return this.arrive({ ...w, id: w.id }); // sudah terbang pergi -> datang lagi
        if (b.state === 'perch') { b.flap = 2.2; heart(b.x, b.y - B * 0.9); }
      },
      remove(id) { const b = birds.get(id); if (b && b.state !== 'leave') leave(b); },
      frame(dt, t) {
        ctx.drawImage(bg, 0, 0);
        if (bintang.length) { ctx.fillStyle = '#FFFFFF'; for (let i = 0; i < 6; i++) { const s = bintang[(Math.floor(t * 0.7) * 7 + i * 11) % bintang.length]; ctx.globalAlpha = Math.sin((t * 0.7 % 1) * 3.14); ctx.beginPath(); ctx.arc(s[0], s[1], s[2] * 2.2, 0, 6.283); ctx.fill(); } ctx.globalAlpha = 1; }
        // sesekali satu kenari melompat kecil atau menoleh
        if (!this.calm && (hopT -= dt) < 0) {
          hopT = 1.5 + Math.random() * 2.5; const duduk = [...birds.values()].filter((b) => b.state === 'perch'), b = duduk[Math.floor(Math.random() * duduk.length)];
          if (b) Math.random() > 0.5 ? (b.hop = 0.35) : (b.face ^= 1);
        }
        const kepak = (b) => 0.25 + 0.8 * Math.cos(t * 15 + b.order * 1.3);
        for (const b of birds.values()) if (b.state === 'perch') gantung(b.x + B * 0.06, b.y, this.calm ? 0 : t, b.order);
        for (const b of birds.values()) if (b.state === 'perch') {
          if (b.hop > 0) b.hop -= dt; if (b.flap > 0) b.flap -= dt;
          if (b.flap > 0 && !this.calm) { terbang({ ...b, y: b.y - B * 0.1 }, kepak(b), -0.35); continue; }
          const s = S[b.face].duduk, z = 0.84 + (b.order * 7 % 5) * 0.055; ctx.save(); ctx.translate(b.x, b.y - (b.hop > 0 ? Math.sin(b.hop / 0.35 * 3.14) * B * 0.12 : 0)); ctx.rotate(((b.order * 5 % 7) - 3) * 0.035); ctx.scale(z, z); ctx.drawImage(s, -s.width * (b.face ? 0.28 : 0.72), -s.height * 0.93); ctx.restore();
        }
        ctx.drawImage(depan, 0, H - depan.height);
        for (const b of birds.values()) if (b.state === 'fly' || b.state === 'leave') {
          b.t += this.calm ? 1 : dt / b.dur;   // kurangi gerakan: langsung hinggap / pergi
          const k = Math.min(1, b.t), e = b.state === 'fly' ? 1 - (1 - k) ** 2 : k * k, u = 1 - e;
          const nx = u * u * b.from.x + 2 * u * e * b.ctrl.x + e * e * b.to.x, ny = u * u * b.from.y + 2 * u * e * b.ctrl.y + e * e * b.to.y + Math.sin(t * 5 + b.order) * B * 0.07 * (1 - k);
          const miring = Math.max(-0.5, Math.min(0.45, Math.atan2(ny - b.y, Math.abs(nx - b.x) + 0.01) * 0.6)); if (Math.abs(nx - b.x) > 0.05) b.face = nx < b.x ? 1 : 0; b.x = nx; b.y = ny;
          if (k >= 1) { if (b.state === 'leave') { birds.delete(b.id); continue; } b.state = 'perch'; b.x = b.to.x; b.y = b.to.y; b.flap = 0.5; b.hop = 0; heart(b.x, b.y - B * 0.9); }
          if (b.state === 'fly' && surat.naturalWidth) { const w = B * 0.62, h = w * 110 / 150, a = b.face ? -1 : 1, px = b.x + a * B * 0.62, py = b.y - B * 0.2; ctx.save(); ctx.translate(px, py); ctx.rotate(Math.sin(t * 4 + b.order) * 0.12); ctx.strokeStyle = '#A82234'; ctx.lineWidth = Math.max(1, B * 0.022); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-w * 0.38, h * 0.42); ctx.moveTo(0, 0); ctx.lineTo(w * 0.38, h * 0.42); ctx.stroke(); ctx.drawImage(surat, -w / 2, h * 0.34, w, h); ctx.restore(); }
          if (b.state !== 'perch') terbang(b, kepak(b), miring);
        }
        for (let i = hearts.length - 1; i >= 0; i--) { const h = hearts[i]; h.t += dt; if (h.t > 1.4) { hearts.splice(i, 1); continue; } ctx.globalAlpha = 1 - h.t / 1.4; hati(h.x, h.y - h.t * B * 0.7, B * 0.13); ctx.globalAlpha = 1; }
      },
    };
    return mode;
  };
})();
