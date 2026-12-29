# Uji galeri bercerita Serah Terima. Acara contoh saja, Supabase diputus: TIDAK ke database asli.
# Jalankan: python produk/serah-terima/tes/uji-cerita.py http://127.0.0.1:<port> [folder gambar]
import json, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None
hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f' ({info})' if info and not ok else ''))
PIXEL = '<svg xmlns="http://www.w3.org/2000/svg" width="700" height="1050"><rect width="700" height="1050" fill="#b98"/></svg>'
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    def buka(w=390, h=844, ubah=None, **k):
        pg = b.new_context(viewport={'width': w, 'height': h}, **k).new_page(); pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e)))
        pg.route('**/*supabase.co/**', lambda r: r.abort()); pg.route('https://fonts.**/**', lambda r: r.abort())
        pg.route('https://images.unsplash.com/**', lambda r: r.fulfill(content_type='image/svg+xml', body=PIXEL))
        if ubah:
            def ganti(r):
                d = r.fetch().json(); ubah(d); r.fulfill(json=d)
            pg.route('**/contoh/contoh-gebyok-asri.json', ganti)
        pg.goto(f'{BASE}/produk/serah-terima/?d=contoh-gebyok-asri&pin=123456'); pg.wait_for_selector('#isi:not([hidden])', timeout=20000); pg.wait_for_timeout(1500)
        return pg
    for w, h in ((390, 844), (820, 1180), (1180, 820)):
        pg = buka(w, h)
        judul = pg.locator('.mo-teks h3').all_inner_texts(); jam = pg.locator('.mo-teks time').all_inner_texts()
        cek(f'{w}: kegiatan urut dengan jam susunan acara', judul == ['Tamu akad tiba', 'Akad nikah', 'Upacara panggih', 'Resepsi dan ramah tamah'] and jam == ['08.30', '09.00', '11.00', '11.30'], (judul, jam))
        for i in range(len(judul)): pg.locator('.mo-besar').nth(i).scroll_into_view_if_needed(); pg.wait_for_timeout(250)
        pg.wait_for_timeout(1200)
        cek(f'{w}: semua foto besar terbuka sesudah digulir', pg.evaluate("[...document.querySelectorAll('.mo-besar button')].every(e=>['none','inset(0px)'].includes(getComputedStyle(e).clipPath))"))
        cek(f'{w}: tidak bergeser ke samping, tanpa error', pg.evaluate('document.documentElement.scrollWidth<=innerWidth') and not pg.err, pg.err)
        if w == 390:
            pg.locator('.mo-besar button').nth(1).click(); cek('foto kegiatan bisa dibuka besar', pg.locator('#lightbox').evaluate('d=>d.open'))
        pg.context.close()
    pg = buka(reduced_motion='reduce'); cek('kurangi gerak: foto langsung terlihat', pg.evaluate("[...document.querySelectorAll('.mo-besar button')].every(e=>getComputedStyle(e).clipPath==='none')")); pg.context.close()
    def tanpa_jam(d):
        for f in d['manifest']['album']['photos']: f.pop('waktu', None)
    pg = buka(ubah=tanpa_jam); cek('kiriman lama tanpa jam: bagian ini tidak muncul, album tetap ada', pg.locator('#momen').is_hidden() and pg.locator('#grid li').count() == 8 and not pg.err, pg.err); pg.context.close()
    def ujung(d):
        f = d['manifest']['album']['photos']; f[0]['waktu'] = '2027-06-05T23:30:00Z'; f[1]['waktu'] = '2027-06-09T10:00:00+08:00'
    pg = buka(ubah=ujung); t = pg.locator('.mo-teks h3').all_inner_texts()
    cek('foto sebelum kegiatan pertama punya tempat; foto kiriman berhari-hari kemudian hanya di album', t[0] == 'Sebelum acara' and pg.locator('.mo-teks time').first.inner_text() == '07.30' and pg.locator('#momen button[data-i="1"]').count() == 0 and pg.locator('#grid li').count() == 8, t); pg.context.close()
    # nama panjang: berkas acara diganti di jalan
    pg = b.new_context(viewport={'width': 320, 'height': 640}).new_page(); pg.route('**/*supabase.co/**', lambda r: r.abort()); pg.route('https://images.unsplash.com/**', lambda r: r.fulfill(content_type='image/svg+xml', body=PIXEL))
    def nama(r):
        d = r.fetch().json(); d['names'] = ['Raden Ajeng Kartika <b>Ayuningtyas</b>', 'Muhammad Abdurrahman Wicaksono']; r.fulfill(json=d)
    pg.route('**/events/contoh-gebyok-asri.json', nama); pg.goto(f'{BASE}/produk/serah-terima/?d=contoh-gebyok-asri&pin=123456'); pg.wait_for_selector('#isi:not([hidden])'); pg.wait_for_timeout(1500)
    cek('nama sangat panjang di HP 320: muat, dan tulisan aneh tidak jadi kode', pg.evaluate("document.documentElement.scrollWidth<=innerWidth&&!document.querySelector('#h-names b')&&[...document.querySelectorAll('#h-names span')].every(s=>s.getBoundingClientRect().right<=innerWidth)"))
    b.close()
print('SEMUA LOLOS' if all(hasil) else f'GAGAL {hasil.count(False)}'); sys.exit(0 if all(hasil) else 1)
