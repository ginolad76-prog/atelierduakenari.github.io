// Mesin adegan: lapisan gambar + kamera + partikel untuk semua gaya.
// - Semua gaya: partikel ringan sesuai gaya, bagian isi muncul saat digulir, ledakan kecil saat layar diketuk,
//   tombol "Dress code" mengambang, tombol untuk menghentikan gerak hiasan. Tampilan lama tidak diubah.
// - Gaya yang punya themes/<gaya>/adegan/latar.webp (dan tercatat di PUNYA_LATAR) mendapat adegan penuh: sampul berlapis dengan parallax
//   (sentuhan + kemiringan HP), pembuka, dan adegan per bagian. Nama lapisan standar (produk/PROMPT-AI-ADEGAN.md):
//   latar, tengah-kiri, tengah-kanan, depan, pintu, acara (latar bagian jadwal), penutup (latar bagian akhir),
//   tepi (tanaman di sisi; dicerminkan ke kanan), bawah (bunga di tepi bawah), burung (kawanan burung, topeng alpha).
//   Semua selain latar opsional.
// - Gaya mengatur lewat theme.adegan = {
//     pembuka: 'lapis' | 'pintu' | 'tirai' | 'terbelah' | false,   false = pakai pembuka bawaan gaya (misalnya Pixel)
//     tutup: 1500,            lama (ms) sampul menutup diri pada pembuka 'lapis' (gaya menganimasikan .cover.ad-pudar)
//     lambang: '<i …></i>',   lambang kecil di atas judul adegan pembuka (HTML milik gaya, bukan data acara)
//     gerak: true,            tiap elemen bagian isi masuk sendiri (judul turun, foto membesar, kartu dari sisi, teks naik)
//     partikel: 'kelopak+burung' | …,   lapisan: ['latar', 'acara', …] (file yang benar-benar ada, supaya tidak ada 404) }
//   'lapis' (pola undangan terbaik di pasar): sampul menutup diri, lalu bagian pertama undangan adalah adegan lukis penuh
//   layar yang hidup: latar mundur pelan, tanaman tepi tersibak ke kiri-kanan, bunga bawah naik, burung melintas,
//   lalu judul muncul berurutan (lambang, label, nama, tanggal).
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PARTIKEL = {
    // No birds by default: generic wedding symbols (doves, rings, roses) are out (brand/BELAJAR-REFERENSI.md). 'burung' stays opt-in.
    jawa: 'kelopak', 'jawa-keraton': 'kelopak', bugis: 'kelopak', banjar: 'kelopak', 'kutai-dayak': null,
    peranakan: 'kelopak', islami: 'bintang', 'cat-air': 'kelopak', scrapbook: 'kelopak', surat: 'kelopak', minimal: null,
    pesta: 'konfeti', 'ulang-tahun-anak': 'konfeti', bioskop: 'bintang', vinyl: 'not', pixel: 'hati',
  };
  // Styles that own adegan/latar.webp; the others are not probed, so no 404. uji-muat.mjs checks this list against the folders.
  const PUNYA_LATAR = new Set(['banjar', 'bugis', 'cat-air', 'islami', 'jawa', 'kutai-dayak', 'peranakan', 'scrapbook', 'surat']);
  const ada = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(true); i.onerror = () => ok(false); i.src = src; });
  const css = (href) => { if (!document.querySelector(`link[href="${href}"]`)) document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'stylesheet', href })); };
  const namaBertumpuk = (names) => names.map((n) => `<span class="ad-n" aria-hidden="true">${esc(n)}</span>`).join('<span class="ad-dan" aria-hidden="true">&amp;</span>');
  // "Minggu · 6 Juni 2027" (kapital lewat CSS); kosong bila tanggal tidak sah
  const barisTanggal = (e) => {
    const t = new Date(e.date);
    if (!e.date || isNaN(t)) return '';
    const f = (o) => new Intl.DateTimeFormat('id-ID', { timeZone: e.timezone || 'Asia/Makassar', ...o }).format(t);
    return `<p class="ad-tanggal">${esc(f({ weekday: 'long' }))} · ${esc(f({ day: 'numeric', month: 'long', year: 'numeric' }))}</p>`;
  };

  // ---------- semua gaya ----------
  function partikel(jenis) {
    if (reduce || !jenis) return;
    const satu = (j, i) => {
      if (j === 'burung') return `<b class="ad-burung" style="top:${12 + i * 9}%;animation-delay:${i * 9}s;animation-duration:${26 + i * 5}s"></b>`;
      if (j === 'bintang') return `<i class="ad-p ad-bintang" style="left:${(i * 37) % 100}%;top:${(i * 53) % 100}%;animation-delay:${(i % 5) * .7}s"></i>`;
      return `<i class="ad-p ad-${j}" style="left:${(i * 13 + 5) % 100}%;animation-delay:${i * 1.6}s;animation-duration:${11 + (i % 4) * 2}s">${j === 'not' ? (i % 2 ? '♪' : '♫') : ''}</i>`;
    };
    // Content area: a few particles behind the text and cards. Birds fly only over the cover (see burungSampul).
    const html = jenis.split('+').filter((j) => j !== 'burung').map((j) => Array.from({ length: j === 'bintang' ? 10 : 6 }, (_, i) => satu(j, i)).join('')).join('');
    if (html) document.body.insertAdjacentHTML('beforeend', `<div class="ad-partikel" aria-hidden="true">${html}</div>`);
  }
  function burungSampul(cover, jenis) {
    if (reduce || !(jenis || '').split('+').includes('burung')) return;
    cover.insertAdjacentHTML('beforeend', `<div class="ad-langit" aria-hidden="true">${[0, 1, 2].map((i) => `<b class="ad-burung" style="top:${8 + i * 7}%;animation-delay:${i * 4}s;animation-duration:${20 + i * 4}s;scale:${1 - i * .2}"></b>`).join('')}</div>`);
  }

  function muncul(main, gerak, lapis) {
    if (reduce || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((list) => list.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('ad-in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
    if (!gerak) { main.querySelectorAll('.sec:not(.hero)').forEach((s) => { s.classList.add('ad-muncul'); io.observe(s); }); return; }
    // Each element enters on its own when it scrolls into view (pattern of the best invitations on the market, slow and calm).
    // With the 'lapis' opening the hero is no longer the first screen, so its parts animate too.
    const JENIS = [
      ['h2', 'turun'], ['.bingkai,.sched-foto,.gal figure,.qr-box,.vid figure,.monogram,.lencana,.qris,.tgl-besar', 'zoom'],
      ['.card,.mempelai,.story-list li,.wish-list li,.rundown li', 'sisi'],
      ['blockquote,h3,p,.cd,.form,.btn,.share-row,.jump a', 'naik'],
    ];
    main.querySelectorAll(lapis ? '.sec:not(.ad-pembuka)' : '.sec:not(.hero):not(.ad-pembuka)').forEach((sec) => {
      const sudah = []; let sisi = 0;
      for (const [sel, jenis] of JENIS) {
        sec.querySelectorAll(sel).forEach((el) => {
          if (sudah.some((x) => x.contains(el) || el.contains(x)) || el.closest('[hidden],.hp,.lightbox')) return;
          sudah.push(el);
          const j = jenis === 'sisi' ? (sisi++ % 2 ? 'kanan' : 'kiri') : jenis;
          el.classList.add('ad-g', `ad-g-${j}`);
          io.observe(el);
        });
      }
    });
  }

  function ketuk(main, jenis) {
    if (reduce) return;
    const j = (jenis || 'kelopak').split('+')[0] === 'burung' ? 'kelopak' : (jenis || 'kelopak').split('+')[0];
    main.addEventListener('pointerdown', (e) => {
      if (document.body.classList.contains('ad-diam') || e.target.closest('a,button,input,textarea,select,label,.hub-board')) return;
      const box = document.createElement('div'); box.className = 'ad-ledak'; box.setAttribute('aria-hidden', 'true');
      box.style.left = `${e.clientX}px`; box.style.top = `${e.clientY}px`;
      box.innerHTML = Array.from({ length: 8 }, (_, i) => `<i class="ad-${j === 'not' ? 'kelopak' : j}" style="--a:${i * 45}deg"></i>`).join('');
      document.body.appendChild(box); setTimeout(() => box.remove(), 900);
    });
  }

  function tombolDress(main, ev) {
    const guide = main.querySelector('.sec.guide');
    if (!ev.dress_code || !guide || guide.hidden || document.querySelector('.ad-dress')) return;
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ad-dress ad-dress-tunggu', textContent: 'Dress code' }); // starts hidden; shown once the names scroll away
    b.onclick = () => guide.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    document.body.appendChild(b);
    // waits while the opening names or the closing (names, share buttons) are on screen, so it never sits on them
    const jaga = [main.querySelector('.sec.hero'), main.querySelector('.sec.share')].filter(Boolean), tampak = new Set();
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((l) => {
        l.forEach((e) => (e.isIntersecting ? tampak.add(e.target) : tampak.delete(e.target)));
        b.classList.toggle('ad-dress-tunggu', tampak.size > 0);
      }, { threshold: .15 });
      jaga.forEach((x) => io.observe(x));
    } else b.classList.remove('ad-dress-tunggu');
  }

  // Hiasan yang bergerak terus (kelopak, burung, bunga bergoyang) harus bisa dihentikan tamu.
  function tombolGerak() {
    if (reduce || document.querySelector('.ad-gerak')) return;
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ad-gerak', innerHTML: '<span aria-hidden="true"></span>' });
    const atur = (diam) => {
      document.body.classList.toggle('ad-diam', diam);
      b.setAttribute('aria-pressed', String(diam));
      b.setAttribute('aria-label', diam ? 'Jalankan lagi gerak hiasan' : 'Hentikan gerak hiasan');
      b.title = diam ? 'Jalankan lagi gerak hiasan' : 'Hentikan gerak hiasan';
    };
    atur(false);
    b.onclick = () => atur(!document.body.classList.contains('ad-diam'));
    document.body.appendChild(b);
  }

  // ---------- adegan penuh ----------
  const lapisan = (base, punya) => `<div class="ad-scene" aria-hidden="true">
    <img class="ad-l ad-latar" src="${base}latar.webp" alt="" decoding="async">
    ${punya['tengah-kiri'] ? `<img class="ad-l ad-tengah ad-tengah-kiri" src="${base}tengah-kiri.webp" alt="" decoding="async">` : ''}
    ${punya['tengah-kanan'] ? `<img class="ad-l ad-tengah ad-tengah-kanan" src="${base}tengah-kanan.webp" alt="" decoding="async">` : ''}
    ${punya.depan ? `<img class="ad-l ad-depan" src="${base}depan.webp" alt="" decoding="async">` : ''}</div>`;

  function parallax(root) {
    if (reduce) return;
    const set = (x, y) => { root.style.setProperty('--px', x.toFixed(3)); root.style.setProperty('--py', y.toFixed(3)); };
    root.addEventListener('pointermove', (e) => set(e.clientX / innerWidth - 0.5, e.clientY / innerHeight - 0.5), { passive: true });
    addEventListener('deviceorientation', (e) => { if (e.gamma != null) set(Math.max(-1, Math.min(1, e.gamma / 30)) / 2, Math.max(-1, Math.min(1, (e.beta - 45) / 30)) / 2); }, { passive: true });
  }

  // 'lapis': the cover closes itself (the style animates .cover.ad-pudar); the first section of the invitation is the
  // living painted scene (adeganPembuka), which fades in once the engine shows the content.
  const pembukaLapis = (cfg) => (stage) => new Promise((done) => {
    document.getElementById('cover').classList.add('ad-pudar'); stage.style.pointerEvents = 'none';
    setTimeout(done, cfg.tutup || 750);
  });
  function adeganPembuka(main, base, punya, ev, cfg) {
    if (main.querySelector('.ad-pembuka')) return;
    const img = (n, cls) => `<img class="${cls}" src="${base}${n}.webp" alt="" decoding="async">`;
    main.insertAdjacentHTML('afterbegin', `<section class="sec ad-pembuka" aria-labelledby="ad-buka-nama">
      <div class="ad-buka-scene" aria-hidden="true">${img('latar', 'ad-buka-latar')}
        ${punya.burung ? `<i class="ad-buka-burung" style="--burung:url(${base}burung.webp)"></i>` : ''}
        ${punya.rumah ? img('rumah', 'ad-buka-rumah') : ''}
        ${punya.tepi ? img('tepi', 'ad-buka-tepi ad-buka-kiri') + img('tepi', 'ad-buka-tepi ad-buka-kanan') : ''}
        ${punya.bawah ? img('bawah', 'ad-buka-bawah') : ''}</div>
      <div class="ad-buka-judul">${cfg.lambang ? `<div class="ad-buka-lambang" aria-hidden="true">${cfg.lambang}</div>` : ''}
        <p class="ad-buka-label">${esc(ev.label || ({ birthday: 'Undangan Ulang Tahun', religious_family: 'Undangan Syukuran', milestone: 'Undangan Perayaan', corporate_community: 'Undangan Acara' })[ev.jenis] || 'Undangan Pernikahan')}</p>
        <h2 class="ad-buka-nama" id="ad-buka-nama" aria-label="${esc(ev.names.join(' dan '))}">${namaBertumpuk(ev.names)}</h2>
        ${barisTanggal(ev)}</div>
      <p class="ad-buka-ajak" aria-hidden="true"><span>Geser ke atas</span></p></section>`);
    // While the scene fills the screen, floating pills step aside (CSS: .ad-di-adegan).
    document.body.classList.add('ad-di-adegan');
    if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => document.body.classList.toggle('ad-di-adegan', en.intersectionRatio > 0.45), { threshold: [0, 0.45, 1] }).observe(main.querySelector('.ad-pembuka'));
  }

  function pembuka(cara, base, punya, ev, cfg) {
    if (cara === 'lapis') return pembukaLapis(cfg);
    return (stage) => new Promise((done) => {
      const tutup = cara === 'pintu' ? `<div class="ad-pintu ad-kiri"><img src="${base}pintu.webp" alt=""></div><div class="ad-pintu ad-kanan"><img src="${base}pintu.webp" alt=""></div>`
        : cara === 'tirai' ? '<div class="ad-tirai ad-kiri"></div><div class="ad-tirai ad-kanan"></div>'
        : `<div class="ad-belah ad-kiri"><img src="${base}latar.webp" alt=""></div><div class="ad-belah ad-kanan"><img src="${base}latar.webp" alt=""></div>`;
      stage.innerHTML = `<div class="ad-stage ad-buka-${cara}">${lapisan(base, punya)}
        <p class="ad-judul"><small>${esc(ev.label || 'The Wedding of')}</small>${ev.names.map((n) => `<b class="ad-n">${esc(n)}</b>`).join('<span>&amp;</span>')}</p>${tutup}</div>`;
      const s = stage.firstElementChild;
      const imgs = [...s.querySelectorAll('img')].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))).filter(Boolean);
      Promise.race([Promise.all(imgs), new Promise((r) => setTimeout(r, 1200))]).then(() => {
        requestAnimationFrame(() => setTimeout(() => s.classList.add('ad-jalan'), 300));
        setTimeout(done, 3800);
      });
    });
  }

  function adeganBagian(main, base, daftar) {
    const BAGIAN = Object.fromEntries(Object.entries({ hero: 'latar.webp', schedule: 'acara.webp', share: 'penutup.webp' })
      .filter(([, f]) => !daftar || daftar.includes(f.replace('.webp', ''))));
    const pasang = async (sec, file) => { if (await ada(base + file)) { sec.style.setProperty('--adegan', `url("${base}${file}")`); sec.classList.add('ad-ber-adegan'); } };
    const io = 'IntersectionObserver' in window ? new IntersectionObserver((list) => list.forEach((en) => {
      if (en.isIntersecting) { pasang(en.target, BAGIAN[en.target.dataset.adegan]); io.unobserve(en.target); }
    }), { rootMargin: '400px 0px' }) : null;
    for (const [cls, file] of Object.entries(BAGIAN)) {
      const sec = main.querySelector(`.sec.${cls}`); if (!sec) continue;
      sec.dataset.adegan = cls; io ? io.observe(sec) : pasang(sec, file);
    }
  }

  async function pasang(ev, theme) {
    css('../engine/adegan.css');
    const cfg = theme.adegan || {};
    const jenis = 'partikel' in cfg ? cfg.partikel : Object.hasOwn(PARTIKEL, ev.style) ? PARTIKEL[ev.style] : 'kelopak';
    const base = `../themes/${ev.style}/adegan/`;
    const latar = PUNYA_LATAR.has(ev.style) && await ada(base + 'latar.webp');
    // theme.adegan.lapisan = ['latar', 'acara', 'tepi', ...]: the files this style really has, so nothing else is fetched (no 404s).
    const daftar = Array.isArray(cfg.lapisan) ? cfg.lapisan : null;
    const nama = ['tengah-kiri', 'tengah-kanan', 'depan', 'pintu', 'rumah', 'tepi', 'bawah', 'burung'];
    const punya = {};
    if (latar) (await Promise.all(nama.map((n) => (daftar ? daftar.includes(n) : ada(`${base}${n}.webp`))))).forEach((ok, i) => { punya[nama[i]] = ok; });
    const lapis = latar && cfg.pembuka === 'lapis';
    if (lapis) document.body.classList.add('ad-lapis');

    const lamaDecorate = theme.decorate;
    theme.decorate = (main, e) => {
      lamaDecorate?.(main, e);
      // The scene carries the title, so it is content: it is shown (still) under reduced motion too.
      if (lapis) adeganPembuka(main, base, punya, e, cfg);
      muncul(main, cfg.gerak === true, lapis); partikel(jenis); ketuk(main, jenis); tombolDress(main, e); tombolGerak();
      // In 'lapis' mode the painting already fills the opening scene, so the hero panel does not repeat it.
      if (latar) adeganBagian(main, base, lapis ? (daftar || ['acara', 'penutup']).filter((n) => n !== 'latar') : daftar);
    };
    const coverAsal = theme.cover;
    theme.cover = (cover, e) => { coverAsal?.(cover, e); burungSampul(cover, jenis); };
    if (!latar) return false;

    document.body.classList.add('ad-aktif');
    const lamaCover = theme.cover;
    // Longest name sets --ad-len, so a normal name shrinks to one line (same rule on the cover and the scene title).
    // A very long name (more than 14 letters) wraps at its spaces instead; then the longest word sets the size.
    const kata = Math.max(...ev.names.flatMap((n) => String(n).split(/\s+/).map((w) => [...w].length)));
    document.documentElement.style.setProperty('--ad-len', Math.max(5, kata, Math.min(14, ...[Math.max(...ev.names.map((n) => [...String(n)].length))])));
    theme.cover = (cover, e) => {
      lamaCover?.(cover, e); cover.insertAdjacentHTML('afterbegin', lapisan(base, punya)); cover.classList.add('ad-cover'); parallax(cover);
      // The cover names use the same stacked layout as the scene title, so they read as one title.
      const nm = cover.querySelector('.cover-names');
      if (nm) {
        nm.setAttribute('aria-label', e.names.join(' dan '));
        nm.innerHTML = namaBertumpuk(e.names);
        nm.insertAdjacentHTML('afterend', barisTanggal(e));
      }
    };
    if (cfg.pembuka !== false) {
      const cara = cfg.pembuka || (punya.pintu ? 'pintu' : 'terbelah');
      const asal = pembuka(cara === 'pintu' && !punya.pintu ? 'tirai' : cara, base, punya, ev, cfg);
      // theme.adegan.gerbang(stage, ev, guest): the style's own gate runs first (e.g. a book or a chart that opens), then the scene opening
      theme.open = cfg.gerbang ? async (st, e, g) => { await cfg.gerbang(st, e, g); return asal(st, e, g); } : asal;
    }
    return true;
  }

  window.DK_ADEGAN = { pasang };
})();
