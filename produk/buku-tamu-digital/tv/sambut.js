// Sambutan check-in di TV: sepasang kenari datang dari kiri, membentangkan pita berisi nama tamu dan bunganya, lalu terbang ke kanan.
// Berlaku di atas mode apa pun. Lewat di belakang kotak QR (TV mendatar) atau di garis bawah layar (TV tegak), jadi QR tidak pernah tertutup.
// Satu tamu sekali tampil; antrean maks 30.
window.TV_SAMBUT = () => {
  const wrap = document.createElement('div'); wrap.className = 'tv-sambut'; wrap.setAttribute('aria-live', 'polite'); wrap.hidden = true;
  wrap.innerHTML = '<canvas aria-hidden="true"></canvas><p class="tv-sambut-msg"><small></small><b></b></p>';
  document.body.appendChild(wrap);
  const cv = wrap.querySelector('canvas'), g = cv.getContext('2d'), nama = wrap.querySelector('b');
  const burung = new Image(); burung.src = '../../bersama/gambar/kenari-pos.webp';
  const MASUK = 1.7, TAHAN = 6, KELUAR = 1.5, queue = [];
  let W = 1, H = 1, cur = null, last = 0;

  function ukur() {
    const k = Math.min(devicePixelRatio || 1, 1.5), r = wrap.getBoundingClientRect(); W = r.width; H = r.height;
    cv.width = Math.round(W * k); cv.height = Math.round(H * k); g.setTransform(k, 0, 0, k, 0, 0);
    nama.className = ''; nama.style.fontSize = ''; let f = parseFloat(getComputedStyle(nama).fontSize); const min = f * (innerHeight > innerWidth ? 0.5 : 0.62);   // nama panjang mengecil dulu, lalu jadi dua baris
    while (nama.scrollWidth > nama.clientWidth && f > min) nama.style.fontSize = (f *= 0.94) + 'px';
    if (nama.scrollWidth > nama.clientWidth) { nama.className = 'dua'; nama.style.fontSize = ''; }
  }
  addEventListener('resize', () => { if (cur) ukur(); });

  // letak badan, sayap, dan bahu di kenari-pos.webp sama dengan mode-kenari.js
  function kenari(x, y, b, kiri, t) {
    const z = b / 420, kepak = BT.reduce ? 0.75 : 0.25 + 0.75 * Math.cos(t * 17);
    const sayap = (dx, dy, k, al) => { g.save(); g.globalAlpha = al; g.translate(dx, dy); g.scale(0.86 * z, 0.86 * z * k); g.drawImage(burung, 1060, 0, 474, 414, -400, -370, 474, 414); g.restore(); };
    if (!burung.naturalWidth) return;
    g.save(); g.translate(x, y); if (kiri) g.scale(-1, 1); g.rotate(-0.16);
    sayap(b * 0.34, -b * 0.1, kepak * 0.85, 0.72);
    g.drawImage(burung, 430, 233, 572, 187, -272 * z, -89 * z, 543 * z, 178 * z);
    sayap(b * 0.24, -b * 0.05, kepak, 1); g.restore();
  }

  function pita(x0, x1, yy, h, t) {
    const diam = BT.reduce, n = 60, atas = [], bawah = [], L = x1 - x0;
    const y = (u) => yy + Math.sin(u * 3.1416) * h * 0.1 + (diam ? 0 : Math.sin(u * 7 - t * 2.6) * h * 0.035);
    for (let i = 0; i <= n; i++) {   // kedua ujung mengerut di cengkeraman kenari
      const u = i / n, e = Math.min(1, Math.min(u, 1 - u) / 0.15), s = h / 2 * (0.13 + 0.87 * e * e * (3 - 2 * e)); atas.push([x0 + u * L, y(u) - s]); bawah.push([x0 + u * L, y(u) + s]);
    }
    const ekor = (x, a) => {   // ujung pita yang berkibar di luar cengkeraman, bercabang seperti ekor walet
      const k = diam ? 0 : Math.sin(t * 3 + a) * h * 0.08, p = h * 0.78, d = h * 0.17; g.beginPath(); g.moveTo(x, yy - d * 0.3); g.quadraticCurveTo(x + a * p * 0.5, yy + h * 0.12 + k, x + a * p, yy + h * 0.2 + k);
      g.lineTo(x + a * p * 0.82, yy + h * 0.36 + k); g.lineTo(x + a * p * 0.92, yy + h * 0.56 + k); g.quadraticCurveTo(x + a * p * 0.35, yy + h * 0.42 + k, x, yy + d * 0.3); g.closePath(); g.fillStyle = '#4A141D'; g.fill(); g.strokeStyle = '#C9A24B'; g.lineWidth = Math.max(1, h * 0.012); g.stroke();
    };
    ekor(x0, -1); ekor(x1, 1);
    const garis = (p) => p.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
    g.beginPath(); garis(atas); for (const [a, b] of [...bawah].reverse()) g.lineTo(a, b); g.closePath();
    const w = g.createLinearGradient(0, yy - h / 2, 0, yy + h * 0.6); w.addColorStop(0, '#8A2B39'); w.addColorStop(0.3, '#6E1F2B'); w.addColorStop(1, '#4F1620');
    g.save(); g.shadowColor = 'rgba(20,10,8,.35)'; g.shadowBlur = h * 0.18; g.shadowOffsetY = h * 0.08; g.fillStyle = w; g.fill(); g.restore();
    g.save(); g.clip();
    for (const [a, ar] of [[x0, 1], [x1, -1]]) for (let i = 0; i < 16; i++) {   // arsiran lipatan ala etsa di dekat cengkeraman
      const v = (i / 15 - 0.5) * 0.92, p = L * (0.1 + (i * 7 % 5) * 0.02); g.beginPath(); g.moveTo(a, yy + v * h * 0.16); g.quadraticCurveTo(a + ar * p * 0.45, yy + v * h * 0.45, a + ar * p, yy + v * h); g.strokeStyle = i % 3 ? 'rgba(30,6,12,.55)' : 'rgba(255,214,190,.28)'; g.lineWidth = Math.max(1, h * 0.012); g.stroke();
    }
    g.restore();
    for (const [p, a] of [[atas, 1], [bawah, -1]]) for (const [d, l] of [[0.075, 0.022], [0.125, 0.008]]) { g.beginPath(); garis(p.map(([px, py], i) => { const u = i / n, e = Math.min(1, Math.min(u, 1 - u) / 0.15); return [px, py + a * d * h * e * e * (3 - 2 * e)]; })); g.strokeStyle = '#D9B561'; g.lineWidth = Math.max(1, h * l); g.stroke(); }
  }

  function next() {
    const n = queue.shift(); wrap.hidden = !n; document.body.classList.toggle('ada-sambut', !!n);
    if (!n) { cur = null; return; }
    cur = { nama: n, t: 0 }; wrap.querySelector('small').textContent = 'Selamat datang'; nama.textContent = n; ukur();
  }
  function frame(now) {
    const dt = Math.max(0, Math.min(0.5, (now - last) / 1000)); last = now; cur.t += dt;
    const t = cur.t, a = Math.min(1, t / MASUK), z = Math.max(0, (t - MASUK - TAHAN) / KELUAR);
    if (z >= 1) { next(); if (cur) requestAnimationFrame(frame); return; }
    if (BT.reduce) wrap.style.opacity = Math.min(1, t / 0.6, (1 - z) * 2.5);
    else wrap.style.transform = `translate(${(-((1 - a) ** 3) * (W + wrap.offsetLeft) + z * z * (innerWidth - wrap.offsetLeft + W * 0.1)).toFixed(1)}px,${(Math.sin(t * 2.2) * H * 0.012).toFixed(1)}px)`;
    const tegak = innerHeight > innerWidth, h = H * (tegak ? 0.62 : 0.52), b = H * (tegak ? 0.66 : 0.6), x0 = h * 0.86, x1 = W - h * 0.86, yy = H * (tegak ? 0.6 : 0.63), pose = a > 0.92 && !z;
    g.clearRect(0, 0, W, H); pita(x0, x1, yy, h, t);
    const w = h * 1.5; BT_AVATAR.bunga(g, cur.nama, x0 + (x1 - x0) * 0.145 - w / 2, yy - w * 0.41, w);
    kenari(x0 - b * 0.02, yy - b * 0.24, b, pose, t); kenari(x1 + b * 0.02, yy - b * 0.24, b, false, t + 0.17);
    requestAnimationFrame(frame);
  }
  return { add(n) { if (!n) return; queue.push(n); if (queue.length > 30) queue.shift(); if (!cur) { next(); last = performance.now(); requestAnimationFrame(frame); } } };
};
