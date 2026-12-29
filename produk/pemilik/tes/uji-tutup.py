# Uji "tutup sementara": sakelar di dasbor #website, kartu di HP tamu dan tablet Halo, proyektor yang tetap tenang. Server tiruan: TIDAK ke database asli.
# python produk/pemilik/tes/uji-tutup.py http://127.0.0.1:<port> [folder-gambar]
import json, os, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
SEMUA = ['telepon-pesan-suara', 'qr-digicam', 'kuis-pengantin', 'layar-acara']
DB = {'v': [], 'putus': False, 'mode': 'kuis'}
def tambah(isi, dari=None): DB['v'].insert(0, {'versi': len(DB['v']) + 1, 'isi': isi, 'dari': dari, 'pada': '2026-12-29T09:00:00Z'}); return len(DB['v'])
ACARA = {'names': ['Sekar', 'Wisnu'], 'date': '2027-06-06T09:00:00+08:00', 'timezone': 'Asia/Makassar', 'city': 'Samarinda', 'style': 'rumah-kenari', 'guest_name': 'Bu Sari',
         'paket': {'telepon-pesan-suara': {'pilihan': 'gagang', 'tambahan': ['pesan-jauh']}, 'qr-digicam': {'pilihan': 'album-tv'}, 'kuis-pengantin': {'pilihan': 'satu'}, 'buku-tamu-digital': {'pilihan': 'polaroid'}}}
KUIS = {'tahap': 'tunggu', 'siap': True, 'soal_ke': 0, 'total': 3, 'peserta': 12, 'baca': 3, 'jawab': 15, 'saya': {'nama': 'Meja 3', 'skor': 900, 'peringkat': 2, 'pilih': None, 'benar': None}, 'sekarang': '2026-12-29T09:00:00Z'}
def server(r):
    q = r.request; fn = q.url.split('/rpc/')[-1].split('?')[0] if '/rpc/' in q.url else None
    if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
    if DB['putus']: return r.abort()
    if fn == 'kuis_maju' and 'kuis-pengantin' in (DB['v'][0]['isi'].get('tutup') or []): return r.fulfill(status=503, json={'code': 'PT503', 'message': 'Kuis Pengantin sedang ditutup sementara. Coba lagi nanti.'}, headers=H)
    if fn == 'sakelar_simpan': return r.fulfill(json=tambah(json.loads(q.post_data)['p_isi']), headers=H)
    jawab = {'sakelar_baca': {'versi': len(DB['v']), 'isi': DB['v'][0]['isi'] if DB['v'] else {}}, 'sakelar_riwayat': DB['v'], 'get_event': ACARA, 'kuis_status': KUIS, 'is_pemilik': True, 'peran_saya': 'pemilik', 'staf_daftar': [],
             'layar_baca': {'keadaan': [{'peran': 'utama', 'mode': DB['mode'], 'versi': 3}], 'undian': None}, 'get_slideshow': {'photos': [], 'hidden': [], 'now': '2026-12-29T09:00:00Z'}}
    if fn: return r.fulfill(json=jawab.get(fn), headers=H)
    if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
    return r.fulfill(json=[], headers=H)
