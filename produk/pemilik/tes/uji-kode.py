# Uji login 2 langkah dasbor pemilik + halaman lain yang menumpang sesinya. config.js di-stub, server palsu di dalam uji: TIDAK ke database asli.
# Jalankan dari akar repo: python produk/pemilik/tes/uji-kode.py http://127.0.0.1:<port> [folder gambar]
import base64, json, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; GBR = sys.argv[2] if len(sys.argv) > 2 else None
def jwt(aal): return 'e30.' + base64.urlsafe_b64encode(json.dumps({'sub': '11111111-1111-1111-1111-111111111111', 'aal': aal}).encode()).decode().rstrip('=') + '.x'
L, K = jwt('aal1'), jwt('aal2')
EV = {"id": "e1", "slug": "rina-budi", "style": "gebyok-asri", "status": "draft", "created_at": "2026-12-01", "config": {"names": ["Rina", "Budi"], "date": "2027-02-02T10:00:00+08:00", "paket": {}}}
S = {}
def server(route):
    r = route.request; u = r.url; tok = (r.headers.get('authorization') or '').replace('Bearer ', '')
    S['minta'].append((r.method, u.split('stub.test')[1], tok))
    if S.get('putus') and '/auth/v1/' in u: return route.abort()
    if u.endswith('/auth/v1/user'): return route.fulfill(json={'id': 'x', 'email': 'pemilik@contoh.test', 'factors': S['faktor']})
    if u.endswith('/auth/v1/factors') and r.method == 'POST': return route.fulfill(json={'id': 'baru', 'type': 'totp', 'totp': {'qr_code': '<svg/>', 'secret': 'ABCDEFGH', 'uri': 'otpauth://totp/x?secret=ABCDEFGH'}})
    if '/auth/v1/factors/' in u and r.method == 'DELETE': return route.fulfill(json={})
    if u.endswith('/challenge'): return route.fulfill(json={'id': 'c-' + u.split('/')[-2]})
    if u.endswith('/verify'):
        S['verify'].append((u.split('/')[-2], json.loads(r.post_data)))
        if json.loads(r.post_data)['code'] == '123456' and u.split('/')[-2] == S['benar']: return route.fulfill(json={'access_token': K, 'refresh_token': 'r2', 'expires_in': 3600, 'user': {'email': 'pemilik@contoh.test'}})
        return route.fulfill(status=422, json={'code': 422, 'error_code': 'mfa_verification_failed', 'msg': 'Invalid TOTP code entered'})
    if '/auth/v1/' in u: return route.fulfill(json={})
    kuat = tok == K or S['staf']
    if u.endswith('/rpc/peran_saya'): return route.fulfill(json=('manajer' if S['staf'] else 'pemilik') if kuat or S['sql_lama'] else None)
    if u.endswith('/rpc/is_pemilik'): return route.fulfill(json=kuat or S['sql_lama'])
    if u.endswith('/rpc/klaim_pemilik_pertama'): return route.fulfill(json=True)
    if '/rest/v1/pemilik' in u: return route.fulfill(json=[] if S['staf'] else [{'user_id': 'x'}])
    if '/rpc/' in u: return route.fulfill(json=None)
    if '/rest/v1/events' in u: return route.fulfill(json=[EV] if kuat else [])
    if r.method == 'HEAD': return route.fulfill(status=200, headers={'content-range': '0-0/0'})
    return route.fulfill(json=[])
