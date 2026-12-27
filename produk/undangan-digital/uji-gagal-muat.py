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

    lapor('tidak ketemu' in semua[-1][1].inner_text('#failed'), 'tautan salah punya penjelasan sendiri')

    # basis data tiruan: tanpa sinyal, jawaban tersimpan lalu terkirim SATU kali sendiri; daftar ucapan bisa dimuat lagi
    import json, time
    acara = json.load(open(os.path.join(SINI, f'events/contoh-{TEMA}.json'), encoding='utf-8')); acara.pop('demo_guests', None); acara['guest_name'] = 'Ibu Uji'
    kirim, putus_ucapan = [], [True]
    pg = buka(b)
    pg.unroute('**/undangan-digital/config.js')
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://tiruan.invalid',SUPABASE_ANON_KEY:'x'};", content_type='text/javascript'))
    def rpc(r):
        fn = r.request.url.split('/')[-1]
        if fn == 'get_wishes' and putus_ucapan[0]: return r.abort()
        if fn.startswith('submit_rsvp'): kirim.append(fn)
        r.fulfill(body=json.dumps(acara if fn == 'get_event' else [] if fn == 'get_wishes' else None), content_type='application/json', headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'})
    pg.route('https://tiruan.invalid/**', rpc)
    pg.goto(ALAMAT % TEMA); pg.wait_for_selector('#open:visible', timeout=20000)
    ambil = lambda q: pg.evaluate("(q) => { const e = document.querySelector(q); return e.hidden ? '' : e.textContent; }", q)
    lapor('belum sampai' in ambil('#wish-empty'), 'ucapan gagal dimuat: ada penjelasan')
    putus_ucapan[0] = False; pg.evaluate("document.querySelector('#wish-empty button').click()"); pg.wait_for_timeout(800)
    lapor('Ucapan pertama' in ambil('#wish-empty'), 'muat ucapan lagi berhasil')
    pg.context.set_offline(True)
    pg.evaluate("() => { const f = document.querySelector('#rsvp-form'); f.attend.value = 'yes'; f.requestSubmit(); f.requestSubmit(); }"); pg.wait_for_timeout(600)
    lapor('terkirim sendiri' in ambil('#rsvp-err') and not kirim, 'tanpa sinyal: jawaban disimpan', ambil('#rsvp-btn'))
    pg.context.set_offline(False); pg.wait_for_timeout(3000)
    lapor(len(kirim) == 1 and 'Sampai bertemu' in ambil('#rsvp-ok') and not ambil('#rsvp-err'), 'sinyal kembali: terkirim sendiri satu kali', kirim)

    # hari-H dan sesudahnya
    for nama, geser, kata in (('hari-H', -1, 'sudah tiba'), ('sudah lewat', -72, 'sudah lewat')):
        a = dict(acara); a['date'] = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + geser * 3600)); a['schedule'] = [{'title': 'Akad', 'start': a['date'], 'place': 'x'}]
        pg = buka(b); pg.route('**/events/*.json', lambda r: r.fulfill(json=a)); pg.goto(ALAMAT % TEMA); pg.wait_for_selector('#open:visible', timeout=20000)
        t = pg.evaluate("document.querySelector('#cd-done').textContent"); lapor(kata in t, nama, t)

print(f'GAGAL {gagal}' if gagal else 'OK semua', flush=True)
os._exit(1 if gagal else 0)
