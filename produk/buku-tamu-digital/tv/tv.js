// Layar TV: ambil ucapan baru tiap 5 detik, tampilkan satu ucapan besar tiap ±9 detik, animasi diserahkan ke "mode".
// Mode = file mode-<nama>.js yang mendaftar window.TV_MODES[nama] = (canvas, look) => ({
//   cardSide, resize(w,h), restore(list), arrive(w), highlight(w), remove(id), frame(dt, t) })
// Dibuat untuk jalan berjam-jam: jumlah ucapan di memori dibatasi, tidak ada array yang tumbuh tanpa batas.
(async () => {
  const $ = (s) => document.querySelector(s);
  const qs = new URLSearchParams(location.search);
  const POLL = 5000, SHOW = 7500, GAP = 1500, MAX = 1000;
  // 178. ?hemat=1 untuk laptop lama: 20 fps. 13. "Kurangi gerakan" di perangkat TV: mode bergerak jauh lebih pelan.
  const HEMAT = qs.has('hemat'), FRAME_MS = HEMAT ? 50 : 0;
  const CK = `tv-cache:${BT.slug}`;
  let ev, L, M, since = null;
  const pool = new Map();       // id -> wish (urut masuk; Map menjaga urutan)
  const queue = [];             // ucapan baru yang belum pernah ditampilkan
  const recent = [];            // 6 id terakhir yang tampil, supaya pemutaran ulang tidak berulang-ulang
  let current = null;

  try {
    ev = await BT.event();
    L = await BT.look(true);
    if (!BT.paket().aktif) { $('#start-msg').textContent = 'Layanan Buku Tamu Digital belum aktif untuk acara ini. Hubungi tim Dua Kenari.'; return; }
    const name = (qs.get('mode') || ev.guestbook.mode || (/pixel|neon/.test(ev.style || '') ? 'kenari' : 'lampion')).replace(/[^a-z]/g, ''); // pixel birds only suit pixel themes; others get lanterns
    document.body.dataset.mode = name;
    await new Promise((ok, no) => { const s = Object.assign(document.createElement('script'), { src: `mode-${name}.js`, onload: ok, onerror: no }); document.head.appendChild(s); })
      .catch(() => new Promise((ok) => { const s = Object.assign(document.createElement('script'), { src: 'mode-kenari.js', onload: ok }); document.head.appendChild(s); }));
    const make = window.TV_MODES[name] || window.TV_MODES.kenari;
    M = make($('#scene'), L);
    M.calm = BT.reduce;   // dibaca mode untuk memperlambat/mematikan gerakan hiasan
  } catch (e) {
    console.warn(e); $('#start-msg').textContent = 'Acara tidak ditemukan. Periksa link layar TV.'; return;
  }

  document.title = `Layar Ucapan · ${BT.names()}`;
  $('#names').textContent = $('#istirahat-nama').textContent = BT.names();
  if (BT.bahasa()[0] === 'en') BT.setLang('en');
  BT.translate();
  $('#card').classList.add(M.cardSide || 'left');
  document.body.classList.toggle('scene-dark', !!M.sceneDark && !L.dark); // teks di atas langit malam harus terang
  $('#contoh').hidden = !ev.is_sample;
  const sambut = window.TV_SAMBUT && BT.paket().checkin ? TV_SAMBUT(L) : null;   // check-in tamu: avatar pixel disambut di jalur bawah
  const greeted = new Set();
  const formUrl = BT.url('tulis');
  const benda = (alat, teks) => { if (!window.qrcode) return BT.qr(teks); const q = window.qrcode(0, 'M'); q.addData(teks); q.make(); return alat((r, k) => q.isDark(r, k), q.getModuleCount(), { label: 'Kode QR' }); };
  $('#qr-code').innerHTML = benda(window.QR_HIAS, formUrl);   // perangko (tv.css .tv-perangko)
  const kamera = BT.kamera(); // QR Digicam acara (?dc=): tamu juga bisa langsung memotret
  if (kamera) { $('#qr-kamera-code').innerHTML = benda(window.QR_BENDA.kamera, kamera); $('#qr-kamera').hidden = false; } // Peta QR: one QR on the TV, the camera
  for (const id of kamera ? ['#head', '#card'] : ['#head', '#qr', '#card']) $(id).hidden = false;
  $('#card').classList.add('out');

  // ---------- data ----------
  function add(w, isNew) {
    if (pool.has(w.id)) return;
    pool.set(w.id, w);
    if (isNew) queue.push(w);
    while (pool.size > MAX) { const old = pool.keys().next().value; pool.delete(old); M.remove(old); }
  }
  function drop(id) {
    if (!pool.has(id)) return;
    pool.delete(id); M.remove(id);
    const i = queue.findIndex((w) => w.id === id); if (i >= 0) queue.splice(i, 1);
    if (current?.id === id) hideCard();
  }
  function save() { BT.store.set(CK, { since, items: [...pool.values()].slice(-300) }); }
  let hadir = 0;
  function count() {
    const n = pool.size; $('#count').hidden = !n; $('#count').textContent = `${n} ${BT.T('ucapan')}`;
    // 172. Penghitung tamu hadir (paket dengan check-in).
    $('#hadir').hidden = !(sambut && hadir); $('#hadir').textContent = `${hadir} ${BT.T('tamu hadir')}`;
  }

  async function poll(first) {
    try {
      const d = await BT.feed(since);
      if (!d) throw new Error('acara tidak live');
      $('#istirahat').hidden = !d.mati;   // sakelar pemilik: hanya nama pengantin; ucapan tamu tidak diminta
      if (d.mati) { $('#offline').hidden = true; return; }
      if (d.kunci) return true;   // undangan terkunci: ucapan hanya untuk layar berkode perangkat (?d=)
      for (const id of d.hidden || []) drop(id);
      if (typeof d.hadir === 'number') hadir = d.hadir;
      // Sorotan baru dari pengantin: perbarui ucapan yang sudah ada.
      for (const w of d.items || []) if (pool.has(w.id) && w.star && !pool.get(w.id).star) { pool.get(w.id).star = true; queue.push(pool.get(w.id)); }
      for (const w of d.items || []) add(w, !first);
      for (const a of d.arrivals || []) {
        if (greeted.has(a.id)) continue;
        greeted.add(a.id); if (greeted.size > 2000) greeted.delete(greeted.values().next().value);
        if (!first) sambut?.add(a.name);
      }
      since = d.now;
      $('#offline').hidden = true;
      save();
    } catch (e) {
      console.warn(e);
      $('#offline').hidden = false;
      if (first) { const c = BT.store.get(CK, null); if (c) { since = c.since; c.items.forEach((w) => add(w, false)); } }
    }
    count();
  }

  // ---------- kartu ucapan ----------
  let cardTimer;
  function showCard(w) {
    current = w;
    const t = $('#text'), card = $('#card');
    t.textContent = w.text;
    t.classList.toggle('long', w.text.length > 150);
    t.classList.toggle('short', w.text.length <= 60);
    $('#from').textContent = w.name || BT.T('Tamu undangan');
    $('#star').hidden = !w.star;
    card.classList.remove('empty');
    pas(t, card);
    card.classList.remove('out');
  }
  // Nama pengantin sebesar mungkin, lalu mengecil sampai muat di kolomnya (nama panjang).
  function pasNama() {
    const n = $('#names'); n.style.fontSize = '';
    let px = parseFloat(getComputedStyle(n).fontSize);
    while ((n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1) && px > innerHeight * 0.03) n.style.fontSize = `${px *= 0.95}px`;
  }
  // Kartu digantung di antara nama (bila nama ada di atasnya) dan kotak QR; hurufnya mengecil sampai muat. --tali = panjang tali sampai tepi atas layar.
  function pas(t, card) {
    t.style.fontSize = '';
    const vh = innerHeight / 100, qr = $('#qr').getBoundingClientRect(), qk = $('#qr-kamera').getBoundingClientRect();
    const diBawahNama = innerWidth < innerHeight || document.body.dataset.mode === 'kenari';
    const atas = diBawahNama ? $('#head').getBoundingClientRect().bottom + 2.5 * vh : 13 * vh, kotak = qr.width ? qr : qk;
    const bawah = kotak.width && kotak.left < card.offsetLeft + card.offsetWidth ? kotak.top - 3 * vh : 80 * vh;
    const maks = bawah - atas; let px = parseFloat(getComputedStyle(t).fontSize);
    while (card.offsetHeight > maks && px > Math.min(innerWidth, innerHeight) * 0.026) t.style.fontSize = `${px *= 0.94}px`;
    const pusat = (atas + bawah) / 2;
    card.style.top = `${pusat}px`; card.style.setProperty('--tali', `${pusat - card.offsetHeight / 2}px`);
  }
  function hideCard() { current = null; $('#card').classList.add('out'); }
  function invite() {
    current = null;
    $('#text').textContent = 'Pindai kode QR dan tulis ucapan pertama untuk kedua mempelai.';
    $('#text').className = 'tv-text'; $('#text').style.fontSize = '';
    $('#from').textContent = '';
    $('#star').hidden = true; $('#card').classList.add('empty'); pas($('#text'), $('#card')); $('#card').classList.remove('out');
  }
  function next() {
    let w = queue.shift(), fresh = !!w;
    if (!w && pool.size) {
      // 173. Ucapan pilihan pengantin lebih sering tampil (±1 dari 3 putaran).
      const stars = [...pool.values()].filter((x) => x.star && !recent.includes(x.id));
      const all = stars.length && Math.random() < 0.35 ? stars : [...pool.values()], pick = all.filter((x) => !recent.includes(x.id));
      const src = pick.length ? pick : all;
      w = src[Math.floor(Math.random() * src.length)];
    }
    if (!w) { invite(); return schedule(SHOW); }
    recent.push(w.id); if (recent.length > Math.min(6, pool.size - 1)) recent.shift();
    fresh ? M.arrive(w) : M.highlight(w);
    showCard(w);
    // Ucapan panjang tampil sedikit lebih lama; ada antrean = sedikit lebih cepat.
    schedule(queue.length > 5 ? 5000 : SHOW + Math.min(4000, w.text.length * 15) - (queue.length > 2 ? 2500 : 0), true);
  }
  function schedule(ms, thenHide) {
    clearTimeout(cardTimer);
    cardTimer = setTimeout(() => { if (thenHide) { hideCard(); cardTimer = setTimeout(next, GAP); } else next(); }, ms);
  }

  // ---------- animasi ----------
  let last = performance.now();
  function resize() { pasNama(); M.resize(innerWidth, innerHeight); if (!$('#card').classList.contains('out')) pas($('#text'), $('#card')); }
  function loop(t) {
    if (FRAME_MS && t - last < FRAME_MS) return requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    if (!document.hidden) M.frame(dt, t / 1000);
    requestAnimationFrame(loop);
  }

  // ---------- layar penuh, layar tidak mati, kursor ----------
  let lock;
  async function wake() { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  const full = () => { if (top === window) document.documentElement.requestFullscreen?.().catch(() => {}); }; // TV contoh di dalam halaman lain tidak boleh menutup halamannya
  let idle;
  addEventListener('pointermove', () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => document.body.classList.add('idle'), 3000); });

  let simTimer;
  function simulate() {
    if (BT.live || simTimer) return;
    let i = 0;
    const one = () => { const [name, text] = BT.SIM[i++ % BT.SIM.length]; BT.submit({ name: name || 'Tamu', text, anon: !name }); };
    simTimer = setInterval(one, 15000); setTimeout(one, 3000);
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'f' || e.key === 'F') full();
    if (e.key === 's' || e.key === 'S') simulate();
  });

  // ---------- mulai ----------
  if (await poll(true)) {
    $('#start-msg').textContent = BT.device ? 'Kode perangkat salah. Hubungi kru Dua Kenari.' : 'Undangan acara ini dikunci. Tambahkan &d= dan kode perangkat di akhir alamat layar TV ini, lalu buka lagi.';
    return;
  }
  resize(); addEventListener('resize', resize); document.fonts?.ready.then(resize);   // huruf hias datang belakangan: ukur ulang
  M.restore([...pool.values()]);
  requestAnimationFrame(loop);
  setInterval(() => poll(false), POLL);

  // 177. Musik latar sesuai tema: lagu acara (events.config.music, sama dengan undangan) atau musik gaya undangan.
  const song = ev.music ? Object.assign(new Audio(new URL(ev.music, new URL('../../undangan-digital/u/', location.href)).href), { loop: true, volume: 0.5 }) : null;   // path musik relatif terhadap halaman undangan
  if (song || window.UNDANGAN_THEME?.music) $('#music-wrap').hidden = false;
  function begin(sim) {
    $('#start').hidden = true;
    if (!$('#music-wrap').hidden && $('#music').checked) { if (song) song.play().catch(() => {}); else window.UNDANGAN_THEME.music.start(); }
    full(); wake();
    if (sim) simulate();
    next();
  }
  $('#start-msg').textContent = `Layar ucapan ${BT.names()} siap.`;
  // Acara contoh (mockup): tamu "menulis" sendiri tiap 8 detik supaya layar terasa hidup. ?sim=0 untuk mematikan.
  const autoSim = !BT.live && ev.is_sample && qs.get('sim') !== '0';
  $('#go').hidden = false; $('#go').onclick = () => begin(autoSim);
  if (autoSim) $('#start-msg').textContent += ' Ucapan CONTOH akan masuk sendiri tiap ±15 detik.';
  $('#start-hint').hidden = false;
  $('#go').focus();
  if (qs.has('auto')) begin(autoSim);
})();
