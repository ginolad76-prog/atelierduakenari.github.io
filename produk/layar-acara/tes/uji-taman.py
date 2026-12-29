# Uji taman di layar TV + keterbacaan TV kuis (Playwright + Chrome, server tiruan: TIDAK ke database asli).
# python produk/layar-acara/tes/uji-taman.py http://127.0.0.1:<port> <folder-gambar>
import sys
from playwright.sync_api import sync_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if info and not ok else ''), flush=True)
EV = {'names': ['Rina', 'Fajar'], 'date': '2027-06-06T09:00:00+08:00', 'city': 'Samarinda', 'theme': {}, 'paket': {}}
PANJANG = 'Raden Ajeng Kartika Ayuningtyas Kusumaningrum'
S = {'mode': 'undian', 'kuis': {}}
P = [{'nama': PANJANG[:30], 'skor': 4200}, {'nama': 'Meja 3', 'skor': 3900}, {'nama': 'Muhammad Abdurrahman Wicaksono', 'skor': 3100}]
def kuis(tahap, **x): return {'tahap': tahap, 'soal_ke': 1, 'total': 8, 'baca': 3, 'jawab': 15, 'peserta': 42, 'siap': True, 'dijawab': 18, 'sekarang': '2027-01-01T00:00:08Z',
    'soal': {'teks': 'Di mana Rina dan Fajar pertama kali bertemu?', 'pilihan': ['Kampus', 'Kantor', 'Kafe Tepian Mahakam', 'Pernikahan teman'], 'mulai': '2027-01-01T00:00:00Z'}, **x}
def api(r):
    f = r.request.url.rsplit('/', 1)[-1].split('?')[0]
    r.fulfill(json={'get_event': EV, 'kuis_status': S['kuis'], 'layar_baca': {'undian': {'id': 1, 'hadiah': 'Blender', 'nama': PANJANG}, 'keadaan': [{'peran': 'utama', 'mode': S['mode'], 'versi': 5}]}}.get(f, {}),
              headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
# (huruf dan nomor di dalam gambar QR adalah hiasan, bukan tulisan untuk dibaca)
# teks lebih kecil dari 2,8% tinggi layar tidak terbaca dari kursi belakang; teks juga tidak boleh keluar layar
KECIL = """() => [...document.querySelectorAll('body *')].filter(e => !e.closest('svg[role=img][aria-label^="Kode QR"]') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && [...e.childNodes].some(t => t.nodeType == 3 && t.data.trim()))
  .filter(e => { const r = e.getBoundingClientRect(); return parseFloat(getComputedStyle(e).fontSize) < innerHeight * .0275 || r.bottom > innerHeight || r.right > innerWidth || r.left < 0 || r.top < 0; }).map(e => e.textContent.trim().slice(0, 30))"""
# kata yang patah di tengah: satu kata menempati dua baris
PATAH = """() => [...document.querySelectorAll('.k .isi, .podium .nama')].flatMap(e => { const t = e.firstChild, r = document.createRange(); return [...t.data.matchAll(/\\S+/g)].filter(m => { r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); return r.getClientRects().length > 1; }).map(m => m[0]); })"""
BUNGA = "(s) => { const g = getComputedStyle(document.querySelector(s), '::before'); return g.display !== 'none' && g.backgroundImage.includes('rumpun'); }"
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    c = b.new_context(viewport={'width': 1280, 'height': 720}, reduced_motion='reduce'); rusak = []
    c.on('response', lambda r: rusak.append(r.url) if r.status >= 400 and BASE in r.url else None)
    c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
    c.route('https://stub.test/**', api); c.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    def buka(url, tunggu):
        pg = c.new_page(); pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e))); pg.goto(BASE + url); pg.wait_for_selector(tunggu); pg.wait_for_timeout(500); return pg
    for nama, st, tunggu in [('belum dibuka', kuis('tutup'), '#l-pesan.on'), ('menunggu', kuis('tunggu'), '#l-tunggu.on'), ('soal', kuis('soal'), '#l-soal.on'),
                             ('kunci', kuis('kunci', benar=2, hitung=[6, 4, 21, 3], papan=P), '#l-soal.kunci'), ('juara', kuis('juara', juara=P), '#l-juara.on')]:
        S['kuis'] = st; pg = buka('/produk/kuis-pengantin/tv/?e=acara-uji', tunggu)
        k, x = pg.evaluate(KECIL), pg.evaluate(PATAH)
        cek(f'TV kuis {nama}: semua tulisan terbaca dari jauh dan di dalam layar', not k, k); cek(f'TV kuis {nama}: tidak ada kata patah', not x, x)
        if nama == 'soal': cek('TV kuis soal: tetap bersih tanpa bunga', not pg.evaluate(BUNGA, '#l-soal'))
        elif nama != 'kunci': cek(f'TV kuis {nama}: ada taman', pg.evaluate(BUNGA, tunggu))
        cek(f'TV kuis {nama}: tanpa error', not pg.err, pg.err[:1]); pg.screenshot(path=f'{OUT}/taman-kuis-{nama.split()[0]}.png'); pg.close()
    pg = buka('/produk/layar-acara/?e=acara-uji', '#undian:not([hidden])')
    k = pg.evaluate(KECIL); cek('undian: nama pemenang panjang muat dan tidak mepet bawah', not k and pg.locator('#undian-nama').evaluate('e => e.getBoundingClientRect().bottom < innerHeight * .88'), k); cek('undian: taman dan kenari tampil', pg.evaluate(BUNGA, '#undian') and pg.locator('#undian .tm-kenari').evaluate('i => i.naturalWidth > 0 && i.offsetWidth > 0'))
    pg.screenshot(path=f'{OUT}/taman-undian.png'); pg.close()
    for gaya, bunga, burung in [('jawa', True, True), ('serambi-malam', True, False), ('pixel', False, False), ('minimal', False, False)]:
        EV['style'] = gaya; pg = buka('/produk/layar-acara/?e=acara-uji', '#undian:not([hidden])')
        cek(f'tema {gaya}: bunga {"ada" if bunga else "tidak ada"}, burung {"ada" if burung else "tidak ada"}', pg.evaluate(BUNGA, '#undian') == bunga and pg.locator('#undian .tm-kenari').is_visible() == burung); pg.close()
    cek('semua gambar dan berkas termuat', not rusak, rusak[:3])
    b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
