// Kereta Malam (27 Des 2026): a wedding on a night train. Our own 3D station and carriage, built by RANCANGAN/undangan/kereta/; what passes the
// windows are recoloured 1869 lithographs of Java (SUMBER.md). The couple's names are on the station sign. Tapping opens the gate and the carriage
// doors and the camera boards the train in one take. Scrolling is the ride: photo between two windows, dining car (countdown), morning station (closing).
window.UNDANGAN_TUNGGU = new Promise((ok, gagal) => {
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '../engine/film.css' });
  const milikku = document.querySelector('link[href$="themes/kereta-malam/theme.css"]');
  milikku ? milikku.before(css) : document.head.append(css); // the theme's own rules must win
  document.head.append(Object.assign(document.createElement('script'), { src: '../engine/film.js', onload: ok, onerror: gagal }));
}).then(() => {
  const tenda = (o) => o('tenda', 'km-tenda'), busur = (o) => o('busur', 'km-busur', '', 'turun');
  const pojok = (o) => o('pojok', 'km-pojok-ki km-ayun', '--w:9s', 'kiri') + o('pojok-ka', 'km-pojok-ka km-ayun', '--w:10s;--d:-4s', 'kanan');
  const buket = (o) => o('buket', 'km-buket-ki fl-angin', '', 'tumbuh') + o('buket-ka', 'km-buket-ka fl-angin', '--d:-3s', 'tumbuh');
  const malam = (o) => '<i class="fl-o km-rel" aria-hidden="true"></i>' + o('kereta', 'km-kereta') + o('rumpun', 'km-tanggul');
  window.UNDANGAN_THEME = DK_FILM({
    gaya: 'kereta-malam',
    fonts: 'https://fonts.googleapis.com/css2?family=Cabin:ital,wght@0,400;0,500;0,700;1,400&family=Federo&family=Marcellus&display=swap',
    openLabel: 'Naik ke Kereta',
    papan: [[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7966,0.1312],[0.7967,0.1312],[0.7967,0.1313],[0.7968,0.1313],[0.7969,0.1313],[0.797,0.1313],[0.7971,0.1314],[0.7973,0.1314],[0.7975,0.1315],[0.7977,0.1316],[0.798,0.1317],[0.7983,0.1318],[0.7986,0.1319],[0.7989,0.132],[0.7993,0.1321],[0.7998,0.1323],[0.8003,0.1324],[0.8008,0.1326],[0.8014,0.1328],[0.802,0.133],[0.8027,0.1332],[0.8034,0.1335],[0.8042,0.1337],[0.805,0.134],[0.8059,0.1343],[0.8069,0.1346],[0.8079,0.135],[0.809,0.1353],[0.8101,0.1357],[0.8113,0.1361],[0.8126,0.1365],[0.8139,0.137],[0.8154,0.1374],[0.8168,0.1379],[0.8184,0.1385],[0.8201,0.139],[0.8218,0.1396],[0.8236,0.1402],[0.8255,0.1408],[0.8275,0.1415],[0.8295,0.1422],[0.8317,0.1429],[0.834,0.1436],[0.8363,0.1444],[0.8388,0.1452],[0.8413,0.1461],[0.844,0.147],[0.8468,0.1479],[0.8498,0.1488],[0.8528,0.1498],[0.856,0.1509],[0.8593,0.152],[0.8628,0.1531],[0.8664,0.1543],[0.8702,0.1555],[0.8741,0.1567],[0.8782,0.158],[0.8825,0.1594],[0.887,0.1608],[0.8917,0.1623],[0.8966,0.1638],[0.9017,0.1654],[0.907,0.167],[0.9126,0.1687],[0.9184,0.1705],[0.9245,0.1724],[0.9308,0.1743],[0.9374,0.1763],[0.9443,0.1783],[0.9515,0.1805],[0.959,0.1827],[0.9669,0.185],[0.9751,0.1875],[0.9836,0.19],[0.9925,0.1926],[1.0018,0.1953],[1.0115,0.1981],[1.0216,0.2011],[1.0321,0.2042],[1.043,0.2074],[1.0543,0.2107],[1.0662,0.2142],[1.0785,0.2179],[1.0913,0.2217],[1.1046,0.2256],[1.1185,0.2298],[1.1329,0.2341],[1.1479,0.2387],[1.1635,0.2435],[1.1798,0.2485],[1.1968,0.2537],[1.2145,0.2592],[1.2329,0.265],[1.2522,0.2711],[1.2723,0.2775],[1.2933,0.2843],[1.3153,0.2914],[1.3384,0.299]],
    gerak: 'stasiun', dalam: 'salon', bingkai: 'jendela', hitung: 'makan', pulang: 'pagi',
    ruang: ['.sec.gallery', '.sec.gift'],
    potret: (o) => o('rumpun', 'fl-potret-bunga'),
    antara: () => '<img class="km-antara" src="../themes/kereta-malam/a/untai.webp" width="900" height="300" alt="" aria-hidden="true" decoding="async">',
    hias: (o) => ({
      '.sec.quote': tenda(o) + o('untai', 'km-untai km-ayun', '--w:11s', 'turun') + malam(o),
      '.sec.couple': pojok(o) + buket(o),
      '.sec.schedule': busur(o) + o('rumpun', 'km-kaki', '', 'naik'),
      '.sec.story': pojok(o) + buket(o),
      '.sec.gallery': tenda(o),
      '.sec.guide': o('untai', 'km-untai-atas km-ayun', '--w:11s', 'turun') + o('rumpun', 'km-kaki', '', 'naik'),
      '.sec.rsvp': o('koper', 'km-koper', '', 'naik'),
      '.sec.gift': tenda(o),
      '.sec.wishes': pojok(o) + buket(o),
      '.sec.closing': busur(o),
    }),
  });
});
