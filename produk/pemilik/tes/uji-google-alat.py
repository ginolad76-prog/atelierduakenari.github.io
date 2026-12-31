# Uji tombol Google di halaman kerja pemilik (di luar dasbor): masuk, lalu kembali sendiri ke halaman semula.
# Google dan Supabase palsu, di dalam uji: TIDAK ke layanan asli.
# Jalankan dari akar repo: python produk/pemilik/tes/uji-google-alat.py http://127.0.0.1:<port> [folder gambar]
import base64, json, sys
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; GBR = sys.argv[2] if len(sys.argv) > 2 else None
def jwt(aal, *cara): return 'e30.' + base64.urlsafe_b64encode(json.dumps({'sub': 'x', 'aal': aal, 'amr': [{'method': c, 'timestamp': 1} for c in cara]}).encode()).decode().rstrip('=') + '.x'
G, GK, L, LK = jwt('aal1', 'oauth'), jwt('aal2', 'oauth', 'totp'), jwt('aal1', 'password'), jwt('aal2', 'password', 'totp')
ALAT = {'hp-kru': 'buku-tamu-digital/hp/?e=rina-budi', 'cek-barang': 'cek-barang/pemilik.html', 'serah-terima': 'serah-terima/pemilik.html?e=rina-budi',
        'telepon': 'telepon-pesan-suara/pemilik/?e=rina-budi', 'lagu-acara': 'vinyl-player/kelola/?acara=rina-budi', 'lagu-pribadi': 'vinyl-player/pribadi/'}
S = {}
def google(r):
    q = {k: v[0] for k, v in parse_qs(urlparse(r.request.url).query).items()}; S['balik'] = q['redirect_uri']
    r.fulfill(content_type='text/html', body='<script>location.replace(%s)</script>' % json.dumps(f"{q['redirect_uri']}#state={q['state']}&" + ('error=access_denied' if S['batal'] else 'id_token=BUKTI')))
def server(r):
    u = r.request.url; tok = (r.request.headers.get('authorization') or '').replace('Bearer ', ''); H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
    j = lambda isi, s=200: r.fulfill(status=s, json=isi, headers=H)
    sesi = lambda t: {'access_token': t, 'refresh_token': 'r', 'expires_in': 3600, 'user': {'email': 'pemilik@contoh.test'}}
    kuat = tok in (GK, LK) or (tok == G and S['kenal'])
    if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
    if 'grant_type=id_token' in u: return j(sesi(G))
    if 'grant_type=password' in u: return j(sesi(L))
    if u.endswith('/verify'): S['kenal'] = True; return j(sesi(GK if tok == G else LK))
    if u.endswith('/challenge'): return j({'id': 'c'})
    if u.endswith('/auth/v1/user'): return j({'id': 'x', 'factors': [{'id': 'f1', 'factor_type': 'totp', 'status': 'verified'}]})
    if u.endswith('/kk_peran_saya'): return j({'mfa': kuat})
    if u.endswith('/rpc/peran_saya'): return j(S['peran'] if kuat else None)
    if '/rest/v1/pemilik' in u: return j([{'user_id': 'x'}])
    return j(None if '/rpc/' in u else [])
