// Slideshow TV QR Digicam (paket album-tv). Alamat: tv/?e=<slug>&k=<kode QR acara>. Tanpa Supabase = mode CONTOH.
// Dirancang jalan berjam-jam: hanya dua <img> di layar, antrean berisi teks URL saja (maks. 150), tanpa blob yang menumpuk.
(async () => {
  const D = window.Digicam, $ = (s) => document.querySelector(s);
  const key = (D.q.get('k') || '').trim();
  const GANTI = 7000, AMBIL = 8000, MAKS = 150, BASI = 50 * 60e3; // URL r2-sign berlaku 1 jam, diperbarui setelah 50 menit
  let antre = [], baru = [], idx = 0, since = null, aktif = 'pa', total = 0, gagal = 0;
  const empty = (t, p) => { $('#memuat').hidden = true; $('#empty-title').textContent = t; $('#empty-text').textContent = p || ''; $('#empty').hidden = false; $('#stage').hidden = true; };

  let ev;
  try { ev = await D.acara(); } catch { return empty('Slideshow tidak ditemukan', 'Periksa alamat TV dari panitia.'); }
  if (D.paket(ev) !== 'album-tv') return empty('Slideshow TV tidak termasuk paket acara ini', 'Foto tamu tetap masuk album acara.');
  if (D.LIVE && key.length < 6) return empty('Alamat TV belum lengkap', 'Buka alamat TV yang berisi kode acara dari panitia.');
  $('#names').textContent = (ev.names || []).join(' & ') || ev.label || 'Acara';
  $('#contoh').hidden = !ev.is_sample;
  if (ev.kredit === false) $('#brand').hidden = true;
  document.title = `Slideshow · ${$('#names').textContent}`;
  // QR ke kamera tamu (kode yang sama dengan QR meja). Tanpa pustaka QR (CDN gagal) kotaknya disembunyikan.
  const kamera = new URL('../index.html', location.href);
  kamera.search = new URLSearchParams(key ? { e: D.slug, k: key } : { e: D.slug }).toString();
  if (window.qrcode) { const qr = window.qrcode(0, 'M'); qr.addData(kamera.href); qr.make(); $('#qr-code').innerHTML = window.QR_BENDA.kamera((r, k) => qr.isDark(r, k), qr.getModuleCount(), { label: 'Kode QR' }); }
  else $('#qr').hidden = true;

  // Kuis Pengantin (paket kuis-pengantin): saat kru membuka kuis, layar kuis menutup slideshow; kuis selesai = kembali sendiri.
  if (ev.paket?.['kuis-pengantin'] || ev.is_sample) {
    let bingkai = null;
    const cekKuis = async () => {
      let t = null;
      try { t = D.LIVE ? (await D.rpc('kuis_status', { p_slug: D.slug }))?.tahap ?? '' : ''; } catch {} // sinyal putus: biarkan apa adanya
      const aktif = !window.DK_SITUS?.tutup('kuis-pengantin') && ['tunggu', 'soal', 'kunci', 'juara'].includes(t);
      if (aktif && !bingkai) {
        bingkai = document.createElement('iframe');
        bingkai.src = `../../kuis-pengantin/tv/?e=${encodeURIComponent(D.slug)}`; bingkai.title = 'Kuis Pengantin'; bingkai.className = 'kuis';
        document.body.append(bingkai);
      } else if (!aktif && bingkai && t !== null) { bingkai.remove(); bingkai = null; }
      setTimeout(cekKuis, 4000);
    };
    cekKuis();
    // clicker di laptop TV diteruskan ke layar kuis
    document.addEventListener('keydown', (e) => { if (bingkai && ['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); bingkai.contentWindow?.kuisMaju?.(); } });
  }

  // Nama panjang mengecil sampai QR tetap utuh di layar; kalau masih tidak muat, foto kecil disembunyikan.
  function muat() {
    const n = $('#names'), s = $('.side'), tegak = innerWidth <= innerHeight, batas = innerHeight * (tegak ? .36 : .9), kecil = innerHeight * (tegak ? .022 : .045);
    s.classList.remove('padat'); n.style.fontSize = '';
    let px = parseFloat(getComputedStyle(n).fontSize);
    const lebih = () => s.offsetHeight > batas || n.scrollWidth > n.clientWidth;
    while (lebih() && px > kecil) n.style.fontSize = `${px -= 2}px`;
    if (lebih()) s.classList.add('padat');
  }
  addEventListener('resize', muat); document.fonts?.ready.then(muat);

  // Dinding "Baru tiba": hanya 4 <img> kecil, dipakai ulang, supaya TV tetap ringan berjam-jam.
  const WALL = 4;
  function tiba(x) {
    if (x.kind === 'video') return; // dinding kecil hanya foto
    const li = document.createElement('li'), img = document.createElement('img');
    img.src = x.url; img.alt = ''; img.decoding = 'async';
    li.style.setProperty('--r', `${(Math.random() * 6 - 3).toFixed(1)}deg`); li.append(img);
    const w = $('#wall'); w.prepend(li); while (w.children.length > WALL) w.lastElementChild.remove();
    $('#wall-t').hidden = false; muat();
    const b = $('#bocor'); b.classList.remove('lewat'); void b.offsetWidth; b.classList.add('lewat'); // cahaya bocor tiap foto baru
  }

  // ---------- ambil foto baru ----------
  // Foto booth & iPadBooth keliling ikut diputar (paket ipadbooth-acara), bentuk data sama dengan get_slideshow.
  const BOOTH = !!ev.paket?.['ipadbooth-acara'];
  let sinceBooth = null, totalDigi = 0, totalBooth = 0;
  async function tarik(fn, sejak, product) {
    const d = await D.rpc(fn, { p_slug: D.slug, p_since: sejak });
    if (!d) return null;
    const buang = new Set(d.hidden || []);
    antre = antre.filter((x) => !buang.has(x.id)); baru = baru.filter((x) => !buang.has(x.id));
    const masuk = (d.items || []).filter((x) => !antre.some((y) => y.id === x.id));
    if (masuk.length) {
      const u = await D.urls(key, masuk.map((x) => x.r2_key), product);
      for (const x of masuk) if (u[x.r2_key]) baru.push({ id: x.id, key: x.r2_key, url: u[x.r2_key], t: Date.now(), product, kind: x.kind || 'foto', mode: x.layout,
        strip: x.kind !== 'video' && x.layout && x.layout !== 'single' });
    }
    return d;
  }
  async function ambilLive() {
    const d = await tarik('get_slideshow', since, 'qr-digicam');
    if (!d) throw new Error('Slideshow tidak aktif');
    since = d.now; totalDigi = d.total ?? totalDigi;
    if (BOOTH) { const b = await tarik('booth_slideshow', sinceBooth, 'ipadbooth-acara').catch(() => null); if (b) { sinceBooth = b.now; totalBooth = b.total ?? totalBooth; } }
    total = totalDigi + totalBooth;
  }
  let n = 0;
  function ambilContoh() { // 12 foto awal, lalu satu "jepretan baru" tiap 20 detik
    const ada = antre.length + baru.length, tambah = ada < 12 ? 12 - ada : Math.random() < 0.35 ? 1 : 0;
    for (let i = 0; i < tambah; i++) { n++; baru.push({ id: `c${n}`, url: D.contoh(n), t: Date.now() }); }
    total = n;
  }
  async function ambil() {
    try {
      D.LIVE ? await ambilLive() : ambilContoh();
      gagal = 0; $('#status').textContent = '';
    } catch (e) {
      gagal++; $('#status').textContent = navigator.onLine ? 'Mencoba menyambung lagi…' : 'Tidak ada sinyal. Foto yang sudah ada tetap diputar.';
    }
    $('#count').textContent = total.toLocaleString('id-ID');
    if (!antre.length && !baru.length) empty('Belum ada foto', 'Foto tamu akan muncul di sini begitu ada yang memotret.');
    setTimeout(ambil, gagal ? Math.min(60000, AMBIL * 2 ** gagal) : AMBIL);
  }

  // ---------- putar ----------
  async function perbaruiUrl(x) {
    if (!D.LIVE || Date.now() - x.t < BASI) return x;
    try { const u = await D.urls(key, [x.key], x.product); if (u[x.key]) Object.assign(x, { url: u[x.key], t: Date.now() }); } catch {}
    return x;
  }
  async function putar() {
    // Foto baru didahulukan, lalu bergantian dengan yang lama. Antrean dibatasi supaya memori tidak membengkak.
    let x = baru.shift();
    const segar = !!x;
    if (x) { antre.push(x); if (antre.length > MAKS) antre.splice(0, antre.length - MAKS); idx = antre.length - 1; }
    else if (antre.length) { idx = (idx + 1) % antre.length; x = antre[idx]; }
    if (x) {
      await perbaruiUrl(x);
      const nx = aktif === 'pa' ? 'pb' : 'pa', el = $('#' + nx), img = el.querySelector('img'), vid = el.querySelector('video');
      const video = x.kind === 'video';
      img.hidden = video; vid.hidden = !video;
      // Video wawancara/podcast (tamu mengizinkan TV): tanpa suara (resepsi ramai), diputar sampai habis, maks. 65 detik.
      let selesai = null;
      if (video) {
        vid.src = x.url;
        try { await vid.play(); } catch { vid.removeAttribute('src'); vid.load(); antre = antre.filter((y) => y !== x); setTimeout(putar, 500); return; }
        selesai = new Promise((ok) => { vid.onended = ok; vid.onerror = ok; setTimeout(ok, 65000); });
        el.dataset.label = x.mode === 'podcast' ? 'Podcast Tamu' : 'Wawancara Tamu';
      } else {
        img.src = x.url;
        try { await img.decode(); } catch { antre = antre.filter((y) => y !== x); setTimeout(putar, 500); return; }
      }
      el.classList.toggle('vid', video);
      el.style.setProperty('--r', `${(Math.random() * 5 - 2.5).toFixed(1)}deg`);
      el.classList.toggle('strip', !!x.strip); el.classList.toggle('booth', x.product === 'ipadbooth-acara');
      const lama = $('#' + aktif);
      el.classList.add('on'); lama.classList.remove('on'); aktif = nx;
      const v0 = lama.querySelector('video'); if (v0 && v0 !== vid && v0.src) { v0.pause(); setTimeout(() => { if (!lama.classList.contains('on')) { v0.removeAttribute('src'); v0.load(); } }, 1500); }
      if (segar) tiba(x);
      if ($('#stage').hidden) { $('#empty').hidden = true; $('#stage').hidden = false; muat(); }
      if (selesai) { await selesai; setTimeout(putar, 300); return; }
    }
    setTimeout(putar, GANTI);
  }

  // ---------- layar tetap menyala, layar penuh ----------
  let kunci = null;
  const jagaNyala = async () => { try { kunci = await navigator.wakeLock?.request('screen'); } catch {} };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) jagaNyala(); });
  $('#start').onclick = async () => { try { await document.documentElement.requestFullscreen(); } catch {} jagaNyala(); $('#start').hidden = true; };
  // tombol layar penuh tidak menutupi foto: hilang setelah 10 detik diam, muncul lagi saat mouse bergerak
  let diamTombol = setTimeout(() => $('#start').classList.add('diam'), 10000);
  const tampilTombol = () => { $('#start').classList.remove('diam'); clearTimeout(diamTombol); diamTombol = setTimeout(() => $('#start').classList.add('diam'), 10000); };
  document.addEventListener('keydown', tampilTombol); // remote TV / keyboard juga memunculkan tombol
  let diam; document.addEventListener('mousemove', () => { document.body.classList.add('mouse'); clearTimeout(diam); diam = setTimeout(() => document.body.classList.remove('mouse'), 2500); tampilTombol(); });
  jagaNyala();

  await ambil(); putar();
})();
