# Uji masuk lewat Google di dasbor pemilik. Google dan Supabase palsu, di dalam uji: TIDAK ke layanan asli.
# Jalankan dari akar repo: python produk/pemilik/tes/uji-google.py http://127.0.0.1:<port> [folder gambar]
import base64, hashlib, json, sys
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; GBR = sys.argv[2] if len(sys.argv) > 2 else None
def jwt(aal, *cara): return 'e30.' + base64.urlsafe_b64encode(json.dumps({'sub': 'x', 'aal': aal, 'amr': [{'method': c, 'timestamp': 1} for c in cara]}).encode()).decode().rstrip('=') + '.x'
G, GK, L = jwt('aal1', 'oauth'), jwt('aal2', 'oauth', 'totp'), jwt('aal1', 'password')
EV = {"id": "e1", "slug": "rina-budi", "style": "gebyok-asri", "status": "draft", "created_at": "2026-12-01", "config": {"names": ["Rina", "Budi"], "date": "2027-02-02T10:00:00+08:00", "paket": {}}}
S = {}
def google(route):
    q = {k: v[0] for k, v in parse_qs(urlparse(route.request.url).query).items()}; S['google'] = q
    isi = 'error=access_denied' if S['batal'] else 'id_token=BUKTI'
    tujuan = f"{q['redirect_uri']}#state={'palsu' if S['state_palsu'] else q['state']}&{isi}"
    route.fulfill(content_type='text/html', body=f'<script>location.replace({json.dumps(tujuan)})</script>')
def server(route):
    r = route.request; u = r.url; tok = (r.headers.get('authorization') or '').replace('Bearer ', ''); S['minta'].append((r.method, u.split('stub.test')[1], tok, r.headers.get('content-profile')))
    if 'grant_type=id_token' in u:
        S['tukar'].append(json.loads(r.post_data)); return route.fulfill(json={'access_token': G, 'refresh_token': 'r', 'expires_in': 3600, 'user': {'email': 'pemilik@contoh.test'}}) if not S['ditolak'] else route.fulfill(status=400, json={'msg': 'no'})
    if u.endswith('/kk_sesi_catat'):
        S['tercatat'] = S['catat'] == 'ok' or tok == GK; return route.fulfill(json='ok' if S['tercatat'] else S['catat'])
    kuat = tok == GK or (tok == G and S['tercatat'])
    if u.endswith('/kk_peran_saya'): return route.fulfill(json={'mfa': kuat}) if not S['server_lama'] else route.fulfill(status=404, json={'message': 'tidak ada'})
    if u.endswith('/auth/v1/user'): return route.fulfill(json={'id': 'x', 'factors': [{'id': 'f1', 'factor_type': 'totp', 'status': 'verified'}]})
    if u.endswith('/challenge'): return route.fulfill(json={'id': 'c'})
    if u.endswith('/verify'): return route.fulfill(json={'access_token': GK, 'refresh_token': 'r2', 'expires_in': 3600, 'user': {'email': 'pemilik@contoh.test'}})
    if '/auth/v1/' in u: return route.fulfill(json={})
    if u.endswith('/rpc/peran_saya'): return route.fulfill(json='pemilik' if kuat else None)
    if '/rest/v1/pemilik' in u: return route.fulfill(json=[{'user_id': 'x'}])
    if '/rpc/' in u: return route.fulfill(json=None)
    if '/rest/v1/events' in u: return route.fulfill(json=[EV] if kuat else [])
    if r.method == 'HEAD': return route.fulfill(status=200, headers={'content-range': '0-0/0'})
    return route.fulfill(json=[])
