# Uji QR berhias: tiap QR difoto dari browser lalu dibaca balik oleh dua pembaca. Butuh: playwright, zxing-cpp, pyzbar, pillow.
# Jalankan: python produk/bersama/tes/uji-qr.py [folder-foto]
import io, json, pathlib, sys, threading, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
import zxingcpp
try: from pyzbar import pyzbar
except Exception: pyzbar = None   # CI: cukup satu pembaca
AKAR = pathlib.Path(__file__).resolve().parents[3]; FOTO = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class Server(ThreadingHTTPServer): request_queue_size = 256   # bawaan 5: sambungan ditolak saat ramai
s = Server(('127.0.0.1', 0), functools.partial(H, directory=str(AKAR))); threading.Thread(target=s.serve_forever, daemon=True).start()
B = f'http://127.0.0.1:{s.server_port}'; gagal = []; lulus = 0
def cek(nama, ok, ket=''):
    global lulus
    if ok: lulus += 1
    else: gagal.append(nama)
    print('LOLOS' if ok else 'GAGAL', nama, ket if not ok else '')
def baca(png):
    m = Image.open(io.BytesIO(png)).convert('RGB')
    a = {r.text for r in zxingcpp.read_barcodes(m)}
    return a, ({r.data.decode() for r in pyzbar.decode(m)} if pyzbar else a), m
K = 'https://kenari.dkandco.id/produk/'
TEKS = [K + 'tamu/?e=ayu-dan-bima', K + 'qr-digicam/?e=nama-pengantin-yang-panjang-sekali-dan-pasangannya-2027&k=Ab3dEf6hIj9kLm2nOp5q&meja=24',
        K + 'telepon-pesan-suara/dengar/?e=nama-pengantin-yang-panjang-sekali-2027&t=Zm9vYmFyYmF6cXV4MTIzNA']
STUB = "window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"
ACARA = {'names': ['Sekar', 'Wisnu'], 'date': '2027-06-06T09:00:00+08:00', 'timezone': 'Asia/Makassar', 'tz_label': 'WITA', 'city': 'Samarinda', 'theme': {'bg': '#1D2742', 'fg': '#F7F1E3', 'accent': '#D2A955'},
         'style': 'gebyok-asri', 'paket': {'qr-digicam': {'pilihan': 'album-tv'}, 'kuis-pengantin': {'pilihan': 'x'}}}
