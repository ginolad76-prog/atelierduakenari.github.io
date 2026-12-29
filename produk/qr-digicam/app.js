// QR Digicam: kamera bernuansa kamera sekali pakai di HP tamu. Foto disimpan di HP (kirim.js) lalu diunggah ke R2.
// Alamat QR meja: ?e=<slug acara>&k=<kode perangkat acara>. Tanpa Supabase di config.js = mode contoh (hanya di HP).
// Mode MOCKUP (tanpa kamera, tanpa menyimpan apa pun): tambah &uji=1. Opsional &layar=kamera|album untuk langsung ke layar itu.
(() => {
  const $ = (s) => document.querySelector(s);
  const q = new URLSearchParams(location.search);
  const slug = (q.get('e') || location.hash.slice(1) || (window.DK_EVENTS ? 'contoh-pixel' : '')).toLowerCase();
  const TEST = q.get('uji') === '1';
  const MAX_EDGE = 1600; // hemat kuota tamu
  // Mode mockup tidak menyimpan apa-apa, jadi tiap layar mockup mulai dari awal.
  const store = TEST ? { getItem: () => null, setItem() {} } : localStorage;
  const get = (k) => { try { return store.getItem(`digicam:${slug}:${k}`); } catch { return null; } };
  const set = (k, v) => { try { store.setItem(`digicam:${slug}:${k}`, v); } catch {} };

  const code = (q.get('k') || '').trim();
  const meja = (q.get('meja') || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40); // label meja dari QR, mis. &meja=7
  const CFG = window.UNDANGAN_CONFIG || {};
  const LIVE = !TEST && !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
  const Rol = window.DigicamRol;

  let ev, shots, used = 0, facing = 'environment', stream = null, busy = false, framed = true;
  const album = []; // object URL jepretan di HP ini, urut terbaru dulu (mode mockup: hanya di memori)
  // Sesi tamu: acak per HP per acara. Server hanya menyimpan hash-nya; dipakai untuk jatah & minta hapus.
  let sesi = get('sesi');
  if (!sesi) { sesi = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); set('sesi', sesi); }
  const show = (id) => {
    document.querySelectorAll('.screen').forEach((s) => (s.hidden = s.id !== id));
    document.body.classList.toggle('is-dark', $('#' + id).classList.contains('dark'));
    if (TEST) $('#contoh-pick-wrap').hidden = id !== 'consent'; // pilihan contoh hanya di layar pertama
  };

  // ---------- Cap tanggal 7-segmen ('27 02 14) ----------
  const stampText = (d) => `'${String(d.getFullYear()).slice(2)} ${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getDate()).padStart(2, '0')}`;
  console.assert(stampText(new Date(2027, 1, 14)) === "'27 02 14", 'format cap tanggal');

  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  function drawStamp(ctx, text, right, bottom, h) {
    const w = h * 0.56, t = h * 0.13, gap = h * 0.22, half = h / 2, len = half - 1.5 * t;
    const rects = { a: [t, 0, w - 2 * t, t], b: [w - t, t, t, len], c: [w - t, half + t / 2, t, len], d: [t, h - t, w - 2 * t, t], e: [0, half + t / 2, t, len], f: [0, t, t, len], g: [t, half - t / 2, w - 2 * t, t] };
    const adv = (ch) => (ch === ' ' ? w * 0.6 : ch === "'" ? t * 2.2 : w + gap);
    let x = right - [...text].reduce((s, ch) => s + adv(ch), 0) + h * 0.1;
    ctx.save();
    ctx.fillStyle = '#ff9a2a';
    ctx.shadowColor = 'rgba(255,110,0,.85)';
    ctx.shadowBlur = h * 0.35;
    for (const ch of text) {
      ctx.setTransform(1, 0, -0.12, 1, x + h * 0.12, bottom - h); // miring sedikit seperti cap kamera asli
      if (ch === "'") ctx.fillRect(0, 0, t, h * 0.3);
      else for (const s of SEG[ch] || '') ctx.fillRect(...rects[s]);
      x += adv(ch);
    }
    ctx.restore();
  }

  // ---------- Efek kamera sekali pakai: pilihan film (hangat, hitam-putih, pudar), grain, vinyet, kadang bocor cahaya ----------
  // sat = kejenuhan warna, warm = kekuatan hangat/hijau, lift = hitam diangkat, k = putih ditekan, leak = peluang bocor cahaya
  const FILM = {
    hangat: { nama: 'Hangat', sat: 0.9, warm: 1, lift: 14, k: 0.9, leak: 0.35, css: 'sepia(.22) saturate(.9) contrast(1.06) brightness(1.02)' },
    'hitam-putih': { nama: 'Hitam-putih', sat: 0, warm: 0, lift: 10, k: 0.92, leak: 0, css: 'grayscale(1) contrast(1.15)' },
    pudar: { nama: 'Pudar', sat: 0.6, warm: 0.6, lift: 38, k: 0.78, leak: 0.2, css: 'sepia(.15) saturate(.6) contrast(.85) brightness(1.08)' },
  };
  let film = 'hangat';
  function filmLook(ctx, W, H) {
    const F = FILM[film];
    const img = ctx.getImageData(0, 0, W, H), p = img.data, cx = W / 2, cy = H / 2, r2 = cx * cx + cy * cy;
    for (let y = 0, i = 0; y < H; y++) {
      const dy = (y - cy) * (y - cy);
      for (let x = 0; x < W; x++, i += 4) {
        let r = p[i], g = p[i + 1], b = p[i + 2];
        const l = 0.299 * r + 0.587 * g + 0.114 * b, t = l / 255;
        r = l + (r - l) * F.sat; g = l + (g - l) * F.sat; b = l + (b - l) * F.sat;
        r += F.warm * (18 * t - 4); g += F.warm * (6 - 2 * t); b += F.warm * (4 - 22 * t); // terang = hangat, gelap = sedikit hijau-biru
        const v = 1 - 0.38 * (((x - cx) * (x - cx) + dy) / r2);                 // vinyet lensa plastik
        const n = (Math.random() - 0.5) * 34;                                    // grain film
        p[i] = F.lift + (r * v + n) * F.k;   // hitam sedikit terangkat, putih sedikit ditekan
        p[i + 1] = F.lift + (g * v + n) * F.k;
        p[i + 2] = F.lift - 2 + (b * v + n) * F.k;
      }
    }
    ctx.putImageData(img, 0, 0);
    if (Math.random() < F.leak) { // bocor cahaya oranye di salah satu tepi, acak seperti film asli
      const left = Math.random() < 0.5, g = ctx.createLinearGradient(left ? 0 : W, 0, left ? W * 0.35 : W * 0.65, 0);
      g.addColorStop(0, 'rgba(255,120,40,.55)'); g.addColorStop(1, 'rgba(255,120,40,0)');
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
    }
  }

  // ---------- Jepret ----------
  let testScene;
  function source() {
    const v = $('#video');
    return TEST ? [testScene, testScene.width, testScene.height] : [v, v.videoWidth, v.videoHeight];
  }

  function render(withFrame, when) {
    const [src, sw, sh] = source();
    if (!sw) throw new Error('Kamera belum siap');
    // potong tengah 3:4 tegak, sama seperti yang terlihat di layar
    let cw = sw, ch = sw * 4 / 3;
    if (ch > sh) { ch = sh; cw = sh * 3 / 4; }
    const scale = Math.min(1, MAX_EDGE / ch), W = Math.round(cw * scale), H = Math.round(ch * scale);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, W, H);
    filmLook(ctx, W, H);
    drawStamp(ctx, stampText(when), W - W * 0.05, H - H * 0.045, H * 0.035);
    if (!withFrame) return c;

    // Bingkai acara: tepi warna kartu tema + nama di bawah
    const pad = Math.round(W * 0.05), foot = Math.round(W * 0.17);
    const f = document.createElement('canvas'); f.width = W + pad * 2; f.height = H + pad + foot;
    const fx = f.getContext('2d'), th = getComputedStyle(document.body);
    fx.fillStyle = th.getPropertyValue('--card').trim() || '#fffaf2';
    fx.fillRect(0, 0, f.width, f.height);
    fx.drawImage(c, pad, pad);
    fx.fillStyle = '#2a241f';
    fx.textAlign = 'center';
    fx.font = `${Math.round(foot * 0.36)}px ${th.getPropertyValue('--font-display')}`;
    fx.fillText(eventTitle(), f.width / 2, H + pad + foot * 0.52);
    fx.font = `${Math.round(foot * 0.17)}px ${th.getPropertyValue('--font-body')}`;
    fx.globalAlpha = 0.65;
    fx.fillText(eventDate(), f.width / 2, H + pad + foot * 0.8);
    // ornamen kecil sesuai motif undangan, warna aksen tema
    fx.globalAlpha = 1; fx.fillStyle = th.getPropertyValue('--accent').trim() || '#5E1C26';
    const motif = document.documentElement.dataset.motif, cy = H + pad + foot * 0.16, u = Math.max(4, Math.round(W * 0.008));
    if (motif === 'pixel') for (let i = -2; i <= 2; i++) fx.fillRect(f.width / 2 + i * u * 2.5 - u / 2, cy - u / 2, u, u);
    else if (motif === 'jawa') { fx.translate(f.width / 2, cy); fx.rotate(Math.PI / 4); fx.fillRect(-u, -u, u * 2, u * 2); fx.setTransform(1, 0, 0, 1, 0, 0); }
    else fx.fillRect(f.width / 2 - u * 6, cy, u * 12, Math.max(1, u / 3));
    return f;
  }

  async function snap() {
    if (busy || used >= shots) return;
    busy = true;
    const selfie = facing === 'user' && !TEST;
    try {
      if (selfie) { $('#flash').hidden = false; await new Promise((r) => setTimeout(r, 180)); } // flash layar menerangi wajah
      window.DK_BUNYI?.main('jepret'); // shutter sound + 20 ms buzz (muted with the speaker button)
      const canvas = render(framed, new Date());
      $('#flash').hidden = true;
      // kedip hitam seperti rana menutup
      const bl = $('#blink'); bl.hidden = true; void bl.offsetWidth; bl.hidden = false; setTimeout(() => (bl.hidden = true), 220);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
      const misi = $('#misi').hidden ? '' : misiList[misiIdx];
      if (!TEST) await Rol.tambah({ slug, code, sesi, blob, meja, misi }); // tersimpan di HP dulu, unggah menyusul
      if (!TEST) window.DK_TAMU?.catat(slug, { dc: code, foto: album.length + 1 });
      const url = URL.createObjectURL(blob);
      album.unshift(url);
      used = Math.max(used + 1, album.length);
      updateCounter();
      renderStrip();
      // hasil muncul sebentar di layar ("dicuci"), lalu kembali ke kamera
      $('#review').src = url; $('#review').hidden = false;
      setTimeout(() => ($('#review').hidden = true), 1100);
      const left = shots - used;
      $('#status').textContent = left ? `Tersimpan. Sisa ${left} jepretan.` : 'Rol film habis. Terima kasih sudah memotret!';
    } catch (e) {
      $('#flash').hidden = true;
      $('#status').textContent = 'Gagal menjepret. Coba lagi.';
      console.error(e);
    } finally { busy = false; }
  }

  function updateCounter() {
    if ($('#counter').textContent !== `${used} / ${shots}` && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      $('#counter').parentElement.animate([{ transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.3,1.6,.5,1)' });
    $('#counter').textContent = `${used} / ${shots}`;
    $('#counter').parentElement.classList.toggle('low', shots - used <= 3);
    $('#shutter').disabled = used >= shots;
    if (used >= shots) $('#status').textContent = 'Rol film habis. Terima kasih sudah memotret!';
    $('#ajak-cam').hidden = used < shots || ev?.kredit === false;
  }

  function renderStrip() {
    $('#strip-items').innerHTML = album.length
      ? album.slice(0, 8).map((u) => `<img src="${u}" alt="">`).join('')
      : '<span class="strip-empty">Rol film masih kosong</span>';
  }

  function openAlbum() {
    const n = album.length;
    $('#album-sub').textContent = `${n} dari ${shots} jepretan · tersimpan di HP ini`;
    $('#delete-mine').hidden = n === 0 || TEST;
    // urut seperti lembar kontak: jepretan pertama di kiri atas, nomor ala tepi film
    $('#album-grid').innerHTML = album.slice().reverse().map((u, i) =>
      `<button data-src="${u}" aria-label="Buka jepretan ${i + 1}"><img src="${u}" alt=""><span>${String(i + 1).padStart(2, '0')}A ▸</span></button>`).join('');
    $('#album-empty').hidden = n > 0;
    show('album');
  }

  // ---------- Polaroid untuk disimpan / dibagikan ----------
  // Jepretan polos (tepat 3:4) diberi tepi kartu + nama acara; jepretan berbingkai sudah punya tepi, cukup pita bawah.
  // Tanda kecil kenari.dkandco.id ikut tercetak kecuali acara memilih tanpa kredit.
  async function polaroid(src) {
    const img = new Image(); img.src = src; await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, polos = Math.abs(w / h - 0.75) < 0.01;
    const kredit = ev.kredit !== false;
    if (!polos && !kredit) return (await fetch(src)).blob(); // sudah berbingkai, tanpa tanda: kirim apa adanya
    const th = getComputedStyle(document.body), pad = polos ? Math.round(w * 0.05) : 0;
    const foot = Math.round(w * (polos ? 0.2 : 0.06));
    const c = document.createElement('canvas'); c.width = w + pad * 2; c.height = h + pad + foot;
    const x = c.getContext('2d');
    x.fillStyle = th.getPropertyValue('--card').trim() || '#fffaf2'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, pad, pad);
    x.textAlign = 'center'; x.fillStyle = '#2a241f';
    if (polos) {
      x.font = `${Math.round(foot * 0.28)}px ${th.getPropertyValue('--font-display')}`;
      x.fillText(eventTitle(), c.width / 2, h + pad + foot * 0.42, c.width - pad * 4);
      x.globalAlpha = 0.65; x.font = `${Math.round(foot * 0.13)}px ${th.getPropertyValue('--font-body')}`;
      x.fillText(eventDate(), c.width / 2, h + pad + foot * 0.64);
    }
    if (kredit) {
      x.globalAlpha = 0.5; x.font = `${Math.max(11, Math.round(w * 0.022))}px ${th.getPropertyValue('--font-body')}`;
      x.fillText('kenari.dkandco.id', c.width / 2, c.height - foot * (polos ? 0.12 : 0.36));
    }
    return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
  }
  async function bagikan() {
    const btn = $('#lb-share'), st = $('#lb-status'), label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Mencetak polaroid…'; st.textContent = '';
    try {
      const blob = await polaroid($('#lightbox-img').src);
      const nama = `polaroid-${slug || 'acara'}-${Date.now().toString(36)}.jpg`;
      const file = new File([blob], nama, { type: 'image/jpeg' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: eventTitle() }); // menu HP: Simpan gambar, WhatsApp, Instagram Story
        st.textContent = 'Terkirim. Terima kasih sudah berbagi.';
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama;
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        st.textContent = 'Polaroid tersimpan di folder unduhan.';
      }
    } catch (e) {
      if (e?.name !== 'AbortError') st.textContent = 'Belum bisa menyimpan. Tekan lama fotonya, lalu pilih Simpan.';
    } finally { btn.disabled = false; btn.textContent = label; }
  }

  // ---------- Kamera ----------
  const inApp = /Instagram|FBAN|FBAV|FB_IAB|WhatsApp|Line\/|TikTok|musical_ly|Snapchat/i.test(navigator.userAgent);
  const android = /Android/i.test(navigator.userAgent);

  function makeTestScene() { // adegan pesta berwarna supaya efek film terlihat tanpa kamera
    const c = document.createElement('canvas'); c.width = 1200; c.height = 1600;
    const t = c.getContext('2d'), g = t.createLinearGradient(0, 0, 0, 1600);
    g.addColorStop(0, '#1d3b6e'); g.addColorStop(1, '#3a8f6a'); t.fillStyle = g; t.fillRect(0, 0, 1200, 1600);
    for (let i = 0; i < 60; i++) { t.globalAlpha = 0.55; t.fillStyle = `hsl(${i * 37 % 360} 85% 60%)`; t.beginPath(); t.arc((i * 211) % 1200, (i * 157) % 1000, 30 + (i * 13) % 90, 0, 7); t.fill(); }
    t.globalAlpha = 1; t.fillStyle = '#fff'; t.font = 'bold 120px sans-serif'; t.textAlign = 'center'; t.fillText('CONTOH', 600, 1350);
    return c;
  }

  async function startCamera() {
    if (TEST) {
      testScene ||= makeTestScene();
      const v = $('#video'); v.poster = testScene.toDataURL('image/jpeg', 0.8); v.removeAttribute('autoplay');
      return;
    }
    stream?.getTracks().forEach((t) => t.stop());
    if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('no-api'), { name: 'NoApi' });
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    if (window.DK_SITUS?.tutup('qr-digicam')) { stream.getTracks().forEach((t) => t.stop()); return; } // ditutup selagi izin kamera ditunggu
    const v = $('#video');
    v.srcObject = stream;
    v.classList.toggle('mirror', facing === 'user');
    $('#flash-tag').hidden = facing !== 'user';
    await v.play().catch(() => {});
  }

  function blocked(err) {
    const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
    $('#blocked-why').textContent = inApp || err?.name === 'NoApi'
      ? 'Aplikasi WhatsApp/Instagram sering memblokir kamera. Buka link ini di Chrome atau Safari.'
      : denied ? 'Izin kamera ditolak.' : 'Kamera sedang dipakai aplikasi lain atau tidak ditemukan.';
    const steps = inApp || err?.name === 'NoApi'
      ? ['Ketuk tombol ⋮ atau ⋯ di pojok kanan atas.', android ? 'Pilih "Buka di Chrome".' : 'Pilih "Buka di Safari" / "Open in browser".', 'Kalau tidak ada, ketuk "Salin link" lalu tempel di Chrome/Safari.']
      : denied ? ['Ketuk ikon gembok/"aA" di sebelah alamat web.', 'Izinkan Kamera.', 'Ketuk "Coba lagi".'] : ['Tutup aplikasi kamera lain.', 'Ketuk "Coba lagi".'];
    $('#blocked-steps').innerHTML = steps.map((s) => `<li>${s}</li>`).join('');
    if (android && inApp) {
      $('#open-chrome').href = `intent://${location.host}${location.pathname}${location.search}#Intent;scheme=${location.protocol.slice(0, -1)};package=com.android.chrome;end`;
      $('#open-chrome').hidden = false;
    }
    show('blocked');
  }

  async function openCamera() {
    try { await startCamera(); show('cam'); updateCounter(); }
    catch (e) { console.warn(e); blocked(e); }
  }

  // ---------- Acara & tema ----------
  const eventTitle = () => (ev.names || []).join(' & ') || ev.label || 'Acara';
  const eventDate = () => ev.date ? new Date(ev.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ev.timezone || undefined }) : '';

  // Satu acara = satu tema (KONVENSI): events.config.theme lewat produk/bersama/tema.js, sama di semua layanan.
  // motif = gaya undangan acara ini (pixel, jawa, minimal, ...) untuk ornamen kecil di CSS ([data-motif]).
  const U = '../undangan-digital/';
  async function applyTheme() {
    const t = window.DK_TEMA.terapkan({ motif: ev.style, ...(ev.theme || {}) });
    // Teks di atas warna aksen: gelap atau terang, mana yang terbaca.
    const n = parseInt((t.accent.length === 4 ? t.accent.replace(/\w/g, (c) => c + c) : t.accent).slice(1, 7), 16);
    const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    document.documentElement.style.setProperty('--on-accent', lum > 0.6 ? '#1b1a19' : '#ffffff');
    const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = t.bg;
    await Promise.race([document.fonts?.ready, new Promise((r) => setTimeout(r, 2500))]);
  }

  // Paket (KONVENSI): kamera aktif hanya bila acara membeli qr-digicam; slideshow TV hanya untuk 'album-tv'.
  // Acara CONTOH belum punya events.config.paket, jadi dianggap 'album-tv' supaya semua fitur bisa dicoba.
  const paket = () => ev.paket?.['qr-digicam']?.pilihan || (ev.is_sample ? 'album-tv' : null);

  function setFilm(id) {
    film = FILM[id] ? id : 'hangat'; set('film', film);
    $('#video').style.filter = FILM[film].css;
    document.querySelectorAll('#films button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.film === film));
  }

  // Foto misi: tantangan kecil supaya tamu memotret momen yang beragam. Daftar per acara di config.digicam.misi.
  const MISI = ['Foto bersama mempelai', 'Senyum terlebar di meja kalian', 'Detail dekorasi favorit', 'Foto keluarga besar',
    'Momen tertawa bersama', 'Sepatu terbaik malam ini', 'Foto dengan orang yang baru dikenal', 'Hidangan favorit'];
  let misiList = MISI, misiIdx = 0;
  function setMisi(i) { misiIdx = (i + misiList.length) % misiList.length; $('#misi-teks').textContent = misiList[misiIdx]; set('misi', misiIdx); }

  function setFramed(on) { framed = on; $('#frame-btn').setAttribute('aria-pressed', on); }

  function gagal(judul, ket, ulang) { window.DK_GAGAL($('#gagal'), { gambar: '../../website/assets/img/lay-digicam.webp', rumah: true, judul, ket, ulang }); show('error'); }

  async function init() {
    try {
      if (!/^[a-z0-9-]{3,60}$/.test(slug)) throw new Error('slug');
      if (LIVE) { // acara sungguhan: dari Supabase (fungsi get_event milik Undangan Digital)
        if (code.length < 6) throw new Error('kode');
        const r = await fetch(`${CFG.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/get_event`, { method: 'POST',
          headers: { ...CFG.SKEMA, apikey: CFG.SUPABASE_ANON_KEY, Authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_slug: slug, p_code: null }) });
        if (r.status >= 500) throw new TypeError('putus');
        ev = r.ok ? await r.json() : null;
        if (!ev) throw new Error('404');
      }
      // Mode contoh: data acara dari undangan-digital/events (satu sumber acara).
      if (!ev) ev = window.DK_EVENTS?.[slug];
      if (!ev) {
        const r = await fetch(`${U}events/${slug}.json`, { cache: 'no-store' });
        if (!r.ok) throw new Error('404');
        ev = await r.json();
      }
    } catch (e) {
      if (e instanceof TypeError) gagal('Kameranya belum terbuka', 'Sambungannya sedang putus. Periksa internet, lalu ketuk Coba lagi.', true);
      else if (e.message === 'kode') gagal('QR-nya tidak lengkap', 'Pindai lagi QR yang ada di meja.');
      else gagal('QR tidak dikenali', 'Minta kru memeriksa QR di meja.');
      return;
    }

    await applyTheme();
    if (!['album', 'album-tv'].includes(paket())) {
      return gagal('Kamera acara belum aktif', 'Layanan kamera belum termasuk paket acara ini. Tanyakan ke panitia acara.');
    }
    if (TEST) { // mockup: pilih contoh acara untuk melihat kamera mengikuti tema tiap undangan
      const pick = $('#contoh-pick');
      pick.value = slug;
      pick.onchange = () => {
        if (q.get('e')) { const u = new URL(location.href); u.searchParams.set('e', pick.value); location.replace(u); }
        else { location.hash = pick.value; location.reload(); }
      };
    }
    shots = Math.max(1, Math.min(99, ev.digicam?.shots || 24));
    if (!TEST) { // rol film di HP ini (bertahan walau halaman ditutup) + antrean unggah
      for (const r of (await Rol.foto(slug)).reverse()) album.push(URL.createObjectURL(r.blob));
      used = album.length;
      Rol.dengar(renderQueue);
      Rol.mulai({ slug, url: LIVE ? CFG.SUPABASE_URL : '', key: CFG.SUPABASE_ANON_KEY,
        onJatah: (h) => { if (h?.used > used) { used = h.used; updateCounter(); } } });
      renderStrip();
    }
    if (!TEST && window.DK_TAMU) { // pintu ke halaman Kenangan saya; kode kamera diingat untuk pintu lain
      if (LIVE) window.DK_TAMU.catat(slug, { dc: code });
      $('#ke-kenangan').href = window.DK_TAMU.halaman(slug); $('#ke-kenangan').hidden = false;
    }
    if (ev.paket?.['buku-tamu-digital'] && !TEST) { // sambung ke buku tamu acara yang sama
      $('#ke-ucapan').href = `../buku-tamu-digital/tulis/?e=${encodeURIComponent(slug)}`; $('#ke-ucapan').hidden = false;
    }
    if (ev.kredit === false) document.querySelectorAll('.brand, .brand-link').forEach((b) => (b.hidden = true)); // paket premium tanpa kredit
    setFramed(ev.digicam?.frame !== false);
    setFilm(get('film') || ev.digicam?.film || 'hangat');
    const mm = Array.isArray(ev.digicam?.misi) ? ev.digicam.misi.filter((x) => typeof x === 'string' && x.trim()).slice(0, 30) : null;
    if (ev.digicam?.misi === false) $('#misi').hidden = true; else { if (mm?.length) misiList = mm; setMisi(+(get('misi') || 0)); }
    $('#contoh').hidden = !ev.is_sample || TEST;
    $('#ev-names').textContent = $('#svg-names').textContent = $('#ev-mini').textContent = eventTitle();
    const sn = $('#svg-names'); // nama panjang dipadatkan supaya tidak menabrak lensa
    const fit = () => { if (sn.getComputedTextLength() > 124) { sn.setAttribute('textLength', 124); sn.setAttribute('lengthAdjust', 'spacingAndGlyphs'); } };
    fit(); document.fonts?.ready.then(fit);
    $('#ev-date').textContent = ['Kamera acara', eventDate()].filter(Boolean).join(' · ');
    $('#ev-shots').textContent = $('#svg-shots').textContent = shots;
    $('#inapp-hint').hidden = !inApp;
    document.title = `Kamera · ${eventTitle()}`;

    const sc = document.createElement('canvas');
    sc.width = 220; sc.height = 40;
    drawStamp(sc.getContext('2d'), stampText(new Date()), 214, 34, 26);
    $('#stamp-preview').src = sc.toDataURL();

    const layar = TEST ? q.get('layar') : null;
    if (layar === 'kamera' || layar === 'album') {
      await openCamera();
      for (let i = 0; i < (layar === 'album' ? 5 : 3); i++) { setFramed(i % 2 === 0); await snap(); }
      setFramed(true);
      $('#review').hidden = true;
      $('#status').textContent = 'Arahkan kamera, lalu tekan tombol bulat.';
      if (layar === 'album') openAlbum();
    } else if (get('ok') === '1') openCamera();
    else show('consent');
  }

  $('#agree').onclick = () => { set('ok', '1'); openCamera(); };
  $('#ask-delete').onclick = (e) => { e.preventDefault(); $('#delete-info').hidden = false; };
  $('#delete-mine').onclick = () => { $('#delete-confirm').hidden = false; $('#delete-yes').focus(); };
  $('#delete-no').onclick = () => ($('#delete-confirm').hidden = true);
  $('#delete-yes').onclick = async () => {
    const out = $('#delete-result');
    if (!LIVE) { out.textContent = 'Mode contoh: tidak ada foto yang terkirim, jadi tidak ada yang perlu dihapus.'; return; }
    if (!navigator.onLine) { out.textContent = 'Butuh sinyal. Coba lagi saat HP terhubung internet.'; return; }
    $('#delete-yes').disabled = true;
    try {
      const n = await Rol.rpc('digicam_minta_hapus', { p_slug: slug, p_code: code, p_session: sesi });
      out.textContent = `Beres. ${n} foto kalian sudah hilang dari album & TV, dan akan dihapus permanen oleh panitia.`;
    } catch { out.textContent = 'Gagal mengirim permintaan. Coba lagi sebentar lagi.'; }
    finally { $('#delete-yes').disabled = false; }
  };

  // Status kiriman yang selalu terlihat (KONVENSI: tampilkan status antrean dengan jelas).
  function renderQueue(st) {
    const el = $('#queue');
    if (!st.live) { el.textContent = 'Mode contoh: foto hanya disimpan di HP ini.'; el.dataset.state = 'contoh'; return; }
    if (st.menunggu && !st.online) { el.textContent = `Tidak ada sinyal · ${st.menunggu} foto aman di HP, dikirim otomatis nanti`; el.dataset.state = 'offline'; }
    else if (st.menunggu && st.galat) { el.textContent = `${st.menunggu} foto aman di HP · album acara belum siap menerima, dicoba lagi otomatis`; el.dataset.state = 'offline'; }
    else if (st.menunggu) { el.textContent = `Mengirim ${st.menunggu} foto ke album acara…`; el.dataset.state = 'kirim'; }
    else if (st.terkirim) { el.textContent = `✓ ${st.terkirim} foto sudah masuk album acara`; el.dataset.state = 'ok'; }
    else { el.textContent = st.online ? '' : 'Tidak ada sinyal. Foto tetap bisa diambil.'; el.dataset.state = st.online ? '' : 'offline'; }
    if (st.ditolak) el.textContent += ` · ${st.ditolak} foto tidak diterima album`;
  }
  $('#shutter').onclick = snap;
  document.querySelectorAll('#films button').forEach((b) => (b.onclick = () => { setFilm(b.dataset.film); $('#status').textContent = `Film: ${FILM[film].nama}`; }));
  $('#misi').onclick = () => setMisi(misiIdx + 1);
  $('#frame-btn').onclick = () => { setFramed(!framed); $('#status').textContent = framed ? 'Bingkai acara: nyala' : 'Bingkai acara: mati'; };
  document.addEventListener('keydown', (e) => { if (!$('#cam').hidden && (e.key === ' ' || e.key === 'Enter') && document.activeElement === document.body) { e.preventDefault(); snap(); } });
  $('#flip').onclick = async () => { facing = facing === 'user' ? 'environment' : 'user'; try { await startCamera(); } catch (e) { blocked(e); } };
  $('#strip').onclick = openAlbum;
  $('#album-close').onclick = () => show('cam');
  $('#album-grid').onclick = (e) => {
    const b = e.target.closest('button[data-src]'); if (!b) return;
    $('#lightbox-img').src = b.dataset.src; $('#lightbox').hidden = false; $('#lightbox-close').focus();
  };
  $('#lightbox-close').onclick = () => { $('#lightbox').hidden = true; $('#lb-status').textContent = ''; };
  $('#lb-share').onclick = bagikan;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#lightbox').hidden) $('#lightbox-close').click(); });
  $('#retry').onclick = openCamera;
  $('#copy-link').onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); $('#copy-link').textContent = 'Link tersalin ✓'; }
    catch { prompt('Salin link ini:', location.href); }
  };
  document.addEventListener('visibilitychange', () => { // kamera dimatikan saat tab disembunyikan, hemat baterai
    if (TEST || $('#cam').hidden) return;
    if (document.hidden) { stream?.getTracks().forEach((t) => t.stop()); stream = null; } else if (!window.DK_SITUS?.tutup('qr-digicam')) startCamera().catch(blocked);
  });

  init();
})();
