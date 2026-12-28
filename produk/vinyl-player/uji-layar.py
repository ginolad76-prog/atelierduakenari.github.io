# Uji layar Lagu Acara: tombol >= 44 px, tulisan >= 14 px, judul panjang utuh, layar gagal, dan data tamu berisi kode jahat.
# Mode contoh, tidak menyentuh database asli. python produk/vinyl-player/uji-layar.py [folder-gambar] [akar-produk]
import functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
AKAR = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path(__file__).resolve().parents[2]
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class S(http.server.ThreadingHTTPServer): request_queue_size = 128  # bawaan 5: sambungan ditolak saat ramai, halaman jadi kosong
srv = S(('127.0.0.1', 0), functools.partial(H, directory=str(AKAR)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f'http://127.0.0.1:{srv.server_port}/produk/vinyl-player/'
gagal = []
def cek(n, ok, ket=''):
    print(('OK    ' if ok else 'GAGAL ') + n + ('' if ok else f'  {ket}'))
    if not ok: gagal.append(n)
TAMPAK = "e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'"
KECIL = "[...document.querySelectorAll('button,summary,select,a.btn,nav a,input[type=text],input[type=range]')].filter(%s).filter(e=>{const r=e.getBoundingClientRect();return r.width<43.5||r.height<43.5}).map(e=>(e.id||e.textContent.trim()||e.className)+' '+JSON.stringify([e.offsetWidth,e.offsetHeight]))" % TAMPAK
HURUF = "[...document.querySelectorAll('main *,header *,nav *,#gagal *')].filter(%s).filter(e=>!e.closest('#tt,svg,[aria-hidden=true]')&&[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<13.9&&parseFloat(getComputedStyle(e).fontSize)>0).map(e=>e.textContent.trim().slice(0,30)+' '+getComputedStyle(e).fontSize)" % TAMPAK
POTONG = "s=>[...document.querySelectorAll(s)].filter(%s).filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+3).map(e=>e.textContent.slice(0,40))" % TAMPAK
JAHAT = '''"><img src=x onerror="window.__kena=1"><script>window.__kena=1</script>'''
PANJANG = 'Lagu Yang Judulnya Panjang Sekali Untuk Menyambut Keluarga Besar Kedua Mempelai'
with sync_playwright() as p:
    br = p.chromium.launch(channel='chrome')
    def buka(alamat, w=375, h=812, tukar=None, tunggu=900, gelap=False, sentuh=True, kode=None):
        ctx = br.new_context(viewport={'width': w, 'height': h}, has_touch=sentuh, color_scheme='dark' if gelap else 'light')
        ctx.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body='window.UNDANGAN_CONFIG={SUPABASE_URL:"https://uji.invalid",SUPABASE_ANON_KEY:"x"};'))
        ctx.route('https://uji.invalid/**', lambda r: r.abort())
        if kode: ctx.add_init_script(f"localStorage.setItem({json.dumps(kode)},'uji')")
        if tukar:
            def isi(r):
                t = r.fetch(); b = t.text()
                for a, c in tukar.items():
                    assert f"'{a}'" in b, a
                    b = b.replace(f"'{a}'", json.dumps(c).replace('</', '<\\/'))
                r.fulfill(response=t, body=b)
            ctx.route('**/bersama/contoh.js', isi)
        pg = ctx.new_page(); pg.galat = []; pg.on('pageerror', lambda e: pg.galat.append(str(e))); pg.goto(B + alamat); pg.wait_for_timeout(tunggu); return pg
    def foto(pg, n, penuh=False):
        if OUT: OUT.mkdir(parents=True, exist_ok=True); pg.screenshot(path=str(OUT / f'{n}.png'), full_page=penuh)
    def ukur(pg, n):
        cek(f'{n}: tombol >= 44 px', not pg.evaluate(KECIL), pg.evaluate(KECIL)); cek(f'{n}: tulisan >= 14 px', not pg.evaluate(HURUF), pg.evaluate(HURUF)[:8])
        cek(f'{n}: tidak meluber', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'), pg.evaluate('document.documentElement.scrollWidth')); cek(f'{n}: tanpa galat', not pg.galat, pg.galat)
    for w, h, d in [(360, 640, 'hp'), (375, 812, 'hp-tinggi'), (820, 1180, 'ipad'), (1280, 800, 'laptop')]:
        for hal in ['remote', 'kelola']:
            pg = buka(f'{hal}/?contoh=1', w, h, sentuh=w < 900); ukur(pg, f'{hal} {d}'); foto(pg, f'{hal}-{d}', True); pg.context.close()
            pg = buka(f'{hal}/', w, h); ukur(pg, f'{hal} tanpa alamat {d}'); foto(pg, f'{hal}-gagal-{d}')
            cek(f'{hal} tanpa alamat {d}: kartu tampil, tanpa istilah teknis', pg.locator('.dk-gagal').is_visible() and '=' not in pg.inner_text('body')); pg.context.close()
        pg = buka('?contoh=1', w, h, {'Langkah Pertama': PANJANG}); foto(pg, f'tamu-{d}', True)
        cek(f'tamu {d}: judul panjang utuh', not pg.evaluate(POTONG, '#judul,#daftar strong,#daftar small'), pg.evaluate(POTONG, '#judul,#daftar strong,#daftar small'))
        cek(f'tamu {d}: tulisan >= 14 px', not pg.evaluate(HURUF), pg.evaluate(HURUF)); cek(f'tamu {d}: tidak meluber', pg.evaluate('document.documentElement.scrollWidth<=innerWidth')); cek(f'tamu {d}: tanpa "Anda"', 'Anda' not in pg.inner_text('body')); pg.context.close()
    for hal in ['remote', 'kelola']: pg = buka(f'{hal}/?contoh=1', gelap=True); foto(pg, f'{hal}-gelap', True); pg.context.close()
    # ringkas teks: penjelasan di "?", isian lagu di balik "Atur", daftar kosong satu baris
    for w, d in [(393, 'iphone'), (1280, 'laptop')]:
        pg = buka('kelola/?contoh=1', w, 852); pg.wait_for_selector('#daftar-lagu li[data-id]')
        cek(f'ringkas {d}: isian lagu dan penjelasan terlipat', not pg.locator('.atur:visible, .tanya p:visible').count())
        cek(f'ringkas {d}: tidak ada paragraf di atas 12 kata', not pg.evaluate("[...document.querySelectorAll('main p,main label span')].filter(%s).filter(e=>!e.closest('details:not([open])')).map(e=>e.textContent.trim()).filter(t=>t.split(/\\s+/).length>12)" % TAMPAK))
        for s in pg.locator('.tanya summary').all(): s.focus(); pg.keyboard.press('Enter')
        cek(f'ringkas {d}: semua ? terbuka lewat papan ketik', pg.locator('.tanya p:visible').count() == pg.locator('.tanya').count() >= 4)
        pg.locator('[data-atur]').nth(1).click(); pg.locator('.atur:visible [data-momen]').fill('Potong kue'); pg.keyboard.press('Enter')
        pg.wait_for_function("[...document.querySelectorAll('.label-lagu')].some(e=>e.textContent.includes('Potong kue'))")
        cek(f'ringkas {d}: baris tetap terbuka sesudah disimpan', pg.locator('.atur:visible').count() == 1 and pg.locator('[data-atur][aria-expanded=true]').count() == 1)
        ukur(pg, f'ringkas {d} terbuka'); foto(pg, f'ringkas-{d}', True); pg.context.close()
    pg = buka('kelola/?contoh=1', 393, 852, {'vinyl_tracks': 'tanpa_lagu'}); cek('kelola kosong: satu baris', pg.locator('#daftar-lagu .kosong').inner_text() == 'Belum ada lagu.' and pg.locator('#daftar-lagu .kosong').bounding_box()['width'] > 300); pg.context.close()
    pg = buka('remote/?e=uji', 393, 852); cek('pasang remote: isian selebar layar', pg.locator('#kode').bounding_box()['width'] > 300); pg.context.close()
    pg = buka('kelola/?e=uji'); cek('kelola belum masuk: kartu', pg.locator('.dk-gagal').is_visible()); foto(pg, 'kelola-masuk'); pg.context.close()
    pg = buka('remote/?e=uji', kode='vinyl-kode-remote-uji'); cek('remote sinyal putus: kartu + Coba lagi', pg.locator('.dk-gagal button').is_visible())
    pg.wait_for_timeout(3600); cek('remote sinyal putus: tetap satu kartu, kode tidak hilang', pg.locator('.dk-gagal').count() == 1 and pg.evaluate("localStorage.getItem('vinyl-kode-remote-uji')") == 'uji'); foto(pg, 'remote-putus'); pg.context.close()
    # mode TV Piringan Pribadi di HP
    for w, h, d in [(360, 640, 'hp'), (375, 812, 'hp-tinggi'), (812, 375, 'hp-rebah'), (1920, 1080, 'tv')]:
        pg = buka('pribadi/?contoh=1', w, h); pg.evaluate("document.querySelector('#layar').click()"); pg.wait_for_timeout(600); foto(pg, f'tv-{d}')
        r = pg.evaluate("[...document.querySelectorAll('.tv-kendali button')].map(b=>{const r=b.getBoundingClientRect();return [b.id,r.width,r.height,r.left,r.right,r.top,r.bottom]})")
        cek(f'TV {d}: tombol >= 44 px dan di dalam layar', all(x[1] >= 44 and x[2] >= 44 and x[3] >= 0 and x[4] <= w and x[6] <= h for x in r), r)
        cek(f'TV {d}: tombol tidak bertumpuk', not [(a[0], b[0]) for i, a in enumerate(r) for b in r[i + 1:] if a[3] < b[4] - 1 and b[3] < a[4] - 1 and a[5] < b[6] - 1 and b[5] < a[6] - 1])
        cek(f'TV {d}: kotak Berikutnya memuat judulnya', pg.evaluate("(()=>{const k=document.querySelector('.tv-berikut'),b=k.querySelector('b');return b.getBoundingClientRect().right<=k.getBoundingClientRect().right})()"))
        info = pg.evaluate("(()=>{const a=document.querySelector('.tv-panggung').getBoundingClientRect(),i=document.querySelector('.tv-info').getBoundingClientRect(),s=document.querySelector('.tv-sampul').getBoundingClientRect();return [s.top-a.top,a.bottom-i.bottom]})()")
        cek(f'TV {d}: isi tidak terpotong', min(info) >= -1, info); pg.context.close()
    # data berisi kode jahat harus tampil sebagai tulisan biasa di semua layar
    for hal in ['remote/', 'kelola/', '', 'pemutar/', 'pemutar/|&layar=1', 'pemutar/|&kru=1']:
        a, _, x = hal.partition('|')
        pg = buka(f'{a}?contoh=1{x}', tukar={'Langkah Pertama': JAHAT, 'Masuk pengantin': JAHAT, 'Dua Kenari (CONTOH)': JAHAT, 'Siti Rahmah': JAHAT, 'Siti Rahmah & Ahmad Fauzi': JAHAT, 'Terima kasih sudah datang. Lagu ini kami pilih untuk menyambut kalian.': JAHAT})
        if a != 'pemutar/': pg.wait_for_selector({'remote/': '[data-play=t1]', 'kelola/': '#daftar-lagu li[data-id]', '': '#daftar li[data-i]'}[a])
        if a == 'remote/': cek('jahat remote: nama momen panjang utuh', not pg.evaluate(POTONG, '#momen button'), pg.evaluate(POTONG, '#momen button'))
        if a == 'remote/': pg.locator('[data-play=t1]').first.click(); pg.wait_for_function("document.querySelector('#judul').textContent.includes('<img')"); cek('jahat remote: judul yang diputar tampil sebagai teks', pg.inner_text('#judul') == JAHAT, pg.inner_text('#judul')); foto(pg, 'remote-jahat', True)
        cek(f'jahat {hal or "tamu"}: kode tidak berjalan', not pg.evaluate("window.__kena||document.querySelectorAll('img[src=x]').length"))
        if a != 'pemutar/': cek(f'jahat {hal or "tamu"}: tampil sebagai teks', '<img src=x' in pg.evaluate("document.body.innerText+[...document.querySelectorAll('input')].map(i=>i.value)"))
        pg.context.close()
    br.close()
print(f'\n{len(gagal)} gagal' if gagal else '\nLULUS semua'); sys.exit(bool(gagal))
