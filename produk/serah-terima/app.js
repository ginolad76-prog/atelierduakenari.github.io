// Serah Terima Kenangan. Alamat: ?d=<token>. Satu ekosistem dengan produk lain:
// config.js, data acara, dan gaya tema diambil dari undangan-digital/.
// Mode CONTOH bila config kosong: ?d=<slug acara contoh> (mis. contoh-gebyok-asri), acara dari undangan-digital/events/<slug>.json,
// daftar file dari contoh/<slug>.json.
(() => {
  const U = '../undangan-digital/';
  const C = window.UNDANGAN_CONFIG || {};
  const LIVE = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY);
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const token = params.get('d') || (LIVE ? '' : 'contoh-gebyok-asri');
  // Link contoh (contoh-<gaya>) selalu memakai data contoh, juga setelah Supabase tersambung. Link pengantin = token acak 36 huruf.
  const DEMO = !LIVE || /^contoh-[a-z0-9-]+$/.test(token);
  const PAGE = 24;
  let demo, data, photos = [], shown = 0, lbIndex = 0, pinNow = null;

  const show = (el, on = true) => { el.hidden = !on; };
  const kurangiGerak = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // HP murah / Hemat Data: hiasan tetap tampil, tanpa goyang & mekar
  if ((navigator.deviceMemory && navigator.deviceMemory <= 2) || navigator.connection?.saveData) document.documentElement.classList.add('ringan');
  function fail(judul, ket, ulang) { window.DK_GAGAL($('#state'), { gambar: '../../website/assets/img/lay-serah.webp', taman: true, judul, ket, ulang, wa: 'Halo Dua Kenari, tautan kenangan kami tidak bisa dibuka.' }); show($('#state')); }

  // ---------- data ----------
  async function rpc(name, args) {
    const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { ...C.SKEMA, apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error('rpc');
    return r.json();
  }
  async function getCover() {
    if (!DEMO) return rpc('delivery_cover', { p_token: token });
    const get = (url) => fetch(url, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const [ev, files] = await Promise.all([get(`${U}events/${token}.json`), get(`contoh/${token}.json`)]);
    if (!ev || !files) return null;
    const event = { label: ev.label, names: ev.names, date: ev.date, timezone: ev.timezone, tz_label: ev.tz_label, theme: ev.theme || {}, style: ev.style, paket: files.paket || ev.paket, kredit: ev.kredit };
    demo = { pin: files.pin, data: { event, manifest: files.manifest, drive_url: files.drive_url, status: 'ready', purge_after: files.purge_after } };
    return { label: ev.label, names: ev.names, theme: event.theme, style: ev.style, kredit: ev.kredit };
  }
  async function unlock(pin) {
    if (!DEMO) return rpc('open_delivery', { p_token: token, p_pin: pin });
    return pin === demo.pin ? demo.data : { error: 'pin', left: 4 };
  }

  // ---------- file: id Drive atau src lokal (contoh) ----------
  const fileUrl = (f) => f.src || `https://drive.google.com/uc?export=download&id=${encodeURIComponent(f.id)}`;
  const thumbUrl = (f, w = 800) => f.thumb || f.src || `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.id)}&sz=w${w}`;
  const mb = (n) => (n ? `${(n / 1048576).toFixed(n > 1e8 ? 0 : 1).replace('.', ',')} MB` : '');
  const dur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const names = (ev) => (ev.names || []).join(' & ');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  // ---------- tema: satu acara = satu tema (KONVENSI) lewat bersama/tema.js ----------
  // Acara lama yang theme-nya belum berisi warna: warna & huruf diambil dari gaya undangannya, motif = gaya.
  async function temaAcara(t = {}, style) {
    const tema = { ...(t || {}) };
    if (!tema.motif && /^[a-z0-9-]{2,30}$/.test(style || '')) tema.motif = style;
    if (!tema.bg && /^[a-z0-9-]{2,30}$/.test(tema.motif || '')) {
      const css = await fetch(`${U}themes/${tema.motif}/theme.css`).then((r) => (r.ok ? r.text() : '')).catch(() => '');
      const warna = (v) => (css.match(new RegExp(`--${v}:\\s*(#[0-9A-Fa-f]{6})`)) || [])[1];
      const huruf = (v) => (css.match(new RegExp(`--${v}:\\s*'([^']+)'`)) || [])[1];
      for (const k of ['bg', 'fg', 'accent', 'card']) tema[k] ??= warna(k);
      tema.font_display ??= huruf('font-display');
      tema.font_body ??= huruf('font-body');
    }
    return tema;
  }
  const terang = (hex) => { const n = parseInt(String(hex).slice(1, 7), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.6; };
  let tertema = false;
  async function applyTheme(t, style) {
    if (tertema || !window.DK_TEMA) return;
    tertema = true;
    const r = window.DK_TEMA.terapkan(await temaAcara(t, style));
    document.documentElement.style.setProperty('--on-accent', terang(r.accent) ? '#1C1A19' : '#FFFFFF');
    $('meta[name="theme-color"]').content = r.bg;
  }

  // ---------- paket: hanya layanan yang dibeli (events.config.paket, katalog di bersama/paket.json) ----------
  function layananDibeli(p) {
    if (!p || typeof p !== 'object') return null; // acara tanpa data paket: tampilkan semua yang ada
    const tambahan = (k, id) => Array.isArray(p[k]?.tambahan) && p[k].tambahan.includes(id);
    const s = new Set();
    if (p['buku-tamu-digital']) { s.add('guestbook'); s.add('poster'); }
    if (p['ipadbooth-acara'] || p['qr-digicam']) s.add('album');
    if (p['telepon-pesan-suara']) s.add('voice');
    if (tambahan('telepon-pesan-suara', 'film-suara') || tambahan('ipadbooth-acara', 'video')) s.add('film');
    if (p['wawancara-tamu']) s.add('interview');
    return s;
  }

  // ---------- layar PIN ----------
  function renderGate(cover) {
    $('#g-names').textContent = names(cover);
    document.title = `Kenangan ${names(cover)}`;
    show($('#state'), false); show($('#gate'));
    $('#pin').focus({ preventScroll: true });
    $('#pin').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); });
    $('#pin-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const pin = $('#pin').value, msg = $('#pin-msg'), btn = e.submitter || $('#pin-form button');
      if (!/^\d{6}$/.test(pin)) { msg.textContent = 'PIN terdiri dari 6 angka.'; return; }
      btn.disabled = true; msg.textContent = '';
      try {
        const res = await unlock(pin);
        if (!res || res.error === 'not_found') msg.textContent = 'Halaman ini tidak ditemukan.';
        else if (res.error === 'locked') msg.textContent = 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.';
        else if (res.error === 'pin') msg.textContent = `PIN belum cocok. Sisa ${res.left} kali percobaan.`;
        else {
          pinNow = pin; try { sessionStorage.setItem(`st:${token}`, JSON.stringify(res)); sessionStorage.setItem(`stp:${token}`, pin); } catch {}
          // layar PIN memudar & mawar mekar sebentar, lalu isi tampil (tanpa jeda saat kurangi gerak)
          $('#gate').classList.add('membuka');
          if (!kurangiGerak()) await new Promise((ok) => setTimeout(ok, 700));
          render(res); return;
        }
        if (msg.textContent) { const inp = $('#pin'); inp.classList.remove('goyang'); void inp.offsetWidth; inp.classList.add('goyang'); }
      } catch { msg.textContent = navigator.onLine ? 'Gagal terhubung. Coba lagi sebentar.' : 'Tidak ada internet. Sambungkan dulu, lalu coba lagi.'; }
      btn.disabled = false;
    });
  }

  // ---------- isi ----------
  function render(res) {
    data = res;
    const ev = res.event; let m = res.manifest || {};
    applyTheme(ev.theme, ev.style);
    document.documentElement.classList.toggle('tanpa-kredit', ev.kredit === false);
    show($('#gate'), false); show($('#state'), false); show($('#isi'));
    $('#h-names').innerHTML = (ev.names || []).map((n, i) => `${i ? ' <i>&amp;</i> ' : ''}<span>${esc(n)}</span>`).join('');
    document.title = `Kenangan ${names(ev)}`;
    if (ev.date) {
      const d = new Date(ev.date);
      $('#h-date').textContent = (ev.label ? `${ev.label.replace(/^undangan\s+/i, '')} · ` : '') + d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ev.timezone || 'Asia/Makassar' });
    }
    const coverPhoto = m.album?.cover || m.album?.photos?.[0];
    if (coverPhoto) { $('#h-photo-box').replaceChildren(Object.assign(new Image(), { src: thumbUrl(coverPhoto, 900), alt: 'Foto kenangan' })); show($('#h-photo-box')); $('.hero').classList.add('penuh'); pasNama(); }
    const chips = [], beli = layananDibeli(ev.paket), boleh = (k) => !beli || beli.has(k);
    const add = (id, label) => { show($(`#${id}`)); chips.push(`<a href="#${id}">${label}</a>`); };
    if (boleh('film') && m.film?.file) { add('film', 'Film ucapan'); renderFilm(m.film); }
    if (boleh('interview') && m.interview?.count) { add('interview', 'Wawancara tamu'); renderWawancara(m.interview, coverPhoto && thumbUrl(coverPhoto, 1200)); }
    if (boleh('guestbook') && (m.guestbook?.pdf || m.guestbook?.pages?.length)) { add('guestbook', 'Buku tamu'); renderBook(m.guestbook); }
    if (boleh('album') && m.album?.photos?.length) { add('album', 'Album foto'); renderAlbum(m.album); }
    if (boleh('voice') && m.voice?.length) { add('voice', 'Surat suara'); renderVoice(m.voice, m.voice_zip); }
    if (boleh('poster') && m.poster?.length) { add('poster', 'Poster'); renderPoster(m.poster); }
    if (!boleh('album')) m = { ...m, album: undefined }; // kartu terima kasih tanpa foto & link album
    renderStats(m.stats, boleh);
    renderUlang(ev);
    renderUlasan();
    chips.push('<a href="#thanks">Kartu terima kasih</a>');
    if (!$('#momen').hidden) chips.unshift('<a href="#momen">Hari itu</a>');
    $('#chips').innerHTML = chips.join('');
    renderDrive(res);
    $('#surat-sapa').textContent = `Untuk ${names(ev) || 'kalian berdua'},`;
    renderCard(ev, m, ev.kredit !== false);
    $('#isi').focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  // Nama sebesar mungkin tanpa keluar layar (nama panjang mengecil sendiri).
  function pasNama() {
    const h = $('#h-names'); h.style.fontSize = '';
    const muat = h.clientWidth, isi = Math.max(...[...h.querySelectorAll('span')].map((s) => s.offsetWidth), 1);
    if (isi > muat) h.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(h).fontSize) * muat / isi)}px`;
  }
  addEventListener('resize', pasNama); document.fonts?.ready.then(pasNama);

  function renderFilm(f) {
    const box = $('#film-box');
    if (f.file.src) box.innerHTML = `<video controls playsinline preload="metadata" ${f.poster ? `poster="${esc(f.poster.src)}"` : ''} src="${esc(f.file.src)}"></video>`;
    else box.innerHTML = `<iframe src="https://drive.google.com/file/d/${encodeURIComponent(f.file.id)}/preview" allow="autoplay; fullscreen" allowfullscreen title="Film ucapan" loading="lazy"></iframe>`;
    const a = $('#film-dl'); a.href = fileUrl(f.file);
    a.textContent = `Unduh film${f.duration ? ` · ${dur(f.duration)}` : ''}${f.file.size ? ` · ${mb(f.file.size)}` : ''}`;
    if (f.highlight) { const h = $('#hl-dl'); h.href = fileUrl(f.highlight); h.textContent = `Unduh highlight 60 detik (Instagram)${f.highlight.size ? ` · ${mb(f.highlight.size)}` : ''}`; show(h); }
  }

  function renderWawancara(w, sampul) {
    const f = w.film;
    if (f) {
      const poster = f.poster?.src || sampul; // tanpa poster video tampil kotak hitam
      $('#iv-box').innerHTML = f.file.src ? `<video controls playsinline preload="metadata" ${poster ? `poster="${esc(poster)}"` : ''} src="${esc(f.file.src)}"></video>`
        : `<iframe src="https://drive.google.com/file/d/${encodeURIComponent(f.file.id)}/preview" allow="autoplay; fullscreen" allowfullscreen title="Film wawancara" loading="lazy"></iframe>`;
      const a = $('#iv-dl'); a.href = fileUrl(f.file);
      a.textContent = `Unduh film${f.duration ? ` · ${dur(f.duration)}` : ''}${f.file.size ? ` · ${mb(f.file.size)}` : ''}`; show(a);
    } else show($('#iv-box'), false);
    if (w.folder_url) { const b = $('#iv-folder'); b.href = w.folder_url; b.textContent = `Semua ${w.count} video wawancara`; show(b); }
  }

  function renderBook(g) {
    const pages = g.pages || [], book = $('#book');
    if (!pages.length) { show(book, false); show($('#book-ctrl'), false); }
    book.innerHTML = pages.map((p, i) => `<div class="page"><img src="${esc(thumbUrl(p, 1200))}" alt="Halaman ${i + 1}" loading="${i < 2 ? 'eager' : 'lazy'}"></div>`).join('');
    const label = $('#book-page'), prev = $('#book-prev'), next = $('#book-next');
    const step = () => book.firstElementChild?.getBoundingClientRect().width + 16 || 1;
    const cur = () => Math.round(book.scrollLeft / step());
    const update = () => { const i = cur(); label.textContent = `Halaman ${i + 1} dari ${pages.length}`; prev.disabled = i === 0; next.disabled = i >= pages.length - 1; };
    book.addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
    prev.onclick = () => book.scrollBy({ left: -step(), behavior: 'smooth' });
    next.onclick = () => book.scrollBy({ left: step(), behavior: 'smooth' });
    book.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') next.click(); if (e.key === 'ArrowLeft') prev.click(); });
    update();
    if (g.pdf) { const a = $('#book-pdf'); a.href = fileUrl(g.pdf); a.textContent = `Unduh PDF siap cetak${g.pdf.size ? ` · ${mb(g.pdf.size)}` : ''}`; }
    else show($('#book-pdf'), false);
    // Flipbook asli dari produk Buku Tamu Digital (selama acaranya masih aktif).
    if (g.web) $('#book-pdf').insertAdjacentHTML('afterend', `<a class="btn" href="${esc(g.web)}" target="_blank" rel="noopener">Buka flipbook lengkap</a>`);
  }

  function renderAlbum(al) {
    photos = al.photos;
    $('#album-info').textContent = `${al.count || photos.length} foto dari photobooth dan kamera tamu`;
    const zip = $('#zip');
    if (al.zip) { zip.href = fileUrl(al.zip); zip.textContent = `Unduh semua foto (ZIP${al.zip.size ? ` · ${mb(al.zip.size)}` : ''})`; } else show(zip, false);
    $('#more').onclick = morePhotos;
    if (al.folder_url && /^https:/.test(al.folder_url)) {
      const b = $('#album-share'); show(b);
      b.onclick = () => bagikan(`Foto-foto acara ${names(data.event)}`, al.folder_url);
    }
    morePhotos();
    updateFav();
    renderMomen(al.momen || []);
    for (const w of ['#grid', '#momen-isi']) $(w).addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) openLb(+b.dataset.i); });
  }
  // Tiap foto masuk kegiatan terakhir yang sudah mulai saat foto itu diambil. Foto yang dikirim lama sesudah acara hanya ada di album.
  function renderMomen(momen) {
    const tz = data.event.timezone || 'Asia/Makassar', jam = (t) => new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(t).replace(':', '.');
    const m = momen.map((x) => ({ judul: x.judul, t: Date.parse(x.mulai), foto: [] })).filter((x) => x.judul && x.t).sort((a, b) => a.t - b.t);
    if (!m.length) return;
    const awal = { judul: 'Sebelum acara', t: 0, foto: [] };
    photos.forEach((p, i) => {
      const t = Date.parse(p.waktu); if (!t || t < m[0].t - 12 * 36e5 || t > m[m.length - 1].t + 14 * 36e5) return;
      const k = m.filter((x) => x.t <= t).pop() || awal; if (k === awal && !awal.t) awal.t = t;
      k.foto.push(i);
    });
    const ada = [awal, ...m].filter((x) => x.foto.length);
    if (!ada.length) return;
    $('#momen-isi').innerHTML = ada.map((x) => {
      const besar = x.foto[Math.floor(x.foto.length / 2)], kecil = x.foto.filter((i) => i !== besar).slice(0, 6), sisa = x.foto.length - 1 - kecil.length;
      const tombol = (i, w, isi = '') => `<button type="button" data-i="${i}" aria-label="${esc(x.judul)}, lihat foto ${i + 1}">${`<img src="${esc(thumbUrl(photos[i], w))}" alt="" loading="lazy">`}${isi}</button>`;
      return `<article class="mo"><div class="mo-besar">${tombol(besar, 1200)}<div class="mo-teks"><time>${jam(x.t)}</time><h3>${esc(x.judul)}</h3></div></div>${kecil.length ? `<ul class="mo-kecil n${Math.min(kecil.length, 6)}">${kecil.map((i, k) =>
        `<li>${tombol(i, 600, sisa > 0 && k === kecil.length - 1 ? `<b>+${sisa}</b>` : '')}</li>`).join('')}</ul>` : ''}</article>`;
    }).join('');
    // strip booth dan foto memanjang ditampilkan utuh, tidak dipotong
    $('#momen-isi').querySelectorAll('.mo-besar img').forEach((g) => { const f = () => { const r = g.naturalWidth / g.naturalHeight; g.classList.toggle('utuh', r < 0.55 || r > 2); }; g.complete && g.naturalWidth ? f() : g.addEventListener('load', f, { once: true }); });
    show($('#momen'));
    $('#album-info').textContent += ', semuanya ada di sini';
    if (!('IntersectionObserver' in window) || kurangiGerak() || document.documentElement.classList.contains('ringan')) return;
    const io = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('buka'); io.unobserve(e.target); } }), { threshold: 0.2 });
    $('#momen').classList.add('js-tirai'); document.querySelectorAll('.mo-besar').forEach((e) => io.observe(e));
  }
  function morePhotos() {
    const html = photos.slice(shown, shown + PAGE).map((p, k) =>
      `<li${favs.has(fkey(p)) ? ' class="fav"' : ''}><button type="button" data-i="${shown + k}" aria-label="Lihat foto ${shown + k + 1}"><img src="${esc(thumbUrl(p, 600))}" alt="" loading="lazy"></button></li>`).join('');
    $('#grid').insertAdjacentHTML('beforeend', html);
    shown = Math.min(photos.length, shown + PAGE);
    show($('#more'), shown < photos.length);
  }
  function openLb(i) {
    lbIndex = (i + photos.length) % photos.length;
    const p = photos[lbIndex];
    $('#lb-frame').replaceChildren(Object.assign(new Image(), { src: thumbUrl(p, 1600), alt: `Foto ${lbIndex + 1} dari ${photos.length}` }));
    $('#lb-dl').href = fileUrl(p);
    $('#lb-fav').setAttribute('aria-pressed', String(favs.has(fkey(p))));
    if (!$('#lightbox').open) $('#lightbox').showModal();
  }
  $('#lb-prev').onclick = () => openLb(lbIndex - 1);
  $('#lb-next').onclick = () => openLb(lbIndex + 1);
  $('#lb-close').onclick = () => $('#lightbox').close();
  $('#lb-fav').onclick = () => {
    const k = fkey(photos[lbIndex]);
    favs.has(k) ? favs.delete(k) : favs.add(k);
    try { localStorage.setItem(`fav:${token}`, JSON.stringify([...favs])); } catch {}
    openLb(lbIndex); updateFav();
  };
  $('#lightbox').addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') openLb(lbIndex - 1); if (e.key === 'ArrowRight') openLb(lbIndex + 1); });
  let touchX = null;
  $('#lightbox').addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  $('#lightbox').addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchX;
    if (Math.abs(dx) > 50) openLb(lbIndex + (dx < 0 ? 1 : -1));
  });

  const ICON_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
  function renderVoice(list, zip) {
    const player = $('#player'), ol = $('#voices');
    if (zip) { const z = $('#voice-zip'); z.href = fileUrl(zip); z.textContent = `Unduh semua pesan suara (ZIP${zip.size ? ` · ${mb(zip.size)}` : ''})`; show(z); }
    ol.innerHTML = list.map((v, i) => `
      <li class="voice">
        <button class="play" type="button" data-i="${i}" aria-label="Putar pesan dari ${esc(v.guest || 'tamu')}">${ICON_PLAY}</button>
        <div><p class="voice-name">${v.photo ? `<img class="voice-foto" src="${esc(thumbUrl(v.photo, 120))}" alt="" loading="lazy">` : ''}${esc(v.guest || 'Tamu tanpa nama')}</p><p class="voice-meta">${v.duration ? dur(v.duration) : 'Pesan suara'}${v.remote ? ' · dari jauh' : ''}</p></div>
        <a class="voice-dl" href="${esc(fileUrl(v.file))}" download aria-label="Unduh pesan dari ${esc(v.guest || 'tamu')}">${v.video ? 'Unduh video' : 'Unduh'}</a>
        <div class="voice-bar"><i></i></div>
      </li>`).join('');
    let cur = -1;
    const btn = (i) => ol.querySelector(`.play[data-i="${i}"]`);
    const setIcon = (i, playing) => { const b = btn(i); if (b) { b.closest('.voice').classList.toggle('diputar', playing); b.innerHTML = playing ? ICON_PAUSE : ICON_PLAY; b.setAttribute('aria-label', `${playing ? 'Jeda' : 'Putar'} pesan dari ${list[i].guest || 'tamu'}`); } };
    ol.addEventListener('click', (e) => {
      const b = e.target.closest('.play'); if (!b) return;
      const i = +b.dataset.i;
      if (i === cur && !player.paused) { player.pause(); return; }
      if (i !== cur) { if (cur >= 0) setIcon(cur, false); cur = i; player.src = fileUrl(list[i].file); }
      player.play().catch(() => {});
    });
    player.addEventListener('play', () => setIcon(cur, true));
    player.addEventListener('pause', () => setIcon(cur, false));
    player.addEventListener('timeupdate', () => {
      const bar = btn(cur)?.closest('.voice').querySelector('.voice-bar i');
      if (bar && player.duration) bar.style.width = `${(player.currentTime / player.duration) * 100}%`;
    });
    player.addEventListener('ended', () => { setIcon(cur, false); if (cur + 1 < list.length) btn(cur + 1).click(); });
  }

  function renderPoster(list) {
    $('#posters').innerHTML = list.map((p) => `
      <figure class="poster-card" style="margin:0">
        <img src="${esc(thumbUrl(p.preview || p.file, 1200))}" alt="${esc(p.title || 'Poster kenangan')}" loading="lazy">
        <div class="row"><a class="btn btn-primary" href="${esc(fileUrl(p.file))}" download>Unduh ${esc(p.title || 'poster')} siap cetak${p.file.size ? ` · ${mb(p.file.size)}` : ''}</a>
        ${p.web ? `<a class="btn" href="${esc(p.web)}" target="_blank" rel="noopener">Lihat di Buku Tamu</a>` : ''}</div>
      </figure>`).join('');
  }

  function renderDrive(res) {
    const link = $('#drive-link');
    if (res.drive_url) link.href = res.drive_url; else show(link, false);
    const when = res.purge_after && new Date(res.purge_after).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    $('#drive-note').textContent = res.status === 'purged'
      ? 'Semua file kini hanya tersimpan di Google Drive kalian. Simpan juga salinannya di HP atau laptop.'
      : `File asli juga ada di server kami sampai ${when || 'masa simpan berakhir'}. Setelah itu hanya ada di Google Drive, jadi sebaiknya unduh juga salinannya.`;
  }

  // ---------- 195 statistik kenangan ----------
  function renderStats(st, boleh) {
    if (!st) return;
    const bagian = [[boleh('album') && st.foto, 'foto'], [boleh('voice') && st.pesan_suara, 'pesan suara'],
      [boleh('guestbook') && st.ucapan, 'ucapan'], [st.tamu, 'tamu']].filter(([n]) => n > 0);
    if (!bagian.length) return;
    $('#h-stats').textContent = bagian.map(([n, l]) => `${n.toLocaleString('id-ID')} ${l}`).join(' · ');
    show($('#h-stats'));
  }

  // ---------- bagikan (Web Share, atau WhatsApp) ----------
  async function bagikan(judul, url) {
    if (navigator.share) { try { await navigator.share({ title: judul, text: judul, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${judul}: ${url}`)}`, '_blank', 'noopener');
  }

  // ---------- 199 pilihan foto untuk album cetak ----------
  const fkey = (p) => p.id || p.name || p.src;
  let favs = new Set();
  try { favs = new Set(JSON.parse(localStorage.getItem(`fav:${token}`) || '[]')); } catch {}
  function updateFav() {
    const n = favs.size;
    $('#fav-info').textContent = n ? `${n} foto dipilih.` : '';
    show($('#fav-send'), n > 0);
    document.querySelectorAll('#grid li').forEach((li) => {
      const i = +li.querySelector('button').dataset.i; li.classList.toggle('fav', favs.has(fkey(photos[i])));
    });
  }
  $('#fav-send').onclick = async () => {
    const r = await kirimUmpanBalik({ p_favorit: [...favs] });
    if (r) $('#fav-msg').textContent = `Terkirim: ${favs.size} foto. Kami akan menghubungi kalian untuk album cetaknya.`;
  };

  // ---------- 200 ulasan + izin dipakai sebagai contoh ----------
  async function kirimUmpanBalik(isi) {
    const msg = isi.p_favorit ? $('#fav-msg') : $('#rv-msg');
    if (DEMO) {
      try { localStorage.setItem(`umpan:${token}`, JSON.stringify({ ...JSON.parse(localStorage.getItem(`umpan:${token}`) || '{}'), ...isi })); } catch {}
      msg.textContent = 'Mode contoh: tersimpan di HP ini saja.';
      return false;
    }
    if (!pinNow) { msg.textContent = 'Buka ulang halaman ini dengan PIN, lalu kirim lagi.'; return false; }
    try {
      const r = await rpc('kirim_umpan_balik', { p_token: token, p_pin: pinNow, p_rating: null, p_body: null, p_izin: null, p_favorit: null, ...isi });
      if (r?.error) { msg.textContent = r.error === 'locked' ? 'Terlalu banyak percobaan. Coba lagi nanti.' : 'Gagal mengirim. Buka ulang halaman dengan PIN.'; return false; }
      return true;
    } catch { msg.textContent = 'Gagal mengirim. Periksa internet lalu coba lagi.'; return false; }
  }
  function renderUlasan() {
    $('#review').onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, rating = f.rating.value ? +f.rating.value : null;
      if (!rating && !$('#rv-text').value.trim()) { $('#rv-msg').textContent = 'Pilih bintang atau tulis ulasan dulu.'; return; }
      const ok = await kirimUmpanBalik({ p_rating: rating, p_body: $('#rv-text').value.trim() || null, p_izin: f.izin.value });
      if (ok) $('#rv-msg').textContent = 'Terima kasih! Ulasan kalian sudah kami terima.';
    };
  }

  // ---------- 196 pengingat ulang tahun pernikahan (.ics, berulang tiap tahun) ----------
  function renderUlang(ev) {
    if (!ev.date) { show($('#ulang'), false); return; }
    $('#ics').onclick = () => {
      const url = `${location.origin}${location.pathname}?d=${encodeURIComponent(token)}`;
      const ics = (s) => String(s).replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
      const hari = ev.date.slice(0, 10).replace(/-/g, '');
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
      const teks = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Atelier Dua Kenari//Serah Terima//ID', 'BEGIN:VEVENT',
        `UID:${token}-ulang-tahun@duakenari`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${hari}`, 'RRULE:FREQ=YEARLY',
        `SUMMARY:${ics(`Ulang tahun pernikahan ${names(ev)}`)}`, `DESCRIPTION:${ics(`Buka lagi kenangan hari bahagia kalian: ${url}`)}`, `URL:${url}`,
        'BEGIN:VALARM', 'TRIGGER:PT9H', 'ACTION:DISPLAY', `DESCRIPTION:${ics('Hari ini ulang tahun pernikahan kalian')}`, 'END:VALARM',
        'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([teks], { type: 'text/calendar' })), download: 'ulang-tahun-pernikahan.ics' });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  // ---------- kartu terima kasih ----------
  function renderCard(ev, m, kredit = true) {
    const cv = $('#card'), ctx = cv.getContext('2d'), msgEl = $('#card-msg');
    const css = getComputedStyle(document.documentElement);
    const v = (k) => css.getPropertyValue(k).trim();
    const albumUrl = m.album?.folder_url || '';
    msgEl.value = 'Terima kasih sudah hadir dan mendoakan kami. Kehadiran kalian membuat hari itu lengkap.';
    let photo = null;
    const cover = m.album?.cover || m.album?.photos?.[0];
    if (cover) {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { photo = img; draw(); };
      // drive.google.com/thumbnail menolak CORS, jadi tidak bisa digambar ke canvas; lh3.googleusercontent.com bisa
      img.src = cover.id && !cover.src ? `https://lh3.googleusercontent.com/d/${encodeURIComponent(cover.id)}=w1200` : thumbUrl(cover, 1200);
    }
    function wrap(text, maxW) {
      const words = text.split(/\s+/), lines = []; let line = '';
      for (const w of words) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
      if (line) lines.push(line); return lines;
    }
    function draw() {
      const W = 1080, H = 1350, bg = v('--bg'), fg = v('--fg'), ac = v('--accent'), fd = v('--font-display'), fb = v('--font-body');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = ac; ctx.lineWidth = 2; ctx.strokeRect(40, 40, W - 80, H - 80);
      ctx.lineWidth = 1; ctx.strokeRect(54, 54, W - 108, H - 108);
      // foto dalam lengkung
      const ax = 290, ay = 120, aw = 500, ah = 560;
      ctx.save(); ctx.beginPath();
      ctx.moveTo(ax, ay + ah); ctx.lineTo(ax, ay + aw / 2); ctx.arc(ax + aw / 2, ay + aw / 2, aw / 2, Math.PI, 0); ctx.lineTo(ax + aw, ay + ah); ctx.closePath();
      ctx.clip();
      if (photo) {
        const s = Math.max(aw / photo.width, ah / photo.height);
        ctx.drawImage(photo, ax + (aw - photo.width * s) / 2, ay + (ah - photo.height * s) / 2, photo.width * s, photo.height * s);
      } else { ctx.fillStyle = v('--soft') || ac; ctx.fillRect(ax, ay, aw, ah); }
      ctx.restore();
      ctx.textAlign = 'center'; ctx.fillStyle = ac;
      ctx.font = `500 30px ${fb}`; ctx.letterSpacing = '10px';
      ctx.fillText('TERIMA KASIH', W / 2 + 5, 770);
      ctx.letterSpacing = '0px';
      ctx.fillStyle = fg; ctx.font = `400 96px ${fd}`;
      ctx.fillText(names(ev), W / 2, 880, W - 160);
      ctx.font = `400 36px ${fb}`; ctx.fillStyle = fg;
      wrap(msgEl.value.trim(), 820).slice(0, 4).forEach((l, i) => ctx.fillText(l, W / 2, 980 + i * 54));
      if (ev.date) {
        ctx.fillStyle = ac; ctx.font = `500 26px ${fb}`; ctx.letterSpacing = '4px';
        ctx.fillText(new Date(ev.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ev.timezone || 'Asia/Makassar' }).toUpperCase(), W / 2, 1210);
        ctx.letterSpacing = '0px';
      }
      if (kredit) { ctx.globalAlpha = .55; ctx.fillStyle = fg; ctx.font = `400 20px ${fb}`; ctx.fillText('dibuat oleh dua kenari', W / 2, 1270); ctx.globalAlpha = 1; }
    }
    document.fonts.ready.then(draw);
    msgEl.addEventListener('input', draw);
    const blob = () => new Promise((ok) => { try { cv.toBlob(ok, 'image/png'); } catch { photo = null; draw(); cv.toBlob(ok, 'image/png'); } });
    const shareText = () => `${msgEl.value.trim()}\n\n${names(ev)}${albumUrl ? `\n\nLihat foto-foto acara kami: ${albumUrl}` : ''}`;
    const download = async () => {
      const b = await blob(); const a = document.createElement('a');
      a.href = URL.createObjectURL(b); a.download = 'kartu-terima-kasih.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#card-dl').onclick = download;
    $('#card-share').onclick = async () => {
      const b = await blob(); const file = new File([b], 'kartu-terima-kasih.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], text: shareText() }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      await download();
      window.open(`https://wa.me/?text=${encodeURIComponent(shareText())}`, '_blank', 'noopener');
    };
  }

  // ---------- mulai ----------
  (async () => {
    if (!/^[a-z0-9-]{6,64}$/.test(token)) return fail('Kotak kenangannya belum ketemu', 'Alamatnya terpotong. Buka langsung dari pesan WhatsApp kami, jangan disalin sebagian.');
    show($('#sample'), DEMO);
    if (DEMO) $('.gate-help').textContent = 'Mode contoh: PIN-nya 123456.';
    try {
      const cover = await getCover();
      if (!cover) return fail('Kenangannya belum bisa dibuka', 'Tautannya mungkin salah, atau halamannya belum selesai kami siapkan.');
      await applyTheme(cover.theme, cover.style);
      document.documentElement.classList.toggle('tanpa-kredit', cover.kredit === false);
      try { pinNow = sessionStorage.getItem(`stp:${token}`); } catch {}
      let cached = null; try { cached = JSON.parse(sessionStorage.getItem(`st:${token}`)); } catch {}
      if (cached?.event) return render(cached);
      // Hanya mode CONTOH: ?pin=123456 langsung membuka (untuk uji & screenshot). Mode live selalu minta PIN.
      if (DEMO && params.get('pin') === demo.pin) { pinNow = demo.pin; return render(demo.data); }
      renderGate(cover);
    } catch {
      fail('Sambungannya putus', 'Kenangan kalian tetap aman. Periksa internet, lalu coba lagi.', true);
    }
  })();
})();
// Satu momen gerak saat digulir: mawar surat penutup mekar ketika terlihat. Tanpa IO / kurangi gerak = langsung tampil.
(() => {
  const el = document.querySelector('.surat-mawar');
  if (!el || !('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.documentElement.classList.add('js-mekar');
  const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { el.classList.add('mekar'); io.disconnect(); } }, { rootMargin: '0px 0px -15% 0px' });
  io.observe(el);
})();
