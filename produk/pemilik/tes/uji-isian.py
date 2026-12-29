# Uji Isi website: nomor WA, harga, tulisan, dan gambar diubah di dasbor #website sampai halaman pengunjung berubah. Server tiruan: TIDAK ke database asli.
# python produk/pemilik/tes/uji-isian.py http://127.0.0.1:<port> [folder-gambar]
import io, json, os, re, sys
from datetime import datetime, timezone
from PIL import Image
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
V = []; BERKAS = {}; MODE = {'cara': 'ok'}
def tambah(isi, dari=None): V.insert(0, {'versi': len(V) + 1, 'isi': isi, 'dari': dari, 'pada': datetime.now(timezone.utc).isoformat()}); return len(V)
def server(r):
    q = r.request; u = q.url; fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
    if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
    if '/storage/v1/object/public/undangan/' in u:
        x = BERKAS.get(u.split('/undangan/')[-1]); return r.fulfill(body=x, content_type='image/jpeg', headers=H) if x else r.fulfill(status=404, headers=H)
    if '/storage/v1/object/undangan/' in u:
        if MODE['cara'] == 'putus': return r.abort()
        BERKAS[u.split('/undangan/')[-1]] = q.post_data_buffer; return r.fulfill(json={}, headers=H)
    if fn and fn.startswith('sakelar_'):
        if MODE['cara'] == 'putus': return r.abort()
        if fn == 'sakelar_baca': return r.fulfill(json={'versi': len(V), 'isi': V[0]['isi'] if V else {}}, headers=H)
        if fn == 'sakelar_riwayat': return r.fulfill(json=V, headers=H)
        d = json.loads(q.post_data)
        if d['p_dari'] != len(V): return r.fulfill(status=400, json={'message': 'Baru saja diubah di HP lain. Muat ulang dulu.'}, headers=H)
        return r.fulfill(json=tambah(d['p_isi'] if fn == 'sakelar_simpan' else next(x['isi'] for x in V if x['versi'] == d['p_versi'])), headers=H)
    if fn: return r.fulfill(json={'is_pemilik': True, 'peran_saya': 'pemilik', 'staf_daftar': []}.get(fn), headers=H)
    if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
    return r.fulfill(json=[], headers=H)
def foto(w, h, warna):
    b = io.BytesIO(); Image.new('RGB', (w, h), warna).save(b, 'JPEG'); return {'name': 'foto.jpg', 'mimeType': 'image/jpeg', 'buffer': b.getvalue()}
