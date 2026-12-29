# Uji Layar Acara dari luar (Playwright + Chrome). config.js di-stub, semua panggilan Supabase dijawab palsu: TIDAK ke database asli.
# Jalankan: python produk/layar-acara/tes/uji-layar.py http://127.0.0.1:<port> <folder-gambar>
import json, sys, time
from playwright.sync_api import sync_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
ACARA = {"names": ["Sekar", "Wisnu"], "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "tz_label": "WITA", "city": "Samarinda",
         "theme": {"bg": "#1D2742", "fg": "#F7F1E3", "accent": "#D2A955"}, "style": "gebyok-asri",
         "paket": {"qr-digicam": {"pilihan": "album-tv"}, "buku-tamu-digital": {"pilihan": "polaroid"}, "kuis-pengantin": {"pilihan": "x"}}}
hasil = []
def cek(n, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n)
STUB = "window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"

def buka(b, w, h, putus=False, url='/produk/layar-acara/?e=sekar-wisnu&k=QRDIGI'):
    pg = b.new_page(viewport={'width': w, 'height': h})
    pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e)))
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body=STUB))
    pg.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    pg.route('https://fonts.gstatic.com/**', lambda r: r.abort())
    pg.route('**/qr-digicam/tv/**', lambda r: r.fulfill(content_type='text/html', body='<p id=m>digicam</p>'))
    pg.route('**/buku-tamu-digital/tv/**', lambda r: r.fulfill(content_type='text/html', body='<p id=m>bukutamu</p>'))
    pg.route('**/kuis-pengantin/tv/**', lambda r: r.fulfill(content_type='text/html', body='<p id=m>kuis</p>'))
    pg.route('https://stub.test/**', (lambda r: r.abort()) if putus else (lambda r: r.fulfill(json=ACARA if 'get_event' in r.request.url else [])))
    pg.goto(BASE + url); pg.wait_for_selector('#memuat', state='hidden', timeout=8000); time.sleep(2.6)  # tunggu momen masuk selesai
    return pg

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    # ---- irisan 1: layar diam terbaca dari jauh di proyektor 16:9 ----
    for w, h in [(1280, 720), (1920, 1080)]:
        pg = buka(b, w, h)
        teks = pg.locator('#diam').inner_text()
        cek(f'{w}: nama pengantin tampil', 'Sekar' in teks and 'Wisnu' in teks)
        cek(f'{w}: tanggal tampil', '2027' in teks or 'Juni' in teks)
        cek(f'{w}: QR ada', pg.locator('#diam svg').count() >= 1)
        tinggi = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('#nama')).fontSize)")
        cek(f'{w}: nama >= 8% tinggi layar ({tinggi:.0f}px)', tinggi >= 0.08 * h)
        kecil = pg.evaluate("[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType==3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<innerHeight*0.028).map(e=>e.textContent.trim().slice(0,25))")
        cek(f'{w}: tidak ada teks kecil (<2,8% tinggi) {kecil[:3]}', not kecil)
        tepi = pg.evaluate("[...document.querySelectorAll('#diam *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.left<innerWidth*.04||r.right>innerWidth*.96||r.top<innerHeight*.04||r.bottom>innerHeight*.96)}).map(e=>e.tagName+'.'+e.className)")
        cek(f'{w}: tidak ada isi di tepi 4% (sering terpotong proyektor) {tepi[:3]}', not tepi)
        cek(f'{w}: tanpa geser', pg.evaluate('document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight'))
        cek(f'{w}: tanpa error JS {pg.err[:1]}', not pg.err)
        pg.screenshot(path=f'{OUT}/diam-{w}.png')
        pg.close()
    # ---- irisan 2: ganti mode dengan clicker, peran layar, tanpa internet ----
    pg = buka(b, 1280, 720)
    patah = pg.evaluate("(()=>{const t=document.querySelector('#alamat').firstChild,r=document.createRange(),tops=[];for(let i=0;i<t.length;i++){r.setStart(t,i);r.setEnd(t,i+1);const b=r.getBoundingClientRect();if(b.width)tops.push([t.data[i],Math.round(b.top)])}return tops.filter((x,i)=>i&&x[1]>tops[i-1][1]&&!/[\\u200B/?&]/.test(tops[i-1][0])).map(x=>x[0])})()")
    cek(f'alamat hanya patah setelah / ? & {patah}', not patah)
    urut = []
    for _ in range(5):
        pg.keyboard.press('PageDown'); time.sleep(.5)
        urut.append(pg.evaluate("document.body.dataset.mode"))
    cek(f'clicker maju: digicam, bukutamu, kuis, angka acara, kembali ke sambutan {urut}', urut == ['digicam', 'bukutamu', 'kuis', 'angka', 'diam'])
    pg.keyboard.press('PageDown'); time.sleep(.4)
    src = pg.locator('#bingkai').get_attribute('src') or ''
    cek(f'slideshow memakai TV Digicam dengan kode QR acara ({src})', 'qr-digicam/tv/' in src and 'k=QRDIGI' in src and 'e=sekar-wisnu' in src)
    cek('papan nama mode tampil untuk kru', 'Slideshow foto' in pg.locator('#papan').inner_text())
    pg.keyboard.press('ArrowLeft'); time.sleep(.3)
    cek('mundur kembali ke sambutan', pg.evaluate("document.body.dataset.mode") == 'diam')
    pg.keyboard.press('PageDown'); pg.keyboard.press('PageDown'); time.sleep(.3); pg.keyboard.press('Home'); time.sleep(.3)
    cek('Home = layar tenang (sambutan)', pg.evaluate("document.body.dataset.mode") == 'diam' and pg.locator('#bingkai').is_hidden())
    pg.close()
    pg = buka(b, 1280, 720, url='/produk/layar-acara/?e=sekar-wisnu')
    pg.keyboard.press('PageDown'); time.sleep(.3)
    cek('tanpa kode QR digicam: slideshow dilewati', pg.evaluate("document.body.dataset.mode") == 'bukutamu')
    pg.close()
    pg = buka(b, 1280, 720, url='/produk/layar-acara/?e=sekar-wisnu&k=QRDIGI&peran=booth')
    cek('peran booth mulai dari slideshow', pg.evaluate("document.body.dataset.mode") == 'digicam')
    pg.close()
    pg = buka(b, 1280, 720, url='/produk/layar-acara/?e=sekar-wisnu&k=QRDIGI&peran=band')
    pg.keyboard.press('PageDown'); time.sleep(.3)
    cek('peran band: hanya sambutan sampai lirik tersedia', pg.evaluate("document.body.dataset.mode") == 'diam')
    pg.close()
    # tanpa internet: data acara tersimpan dari kunjungan sebelumnya tetap tampil, tanda offline kecil menyala
    ctx = b.new_context(viewport={'width': 1280, 'height': 720})
    pg = ctx.new_page(); pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body=STUB))
    pg.route('https://stub.test/**', lambda r: r.fulfill(json=ACARA)); pg.goto(BASE + '/produk/layar-acara/?e=sekar-wisnu'); pg.wait_for_selector('#diam:not([hidden])'); pg.close()
    pg = ctx.new_page(); pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body=STUB))
    pg.route('https://stub.test/**', lambda r: r.abort()); pg.goto(BASE + '/produk/layar-acara/?e=sekar-wisnu'); pg.wait_for_selector('#diam:not([hidden])', timeout=8000)
    cek('offline: nama tetap tampil dari simpanan', 'Wisnu' in pg.locator('#nama').inner_text())
    cek('offline: tanda kecil menyala', pg.locator('#putus').is_visible())
    ctx.close()
    # acara tidak bisa dimuat sama sekali: pesan jelas, bukan layar kosong
    pg2 = b.new_page(viewport={'width': 1280, 'height': 720}); pg2.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body=STUB))
    pg2.route('https://stub.test/**', lambda r: r.abort()); pg2.goto(BASE + '/produk/layar-acara/?e=acara-lain'); time.sleep(1.2)
    cek('gagal muat: pesan jelas untuk kru', 'Periksa internet' in pg2.locator('#memuat').inner_text())
    pg2.screenshot(path=f'{OUT}/layar-belum.png'); pg2.unroute('https://stub.test/**')
    pg2.route('https://stub.test/**', lambda r: r.fulfill(json=ACARA if 'get_event' in r.request.url else [])); pg2.wait_for_selector('#diam:not([hidden])', timeout=20000)
    cek('internet kembali: layar menyala sendiri tanpa muat ulang', 'Wisnu' in pg2.locator('#nama').inner_text() and pg2.evaluate("!document.documentElement.classList.contains('belum')"))
    pg2.goto(BASE + '/produk/layar-acara/'); pg2.wait_for_selector('.bl-judul'); t = pg2.locator('#memuat').inner_text()
    cek('tanpa kode acara: petunjuk dengan kata biasa, tanpa istilah teknis', 'tautan' in t and '?e=' not in t); pg2.screenshot(path=f'{OUT}/layar-tanpa-kode.png')
    pg2.close()
    # nama panjang tidak menabrak QR dan tidak keluar layar
    asli = ACARA; ACARA = {**asli, 'names': ['Raden Ajeng Kartika Ayuningtyas', 'Muhammad Abdurrahman Wicaksono']}
    pg3 = buka(b, 1280, 720)
    tabrak = pg3.evaluate("(()=>{const a=document.querySelector('.diam-kiri').getBoundingClientRect(),q=document.querySelector('.kartu-qr').getBoundingClientRect();return a.right>q.left||a.bottom>innerHeight*.96})()")
    cek('nama panjang tidak menabrak QR atau keluar layar', not tabrak)
    pg3.screenshot(path=f'{OUT}/diam-nama-panjang.png'); pg3.close(); ACARA = asli
    b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL')
sys.exit(0 if all(hasil) else 1)  # tanpa ini GitHub mengira lulus walau ada yang gagal
