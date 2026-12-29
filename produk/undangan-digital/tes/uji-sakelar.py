# Uji sakelar bagian, kalimat sendiri, film pembuka, dan "Lihat dulu" di mesin undangan, untuk semua tema. Mode contoh: TIDAK ke database asli.
# python produk/undangan-digital/tes/uji-sakelar.py http://127.0.0.1:<port> [folder-gambar] [tema ...]   (tanpa tema = semua)
import json, pathlib, re, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
AKAR = pathlib.Path(__file__).parent.parent; TEMA = ['dermaga-senja', 'gebyok-asri', 'jawa', 'kampung-pesta', 'kereta-malam', 'minimal', 'pixel', 'rumah-kenari', 'rumah-peranakan', 'serambi-malam']
SEMUA = ['film', 'musik', 'kutipan', 'mempelai', 'hitung', 'susunan', 'cerita', 'galeri', 'video', 'info', 'siaran', 'rsvp', 'amplop', 'ucapan', 'turut']
HILANG = ['quote', 'couple', 'countdown', 'story', 'gallery', 'guide', 'gift', 'wishes']
JAHAT = '<img src=x onerror=window.jahat=1>'
def halaman(b, ev, q='', simpan=None):
    c = b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce'); errs = []; minta = []
    c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body='window.UNDANGAN_CONFIG={};', content_type='text/javascript'))
    c.route('**/events/uji.json', lambda r: r.fulfill(json=ev) if ev else r.fulfill(status=404)); c.route(re.compile('^https://'), lambda r: r.abort())
    if simpan: c.add_init_script(f"localStorage.setItem('dk-draf:uji', {json.dumps(json.dumps(simpan))})")
    pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('request', lambda r: minta.append((r.method, r.url)))
    pg.goto(f'{BASE}/produk/undangan-digital/u/?e=uji{q}'); return c, pg, errs, minta
