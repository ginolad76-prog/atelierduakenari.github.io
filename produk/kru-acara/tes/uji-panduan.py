# Uji layar Panduan kru (HP kru) dan #panduan (dasbor pemilik). Server tiruan dengan isi contoh: TIDAK ke database asli.
# python produk/kru-acara/tes/uji-panduan.py http://127.0.0.1:<port> [folder-gambar] [isi.json]
import base64, json, os, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
GBR = 'data:image/svg+xml;base64,' + base64.b64encode(b'<svg xmlns="http://www.w3.org/2000/svg" width="572" height="314"><rect width="572" height="314" fill="#8A1F33"/></svg>').decode()
ISI = json.load(open(sys.argv[3], encoding='utf-8')) if len(sys.argv) > 3 else [{'hal': h, 'judul': j, 'langkah': [{'gagal': n > 5, 'kalimat': f'Langkah contoh {n} dengan kalimat sepuluh kata paling panjang di sini.', 'rinci': 'Keterangan <b>contoh</b>.', 'gambar': GBR} for n in range(1, 8)]} for h, j in (('terima-tugas', 'Terima tugas acara'), ('cek-tas', 'Cek tas'), ('sambut-tamu', 'Sambut tamu'), ('masalah-acara', 'Kalau ada masalah di acara'), ('selesai-acara', 'Selesai acara'))]
DB = {'galat': None, 'nyala': False, 'catatan': {}, 'lama': {}, 'putus': False}; MINTA, KIRIM = [], []
TUGAS = {'nama': 'Dimas', 'sekarang': '2027-01-10T10:00:00Z', 'tugas': [], 'riwayat': []}
def server(r):
    q = r.request; fn = q.url.split('/rpc/')[-1].split('?')[0] if '/rpc/' in q.url else None
    if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
    if DB['putus']: return r.abort()
    if DB['galat'] and fn and fn.startswith('panduan'): return r.fulfill(status=400, json={'message': DB['galat']}, headers=H)
    d = json.loads(q.post_data or '{}')
    if fn == 'panduan_buka':
        MINTA.append((d['p_hal'], d['p_langkah'], d['p_kode']))
        if not d['p_hal']: return r.fulfill(json={'nama': 'Dimas', 'topik': [{'hal': t['hal'], 'judul': t['judul']} for t in ISI]}, headers=H)
        t = next((t for t in ISI if t['hal'] == d['p_hal']), None)
        if not t: return r.fulfill(status=400, json={'message': 'Panduan tidak ditemukan'}, headers=H)
        if not d['p_langkah']: return r.fulfill(json={'nama': 'Dimas', 'hal': t['hal'], 'judul': t['judul'], 'catatan': DB['catatan'].get(t['hal'], ''), 'langkah': [x['gagal'] for x in t['langkah']]}, headers=H)
        return r.fulfill(json={'nama': 'Dimas', 'jam': '10/01 18.00', **{k: t['langkah'][d['p_langkah'] - 1][k] for k in ('kalimat', 'rinci', 'gambar', 'gagal')}}, headers=H)
    if fn == 'panduan_lihat': return r.fulfill(json={'nyala': DB['nyala'], 'topik': [{'hal': t['hal'], 'judul': t['judul'], 'catatan': DB['catatan'].get(t['hal'], ''), 'catatan_lama': DB['lama'].get(t['hal']), 'versi': 2, 'versi_lama': 1 if t['hal'] == 'cek-tas' else None} for t in ISI], 'baca': [{'nama': 'Dimas', 'topik': ['Cek tas', 'Sambut tamu'], 'terakhir': '2027-01-10T10:00:00Z'}]}, headers=H)
    if fn and fn.startswith('panduan'):
        KIRIM.append((fn, d))
        if fn == 'panduan_sakelar': DB['nyala'] = d['p_nyala']
        if fn == 'panduan_catat': DB['lama'][d['p_hal']] = DB['catatan'].get(d['p_hal'], ''); DB['catatan'][d['p_hal']] = d['p_teks'].strip()
        return r.fulfill(status=204, headers=H)
    if fn: return r.fulfill(json={'is_pemilik': True, 'peran_saya': DB.get('peran', 'pemilik'), 'staf_daftar': [], 'kru_saya': TUGAS}.get(fn), headers=H)
    if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
    return r.fulfill(json=[], headers=H)