hasil = []
def cek(n, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    def buka(lebar=390, klien='contoh.apps.googleusercontent.com', ua=None, sesi=None, alamat='', **k):
        S.clear(); S.update(minta=[], tukar=[], google=None, batal=False, state_palsu=False, ditolak=False, catat='ok', tercatat=False, server_lama=False); S.update(k)
        pg = b.new_context(viewport={'width': lebar, 'height': 844}, user_agent=ua).new_page(); pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e)))
        pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{'Accept-Profile':'kenari','Content-Profile':'kenari'},GOOGLE_CLIENT_ID:'%s'};" % klien))
        pg.route('https://stub.test/**', server); pg.route('https://accounts.google.com/**', google)
        if sesi: pg.add_init_script("if(!localStorage.getItem('dk-owner-sesi'))localStorage.setItem('dk-owner-sesi',JSON.stringify({access_token:'%s',refresh_token:'r',exp:Date.now()+36e5}))" % sesi)
        pg.goto(f'{BASE}/produk/pemilik/{alamat}'); return pg
    foto = lambda pg, n: GBR and (pg.wait_for_timeout(900), pg.screenshot(path=f'{GBR}/google-{n}.png'))
    muncul = lambda pg, v: pg.wait_for_selector(f'{v}:not([hidden])', timeout=25000)
    pg = buka(); muncul(pg, '#v-masuk'); foto(pg, 'masuk-390'); cek('tombol Google tampil, email + password tetap ada', pg.is_visible('#google-masuk') and pg.is_visible('#sandi'))
    cek('tombol cukup besar untuk jari', pg.locator('#google-masuk').bounding_box()['height'] >= 44)
    pg.click('#google-masuk'); muncul(pg, '#v-beranda'); foto(pg, 'beranda-390'); q, t = S['google'], S['tukar'][0]
    cek('sekali ketuk: langsung ke beranda tanpa kode', len(S['tukar']) == 1 and not any('/verify' in m[1] for m in S['minta']))
    cek('hanya minta nama + email; nonce Google = sidik nonce yang dikirim ke server', q['scope'] == 'openid email profile' and q['response_type'] == 'id_token' and hashlib.sha256(t['nonce'].encode()).hexdigest() == q['nonce'])
    cek('alamat kembali tetap satu', q['redirect_uri'] == BASE + '/produk/pemilik/')
    cek('bukti Google tidak tertinggal di alamat atau penyimpanan', 'BUKTI' not in pg.url and 'BUKTI' not in pg.evaluate('JSON.stringify([localStorage,sessionStorage])'))
    cek('fungsi pencatat dipanggil di schema public', [m[3] for m in S['minta'] if 'kk_sesi_catat' in m[1]] == ['public']); pg.reload(); muncul(pg, '#v-beranda'); cek('dibuka lagi: tetap masuk', not pg.err); pg.context.close()
    for catat in ('kode', 'ulang'):
        pg = buka(catat=catat); pg.click('#google-masuk'); muncul(pg, '#v-kode'); cek(f'server menjawab "{catat}": minta kode, data acara belum diminta', not any('/events' in m[1] for m in S['minta']))
        pg.fill('#kode6', '123456'); pg.click('#form-kode button[type=submit]'); muncul(pg, '#v-beranda'); cek(f'"{catat}" + kode: masuk dan akun Google dicatat', S['tercatat']); pg.context.close()
    pg = buka(server_lama=True, catat='bukan'); pg.click('#google-masuk'); muncul(pg, '#v-kode'); cek('server belum kenal Google: tertutup, minta kode', True); pg.context.close()
    pg = buka(sesi=L, tercatat=True); muncul(pg, '#v-kode'); cek('sesi password biasa tetap minta kode', True); pg.context.close()
    for n, k in (('dibatalkan', {'batal': True}), ('state palsu', {'state_palsu': True}), ('ditolak server', {'ditolak': True})):
        pg = buka(**k); pg.click('#google-masuk'); pg.wait_for_function("/Google/.test(document.querySelector('#pesan-masuk')?.textContent) && !/Membuka/.test(document.querySelector('#pesan-masuk')?.textContent)", timeout=25000)
        cek(f'{n}: kembali ke layar masuk dengan pesan, tanpa sesi', pg.is_visible('#v-masuk') and not pg.evaluate("localStorage.getItem('dk-owner-sesi')") and (n == 'ditolak server' or not S['tukar'])); pg.context.close()
    pg = buka(alamat='#state=abc&id_token=CURIAN'); muncul(pg, '#v-masuk'); pg.wait_for_timeout(500); cek('tautan berisi bukti orang lain ditolak', not S['tukar'] and 'CURIAN' not in pg.url); pg.context.close()
    pg = buka(klien=''); muncul(pg, '#v-masuk'); cek('Client ID kosong: tombol tidak ada (keadaan website sekarang)', not pg.is_visible('#google')); pg.context.close()
    pg = buka(ua='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Instagram 350'); muncul(pg, '#v-masuk'); cek('dibuka dari Instagram: petunjuk, bukan tombol buntu', not pg.is_visible('#google-masuk') and 'Buka di browser' in pg.inner_text('#google-ket')); pg.context.close()
    pg = buka(); muncul(pg, '#v-masuk'); cek('layar masuk: gambar rumah termuat, label Kata sandi, tidak melebar', pg.evaluate("async () => { const u = getComputedStyle(document.querySelector('.masuk-rumah'), '::before').backgroundImage.match(/url\\(\"(.+)\"\\)/)[1], i = new Image(); i.src = u; await i.decode(); return i.naturalWidth > 0 && /Kata sandi/.test(document.querySelector('#form-masuk').innerText) && document.documentElement.scrollWidth <= innerWidth; }"))
    pg = buka(1180); muncul(pg, '#v-masuk'); foto(pg, 'masuk-1180'); cek('tidak ada galat', not pg.err); b.close()
print(f'SEMUA LOLOS {len(hasil)}' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(not all(hasil))
