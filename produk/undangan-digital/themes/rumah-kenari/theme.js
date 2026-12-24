// Rumah Kenari, "Rumah di ujung taman" (24 Des 2026). Our own composition, built by RANCANGAN/undangan/film_taman.py:
// the closed garden gate with a pair of canaries on its medal is the cover; tapping opens it and the camera walks to the garden, where
// the fountain runs and the two canaries (our own brand drawing) look about. Every ornament inside is cut from that same picture.
window.UNDANGAN_TUNGGU = new Promise((ok, gagal) => {
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '../engine/film.css' });
  const milikku = document.querySelector('link[href$="themes/rumah-kenari/theme.css"]');
  milikku ? milikku.before(css) : document.head.append(css); // the theme's own rules must win
  document.head.append(Object.assign(document.createElement('script'), { src: '../engine/film.js', onload: ok, onerror: gagal }));
}).then(() => {
  const kupu = (st) => `<i class="fl-o rk-kupu" style="${st}" aria-hidden="true"><b><img src="../themes/rumah-kenari/a/kupu.webp" alt="" width="110" height="113" decoding="async"></b></i>`;
  const lis = (o) => o('untaian', 'rk-untai rk-ayun-atas', '--t:10s') + o('lis', 'fl-list fl-list-atas') + o('lis', 'fl-list fl-list-bawah');
  const pojok = (o) => o('bunga-pojok', 'rk-pojok-ki rk-ayun-atas', '--t:9s', 'kiri') + o('bunga-pojok-ka', 'rk-pojok-ka rk-ayun-atas', '--t:10s;--d:-4s', 'kanan');
  const rumpun = (o) => o('rumpun', 'rk-rumpun-ki fl-ayun', '--t:8s', 'tumbuh') + o('rumpun-ka', 'rk-rumpun-ka fl-ayun', '--t:9s;--d:-3s', 'tumbuh');
  const cemara = (o) => o('cemara', 'rk-cemara-ki fl-angin', '', 'tumbuh') + o('cemara', 'rk-cemara-ka fl-angin', '--d:-4s', 'tumbuh');
  window.UNDANGAN_THEME = DK_FILM({
    gaya: 'rumah-kenari',
    fonts: 'https://fonts.googleapis.com/css2?family=Marcellus&family=Lora:ital,wght@0,400;0,500;0,600;1,400&display=swap',
    openLabel: 'Buka Gerbang',
    gerak: 'gerbang', dalam: 'taman', bingkai: 'lengkung', hitung: 'mundur', pulang: 'taman',
    ruang: ['.sec.gallery', '.sec.gift'],
    potret: (o) => o('bunga-rapat', 'fl-potret-bunga'),
    antara: () => '<img class="rk-kenari" src="../themes/rumah-kenari/a/kenari.webp" alt="" aria-hidden="true" decoding="async">',
    hias: (o) => ({
      '.sec.quote': lis(o),
      '.sec.couple': pojok(o) + rumpun(o) + kupu('--x:8%;--y:47%'),
      '.sec.schedule': o('sulur', 'rk-sulur rk-ayun-atas', '--t:11s') + cemara(o) + o('bunga-rapat', 'rk-kaki', '', 'naik') + kupu('--x:74%;--y:44%;--t:17s'),
      '.sec.story': o('pohon-marun', 'fl-semak fl-semak-ki fl-angin', '', 'kiri') + o('pohon-hijau', 'fl-semak fl-semak-ka fl-angin', '--d:-4s', 'kanan'),
      '.sec.gallery': lis(o),
      '.sec.guide': pojok(o) + kupu('--x:44%;--y:7%'),
      '.sec.rsvp': o('kenari-taman', 'fl-wayang', '', 'naik'),
      '.sec.wishes': o('sulur', 'rk-sulur rk-ayun-atas', '--t:12s') + rumpun(o) + kupu('--x:74%;--y:10%;--t:19s'),
      '.sec.gift': lis(o),
      '.sec.closing': o('pohon-hijau', 'fl-pohon-ki fl-angin', '', 'kiri') + o('pohon-marun', 'fl-pohon-ka fl-angin', '--d:-5s', 'kanan'),
    }),
  });
});
