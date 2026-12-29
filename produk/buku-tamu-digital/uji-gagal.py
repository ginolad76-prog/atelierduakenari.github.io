# Layar gagal Buku Tamu: sinyal putus dibedakan dari link/kode salah. Database asli tidak disentuh (config.js ditiru).
# Dari akar repo: python produk/buku-tamu-digital/uji-gagal.py http://127.0.0.1:<port>/produk [folder-foto]
import json, os, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE = sys.argv[1].rstrip('/'); FOTO = Path(sys.argv[2]) if len(sys.argv) > 2 else None; hasil = []
def cek(nama, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama + (f'  ({info})' if not ok else ''), flush=True)
TAMU, KRU, NGANTIN = ('tulis', 'hapus'), ('meja', 'checkin', 'gambar', 'polaroid'), ('kapsul', 'moderasi', 'rekap', 'buku', 'poster')
SALAH = {'tulis': 'Buku tamu ini tidak ditemukan', 'hapus': 'Buku tamunya tidak ditemukan', 'meja': 'Meja tamunya tidak ditemukan', 'checkin': 'Daftar tamunya tidak ditemukan',
  'gambar': 'Buku gambarnya tidak ditemukan', 'polaroid': 'Album polaroidnya tidak ditemukan', 'kapsul': 'Kapsulnya belum bisa dibuka', 'moderasi': 'Halaman ucapannya tidak ditemukan',
  'rekap': 'Rekapnya tidak ditemukan', 'buku': 'Bukunya belum bisa dibuka', 'poster': 'Posternya belum bisa dibuka'}
PUTUS = {'tulis': 'Ucapannya belum bisa ditulis', 'hapus': 'Formulirnya belum terbuka', 'meja': 'Meja tamu belum tersambung', 'checkin': 'Pintu check-in belum siap',
  'gambar': 'Kertas gambarnya belum siap', 'polaroid': 'Kameranya belum siap', 'kapsul': 'Kapsulnya belum terjangkau', 'moderasi': 'Ucapan tamu belum termuat',
  'rekap': 'Rekapnya belum termuat', 'buku': 'Bukunya belum bisa dibaca', 'poster': 'Pohonnya belum bisa digambar'}
ACARA = {'slug': 'x', 'names': ['Sekar', 'Wisnu'], 'style': 'gebyok-asri', 'date': '2027-05-01', 'guestbook': {}}
cek('tiap halaman punya kalimat gagal sendiri', len({*SALAH.values(), *PUTUS.values()}) == 22)
KASUS = [(h, 'putus', PUTUS[h]) for h in TAMU + KRU + NGANTIN] + [(h, 'kosong', SALAH[h]) for h in TAMU + KRU + NGANTIN] + [
  ('tulis', '503', PUTUS['tulis']), ('kapsul', '503', PUTUS['kapsul']), ('tulis', 'acara', 'Buku tamunya belum aktif'), ('meja', 'acara', 'Belum termasuk paket'), ('kapsul', 'kode', SALAH['kapsul'])]
def jawab(jenis):
    def f(r):
        if jenis == 'putus': return r.abort()
        acara = {**ACARA, 'paket': {'buku-tamu-digital': {'pilihan': 'tv', 'tambahan': ['kapsul']}}} if jenis == 'kode' else ACARA
        kode = jenis == 'kode' and 'get_event' not in r.request.url
        isi = 'x' if jenis == '503' else json.dumps({'message': 'Kode moderasi salah'} if kode else acara if jenis in ('acara', 'kode') else None)
        r.fulfill(status=503 if jenis == '503' else 400 if kode else 200, body=isi, content_type='application/json', headers={'access-control-allow-origin': '*', 'access-control-allow-headers': '*'})
    return f
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    for lebar in (360, 390):
        for h, j, judul in KASUS:
            nama = f'{h} {j} {lebar}'
            c = b.new_context(viewport={'width': lebar, 'height': 780}, service_workers='block', reduced_motion='reduce'); pg = c.new_page(); galat = []; pg.on('pageerror', lambda e: galat.append(str(e)))
            c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x'};", content_type='text/javascript'))
            c.route('https://stub.test/**', jawab(j)); pg.goto(f'{BASE}/buku-tamu-digital/{h}/?e=acara-uji&k=abcdef&d=abcdef')
            try: pg.wait_for_selector('#failed .dk-gagal h1', timeout=9000)
            except Exception: cek(f'{nama}: layar gagal tampil', False, (pg.locator('body').inner_text()[:80], galat)); c.close(); continue
            pg.wait_for_function("document.querySelector('.dk-gagal img').naturalWidth > 0", timeout=8000)
            u = pg.evaluate("""() => { const k = document.querySelector('.dk-gagal'), r = k.getBoundingClientRect(), t = [...k.querySelectorAll('a,button')]; return { judul: k.querySelector('h1').textContent,
              lebih: document.documentElement.scrollWidth - innerWidth, lebar: r.width, muat: r.top >= 0 && r.bottom <= innerHeight, tombol: Math.min(99, ...t.map(x => x.getBoundingClientRect().height)),
              sendiri: document.querySelector('#loading').hidden, ulang: t.some(x => x.textContent == 'Coba lagi'), wa: t.some(x => (x.href || '').startsWith('https://wa.me/6285609299888')) } }""")
            cek(f'{nama}: "{judul}"', u['judul'] == judul and u['ulang'] == (j in ('putus', '503')) and u['wa'] == (h in NGANTIN) and u['lebih'] <= 0 and u['lebar'] >= lebar - 40 and u['muat'] and u['tombol'] >= 44 and u['sendiri'] and not galat, (u, galat))
            if FOTO: FOTO.mkdir(parents=True, exist_ok=True); pg.screenshot(path=str(FOTO / f'{h}-{j}-{lebar}.png'))
            c.close()
    # Kartu ucapan TV tegak dengan "kurangi gerakan": ukuran huruf pernah terbaca telat, tulisannya mengecil sampai 27 px dan kartunya menutup nama.
    for mode in ('lampion', 'pohon', 'kenari'):
        c = b.new_context(viewport={'width': 1080, 'height': 1920}, service_workers='block', reduced_motion='reduce'); c.route('**/*supabase.co/**', lambda r: r.abort()); pg = c.new_page()
        pg.goto(f'{BASE}/buku-tamu-digital/tv/?e=contoh-gebyok-asri&demo=1&sim=0&mode={mode}'); pg.click('#go'); pg.wait_for_selector('.tv-card:not(.out)'); pg.wait_for_timeout(1500)
        u = pg.evaluate("""() => { const k = document.querySelector('#card'), r = k.getBoundingClientRect(); return { huruf: parseFloat(getComputedStyle(document.querySelector('#text')).fontSize),
          tali: Math.abs(parseFloat(k.style.getPropertyValue('--tali')) - r.top), nama: document.querySelector('#head').getBoundingClientRect().bottom, atas: r.top } }""")
        cek(f'TV tegak {mode}, kurangi gerakan: ucapan besar, tali sampai atas, nama tidak tertutup', u['huruf'] >= 34 and u['tali'] < 3 and u['nama'] <= u['atas'], u); c.close()
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
