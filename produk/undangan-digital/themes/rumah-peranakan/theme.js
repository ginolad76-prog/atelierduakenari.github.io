// Rumah Peranakan (26 Des 2026), the Chinese-Indonesian theme. Our own 3D house, built by RANCANGAN/undangan/peranakan/: the couple's names hang on
// the lacquer sign over the red double-happiness door. Tapping opens the door and the camera walks through it, in one take, into the airwell.
// Scrolling then follows the wedding day: the tea ceremony table (photo and names), the dining room (countdown), the back garden (closing).
window.UNDANGAN_TUNGGU = new Promise((ok, gagal) => {
  const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '../engine/film.css' });
  const milikku = document.querySelector('link[href$="themes/rumah-peranakan/theme.css"]');
  milikku ? milikku.before(css) : document.head.append(css); // the theme's own rules must win
  document.head.append(Object.assign(document.createElement('script'), { src: '../engine/film.js', onload: ok, onerror: gagal }));
}).then(() => {
  const lampion = (o) => o('lampion', 'rp-lampion-ki rp-ayun', '--t:7s') + o('lampion', 'rp-lampion-ka rp-ayun', '--t:8s;--d:-3s');
  const atap = (o) => o('atap', 'rp-atap');
  const pojok = (o) => o('pojok', 'rp-pojok-ki rp-ayun-atas', '--t:9s', 'kiri') + o('pojok-ka', 'rp-pojok-ka rp-ayun-atas', '--t:10s;--d:-4s', 'kanan');
  const rumpun = (o) => o('rumpun', 'rp-rumpun-ki fl-angin', '', 'tumbuh') + o('rumpun-ka', 'rp-rumpun-ka fl-angin', '--d:-3s', 'tumbuh');
  window.UNDANGAN_THEME = DK_FILM({
    gaya: 'rumah-peranakan',
    fonts: 'https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,500;0,700;1,400&family=Federo&family=Marcellus&display=swap',
    openLabel: 'Buka Pintu',
    papan: [[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1626],[.4963,.1627],[.4964,.1627],[.4964,.1628],[.4964,.1628],[.4965,.1629],[.4965,.163],[.4966,.1631],[.4967,.1632],[.4967,.1633],[.4968,.1634],[.4969,.1636],[.497,.1637],[.4971,.1639],[.4972,.1641],[.4974,.1643],[.4975,.1645],[.4977,.1648],[.4978,.165],[.498,.1653],[.4982,.1656],[.4984,.1659],[.4987,.1663],[.4989,.1667],[.4992,.167],[.4994,.1675],[.4997,.1679],[.5,.1683],[.5004,.1688],[.5007,.1693],[.5011,.1699],[.5015,.1704],[.502,.171],[.5024,.1716],[.5029,.1722],[.5035,.1729],[.504,.1736],[.5046,.1743],[.5053,.1751],[.506,.1759],[.5068,.1767],[.5076,.1776],[.5084,.1785],[.5094,.1794],[.5103,.1804],[.5114,.1814],[.5126,.1824],[.5138,.1835],[.5151,.1846],[.5165,.1858],[.518,.187],[.5196,.1882],[.5213,.1895],[.5232,.1908],[.5251,.1922],[.5272,.1937],[.5295,.1951],[.5319,.1967],[.5344,.1983],[.5371,.1999],[.5399,.2016],[.543,.2034],[.5462,.2052],[.5496,.2071],[.5532,.209],[.5571,.211],[.5611,.2131],[.5653,.2153],[.5698,.2175],[.5745,.2198],[.5795,.2222],[.5847,.2246],[.5902,.2272],[.5959,.2298],[.6019,.2325],[.6081,.2354],[.6147,.2383],[.6215,.2413],[.6286,.2444],[.636,.2477],[.6437,.251],[.6517,.2545],[.66,.2581],[.6687,.2619],[.6776,.2657],[.6869,.2698],[.6965,.2739],[.7064,.2783],[.7167,.2828],[.7273,.2874],[.7382,.2923],[.7495,.2973],[.7612,.3025],[.7732,.308],[.7856,.3136],[.7983,.3195],[.8114,.3257],[.8249,.3321],[.8388,.3388],[.8532,.3457],[.8679,.3529],[.8829,.3604],[.8981,.3679],[.9134,.3756],[.9288,.3832],[.9442,.3908],[.9595,.3984],[.9746,.4058],[.9895,.4131],[1.0042,.4202],[1.0185,.4272],[1.0326,.434],[1.0463,.4407],[1.0598,.4472],[1.073,.4536],[1.0859,.46],[1.0987,.4664],[1.1114,.4729],[1.124,.4796],[1.1368,.4864],[1.1497,.4936],[1.163,.5012],[1.1767,.5092],[1.1911,.5179],[1.2062,.5274],[1.2222,.5376],[1.2394,.5489],[1.258,.5614],[1.2781,.5751],[1.3001,.5904],[1.3244,.6075],[1.3511,.6265],[1.3809,.6478]],
    gerak: 'gerbang', dalam: 'rumah', bingkai: 'tengah', hitung: 'makan', pulang: 'belakang',
    ruang: ['.sec.gallery', '.sec.gift'],
    potret: (o) => o('rumpun-rapat', 'fl-potret-bunga'),
    antara: () => '<img class="rp-antara" src="../themes/rumah-peranakan/a/teh.webp" width="760" height="400" alt="" aria-hidden="true" decoding="async">',
    hias: (o) => ({
      '.sec.quote': atap(o) + lampion(o),
      '.sec.couple': pojok(o) + rumpun(o),
      '.sec.schedule': o('kain-hong', 'rp-kain rp-ayun-atas', '--t:11s', 'turun') + o('rumpun-rapat', 'rp-kaki', '', 'naik'),
      '.sec.story': o('keranjang', 'rp-keranjang', '', 'naik') + rumpun(o),
      '.sec.gallery': atap(o) + lampion(o),
      '.sec.guide': pojok(o) + o('rumpun-rapat', 'rp-kaki', '', 'naik'),
      '.sec.rsvp': o('rumah', 'fl-wayang', '', 'naik'),
      '.sec.gift': o('kain-singa', 'rp-singa', '', 'turun') + o('kenari-bunga', 'rp-kenari', '', 'naik'),
      '.sec.wishes': o('guci', 'rp-guci-ki', '', 'tumbuh') + o('guci', 'rp-guci-ka', '', 'tumbuh'),
      '.sec.closing': atap(o) + lampion(o),
    }),
  });
});
