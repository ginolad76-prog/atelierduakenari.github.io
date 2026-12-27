# Uji dasbor saat server tidak menjawab: akun pemilik tidak boleh disebut "belum jadi pemilik". Server palsu, TIDAK ke database asli.
# python produk/pemilik/tes/uji-putus.py http://127.0.0.1:<port>
import os, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f' ({info})' if info and not ok else ''))
SESI = "localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))"
KEPALA = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
def jawab(jenis):
    def f(r):
        if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=KEPALA)
        if jenis == 'putus': return r.abort()
        if jenis == '503': return r.fulfill(status=503, body='{}', headers=KEPALA)
        return r.fulfill(json=None if '/peran_saya' in r.request.url else False if '/rpc/' in r.request.url else [], headers=KEPALA) # server sehat, akun memang bukan pemilik
    return f
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    for jenis, tunggu in (('putus', '.dk-gagal'), ('503', '.dk-gagal'), ('bukan', '#v-izin:not([hidden])')):
        c = b.new_context(viewport={'width': 360, 'height': 740}, reduced_motion='reduce'); pg = c.new_page(); pg.add_init_script(SESI)
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        c.route('https://stub.test/**', jawab(jenis)); pg.goto(f'{BASE}/produk/pemilik/')
        try: pg.wait_for_selector(tunggu, timeout=8000); ada = True
        except Exception: ada = False
        cek(f'{jenis}: layar yang benar tampil', ada, pg.locator('#isi, body').first.inner_text()[:120])
        if jenis != 'bukan':
            cek(f'{jenis}: tidak menyuruh menjalankan kode, ada tombol Coba lagi, sesi tetap ada', not pg.locator('#v-izin').is_visible() and pg.get_by_role('button', name='Coba lagi').count() == 1 and pg.evaluate("!!localStorage.getItem('dk-owner-sesi')"))
        c.close()
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