LAMA, BARU = '6285609299888', '6281234567890'
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    errs = []; tanya = []
    def konteks(w, h=850, pemilik=False, **k):
        c = b.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce', **k)
        if pemilik: c.add_init_script("if (location.protocol === 'http:') localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        c.route('https://stub.test/**', server); c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css')); c.route('https://wa.me/**', lambda r: r.fulfill(body='wa'))
        c.on('page', lambda g: g.on('pageerror', lambda e: errs.append(str(e)))); return c
    def tamu(w=393, jalur='/website/', c=None):
        g = (c or konteks(w)).new_page(); g.goto(BASE + jalur); g.wait_for_timeout(1000); return g
    LEBAR = 'document.documentElement.scrollWidth <= innerWidth'
    wa = lambda g: set(g.evaluate("[...document.querySelectorAll('a[href*=\"wa.me/\"]')].map(a => a.href.match(/wa\\.me\\/(\\d*)/)[1])"))

    c = konteks(393, pemilik=True, device_scale_factor=2 if OUT else 1); g = c.new_page(); g.on('dialog', lambda d: (tanya.append(d.message), d.accept()))
    g.goto(f'{BASE}/produk/pemilik/#website'); g.locator('#website-form').wait_for()
    ket = [x.inner_text() for x in g.locator('.laci-isi > summary small').all()]
    cek('empat laci langsung menyebut isinya sekarang', ket == ['0856-0929-9888 · @atelierduakenari', 'Mulai Rp1.250.000', 'Masih yang semula', 'Masih yang semula'] and not g.locator('#website-terbit').is_visible(), ket)
    if OUT: g.screenshot(path=f'{OUT}/isian-awal.png')
    F = lambda k, n=0: g.locator(f'[data-kolom="{k}"]').nth(n)
    kabar = lambda: g.locator('#website-kabar').inner_text()
    tunggu = lambda t: g.wait_for_function("t => document.querySelector('#website-kabar').textContent.includes(t)", arg=t)
    terbit = lambda: (g.wait_for_timeout(450), g.locator('#website-terbit').click())

    # -- nomor WhatsApp --
    g.locator('#laci-kontak > summary').click(); F('kontak.wa').fill('0812 34')
    cek('nomor kurang: dijelaskan di bawah kolomnya', 'belum lengkap' in g.locator('#laci-kontak').inner_text() and F('kontak.wa').get_attribute('aria-invalid') == 'true')
    F('kontak.wa').fill('+62 812-3456-7890'); F('kontak.wa').blur()
    cek('nomor dirapikan dan bisa dicoba dulu', F('kontak.wa').input_value() == '0812-3456-7890' and g.get_by_role('link', name='Coba chat ke nomor ini').get_attribute('href') == f'https://wa.me/{BARU}')
    F('kontak.instagram').fill('https://instagram.com/dua.kenari?x=1'); F('kontak.instagram').press('Enter')
    cek('tombol Enter di papan ketik HP tidak menerbitkan', not V and F('kontak.instagram').input_value() == 'dua.kenari')
    if OUT: g.locator('#laci-kontak').screenshot(path=f'{OUT}/isian-kontak.png')
    g.locator('#laci-kontak > summary').click()

    # -- harga --
    g.locator('#laci-harga > summary').click(); g.locator('.paket-isi > summary').nth(1).click()
    F('love-story.harga').fill('5000000'); F('love-story.harga').blur(); terbit()
    cek('harga terbalik ditolak, layar menunjuk kolomnya, tidak ada yang terbit', 'Harga The Love Story belum benar' in kabar() and 'masih di bawah' in g.locator('.paket-isi').nth(1).inner_text() and not V, kabar())
    F('love-story.harga', 0).fill('3600000'); F('love-story.harga', 1).fill('4900000')
    cek('angka diberi titik dan kartu paket ikut berubah', F('love-story.harga').input_value() == '3.600.000' and g.locator('.paket-isi summary').nth(1).inner_text().replace('\n', ' ') == 'The Love Story Rp3.600.000–Rp4.900.000', g.locator('.paket-isi summary').nth(1).inner_text())
    F('love-story.isi').fill('Undangan digital\n\n  Telepon pesan suara  '); F('love-story.nama').fill('Kisah Kita')
    if OUT: g.locator('#laci-harga').screenshot(path=f'{OUT}/isian-harga.png')
    g.locator('#laci-harga > summary').click()

    # -- tulisan --
    g.locator('#laci-tulisan > summary').click(); g.locator('#laci-tulisan .ruang-isi > summary').first.click()
    F('beranda.judul').fill('Suara tamu kalian, tersimpan <b>'); cek('tanda < ditolak', 'tidak bisa dipakai' in g.locator('#laci-tulisan').inner_text())
    F('beranda.judul').fill('Suara tamu kalian, abadi'); F('beranda.kalimat').fill('Diganti'); F('beranda.kalimat').fill(''); F('beranda.kalimat').blur()
    cek('dikosongkan = tulisan semula kembali', F('beranda.kalimat').input_value().startswith('Atelier kenangan'))
    g.locator('#laci-tulisan .ruang-isi > summary', has_text='Tanya jawab').click(); F('tanya2.jawab').fill('DP 40% untuk mengunci tanggal.')
    if OUT: g.locator('#laci-tulisan .ruang-isi').first.screenshot(path=f'{OUT}/isian-tulisan.png')
    g.locator('#laci-tulisan > summary').click()

    # -- gambar --
    g.locator('#laci-gambar > summary').click(); kotak = g.locator('.ganti-gambar', has_text='QR Digicam')
    MODE['cara'] = 'putus'; kotak.locator('input').set_input_files(foto(1800, 1200, '#2266aa')); g.wait_for_function("document.querySelector('#laci-gambar').textContent.includes('Sinyal putus')")
    cek('sinyal putus: gambar lama tetap, bisa dicoba lagi', 'lay-digicam' in kotak.locator('img').get_attribute('src') and kotak.locator('.tombol').is_enabled()); MODE['cara'] = 'ok'
    kotak.locator('input').set_input_files({'name': 'x.jpg', 'mimeType': 'image/jpeg', 'buffer': b'bukan gambar'}); g.wait_for_function("document.querySelector('#laci-gambar').textContent.includes('bukan foto')"); cek('berkas rusak dijelaskan', not BERKAS)
    kotak.locator('input').set_input_files(foto(1800, 1200, '#2266aa')); g.wait_for_function("document.querySelector('#laci-gambar').textContent.includes('Terpasang di draf')")
    x = list(BERKAS.items())[0]; cek('gambar dipotong ke ukuran bingkai sebelum dikirim', re.fullmatch(r'_website/gambar-[a-z0-9-]+\.jpg', x[0]) and Image.open(io.BytesIO(x[1])).size == (900, 473), x[0])
    g.locator('.ganti-gambar', has_text='The Heritage Collection').locator('input').set_input_files(foto(300, 200, '#aa6622')); g.wait_for_function("document.querySelector('#laci-gambar').textContent.includes('terlihat buram')"); cek('gambar kecil: diingatkan bisa buram', len(BERKAS) == 2)
    if OUT: g.locator('#laci-gambar').screenshot(path=f'{OUT}/isian-gambar.png')
    kecil = g.evaluate("[...document.querySelectorAll('#isi-website :is(button, a, summary, input:not([type=file]), textarea)')].filter(e => e.offsetWidth && e.getBoundingClientRect().height < 43.5).map(e => e.className + e.textContent)")
    halus = g.evaluate("[...document.querySelectorAll('#isi-website *')].filter(e => e.offsetWidth && e.childNodes.length && parseFloat(getComputedStyle(e).fontSize) < 14).map(e => e.className)")
    cek('semua yang ditekan minimal 44 px, tulisan minimal 14 px, tidak melebar', not kecil and not halus and g.evaluate(LEBAR), (kecil, halus))

    # -- draf, lihat dulu, terbit --
    g.reload(); g.locator('#website-form').wait_for(); cek('draf bertahan sesudah dimuat ulang', '0812-3456-7890' in g.locator('#laci-kontak small').first.inner_text() and '2 gambar' in g.locator('#laci-gambar small').first.inner_text())
    with c.expect_page() as baru: g.locator('#website-lihat').click()
    l = baru.value; l.locator('.dk-pratinjau').wait_for(); l.wait_for_timeout(600); cek('Lihat dulu memakai draf, belum ada yang terbit', l.locator('#beranda h1').text_content() == 'Suara tamu kalian, abadi' and wa(l) == {BARU} and not V, (l.locator('#beranda h1').text_content(), wa(l))); l.close()
    t = tamu(); asli = t.evaluate("document.body.innerText"); cek('pengunjung masih melihat yang lama', wa(t) == {LAMA} and 'Rp3.500.000' in asli); t.context.close()
    tanya.clear(); terbit(); tunggu('Sudah terbit'); x = V[0]['isi']['isian']
    cek('sebelum terbit ditanya nomor dan harga', len(tanya) == 1 and '0812-3456-7890' in tanya[0] and 'The Love Story jadi Rp3.600.000–Rp4.900.000' in tanya[0], tanya)
    cek('yang terkirim hanya yang diubah', set(x) == {'kontak.wa', 'kontak.instagram', 'love-story.harga', 'love-story.isi', 'love-story.nama', 'beranda.judul', 'tanya2.jawab', 'qr-digicam.gambar', 'heritage.gambar'} and x['love-story.harga'] == [3600000, 4900000] and x['love-story.isi'] == ['Undangan digital', 'Telepon pesan suara'], x)
    cek('riwayat menyebut apa yang diubah', 'Diubah: ' in g.locator('.riwayat li').first.inner_text() and 'lainnya' in g.locator('.riwayat li').first.inner_text())
    for w in (320, 393, 820, 1280):
        t = tamu(w); t.locator('#paket').scroll_into_view_if_needed(); t.wait_for_timeout(500)
        q = t.evaluate("({h: document.querySelector('#beranda h1').innerHTML, pr: document.querySelectorAll('.pr')[1].textContent, pr0: document.querySelectorAll('.pr')[0].textContent, li: document.querySelectorAll('.pc')[1].querySelectorAll('li').length, s: document.querySelectorAll('.pc summary')[1].textContent, a: decodeURIComponent(document.querySelectorAll('.pc [data-wa]')[1].href), faq: document.querySelectorAll('.faq p')[1].textContent, ig: document.querySelector('.meta a').textContent, dig: [...document.querySelectorAll('[data-gambar=\"qr-digicam.gambar\"]')].map(e => e.src.includes('_website/')), nm: document.querySelectorAll('#l-digicam .nm').length, lain: document.querySelectorAll('.nm').length})")
        cek(f'{w}: semua isian tampil di tempatnya', q['h'] == 'Suara tamu kalian, <em>abadi</em>' and q['pr'] == 'Rp3.600.000–Rp4.900.000' and q['pr0'] == 'Rp1.250.000–Rp1.750.000' and q['li'] == 2 and '2 isi' in q['s'] and 'Kisah Kita' in q['a'] and 'DP 40%' in q['faq'] and q['ig'] == 'Instagram @dua.kenari' and q['dig'] == [True, True] and q['nm'] == 0 and q['lain'] == 5, q)
        cek(f'{w}: satu nomor di semua tombol, tidak melebar', wa(t) == {BARU} and t.evaluate(LEBAR), wa(t))
        if OUT: t.locator('#paket').screenshot(path=f'{OUT}/isian-web-{w}.png')
        if w == 393:
            t.evaluate("window.open = () => null"); t.locator('#form-tanya [name=nama]').fill('Rina'); t.locator('#form-tanya [name=wa]').fill('081200000000')
            with t.expect_navigation(url='**wa.me/**'): t.locator('#form-tanya [type=submit]').click()
            cek('formulir tanya membuka nomor baru', BARU in t.url, t.url)
        t.context.close()
    for jalur in ('/404.html', '/produk/undangan-digital/', '/produk/pesanan/?t=salah'):
        t = tamu(393, jalur); n = wa(t); cek(f'{jalur}: nomor baru ikut', n == {BARU}, n); t.context.close()
    g.goto(f'{BASE}/produk/pemilik/?x=1#acara'); g.wait_for_timeout(900); o = g.locator('#gabungan option', has_text='Kisah Kita'); cek('dasbor memakai harga dan nama yang sama', o.count() == 1 and '3,6' in o.text_content(), g.locator('#gabungan').text_content())

    # -- gagal muat, tampilkan semua, kembalikan --
    MODE['cara'] = 'putus'; t = tamu(); cek('server mati, kunjungan pertama: website bawaan utuh', wa(t) == {LAMA} and 'Rp3.500.000' in t.evaluate('document.body.innerText')); t.context.close(); MODE['cara'] = 'ok'
    BERKAS.clear(); t = tamu(); cek('gambar hilang di server: lukisan bawaan tetap tampil', t.locator('#l-digicam .nm').count() == 1 and 'lay-digicam' in t.locator('#l-digicam [data-gambar]').get_attribute('src')); t.context.close()
    g.goto(f'{BASE}/produk/pemilik/?x=2#website'); g.locator('#website-form').wait_for()
    g.locator('#v-website .kartu:not(#kartu-tutup)').get_by_role('switch', name='QR Digicam').uncheck(); terbit(); tunggu('Sudah terbit')
    g.get_by_role('button', name='Buka dan tampilkan semua, tanpa pengumuman').click(); tunggu('dikembalikan'); cek('Tampilkan semua tidak menghapus nomor dan harga', V[0]['isi'] == {'isian': x}, V[0]['isi'])
    g.locator('#laci-harga > summary').click(); g.locator('.paket-isi > summary').nth(1).click(); g.locator('.paket-isi').nth(1).locator('.kolom', has=F('love-story.harga')).get_by_text('Pakai yang semula').click()
    terbit(); tunggu('Sudah terbit'); cek('Pakai yang semula: harga bawaan kembali, yang lain tetap', 'love-story.harga' not in V[0]['isi']['isian'] and V[0]['isi']['isian']['kontak.wa'] == BARU)
    tanya.clear(); g.locator('.riwayat-kembali').first.click(); tunggu('dikembalikan'); cek('Kembalikan menyebut apa yang ikut kembali', 'Ikut kembali: Harga The Love Story' in tanya[0] and V[0]['isi']['isian'] == x, tanya)
    if OUT: g.screenshot(path=f'{OUT}/isian-riwayat.png', full_page=True)
    c.close()
    c = konteks(1280, pemilik=True); c.route('**/isian.json', lambda r: r.abort()); g = c.new_page(); g.goto(f'{BASE}/produk/pemilik/#website'); g.locator('#website-form').wait_for()
    cek('daftar isian gagal dimuat: sakelar tetap jalan', 'belum bisa dimuat' in g.locator('#website-form').inner_text() and g.get_by_role('switch').count() >= 13); c.close()
    c = konteks(1280, pemilik=True); g = c.new_page(); g.goto(f'{BASE}/produk/pemilik/#website'); g.locator('#website-form').wait_for()
    for d in g.locator('.laci-isi > summary').all(): d.click()
    g.wait_for_timeout(400); cek('laptop: tidak melebar', g.evaluate(LEBAR))
    if OUT: g.screenshot(path=f'{OUT}/isian-laptop.png', full_page=True)
    c.close(); cek('tanpa error di semua halaman', not errs, errs[:3]); b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
