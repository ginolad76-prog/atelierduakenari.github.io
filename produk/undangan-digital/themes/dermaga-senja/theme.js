// Dermaga Senja (26 Des 2026), the Bugis theme. Our own composition, built by RANCANGAN/undangan/film_dermaga_tema.py and ruang_dermaga.py: a
// walasuji bamboo gate at dusk is the cover; tapping walks the guest down the pier to the stilt house. Scrolling then goes through the house in
// the order a guest would: the lamming in the middle room (photo and names), the bosara feast (countdown), the back terrace over the sea (closing).
window.UNDANGAN_TUNGGU = new Promise((ok, gagal) => {
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '../engine/film.css' });
  const milikku = document.querySelector('link[href$="themes/dermaga-senja/theme.css"]');
  milikku ? milikku.before(css) : document.head.append(css); // the theme's own rules must win
  document.head.append(Object.assign(document.createElement('script'), { src: '../engine/film.js', onload: ok, onerror: gagal }));
}).then(() => {
  const cahaya = (...t) => t.map(([x, y, d]) => `<i class="fl-o ds-cahaya" style="--x:${x}%;--y:${y}%;--t:${8 + d}s;--d:-${d * 1.7}s" aria-hidden="true"></i>`).join('');
  const lampion = (o) => o('lampion', 'ds-lampion-ki ds-ayun', '--t:7s') + o('lampion', 'ds-lampion-ka ds-ayun', '--t:8s;--d:-3s');
  const renda = (o) => o('renda', 'ds-renda');
  const pojok = (o) => o('pojok', 'ds-pojok-ki ds-ayun-atas', '--t:9s', 'kiri') + o('pojok-ka', 'ds-pojok-ka ds-ayun-atas', '--t:10s;--d:-4s', 'kanan');
  const rumpun = (o) => o('rumpun', 'ds-rumpun-ki fl-angin', '', 'tumbuh') + o('rumpun-ka', 'ds-rumpun-ka fl-angin', '--d:-3s', 'tumbuh');
  window.UNDANGAN_THEME = DK_FILM({
    gaya: 'dermaga-senja',
    fonts: 'https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&family=Marcellus&family=Pinyon+Script&display=swap',
    openLabel: 'Masuk lewat dermaga',
    gerak: 'gerbang', dalam: 'rumah', bingkai: 'tengah', hitung: 'makan', pulang: 'belakang',
    ruang: ['.sec.gallery', '.sec.gift'],
    potret: (o) => o('rumpun-rapat', 'fl-potret-bunga'),
    antara: () => '<img class="ds-antara" src="../themes/dermaga-senja/a/bosara.webp" width="900" height="413" alt="" aria-hidden="true" decoding="async">',
    hias: (o) => ({
      '.sec.quote': renda(o) + lampion(o) + cahaya([12, 62, 1], [86, 78, 4]),
      '.sec.couple': pojok(o) + rumpun(o) + cahaya([10, 30, 2], [88, 46, 5], [14, 68, 3]),
      '.sec.schedule': renda(o) + lampion(o) + o('rumpun-rapat', 'ds-kaki', '', 'naik') + cahaya([34, 80, 2], [66, 74, 5]),
      '.sec.story': o('pinisi', 'ds-pinisi', '', 'kiri') + o('rumpun-ka', 'ds-rumpun-ka fl-angin', '--d:-3s', 'tumbuh') + cahaya([40, 90, 1], [62, 84, 4]),
      '.sec.gallery': renda(o) + lampion(o),
      '.sec.guide': pojok(o) + o('rumpun-rapat', 'ds-kaki', '', 'naik') + cahaya([50, 5, 3], [30, 92, 1], [70, 88, 5]),
      '.sec.rsvp': o('rumah-dermaga', 'fl-wayang', '', 'naik') + cahaya([20, 62, 1], [78, 66, 5]),
      '.sec.gift': renda(o) + lampion(o) + o('bosara', 'ds-bosara', '', 'naik'),
      '.sec.wishes': pojok(o) + rumpun(o) + cahaya([84, 34, 2], [12, 58, 4]),
      '.sec.closing': renda(o) + lampion(o) + cahaya([18, 44, 2], [80, 38, 5]),
    }),
  });
});