def lihat(pg, s): return pg.evaluate("(s) => { const e = document.querySelector('.sec.' + s); return !!e && !e.hidden }", s)
def buka(pg): pg.locator('#open').click(timeout=15000); pg.wait_for_function("!document.querySelector('#main').hidden", timeout=20000)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for t in (sys.argv[3:] or TEMA):
        if t == 'umum': continue
        asli = json.loads((AKAR / f'events/contoh-{t}.json').read_text(encoding='utf-8')); asli.update(turut=['Keluarga besar'], rundown=[{'time': '09.00', 'title': 'Akad'}])
        c, pg, errs, _ = halaman(b, asli); buka(pg); biasa = [s for s in HILANG + ['rsvp', 'schedule'] if lihat(pg, s)]; c.close()
        cek(f'{t}: tanpa sakelar tetap lengkap', {'rsvp', 'schedule', 'wishes', 'countdown'} | ({'story'} if asli.get('story') else set()) <= set(biasa) and not errs, (biasa, errs))
        c, pg, errs, _ = halaman(b, {**asli, 'bagian_mati': SEMUA}); buka(pg)
        sisa = [s for s in HILANG + ['rsvp'] if lihat(pg, s)]; lain = pg.evaluate("[...document.querySelectorAll('#music,#turut,#rundown')].filter((e) => !e.hidden).map((e) => e.id)")
        cek(f'{t}: semua sakelar mati = bagiannya hilang, jadwal tetap ada', not sisa and not lain and lihat(pg, 'schedule') and not errs, (sisa, lain, errs))
        if OUT: pg.screenshot(path=f'{OUT}/mati-{t}.png')
        c.close()
    ev = json.loads((AKAR / 'events/contoh-rumah-kenari.json').read_text(encoding='utf-8')); ev['demo_guests'] = {'abc': {'name': 'Tante Rini'}}
    c, pg, errs, _ = halaman(b, {**ev, 'bagian_mati': ['rsvp']}, '&u=abc'); buka(pg)
    cek('RSVP mati: tamu berkode tetap punya QR masuk, formulirnya hilang', lihat(pg, 'rsvp') and pg.locator('#qr-wrap').is_visible() and not pg.locator('#rsvp-form').is_visible() and pg.locator('#h-rsvp').inner_text() == 'Kartu masuk'); c.close()
    kal = {'buka': 'Mari masuk', 'story': JAHAT, 'gal': 'Potret kami', 'hadir_judul': 'Asyik, {nama}!', 'hadir_isi': '{jumlah} kursi, {salah}', 'kosong_judul': '   '}
    c, pg, errs, _ = halaman(b, {**ev, 'kalimat': kal, 'closing': JAHAT}, '&u=abc'); cek('kalimat tombol diganti', (pg.locator('#open').wait_for(timeout=15000), pg.locator('#open').inner_text().lower() == 'mari masuk')[1]); buka(pg)
    cek('judul diganti, kode jahat jadi tulisan biasa', pg.evaluate("document.querySelector('#h-story').textContent") == JAHAT and pg.evaluate("document.querySelector('#h-gal').textContent") == 'Potret kami' and not pg.evaluate('window.jahat'))
    pg.evaluate("document.querySelector('[name=attend][value=yes]').click(); document.querySelector('#rsvp-form').requestSubmit()"); pg.wait_for_function("!document.querySelector('#rsvp-ok').hidden")
    ok = pg.locator('#rsvp-ok').inner_text(); cek('balasan RSVP sendiri, kata kunci salah tetap terbaca', 'Asyik, Tante Rini!' in ok and '2 kursi, {salah}' in ok and not errs, (ok, errs)); c.close()
    # lihat dulu
    c, pg, errs, minta = halaman(b, None, '&draf=1', {'style': 'rumah-kenari', 'config': {**ev, 'names': ['Draf', 'Baru']}}); buka(pg)
    cek('lihat dulu: isi draf tampil dengan tanda, tanpa data acara dari server', pg.title().startswith('Draf & Baru') and pg.locator('#contoh').inner_text() == 'BELUM TERBIT' and not any('events/' in u for _, u in minta) and not errs, errs)
    pg.evaluate("document.querySelector('[name=attend][value=yes]').click(); document.querySelector('#rsvp-form').requestSubmit()"); pg.wait_for_function("!document.querySelector('#rsvp-ok').hidden")
    cek('lihat dulu: tidak ada yang terkirim', all(m == 'GET' for m, _ in minta)); c.close()
    for nama, isi in (('tamu tanpa draf', None), ('gaya jahat', {'style': '../../x', 'config': ev})):
        c, pg, _, minta = halaman(b, ev, '&draf=1', isi); pg.wait_for_function("!document.querySelector('#failed').hidden", timeout=15000)
        cek(f'lihat dulu, {nama}: ditolak', not pg.locator('#open').is_visible() and not any('/x/theme' in u for _, u in minta)); c.close()
    # ucapan ditutup dari dasbor Buku Tamu (server menolak), dibedakan dari sinyal putus
    H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
    for nama, tolak, harap in (('ditutup pemilik', {'message': 'Fitur ini sedang dimatikan pemilik acara'}, 'sedang ditutup'), ('gagal lain', {'message': 'galat'}, 'periksa sinyal')):
        c = b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        def rpc(r):
            u = r.request.url
            if 'stub.test' not in u: return r.abort()
            if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
            if 'submit_wish' in u: return r.fulfill(status=400, json=tolak, headers=H)
            r.fulfill(json={'event': {**ev, 'style': 'rumah-kenari', 'slug': 'uji'}, **ev, 'style': 'rumah-kenari', 'slug': 'uji'} if 'get_event' in u else [], headers=H)
        c.route(re.compile('^https://'), rpc); pg = c.new_page(); pg.goto(f'{BASE}/produk/undangan-digital/u/?e=uji'); buka(pg)
        pg.evaluate("const f = document.querySelector('.sec.wishes form'); for (const x of f.querySelectorAll('input:not([type=checkbox]):not([type=hidden]),textarea')) if (x.offsetParent && x.name !== 'trap') { x.value = 'Selamat ya'; x.dispatchEvent(new Event('input', {bubbles: true})) } f.requestSubmit()")
        try: pg.wait_for_function("(t) => document.querySelector('.sec.wishes').innerText.includes(t)", arg=harap, timeout=6000); ok = True
        except Exception: ok = False
        cek(f'ucapan {nama}: pesannya benar', ok, pg.locator('.sec.wishes').inner_text()[-200:]); c.close()
    # film pembuka: gerak menyala
    def film(ev2, jawab):
        c = b.new_context(viewport={'width': 390, 'height': 844}); errs = []; minta = []
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body='window.UNDANGAN_CONFIG={};', content_type='text/javascript')); c.route('**/events/uji.json', lambda r: r.fulfill(json=ev2))
        c.route(re.compile('^https://'), lambda r: jawab(r) if 'film.test' in r.request.url else r.abort()); pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('request', lambda r: minta.append(r.url))
        pg.goto(f'{BASE}/produk/undangan-digital/u/?e=uji'); pg.locator('#open').wait_for(timeout=20000); pg.wait_for_timeout(1500); return c, pg, errs, minta
    c, pg, errs, minta = film({**ev, 'bagian_mati': ['film']}, lambda r: r.abort()); pg.locator('#open').click(); pg.wait_for_function("!document.querySelector('#main').hidden", timeout=4000)
    cek('film mati: langsung masuk, filmnya tidak diunduh', not any('pembuka.mp4' in u for u in minta) and not errs, errs); c.close()
    MP4 = (AKAR / 'themes/rumah-kenari/a/pembuka.mp4').read_bytes()
    def sajikan(r): # Chrome asks for video in ranges
        a = int(r.request.headers.get('range', 'bytes=0-')[6:].split('-')[0]); r.fulfill(status=206, body=MP4[a:], headers={'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-range': f'bytes {a}-{len(MP4) - 1}/{len(MP4)}'})
    punya = {**ev, 'film': {'src': 'https://film.test/a.mp4'}}
    c, pg, errs, minta = film(punya, sajikan); pg.locator('#open').click(); pg.wait_for_function("document.querySelector('.film-sendiri video')?.currentTime > .5", timeout=9000)
    if OUT: pg.screenshot(path=f'{OUT}/film-sendiri.png')
    pg.locator('.film-sendiri button').click(); pg.wait_for_function("!document.querySelector('#main').hidden", timeout=4000)
    cek('film sendiri: berputar, Lewati jalan, film tema tidak diunduh', not any('pembuka.mp4' in u for u in minta) and not errs, errs); c.close()
    for nama, jawab in (('rusak', lambda r: r.fulfill(status=404)), ('tidak pernah datang', lambda r: None)):
        c, pg, errs, _ = film(punya, jawab); pg.locator('#open').click(); pg.wait_for_function("!document.querySelector('#main').hidden", timeout=9000); cek(f'film sendiri {nama}: tamu tetap masuk', not errs, errs); c.close()
    b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
