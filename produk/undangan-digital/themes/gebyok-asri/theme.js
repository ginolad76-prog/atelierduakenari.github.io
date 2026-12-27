// Gebyok Asri, "Joglo di tepi telaga" (24 Des 2026). Our own composition, built by RANCANGAN/undangan/film_telaga.py:
// the closed teak doors with jasmine strings on the cover; tapping opens them (film: the doors swing in, the camera goes
// through to the joglo by the lake). Inside stays calm; the countdown and the closing are the two full scenes.
// Motion: GSAP (cdnjs) for entrances only; CSS for the slow sway from the root. Without GSAP or with reduced motion
// everything is simply shown.
(() => {
  const A = '../themes/gebyok-asri/a/';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const o = (n, cls, st = '', m = '') => `<img class="gj-o ${cls}" src="${A}${n}.webp" alt="" aria-hidden="true" decoding="async"${st ? ` style="${st}"` : ''}${m ? ` data-m="${m}"` : ''}>`;
  const video = (src, cls, poster, loop) => {
    const v = document.createElement('video');
    Object.assign(v, { muted: true, playsInline: true, loop, preload: loop ? 'none' : 'auto', poster: A + poster });
    v.className = cls; v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.src = A + src;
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
  // made while the opening runs, so the joglo is already loaded and moving when the opening hands over
  const siapkan = (nama, poster) => (film[nama] ||= { v: video(`${nama}.mp4`, `gj-film gj-film-${nama}`, poster, true), tampak: false }).v;
  document.addEventListener('visibilitychange', selaras);
  new MutationObserver(selaras).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  let filmBuka = null;
  const tanggal = (ev) => { try { return new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: ev.timezone || undefined }).format(new Date(ev.date)); } catch { return ''; } };

  window.UNDANGAN_THEME = {
    // this style's own words after answering and while there are no wishes yet (engine.js KATA)
    kata: {
      hadir: ['Sugeng rawuh,\n{nama}', 'Kursi untuk {jumlah} orang sudah disiapkan, {tanggal}. Rencananya berganti? Jawaban ini masih bisa diubah.'],
      tidak: ['Matur nuwun, {nama}', 'Kabarnya sudah kami terima. Pintu gebyoknya tetap terbuka kalau nanti bisa rawuh.'],
      kosong: ['Telaganya masih tenang', 'Satu doa dari Anda jadi riak pertama untuk {pengantin}.'],
    },
    fonts: 'https://fonts.googleapis.com/css2?family=Cormorant+SC:wght@500;600&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400&display=swap',
    openLabel: 'Buka Gebyok',
    navBawah: false,
    // check-in QR = a batik cloth hung from a carved beam; every dark module is one kawung petal
    qr: window.DK_QR && {
      svg: { light: 'transparent', gambar: DK_QR.hias({
        tinta: ['#4A1010'],
        titik: (x, y) => (x + y) % 2 ? `M${x + 1} ${y}v.42q0 .58-.58 .58h-.42v-.42q0-.58 .58-.58z` : `M${x} ${y}h.42q.58 0 .58 .58v.42h-.42q-.58 0-.58-.58z`,
        mata: '<rect x="-3" y="-3" width="6" height="6" rx="1.9" fill="none" stroke="#7A4A12"/><g fill="#4A1010"><circle r="1.25"/><circle cx="-.62" cy="-.62" r=".9"/><circle cx=".62" cy="-.62" r=".9"/><circle cx="-.62" cy=".62" r=".9"/><circle cx=".62" cy=".62" r=".9"/></g>',
      }) },
      pasang: DK_QR.pasang({ kelas: 'qb-kain', judul: 'Kain Tanda Tamu', teks: 'Tunjukkan QR di kain ini ke petugas di pintu masuk. QR ini khusus untuk Anda.',
        atas: `<i class="qb-balok"></i><img class="qb-melati" src="${A}untaian.webp" width="900" height="350" alt="" decoding="async">` }),
    },
    adegan: { partikel: '' },
    cover(cover, ev) {
      if (!reduce) { filmBuka = video('pembuka.mp4', '', 'pintu.jpg', false); filmBuka.load(); } // large: starts loading while the guest reads the cover
      if (!document.querySelector('.gj-latar')) document.body.prepend(Object.assign(document.createElement('div'), { className: 'gj-latar' }));
      cover.classList.remove('ber-foto', 'sampul-setengah', 'sampul-atas');
      cover.insertAdjacentHTML('afterbegin', `<img class="gj-pintu" src="${A}pintu.jpg" alt="" aria-hidden="true" fetchpriority="high"><i class="gj-gelap" aria-hidden="true"></i>`);
      // the jasmine strings sway while the guest reads the cover; without it the still picture stays
      if (!reduce) { const d = siapkan('pintu', 'pintu.jpg'); d.classList.add('gj-pintu'); cover.querySelector('.gj-gelap').before(d); film.pintu.tampak = true; selaras(); }
      const inner = cover.querySelector('.cover-inner');
      cover.classList.toggle('gj-panjang', (ev?.names || []).join('').length > 28); // full names run over the gunungan: darker doors
      const kicker = inner.querySelector('.cover-kicker'); kicker.hidden = false;
      // names on three lines: name, ampersand, name (built from text, never from HTML)
      const nm = inner.querySelector('.cover-names');
      if (nm && !nm.querySelector('.amp') && Array.isArray(ev?.names) && ev.names.length === 2) {
        const span = (t, c) => Object.assign(document.createElement('span'), { textContent: t, className: c });
        nm.replaceChildren(span(ev.names[0], 'gj-n'), span('&', 'amp'), span(ev.names[1], 'gj-n'));
      }
      // one name per line, so size by the longest name (the engine sizes for both on one line); words wrap, never break
      if (nm && Array.isArray(ev?.names)) {
        const pj = Math.max(...ev.names.flatMap((n) => String(n).split(/\s+/).map((w) => [...w].length)));
        nm.style.setProperty('--gj-fs', `min(60px, ${(84 / (pj * .7)).toFixed(1)}vw)`); // vw: also fits when the guest enlarges text
      }
      // top group: label, names, date; bottom group: guest and button (the doors' middle stays clear)
      const atas = document.createElement('div'); const bawah = document.createElement('div'); bawah.className = 'gj-bawah';
      inner.prepend(atas); atas.append(kicker, inner.querySelector('.cover-names'));
      if (ev?.date && !inner.querySelector('.ad-tanggal')) atas.insertAdjacentHTML('beforeend', `<p class="gj-tanggal">${tanggal(ev)}</p>`);
      inner.append(bawah); bawah.append(inner.querySelector('.cover-to'), inner.querySelector('#open'));
      const t0 = performance.now();
      gsapSiap().then((g) => {
        if (!g || performance.now() - t0 > 800 || cover.hidden) return; // arrived late: the guest already sees the cover
        const tl = g.timeline({ delay: .1 });
        tl.from([kicker, inner.querySelector('.cover-names'), atas.querySelector('.gj-tanggal')].filter(Boolean), { y: 14, opacity: 0, stagger: .14, duration: .8, ease: 'power2.out', clearProps: 'opacity,transform' }, .15);
        cover.querySelectorAll('[data-m]').forEach((el) => masuk(tl, el, .3));
        tl.from(bawah.children, { y: 12, opacity: 0, stagger: .12, duration: .6, ease: 'power2.out', clearProps: 'opacity,transform' }, .7);
      });
    },
    open(stage) {
      if (reduce) return Promise.resolve();
      return new Promise((done) => {
        stage.innerHTML = '<div class="gj-stage"><button type="button" class="gj-lewati">Lewati</button></div>';
        if (film.pintu) { film.pintu.tampak = false; selaras(); }
        const s = stage.firstElementChild, v = filmBuka || video('pembuka.mp4', '', 'pintu.jpg', false);
        s.prepend(v);
        const muatJoglo = () => { siapkan('joglo', 'akhir.jpg').preload = 'auto'; };
        v.readyState > 3 ? muatJoglo() : v.addEventListener('canplaythrough', muatJoglo, { once: true });
        let selesai = false;
        const tutup = () => {
          if (selesai) return; selesai = true;
          const c = document.querySelector('#cover'); if (c) c.style.visibility = 'hidden';
          // reached the end: hand over at once, the first screen inside is this very frame (no cut, no fade);
          // skipped early: fade, since the picture underneath differs
          if (v.ended || v.currentTime > v.duration - .15) done(); else { s.classList.add('gj-habis'); setTimeout(done, 450); }
        };
        v.playbackRate = 1.15;
        v.play().catch(tutup);
        v.addEventListener('ended', tutup); v.addEventListener('error', tutup);
        s.querySelector('.gj-lewati').onclick = tutup;
        // never stuck: on a weak signal wait while it still moves; seven still seconds and the guest goes in
        let detik = -1, macet = 0;
        const jaga = setInterval(() => { if (selesai) return clearInterval(jaga); macet = v.currentTime === detik ? macet + 1 : 0; detik = v.currentTime; if (macet > 6) tutup(); }, 1000);
      });
    },
    decorate(main, ev) {
      const sec = (q) => main.querySelector(q);
      const hias = (q, html, tempat = 'afterbegin') => sec(q)?.insertAdjacentHTML(tempat, html);
      // one continuous scene: the joglo where the opening stopped stays in place and keeps moving; scrolling melts it into the
      // teak door frame with jasmine strings, and the couple's photo and names come up in the frame's open middle
      const hero = sec('.sec.hero');
      if (hero && !main.querySelector('.gj-alam')) {
        const alam = Object.assign(document.createElement('div'), { className: 'gj-alam' });
        alam.innerHTML = `<div class="gj-rel" aria-hidden="true"><div class="gj-panggung"><div class="gj-lapis gj-lapis-joglo"></div><div class="gj-lapis gj-lapis-gebyok"></div></div></div>
          <div class="gj-pembuka" aria-hidden="true"><span class="gj-gulir">Gulir ke bawah<i></i></span></div>`;
        hero.before(alam); alam.append(hero);
        hero.classList.toggle('gj-panjang', (ev?.names || []).join('').length > 28); // full names: smaller, so they stay inside the frame
        const ajak = alam.querySelector('.gj-pembuka');
        const [joglo, gebyok] = alam.querySelectorAll('.gj-lapis');
        if (!reduce) { joglo.append(siapkan('joglo', 'akhir.jpg')); gebyok.append(siapkan('gebyok', 'gebyok.jpg')); film.gebyok.v.preload = 'auto'; }
        const batas = (x) => Math.min(1, Math.max(0, x));
        const gulir = () => {
          const r = alam.getBoundingClientRect(), p = -r.top / innerHeight, ada = r.bottom > 0;
          const lebur = batas((p - .2) / .5);
          ajak.style.opacity = batas(1 - p * 4); gebyok.style.opacity = lebur; hero.style.opacity = batas((p - .45) / .4);
          if (!reduce) { film.joglo.tampak = ada && lebur < 1; film.gebyok.tampak = ada && lebur > 0; selaras(); }
        };
        let antre = 0;
        const minta = () => { antre ||= requestAnimationFrame(() => { antre = 0; gulir(); }); };
        addEventListener('scroll', minta, { passive: true }); addEventListener('resize', minta); gulir();
      }
      const pojok = (q) => hias(q, o('bunga-pojok', 'gj-pojok-ki gj-ayun-atas', '--t:9s', 'kiri') + o('bunga-pojok-ka', 'gj-pojok-ka gj-ayun-atas', '--t:10s;--d:-4s', 'kanan'));
      const rumpun = (q) => hias(q, o('rumpun', 'gj-tangkai-ki gj-ayun', '--t:8s', 'tumbuh') + o('rumpun-ka', 'gj-tangkai-ka gj-ayun', '--t:9s;--d:-3s', 'tumbuh'));
      // a butterfly wanders over the paper; never drawn when the guest asked for less motion
      const kupu = (q, st) => reduce || hias(q, `<i class="gj-o gj-kupu" style="${st}" aria-hidden="true"><b><img src="${A}kupu.webp" alt="" width="110" height="113" decoding="async"></b></i>`);
      // couple: flowers hang in the upper corners and grow at the foot; the pair of swans swims between the two of them
      pojok('.sec.couple'); rumpun('.sec.couple'); kupu('.sec.couple', '--x:8%;--y:47%');
      const dua = main.querySelectorAll('#couple-row .mempelai');
      if (dua.length === 2) dua[0].insertAdjacentHTML('afterend', `<img class="gj-angsa" src="${A}angsa.webp" alt="" aria-hidden="true" width="460" height="190" decoding="async">`);
      // verse: teak carving above and below the maroon band
      const ukir = (q) => hias(q, o('untaian', 'gj-untai gj-ayun-atas', '--t:10s') + o('list-ukir', 'gj-list gj-list-atas') + o('list-ukir', 'gj-list gj-list-bawah'));
      ukir('.sec.quote');
      // countdown: the same painting, closer to the joglo, moving while seen
      const cd = sec('.sec.countdown');
      if (cd && !reduce) {
        const v = siapkan('adegan', 'adegan.jpg'); v.classList.add('gj-o', 'gj-adegan'); cd.prepend(v);
        new IntersectionObserver(([en]) => { film.adegan.tampak = en.isIntersecting; selaras(); }).observe(cd);
      }
      if (cd && sec('#ics')) {
        const k = Object.assign(document.createElement('button'), { type: 'button', className: 'btn gj-kalender', textContent: 'Simpan ke kalender' });
        k.addEventListener('click', () => sec('#ics').click()); sec('#cd').after(k);
      }
      // one full screen of the couple between the practical part and their story
      const f = ev?.tanpa_foto === true ? null : ev?.photos?.cover;
      if (f && /^(https:|\.\.\/)/.test(f.src || '') && sec('.sec.schedule')) {
        const pt = Object.assign(document.createElement('div'), { className: 'gj-potret' });
        const im = Object.assign(new Image(), { alt: f.alt || '', src: f.src, loading: 'lazy', decoding: 'async' }); im.style.objectPosition = f.pos || '50% 30%';
        const t = Object.assign(document.createElement('p'), { className: 'gj-potret-kata', textContent: tanggal(ev) });
        const nm = Object.assign(document.createElement('span'), { textContent: (ev.names || []).join(' & ') }); t.prepend(nm);
        pt.append(im, t); pt.insertAdjacentHTML('beforeend', o('bunga-rapat', 'gj-potret-bunga')); sec('.sec.schedule').after(pt);
      }
      // the lower half keeps the painting's company: maroon rooms with carved edges, trees and flowers in between
      ['.sec.gallery', '.sec.gift'].forEach((q) => { sec(q)?.classList.add('gj-marun'); ukir(q); });
      pojok('.sec.schedule'); rumpun('.sec.schedule'); kupu('.sec.schedule', '--x:44%;--y:5%;--t:17s');
      hias('.sec.story', o('pohon-marun', 'gj-semak gj-semak-ki gj-angin', '', 'kiri') + o('pohon-rindang', 'gj-semak gj-semak-ka gj-angin', '--d:-4s', 'kanan'));
      hias('.sec.guide', o('pohon-marun', 'gj-pohon-ki gj-angin', '', 'kiri') + o('pohon-rindang', 'gj-pohon-ka gj-angin', '--d:-4s', 'kanan')); kupu('.sec.guide', '--x:44%;--y:7%');
      hias('.sec.rsvp', o('wayang-taman', 'gj-wayang', '', 'naik'));
      rumpun('.sec.wishes'); kupu('.sec.wishes', '--x:74%;--y:10%;--t:19s');
      if (!sec('.gj-potret')) hias('.sec.schedule', `<div class="gj-o gj-kaki" data-m="naik"><img src="${A}bunga-rapat.webp" alt="" decoding="async"></div>`);
      // closing: back home; the joglo comes up out of the paper, moving, as it was at the start
      const tutupan = sec('.sec.closing');
      if (tutupan) {
        hias('.sec.closing', o('pohon-rindang', 'gj-pohon-ki gj-angin', '', 'kiri') + o('pohon-marun', 'gj-pohon-ka gj-angin', '--d:-5s', 'kanan'));
        const kaki = Object.assign(document.createElement('div'), { className: 'gj-pulang' }); kaki.setAttribute('aria-hidden', 'true');
        if (!reduce) { film.pulang = { v: video('joglo.mp4', 'gj-film', 'akhir.jpg', true), tampak: false }; kaki.append(film.pulang.v);
          new IntersectionObserver(([en]) => { film.pulang.tampak = en.isIntersecting; selaras(); }).observe(kaki); }
        tutupan.append(kaki);
      }
      main.querySelectorAll('.sec:not(.quote):not(.countdown) h2').forEach((h) => h.insertAdjacentHTML('afterend', '<i class="gj-garis" aria-hidden="true"></i>'));

      const t1 = performance.now();
      gsapSiap().then((g) => {
        if (!g) return;
        document.body.classList.add('gj-gsap'); // the theme reveals each section itself; the engine's fade stands down
        const telat = performance.now() - t1 > 800;
        main.querySelectorAll('.sec').forEach((s) => {
          if (s.hidden) return;
          const tl = g.timeline({ paused: true });
          s.querySelectorAll('[data-m]').forEach((el) => masuk(tl, el, .1));
          const kata = [...s.querySelectorAll(':scope > h2, .names, .hero-foto, .mempelai, .card, .cd, blockquote, .form, .wish-list, .story-list li, .gal')];
          if (kata.length) tl.from(kata, { y: 14, opacity: 0, stagger: { amount: .35 }, duration: .7, ease: 'power2.out', clearProps: 'opacity,transform' }, 0);
          if (telat && s.getBoundingClientRect().top < innerHeight) tl.progress(1);
          else ScrollTrigger.create({ trigger: s, start: 'top 90%', once: true, onEnter: () => tl.play() });
          ScrollTrigger.create({ trigger: s, start: 'top bottom', end: 'bottom top', toggleClass: { targets: s, className: 'gj-tampak' } });
        });
        if (sec('.gj-potret img')) g.fromTo('.gj-potret img', { yPercent: -7 }, { yPercent: 7, ease: 'none', scrollTrigger: { trigger: '.gj-potret', start: 'top bottom', end: 'bottom top', scrub: true } });
        Promise.all([document.fonts?.ready, ...[...main.querySelectorAll('img')].map((i) => i.decode?.().catch(() => {}))]).then(() => ScrollTrigger.refresh());
      });
    },
  };
})();
