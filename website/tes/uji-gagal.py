# Uji layar gagal bersama + 404. Database asli tidak disentuh (config.js ditiru). Dari akar repo: python website/tes/uji-gagal.py http://127.0.0.1:<port> [folder-foto]
import os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; FOTO = Path(sys.argv[2]) if len(sys.argv) > 2 else None; hasil = []
def cek(nama, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama + (f'  ({info})' if not ok else ''))
T = 'a' * 36; P = 'produk/'
# nama, alamat, jawaban server, judul yang harus tampil, ada "Coba lagi", ada WhatsApp
KASUS = [('404', '404.html', None, 'Halaman ini tidak ada', False, True), ('404 server mati', '404.html', 'putus', 'Halaman ini tidak ada', False, True),
  ('serah tautan salah', P + 'serah-terima/?d=x', None, 'Kotak kenangannya belum ketemu', False, True),
  ('serah putus', P + f'serah-terima/?d={T}', 'putus', 'Sambungannya putus', True, True),
  ('serah tidak ada', P + f'serah-terima/?d={T}', 'kosong', 'Kenangannya belum bisa dibuka', False, True),
  ('digicam QR salah', P + 'qr-digicam/?e=acara-uji&k=abcdef', 'kosong', 'QR tidak dikenali', False, False),
  ('digicam putus', P + 'qr-digicam/?e=acara-uji&k=abcdef', 'putus', 'Kameranya belum terbuka', True, False),
  ('digicam server galat', P + 'qr-digicam/?e=acara-uji&k=abcdef', '503', 'Kameranya belum terbuka', True, False),
  ('tamu QR salah', P + 'tamu/?e=acara-uji', 'kosong', 'Acaranya tidak ditemukan', False, False),
  ('nota tautan salah', P + 'pesanan/#t=x', None, 'Tagihannya belum ketemu', False, True),
  ('nota putus', P + f'pesanan/#t={T}', 'putus', 'Tagihan belum bisa dibuka', True, True),
  ('nota tidak dikenali', P + f'pesanan/#t={T}', 'kosong', 'Tautan tidak dikenali', False, True),
  ('kuis ditolak server', P + 'kuis-pengantin/?e=acara-uji', '400', 'Kuis belum bisa dibuka', True, False),
  ('kuis tidak ada', P + 'kuis-pengantin/?e=acara-uji', 'kosong', 'Kuis tidak ditemukan', False, False),
  ('tamu putus', P + 'tamu/?e=acara-uji', 'putus', 'Kenangannya belum terbuka', True, False)]
