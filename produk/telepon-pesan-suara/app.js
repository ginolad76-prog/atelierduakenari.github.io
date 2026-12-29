// Telepon Pesan Suara · rekam → simpan di tablet (IndexedDB) → kirim ke R2 + audio_messages saat ada sinyal.
// Alamat: telepon-pesan-suara/?e=<slug acara undangan>   (uji format: &mime=mp4 atau &mime=webm)
// LIVE bila undangan-digital/config.js berisi Supabase URL + anon key; kosong = MODE CONTOH (pesan hanya di tablet).
// Server harus dijalankan dari folder produk/ supaya ../undangan-digital/ terbaca (lihat BUKA-MOCKUP.bat).
(() => {
  const $ = (s) => document.querySelector(s);
  // Mode ringan untuk tablet/HP murah: hiasan diam, bayangan besar dibuang (app.css .ringan).
  if (navigator.deviceMemory <= 2 || navigator.connection?.saveData) document.documentElement.classList.add('ringan');
  const params = new URLSearchParams(location.search);
  const lastSlug = (() => { try { return localStorage.getItem('telepon:slug-terakhir'); } catch { return null; } })();
  const slug = (params.get('e') || lastSlug || 'contoh-rumah-kenari').toLowerCase(); // PWA dibuka dari layar utama: acara terakhir
  let ev, cfg, ctx, session = 0, idleTimer, lastMsg, pending, guestCode = null, gagang = false;
  let simple = true, foto = false; // alur tamu sederhana (nama -> rekam -> selesai); foto = tambahan 'foto-penelepon'
  let video = false, suaraSaja = false; // tambahan 'video-penelepon'; tamu boleh memilih suara saja per panggilan
  let fase = 'diam', simpan = null, lewatGagang = false; // fase: diam | sambung | rekam | simpan
  const T = (x) => window.TPS_T(x);
  const SB = window.UNDANGAN_CONFIG || {};
  const live = !!(SB.SUPABASE_URL && SB.SUPABASE_ANON_KEY);
  let localOnly = false; // acara CONTOH di server live tanpa kode perangkat: rekaman hanya di tablet
  const store = {
    get(k) { try { return localStorage.getItem(`telepon:${slug}:${k}`); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(`telepon:${slug}:${k}`, v); } catch {} },
  };

  // ---------- Layar ----------
  function show(name) {
    document.querySelectorAll('[data-screen]').forEach((s) => (s.hidden = s.dataset.screen !== name));
    clearTimeout(idleTimer);
    if (!['izin', 'ringing', 'record'].includes(name)) { fase = 'diam'; cermin(null); }
    if (name === 'idle') teksDiam();
    // Tamu pergi di tengah jalan: kembali ke layar diam.
    const wait = { consent: 45e3, name: 60e3, review: 30e3, saved: 30e3, error: 30e3 }[name];
    // Tinjau: tamu pergi tanpa memilih → pesan tetap dikirim (ia sudah setuju dan merekam).
    if (wait) idleTimer = setTimeout(() => (name === 'review' ? keep() : show('idle')), wait);
    if (name !== 'name') stopScan();
    $('#help').hidden = !['idle', 'consent', 'name', 'review', 'izin'].includes(name);
    $('#help-text').hidden = true; window.speechSynthesis?.cancel();
    const f = document.querySelector(`[data-screen="${name}"] input, [data-screen="${name}"] .key:not(.key-ghost)`);
    f?.focus({ preventScroll: true });
  }
  document.addEventListener('click', (e) => { const g = e.target.closest('[data-go]'); if (g) { session++; show(g.dataset.go); } });

  // ---------- Acara, tema, paket (satu sumber: Undangan Digital) ----------
  // DEMO: undangan-digital/events/<slug>.json. LIVE (langkah 2): RPC get_event dari tabel events yang sama.
  const U = '../undangan-digital/';

  // Pesan mentah browser ("Failed to fetch") dan kode HTTP tidak pernah ditampilkan ke tamu atau kru.
  const sebab = (e, luring) => (!navigator.onLine ? luring : e instanceof TypeError || /^HTTP \d/.test(e.message) ? 'Sambungan ke server sedang putus. Tunggu sebentar, lalu coba lagi.' : e.message);

  async function loadEvent() {
    show('loading');
    try {
      if (!/^[a-z0-9-]{3,60}$/.test(slug)) throw new Error('Alamat acara salah. Contoh: ?e=contoh-rumah-kenari');
      ev = live ? await rpc('get_event', { p_slug: slug, p_code: null })
        : await fetch(`${U}events/${slug}.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null));
      if (!ev) throw new Error(`Acara "${slug}" tidak ditemukan atau belum live.`);
      store.set('acara', JSON.stringify(ev)); // salinan untuk hari acara tanpa sinyal
    } catch (e) {
      try { ev = JSON.parse(store.get('acara')); } catch { ev = null; }
      if (!ev) {
        $('#fail-msg').textContent = sebab(e, 'Tablet sedang offline dan data acara belum pernah dimuat. Sambungkan internet sekali, lalu coba lagi.');
        return show('fail');
      }
    }
    const names = ev.names || [];
    // Satu acara = satu tema: hanya lewat bersama/tema.js. Motif = gaya undangan bila config.theme belum menyebutkannya.
    const t = window.DK_TEMA.terapkan({ motif: ev.style, ...ev.theme });
    $('meta[name="theme-color"]').content = t.accent;
    await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 2500))]);

    // Paket: events.config.paket['telepon-pesan-suara'] = { pilihan: 'satu' | 'gagang', tambahan: ['film-suara'] }.
    // shortcut: acara CONTOH tanpa paket dianggap 'satu' supaya mockup bisa dicoba; acara sungguhan tanpa paket = tidak aktif.
    const paket = ev.paket?.['telepon-pesan-suara'] || (ev.is_sample ? { pilihan: params.get('paket') === 'satu' ? 'satu' : 'gagang' } : null);
    // Kredit "dibuat oleh dua kenari" bisa dimatikan untuk paket premium (FITUR-200 no. 2).
    document.querySelectorAll('.maker, .wcard-brand').forEach((el) => (el.hidden = ev.kredit === false));
    $('#couple').textContent = $('#wcard-names').textContent = names.join(' & ') || 'Pengantin';
    $('#sample-tag').hidden = !ev.is_sample;
    if (!paket) return show('off');
    gagang = paket.pilihan === 'gagang';
    // Film pesan suara ikut dibeli: tamu perlu tahu suaranya bisa diputar di film itu (persetujuan UU PDP).
    $('#film-note').hidden = !(paket.tambahan || []).includes('film-suara');
    // Foto penelepon (tambahan berbayar): tanpa tambahan ini kamera tidak dipakai sama sekali.
    foto = (paket.tambahan || []).includes('foto-penelepon');
    // Video penelepon (tambahan berbayar): menggantikan foto, karena kamera sudah merekam selama bicara.
    video = (paket.tambahan || []).includes('video-penelepon') || (ev.is_sample && params.get('video') === '1');
    if (video) foto = false;
    $('#photo-note').hidden = !foto;
    document.querySelectorAll('[data-suara]').forEach((b) => (b.hidden = !video));

    // Pengaturan milik produk ini: events.config.audio_guestbook (KONVENSI). Kosong = nilai bawaan.
    cfg = { max_seconds: 60, dial_tone: 'builtin', text: {}, ...ev.audio_guestbook };
    // Layar tamu dibuat sesederhana mungkin: sebut nama, rekam, selesai. alur_lengkap: true mengembalikan layar
    // persetujuan terpisah, tinjau/rekam ulang, kartu gelombang, dan pindai QR undangan.
    simple = !cfg.alur_lengkap;
    $('#skip-name').hidden = simple; $('#name-cancel').hidden = !simple; $('#name-consent').hidden = !simple;
    $('#scan-btn').hidden = simple || !('BarcodeDetector' in window);
    $('#wcard').hidden = $('#replay').hidden = simple;
    buildDials(names.map((n) => n[0]).join('&') || '♥');
    $('#max-label').textContent = cfg.max_seconds;
    $('#untuk').hidden = !cfg.kotak_orangtua; // kotak terpisah untuk orang tua mempelai (no. 87), dinyalakan per acara
    const bahasa = params.get('lang') || cfg.bahasa || 'id';
    $('#lang').hidden = bahasa !== 'id+en';
    window.TPS_LANG.set(bahasa === 'en' ? 'en' : 'id');
    pasangGagang(); // ikut memanggil applyTexts
    try { localStorage.setItem('telepon:slug-terakhir', slug); } catch {}
    localOnly = live && ev.is_sample && store.get('contoh') === '1';
    $('#try-sample').hidden = !ev.is_sample;
    if (live && !localOnly && !store.get('kode')) return show('setup');
    show('idle');
    refreshQueue(); kirim();
  }
  $('#retry').onclick = loadEvent;

  function applyTexts() {
    const sapa = window.TPS_SAPA(ev?.jenis);
    $('#np-top').textContent = sapa.nama;
    $('#np-ket').textContent = window.TPS_LANG.get() === 'en' ? sapa.ket_en : sapa.ket;
    teksDiam(); teksIzin();
    $('#step-1').textContent = T(gagang ? 'Angkat gagang' : 'Sentuh layar');
    $('#start').textContent = cfg?.text?.idle_hint || T(gagang ? 'Atau sentuh layar untuk mulai' : 'Mulai menelepon');
    $('#speak-hint').textContent = T(gk.mode !== 'mati' ? 'Sebut nama Anda dulu. Tutup gagang kalau sudah selesai.' : gagang ? 'Bicara lewat gagang telepon' : 'Bicara dekat tablet');
    // Alur sederhana: kalimat izin pindah ke layar nama (tombol "Mulai menelepon" = setuju).
  }
  function teksIzin() {
    if (cfg) $('#name-consent').textContent = $('#izin').textContent = [
      `${T(video && !suaraSaja ? 'Wajah dan suara Anda (maks.' : 'Suara Anda (maks.')} ${cfg.max_seconds} ${T('detik) disimpan untuk pengantin dan bisa dihapus kapan saja.')}`,
      $('#film-note').hidden ? '' : T('Bisa diputar di film pesan suara pengantin.'),
      foto ? T('Kamera tablet juga memotret Anda sekali.') : '',
    ].filter(Boolean).join(' ');
    document.querySelectorAll('[data-suara]').forEach((b) => b.setAttribute('aria-pressed', String(suaraSaja)));
  }
  document.querySelectorAll('[data-suara]').forEach((b) => (b.onclick = () => { suaraSaja = !suaraSaja; teksIzin(); if (suaraSaja) cermin(null); }));
  function teksDiam() {
    $('#idle-title').textContent = gk.mode !== 'mati' && !siap ? 'Kru: sentuh layar sekali untuk menyalakan telepon'
      : gk.mode !== 'mati' && sakelar.terangkat ? T('Taruh kembali gagangnya')
      : cfg?.text?.idle || T(gagang || gk.mode !== 'mati' ? 'Angkat gagang telepon' : 'Sentuh untuk menelepon');
  }
  document.querySelectorAll('[data-lang]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation(); // tombol ada di layar diam; jangan ikut memulai panggilan
    window.TPS_LANG.set(b.dataset.lang); applyTexts();
  }));

  // Piringan putar: angka diam di pelat, roda berlubang di atasnya yang bisa berputar.
  function buildDials(label) {
    const ns = 'http://www.w3.org/2000/svg';
    document.querySelectorAll('.dial').forEach((el, k) => {
      const pos = (i, r) => { const a = ((-60 - i * 30) * Math.PI) / 180; return [100 + r * Math.cos(a), 100 + r * Math.sin(a)]; };
      const holes = [...Array(10).keys()].map((i) => { const [x, y] = pos(i, 66); return `<circle cx="${x}" cy="${y}" r="15"/>`; }).join('');
      const nums = [...Array(10).keys()].map((i) => { const [x, y] = pos(i, 66); return `<text x="${x}" y="${y + 6}">${(i + 1) % 10}</text>`; }).join('');
      const [sx1, sy1] = pos(-4, 80), [sx2, sy2] = pos(-4, 99); // penahan jari di arah jam 4
      el.innerHTML = `<svg viewBox="0 0 200 200" xmlns="${ns}">
        <defs><mask id="holes${k}"><rect width="200" height="200" fill="#fff"/><g fill="#000">${holes}</g></mask></defs>
        <circle cx="100" cy="100" r="99" fill="#cfd0ca" stroke="#6e6f6b" stroke-width="2"/>
        <circle cx="100" cy="100" r="88" style="fill:var(--tema-bg)"/>
        <g style="fill:var(--tema-fg)" font-family="Jost, sans-serif" font-size="17" font-weight="600" text-anchor="middle">${nums}</g>
        <g class="wheel"><circle cx="100" cy="100" r="88" style="fill:var(--tema-fg)" mask="url(#holes${k})"/>
          <circle cx="100" cy="100" r="88" fill="none" stroke="rgb(255 255 255 / .18)" stroke-width="2"/></g>
        <circle cx="100" cy="100" r="36" style="fill:var(--tema-bg)" stroke="#6e6f6b" stroke-width="2"/>
        <text x="100" y="108" text-anchor="middle" font-size="22" style="fill:var(--tema-fg);font-family:var(--tema-huruf-judul)">${label.replace(/[<&>]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;' })[c])}</text>
        <line x1="${sx1}" y1="${sy1}" x2="${sx2}" y2="${sy2}" stroke="#a3a49f" stroke-width="7" stroke-linecap="round"/>
      </svg>`;
    });
  }

  // Gelombang suara: batang membulat, tengah-tengah kanvas. Dipakai di layar rekam dan di kartu.
  function drawBars(cv, levels, color, bars) {
    const g = cv.getContext('2d'), w = cv.width / bars;
    g.clearRect(0, 0, cv.width, cv.height);
    g.fillStyle = color;
    const shown = levels.slice(-bars), off = ((bars - shown.length) * w) / 2; // rekaman pendek: tetap di tengah
    shown.forEach((l, i) => {
      const h = Math.max(w * 0.6, l * cv.height * 0.95), x = off + i * w + w * 0.2, bw = w * 0.6;
      g.beginPath(); g.roundRect ? g.roundRect(x, (cv.height - h) / 2, bw, h, bw / 2) : g.rect(x, (cv.height - h) / 2, bw, h); g.fill();
    });
  }

  // ---------- Suara: nada sambung, sapaan, tuut ----------
  function audioCtx() {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume(); // iOS: harus dipanggil di dalam sentuhan
    return ctx;
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function tone(hz, ms, vol = 0.18) {
    const c = audioCtx(), o = c.createOscillator(), g = c.createGain();
    o.frequency.value = hz; g.gain.value = vol;
    o.connect(g).connect(c.destination); o.start(); nada = o; await sleep(ms); try { o.stop(); } catch {}
  }
  // Satu pemutar untuk semua sapaan: iPad hanya mengizinkan bunyi dari pemutar yang pernah dinyalakan lewat sentuhan.
  let nada, selesaiPutar;
  const pemutar = new Audio(), SUNYI = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';
  document.addEventListener('click', () => { pemutar.src = SUNYI; pemutar.play().catch(() => {}); }, { once: true, capture: true });
  function diamkan() { window.speechSynthesis?.cancel(); selesaiPutar?.(); try { nada?.stop(); } catch {} }
  function playFile(src, maxMs) {
    return new Promise((resolve) => {
      const a = pemutar; a.src = src;
      const done = selesaiPutar = () => { clearTimeout(t); a.onended = a.onerror = selesaiPutar = null; a.pause(); resolve(); };
      const t = setTimeout(done, maxMs);
      a.onended = a.onerror = done;
      a.play().catch(done);
    });
  }
  async function dialTone(my) {
    if (cfg.dial_tone && cfg.dial_tone !== 'builtin') return playFile(cfg.dial_tone, 8e3);
    for (let i = 0; i < 2 && my === session; i++) { await tone(425, 1000); await sleep(1000); } // nada sambung Indonesia: 425 Hz, 1 dtk bunyi / 1 dtk diam
  }
  const waktu = () => { const h = new Date().getHours(); return h < 11 ? 'pagi' : h < 15 ? 'siang' : h < 18 ? 'sore' : 'malam'; };
  function greeting() {
    // Sapaan per waktu (FITUR-200 no. 79): config.audio_guestbook.sapaan_waktu = { pagi|siang|sore|malam: { greeting, greeting_text } }
    const w = cfg.sapaan_waktu?.[waktu()] || {};
    const file = w.greeting || cfg.greeting;
    if (file) return playFile(file, 90e3);
    const names = ev.names || [], en = window.TPS_LANG.get() === 'en';
    const text = w.greeting_text || cfg.greeting_text || (!names.length ? '' : en
      ? `Hello! This is ${names.join(' and ')}. Thank you for coming. After the beep, please leave us a message.`
      : `Selamat ${waktu()}! Ini ${names.join(' dan ')}. Terima kasih sudah datang. Setelah bunyi tuut, tinggalkan pesan untuk kami ya.`);
    return ucap(text); // belum ada rekaman pengantin: bacakan teks dengan suara mesin
  }
  function ucap(text) {
    if (!text || !window.speechSynthesis) return sleep(300);
    const en = window.TPS_LANG.get() === 'en';
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = en ? 'en-US' : 'id-ID'; u.rate = 0.95;
      const t = setTimeout(resolve, 2000 + text.length * 90); // iOS kadang tidak memanggil onend
      u.onend = u.onerror = () => { clearTimeout(t); resolve(); };
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    });
  }

  // ---------- Alur tamu ----------
  const askName = () => { $('#guest-name').value = ''; guestCode = null; setUntuk('pengantin'); suaraSaja = false; teksIzin(); show('name'); };
  $('[data-screen="idle"]').onclick = () => { audioCtx(); if (gk.mode !== 'mati' && !siap) return siapkan(); simple ? askName() : show('consent'); };
  $('#agree').onclick = askName;
  $('#skip-name').onclick = () => { $('#guest-name').value = ''; guestCode = null; startCall(); };
  $('#call').onclick = () => startCall();
  $('#guest-name').oninput = () => { guestCode = null; }; // nama diketik ulang: bukan lagi tamu dari QR
  $('#guest-name').onkeydown = (e) => { if (e.key === 'Enter') startCall(); };
  let stopRec;
  const putus = () => { session++; diamkan(); show('idle'); };
  $('#hangup-early').onclick = putus;

  async function startCall(skipIntro = false, dariGagang = false) {
    const my = ++session;
    fase = 'sambung'; lewatGagang = dariGagang;
    audioCtx();
    if (!window.MediaRecorder || !navigator.mediaDevices?.getUserMedia) return fail(isSecureContext ? 'Browser ini tidak bisa merekam. Pakai Safari (iPadOS 14.5 ke atas) atau Chrome terbaru.' : 'Halaman harus dibuka lewat https.');
    show('ringing');
    $('#ring-step').textContent = T('Menyambungkan…'); $('#ring-title').textContent = T('Tuut… tuut…');
    if (!skipIntro) { // rekam ulang: langsung ke bunyi tuut
      await dialTone(my);
      if (my !== session) return;
      $('#ring-step').textContent = (ev.names || []).join(' & ') || 'Pengantin';
      $('#ring-title').textContent = T('Sedang menyapa Anda…');
      await greeting();
      if (my !== session) return;
      if (video && !suaraSaja) { // kamera tidak dinyalakan sebelum tamu jelas setuju
        const ok = await mintaIzin(my);
        if (ok === null) return;
        suaraSaja = !ok; teksIzin(); show('ringing');
      }
      if (lewatGagang) { // tanpa layar ketik nama: minta tamu menyebutkan namanya
        $('#ring-title').textContent = T('Sebutkan nama Anda dulu, ya');
        await ucap([T('Setelah bunyi tuut, sebutkan nama Anda, lalu sampaikan ucapan.'),
          T(video && !suaraSaja ? 'Wajah dan suara Anda direkam untuk pengantin.' : 'Suara Anda direkam untuk pengantin.'),
          T('Kalau sudah selesai, tutup gagangnya.')].join(' '));
        if (my !== session) return;
      }
    }
    // Mikrofon dinyalakan SETELAH sapaan: di iPad, mikrofon aktif membuat suara sapaan mengecil.
    let stream;
    try {
      stream = await ambilAlir();
    } catch (e) {
      if (my !== session) return;
      return fail(e.name === 'NotAllowedError' ? 'Izin mikrofon ditolak. Buka pengaturan browser, izinkan mikrofon untuk halaman ini, lalu coba lagi.'
        : e.name === 'NotFoundError' ? 'Mikrofon atau gagang telepon tidak terdeteksi. Cek kabel, lalu coba lagi.'
        : `Mikrofon gagal dinyalakan (${e.name}).`);
    }
    const semua = stream.getTracks(), lepas = () => semua.forEach((t) => t.stop());
    if (my !== session) return lepas();
    if (stream.getVideoTracks().length) { // tamu melihat dirinya, lalu 3-2-1
      if (!suaraSaja) cermin(stream);
      for (let n = 3; n && !suaraSaja; n--) {
        $('#hitung').textContent = n; $('#ring-title').textContent = T('Lihat ke kamera, ya');
        tone(660, 120, 0.12); await sleep(900);
        if (my !== session) return lepas();
      }
    }
    $('#ring-title').textContent = T('Tuut!');
    await tone(1000, 450, 0.25);
    if (my !== session) return lepas();
    if (suaraSaja && stream.getVideoTracks().length) { // berubah pikiran saat hitung mundur: kamera mati sebelum merekam
      stream.getVideoTracks().forEach((t) => t.stop()); stream = new MediaStream(stream.getAudioTracks());
    }
    record(stream, my);
  }
  // Izin rekam wajah (data pribadi). Waktu baca memakai kecepatan orang tua (±1,5 kata per detik) + 5 detik, minimal 15 detik.
  // Tidak memilih sampai waktu habis = hanya suara (pilihan paling aman). Diangkat/ditutup ulang = batal (null).
  function mintaIzin(my) {
    const teks = [`${T('Wajah dan suara Anda direkam paling lama')} ${cfg.max_seconds} ${T('detik, khusus untuk pengantin.')}`,
      $('#film-note').hidden ? '' : T('Bisa diputar di film pesan suara pengantin.'),
      T('Anda bisa minta dihapus kapan saja lewat QR sesudah merekam.')].filter(Boolean).join(' ');
    const detik = Number(cfg.izin_detik) > 0 ? Number(cfg.izin_detik) : Math.max(15, Math.ceil(teks.split(/\s+/).length / 1.5) + 5);
    $('#izin-teks').textContent = teks;
    $('#izin-batas').textContent = `${T('Kalau tidak memilih dalam')} ${detik} ${T('detik, hanya suara Anda yang direkam.')}`;
    $('[data-screen="izin"]').dataset.detik = detik;
    show('izin');
    ucap(`${T('Boleh wajah Anda direkam untuk pengantin?')} ${T('Sentuh Setuju di layar. Kalau tidak memilih, hanya suara Anda yang direkam.')}`);
    return new Promise((resolve) => {
      const akhir = (v) => { clearTimeout(waktu); clearInterval(jaga); $('#izin-setuju').onclick = $('#izin-suara').onclick = null; window.speechSynthesis?.cancel(); resolve(v); };
      const waktu = setTimeout(() => akhir(false), detik * 1000);
      const jaga = setInterval(() => { if (my !== session) akhir(null); }, 200);
      $('#izin-setuju').onclick = () => akhir(true);
      $('#izin-suara').onclick = () => akhir(false);
    });
  }
  // Kamera gagal, ditolak, atau tablet hampir penuh: tetap rekam suaranya saja.
  async function ambilAlir() {
    const gum = (c) => navigator.mediaDevices.getUserMedia(c), audio = micConstraints();
    if (video && !suaraSaja) {
      try {
        if (!(await cukupRuang())) peringatan = 'tablet hampir penuh, video dimatikan';
        else {
          const s = await gum({ audio, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } } });
          peringatan = ''; return s;
        }
      } catch { peringatan = 'kamera tidak menyala, hanya suara yang direkam'; } finally { refreshQueue(); }
    }
    return gum({ audio });
  }
  let peringatan = '';
  function cermin(stream) {
    document.querySelectorAll('.cermin').forEach((v) => { v.hidden = !stream; v.srcObject = stream; if (stream) v.play().catch(() => {}); });
    $('#hitung').hidden = !stream;
    $('[data-screen="record"]').classList.toggle('bervideo', !!stream);
  }
  // Sisa ruang < 500 MB: hapus dari tablet video yang SUDAH sampai di server, lalu ukur lagi.
  async function cukupRuang() {
    const sisa = async () => { try { const q = await navigator.storage.estimate(); return q.quota - q.usage; } catch { return Infinity; } };
    if (await sisa() > 500e6) return true;
    for (const m of await allMessages().catch(() => [])) if (m.video && m.status === 'done' && !m.video_dihapus) {
      await window.TPS_VIDEO.hapus(m.id); m.video_dihapus = true; await db('readwrite', (s) => s.put(m));
    }
    return await sisa() > 150e6;
  }
  function fail(msg) { session++; $('#error-msg').textContent = msg; show('error'); }

  // ---------- Rekam ----------
  function pickMime(bervideo = false) {
    const force = params.get('mime');
    // Video: MP4 (H.264 + AAC) dulu karena bisa diputar di semua HP; WebM untuk browser tanpa perekam MP4.
    const list = (bervideo ? ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp8,opus', 'video/mp4', 'video/webm']
      : ['audio/webm;codecs=opus', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm'])
      .filter((m) => !force || m.includes(force));
    return list.find((m) => MediaRecorder.isTypeSupported?.(m)) || '';
  }

  function record(stream, my) {
    const bervideo = stream.getVideoTracks().length > 0, mime = pickMime(bervideo);
    let rec;
    try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), ...(bervideo ? { videoBitsPerSecond: 2e6, audioBitsPerSecond: 96e3 } : {}) }); }
    catch (e) { stream.getTracks().forEach((t) => t.stop()); return fail(`Format rekaman tidak didukung (${mime || 'bawaan'}).`); }
    const chunks = [], levels = [];
    const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
    an.fftSize = 1024; src.connect(an);
    const buf = new Uint8Array(an.fftSize), cv = $('#wave');
    const max = cfg.max_seconds, t0 = performance.now();
    const photo = foto ? snapPhoto() : null; // dipotret saat mulai merekam (tambahan foto-penelepon)
    let tick, stopped = false, beres;
    fase = 'rekam'; simpan = new Promise((r) => (beres = r)); // selesai setelah pesan benar-benar tersimpan
    if (!bervideo) cermin(null);
    stream.getAudioTracks()[0]?.addEventListener('ended', () => stop()); // gagang tercabut: simpan yang sudah terekam
    const waveColor = getComputedStyle(document.documentElement).getPropertyValue('--tema-fg').trim() || '#2A1A1C';

    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => { stopped = true; clearInterval(tick); fase = 'simpan'; selesaiRekam().finally(() => { simpan = null; beres(); }); };
    async function selesaiRekam() {
      stream.getTracks().forEach((t) => t.stop()); src.disconnect();
      const duration = Math.round((performance.now() - t0) / 100) / 10;
      if (my !== session) return;
      if (duration < 1.5 || !chunks.length) return lewatGagang ? show('idle') : fail(T('Pesannya terlalu pendek. Silakan coba lagi.'));
      const type = rec.mimeType || mime || chunks[0].type || 'audio/webm';
      const blob = new Blob(chunks, { type });
      pending = {
        id: crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2),
        event_slug: slug,
        guest_name: $('#guest-name').value.trim().slice(0, 60) || null,
        guest_code: guestCode, // terisi bila tamu memindai QR undangan; server mengambil nama resminya
        untuk, phone: store.get('telepon') || null,
        mime: type, duration, video: bervideo, peaks: downsample(levels, 120),
        audio: await blob.arrayBuffer(), // ArrayBuffer, bukan Blob: Safari lama gagal menyimpan Blob di IndexedDB
        photo: (await photo) || null,    // JPEG ArrayBuffer atau null (kamera gagal / tidak dibeli)
        created_at: new Date().toISOString(), status: 'local',
        token: tokenBaru(), // kunci dengar ulang tamu (QR); server hanya menyimpan hash-nya
      };
      if (simple) return keep(); // alur sederhana: langsung simpan, tanpa layar tinjau
      // Tinjau dulu (FITUR-200 no. 76). Rekaman sunyi (no. 90) diberi peringatan, tamu tetap boleh mengirim.
      drawBars($('#review-wave'), downsample(levels, 60), waveColor, 60);
      const quiet = Math.max(...levels) < 0.05;
      $('#review-warn').hidden = !quiet;
      $('#review-warn').textContent = T('Suaranya tidak terdengar. Coba rekam ulang lebih dekat ke gagang.');
      show('review');
    }

    const stop = () => { if (stopped) return; stopped = true; clearInterval(tick); if (rec.state !== 'inactive') rec.stop(); };
    $('#stop').onclick = stopRec = stop;

    // setInterval, bukan requestAnimationFrame: batas waktu tetap jalan walau layar sempat tidak digambar.
    function frame() {
      an.getByteTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += (v - 128) ** 2;
      levels.push(Math.min(1, Math.sqrt(sum / buf.length) / 50));
      const s = (performance.now() - t0) / 1000;
      $('#timer').textContent = fmt(s);
      $('#remain').textContent = `${T('sisa')} ${Math.max(0, Math.ceil(max - s))} ${T('detik')}`.trim();
      $('#bar-fill').style.width = `${Math.min(100, (s / max) * 100)}%`;
      drawBars(cv, levels, waveColor, 48);
      if (s >= max) stop();
    }
    rec.start(500);
    show('record');
    frame();
    tick = setInterval(frame, 80);
  }

  // Foto penelepon: kamera depan, satu jepretan, kamera langsung dimatikan. Gagal = rekaman tetap jalan tanpa foto.
  async function snapPhoto() {
    let st;
    try {
      st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } } });
      const v = Object.assign(document.createElement('video'), { srcObject: st, muted: true, playsInline: true });
      await v.play(); await sleep(700); // beri waktu kamera menyetel terang
      const c = Object.assign(document.createElement('canvas'), { width: v.videoWidth, height: v.videoHeight });
      c.getContext('2d').drawImage(v, 0, 0);
      const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
      return b ? await b.arrayBuffer() : null;
    } catch { return null; } finally { st?.getTracks().forEach((t) => t.stop()); }
  }

  function downsample(a, n) {
    if (a.length <= n) return a.map((v) => +v.toFixed(3));
    const out = [], step = a.length / n;
    for (let i = 0; i < n; i++) { const part = a.slice(Math.floor(i * step), Math.floor((i + 1) * step)); out.push(+Math.max(...part).toFixed(3)); }
    return out;
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---------- Putar ulang ----------
  let player;
  async function play(msg, key) {
    key.dataset.label ||= key.textContent;
    const reset = () => document.querySelectorAll('.playing').forEach((b) => { b.classList.remove('playing'); b.textContent = b.dataset.label; });
    if (player) { player.pause(); URL.revokeObjectURL(player.src); reset(); }
    if (player?.msgId === msg.id) return (player = null);
    const isi = await window.TPS_VIDEO.isi(msg).catch(() => null);
    if (!isi) { key.textContent = 'Sudah di server'; return (player = null); }
    player = new Audio(URL.createObjectURL(new Blob([isi], { type: msg.mime })));
    player.msgId = msg.id;
    key.classList.add('playing'); key.textContent = '■ Berhenti';
    player.onended = () => { reset(); player = null; };
    player.play().catch(() => { key.textContent = 'Gagal diputar'; });
  }
  $('#replay').onclick = (e) => { clearTimeout(idleTimer); play(lastMsg, e.currentTarget); };
  $('#review-play').onclick = (e) => { clearTimeout(idleTimer); play({ ...pending, video: false }, e.currentTarget); idleTimer = setTimeout(keep, 30e3); };
  $('#rerecord').onclick = () => { player?.pause(); pending = null; startCall(true); };
  $('#send').onclick = () => keep();

  // Simpan pesan yang sudah ditinjau → kartu + QR → antrean kirim.
  async function keep() {
    clearTimeout(idleTimer); player?.pause();
    if (!pending) return;
    lastMsg = pending; pending = null;
    try {
      if (lastMsg.video) { lastMsg.ukuran = lastMsg.audio.byteLength; await window.TPS_VIDEO.simpan(lastMsg.id, lastMsg.audio); lastMsg.audio = null; }
      await db('readwrite', (s) => s.put(lastMsg));
    }
    catch { return fail('Pesan gagal disimpan di tablet (memori penuh?). Hubungi kru.'); }
    $('#thanks-title').textContent = lastMsg.guest_name ? `${T('Terima kasih,')} ${lastMsg.guest_name}!` : T('Terima kasih!');
    $('#saved-untuk').textContent = `${T('Pesan Anda sudah tersimpan untuk')} ${(ev.names || []).join(' & ') || T('pengantin')}.`;
    $('#wcard-guest').textContent = lastMsg.guest_name ? `${T('dari')} ${lastMsg.guest_name}` : T('dari seorang tamu');
    $('#wcard-meta').textContent = `${fmt(lastMsg.duration)} · ${new Date().toLocaleDateString(window.TPS_LANG.get() === 'en' ? 'en-GB' : 'id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    drawBars($('#wcard-wave'), lastMsg.peaks.length < 60 ? lastMsg.peaks : downsample(lastMsg.peaks, 60), '#c79a3e', 60);
    drawQr(lastMsg);
    refreshQueue(); kirim();
    $('#taruh').hidden = !sakelar.terangkat;
    show('saved');
    ingatkanTaruh();
  }

  // ---------- Nama dari QR undangan (FITUR-200 no. 75). BarcodeDetector: Chrome Android; iPad Safari belum, jadi tombol disembunyikan. ----------
  let scanStream, scanTimer;
  function stopScan() {
    clearInterval(scanTimer); scanStream?.getTracks().forEach((x) => x.stop()); scanStream = null;
    $('#scan-video').hidden = true; $('#scan-btn').textContent = T('Pindai QR undangan');
  }
  $('#scan-btn').onclick = async () => {
    if (scanStream) return stopScan();
    try {
      scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const v = $('#scan-video'); v.srcObject = scanStream; v.hidden = false; await v.play();
      $('#scan-btn').textContent = T('Tutup kamera');
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      scanTimer = setInterval(async () => {
        const [hit] = await det.detect(v).catch(() => []);
        if (!hit) return;
        let code = hit.rawValue.trim(); // link undangan …?e=slug&u=kode, atau kodenya saja
        try { code = new URL(code).searchParams.get('u') || code; } catch {}
        code = code.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16);
        stopScan();
        const name = live ? (await rpc('get_event', { p_slug: slug, p_code: code }).catch(() => null))?.guest_name : ev.demo_guests?.[code];
        if (name) { $('#guest-name').value = name; guestCode = code; } else { $('#name-hint').textContent = 'QR tidak dikenali. Ketik nama Anda saja.'; }
      }, 400);
    } catch { stopScan(); $('#name-hint').textContent = 'Kamera belum bisa dibuka. Ketik nama Anda saja.'; }
  };

  // ---------- IndexedDB ----------
  let dbp;
  function db(mode, fn) {
    dbp ||= new Promise((res, rej) => {
      const r = indexedDB.open('telepon-pesan-suara', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('messages', { keyPath: 'id' }).createIndex('event_slug', 'event_slug');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp.then((d) => new Promise((res, rej) => {
      const tx = d.transaction('messages', mode), req = fn(tx.objectStore('messages'));
      tx.oncomplete = () => res(req?.result); tx.onerror = () => rej(tx.error);
    }));
  }
  const allMessages = () => db('readonly', (s) => s.index('event_slug').getAll(slug));

  // Status antrean & sinyal di sudut layar (FITUR-200 no. 11).
  let sending = false, sendError = '';
  async function refreshQueue() {
    const list = await allMessages().catch(() => []);
    const wait = list.filter((m) => m.status !== 'done').length;
    let label, state;
    if (!live || localOnly) { label = `${list.length} pesan di tablet · mode contoh`; state = 'demo'; }
    else if (!wait) { label = `${list.length} pesan · semua terkirim`; state = 'ok'; }
    else if (sendError) { label = `${wait} aman di tablet, belum terkirim · ${sendError}`; state = 'err'; }
    else if (!navigator.onLine) { label = `${wait} menunggu sinyal`; state = 'wait'; }
    else { label = sending ? `Mengirim ${wait} pesan…` : `${wait} menunggu dikirim`; state = 'wait'; }
    if (peringatan) { label += ` · ${peringatan}`; if (state === 'ok' || state === 'demo') state = 'warn'; }
    if (warnBattery) { label += ` · ${warnBattery}`; if (state === 'ok' || state === 'demo') state = 'warn'; }
    $('#queue-label').textContent = label;
    $('#queue-btn').dataset.state = state;
  }
  addEventListener('online', () => { refreshQueue(); kirim(); });
  addEventListener('offline', refreshQueue);
  setInterval(() => kirim(), 30e3);

  // ---------- Kirim (LIVE): r2-sign PUT → unggah ke R2 → register_audio. Tiap langkah aman diulang. ----------
  async function rpc(fn, args) {
    const r = await fetch(`${SB.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', cache: 'no-store',
      headers: { ...SB.SKEMA, apikey: SB.SUPABASE_ANON_KEY, Authorization: `Bearer ${SB.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
    return r.status === 204 ? null : r.json();
  }
  const extOf = (mime) => (/^video\//.test(mime) ? (/mp4/.test(mime) ? 'mp4' : 'webm') : /mp4|m4a|aac/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'weba');

  async function kirim() {
    if (!live || localOnly || sending || !navigator.onLine || !store.get('kode')) return;
    sending = true; sendError = ''; refreshQueue();
    try {
      // Suara dulu, baru video: video besar tidak menahan pesan kecil saat sinyal lemah.
      const list = (await allMessages()).filter((m) => m.status !== 'done').sort((a, b) => !!a.video - !!b.video || a.created_at.localeCompare(b.created_at));
      for (const m of list) try {
        const isi = m.r2_key ? null : await window.TPS_VIDEO.isi(m);
        if (!m.r2_key && !isi) throw Object.assign(new Error('file video tidak terbaca di tablet'), { lewati: true });
        if (!m.r2_key) {
          const r = await fetch(`${SB.SUPABASE_URL}/functions/v1/r2-sign`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB.SUPABASE_ANON_KEY },
            body: JSON.stringify({ mode: 'put', slug, code: store.get('kode'), product: 'telepon-pesan-suara', ext: extOf(m.mime), size: isi.byteLength }),
          });
          const j = await r.json().catch(() => ({}));
          if (r.status === 403) throw new Error('kode perangkat salah');
          if (r.status === 404) throw new Error('server unggah belum dipasang');
          if (!r.ok) throw new Error('server sibuk');
          const put = await fetch(j.url, { method: 'PUT', headers: { 'content-type': j.headers['content-type'] }, body: isi });
          if (!put.ok) throw new Error('unggah gagal');
          m.r2_key = j.key; await db('readwrite', (s) => s.put(m)); // file sudah aman di R2; tinggal dicatat
        }
        const reg = { p_slug: slug, p_device_code: store.get('kode'), p_id: m.id, p_token: m.token, p_r2_key: m.r2_key,
          p_duration: m.duration, p_mime: m.mime, p_guest_code: m.guest_code || null, p_guest_name: m.guest_name, p_recorded_at: m.created_at };
        // Database lama (sebelum PERBARUI.sql) belum kenal p_phone/p_untuk: kirim tanpa keduanya supaya pesan tidak tertahan.
        await rpc('register_audio', { ...reg, p_phone: m.phone || null, p_untuk: m.untuk || 'pengantin' })
          .catch((x) => (/register_audio/.test(x.message) ? rpc('register_audio', reg) : Promise.reject(x)))
          .catch((x) => Promise.reject(/mime_check/.test(x.message) ? Object.assign(new Error('server belum siap untuk video'), { lewati: true }) : x));
        if (m.photo && !m.photo_done) { // foto penelepon: unggah jpg, lalu tempelkan ke pesan yang sama
          if (!m.photo_r2_key) {
            const r = await fetch(`${SB.SUPABASE_URL}/functions/v1/r2-sign`, {
              method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB.SUPABASE_ANON_KEY },
              body: JSON.stringify({ mode: 'put', slug, code: store.get('kode'), product: 'telepon-pesan-suara', ext: 'jpg', size: m.photo.byteLength }),
            });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(r.status === 403 ? 'kode perangkat salah' : 'foto belum bisa diunggah');
            const put = await fetch(j.url, { method: 'PUT', headers: { 'content-type': j.headers['content-type'] }, body: m.photo });
            if (!put.ok) throw new Error('unggah foto gagal');
            m.photo_r2_key = j.key; await db('readwrite', (s) => s.put(m));
          }
          await rpc('register_audio_photo', { p_slug: slug, p_device_code: store.get('kode'), p_id: m.id, p_token: m.token, p_photo_r2_key: m.photo_r2_key })
            .catch((x) => Promise.reject(/register_audio_photo/.test(x.message) ? new Error('server belum siap untuk foto') : x));
          m.photo_done = true;
        }
        // shortcut: rekaman tetap disimpan di tablet sebagai cadangan; dihapus manual setelah serah terima.
        m.status = 'done'; await db('readwrite', (s) => s.put(m)); refreshQueue();
      } catch (x) { if (!x.lewati) throw x; sendError = x.message; } // pesan ini menunggu, pesan lain tetap dikirim
    } catch (e) {
      // Rekaman tidak pernah dibuang: semua tetap di IndexedDB dan dicoba lagi otomatis.
      sendError = !navigator.onLine ? '' : e instanceof TypeError ? 'server unggah belum bisa dihubungi' : e.message;
    } finally { sending = false; refreshQueue(); }
  }

  // ---------- QR dengar ulang (FITUR-200 no. 71): hanya pesan milik token ini ----------
  function tokenBaru() {
    const b = crypto.getRandomValues(new Uint8Array(16));
    return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function drawQr(m) {
    const url = new URL(`dengar/?e=${encodeURIComponent(slug)}&t=${encodeURIComponent(m.token)}`, location.href).href;
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    $('#qr').innerHTML = window.QR_BENDA.telepon((r, k) => q.isDark(r, k), q.getModuleCount(), { label: 'Kode QR' });
    $('#qr').dataset.url = url;
  }

  // ---------- Pasang tablet (kru): kode perangkat dari pemilik ----------
  $('#try-sample').onclick = () => { store.set('contoh', '1'); loadEvent(); };
  $('#setup-form').onsubmit = async (e) => {
    e.preventDefault();
    const code = $('#setup-code').value.trim().toLowerCase();
    $('#setup-msg').textContent = 'Memeriksa…';
    try {
      // Database lama tanpa audio_device_ok: terima dulu; kodenya tetap dicek server saat pesan pertama dikirim.
      const ok = await rpc('audio_device_ok', { p_slug: slug, p_device_code: code }).catch((x) => (/audio_device_ok/.test(x.message) ? true : Promise.reject(x)));
      if (!ok) throw new Error('Kode salah, sudah dicabut, atau acara belum live.');
      store.set('kode', code); store.set('contoh', '0'); $('#setup-msg').textContent = ''; show('idle'); refreshQueue(); kirim();
    } catch (err) { $('#setup-msg').textContent = sebab(err, 'Butuh internet untuk memeriksa kode.'); }
  };

  // ---------- Menu kru (FITUR-200 no. 17, 74, 82, 83): dibuka dari tombol status; mode live minta kode perangkat ----------
  const MIC_KEY = 'telepon:mic';
  function micConstraints() {
    let id = null; try { id = localStorage.getItem(MIC_KEY); } catch {}
    // Penghilang bising + penyetara volume bawaan browser (FITUR-200 no. 81).
    return { echoCancellation: true, noiseSuppression: true, autoGainControl: true, ...(id ? { deviceId: { ideal: id } } : {}) };
  }

  async function fillMics() {
    const sel = $('#mic-select');
    const devs = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) || [];
    const mics = devs.filter((d) => d.kind === 'audioinput');
    let cur = null; try { cur = localStorage.getItem(MIC_KEY); } catch {}
    sel.replaceChildren(new Option('Otomatis (gagang/headset bila terpasang)', ''),
      ...mics.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => new Option(d.label || `Mikrofon ${i + 1}`, d.deviceId, false, d.deviceId === cur)));
    // Gagang retro lewat jack 3,5 mm / USB-C muncul di sini sebagai mikrofon baru (no. 83). Label baru tampil setelah izin mikrofon.
  }
  $('#mic-select').onchange = (e) => { try { e.target.value ? localStorage.setItem(MIC_KEY, e.target.value) : localStorage.removeItem(MIC_KEY); } catch {} };

  // Uji mikrofon & gagang sebelum acara (no. 74): rekam 3 detik, tampilkan level, lalu putar.
  $('#mic-test').onclick = async () => {
    const msg = $('#mic-msg'), bar = $('#mic-level');
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() }); }
    catch (e) { msg.textContent = `Mikrofon gagal: ${e.name}. Cek kabel gagang atau izin mikrofon.`; return; }
    fillMics();
    const c = audioCtx(), src = c.createMediaStreamSource(stream), an = c.createAnalyser(), buf = new Uint8Array(1024);
    an.fftSize = 1024; src.connect(an);
    const rec = new MediaRecorder(stream, pickMime() ? { mimeType: pickMime() } : undefined), chunks = [];
    let peak = 0;
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const t = setInterval(() => {
      an.getByteTimeDomainData(buf); let sum = 0; for (const v of buf) sum += (v - 128) ** 2;
      const l = Math.min(1, Math.sqrt(sum / buf.length) / 50); peak = Math.max(peak, l); bar.style.width = `${l * 100}%`;
    }, 80);
    msg.textContent = `Bicara sekarang… (${stream.getAudioTracks()[0]?.label || 'mikrofon'})`;
    rec.start(); await sleep(3000); rec.stop(); await new Promise((r) => (rec.onstop = r));
    clearInterval(t); bar.style.width = '0'; src.disconnect(); stream.getTracks().forEach((x) => x.stop());
    msg.textContent = peak < 0.05 ? 'Suara hampir tidak terdengar. Dekatkan gagang atau pilih sumber suara lain.' : 'Mikrofon baik. Memutar hasil uji…';
    const a = new Audio(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })));
    a.onended = () => { if (peak >= 0.05) msg.textContent = 'Mikrofon baik.'; };
    a.play().catch(() => {});
  };

  // ---------- Gagang telepon asli: sakelar -> papan tombol USB -> tombol keyboard (logika di gagang.js) ----------
  const GAGANG_KEY = 'telepon:gagang';
  let gk = { mode: 'mati', tombol: 'Space', terbalik: false }, siap = false, belajar = false;
  let sakelar = window.TPS_GAGANG({});
  function pasangGagang(baru) {
    try { gk = { ...gk, ...JSON.parse(localStorage.getItem(GAGANG_KEY) || '{}') }; } catch {}
    if (ev?.is_sample && !baru && ['tahan', 'ketuk'].includes(params.get('gagang'))) gk.mode = params.get('gagang'); // mencoba dengan keyboard
    if (baru) { gk = { ...gk, ...baru }; try { localStorage.setItem(GAGANG_KEY, JSON.stringify(gk)); } catch {} }
    sakelar = window.TPS_GAGANG({ ...gk, angkat: gagangAngkat, tutup: gagangTutup });
    $('#gagang-mode').value = gk.mode; $('#gagang-terbalik').checked = gk.terbalik;
    statusGagang(); applyTexts();
  }
  function statusGagang() {
    document.body.dataset.gagang = gk.mode === 'mati' ? 'mati' : siap ? 'siap' : 'belum';
    $('#gagang-atur').hidden = $('#gagang-status').hidden = gk.mode === 'mati';
    $('#gagang-balik').hidden = gk.mode !== 'tahan'; $('#gagang-setel').hidden = gk.mode !== 'ketuk';
    $('#gagang-status').textContent = belajar ? 'Angkat gagang sekarang (atau tekan tombolnya)…' : `Tombol: ${gk.tombol} · Gagang sekarang: ${sakelar.terangkat ? 'terangkat' : 'di tempatnya'}`;
  }
  const layar = () => document.querySelector('[data-screen]:not([hidden])')?.dataset.screen;
  async function gagangAngkat() {
    statusGagang(); teksDiam();
    if ($('#list-dlg').open || ['loading', 'fail', 'off', 'setup'].includes(layar())) return;
    if (fase === 'simpan' && simpan) await simpan; // pesan sebelumnya disimpan sampai selesai dulu
    if (pending) await keep();
    if (!sakelar.terangkat || fase !== 'diam' || window.DK_SITUS?.tutup('telepon-pesan-suara')) return;
    player?.pause();
    if (layar() !== 'name') { $('#guest-name').value = ''; guestCode = null; setUntuk('pengantin'); suaraSaja = false; teksIzin(); }
    startCall(false, true);
  }
  function gagangTutup() {
    statusGagang(); teksDiam(); $('#taruh').hidden = true;
    if (fase === 'rekam') stopRec(); else if (fase === 'sambung') putus(); else if (layar() === 'error') show('idle');
  }
  // Gagang lupa ditutup setelah pesan tersimpan: nada sibuk ±10 detik seperti telepon rumah.
  async function ingatkanTaruh() {
    const my = session;
    for (let i = 0; i < 10 && sakelar.terangkat && my === session; i++) { await tone(425, 500, 0.12); await sleep(500); }
  }
  // Satu sentuhan kru: iPad baru mengizinkan bunyi, mikrofon, dan kamera sesudah layar disentuh.
  async function siapkan() {
    if (window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(' '));
    navigator.storage?.persist?.().catch(() => {});
    try { (await ambilAlir()).getTracks().forEach((t) => t.stop()); } catch { peringatan = 'mikrofon belum bisa dipakai'; }
    siap = true; statusGagang(); teksDiam(); refreshQueue();
  }
  const tombolGagang = (e) => {
    if (belajar) {
      if (e.type === 'keydown') { e.preventDefault(); belajar = false; if (e.code && e.code !== 'Escape') pasangGagang({ tombol: e.code }); else statusGagang(); }
      return;
    }
    // Huruf yang diketik di kolom isian bukan gagang (sakelar asli sebaiknya memakai tombol F).
    if (e.target.matches?.('input, textarea') && /^(Space|Key|Digit|Enter|Backspace)/.test(e.code)) return;
    if (sakelar[e.type === 'keydown' ? 'turun' : 'naik'](e)) { e.preventDefault(); e.stopPropagation(); }
  };
  addEventListener('keydown', tombolGagang, true); addEventListener('keyup', tombolGagang, true);
  $('#gagang-mode').onchange = (e) => pasangGagang({ mode: e.target.value });
  $('#gagang-terbalik').onchange = (e) => pasangGagang({ terbalik: e.target.checked });
  $('#gagang-tombol').onclick = () => { belajar = true; statusGagang(); };
  $('#gagang-setel').onclick = () => { sakelar.setel(false); statusGagang(); teksDiam(); };

  // Baterai & penyimpanan tablet (no. 82). getBattery: Chrome Android; iPad tidak memberi data baterai.
  let warnBattery = '';
  async function deviceStatus() {
    const parts = [];
    try {
      const b = await navigator.getBattery?.();
      if (b) {
        parts.push(`Baterai ${Math.round(b.level * 100)}%${b.charging ? ' (mengisi)' : ''}`);
        warnBattery = b.level < 0.2 && !b.charging ? `baterai ${Math.round(b.level * 100)}%` : '';
        b.onlevelchange = b.onchargingchange = () => { deviceStatus(); refreshQueue(); };
      }
    } catch {}
    try {
      const q = await navigator.storage?.estimate?.();
      if (q?.quota) parts.push(`Penyimpanan terpakai ${Math.round((q.usage / q.quota) * 100)}% (sisa ${Math.round((q.quota - q.usage) / 1e6)} MB)`);
    } catch {}
    $('#kru-device').textContent = parts.join(' · ') || 'Data baterai tidak tersedia di perangkat ini.';
  }
  deviceStatus();

  async function openKru() {
    // Tamu tidak boleh membuka menu kru: mode live minta kode perangkat yang sama dengan saat pasang.
    if (live && store.get('kode')) {
      const c = prompt('Kode perangkat (kru):');
      if ((c || '').trim().toLowerCase() !== store.get('kode')) return;
    }
    const list = (await allMessages()).sort((a, b) => b.created_at.localeCompare(a.created_at));
    $('#list').replaceChildren(...list.map((m) => {
      const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), t = document.createElement('span');
      b.className = 'key key-sm'; b.textContent = '▶'; b.setAttribute('aria-label', `Putar pesan ${m.guest_name || 'tanpa nama'}`);
      b.onclick = () => play(m, b);
      n.textContent = m.guest_name || 'Tanpa nama';
      t.textContent = `${fmt(m.duration)} · ${new Date(m.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} · ${m.status === 'done' ? 'terkirim' : !live || localOnly ? 'hanya di tablet (contoh)' : 'belum terkirim'}`;
      li.append(b, n, t); return li;
    }));
    $('#list-empty').hidden = list.length > 0;
    const mb = list.reduce((s, m) => s + (m.video && !m.video_dihapus ? m.ukuran || 0 : 0), 0) / 1e6;
    $('#list-format').textContent = `Format rekam di perangkat ini: ${pickMime(video) || 'bawaan browser'}${mb ? ` · video di tablet ${Math.round(mb)} MB` : ''}`;
    $('#reset-code').hidden = !live;
    fillMics(); deviceStatus();
    $('#list-dlg').showModal();
  }
  $('#queue-btn').onclick = openKru;
  $('#list-close').onclick = () => { player?.pause(); $('#list-dlg').close(); belajar = false; teksDiam(); };
  $('#reset-code').onclick = () => { if (confirm('Hapus kode perangkat di tablet ini lalu pasang ulang?')) { try { localStorage.removeItem(`telepon:${slug}:kode`); } catch {} location.reload(); } };

  // ---------- Mode kios (no. 17): layar penuh, layar tidak mati, keluar hanya dari menu kru ----------
  let kiosk = true, lock;
  const full = () => { if (kiosk && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); };
  const wake = async () => { try { if (kiosk && !document.hidden) lock = await navigator.wakeLock?.request('screen'); } catch {} };
  addEventListener('pointerdown', full);
  document.addEventListener('visibilitychange', wake); wake();
  addEventListener('contextmenu', (e) => { if (kiosk) e.preventDefault(); });
  $('#kiosk-off').onclick = () => { kiosk = false; lock?.release?.(); document.exitFullscreen?.().catch(() => {}); $('#kiosk-off').disabled = true; $('#kiosk-off').textContent = 'Mode kios mati (muat ulang untuk menyalakan)'; };

  // ---------- PWA (no. 18): bisa dipasang ke layar utama dan dibuka tanpa sinyal ----------
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // ---------- Pesan untuk siapa (no. 87) ----------
  let untuk = 'pengantin';
  function setUntuk(v) {
    untuk = v === 'orangtua' ? 'orangtua' : 'pengantin';
    document.querySelectorAll('[data-untuk]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.untuk === untuk)));
  }
  document.querySelectorAll('[data-untuk]').forEach((b) => (b.onclick = () => setUntuk(b.dataset.untuk)));

  // ---------- Bantuan suara untuk tamu lansia (no. 88): petunjuk dibacakan + ditulis besar ----------
  const HELP = {
    id: {
      idle: 'Sentuh layar ini atau angkat gagang telepon. Anda akan mendengar sapaan pengantin, lalu bunyi tuut. Setelah itu, bicaralah seperti menelepon.',
      consent: 'Pesan suara Anda akan disimpan untuk pengantin. Sentuh tombol Setuju untuk lanjut, atau Batal kalau tidak jadi.',
      izin: 'Kamera tablet ingin merekam wajah Anda untuk pengantin. Sentuh Setuju, rekam video. Kalau tidak mau, sentuh Suara saja.',
      name: 'Ketik nama Anda, lalu sentuh Mulai menelepon. Setelah bunyi tuut, sampaikan ucapan Anda.',
      review: 'Pesan Anda sudah terekam. Sentuh Kirim pesan. Kalau mau mengulang, sentuh Rekam ulang.',
    },
    en: {
      idle: 'Touch the screen or pick up the handset. You will hear the couple’s greeting, then a beep. After that, speak as if on a phone call.',
      consent: 'Your voice message will be kept for the couple. Touch I agree to continue, or Cancel.',
      izin: 'The tablet camera would like to record your face for the couple. Touch Agree, record video. If not, touch Voice only.',
      name: 'Type your name, then touch Start the call. After the beep, say your message.',
      review: 'Your message is recorded. Touch Send message. To try again, touch Record again.',
    },
  };
  $('#help').onclick = (e) => {
    e.stopPropagation(); // jangan ikut memulai panggilan di layar diam
    clearTimeout(idleTimer);
    const lang = window.TPS_LANG.get(), screen = document.querySelector('[data-screen]:not([hidden])')?.dataset.screen;
    const text = HELP[lang][screen] || HELP[lang].idle;
    $('#help-text').textContent = text; $('#help-text').hidden = false;
    if (window.speechSynthesis) {
      const u = new SpeechSynthesisUtterance(text); u.lang = lang === 'en' ? 'en-US' : 'id-ID'; u.rate = 0.85;
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    }
    idleTimer = setTimeout(() => (screen === 'review' ? keep() : show('idle')), 60e3);
  };

  // ---------- Nama telepon (no. 84): beberapa telepon dalam satu acara ----------
  $('#phone-name').value = store.get('telepon') || '';
  $('#phone-save').onclick = () => { store.set('telepon', $('#phone-name').value.trim().slice(0, 40)); $('#phone-save').textContent = 'Tersimpan'; setTimeout(() => ($('#phone-save').textContent = 'Simpan nama'), 1500); };

  // ---------- Cek kesiapan sebelum acara (A no. 22) ----------
  $('#health').onclick = async () => {
    const out = [], add = (ok, text) => out.push([ok, text]);
    add(navigator.onLine, navigator.onLine ? 'Internet tersambung' : 'Tidak ada internet: rekaman tetap disimpan, dikirim nanti');
    if (live && !localOnly) {
      const t0 = performance.now();
      const ok = await rpc('get_event', { p_slug: slug, p_code: null }).then(Boolean).catch(() => false);
      add(ok, ok ? `Server acara menjawab (${Math.round(performance.now() - t0)} ms)` : 'Server acara tidak menjawab');
      const up = await fetch(`${SB.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB.SUPABASE_ANON_KEY }, body: '{}' })
        .then((r) => r.status === 400).catch(() => false); // 400 = fungsi hidup & menolak permintaan kosong
      add(up, up ? 'Server unggah (r2-sign) siap' : 'Server unggah belum siap: pesan tertahan di tablet');
      add(!!store.get('kode'), store.get('kode') ? 'Kode perangkat terpasang' : 'Kode perangkat belum dipasang');
    } else add(true, 'Mode contoh: pesan hanya disimpan di tablet');
    const wait = (await allMessages().catch(() => [])).filter((m) => m.status !== 'done' && live && !localOnly).length;
    add(!wait, wait ? `${wait} pesan belum terkirim` : 'Tidak ada pesan tertahan');
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() });
      add(true, `Mikrofon: ${st.getAudioTracks()[0]?.label || 'siap'}`); st.getTracks().forEach((x) => x.stop());
    } catch (e) { add(false, `Mikrofon belum bisa dipakai (${e.name})`); }
    if (video) {
      try { const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } }); add(true, `Kamera: ${st.getVideoTracks()[0]?.label || 'siap'}`); st.getTracks().forEach((x) => x.stop()); }
      catch (e) { add(false, `Kamera belum bisa dipakai (${e.name}): tamu hanya direkam suaranya`); }
      const q = await navigator.storage?.estimate?.().catch(() => null), muat = q ? Math.floor((q.quota - q.usage) / 16e6) : 0;
      if (q) add(muat >= 200, `Ruang tablet cukup untuk sekitar ${muat} video 1 menit`);
    }
    if (gk.mode !== 'mati') add(siap, siap ? `Gagang siap (tombol ${gk.tombol})` : 'Gagang belum dinyalakan: tutup menu ini, lalu sentuh layar sekali');
    add('wakeLock' in navigator, 'wakeLock' in navigator ? 'Layar bisa dijaga tetap menyala' : 'Layar bisa mati sendiri: matikan kunci otomatis di pengaturan tablet');
    add(!!document.fullscreenEnabled, document.fullscreenEnabled ? 'Layar penuh tersedia' : 'Layar penuh tidak tersedia: pasang ke layar utama (PWA)');
    await deviceStatus();
    add(!warnBattery, warnBattery ? `Baterai lemah (${warnBattery}): colok charger` : 'Baterai cukup atau sedang mengisi');
    $('#checks').replaceChildren(...out.map(([ok, t]) => Object.assign(document.createElement('li'), { textContent: t, title: ok ? 'baik' : 'perlu dicek' })));
    [...$('#checks').children].forEach((li, i) => (li.dataset.ok = out[i][0] ? '✓' : '✗'));
  };

  refreshQueue();
  loadEvent();
})();
