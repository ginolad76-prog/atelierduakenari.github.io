# Uji layar gagal bersama + 404. Database asli tidak disentuh (config.js ditiru). Dari akar repo: python website/tes/uji-gagal.py http://127.0.0.1:<port> [folder-foto]
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; FOTO = Path(sys.argv[2]) if len(sys.argv) > 2 else None; hasil = []
def cek(nama, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama + (f'  ({info})' if not ok else ''))
T = 'a' * 36; P = 'produk/'
# nama, alamat, jawaban server, judul yang harus tampil, ada "Coba lagi", ada WhatsApp
KASUS = [('404', '404.html', None, 'Halaman ini tidak ada', False, True),
  ('serah tautan salah', P + 'serah-terima/?d=x', None, 'Tautannya tidak lengkap', False, True),
  ('serah putus', P + f'serah-terima/?d={T}', 'putus', 'Sambungannya putus', True, True),
  ('serah tidak ada', P + f'serah-terima/?d={T}', 'kosong', 'Kenangannya belum bisa dibuka', False, True),
  ('digicam QR salah', P + 'qr-digicam/?e=acara-uji&k=abcdef', 'kosong', 'QR tidak dikenali', False, False),
  ('digicam putus', P + 'qr-digicam/?e=acara-uji&k=abcdef', 'putus', 'Sinyalnya putus', True, False),
  ('digicam server galat', P + 'qr-digicam/?e=acara-uji&k=abcdef', '503', 'Sinyalnya putus', True, False),
  ('tamu QR salah', P + 'tamu/?e=acara-uji', 'kosong', 'Acaranya tidak ditemukan', False, False),
  ('tamu putus', P + 'tamu/?e=acara-uji', 'putus', 'Sinyalnya putus', True, False)]
def jawab(jenis):
    def f(r):
        if jenis == 'putus': return r.abort()
        r.fulfill(status=503 if jenis == '503' else 200, body='x' if jenis == '503' else 'null', content_type='application/json', headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
    return f
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    for nama, u, j, judul, ulang, wa in KASUS:
        c = b.new_context(viewport={'width': 360, 'height': 780}, service_workers='block', reduced_motion='reduce'); pg = c.new_page(); galat = []; pg.on('pageerror', lambda e: galat.append(str(e)))
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x'};", content_type='text/javascript'))
        c.route('https://stub.test/**', jawab(j)); pg.goto(f'{BASE}/{u}')
        try: pg.wait_for_selector('.dk-gagal h1', timeout=8000)
        except Exception: cek(f'{nama}: layar gagal tampil', False, pg.locator('body').inner_text()[:80]); c.close(); continue
        t = pg.locator('.dk-gagal h1').inner_text(); cek(f'{nama}: "{judul}"', t == judul, t)
        pg.wait_for_function("document.querySelector('.dk-gagal img').naturalWidth > 0", timeout=8000)
        u2 = pg.evaluate("""() => { const k = document.querySelector('.dk-gagal'), t = [...k.querySelectorAll('a,button')]; return {
          lebih: document.documentElement.scrollWidth - innerWidth, tombol: Math.min(99, ...t.map(x => x.getBoundingClientRect().height)), teks: Math.min(99, ...t.map(x => parseFloat(getComputedStyle(x).fontSize))), muat: k.getBoundingClientRect().bottom <= innerHeight && k.getBoundingClientRect().top >= 0,
          huruf: getComputedStyle(k.querySelector('h1')).fontFamily, ulang: t.some(x => x.textContent == 'Coba lagi'), wa: t.some(x => (x.href || '').startsWith('https://wa.me/6285609299888')) } }""")
        cek(f'{nama}: satu layar, tombol >= 44 px, huruf Kenari, tombol yang tepat, tanpa galat', u2['lebih'] <= 0 and u2['tombol'] >= 44 and u2['teks'] >= 16 and u2['muat'] and 'DM Serif' in u2['huruf'] and (u2['ulang'], u2['wa']) == (ulang, wa) and not galat, (u2, galat))
        if FOTO: FOTO.mkdir(exist_ok=True); pg.screenshot(path=str(FOTO / f'{nama}.png'))
        c.close()
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
