"""Uji sinyal buruk saat undangan dibuka: berkas gagal, berkas tidak pernah menjawab, tautan salah, dan daftar ucapan putus sesudah terkirim.
Lulus bila tamu selalu melihat sampul atau tombol "Coba lagi", dan ucapannya sendiri tidak hilang dari layar.
Pakai: python -P uji-gagal-muat.py [slug tema]   (config.js dikosongkan, database asli tidak disentuh)"""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding='utf-8')
SINI = os.path.dirname(os.path.abspath(__file__))
TEMA = sys.argv[1] if len(sys.argv) > 1 else 'gebyok-asri'


class Diam(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


class Server(http.server.ThreadingHTTPServer):
    def handle_error(self, *a): pass


srv = Server(('127.0.0.1', 0), functools.partial(Diam, directory=os.path.dirname(SINI)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
ALAMAT = f'http://127.0.0.1:{srv.server_port}/undangan-digital/u/?e=contoh-%s&u=k7x2'
KASUS = {f'{f} {c}': (pola, c) for f, pola in {
    'config': '**/undangan-digital/config.js', 'jadwal': '**/engine/jadwal.js', 'mesin': '**/engine/engine.js',
    'tema': '**/theme.js', 'data': '**/events/*.json'}.items() for c in ('gagal', 'diam')}
KASUS['tautan salah'] = None
gagal = 0


def lapor(ok, *t):
    global gagal
    gagal += not ok
    print('OK   ' if ok else 'GAGAL', *t, flush=True)


def buka(b):
    pg = b.new_context(viewport={'width': 390, 'height': 844}).new_page()
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(body='window.UNDANGAN_CONFIG={};', content_type='text/javascript'))
    return pg


with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    semua = []
    for nama, k in KASUS.items():
        pg = buka(b)
        if k: pg.route(k[0], (lambda r: r.abort()) if k[1] == 'gagal' else (lambda r: None))
        pg.goto(ALAMAT % (TEMA if k else 'tidak-ada'), wait_until='commit')
        semua.append((nama, pg))
    semua[-1][1].wait_for_timeout(13500)
    for nama, pg in semua:
        s = pg.evaluate("""() => { const t = (q) => document.querySelector(q)?.checkVisibility(), layar = ['#loading', '#failed', '#cover'].filter(t);
          return { layar, ulang: [...document.querySelectorAll('.state button')].filter((x) => x.checkVisibility()).length } }""")
        lapor(len(s['layar']) == 1 and (s['layar'] == ['#cover'] or s['ulang'] == 1), nama, s)

    pg = buka(b)
    pg.goto(ALAMAT % TEMA); pg.wait_for_selector('#open:visible', timeout=20000)
    # daftar ucapan putus sesudah kirim: di mode contoh daftar dibaca dari localStorage, jadi itu yang dirusak
    pg.evaluate("""() => { const f = document.querySelector('#wish-form'); f.querySelector('textarea').value = 'Uji sinyal putus';
      const P = Storage.prototype, tulis = P.setItem, baca = P.getItem; let putus = false;
      P.setItem = function (k, v) { tulis.call(this, k, v); if (k.startsWith('wish:')) putus = true; };
      P.getItem = function (k) { return putus && k.startsWith('wish:') ? '5' : baca.call(this, k); };
      f.requestSubmit(); }""")
    pg.wait_for_timeout(1500)
    s = pg.evaluate("({ isi: [...document.querySelectorAll('#wish-list li')].map((x) => x.innerText.slice(0, 90)), kosong: !document.querySelector('#wish-empty').hidden })")
    lapor(any('Uji sinyal putus' in x for x in s['isi']) and len(s['isi']) > 1 and not s['kosong'], 'ucapan tetap tampil', s)

print(f'GAGAL {gagal}' if gagal else 'OK semua', flush=True)
os._exit(1 if gagal else 0)
