# Meja penerima dibuka lagi saat sinyal putus. Server uji dimatikan sungguhan dan memakai no-store (simpanan HTTP browser bisa membuat uji lolos palsu).
# Database asli tidak disentuh: config.js dan jawaban database ditiru server ini. Jalankan: python produk/buku-tamu-digital/uji-luring.py
import http.server, json, os, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
AKAR = Path(__file__).resolve().parents[2]; hasil = []
def cek(nama, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama + (f'  ({info})' if not ok else ''), flush=True)
ACARA = {'slug': 'x', 'names': ['Sekar', 'Wisnu'], 'style': 'gebyok-asri', 'date': '2027-05-01', 'guestbook': {}, 'paket': {'buku-tamu-digital': {'pilihan': 'meja-tamu', 'tambahan': []}}}
info = {}
class Uji(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a): super().__init__(*a, directory=str(AKAR))
    def log_message(s, *a): pass
    def end_headers(s): s.send_header('Cache-Control', 'no-store'); super().end_headers()
    def kirim(s, kode, isi, jenis='application/json'):
        b = isi.encode(); s.send_response(kode); s.send_header('Content-Type', jenis); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b)
    def do_GET(s):
        if s.path.split('?')[0].endswith('/undangan-digital/config.js'): return s.kirim(200, "window.UNDANGAN_CONFIG={SUPABASE_URL:location.origin+'/tiruan',SUPABASE_ANON_KEY:'x'};", 'text/javascript')
        super().do_GET()
    def do_POST(s):
        s.rfile.read(int(s.headers.get('Content-Length') or 0))
        if s.path.endswith('/get_event'): return s.kirim(200, json.dumps(ACARA))
        if s.path.endswith('/gb_meja_info'): return s.kirim(400, json.dumps({'message': info['tolak']})) if 'tolak' in info else s.kirim(200, json.dumps({'pos': 'A', 'mode': 'private', 'nomor': 7}))
        s.kirim(200, 'null')
class Server(http.server.ThreadingHTTPServer): daemon_threads = True; allow_reuse_address = True
def nyala(port=0): h = Server(('127.0.0.1', port), Uji); threading.Thread(target=h.serve_forever, daemon=True).start(); return h
def mati(h): h.shutdown(); h.server_close()
def layar(g):
    g.wait_for_function("document.querySelector('#loading')?.hidden || !document.querySelector('#loading')", timeout=20000); g.wait_for_timeout(1200)
    return g.evaluate("""() => { const t = (s) => { const e = document.querySelector(s); return e && e.checkVisibility() ? e.textContent.trim() : ''; }; return { nama: t('#names'), pos: t('.mj-top .kicker'), luar: t('#walkin'), gerbang: t('#hp-h'), gagal: t('#failed h1'), aksen: getComputedStyle(document.body).getPropertyValue('--accent').trim(), pilihan: !!window.UNDANGAN_THEME } }""")
def coba(c, alamat, tunggu=0):   # tab baru tiap langkah: layar error Chrome memuat ulang sendiri dan memotong langkah berikutnya
    g = c.new_page()
    try: g.goto(alamat, wait_until='domcontentloaded', timeout=20000); d = layar(g); g.wait_for_timeout(tunggu); return d
    except Exception as e: return {'galat': str(e)[:90]}
    finally: g.close()
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    h = nyala(); port = h.server_port; U = f'http://127.0.0.1:{port}/produk/buku-tamu-digital'
    c = b.new_context(viewport={'width': 1024, 'height': 768}, reduced_motion='reduce')
    a = coba(c, f'{U}/meja/?e=x&d=rahasia', 5000); coba(c, f'{U}/tulis/?e=x', 1500); g = c.new_page(); g.goto(f'{U}/manifest.webmanifest')
    kunci = g.evaluate("(async () => (await Promise.all((await caches.keys()).map(async k => (await (await caches.open(k)).keys()).map(r => r.url)))).flat())()")
    cek('ada sinyal: meja terbuka', 'Sekar' in a.get('nama', '') and 'Pos A' in a.get('pos', ''), a)
    cek('halaman meja tersimpan setelah satu kali dibuka', any(k.endswith('/meja/') for k in kunci), len(kunci))
    cek('kode perangkat tidak ikut tersimpan', not any('rahasia' in k for k in kunci))
    g.close(); mati(h); d = coba(c, f'{U}/meja/?e=x&d=rahasia')
    cek('sinyal putus: meja tetap terbuka dengan nama, pos, mode, dan tema yang sama', d == a, (d, a))
    e = coba(c, f'{U}/tulis/?e=x'); cek('sinyal putus: halaman tamu tidak memakai simpanan kru', e.get('gagal') == 'Ucapannya belum bisa ditulis', e)
    h = nyala(port); info['tolak'] = 'HP ini sudah dicabut'
    f = coba(c, f'{U}/meja/?e=x&d=rahasia'); mati(h); i = coba(c, f'{U}/meja/?e=x&d=rahasia')
    cek('HP yang dicabut tetap tertutup walau sinyal putus', 'dicabut' in f.get('gerbang', '') and 'dicabut' in i.get('gerbang', ''), (f, i))
    b.close()
print(f'{sum(hasil)} lolos, {len(hasil) - sum(hasil)} gagal'); sys.exit(not all(hasil))
