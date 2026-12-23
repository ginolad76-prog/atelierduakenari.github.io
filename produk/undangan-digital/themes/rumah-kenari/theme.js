// Rumah Kenari: tamu datang ke rumah besar di tengah taman, pintunya dibuka, dan aula bertangga menyambut dengan foto pasangan.
// Film pustaka studio dengan rona sendiri (atap hijau botol, dinding gading, bunga marun); hiasannya dirangkai dari beberapa keluarga. Susunan di engine/film.js.
window.UNDANGAN_TUNGGU = new Promise((ok, gagal) => {
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '../engine/film.css' });
  const milikku = document.querySelector('link[href$="themes/rumah-kenari/theme.css"]');
  milikku ? milikku.before(css) : document.head.append(css); // the theme's own rules must win
  document.head.append(Object.assign(document.createElement('script'), { src: '../engine/film.js', onload: ok, onerror: gagal }));
}).then(() => {
  const kisi = (o) => o('kisi', 'fl-list fl-list-atas') + o('kisi', 'fl-list fl-list-bawah');
  const buket = (o) => o('buket', 'rk-buket-ki fl-ayun', '--t:9s', 'naik') + o('buket-ka', 'rk-buket-ka fl-ayun', '--t:10s;--d:-4s', 'naik');
  const sulur = (o) => o('sulur', 'rk-sulur-ki fl-gantung fl-goyang', '', 'turun') + o('sulur-ka', 'rk-sulur-ka fl-gantung fl-goyang', '--d:-4s', 'turun');
  window.UNDANGAN_THEME = DK_FILM({
    gaya: 'rumah-kenari',
    fonts: 'https://fonts.googleapis.com/css2?family=Marcellus&family=Lora:ital,wght@0,400;0,500;0,600;1,400&display=swap',
    openLabel: 'Masuk ke Rumah',
    dalam: 'aula', bingkai: 'bingkai', hitung: 'jalan', pulang: 'jalan',
    ruang: ['.sec.gallery', '.sec.gift'],
    potret: (o) => o('taman', 'fl-potret-bunga'),
    hias: (o) => ({
      '.sec.quote': kisi(o),
      // garlands and vines hang from the green band above; bouquets stand at the foot
      '.sec.couple': o('untaian', 'rk-untaian fl-gantung', '', 'turun') + buket(o),
      '.sec.story': buket(o),
      '.sec.gallery': kisi(o),
      '.sec.guide': sulur(o),
      '.sec.rsvp': o('taman', 'fl-wayang', '', 'naik'),
      '.sec.wishes': buket(o),
      '.sec.gift': kisi(o),
      '.sec.closing': sulur(o),
    }),
  });
});
