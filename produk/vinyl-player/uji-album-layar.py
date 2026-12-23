# Uji album, antrean, timer di Piringan Pribadi dan Siaran Channel (mode contoh, tidak menyentuh database asli).
# Dari akar repo: python produk/vinyl-player/uji-album-layar.py pribadi|siaran [folder-gambar]   (playwright + webkit)
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
HAL, OUT = sys.argv[1], (pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else None)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(pathlib.Path(__file__).resolve().parents[1])))
threading.Thread(target=srv.serve_forever, daemon=True).start()
gagal = []
def cek(n, ok, ket=''):
    print(('OK    ' if ok else 'GAGAL ') + n + ('' if ok else f'  {ket}'))
    if not ok: gagal.append(n)
def foto(pg, n, penuh=False):
    if OUT: OUT.mkdir(parents=True, exist_ok=True); pg.screenshot(path=str(OUT/f'{HAL}-{n}.png'), full_page=penuh)
with sync_playwright() as p:
    br = p.webkit.launch(); ctx = br.new_context(**p.devices['iPhone 13']); galat = []
    ctx.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body='window.UNDANGAN_CONFIG={};'))
    ctx.route('**lrclib.net**', lambda r: r.abort())
    pg = ctx.new_page(); pg.set_default_timeout(6000); pg.on('pageerror', lambda e: galat.append(str(e))); pg.on('dialog', lambda d: d.accept())
    url = f'http://127.0.0.1:{srv.server_port}/vinyl-player/{HAL}/?contoh=1'
    pg.goto(url); jumlah = lambda s: pg.locator(s).count(); teks = lambda s: pg.inner_text(s)
    muat = lambda: pg.wait_for_selector('#daftar li[data-path], #daftar li[data-id]')
    lebar = lambda: pg.evaluate('document.documentElement.scrollWidth<=innerWidth')
    kecil = lambda: pg.evaluate("[...document.querySelectorAll('button,select')].filter(b=>b.getClientRects().length&&!b.closest('[hidden]')).filter(b=>{const r=b.getBoundingClientRect();return r.height<35||r.width<35}).map(b=>b.id||b.textContent.trim())")
    muat()
    if HAL == 'pribadi':
        cek('8 lagu tampil', jumlah('#daftar li') == 8); cek('tidak meluber', lebar()); foto(pg, '1-semua', True)
        pg.locator('#daftar [data-suka]').nth(1).click(); pg.locator('#daftar [data-suka]').nth(3).click()
        cek('hati menyala', jumlah('#daftar [data-suka][aria-pressed=true]') == 2)
        pg.click('[data-tab=rak]'); cek('Lagu Disukai 2 lagu', '2 lagu' in teks('[data-grup=suka]'))
        pg.click('[data-rak-baru]'); pg.fill('#album-isi-nama', 'Santai <b>malam</b>'); pg.fill('#album-isi-catatan', 'Buat nutup hari'); pg.click('#album-simpan')
        pg.wait_for_selector('#lembar-pilih[open]'); pg.fill('#pilih-cari', 'tepian'); pg.keyboard.press('Enter'); cek('Enter di cari tidak menutup', pg.locator('#lembar-pilih').evaluate('e=>e.open'))
        pg.click('#pilih-semua'); foto(pg, '2-pilih'); pg.fill('#pilih-cari', 'hujan'); pg.locator('#pilih-daftar input').first.check(); cek('pilihan tetap saat cari berubah', '4 lagu' in teks('#pilih-simpan')); pg.click('#pilih-simpan')
        pg.wait_for_function("document.querySelectorAll('#daftar li[data-path]').length===4"); cek('nama album aman dari HTML', teks('#album-nama') == 'Santai <b>malam</b>'); pg.wait_for_timeout(500); foto(pg, '3-album', True)
        judul = lambda: pg.locator('#daftar strong').all_inner_texts(); a = judul()
        pg.click('#album-susun'); pg.locator('[data-geser="1"]').first.click(); b = judul(); cek('urutan berubah', b[:2] == [a[1], a[0]], (a, b)); foto(pg, '4-urut', True); pg.click('#album-susun')
        pg.click('#album-putar'); pg.wait_for_function("document.querySelector('#putar').classList.contains('main')"); cek('album memutar lagu pertama', teks('#judul') == b[0], teks('#judul'))
        pg.locator('#daftar [data-atur]').nth(3).click(); pg.click('#lembar-depan'); pg.wait_for_timeout(500)
        pg.click('#antrean'); pg.wait_for_timeout(500); cek('antrean: sisipan di depan', b[3] in teks('#antrean-daftar li:first-child') and 'antrean kamu' in teks('#antrean-daftar li:first-child').lower(), teks('#antrean-daftar')); foto(pg, '5-antrean')
        pg.click('#antrean-tutup'); pg.wait_for_timeout(500); pg.click('#berikut'); pg.wait_for_function(f"document.querySelector('#judul').textContent==={b[3]!r}"); cek('berikutnya = sisipan', True)
        pg.click('#timer'); pg.wait_for_timeout(500); pg.click('[data-tidur="30"]'); cek('timer', '30 menit' in teks('#timer-teks'), teks('#timer-teks'))
        pg.wait_for_timeout(600); pg.evaluate('scrollTo(0,9999)'); pg.wait_for_timeout(700); cek('bar kecil tampil', pg.locator('#mini').evaluate("e=>getComputedStyle(e).visibility") == 'visible'); foto(pg, '6-mini')
        pg.evaluate('scrollTo(0,0)'); pg.reload(); muat(); pg.click('[data-tab=rak]'); cek('album tetap ada setelah muat ulang', '4 lagu' in teks('#kelompok')); cek('Terakhir diputar ada', 'Terakhir diputar' in teks('#kelompok')); foto(pg, '7-kartu', True)
        pg.locator('#kelompok [data-grup]').last.click(); pg.click('#album-ubah'); pg.wait_for_timeout(400); foto(pg, '8-ubah'); pg.click('#album-hapus'); pg.wait_for_selector('#kelompok:not([hidden])'); cek('album terhapus, lagu tetap', 'Santai' not in teks('#kelompok')); pg.click('[data-tab=semua]'); cek('lagu utuh', jumlah('#daftar li') == 8)
    else:
        cek('6 lagu tampil', jumlah('#daftar li') == 6); cek('tidak meluber', lebar()); foto(pg, '1-awal', True)
        pg.locator('#daftar .hati').first.click(); pg.click('[data-lihat=album]'); cek('Lagu Disukai 1 lagu', '1 lagu' in teks('#kartu-album'))
        pg.click('#kartu-album .baru button'); pg.fill('#album-isi-nama', 'Sore <i>santai</i>'); pg.click('#album-simpan'); pg.wait_for_selector('#lembar-pilih[open]')
        pg.locator('#pilih-daftar input').nth(1).check(); pg.locator('#pilih-daftar input').nth(3).check(); pg.locator('#pilih-daftar input').nth(4).check(); foto(pg, '2-pilih'); pg.click('#pilih-simpan')
        pg.wait_for_function("document.querySelectorAll('#daftar li[data-id]').length===3"); cek('nama aman', teks('#album-nama') == 'Sore <i>santai</i>'); foto(pg, '3-album', True)
        nama = pg.locator('#daftar .nama b').all_inner_texts(); pg.click('#album-siar'); pg.wait_for_function("document.querySelector('#putar').textContent==='Jeda'")
        st = lambda: pg.evaluate("JSON.parse(localStorage.getItem('channel-contoh-2')).state.koi"); cek('website memutar lagu pertama album', st()['mode'] == 'siaran' and teks('#judul') == nama[0], st())
        cek('antrean ikut album', pg.locator('#antrean .nama b').all_inner_texts() == nama[1:], pg.locator('#antrean .nama b').all_inner_texts()); foto(pg, '4-siar', True)
        pg.click('[data-lihat=semua]'); pg.locator('#daftar [aria-label^=Atur]').first.click(); pg.wait_for_timeout(300); foto(pg, '5-atur'); pg.click('#lagu-depan'); pg.click('#berikut'); pg.wait_for_function("document.querySelector('#judul').textContent==='Teh Tarik Sore'"); cek('sisipan disiarkan', True)
        pg.wait_for_function("!document.querySelector('#geser').disabled && !document.querySelector('#sebelum').disabled")
        pg.locator('#geser').evaluate("e=>{e.value=500;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))}"); pg.wait_for_timeout(400); cek('geser waktu ikut ke website', 9000 <= st()['offset_ms'] <= 11000, st())
        pg.wait_for_function("document.querySelector('#judul').textContent!=='Teh Tarik Sore'", timeout=20000); cek('habis lagu → lanjut otomatis di album', teks('#judul') == nama[1], teks('#judul'))
        pg.select_option('#timer', '60'); cek('timer', 'menit lagi' in teks('#timer-sisa')); pg.click('#susun'); pg.locator('#daftar [aria-label^=Turunkan]').first.click(); pg.wait_for_timeout(1500); pg.reload(); muat(); cek('urutan bawaan tersimpan', pg.locator('#daftar .nama b').first.inner_text() == 'Karavan Malam')
        pg.locator('#daftar [aria-label^=Atur]').nth(2).click(); pg.click('#lagu-sembunyi'); pg.wait_for_function("document.querySelectorAll('#daftar li.sembunyi').length===1"); cek('sembunyikan', True)
        pg.click('#putar'); pg.wait_for_function("document.querySelector('#putar').textContent==='Jeda'"); pg.evaluate('scrollTo(0,9999)'); pg.wait_for_timeout(500); cek('bar kecil tampil', pg.locator('#mini').evaluate("e=>getComputedStyle(e).visibility") == 'visible'); foto(pg, '6-mini')
        pg.evaluate('scrollTo(0,0)'); pg.click('#selesai'); pg.wait_for_timeout(700); cek('selesai → daftar bawaan', st()['mode'] == 'bawaan')
    cek('layar galat tersembunyi', not pg.locator('#gagal').is_visible())
    cek('tidak ada tombol terlalu kecil', not kecil(), kecil()); cek('tidak ada galat', not galat, galat)
    for w, h, n in [(1280, 800, 'laptop'), (320, 640, 'sempit')]: pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(300); cek(f'tidak meluber {n}', lebar()); foto(pg, f'9-{n}', n == 'laptop')
    br.close()
print('LULUS' if not gagal else f'GAGAL {len(gagal)}'); sys.exit(bool(gagal))