SEGARKAN = "document.dispatchEvent(new Event('visibilitychange'))"
LEBAR = 'document.documentElement.scrollWidth <= innerWidth'
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None, args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    errs = []
    def konteks(w, h, awal=''):
        c = b.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce', service_workers='block', permissions=['camera', 'microphone'])
        c.add_init_script("if (location.protocol === 'http:') {" + awal + '}')
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        c.route('https://stub.test/**', server); c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        c.on('page', lambda g: g.on('pageerror', lambda e: errs.append(f'{g.url}: {e}'))); return c
    def buka(jalur, w=393, h=850, awal='', tunggu=1500): g = konteks(w, h, awal).new_page(); g.goto(BASE + '/produk/' + jalur); g.wait_for_timeout(tunggu); return g
    def atur(g, tutup): tambah({'tutup': tutup}); g.evaluate(SEGARKAN); g.wait_for_timeout(700)
    foto = lambda g, n: OUT and g.screenshot(path=f'{OUT}/tutup-{n}.png')
    kartu = lambda g: g.locator('.dk-gagal:visible').count()

    # -- dasbor: matikan, disuruh memastikan, terbit --
    g = konteks(393, 1500 if OUT else 850, "localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))").new_page()
    tanya = []; setuju = [False]
    g.on('dialog', lambda d: (tanya.append(d.message), d.accept() if setuju[0] else d.dismiss()))
    g.goto(BASE + '/produk/pemilik/#website'); g.locator('#website-form').wait_for()
    k = g.locator('#kartu-tutup'); cek('dasbor: empat sakelar, semuanya menyala', k.get_by_role('switch', checked=True).count() == 4)
    k.get_by_role('switch', name='QR Digicam').uncheck(); g.locator('#website-terbit').click(); g.wait_for_timeout(500)
    cek('dasbor: ditanya dulu, menyebut layanan dan akibatnya; batal = tidak terkirim', len(tanya) == 1 and 'QR Digicam' in tanya[0] and 'sedang berjalan' in tanya[0] and not DB['v'], tanya)
    cek('dasbor: sakelar website bernama sama tidak ikut mati', g.locator('.kartu:not(#kartu-tutup)').get_by_role('switch', name='QR Digicam').is_checked() and g.evaluate(LEBAR))
    if OUT: k.scroll_into_view_if_needed(); foto(g, 'dasbor'); k.screenshot(path=f'{OUT}/tutup-kartu.png')
    setuju[0] = True; g.locator('#website-terbit').click(); g.wait_for_function("document.querySelector('#website-kabar').textContent.includes('Sudah terbit')")
    cek('dasbor: terkirim dan riwayat menyebutnya', DB['v'][0]['isi']['tutup'] == ['qr-digicam'] and 'Ditutup: QR Digicam' in g.locator('.riwayat').inner_text())
    k.get_by_role('switch', name='QR Digicam').check(); g.wait_for_timeout(450); g.locator('#website-terbit').click(); g.wait_for_timeout(700)
    cek('dasbor: membuka lagi tidak perlu ditanya', len(tanya) == 2 and DB['v'][0]['isi']['tutup'] == []); g.context.close()

    # -- HP tamu dan tablet: buka biasa -> ditutup sambil terbuka -> dibuka lagi --
    HALAMAN = [('digicam', 'qr-digicam/?e=sekar-wisnu&k=QRDIGI', 'qr-digicam', 393, 850, '', 'Kameranya tutup sebentar', '#consent'),
               ('kuis', 'kuis-pengantin/?e=sekar-wisnu', 'kuis-pengantin', 393, 850, '', 'Kuisnya jeda dulu', '#isi'),
               ('halo', 'telepon-pesan-suara/?e=sekar-wisnu', 'telepon-pesan-suara', 1180, 820, "localStorage.setItem('telepon:sekar-wisnu:kode','kodeuji1')", 'Teleponnya sedang istirahat', '[data-screen=idle]'),
               ('jauh', 'telepon-pesan-suara/jauh/?e=sekar-wisnu&u=tamu01', 'telepon-pesan-suara', 393, 850, '', 'Belum bisa merekam', '[data-state=name]')]
    for nama, jalur, id, w, h, awal, judul, isi in HALAMAN:
        tambah({'tutup': [x for x in SEMUA if x != id]}); g = buka(jalur, w, h, awal)
        cek(f'{nama}: layanan lain ditutup, halaman ini tetap biasa', not kartu(g) and g.locator(isi).is_visible())
        atur(g, [id]); cek(f'{nama}: ditutup saat terbuka = kartu muncul, tidak melebar', kartu(g) == 1 and judul in g.locator('.dk-gagal').inner_text() and g.evaluate(LEBAR)); foto(g, nama)
        kecil = g.evaluate("[...document.querySelectorAll('.dk-gagal :is(p,h1,button)')].filter(e=>parseFloat(getComputedStyle(e).fontSize)<16).length"); utuh = g.evaluate("(()=>{const r=document.querySelector('.dk-gagal').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})()")
        d = g.evaluate("(()=>{const k=document.querySelector('.dk-gagal'),r=k.getBoundingClientRect(),a=k.lastElementChild.getBoundingClientRect(),t=document.createRange();t.selectNodeContents(k.querySelector('h1'));const h=t.getBoundingClientRect();return [Math.abs((h.left+h.right)/2-(r.left+r.right)/2),r.bottom-a.bottom]})()"); cek(f'{nama}: judul di tengah, tidak ada ruang kosong di bawah', d[0] <= 2 and d[1] <= 40, d)
        cek(f'{nama}: kartu utuh di layar pertama, tulisan minimal 16 px', utuh and not kecil)
        if nama != 'halo': cek(f'{nama}: tombol di baliknya tidak bisa dipakai', g.evaluate("[...document.querySelectorAll('button')].filter(b=>!b.closest('.dk-gagal')&&b.checkVisibility()&&!b.closest('[inert]')).length") == 0)
        else:
            cek('halo: status kirim dan menu kru tetap bisa dibuka', g.locator('#queue-btn').is_visible() and g.locator('#queue-btn').is_enabled())
            g.keyboard.press('Space'); g.wait_for_timeout(500); cek('halo: angkat gagang tidak memulai rekaman', g.evaluate("document.querySelector('[data-screen]:not([hidden])').dataset.screen") == 'idle')
        atur(g, []); cek(f'{nama}: dibuka lagi = kartu pergi sendiri', not kartu(g) and g.locator(isi).is_visible()); g.context.close()
        tambah({'tutup': [id]}); g = buka(jalur, w, h, awal); cek(f'{nama}: baru dibuka saat tutup = langsung kartu', kartu(g) == 1)
        # simpanan lama "tutup" di perangkat tidak boleh mengunci perangkat yang tanpa sinyal
        DB['putus'] = True; g.reload(); g.wait_for_timeout(1200); cek(f'{nama}: tanpa sinyal tidak terkunci oleh simpanan lama', 'dk-tutup' not in g.content() and judul not in g.locator('body').inner_text()); DB['putus'] = False; g.context.close()

    # -- tamu yang sedang merekam tidak dipotong; album tetap bisa dilihat --
    tambah({}); g = buka(HALAMAN[2][1], 1180, 820, HALAMAN[2][5]); g.evaluate("document.querySelectorAll('[data-screen]').forEach(s=>s.hidden=s.dataset.screen!=='record')")
    atur(g, SEMUA); cek('halo: sedang merekam tidak dipotong', not kartu(g)); g.evaluate("document.querySelectorAll('[data-screen]').forEach(s=>s.hidden=s.dataset.screen!=='idle')"); g.wait_for_timeout(200); cek('halo: kartu muncul sesudah selesai', kartu(g) == 1); g.context.close()
    tambah({}); g = buka(HALAMAN[0][1]); g.locator('#agree').click(); g.wait_for_timeout(1500); g.locator('#shutter').click(); g.wait_for_timeout(1800)
    atur(g, ['qr-digicam']); foto(g, 'digicam-kamera'); mati = g.evaluate("document.querySelector('#video').srcObject?.getTracks().every(t=>t.readyState==='ended')"); cek('digicam: kamera benar-benar mati di balik kartu', kartu(g) == 1 and mati, mati)
    g.get_by_role('button', name='Lihat foto saya').click(); g.wait_for_timeout(500); cek('digicam: foto sendiri tetap bisa dilihat', g.locator('#album').is_visible() and not kartu(g) and g.locator('#album-grid img').count() == 1)
    g.locator('#album-close').click(); g.wait_for_timeout(300); cek('digicam: kembali ke kamera = kartu lagi', kartu(g) == 1)
    atur(g, []); g.wait_for_timeout(2500); cek('digicam: dibuka lagi = kamera menyala, foto lama utuh', not kartu(g) and g.locator('#cam').is_visible() and g.locator('#strip-items img').count() == 1 and g.evaluate("document.querySelector('#video').srcObject?.active")); g.context.close()

    # -- remote kru kuis: tahu kuisnya ditutup, bukan disangka sinyal putus --
    tambah({}); g = buka('kuis-pengantin/kru/?e=sekar-wisnu', awal="localStorage.setItem('kuis-kunci:sekar-wisnu',JSON.stringify('ab12cd34'))")
    cek('kru kuis: buka biasa tanpa peringatan', g.locator('#maju').is_visible() and not g.locator('#sinyal').is_visible())
    tambah({'tutup': ['kuis-pengantin']}); g.locator('#maju').click(); g.wait_for_timeout(300); cek('kru kuis: ditekan saat ditutup = alasannya benar', 'ditutup sementara' in g.locator('#sinyal').inner_text(), g.locator('#sinyal').inner_text())
    g.evaluate(SEGARKAN); g.wait_for_timeout(2200); cek('kru kuis: peringatan tetap ada selama ditutup', g.locator('#sinyal').is_visible() and 'ditutup sementara' in g.locator('#sinyal').inner_text()); foto(g, 'kru')
    atur(g, []); g.wait_for_timeout(1800); cek('kru kuis: dibuka lagi = peringatan hilang', not g.locator('#sinyal').is_visible()); g.context.close()

    # -- proyektor: tidak pernah menulis "tutup" di depan tamu --
    MODE = 'document.body.dataset.mode'
    tambah({}); g = buka('layar-acara/?e=sekar-wisnu&k=QRDIGI', 1280, 720, tunggu=3500); cek('proyektor: mengikuti remote ke kuis', g.evaluate(MODE) == 'kuis')
    atur(g, ['kuis-pengantin']); cek('proyektor: kuis ditutup = kembali ke sambutan', g.evaluate(MODE) == 'diam')
    atur(g, []); g.wait_for_timeout(2500); cek('proyektor: dibuka lagi = kembali ke pilihan remote', g.evaluate(MODE) == 'kuis')
    atur(g, ['layar-acara']); g.wait_for_timeout(2300); g.keyboard.press('ArrowRight'); g.keyboard.press('ArrowRight'); g.wait_for_timeout(300)
    cek('proyektor: Layar Acara ditutup = sambutan saja, remote dan clicker tidak mengubah', g.evaluate(MODE) == 'diam' and 'Sekar' in g.locator('#diam').inner_text() and 'tutup' not in g.locator('body').inner_text().lower()); foto(g, 'proyektor'); g.context.close()
    tambah({}); g = buka('qr-digicam/tv/?e=sekar-wisnu&k=QRDIGI', 1280, 720, tunggu=2500); cek('TV Digicam: kuis berjalan tampil', g.locator('iframe.kuis').count() == 1)
    atur(g, ['kuis-pengantin']); g.wait_for_timeout(4200); cek('TV Digicam: kuis ditutup = kembali ke foto', g.locator('iframe.kuis').count() == 0); g.context.close()
    cek('tanpa error di semua halaman', not errs, errs[:3]); b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
