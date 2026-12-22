// Layar Acara: satu halaman layar per acara. Mode bawaan = layar diam (nama, tanggal, QR). Mode lain memakai ulang
// layar TV produk yang sudah ada di dalam bingkai. 1 layar "Utama" sekarang; peran lain (depan, booth, band, besar) siap.
// Tahap 1 tanpa database baru: kru/MC mengganti mode dengan clicker atau panah di laptop proyektor.
// Remote HP (tahap 2) akan mengirim mode yang sama lewat keadaan layar di server.
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const C = window.UNDANGAN_CONFIG || {};
  const q = new URLSearchParams(location.search);
  const slug = (q.get('e') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  const kodeDigicam = (q.get('k') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  // Peran layar dan urutan mode bawaannya. Mode yang paketnya tidak dibeli dilewati otomatis.
  const PERAN = {
    utama: ['diam', 'digicam', 'bukutamu', 'kuis'],
    depan: ['diam', 'bukutamu'],
    booth: ['digicam', 'diam'],
    band: ['diam'],              // lirik Lagu Acara menyusul (milik chat Lagu Acara)
    besar: ['diam', 'kuis', 'digicam', 'bukutamu'],
  };
  const peran = PERAN[q.get('peran')] ? q.get('peran') : 'utama';
  const NAMA_MODE = { diam: 'Layar sambutan', digicam: 'Slideshow foto', bukutamu: 'Dinding ucapan', kuis: 'Kuis pengantin', undian: 'Undian doorprize' };
  const e = encodeURIComponent(slug);
  const SUMBER = { // mode → alamat layar TV produk + syarat paket
    digicam: (a) => a.paket?.['qr-digicam'] && kodeDigicam ? `../qr-digicam/tv/?e=${e}&k=${encodeURIComponent(kodeDigicam)}` : null,
    bukutamu: (a) => a.paket?.['buku-tamu-digital'] ? `../buku-tamu-digital/tv/?e=${e}${kodeDigicam ? `&dc=${encodeURIComponent(kodeDigicam)}` : ''}` : null,
    kuis: (a) => a.paket?.['kuis-pengantin'] ? `../kuis-pengantin/tv/?e=${e}` : null,
  };
  const SIMPAN = `layar-acara:${slug}`;
  let acara = null, daftar = ['diam'], posisi = 0, papanT, versiRemote = 0, undianId = null;

  if ((navigator.deviceMemory && navigator.deviceMemory <= 3) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)) document.documentElement.classList.add('ringan');

  async function muat() {
    if (C.SUPABASE_URL && slug) {
      try {
        const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/get_event`, { method: 'POST',
          headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: slug }) });
        if (r.ok) { const a = await r.json(); if (a) { try { localStorage.setItem(SIMPAN, JSON.stringify(a)); } catch {} $('#putus').hidden = true; return a; } }
      } catch {}
    }
    // sinyal putus atau acara belum live: pakai data terakhir yang tersimpan di perangkat ini
    try { const a = JSON.parse(localStorage.getItem(SIMPAN)); if (a) { $('#putus').hidden = false; return a; } } catch {}
    return null;
  }

  const tglAcara = (a) => {
    if (!a?.date) return '';
    const tz = a.timezone || 'Asia/Makassar';
    const t = new Date(a.date);
    if (isNaN(t)) return '';
    return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(t) + (a.city ? ` · ${a.city}` : '');
  };

  function isiDiam(a) {
    const n = (a.names || []).filter(Boolean).slice(0, 2);
    const h = $('#nama'); h.replaceChildren();
    if (n.length === 2) h.append(n[0], Object.assign(document.createElement('span'), { className: 'dan', textContent: '&' }), n[1]);
    else h.textContent = n[0] || a.label || 'Selamat datang';
    $('#sapa').textContent = n.length === 2 ? 'Selamat datang di pernikahan' : 'Selamat datang';
    $('#tanggal').textContent = tglAcara(a);
    const tujuan = new URL(`../tamu/?e=${e}`, location.href).href;
    $('#qr').innerHTML = window.DK_QR ? window.DK_QR.svg(tujuan, { dark: '#23181a', light: '#FBF6EC', label: 'Kode QR kenangan acara' }) : '';
    $('#alamat').textContent = tujuan.replace(/^https?:\/\//, '').replace(/([/?&])/g, '$1\u200B'); // boleh patah hanya setelah / ? &
  }

  // Nama panjang: kecilkan huruf sampai blok kiri muat di atas merek dan tidak menabrak QR (batas bawah 6,5% tinggi layar).
  function pasNama() {
    const h = $('#nama'), kiri = $('.diam-kiri'), qr = $('.kartu-qr'), merek = $('.merek');
    if ($('#diam').hidden) return;
    let vh = 13;
    h.style.fontSize = '';
    const muat = () => { const a = kiri.getBoundingClientRect(), q = qr.getBoundingClientRect(), m = merek.getBoundingClientRect();
      return a.bottom <= m.top - innerHeight * 0.02 && (getComputedStyle($('#diam')).gridTemplateColumns.split(' ').length < 2 || a.right <= q.left); };
    while (!muat() && vh > 6.5) { vh -= 0.5; h.style.fontSize = `${vh}vh`; }
  }
  addEventListener('resize', () => requestAnimationFrame(pasNama));

  function papan(teks) {
    const p = $('#papan'); clearTimeout(papanT);
    p.textContent = teks; p.hidden = false; p.classList.remove('pergi');
    papanT = setTimeout(() => { p.classList.add('pergi'); papanT = setTimeout(() => { p.hidden = true; }, 450); }, 2200);
  }

  function tampil(i, umumkan = true) {
    posisi = (i + daftar.length) % daftar.length;
    const mode = daftar[posisi], diam = $('#diam'), bingkai = $('#bingkai');
    $('#undian').hidden = mode !== 'undian';
    if (mode === 'diam' || mode === 'undian') { bingkai.hidden = true; bingkai.removeAttribute('src'); diam.hidden = mode !== 'diam'; if (mode === 'diam') pasNama(); }
    else {
      const src = SUMBER[mode](acara);
      if (bingkai.getAttribute('src') !== src) bingkai.src = src;
      bingkai.title = NAMA_MODE[mode]; bingkai.hidden = false; diam.hidden = true;
    }
    document.body.dataset.mode = mode;
    if (umumkan) papan(`${NAMA_MODE[mode]}${daftar.length > 1 ? `  ·  ${posisi + 1}/${daftar.length}` : ''}`);
  }

  // Mode dari remote kru: dipakai walau tidak ada di daftar clicker (mis. undian); mode yang paketnya tidak ada = sambutan.
  function keMode(mode) {
    if (mode !== 'undian' && mode !== 'diam' && !(SUMBER[mode] && SUMBER[mode](acara))) mode = 'diam';
    if (!daftar.includes(mode)) daftar = [...daftar, mode];
    tampil(daftar.indexOf(mode));
  }
  function isiUndian(u) {
    if (!u) { $('#undian-hadiah').textContent = ''; $('#undian-nama').textContent = 'Siap diundi'; undianId = null; return; }
    if (u.id === undianId) return;
    undianId = u.id;
    $('#undian-hadiah').textContent = u.hadiah;
    const n = $('#undian-nama'); n.textContent = u.nama; n.classList.remove('baru'); void n.offsetWidth; n.classList.add('baru');
  }
  // Ikuti remote: baca keadaan layar tiap 2 detik (10 detik saat tab tersembunyi). Sinyal putus = tetap di mode terakhir.
  async function ikutiRemote() {
    if (C.SUPABASE_URL && slug && acara) {
      try {
        const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/layar_baca`, { method: 'POST',
          headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: slug }) });
        if (r.ok) {
          const d = await r.json();
          if (d) {
            isiUndian(d.undian);
            const k = (d.keadaan || []).find((x) => x.peran === peran);
            if (k && k.versi !== versiRemote) { const pertama = versiRemote === 0; versiRemote = k.versi; if (!pertama || k.mode !== 'diam') keMode(k.mode); }
          }
        }
      } catch {}
    }
    setTimeout(ikutiRemote, document.hidden ? 10000 : 2000);
  }

  // clicker presentasi mengirim PageDown/PageUp atau panah; B/titik = layar gelap di beberapa clicker → layar tenang
  addEventListener('keydown', (ev) => {
    const k = ev.key;
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) { ev.preventDefault(); tampil(posisi + 1); }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) { ev.preventDefault(); tampil(posisi - 1); }
    else if (['Home', 'Escape', 'b', 'B', '.'].includes(k)) { ev.preventDefault(); tampil(daftar.indexOf('diam') < 0 ? 0 : daftar.indexOf('diam')); }
    else if (k === 'f' || k === 'F') { ev.preventDefault(); document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.().catch(() => {}); }
  });
  let tikus; addEventListener('mousemove', () => { document.body.classList.add('mouse'); clearTimeout(tikus); tikus = setTimeout(() => document.body.classList.remove('mouse'), 2500); });

  (async () => {
    acara = await muat();
    $('#memuat').hidden = true;
    if (!acara) { $('#memuat').hidden = false; $('#memuat').textContent = slug ? 'Acara belum bisa dimuat. Periksa internet, lalu muat ulang.' : 'Alamat layar belum lengkap: tambahkan ?e=<kode acara>.'; return; }
    try { window.DK_TEMA?.terapkan(acara.theme || {}); } catch {}
    isiDiam(acara);
    daftar = PERAN[peran].filter((m) => m === 'diam' || SUMBER[m](acara));
    if (!daftar.length) daftar = ['diam'];
    tampil(0, false);
    ikutiRemote();
    setInterval(async () => { const a = await muat(); if (a) { acara = a; isiDiam(a); pasNama(); } }, 5 * 60 * 1000); // perubahan nama/tanggal ikut tanpa muat ulang
  })();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
