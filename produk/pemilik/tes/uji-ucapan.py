# Uji tombol Sembunyikan/Tampilkan ucapan di tab Pantau. Server tiruan: TIDAK ke database asli.
# python produk/pemilik/tes/uji-ucapan.py http://127.0.0.1:<port> [folder-gambar]
import json, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
EV = {'id': 'e1', 'slug': 'rina-budi', 'style': 'gebyok-asri', 'status': 'live', 'created_at': '2026-12-01', 'config': {'names': ['Rina', 'Budi'], 'date': '2027-06-06T10:00:00+08:00', 'city': 'Samarinda', 'label': 'Pernikahan', 'paket': {}}}
def baru(): return [{'id': 'w1', 'event_id': 'e1', 'name': 'Tante Ratna', 'body': 'Sehat terus kalian berdua.', 'hidden': False, 'likes': 2, 'reply': 'Terima kasih, Tante.', 'created_at': '2026-12-20T10:00:00Z'},
                    {'id': 'w2', 'event_id': 'e1', 'name': '<img src=x onerror=window.jahat=1>', 'body': 'Kunjungi toko saya, promo besar!', 'hidden': False, 'likes': 0, 'reply': None, 'created_at': '2026-12-20T09:00:00Z'}]
DB = {'w': baru(), 'cara': 'ok'}; TULIS = []
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
def server(r):
    q = r.request; u = q.url; fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
    if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
    if '/functions/' in u: return r.fulfill(status=404, json={}, headers=H)
    if fn: return r.fulfill(json={'is_pemilik': True, 'peran_saya': 'pemilik', 'staf_daftar': []}.get(fn), headers=H)
    if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
    t = u.split('/rest/v1/')[-1].split('?')[0]
    if q.method == 'PATCH' and t == 'wishes':
        TULIS.append((u, q.post_data))
        if DB['cara'] == 'putus': return r.abort()
        if DB['cara'] == 'ditolak': return r.fulfill(json=[], headers=H)
        x = next(w for w in DB['w'] if f"id=eq.{w['id']}" in u); x.update(json.loads(q.post_data)); return r.fulfill(json=[x], headers=H)
    return r.fulfill(json=[EV] if t == 'events' else DB['w'] if t == 'wishes' else [], headers=H)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for lebar in (320, 393, 1200):
        DB.update(w=baru(), cara='ok'); TULIS.clear(); errs = []
        c = b.new_context(viewport={'width': lebar, 'height': 850}, reduced_motion='reduce', device_scale_factor=2 if lebar == 393 else 1)
        c.add_init_script("localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        c.route('https://stub.test/**', server); c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/pantau'); li = pg.locator('#ucapan > li').nth(1); li.wait_for()
        tombol = li.locator('.ucapan-tombol .tombol').nth(1); status = li.locator('[role=status]')
        cek(f'{lebar}: tombol Sembunyikan ada di samping Balas', tombol.inner_text() == 'Sembunyikan' and li.locator('.ucapan-tombol .tombol').first.inner_text() == 'Balas')
        k = tombol.bounding_box(); cek(f'{lebar}: tombol minimal 44 px dan halaman tidak melebar', k['height'] >= 44 and pg.evaluate('document.documentElement.scrollWidth <= innerWidth'), k)
        if OUT: pg.locator('#ucapan').screenshot(path=f'{OUT}/ucapan-{lebar}-sebelum.png')
        tombol.click(); status.wait_for()
        cek(f'{lebar}: hanya ucapan itu yang disembunyikan, hanya kolom hidden yang dikirim', DB['w'][1]['hidden'] is True and not DB['w'][0]['hidden'] and [json.loads(x[1]) for x in TULIS] == [{'hidden': True}], TULIS)
        cek(f'{lebar}: tanda, tombol balik, dan kabar tampil', 'tidak terlihat tamu' in li.inner_text() and tombol.inner_text() == 'Tampilkan lagi' and 'Disembunyikan' in status.inner_text())
        if OUT: pg.locator('#ucapan').screenshot(path=f'{OUT}/ucapan-{lebar}-sesudah.png')
        pg.reload(); li.wait_for(); cek(f'{lebar}: tetap tersembunyi sesudah dimuat ulang', tombol.inner_text() == 'Tampilkan lagi')
        tombol.click(); status.wait_for(); cek(f'{lebar}: bisa ditampilkan lagi', DB['w'][1]['hidden'] is False and tombol.inner_text() == 'Sembunyikan' and not li.locator('.ucapan-tanda').is_visible())
        for cara, kata in (('ditolak', 'tidak boleh'), ('putus', 'sinyal putus')):
            DB['cara'] = cara; tombol.click(); pg.wait_for_function('(k) => [...document.querySelectorAll("#ucapan [role=status]")].some((e) => e.textContent.includes(k))', arg=kata)
            cek(f'{lebar}: {cara} = pesan jelas, tidak pura-pura berhasil', tombol.inner_text() == 'Sembunyikan' and tombol.is_enabled())
        li.locator('.ucapan-tombol .tombol').first.click(); cek(f'{lebar}: Balas tetap jalan', li.locator('.balas-form textarea').is_visible())
        cek(f'{lebar}: nama jahat tidak berjalan, tanpa error', not pg.evaluate('window.jahat') and not errs, errs); c.close()
    b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
