# Uji foto yang berkasnya hilang di Pantau: tulisan jelas, bukan ikon gambar rusak. Server palsu, TIDAK ke database asli.
# python produk/pemilik/tes/uji-foto-hilang.py http://127.0.0.1:<port> [folder-potret]
import base64, os, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else ''; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f' ({info})' if info and not ok else ''))
SESI = "localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))"
KEPALA = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
T = '2026-11-30T10:00:0%d+00:00'
foto = lambda k, i: {'r2_key': k, 'hidden': False, 'approved': True, 'created_at': T % i}
def server(r):
    u, m = r.request.url, r.request.method
    if m == 'OPTIONS': return r.fulfill(status=204, headers=KEPALA)
    if '/r2-sign' in u: return r.fulfill(json={'urls': {k: f'https://stub.test/berkas/{k}' for k in r.request.post_data_json.get('files', [])}}, headers=KEPALA)
    if '/berkas/hilang' in u: return r.fulfill(status=404, body='') # seperti R2 asli: galat tanpa CORS
    if '/berkas/putus' in u: return r.abort()
    if '/berkas/format' in u: return r.fulfill(body=b'bukan video', content_type='video/webm', headers=KEPALA) # ada, tapi HP ini tidak bisa memutarnya
    if '/berkas/' in u: return r.fulfill(body=PNG, content_type='image/png', headers=KEPALA)
    if '/peran_saya' in u: return r.fulfill(json='pemilik', headers=KEPALA)
    if '/rpc/' in u: return r.fulfill(json=True, headers=KEPALA)
    if '/events?' in u: return r.fulfill(json=[{'id': 'e1', 'slug': 'uji', 'status': 'live', 'config': {'names': ['Sekar', 'Wisnu']}}], headers=KEPALA)
    if '/digicam_photos' in u and m == 'GET': return r.fulfill(json=[foto('ada', 3), foto('hilang', 2), foto('putus', 1)], headers=KEPALA)
    if '/booth_photos' in u and m == 'GET': return r.fulfill(json=[{'r2_key': 'hilang-video', 'kind': 'video', 'status': 'tampil', 'taken_at': T % 0}, {'r2_key': 'format-video', 'kind': 'video', 'status': 'tampil', 'taken_at': '2026-11-29T10:00:00+00:00'}], headers=KEPALA)
    return r.fulfill(json=[], headers=KEPALA)
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    pg = b.new_page(viewport={'width': 360, 'height': 740}, reduced_motion='reduce'); pg.add_init_script(SESI)
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
    pg.route('https://stub.test/**', server); pg.goto(f'{BASE}/produk/pemilik/#acara/uji/pantau')
    pg.wait_for_selector('#foto button', timeout=10000); pg.locator('#foto').scroll_into_view_if_needed(); pg.wait_for_timeout(1500)
    k = pg.locator('#foto button'); teks = [k.nth(i).inner_text() for i in range(k.count())]
    cek('lima kotak tampil', len(teks) == 5, teks)
    cek('foto yang ada tetap berupa gambar', k.nth(0).locator('img').count() == 1 and 'tersimpan' not in teks[0])
    cek('berkas hilang: tulisan jelas, tanpa gambar rusak', 'Foto ini sudah tidak tersimpan' in teks[1] and k.nth(1).locator('img').count() == 0, teks[1])
    cek('sinyal putus: tidak dibilang hilang', 'Foto belum bisa dibuka' in teks[2] and 'tersimpan' not in teks[2], teks[2])
    cek('video hilang: disebut video', 'Video ini sudah tidak tersimpan' in teks[3], teks[3])
    cek('video ada tapi tidak didukung HP: tidak dibilang hilang', 'Video belum bisa dibuka' in teks[4], teks[4])
    cek('huruf merek di kotak', 'Jost' in k.nth(1).locator('.foto-hilang').evaluate('e => getComputedStyle(e).fontFamily'))
    cek('pembaca layar ikut tahu', 'sudah tidak tersimpan' in (k.nth(1).get_attribute('aria-label') or ''))
    muat = pg.evaluate("""() => [...document.querySelectorAll('.foto-hilang')].map((e) => { const l = e.parentElement.querySelector('.asal')?.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(e); const t = r.getBoundingClientRect(), b = e.parentElement.getBoundingClientRect(); return parseFloat(getComputedStyle(e).fontSize) >= 14 && t.left >= b.left && t.right <= b.right && t.top >= b.top && (!l || t.bottom <= l.top); })""")
    cek('tulisan minimal 14px, muat di kotak, tidak menimpa label', len(muat) == 4 and all(muat), muat)
    if OUT: pg.screenshot(path=os.path.join(OUT, 'foto-hilang.png'))
    k.nth(1).click(); pg.wait_for_timeout(700)
    cek('layar penuh: tulisan yang sama', 'Foto ini sudah tidak tersimpan' in pg.locator('#layar-isi').inner_text())
    if OUT: pg.screenshot(path=os.path.join(OUT, 'foto-hilang-penuh.png'))
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