TEMA = {'kenari': None, 'emas-terang': ('#1E2246', '#FFC857'), 'hijau': ('#16352B', '#D2A955'), 'krem': ('#FBF6EC', '#8A3B2E'), 'semua-terang': ('#FFFFFF', '#FFE9A8')}
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome'); g = b.new_page(viewport={'width': 700, 'height': 700}); g.goto(B + '/produk/bersama/tes/')
    for f in ('undangan-digital/engine/qr.js', 'telepon-pesan-suara/vendor/qrcode-generator-1.4.4.js', 'bersama/qr-hias.js', 'bersama/qr-benda.js'): g.add_script_tag(url=f'{B}/produk/{f}')
    for nt, t in TEMA.items():
        for i, teks in enumerate(TEKS):
            for alat in ('DK_QR', 'pustaka', 'polos (pembanding)'):
                g.evaluate("""([t,teks,alat]) => { const h = document.documentElement.style; ['--tema-bg','--tema-aksen'].forEach((v,i) => t ? h.setProperty(v,t[i]) : h.removeProperty(v));
                  let s; if (alat !== 'pustaka') s = QR_HIAS.dari(teks, 'Kode QR'); else { const q = qrcode(0,'M'); q.addData(teks); q.make(); s = QR_HIAS(q.isDark, q.getModuleCount()); }
                  if (alat === 'polos (pembanding)') s = DK_QR.svg(teks, { dark: '#2A1A1C' });
                  document.body.innerHTML = '<div id=x style="width:264px;margin:60px">' + s + '</div>'; document.body.style.background = t ? t[0] : '#5E1C26'; }""", [t, teks, alat])
                z, y, m = baca(g.screenshot())
                # jauh: satu kotak QR tinggal 2,5 titik kamera + sedikit kabur. Di bawah itu QR polos pun terbaca hanya kebetulan (dibandingkan 27 Des 2026).
                kotak = g.evaluate("+document.querySelector('svg').getAttribute('viewBox').split(' ')[2]"); k = 2.5 * kotak / 264
                j = {r.text for r in zxingcpp.read_barcodes(m.resize((round(700 * k),) * 2, Image.LANCZOS).filter(ImageFilter.GaussianBlur(.6)))}
                cek(f'{nt} teks {i + 1} {alat}', teks in z and teks in y and teks in j, f'zxing {teks in z} pyzbar {teks in y} jauh {teks in j}')
    mata = g.evaluate("/<g fill=.(#[0-9A-F]+)/i.exec(QR_HIAS.dari('x', 'x'))[1]"); cek('tema serba terang tetap memakai mata gelap', mata == '#5E1C26', mata)
    # QR yang menjadi benda: satu kotak QR 6, 3, lalu 2,5 titik (paling jauh, sedikit kabur). Data acara jahat ikut dicoba.
    g.set_viewport_size({'width': 1000, 'height': 1000}); JAHAT = {'names': ['<img src=x onerror=window.kena=1>', 'Sekar'], 'city': '"><img src=x onerror=window.kena=1>', 'date': '2027-06-06T09:00:00+08:00'}
    for benda in ('labirin', 'silang', 'kamera', 'telepon', 'sulam'):
        for i, teks in enumerate(TEKS):
            for a in (ACARA, JAHAT) if benda == 'silang' else (ACARA,):
                v = g.evaluate("""([benda,teks,acara]) => { document.body.style.background = '#1D2742'; document.body.innerHTML = '<div id=x style="margin:0">' + QR_BENDA.dari(benda, teks, { acara }) + '</div>'; const s = document.querySelector('svg'), l = +s.getAttribute('viewBox').split(' ')[2]; s.style.cssText = `display:block;width:${l * 9}px`; return l }""", [benda, teks, a])
                g.wait_for_function("[...document.querySelectorAll('image')].length < 1 || performance.getEntriesByType('resource').some(r => r.name.includes('gambar/qr/'))"); g.wait_for_timeout(250)
                m = Image.open(io.BytesIO(g.locator('#x svg').screenshot())).convert('RGB'); h = {}
                for t in (6, 3, 2.5):
                    k = m.resize((round(v * t), round(v * t * m.height / m.width)), Image.LANCZOS).filter(ImageFilter.GaussianBlur(.6))
                    h[t] = teks in {r.text for r in zxingcpp.read_barcodes(k)} and (not pyzbar or teks in {r.data.decode() for r in pyzbar.decode(k)})
                cek(f'benda {benda} teks {i + 1}' + (' nama jahat' if a is JAHAT else ''), all(h.values()) and not g.evaluate('window.kena'), h)
    id_ = g.evaluate("(t) => { document.body.innerHTML = QR_BENDA.dari('telepon', t) + QR_BENDA.dari('telepon', t); const s = [...document.querySelectorAll('[id]')].map((x) => x.id); return [s.length, new Set(s).size] }", TEKS[0]); cek('dua benda di satu halaman tidak berbagi id', id_[0] == id_[1] > 0, id_)
    if FOTO:
        g.set_viewport_size({'width': 1500, 'height': 420}); g.evaluate("""([T,teks]) => { const h = document.documentElement.style; document.body.style.cssText='display:flex;margin:0'; document.body.innerHTML = '';
          for (const t of Object.values(T)) { ['--tema-bg','--tema-aksen'].forEach((v,i) => t ? h.setProperty(v,t[i]) : h.removeProperty(v)); const d = document.createElement('div'); d.style.cssText = 'flex:1;padding:24px;background:' + (t ? t[0] : '#5E1C26'); d.innerHTML = QR_HIAS.dari(teks, 'Kode QR'); document.body.append(d); } }""", [TEMA, TEKS[0]]); g.screenshot(path=FOTO / 'qr-papan.png')
    g.close()
    for n, u, sel, isi in (('digicam-tv', 'qr-digicam/tv/?e=contoh-gebyok-asri', '#qr-code svg', 'qr-digicam/'), ('digicam-kartu', 'qr-digicam/kartu/?e=contoh-gebyok-asri', '.qr svg', 'qr-digicam/'),
                           ('kuis-tv', 'kuis-pengantin/tv/?e=contoh-gebyok-asri', '#qr svg', 'kuis-pengantin/'), ('layar', 'layar-acara/?e=contoh-gebyok-asri', '#qr svg', 'tamu/?e=contoh-gebyok-asri')):
        c = b.new_context(viewport={'width': 1280, 'height': 720}, service_workers='block'); c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body=STUB if n in ('kuis-tv', 'layar') else 'window.UNDANGAN_CONFIG={};', content_type='text/javascript')); c.route('https://stub.test/**', lambda r: r.fulfill(json=ACARA if 'get_event' in r.request.url else {'tahap': 'tunggu', 'peserta': 12, 'soal_ke': 0, 'jumlah': 5, 'papan': []} if 'kuis_status' in r.request.url else [])); g = c.new_page(); E = []
        g.on('pageerror', lambda e: E.append(str(e)[:120])); g.goto(f'{B}/produk/{u}')
        try: g.wait_for_selector(sel, timeout=15000); g.wait_for_timeout(2500)
        except Exception: pass
        png = g.screenshot(); z, y, _ = baca(png)
        if FOTO: (FOTO / f'qr-{n}.png').write_bytes(png)
        cek(f'halaman {n} terbaca', any(isi in t for t in z | y) and not E, f'{z} {y} {E}'); c.close()
    # Nama sangat panjang tidak boleh mendorong QR keluar dari TV Digicam (27 Des 2026), termasuk TV tegak.
    PJG = {**json.loads((AKAR / 'produk/undangan-digital/events/contoh-gebyok-asri.json').read_text(encoding='utf-8')), 'names': ['Raden Ajeng Kusumaningtyas Putri', 'Muhammad Fathurrahman Hidayat']}
    for w, t in ((1280, 720), (1920, 1080), (1080, 1920)):
        c = b.new_context(viewport={'width': w, 'height': t}, service_workers='block'); g = c.new_page()
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body='window.UNDANGAN_CONFIG={};', content_type='text/javascript')); c.route('**/events/contoh-gebyok-asri.json', lambda r: r.fulfill(json=PJG))
        g.goto(f'{B}/produk/qr-digicam/tv/?e=contoh-gebyok-asri'); g.wait_for_selector('#wall li:nth-child(2)', state='attached', timeout=30000); g.wait_for_timeout(1500)
        png = g.screenshot(); z, y, _ = baca(png)
        if FOTO: (FOTO / f'qr-digicam-panjang-{w}.png').write_bytes(png)
        luar = g.evaluate("['#names', '#qr', '.frame'].filter(q => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.left + e.scrollWidth > innerWidth + 1; })")
        cek(f'TV Digicam {w}x{t}, nama sangat panjang: QR utuh dan terbaca', any('qr-digicam/' in x for x in z | y) and not luar, f'{z} {luar}'); c.close()
    b.close()
print(f'{lulus} lolos,', 'GAGAL: ' + ', '.join(gagal) if gagal else 'SEMUA LOLOS'); sys.exit(bool(gagal))
