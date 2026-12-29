// Tema berfilm: susunan bersama untuk tema yang dibuat dari satu film pustaka studio (lahir dari Gebyok Asri, 23 Des 2026).
// Sampul = bingkai pertama film. Ketuk -> film pembuka -> berhenti tepat di adegan yang terus hidup -> digulir melebur ke bingkai
// berisi foto dan nama -> isi -> hitung mundur, foto penuh, ruang gelap, penutup; semuanya dari lukisan yang sama.
// Dipakai dari theme.js:  window.UNDANGAN_THEME = DK_FILM({ gaya, fonts, openLabel, dalam, bingkai, hitung, pulang, ruang, sampul, potret, hias })
//   dalam/bingkai/hitung/pulang = nama berkas di themes/<gaya>/a/ (nama.mp4 + nama.jpg); juga sampul.jpg, pembuka.mp4, latar.jpg
//   bayang = { nama gambar: data URI buram mungil } (RANCANGAN/undangan/bayang.py), tampil sebelum gambarnya selesai dimuat
//   gerak = nama film berulang untuk sampul (tanpa ini sampulnya gambar diam); antara(o) = hiasan di antara kedua mempelai
//   papan = [[tengah dari bawah layar, tinggi], ...] per bingkai film pembuka: nama di sampul ikut papan di film (kelas .fl-papan)
//   sampul/potret(o) -> html; hias(o) -> { selektor: html }; o(gambar, kelas, style, dari) = satu hiasan
window.DK_FILM = (k) => {
  const A = `../themes/${k.gaya}/a/`;
  const akar = document.documentElement.style, letak = (n) => `url("${new URL(`${A}${n}.jpg`, location.href).href}")`;
  Object.entries({ latar: 'latar', dalam: k.dalam, bingkai: k.bingkai, hitung: k.hitung, pulang: k.pulang }).forEach(([v, n]) => { akar.setProperty(`--g-${v}`, letak(n)); akar.setProperty(`--b-${v}`, k.bayang?.[n] ? `url(${k.bayang[n]})` : 'none'); });
  document.body.classList.add('tema-film');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const o = (n, cls, st = '', m = '') => `<img class="fl-o ${cls}" src="${A}${n}.webp" alt="" aria-hidden="true" decoding="async"${st ? ` style="${st}"` : ''}${m ? ` data-m="${m}"` : ''}>`;
  // a film stays invisible until its first frame is really there; the sharp picture underneath is that same frame (iPhones drop the poster while loading)
  const video = (src, cls, loop) => {
    const v = document.createElement('video');
    Object.assign(v, { muted: true, playsInline: true, loop, preload: loop ? 'none' : 'auto' });
    v.className = cls; v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.src = src;
    v.style.opacity = 0; const ada = () => { v.style.opacity = ''; };
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(ada); else v.addEventListener('timeupdate', ada, { once: true });
    return v;
  };

  let siap;
  const gsapSiap = () => siap || (siap = reduce ? Promise.resolve(null) : new Promise((res) => {
    const s = (src) => new Promise((ok, no) => { const e = document.createElement('script'); e.src = src; e.onload = ok; e.onerror = no; document.head.append(e); });
    s('https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js')
      .then(() => s('https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/ScrollTrigger.min.js'))
      .then(() => { gsap.registerPlugin(ScrollTrigger); res(gsap); }).catch(() => res(null));
    setTimeout(() => res(null), 8000);
  }));

  // where each piece comes from; the CSS sway is paused while GSAP moves it and resumes from rest
  const DARI = {
    kiri: { x: -40, opacity: 0, duration: 1.1 },
    kanan: { x: 40, opacity: 0, duration: 1.1 },
    naik: { y: 36, opacity: 0, duration: 1 },
    tumbuh: { scaleY: .6, opacity: 0, transformOrigin: '50% 100%', duration: 1.2 },
    mekar: { scale: .92, opacity: 0, duration: .9 },
  };
  const masuk = (tl, el, t) => {
    const d = DARI[el.dataset.m]; if (!d) return;
    el.style.animationName = 'none';
    tl.from(el, { ...d, ease: 'power2.out', clearProps: 'opacity,transform', onComplete: () => { el.style.animationName = ''; } }, t);
  };

  // the painted films inside: each plays only while it is seen, never while the tab is hidden or motion is stopped
  const diam = () => document.hidden || document.body.classList.contains('ad-diam');
  const film = {}; // name -> { v, tampak }
  const selaras = () => Object.values(film).forEach(({ v, tampak }) => { if (tampak && !diam()) { if (v.paused) v.play().catch(() => {}); } else if (!v.paused) v.pause(); });
  // made while the opening runs, so the first scene is already loaded and moving when the opening hands over
  const siapkan = (nama) => (film[nama] ||= { v: video(`${A}${nama}.mp4`, `fl-film fl-film-${nama}`, true), tampak: false }).v;
  document.addEventListener('visibilitychange', selaras);
  new MutationObserver(selaras).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  let dibuka = false, _film, _dalam;
  const muat = (im) => im.decode().catch(() => {});
  const gambarDalam = () => _dalam ||= muat(Object.assign(new Image(), { src: `${A}${k.dalam}.jpg` }));
  // the whole opening film is fetched before it plays, so it never stops halfway (iPhones ignore preload)
  const filmBuka = () => _film ||= fetch(`${A}pembuka.mp4`).then((r) => { if (!r.ok) throw r.status; return r.blob(); }).then((b) => URL.createObjectURL(b));
  const paling = (janji, ms) => Promise.race([janji, new Promise((ok) => { setTimeout(ok, ms); })]);
  const tanggal = (ev) => { try { return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ev.timezone || undefined }).format(new Date(ev.date)); } catch { return ''; } };

  return {
    fonts: k.fonts,
    openLabel: k.openLabel || 'Buka Undangan',
    navBawah: false, qr: k.qr, kata: k.kata,
    adegan: { partikel: '' },
    cover(cover, ev) {
      if (!document.querySelector('.fl-latar')) document.body.prepend(Object.assign(document.createElement('div'), { className: 'fl-latar' }));
      cover.classList.remove('ber-foto', 'sampul-setengah', 'sampul-atas');
      cover.insertAdjacentHTML('afterbegin', `<img class="fl-pintu" src="${A}sampul.jpg" alt="" aria-hidden="true" fetchpriority="high"><i class="fl-gelap" aria-hidden="true"></i>`);
      // the cover moves too while the guest reads it; without it the still picture stays
      // pictures first, films after: on a phone signal the films (megabytes) would starve the pictures and the guest would see an empty screen
      const gambar = cover.querySelector('img.fl-pintu');
      if (k.bayang?.sampul) { gambar.style.background = `url(${k.bayang.sampul}) center/cover no-repeat`; gambar.classList.add('fl-buram'); }
      muat(gambar).then(() => { gambar.classList.remove('fl-buram'); return gambarDalam(); }).then(() => reduce || ev?.film?.src || ev?.bagian_mati?.includes('film') || filmBuka()).catch(() => {}).then(() => {
        if (reduce || cover.hidden || dibuka || !k.gerak) return;
        const d = siapkan(k.gerak); d.classList.add('fl-pintu'); cover.querySelector('.fl-gelap').before(d); film[k.gerak].tampak = true; selaras();
      });
      cover.insertAdjacentHTML('beforeend', k.sampul?.(o) || '');
      const inner = cover.querySelector('.cover-inner');
      cover.classList.toggle('fl-panjang', (ev?.names || []).join('').length > 28); // full names run down over the picture: smaller, on a stronger veil
      const kicker = inner.querySelector('.cover-kicker'); kicker.hidden = false;
      // names on three lines: name, ampersand, name (built from text, never from HTML)
      const nm = inner.querySelector('.cover-names');
      if (nm && !nm.querySelector('.amp') && Array.isArray(ev?.names) && ev.names.length === 2) {
        const span = (t, c) => Object.assign(document.createElement('span'), { textContent: t, className: c });
        nm.replaceChildren(span(ev.names[0], 'fl-n'), span('&', 'amp'), span(ev.names[1], 'fl-n'));
      }
      // one name per line, so size by the longest name (the engine sizes for both on one line); words wrap, never break
      if (nm && Array.isArray(ev?.names)) {
        const pj = Math.max(...ev.names.flatMap((n) => String(n).split(/\s+/).map((w) => [...w].length)));
        nm.style.setProperty('--fl-fs', `min(60px, ${(84 / (pj * .7)).toFixed(1)}vw)`); // vw: also fits when the guest enlarges text
      }
      // top group: label, names, date; bottom group: guest and button (the picture's middle stays clear)
      const atas = document.createElement('div'); const bawah = document.createElement('div'); bawah.className = 'fl-bawah';
      inner.prepend(atas); atas.append(kicker, inner.querySelector('.cover-names'));
      if (k.papan) { atas.className = 'fl-papan'; nm?.style.setProperty('--fl-huruf', [...(ev?.names || []).join(' & ')].length); }
      if (ev?.date && !inner.querySelector('.ad-tanggal')) atas.insertAdjacentHTML('beforeend', `<p class="fl-tanggal">${tanggal(ev)}</p>`);
      inner.append(bawah); bawah.append(inner.querySelector('.cover-to'), inner.querySelector('#open'));
      const t0 = performance.now();
      gsapSiap().then((g) => {
        if (!g || performance.now() - t0 > 800 || cover.hidden) return; // arrived late: the guest already sees the cover
        const tl = g.timeline({ delay: .1 });
        tl.from([kicker, inner.querySelector('.cover-names'), atas.querySelector('.fl-tanggal')].filter(Boolean), { y: 14, opacity: 0, stagger: .14, duration: .8, ease: 'power2.out', clearProps: 'opacity,transform' }, .15);
        cover.querySelectorAll('[data-m]').forEach((el) => masuk(tl, el, .3));
        tl.from(bawah.children, { y: 12, opacity: 0, stagger: .12, duration: .6, ease: 'power2.out', clearProps: 'opacity,transform' }, .7);
      });
    },
    open(stage) {
      dibuka = true;
      if (reduce) return Promise.resolve();
      gambarDalam();
      // the cover stays in view until the film is complete; a signal too weak for that skips the film and goes straight to the sharp picture inside
      stage.innerHTML = '<div class="fl-stage"><p class="fl-tunggu" role="status"></p><button type="button" class="fl-lewati" hidden>Lewati</button></div>';
      const s = stage.firstElementChild, tunggu = s.querySelector('.fl-tunggu'), lewati = s.querySelector('.fl-lewati');
      const pesan = setTimeout(() => { tunggu.textContent = 'Sebentar ya, sedang dibuka'; }, 500);
      return paling(filmBuka().catch(() => {}), 8000).then((src) => new Promise((done) => {
        let v = null, selesai = false;
        const tutup = async () => {
          if (selesai) return; selesai = true;
          await paling(gambarDalam(), 6000);
          clearTimeout(pesan); tunggu.remove(); lewati.remove();
          const c = document.querySelector('#cover');
          // reached the end: hand over at once, the first screen inside is this very frame (no cut, no fade);
          // skipped early: fade through the page's colour, since the picture underneath differs
          if (v && (v.ended || v.currentTime > v.duration - .15)) { if (c) c.style.visibility = 'hidden'; done(); return; }
          s.classList.add('fl-habis'); setTimeout(() => { if (c) c.style.visibility = 'hidden'; done(); }, 450);
        };
        if (!src) return tutup();
        v = video(src, '', false);
        s.prepend(v);
        // names painted on a sign in the film: a copy lies over the film and follows the sign, frame by frame
        const papan = k.papan && document.querySelector('#cover .fl-papan')?.cloneNode(true);
        if (papan) {
          papan.ariaHidden = 'true'; papan.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id'));
          s.classList.toggle('fl-panjang', document.querySelector('#cover').classList.contains('fl-panjang')); // long names keep their smaller size
          v.after(papan);
          const ikut = () => {
            const [y0, t0] = k.papan[0], f = Math.min(v.currentTime * 30, k.papan.length - 1), i = Math.floor(f), a = k.papan[i], b = k.papan[Math.min(i + 1, k.papan.length - 1)], y = a[0] + (b[0] - a[0]) * (f - i), t = a[1] + (b[1] - a[1]) * (f - i);
            const p = Math.max(s.clientWidth / 1080, s.clientHeight / 1920) * 1920; // height of the film as shown
            papan.style.transform = `translateY(${(y0 - y) * p}px) scale(${t / t0})`;
            if (!selesai && i < k.papan.length - 1) requestAnimationFrame(ikut); else papan.remove();
          };
          ikut();
        }
        siapkan(k.dalam).preload = 'auto';
        // a browser that cannot play from memory gets the plain address once
        const gagal = () => { if (!v.src.startsWith('blob:')) return tutup(); v.src = `${A}pembuka.mp4`; putar(); };
        const putar = () => v.play().then(() => { v.playbackRate = 1.15; clearTimeout(pesan); tunggu.remove(); lewati.hidden = false; if (film[k.gerak]) { film[k.gerak].tampak = false; selaras(); } }, gagal);
        putar();
        v.addEventListener('ended', tutup);
        lewati.onclick = tutup;
        // never stuck: the guest goes in even if the phone refuses to run the film to its end
        setTimeout(tutup, 16000);
      }));
    },
    decorate(main, ev) {
      dibuka = true; if (film[k.gerak]) film[k.gerak].tampak = false; // also when the opening film is switched off or replaced
      const sec = (q) => main.querySelector(q);
      const hias = (q, html, tempat = 'afterbegin') => sec(q)?.insertAdjacentHTML(tempat, html);
      // one continuous scene: the place where the opening stopped stays in place and keeps moving; scrolling melts it into the
      // frame scene, and the couple's photo and names come up in the frame's open middle
      const hero = sec('.sec.hero');
      if (hero && !main.querySelector('.fl-alam')) {
        const alam = Object.assign(document.createElement('div'), { className: 'fl-alam' });
        alam.innerHTML = `<div class="fl-rel" aria-hidden="true"><div class="fl-panggung"><div class="fl-lapis fl-lapis-dalam"></div><div class="fl-lapis fl-lapis-bingkai"></div></div></div>
          <div class="fl-pembuka" aria-hidden="true"><span class="fl-gulir">Gulir ke bawah<i></i></span></div>`;
        hero.before(alam); alam.append(hero);
        hero.classList.toggle('fl-panjang', (ev?.names || []).join('').length > 28); // full names: smaller, so they stay inside the frame
        const ajak = alam.querySelector('.fl-pembuka');
        const [dalam, bingkai] = alam.querySelectorAll('.fl-lapis');
        if (!reduce) { dalam.append(siapkan(k.dalam)); bingkai.append(siapkan(k.bingkai)); film[k.bingkai].v.preload = 'auto'; }
        const batas = (x) => Math.min(1, Math.max(0, x));
        const gulir = () => {
          const r = alam.getBoundingClientRect(), p = -r.top / innerHeight, ada = r.bottom > 0;
          const lebur = batas((p - .2) / .5);
          ajak.style.opacity = batas(1 - p * 4); bingkai.style.opacity = lebur; hero.style.opacity = batas((p - .45) / .4);
          if (!reduce) { film[k.dalam].tampak = ada && lebur < 1; film[k.bingkai].tampak = ada && lebur > 0; selaras(); }
        };
        let antre = 0;
        const minta = () => { antre ||= requestAnimationFrame(() => { antre = 0; gulir(); }); };
        addEventListener('scroll', minta, { passive: true }); addEventListener('resize', minta); gulir();
      }
      // countdown: another place in the same painting, moving while seen
      const cd = sec('.sec.countdown');
      if (cd) cd.insertAdjacentHTML('afterbegin', '<div class="fl-o fl-adegan" aria-hidden="true"></div>'); // the still picture, also where no film plays
      if (cd && !reduce) {
        cd.firstElementChild.append(siapkan(k.hitung));
        new IntersectionObserver(([en]) => { film[k.hitung].tampak = en.isIntersecting; selaras(); }).observe(cd);
      }
      if (cd && sec('#ics')) {
        const k = Object.assign(document.createElement('button'), { type: 'button', className: 'btn fl-kalender', textContent: 'Simpan ke kalender' });
        k.addEventListener('click', () => sec('#ics').click()); sec('#cd').after(k);
      }
      // one full screen of the couple between the practical part and their story
      const f = ev?.tanpa_foto === true ? null : ev?.photos?.cover;
      if (f && /^(https:|\.\.\/)/.test(f.src || '') && sec('.sec.schedule')) {
        const pt = Object.assign(document.createElement('div'), { className: 'fl-potret' });
        const im = Object.assign(new Image(), { alt: f.alt || '', src: f.src, loading: 'lazy', decoding: 'async' }); im.style.objectPosition = f.pos || '50% 30%';
        const t = Object.assign(document.createElement('p'), { className: 'fl-potret-kata', textContent: tanggal(ev) });
        const nm = Object.assign(document.createElement('span'), { textContent: (ev.names || []).join(' & ') }); t.prepend(nm);
        pt.append(im, t); pt.insertAdjacentHTML('beforeend', k.potret?.(o) || ''); sec('.sec.schedule').after(pt);
      }
      const dua = main.querySelectorAll('#couple-row .mempelai');
      if (dua.length === 2 && k.antara) dua[0].insertAdjacentHTML('afterend', k.antara(o));
      // dark rooms, then the theme's own ornaments per section
      (k.ruang || []).forEach((q) => sec(q)?.classList.add('fl-gelap-ruang'));
      Object.entries(k.hias?.(o) || {}).forEach(([q, html]) => hias(q, html));
      // closing: the painting comes up out of the paper once more, moving
      const tutupan = sec('.sec.closing');
      if (tutupan) {
        const kaki = Object.assign(document.createElement('div'), { className: 'fl-pulang' }); kaki.setAttribute('aria-hidden', 'true');
        if (!reduce) { film.pulang = { v: video(`${A}${k.pulang}.mp4`, 'fl-film', true), tampak: false }; kaki.append(film.pulang.v);
          new IntersectionObserver(([en]) => { film.pulang.tampak = en.isIntersecting; selaras(); }).observe(kaki); }
        tutupan.append(kaki);
      }
      main.querySelectorAll('.sec:not(.quote):not(.countdown) h2').forEach((h) => h.insertAdjacentHTML('afterend', '<i class="fl-garis" aria-hidden="true"></i>'));

      const t1 = performance.now();
      gsapSiap().then((g) => {
        if (!g) return;
        document.body.classList.add('fl-gsap'); // the theme reveals each section itself; the engine's fade stands down
        const telat = performance.now() - t1 > 800;
        main.querySelectorAll('.sec').forEach((s) => {
          if (s.hidden) return;
          const tl = g.timeline({ paused: true });
          s.querySelectorAll('[data-m]').forEach((el) => masuk(tl, el, .1));
          const kata = [...s.querySelectorAll(':scope > h2, .names, .hero-foto, .mempelai, .card, .cd, blockquote, .form, .wish-list, .story-list li, .gal')];
          if (kata.length) tl.from(kata, { y: 14, opacity: 0, stagger: { amount: .35 }, duration: .7, ease: 'power2.out', clearProps: 'opacity,transform' }, 0);
          if (telat && s.getBoundingClientRect().top < innerHeight) tl.progress(1);
          else ScrollTrigger.create({ trigger: s, start: 'top 90%', once: true, onEnter: () => tl.play() });
          ScrollTrigger.create({ trigger: s, start: 'top bottom', end: 'bottom top', toggleClass: { targets: s, className: 'fl-tampak' } });
        });
        if (sec('.fl-potret img')) g.fromTo('.fl-potret img', { yPercent: -7 }, { yPercent: 7, ease: 'none', scrollTrigger: { trigger: '.fl-potret', start: 'top bottom', end: 'bottom top', scrub: true } });
        Promise.all([document.fonts?.ready, ...[...main.querySelectorAll('img')].map((i) => i.decode?.().catch(() => {}))]).then(() => ScrollTrigger.refresh());
      });
    },
  };
};