hasil = []
def cek(n, ok, ket=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n, '' if ok else ket)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    def buka(alat, lebar=390, klien='contoh.apps.googleusercontent.com', ua=None, **k):
        S.clear(); S.update(kenal=True, peran='pemilik', batal=False, balik=None); S.update(k)
        c = b.new_context(viewport={'width': lebar, 'height': 844}, user_agent=ua, service_workers='block'); pg = c.new_page(); pg.set_default_timeout(20000)
        c.route('https://fonts.g*/**', lambda r: r.abort()); c.route('https://stub.test/**', server); c.route('https://accounts.google.com/**', google)
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{},GOOGLE_CLIENT_ID:'%s'};" % klien))
        pg.goto(f'{BASE}/produk/{ALAT[alat]}'); return pg
    TOMBOL = 'button.dk-google-tombol'; SANDI = 'a[data-dk-masuk]'
    for alat, alamat in ALAT.items():
        pg = buka(alat); t = pg.locator(TOMBOL)
        try: t.wait_for()
        except Exception: cek(f'{alat}: ada tombol Google', False); pg.context.close(); continue
        k = t.bounding_box(); cek(f'{alat}: tombol Google besar, jalan kata sandi tetap ada, tidak melebar', k['height'] >= 44 and pg.locator(SANDI).is_visible() and pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), k)
        if GBR: pg.wait_for_timeout(500); pg.screenshot(path=f'{GBR}/alat-{alat}.png')
        t.click(); pg.wait_for_url(f'**/produk/{alamat.split("?")[0]}*'); pg.wait_for_timeout(900)
        cek(f'{alat}: sesudah Google kembali ke alamat semula, tidak diminta masuk lagi', pg.url.split('#')[0] == f'{BASE}/produk/{alamat}' and not pg.locator(TOMBOL).is_visible(), pg.url)
        cek(f'{alat}: alamat kembali Google tetap yang terdaftar, bukti tidak tertinggal', S['balik'] == BASE + '/produk/pemilik/' and 'BUKTI' not in pg.url + pg.evaluate('JSON.stringify([localStorage,sessionStorage])')); pg.context.close()
    beranda = lambda pg: pg.wait_for_selector('#v-beranda:not([hidden])')
    kode = lambda pg: (pg.wait_for_selector('#v-kode:not([hidden])'), pg.fill('#kode6', '123456'), pg.click('#form-kode button[type=submit]'))
    pg = buka('hp-kru', kenal=False); pg.click(TOMBOL); kode(pg); pg.wait_for_url('**/hp/?e=rina-budi'); cek('akun belum dikenal: kode diminta dulu, baru kembali', True); pg.context.close()
    pg = buka('hp-kru', kenal=False); pg.click(SANDI); pg.fill('#email', 'a@b.test'); pg.fill('#sandi', '12345678'); pg.click('#form-masuk button'); kode(pg); pg.wait_for_url('**/hp/?e=rina-budi'); cek('kata sandi + kode juga kembali ke halaman semula', True); pg.context.close()
    pg = buka('hp-kru', batal=True); pg.click(TOMBOL); pg.wait_for_function("/dibatalkan/.test(document.querySelector('#pesan-masuk')?.textContent)"); cek('dibatalkan di Google: layar masuk dengan pesan, tanpa sesi', not pg.evaluate("localStorage.getItem('dk-owner-sesi')")); pg.context.close()
    for n, a in (('situs lain', 'https://jahat.test/'), ('garis miring ganda', '//jahat.test/produk/'), ('skrip', 'javascript:alert(1)'), ('keluar folder', '/produk/../lain/'), ('dasbor sendiri', '/produk/pemilik/')):
        pg = buka('hp-kru'); pg.evaluate("a => sessionStorage.setItem('dk-tuju', JSON.stringify({ a, t: Date.now() }))", a); pg.goto(f'{BASE}/produk/pemilik/'); pg.click('#google-masuk'); beranda(pg); cek(f'tujuan {n} ditolak: tetap di dasbor', '/produk/pemilik/' in pg.url, pg.url); pg.context.close()
    pg = buka('hp-kru'); pg.evaluate("sessionStorage.setItem('dk-tuju', JSON.stringify({ a: '/produk/cek-barang/pemilik.html', t: Date.now() - 11 * 60000 }))"); pg.goto(f'{BASE}/produk/pemilik/'); pg.click('#google-masuk'); beranda(pg); cek('tujuan lama (lebih dari 10 menit) diabaikan', '/produk/pemilik/' in pg.url); pg.context.close()
    pg = buka('hp-kru', klien=''); pg.wait_for_selector(SANDI); cek('Client ID kosong: tanpa tombol Google, tautan dasbor tetap ada', not pg.locator(TOMBOL).count()); pg.context.close()
    pg = buka('hp-kru', ua='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 350'); pg.wait_for_selector(SANDI); cek('dibuka dari Instagram: tanpa tombol buntu', not pg.locator(TOMBOL).count()); pg.context.close()
    pg = buka('hp-kru', peran=None); pg.click(TOMBOL); pg.wait_for_selector('#v-izin:not([hidden])')
    cek('akun Google yang belum terdaftar: diminta menghubungi pemilik, kode Supabase terlipat', 'Minta pemilik' in pg.inner_text('#v-izin') and not pg.locator('#izin-kode').is_visible() and pg.locator('#izin-keluar').is_visible())
    if GBR: pg.wait_for_timeout(500); pg.screenshot(path=f'{GBR}/alat-belum-terdaftar.png')
    pg.context.close()
    b.close()
print(f'SEMUA LOLOS {len(hasil)}' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(not all(hasil))
