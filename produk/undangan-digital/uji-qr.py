# Uji baca QR check-in di layar undangan: zxing, pyzbar, dan jsQR (dipakai pemindai check-in di iPad).
# Pakai (server lokal di 127.0.0.1:8790 menyajikan folder produk/): python uji-qr.py contoh-kereta-malam [warna,warna]
# Keluar dengan kode 1 bila zxing atau jsQR gagal di salah satu keadaan. pyzbar hanya dilaporkan: ia lemah pada QR miring.
import base64, io, sys
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
import zxingcpp
from pyzbar import pyzbar
slug, warna = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else '').split(',')
PANJANG = 'https://kenari.dkandco.id/produk/undangan-digital/u/?e=muhammad-fathurrahman-dan-siti-nurhaliza-2027&u=k7x2m9qa'
BACA = """async d=>{const i=new Image();i.src='data:image/png;base64,'+d;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;
const g=c.getContext('2d');g.drawImage(i,0,0);return jsQR(g.getImageData(0,0,c.width,c.height).data,c.width,c.height,{inversionAttempts:'dontInvert'})?.data??null}"""
gagal = 0
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    alat = b.new_page(); alat.add_script_tag(url='https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js')
    def periksa(nama, png, harap):
        global gagal
        im = Image.open(io.BytesIO(png)).convert('RGB'); k = lambda s: im.resize((int(im.width * s), int(im.height * s)), Image.LANCZOS); r = []
        for n, t in (('1x', im), ('0.8x', k(.8)), ('0.6x', k(.6)), ('0.33x', k(.33)), ('buram', k(.5).filter(ImageFilter.GaussianBlur(1))),
                     ('miring', k(.6).rotate(12, expand=True, fillcolor=(40, 40, 40))), ('pudar', k(.6).point(lambda v: int(70 + v * .55)))):
            o = io.BytesIO(); t.save(o, 'PNG')
            z = harap in [x.text for x in zxingcpp.read_barcodes(t)]; y = harap in [x.data.decode() for x in pyzbar.decode(t)]
            j = alat.evaluate(BACA, base64.b64encode(o.getvalue()).decode()) == harap
            gagal += not (z and j); r.append(f"{n}:{'z' if z else '-'}{'p' if y else '-'}{'j' if j else '-'}")
        print(nama, ' '.join(r))
    for w in warna:
        c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, reduced_motion='reduce'); pg = c.new_page()
        pg.route('**/undangan-digital/config.js*', lambda r: r.fulfill(content_type='text/javascript', body='window.UNDANGAN_CONFIG={};'))
        pg.goto(f'http://127.0.0.1:8790/undangan-digital/u/?e={slug}&u=k7x2&warna={w}'); pg.wait_for_selector('#open'); pg.wait_for_timeout(1200); pg.click('#open'); pg.wait_for_timeout(1500)
        if pg.locator('#menu [data-ke=acara]').count(): pg.evaluate("document.querySelector('#menu [data-ke=acara]').click()"); pg.wait_for_timeout(1500)  # Kampung Pesta: isinya di dalam lembar
        pg.evaluate("document.querySelectorAll('img').forEach(i=>i.loading='eager');document.querySelector('#qr').scrollIntoView({block:'center'})"); pg.wait_for_timeout(1500)
        periksa(w or 'bawaan', pg.screenshot(), pg.evaluate("location.origin+location.pathname") + f'?e={slug}&u=k7x2')
        pg.evaluate("u=>{document.querySelector('#qr').innerHTML=DK_QR.svg(u,{...window.UNDANGAN_THEME?.qr?.svg})}", PANJANG)
        periksa((w or 'bawaan') + ' tautan panjang', pg.screenshot(), PANJANG); c.close()
    b.close()
print('GAGAL' if gagal else 'OK', slug); sys.exit(1 if gagal else 0)