hasil = []
def cek(n, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n)
F1, F2 = {'id': 'f1', 'factor_type': 'totp', 'status': 'verified'}, {'id': 'f2', 'factor_type': 'totp', 'status': 'verified'}
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    def buka(jalur='pemilik/', token=L, tunggu=None, lebar=390, **k):
        S.clear(); S.update(minta=[], verify=[], faktor=[F1], benar='f1', sql_lama=False, staf=False); S.update(k)
        pg = b.new_context(viewport={'width': lebar, 'height': 844}).new_page(); pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e)))
        pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"))
        pg.route('https://stub.test/**', server); pg.route('https://fonts.**/**', lambda r: r.abort())
        pg.add_init_script("if(!localStorage.getItem('dk-owner-sesi'))localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'%s',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))" % token)
        pg.goto(f'{BASE}/produk/{jalur}')
        if tunggu: pg.wait_for_selector(tunggu, timeout=25000)
        return pg
    foto = lambda pg, n: GBR and (pg.wait_for_timeout(900), pg.screenshot(path=f'{GBR}/kode-{n}.png'))
    tutup = lambda pg: pg.context.close()
    def beranda(pg):
        try: pg.wait_for_selector('#v-beranda:not([hidden])', timeout=25000)
        except Exception: print('TERTAHAN', [m[:2] for m in S['minta'][-12:]], S['verify'], pg.inner_text('body')[:400], pg.err); raise
    # sentuh.js mengabaikan ketukan kedua pada tombol kirim yang sama dalam 0,4 detik; orang mengetik 6 angka lebih lama dari itu
    def isi(pg, kode): pg.fill('#kode6', kode); pg.wait_for_timeout(450); pg.click('#form-kode button[type=submit]')
    # kode salah, lalu ketuk lagi kurang dari 0,4 detik: diabaikan (tidak dobel), dan ketukan berikutnya tetap jalan
    pg = buka(tunggu='#v-kode:not([hidden])')
    n = pg.evaluate('''async () => { const i = document.querySelector('#kode6'), t = document.querySelector('#form-kode button[type=submit]');
      i.value = '000000'; t.click(); const m = performance.now(); i.value = '000000'; t.click(); return performance.now() - m; }''')
    pg.wait_for_function("document.querySelector('#pesan-kode').textContent.includes('salah')"); pg.wait_for_timeout(450)
    cek('ketuk dua kali cepat: kode terkirim sekali', n < 400 and len(S['verify']) == 1)
    isi(pg, '654321'); pg.wait_for_function("document.querySelector('#pesan-kode').textContent.includes('salah')"); pg.wait_for_timeout(200)
    cek('sesudah itu kode baru tetap terkirim, dan kode tidak disimpan sebagai draf', len(S['verify']) == 2 and not pg.evaluate("Object.keys(sessionStorage).some(k=>k.includes('kode6'))")); tutup(pg)

    for lama in (True, False):
        n = 'database lama' if lama else 'database baru'
        pg = buka(tunggu='#v-kode:not([hidden])', sql_lama=lama)
        cek(f'{n}: sesi tanpa kode diminta kode, menu dan data tertutup', pg.locator('#nav').is_hidden() and not any('/rest/v1/events' in m[1] for m in S['minta']))
        foto(pg, 'minta')
        isi(pg, '000000'); pg.wait_for_function("document.querySelector('#pesan-kode').textContent.includes('salah')")
        cek(f'{n}: kode salah: pesan jelas, tetap di layar kode', pg.locator('#v-kode').is_visible() and pg.input_value('#kode6') == '')
        isi(pg, '123 456'); beranda(pg)
        s = pg.evaluate("JSON.parse(localStorage.getItem('dk-owner-sesi'))")
        cek(f'{n}: kode benar (boleh pakai spasi): dasbor terbuka, sesi baru tersimpan', s['access_token'] == K and s['refresh_token'] == 'r2' and pg.locator('#nav').is_visible())
        cek(f'{n}: tanpa error JS {pg.err[:1]}', not pg.err)
        pg.reload(); beranda(pg)
        cek(f'{n}: dibuka lagi tidak minta kode', pg.locator('#v-kode').is_hidden()); tutup(pg)

    pg = buka(tunggu='#v-kode:not([hidden])', faktor=[F1, F2], benar='f2'); isi(pg, '123456'); beranda(pg)
    cek('dua authenticator: kode dari yang kedua juga diterima', [v[0] for v in S['verify']] == ['f1', 'f2']); tutup(pg)

    pg = buka(tunggu='#kode-pasang:not([hidden])', faktor=[{**F1, 'status': 'unverified'}], benar='baru')
    cek('belum punya authenticator: QR dan kunci ketik tampil, sisa pendaftaran lama dibuang', pg.locator('#kode-qr svg').count() == 1 and 'ABCD' in pg.inner_text('#kode-rahasia') and any(m[0] == 'DELETE' for m in S['minta'])); foto(pg, 'pasang')
    isi(pg, '123456'); beranda(pg); cek('pasang authenticator lalu langsung masuk', S['verify'][0][0] == 'baru'); tutup(pg)

    pg = buka(tunggu='#v-beranda:not([hidden])', staf=True, faktor=[]); cek('staf tanpa authenticator masuk seperti biasa', pg.locator('#v-kode').is_hidden()); tutup(pg)
    pg = buka(tunggu='#v-kode:not([hidden])', staf=True); cek('staf yang memasang authenticator diminta kode', True); tutup(pg)

    pg = buka(putus=True); pg.wait_for_function("/internet|tersambung/i.test(document.querySelector('.dk-gagal')?.textContent)", timeout=25000)
    cek('sinyal putus saat memeriksa: tidak terbuka, ada pesan', pg.locator('#nav').is_hidden() and pg.locator('#v-beranda').is_hidden()); tutup(pg)
    pg = buka(tunggu='#v-kode:not([hidden])'); S['putus'] = True; isi(pg, '123456'); pg.wait_for_function("/internet/i.test(document.querySelector('#pesan-kode').textContent)", timeout=25000)
    S['putus'] = False; isi(pg, '123456'); beranda(pg); cek('sinyal putus saat mengirim kode: bisa dicoba lagi', True); tutup(pg)
    pg = buka(tunggu='#v-kode:not([hidden])'); pg.evaluate("setTimeout(()=>document.querySelector('#kode-keluar').click())"); pg.wait_for_timeout(800)
    cek('Keluar dari layar kode memutus sesi di server', any('/logout' in m[1] for m in S['minta'])); tutup(pg)
    for w in (820, 1180):
        pg = buka(tunggu='#v-kode:not([hidden])', lebar=w); cek(f'{w}: layar kode tidak bergeser ke samping', pg.evaluate('document.documentElement.scrollWidth<=innerWidth')); foto(pg, f'minta-{w}'); tutup(pg)

    # Halaman lain yang memakai sesi dasbor: tanpa kode diarahkan ke dasbor, dengan kode jalan
    for jalur in ('telepon-pesan-suara/pemilik/', 'serah-terima/pemilik.html', 'buku-tamu-digital/hp/?e=rina-budi', 'cek-barang/pemilik.html', 'vinyl-player/kelola/?acara=rina-budi', 'vinyl-player/pribadi/'):
        pg = buka(jalur); pg.wait_for_timeout(1500)
        a = pg.evaluate("[...document.querySelectorAll('a')].some(x=>x.offsetParent&&/\\/pemilik\\/(#.*)?$/.test(x.href)&&!/telepon/.test(x.href))")
        bocor = [m for m in S['minta'] if m[2] == L and '/rest/' in m[1]]
        cek(f'{jalur} tanpa kode: diarahkan ke dasbor, tidak meminta data {bocor[:1]}', a and not bocor); tutup(pg)
        pg = buka(jalur, token=K); pg.wait_for_timeout(1500)
        cek(f'{jalur} dengan kode: meminta data dengan sesi kuat {pg.err[:1]}', any(m[2] == K for m in S['minta']) and not pg.err); tutup(pg)
    b.close()
print('SEMUA LOLOS' if all(hasil) else f'GAGAL {hasil.count(False)}')
sys.exit(0 if all(hasil) else 1)
