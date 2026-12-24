// Serambi Malam (24 Des 2026), the Islamic theme. Our own composition, built by RANCANGAN/undangan/film_serambi.py: a garden gate by night
// with a lit star-lattice door is the cover; tapping opens it and the camera walks through to a porch over a pool, a lit mosque at its end.
// The mosque, gate, door, water and stars are drawn by our own code; every ornament inside comes from that same picture.
window.UNDANGAN_TUNGGU = new Promise((ok, gagal) => {
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '../engine/film.css' });
  const milikku = document.querySelector('link[href$="themes/serambi-malam/theme.css"]');
  milikku ? milikku.before(css) : document.head.append(css); // the theme's own rules must win
  document.head.append(Object.assign(document.createElement('script'), { src: '../engine/film.js', onload: ok, onerror: gagal }));
}).then(() => {
  const kunang = (...t) => t.map(([x, y, d]) => `<i class="fl-o sm-kunang" style="--x:${x}%;--y:${y}%;--t:${8 + d}s;--d:-${d * 1.7}s" aria-hidden="true"></i>`).join('');
  const lentera = (o, k = '') => o('lentera', `sm-lentera-ki sm-ayun ${k}`, '--t:7s') + o('lentera', `sm-lentera-ka sm-ayun ${k}`, '--t:8s;--d:-3s');
  const lis = (o) => o('lis', 'fl-list fl-list-atas') + o('lis', 'fl-list fl-list-bawah') + lentera(o);
  const pojok = (o) => o('pojok', 'sm-pojok-ki sm-ayun-atas', '--t:9s', 'kiri') + o('pojok-ka', 'sm-pojok-ka sm-ayun-atas', '--t:10s;--d:-4s', 'kanan');
  const rumpun = (o) => o('rumpun', 'sm-rumpun-ki fl-ayun', '--t:8s', 'tumbuh') + o('rumpun-ka', 'sm-rumpun-ka fl-ayun', '--t:9s;--d:-3s', 'tumbuh');
  window.UNDANGAN_THEME = DK_FILM({
    gaya: 'serambi-malam',
    fonts: 'https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&family=EB+Garamond:ital,wght@0,400;0,500;1,400;1,500&display=swap',
    openLabel: 'Buka Pintu',
    gerak: 'gerbang', dalam: 'kolam', bingkai: 'bingkai', hitung: 'tepian', pulang: 'kolam',
    ruang: ['.sec.gallery', '.sec.gift'],
    potret: (o) => o('rumpun-rapat', 'fl-potret-bunga'),
    antara: () => '<img class="sm-antara" src="../themes/serambi-malam/a/rumpun-rapat.webp" alt="" aria-hidden="true" decoding="async">',
    hias: (o) => ({
      '.sec.quote': o('lengkung', 'sm-lengkung') + o('lis', 'fl-list fl-list-bawah') + kunang([12, 62, 1], [86, 78, 4]),
      '.sec.couple': pojok(o) + rumpun(o) + kunang([10, 30, 2], [88, 46, 5], [14, 68, 3]),
      '.sec.schedule': lentera(o) + o('kurma', 'sm-kurma-ki fl-angin', '', 'tumbuh') + o('kurma', 'sm-kurma-ka fl-angin', '--d:-4s', 'tumbuh') + o('rumpun-rapat', 'sm-kaki', '', 'naik') + kunang([34, 80, 2], [66, 74, 5]),
      '.sec.story': o('cemara', 'sm-cemara-ki fl-angin', '', 'tumbuh') + o('cemara', 'sm-cemara-ka fl-angin', '--d:-4s', 'tumbuh') + kunang([40, 90, 1], [62, 84, 4]),
      '.sec.gallery': lis(o),
      '.sec.guide': lentera(o) + kunang([50, 5, 3]),
      '.sec.rsvp': o('masjid-taman', 'fl-wayang', '', 'naik') + kunang([20, 72, 1], [78, 76, 5]),
      '.sec.wishes': pojok(o) + rumpun(o) + kunang([84, 34, 2], [12, 58, 4]),
      '.sec.gift': lis(o),
      '.sec.closing': o('lengkung', 'sm-lengkung') + kunang([18, 44, 2], [80, 38, 5]),
    }),
  });
});
