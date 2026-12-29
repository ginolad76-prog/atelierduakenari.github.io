// Layar Acara: satu halaman layar per acara. Mode bawaan = layar diam (nama, tanggal, QR). Mode lain memakai ulang
// layar TV produk yang sudah ada di dalam bingkai. 1 layar "Utama" sekarang; peran lain (depan, booth, band, besar) siap.
// Kru/MC mengganti mode dengan clicker/panah di laptop proyektor, atau dari remote HP (keadaan layar di server).
// Mode buatan halaman ini: sambutan, susunan acara + hitung mundur, angka acara, undian, penutup.
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const C = window.UNDANGAN_CONFIG || {};
  const q = new URLSearchParams(location.search);
  const slug = (q.get('e') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  const kodeDigicam = (q.get('k') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  // Peran layar dan urutan mode bawaannya. Mode yang paketnya tidak dibeli dilewati otomatis.
  const PERAN = {
    utama: ['diam', 'susunan', 'digicam', 'bukutamu', 'kuis', 'angka'],
    depan: ['diam', 'bukutamu', 'susunan'],
    booth: ['digicam', 'diam'],
    band: ['diam'],              // lirik Lagu Acara menyusul (milik chat Lagu Acara)
    besar: ['diam', 'susunan', 'kuis', 'digicam', 'bukutamu', 'angka'],
  };
  const peran = PERAN[q.get('peran')] ? q.get('peran') : 'utama';
  const NAMA_MODE = { diam: 'Layar sambutan', digicam: 'Slideshow foto', bukutamu: 'Dinding ucapan', kuis: 'Kuis pengantin', undian: 'Undian doorprize', susunan: 'Susunan acara', penutup: 'Penutup', angka: 'Angka acara' };
  const e = encodeURIComponent(slug);
  const SUMBER = { // mode → alamat layar TV produk + syarat paket
    digicam: (a) => a.paket?.['qr-digicam'] && kodeDigicam ? `../qr-digicam/tv/?e=${e}&k=${encodeURIComponent(kodeDigicam)}` : null,
    bukutamu: (a) => a.paket?.['buku-tamu-digital'] ? `../buku-tamu-digital/tv/?e=${e}${kodeDigicam ? `&dc=${encodeURIComponent(kodeDigicam)}` : ''}` : null,
    kuis: (a) => a.paket?.['kuis-pengantin'] && !tutup('kuis-pengantin') ? `../kuis-pengantin/tv/?e=${e}` : null,
  };
  // Mode yang digambar halaman ini sendiri (bukan bingkai) + syarat tampilnya.
  const BAGIAN = { diam: () => true, undian: () => true, susunan: (a) => kegiatan(a).length > 0, penutup: () => true, angka: () => true };
  // Layanan ditutup sementara dari dasbor: proyektor tenang di sambutan pengantin, tanpa tulisan apa pun di depan tamu.
  const tutup = (id) => !!window.DK_SITUS?.tutup(id);
  const ada = (m) => (tutup('layar-acara') && m !== 'diam' ? false : BAGIAN[m] ? BAGIAN[m](acara) : !!(SUMBER[m] && SUMBER[m](acara)));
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
    $('#qr').innerHTML = window.DK_QR ? window.QR_BENDA.dari('labirin', tujuan, { label: 'Kode QR kenangan acara' }) : '';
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

  // ---------- susunan acara + hitung mundur ----------
  // Jam di rundown ("09.00") berlaku pada tanggal acara, di zona waktu acara. Jadwal ("2027-06-06T19:00") sudah lengkap.
  const tzAcara = (a) => a?.timezone || 'Asia/Makassar';
  const bagianWaktu = (t, tz) => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(t).filter((x) => x.type !== 'literal').map((x) => [x.type, +x.value]));
  const pukulDi = (tz, y, mo, d, h, mi) => { // jam dinding di zona acara → waktu sebenarnya
    const kira = Date.UTC(y, mo - 1, d, h, mi), b = bagianWaktu(new Date(kira), tz);
    return kira - (Date.UTC(b.year, b.month - 1, b.day, b.hour, b.minute) - kira);
  };
  function kegiatan(a) {
    if (!a) return [];
    const tz = tzAcara(a), hari = a.date && !isNaN(new Date(a.date)) ? bagianWaktu(new Date(a.date), tz) : null;
    const rundown = (a.rundown || []).filter((r) => r?.title);
    if (rundown.length) return rundown.map((r) => {
      const m = String(r.time || '').match(/(\d{1,2})[.:](\d{2})/);
      return { jam: r.time || '', judul: r.title, ket: r.note || '', t: m && hari ? pukulDi(tz, hari.year, hari.month, hari.day, +m[1], +m[2]) : null };
    });
    return (a.schedule || []).filter((s) => s?.title).map((s) => {
      const m = String(s.start || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
      return { jam: m ? `${m[4]}.${m[5]}` : '', judul: s.title, ket: s.place || '', t: m ? pukulDi(tz, +m[1], +m[2], +m[3], +m[4], +m[5]) : null };
    });
  }
  const sisa = (ms) => {
    const d = Math.floor(ms / 1000), dd = (n) => String(n).padStart(2, '0');
    if (d >= 86400) return `${Math.floor(d / 86400)} hari lagi`;
    const j = Math.floor(d / 3600), m = Math.floor((d % 3600) / 60), s = d % 60;
    return j ? `${j}:${dd(m)}:${dd(s)}` : `${dd(m)}:${dd(s)}`;
  };
  let suKunci = '', suDetik;
  function isiSusunan() {
    clearTimeout(suDetik);
    if ($('#susunan').hidden) return;
    const k = kegiatan(acara), now = Date.now();
    const berikut = k.findIndex((x) => x.t != null && x.t > now);
    let kini = -1; k.forEach((x, i) => { if (x.t != null && x.t <= now && (berikut < 0 || i < berikut)) kini = i; });
    const fokus = berikut >= 0 ? berikut : kini >= 0 ? kini : 0;
    const kunci = `${berikut}|${kini}|${k.length}`;
    if (kunci !== suKunci) { // isi ulang hanya saat kegiatan berganti; tiap detik cukup angka hitung mundur
      suKunci = kunci;
      $('#su-label').textContent = berikut >= 0 ? `Berikutnya${k[berikut].jam ? ` · pukul ${k[berikut].jam}` : ''}` : kini >= 0 ? 'Sedang berlangsung' : 'Susunan acara';
      $('#su-judul').textContent = k[fokus]?.judul || '';
      $('#su-ket').textContent = k[fokus]?.ket || '';
      const awal = Math.max(0, Math.min((kini >= 0 ? kini : fokus) - 1, k.length - 5)); // paling banyak 5 baris di sekitar kegiatan sekarang
      $('#su-daftar').replaceChildren(...k.slice(awal, awal + 5).map((x, j) => {
        const li = document.createElement('li'), i = awal + j;
        if (i === kini) li.setAttribute('aria-current', 'true');
        if (i === berikut) li.className = 'berikut';
        if (x.t != null && x.t <= now && i !== kini) li.classList.add('lewat');
        li.append(Object.assign(document.createElement('span'), { className: 'su-jam', textContent: x.jam }), Object.assign(document.createElement('span'), { className: 'su-nama', textContent: x.judul }));
        return li;
      }));
    }
    const h = $('#su-hitung');
    h.hidden = berikut < 0;
    if (berikut >= 0) h.textContent = sisa(k[berikut].t - now);
    suDetik = setTimeout(isiSusunan, 1000 - (now % 1000));
  }

  // ---------- angka hidup: hanya jumlah (fungsi layar_angka), dibaca tiap 10 detik selama tampil ----------
  let angkaT;
  const naikKe = (el, ke) => { // angka naik pelan ke nilai baru; tanpa gerak bila pengguna minta kurangi gerak
    const dari = +el.dataset.n || 0, fmt = (n) => n.toLocaleString('id-ID');
    el.dataset.n = ke;
    if (dari === ke || matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('ringan')) { el.textContent = fmt(ke); return; }
    let f = 0; const BINGKAI = 60; // ±1 detik di 60 fps; dihitung per bingkai supaya tidak bergantung jam
    const langkah = () => { const p = Math.min(1, ++f / BINGKAI), e = 1 - (1 - p) ** 3; el.textContent = fmt(Math.round(dari + (ke - dari) * e)); if (p < 1 && +el.dataset.n === ke) requestAnimationFrame(langkah); };
    requestAnimationFrame(langkah);
  };
  function isiAngka(d) {
    let ada = 0;
    for (const li of document.querySelectorAll('#angka [data-k]')) {
      const n = Math.max(0, +d[li.dataset.k] || 0);
      li.hidden = !n; if (n) { ada++; naikKe(li.querySelector('b'), n); }
    }
    $('#angka-ajak').hidden = ada > 0;
    $('.angka-daftar').hidden = !ada;
  }
  async function tarikAngka() {
    clearTimeout(angkaT);
    if ($('#angka').hidden) return;
    if (C.SUPABASE_URL && slug) {
      try {
        const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/layar_angka`, { method: 'POST',
          headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_slug: slug }) });
        if (r.ok) { const d = await r.json(); if (d) isiAngka(d); }
      } catch {} // sinyal putus: angka terakhir tetap tampil
    }
    angkaT = setTimeout(tarikAngka, document.hidden ? 30000 : 10000);
  }

  function isiPenutup(a) {
    const n = (a.names || []).filter(Boolean).slice(0, 2);
    $('#pe-nama').textContent = n.length === 2 ? `${n[0]} & ${n[1]}` : n[0] || a.label || '';
    $('#pe-tanggal').textContent = tglAcara(a);
    $('#pe-qr').innerHTML = window.DK_QR ? window.QR_HIAS.dari('https://kenari.dkandco.id/?dari=layar', 'Kode QR website Atelier Dua Kenari') : '';
  }

  function papan(teks) {
    const p = $('#papan'); clearTimeout(papanT);
    p.textContent = teks; p.hidden = false; p.classList.remove('pergi');
    papanT = setTimeout(() => { p.classList.add('pergi'); papanT = setTimeout(() => { p.hidden = true; }, 450); }, 2200);
  }

  function tampil(i, umumkan = true) {
    posisi = (i + daftar.length) % daftar.length;
    if (!ada(daftar[posisi])) daftar = daftar.includes('diam') ? daftar : ['diam', ...daftar], posisi = daftar.indexOf('diam');
    const mode = daftar[posisi], bingkai = $('#bingkai');
    if (BAGIAN[mode]) {
      bingkai.hidden = true; bingkai.removeAttribute('src');
      for (const m of Object.keys(BAGIAN)) $(`#${m}`).hidden = m !== mode;
      if (mode === 'diam') pasNama();
      if (mode === 'susunan') { suKunci = ''; isiSusunan(); }
      if (mode === 'angka') tarikAngka();
    } else {
      const src = SUMBER[mode](acara);
      if (bingkai.getAttribute('src') !== src) bingkai.src = src;
      bingkai.title = NAMA_MODE[mode]; bingkai.hidden = false;
      for (const m of Object.keys(BAGIAN)) $(`#${m}`).hidden = true;
    }
    document.body.dataset.mode = mode;
    if (umumkan) papan(`${NAMA_MODE[mode]}${daftar.length > 1 ? `  ·  ${posisi + 1}/${daftar.length}` : ''}`);
  }

  // Mode dari remote kru: dipakai walau tidak ada di daftar clicker (mis. undian); mode yang paketnya tidak ada = sambutan.
  function keMode(mode) {
    if (!ada(mode)) mode = 'diam';
    if (!daftar.includes(mode)) daftar = [...daftar, mode];
    tampil(daftar.indexOf(mode));
  }
  function isiUndian(u) {
    if (!u) { $('#undian-hadiah').textContent = ''; $('#undian-nama').textContent = 'Siap diundi'; undianId = null; return; }
    if (u.id === undianId) return;
    undianId = u.id;
    $('#undian-hadiah').textContent = u.hadiah;
    const n = $('#undian-nama'); n.textContent = u.nama; n.style.fontSize = u.nama.length > 24 ? 'min(9vh, 4.6vw)' : ''; // nama panjang tetap di atas tepi bawah
    n.classList.remove('baru'); void n.offsetWidth; n.classList.add('baru');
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
  function belumSiap() {
    const m = $('#memuat'), t = (e, c, isi) => Object.assign(document.createElement(e), { className: c, textContent: isi });
    document.documentElement.classList.add('belum');
    m.replaceChildren(t('b', 'bl-judul', slug ? 'Layar belum tersambung' : 'Acaranya belum dipilih'),
      t('span', 'bl-ket', slug ? 'Periksa internet di laptop ini. Layar mencoba lagi sendiri.' : 'Buka lagi layar ini dari tautan acaranya. Minta tautannya ke admin Dua Kenari.'),
      ...(slug ? [t('span', 'bl-kode', `Kode acara: ${slug}`)] : []));
  }

  addEventListener('dk-situs', () => { if (!acara) return; if (!ada(daftar[posisi])) tampil(posisi, false); versiRemote = 0; }); // dibuka lagi = kembali ke pilihan terakhir remote

  let tikus; addEventListener('mousemove', () => { document.body.classList.add('mouse'); clearTimeout(tikus); tikus = setTimeout(() => document.body.classList.remove('mouse'), 2500); });

  (async () => {
    // gagal memuat: layar bergambar untuk kru, dan dicoba lagi sendiri tiap 15 detik (tidak ada yang berdiri di depan TV)
    while (!(acara = await muat())) { belumSiap(); if (!slug) return; await new Promise((r) => setTimeout(r, 15000)); }
    document.documentElement.classList.remove('belum');
    $('#memuat').hidden = true;
    try { window.DK_TEMA?.terapkan({ motif: acara.style, ...(acara.theme || {}) }); } catch {}
    isiDiam(acara); isiPenutup(acara);
    daftar = PERAN[peran].filter(ada);
    if (!daftar.length) daftar = ['diam'];
    tampil(0, false);
    ikutiRemote();
    setInterval(async () => { const a = await muat(); if (a) { acara = a; isiDiam(a); isiPenutup(a); pasNama(); suKunci = ''; } }, 5 * 60 * 1000); // perubahan nama/tanggal ikut tanpa muat ulang
  })();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