def jawab(jenis):
    def f(r):
        if jenis == 'putus': return r.abort()
        r.fulfill(status=int(jenis) if jenis.isdigit() else 200, body='{}' if jenis.isdigit() else 'null', content_type='application/json', headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
    return f
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    for nama, u, j, judul, ulang, wa in KASUS:
        c = b.new_context(viewport={'width': 360, 'height': 780}, service_workers='block', reduced_motion='reduce'); pg = c.new_page(); galat = []; pg.on('pageerror', lambda e: galat.append(str(e)))
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x'};", content_type='text/javascript'))
        c.route('https://stub.test/**', jawab(j or 'kosong')); pg.goto(f'{BASE}/{u}')
        try: pg.wait_for_selector('.dk-gagal h1', timeout=8000)
        except Exception: cek(f'{nama}: layar gagal tampil', False, pg.locator('body').inner_text()[:80]); c.close(); continue
        t = pg.locator('.dk-gagal h1').inner_text(); cek(f'{nama}: "{judul}"', t == judul, t)
        pg.wait_for_function("document.querySelector('.dk-gagal img').naturalWidth > 0", timeout=8000)
        u2 = pg.evaluate("""() => { const k = document.querySelector('.dk-gagal'), t = [...k.querySelectorAll('a,button')]; return {
          lebih: document.documentElement.scrollWidth - innerWidth, tombol: Math.min(99, ...t.map(x => x.getBoundingClientRect().height)), teks: Math.min(99, ...t.map(x => parseFloat(getComputedStyle(x).fontSize))), muat: k.getBoundingClientRect().bottom <= innerHeight && k.getBoundingClientRect().top >= 0,
          huruf: getComputedStyle(k.querySelector('h1')).fontFamily, ulang: t.some(x => x.textContent == 'Coba lagi'), wa: t.some(x => (x.href || '').startsWith('https://wa.me/6285609299888')) } }""")
        cek(f'{nama}: satu layar, tombol >= 44 px, huruf Kenari, tombol yang tepat, tanpa galat', u2['lebih'] <= 0 and u2['tombol'] >= 44 and u2['teks'] >= 16 and u2['muat'] and 'DM Serif' in u2['huruf'] and (u2['ulang'], u2['wa']) == (ulang, wa) and not galat, (u2, galat))
        if nama.startswith(('digicam', 'kuis')): cek(f'{nama}: Rumah Kenari mengisi layar', pg.evaluate("async () => { const m = getComputedStyle(document.body, '::before').backgroundImage.match(/url\\(\"(.+)\"\\)/); if (!m) return false; const i = new Image(); i.src = m[1]; await i.decode(); return i.naturalWidth > 0 && /rumah-hp/.test(m[1]); }"))
        if FOTO: FOTO.mkdir(exist_ok=True); pg.screenshot(path=str(FOTO / f'{nama}.png'))
        c.close()
    c = b.new_context(viewport={'width': 360, 'height': 780}, reduced_motion='reduce'); pg = c.new_page(); c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body='window.UNDANGAN_CONFIG={};', content_type='text/javascript'))
    pg.goto(f'{BASE}/{P}tamu/?e=contoh-gebyok-asri'); pg.wait_for_selector('#taman', state='visible'); pg.locator('#taman').scroll_into_view_if_needed(); pg.wait_for_timeout(600)
    cek('Kenangan Saya: empat kartu bergambar, penutup taman, tidak melebar', pg.evaluate("[...document.querySelectorAll('.kartu .gbr, #taman')].every(i => i.naturalWidth > 0 && i.offsetWidth > 0) && document.querySelectorAll('.kartu .gbr').length == 4 && document.documentElement.scrollWidth <= innerWidth"))
    if FOTO: pg.screenshot(path=str(FOTO / 'kenangan-saya.png'), full_page=True)
    c.close()
    # Kuis: poin soal yang sedang berjalan tidak boleh terlihat sebelum kunci dibuka (membocorkan jawaban); piala & taman di layar tunggu
    c = b.new_context(viewport={'width': 360, 'height': 780}, reduced_motion='reduce'); pg = c.new_page(); K = {'tahap': 'soal'}
    c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x'};", content_type='text/javascript'))
    c.route('https://stub.test/**', lambda r: r.fulfill(json={'names': ['Rina', 'Fajar']} if 'get_event' in r.request.url else {'tahap': K['tahap'], 'soal_ke': 1, 'total': 2, 'baca': 3, 'jawab': 15, 'peserta': 1, 'siap': True, 'benar': 1,
        'sekarang': '2027-01-01T00:00:06Z', 'soal': {'teks': 'x', 'pilihan': ['A', 'B'], 'mulai': '2027-01-01T00:00:00Z'}, 'saya': {'nama': 'Sari', 'kode': '4821', 'pilih': 1, 'benar': K['tahap'] == 'kunci' or None, 'skor': 1000, 'peringkat': 1}}, headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}))
    pg.goto(f'{BASE}/{P}kuis-pengantin/?e=acara-uji'); pg.wait_for_selector('text=Jawaban terkirim'); cek('Kuis: poin tidak bocor sebelum kunci dibuka', not pg.locator('#skor').is_visible(), pg.locator('#skor').inner_text())
    K['tahap'] = 'kunci'; pg.reload(); pg.wait_for_selector('text=Benar!'); cek('Kuis: poin tampil sesudah kunci dibuka', '1.000 poin' in pg.locator('#skor').inner_text())
    K['tahap'] = 'tutup'; pg.reload(); pg.wait_for_selector('.piala'); pg.wait_for_function("[...document.querySelectorAll('.piala,.taman')].every(i => i.naturalWidth > 0)"); cek('Kuis: layar tunggu bergambar piala + taman, tidak melebar', pg.evaluate("document.querySelectorAll('.piala,.taman').length == 2 && document.documentElement.scrollWidth <= innerWidth"))
    c.close(); b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