LEBAR = 'document.documentElement.scrollWidth <= innerWidth'
KECIL = "s => [...document.querySelectorAll(s)].filter(e => e.offsetWidth && e.getBoundingClientRect().height < 44).map(e => e.textContent)"
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None); errs = []
    def konteks(w, h=800, awal='', **k):
        c = b.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce', service_workers='block', device_scale_factor=2 if OUT else 1, **k); c.add_init_script(awal)
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript')); c.route('https://stub.test/**', server)
        c.set_default_timeout(8000); c.on('page', lambda g: g.on('pageerror', lambda e: errs.append(str(e)))); return c
    KRU = "if (location.protocol === 'http:') localStorage.setItem('cb-kode', JSON.stringify('kode1234'))"
    foto = lambda g, n: OUT and (g.wait_for_timeout(300), g.screenshot(path=f'{OUT}/{n}.png'))
    c = konteks(390, 844, KRU); g = c.new_page(); g.goto(BASE + '/produk/kru-acara/'); g.get_by_role('link', name='Panduan kerja').wait_for(); foto(g, 'kru-1-tugas'); g.get_by_role('link', name='Panduan kerja').click()
    g.locator('.galeri a').first.wait_for(); g.wait_for_load_state('networkidle'); foto(g, 'kru-2-galeri')
    cek('semua topik, tidak melebar, semua mudah ditekan', g.locator('.galeri a').count() == len(ISI) and g.evaluate(LEBAR) and not g.evaluate(KECIL, 'a:not(.lewati), button'), g.evaluate(KECIL, 'a:not(.lewati), button'))
    cek('daftar tidak ikut membawa isi langkah', MINTA == [(None, 0, 'kode1234')])
    DB['catatan']['cek-tas'] = 'Kunci gudang <img src=x onerror=alert(1)> di laci depan.'; g.locator('.galeri a').nth(1).click(); g.locator('.langkah').wait_for(); foto(g, 'kru-3-langkah')
    cek('satu langkah saja yang diambil; pesan pemilik tampil sebagai teks', MINTA[1:] == [('cek-tas', 0, 'kode1234'), ('cek-tas', 1, 'kode1234')] and g.locator('.pesan-pemilik img').count() == 0 and 'onerror' in g.locator('.pesan-pemilik').inner_text(), MINTA[1:])
    cek('nama kru tertulis samar; kode tidak ada di alamat', 'Dimas' in g.locator('#cap').text_content() and 'kode1234' not in g.url)
    for n in range(2, 6): g.get_by_role('link', name='Berikutnya').click(); g.wait_for_function('n => document.querySelector("p.titik")?.textContent.includes("langkah " + n)', arg=n)
    g.get_by_role('link', name='Kalau gagal?').click(); g.wait_for_function('document.querySelector("p.titik").textContent.includes("kalau gagal")'); foto(g, 'kru-4-gagal')
    g.go_back(); g.wait_for_function('document.querySelector("p.titik").textContent.includes("langkah 5")'); cek('tombol kembali HP = langkah sebelumnya', True)
    cek('tidak ada isi panduan tersimpan di HP', 'gambar' not in g.evaluate('JSON.stringify(localStorage)') and not g.evaluate('caches.keys().then(k => k.length)'))
    for pesan, judul, tujuan in (('Kode kru salah atau sudah dicabut', 'Kodenya sudah tidak berlaku', './'), ('Panduan sedang ditutup', 'Panduan sedang ditutup', None), ('Terlalu banyak dibuka. Coba sebentar lagi.', 'Istirahat sebentar', None), ('Could not find the function', 'Panduan belum bisa dibuka', None)):
        DB['galat'] = pesan; g.goto(BASE + '/produk/kru-acara/panduan.html#cek-tas/1'); g.reload(); g.locator('.tutup-panduan').wait_for()
        cek(f'layar: {judul}', judul in g.locator('.tutup-panduan').inner_text() and (not tujuan or g.locator(f'.tutup-panduan a[href="{tujuan}"]').count() == 1) and 'Could' not in g.locator('main').inner_text()); foto(g, 'kru-5-tutup') if 'ditutup' in pesan else None
    DB['galat'] = None; DB['putus'] = True; g.get_by_role('button', name='Coba lagi').click(); g.locator('a[href="rusak.html"]').wait_for(); foto(g, 'kru-6-sinyal'); cek('tanpa sinyal: diarahkan ke lembar yang tetap bisa dibaca', True)
    DB['putus'] = False; g.get_by_role('button', name='Coba lagi').click(); g.locator('.langkah').wait_for(); cek('sinyal kembali: lanjut di langkah yang sama', True)
    g.goto(BASE + '/produk/kru-acara/panduan.html#tidak-ada'); g.reload(); g.locator('.tutup-panduan').wait_for(); cek('topik tidak ada', 'sudah dipindah' in g.locator('main').inner_text()); c.close()
    c = konteks(390); g = c.new_page(); g.goto(BASE + '/produk/kru-acara/panduan.html'); g.locator('.tutup-panduan').wait_for(); cek('tanpa kode: diminta kode, server tidak dipanggil', g.locator('a[href="./"]').count() == 2 and MINTA[-1][2] == 'kode1234'); c.close()
    for w, h in ((360, 640), (430, 932), (820, 1180), (844, 390)):
        c = konteks(w, h, KRU); g = c.new_page(); g.goto(BASE + '/produk/kru-acara/panduan.html'); g.locator('.galeri a').first.wait_for(); a = g.evaluate(LEBAR); g.wait_for_timeout(300); foto(g, f'lebar-{w}'); g.goto(BASE + '/produk/kru-acara/panduan.html#cek-tas/3'); g.locator('.langkah').wait_for(); g.evaluate("document.documentElement.style.fontSize='150%'"); g.wait_for_timeout(200)
        t = g.get_by_role('link', name='Berikutnya').bounding_box(); cek(f'{w}x{h}: tidak melebar, teks besar, tombol tetap terlihat', a and g.evaluate(LEBAR) and t['y'] + t['height'] <= h + 1, (a, t, g.evaluate("[...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => e.className || e.tagName)"))); c.close()

    PEMILIK = "if (location.protocol === 'http:') localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))"
    DB['catatan'].clear(); c = konteks(390, 844, PEMILIK); g = c.new_page(); g.on('dialog', lambda d: d.accept()); g.goto(BASE + '/produk/pemilik/#akun'); g.locator('a[href="#panduan"]').click(); s = g.get_by_role('switch', name='Panduan untuk kru'); s.wait_for()
    cek('dasbor: bawaan tertutup, tidak melebar, mudah ditekan', not s.is_checked() and g.evaluate(LEBAR) and not g.evaluate(KECIL, '#v-panduan :is(button, a, summary)')); s.click(); g.get_by_text('Panduan terbuka untuk semua kru.').wait_for(); cek('sakelar tersimpan', DB['nyala'] is True and KIRIM[-1][0] == 'panduan_sakelar')
    g.locator('.panduan-topik summary').nth(1).click(); g.locator('.panduan-topik textarea').nth(1).fill('Kunci gudang di laci depan.'); g.locator('.panduan-topik').nth(1).get_by_role('button', name='Simpan pesan').click(); g.get_by_text('Pesan tersimpan').wait_for(); foto(g, 'pemilik-1')
    cek('pesan tersimpan dan Kembalikan muncul', DB['catatan']['cek-tas'] == 'Kunci gudang di laci depan.' and g.get_by_role('button', name='Pakai pesan sebelumnya').is_visible() and g.get_by_role('button', name='Pakai gambar sebelumnya').is_visible())
    g.get_by_role('button', name='Pakai pesan sebelumnya').click(); g.get_by_text('Sudah dikembalikan').wait_for(); cek('Kembalikan terkirim', KIRIM[-1] == ('panduan_kembalikan', {'p_hal': 'cek-tas', 'p_apa': 'catatan'}))
    if OUT: g.screenshot(path=f'{OUT}/pemilik-2.png', full_page=True)
    with c.expect_page() as baru: g.get_by_role('link', name='Lihat seperti kru').click()
    baru.value.locator('.galeri a').first.wait_for(); cek('pemilik melihat tanpa kode kru', MINTA[-1] == (None, 0, '')); baru.value.close()
    DB['galat'] = 'Khusus pemilik'; s.click(); g.get_by_text('Belum tersimpan').wait_for(); cek('gagal menyimpan: sakelar kembali ke keadaan asli', s.is_checked()); DB['galat'] = 'Could not find the function'; g.reload(); g.get_by_text('belum dipasang di server').wait_for(); cek('SQL belum dipasang: dijelaskan', True); DB['galat'] = None; c.close()
    DB['peran'] = 'manajer'; c = konteks(390, 844, PEMILIK); g = c.new_page(); g.goto(BASE + '/produk/pemilik/#panduan'); g.wait_for_timeout(900); cek('manajer tidak membuka layar pengaturan ini', not g.locator('#v-panduan').is_visible()); c.close(); b.close()
    cek('tidak ada galat halaman', not errs, errs)
print(f'{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
