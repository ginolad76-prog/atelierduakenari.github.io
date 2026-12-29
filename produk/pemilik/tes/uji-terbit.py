# Uji Isi undangan: sakelar, Lihat dulu, Terbitkan, isian tertinggal, dua HP, sinyal putus, undangan baru dari tema. Server tiruan: TIDAK ke database asli.
# python produk/pemilik/tes/uji-terbit.py http://127.0.0.1:<port> [folder-gambar] [lebar ...]
import copy, json, re, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
AWAL = {'id': 'e1', 'slug': 'rina-budi', 'style': 'rumah-kenari', 'status': 'live', 'created_at': '2026-12-01', 'config': {'names': ['Rina', 'Budi'], 'date': '2027-06-06T10:00:00+08:00', 'city': 'Samarinda', 'label': 'Undangan Pernikahan', 'paket': {}, 'theme': {},
  'schedule': [{'title': 'Akad', 'start': '2027-06-06T08:00:00+08:00', 'place': 'Samarinda'}], 'story': [{'date': '2020', 'title': 'Bertemu', 'text': 'Di kampus'}], 'gift': [{'bank': 'BCA', 'holder': 'Rina', 'number': '123'}], 'kunci_lain': 'jangan hilang'}}
DB = {}; TULIS = []
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
def server(r):
    q = r.request; u = q.url; fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None; t = u.split('/rest/v1/')[-1].split('?')[0]
    if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
    if '/functions/' in u: return r.fulfill(status=404, json={}, headers=H)
    if DB.get('putus') and t == 'events': return r.abort()
    if fn: return r.fulfill(json={'is_pemilik': True, 'peran_saya': 'pemilik', 'staf_daftar': []}.get(fn), headers=H)
    if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
    if t == 'events' and q.method in ('PATCH', 'POST'):
        isi = json.loads(q.post_data); TULIS.append((q.method, isi))
        if q.method == 'POST': DB['e'].append({'id': 'e2', 'created_at': '2026-12-29', **isi}); return r.fulfill(json=[DB['e'][-1]], headers=H)
        x = next(e for e in DB['e'] if f"id=eq.{e['id']}" in u); x.update(isi); return r.fulfill(json=[x], headers=H)
    if t == 'events': return r.fulfill(json=[e for e in DB['e'] if 'id=eq.' not in u or f"id=eq.{e['id']}" in u], headers=H)
    return r.fulfill(json=[], headers=H)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for lebar in map(int, sys.argv[3:] or (320, 393, 1200)):
        DB.update(e=[copy.deepcopy(AWAL)], putus=False); TULIS.clear(); errs = []; tanya = []
        c = b.new_context(viewport={'width': lebar, 'height': 850}, reduced_motion='reduce', device_scale_factor=2 if lebar == 393 else 1)
        c.add_init_script("if(!localStorage.getItem('dk-owner-sesi'))localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        c.route(re.compile('^https://'), lambda r: server(r) if 'stub.test' in r.request.url else r.abort())
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: (tanya.append(d.message), d.accept()))
        isi = '#isi-undangan'; pesan = pg.locator(f'{isi} .bilah-simpan .catatan'); utama = pg.locator(f'{isi} .bilah-simpan .utama'); jeda = lambda: pg.wait_for_timeout(1100)
        def masuk(): pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/isi'); utama.wait_for()
        def sk(nama): return pg.locator(f'{isi} .sakelar', has_text=nama).locator('input')
        def laci(nama): pg.evaluate("(n) => { const d = [...document.querySelectorAll('#isi-undangan details.laci')].find((x) => x.querySelector('b').textContent === n); d.open = true }", nama)
        masuk(); laci('Tampil atau sembunyi')
        cek(f'{lebar}: 15 sakelar dengan keadaan yang benar', pg.locator(f'{isi} .laci .sakelar').count() == 15 and sk('Cerita cinta').is_checked() and 'Belum diisi' in pg.locator(f'{isi} .sakelar', has_text='Galeri foto').inner_text() and pg.locator(f'{isi} .sakelar', has_text='Cerita cinta').locator('small').inner_text() == 'Tampil')
        cek(f'{lebar}: tidak melebar, baris sakelar minimal 44 px', pg.evaluate("document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sakelar')].filter((e) => e.offsetHeight).every((e) => e.offsetHeight >= 44)"))
        for n in ('Cerita cinta', 'Ucapan tamu', 'Amplop & kado'): sk(n).click()
        cek(f'{lebar}: ditandai belum terbit, belum ada yang dikirim', 'Belum terbit' in pesan.inner_text() and not TULIS, pesan.inner_text())
        if OUT: pg.screenshot(path=f'{OUT}/sakelar-{lebar}.png')
        pg.locator(isi).get_by_role('button', name='Lihat dulu').click(); fr = pg.frame_locator('#lihat-dulu iframe'); fr.locator('#open').click(timeout=20000); fr.locator('.sec.rsvp').wait_for()
        mati = [fr.locator(f'.sec.{s}').is_visible() for s in ('story', 'wishes', 'gift')]
        cek(f'{lebar}: lihat dulu memakai sakelar baru, tamu belum berubah', mati == [False] * 3 and not TULIS, mati)
        if OUT: pg.screenshot(path=f'{OUT}/lihat-{lebar}.png')
        pg.locator('#lihat-dulu').get_by_role('button', name='Kembali').click()
        pg.reload(); utama.wait_for(); tinggal = pg.locator(f'{isi} .isian-tertinggal'); pg.wait_for_timeout(300)
        cek(f'{lebar}: halaman tertutup, isian ditawarkan lagi', tinggal.is_visible()); tinggal.get_by_role('button', name='Lanjutkan').click(); laci('Tampil atau sembunyi'); cek(f'{lebar}: isian kembali utuh', not sk('Cerita cinta').is_checked())
        DB['putus'] = True; utama.click(); pg.wait_for_function("document.querySelector('#isi-undangan .bilah-simpan .catatan').textContent.includes('sinyal putus')"); DB['putus'] = False; pg.wait_for_timeout(1100) # penjaga ketuk ganda (bersama/sentuh.js)
        cek(f'{lebar}: sinyal putus tidak pura-pura terbit', not TULIS and utama.is_enabled() and not sk('Cerita cinta').is_checked())
        utama.dblclick(); pg.wait_for_function("document.querySelector('#isi-undangan .bilah-simpan .catatan').textContent.startsWith('Terbit')"); k = DB['e'][0]['config']
        cek(f'{lebar}: terbit sekali walau diketuk dua kali; isi yang disembunyikan dan kunci lain tetap tersimpan', len(TULIS) == 1 and set(k['bagian_mati']) == {'cerita', 'ucapan'} and k['amplop'] is False and k['story'][0]['title'] == 'Bertemu' and k['gift'][0]['number'] == '123' and k['kunci_lain'] == 'jangan hilang', (len(TULIS), k))
        # dua HP
        DB['e'][0]['config']['quote'] = {'text': 'Dari HP lain', 'source': 'x'}; DB['e'][0]['config']['paket'] = {'baru': 1}; sk('Ucapan tamu').click(); jeda(); utama.click(); pg.wait_for_function("document.querySelector('#isi-undangan .bilah-simpan .catatan').textContent.includes('HP lain')")
        cek(f'{lebar}: HP lain mengubah lebih dulu = tidak ditimpa', len(TULIS) == 1 and DB['e'][0]['config']['quote']['text'] == 'Dari HP lain')
        pg.reload(); utama.wait_for(); pg.wait_for_timeout(300); cek(f'{lebar}: isian tertinggal diberi peringatan', 'sudah berubah' in tinggal.inner_text()); tinggal.get_by_role('button', name='Buang').click()
        laci('Tampil atau sembunyi'); sk('Musik').click(); utama.click(); pg.wait_for_function("document.querySelector('#isi-undangan .bilah-simpan .catatan').textContent.startsWith('Terbit')")
        cek(f'{lebar}: sesudah dimuat ulang bisa terbit, ubahan HP lain ikut', DB['e'][0]['config']['paket'] == {'baru': 1} and DB['e'][0]['config']['quote']['text'] == 'Dari HP lain' and 'musik' in DB['e'][0]['config']['bagian_mati'])
        # rekening
        tanya.clear(); laci('Amplop & kado'); pg.locator(f'{isi} label', has_text='Nomor rekening').locator('input').fill('999'); jeda(); utama.click(); pg.wait_for_timeout(500); cek(f'{lebar}: rekening berubah ditanya sekali lagi', len(tanya) == 1 and '999' in tanya[0], tanya)
        # buka / tutup untuk tamu
        pintu = pg.locator('.sakelar-pintu input'); pintu.click(); pg.wait_for_function("document.querySelector('.sakelar-pintu small').textContent.startsWith('Belum terbit')")
        cek(f'{lebar}: undangan bisa ditutup, tombolnya jadi Simpan', DB['e'][0]['status'] == 'draft' and utama.inner_text() == 'Simpan'); jeda(); pintu.click(); pg.wait_for_function("document.querySelector('.sakelar-pintu small').textContent.startsWith('Terbit')"); cek(f'{lebar}: dan dibuka lagi', DB['e'][0]['status'] == 'live')
        # undangan baru dari tema
        pg.goto(f'{BASE}/produk/pemilik/#baru'); f = pg.locator('#form-acara'); f.locator('[name=nama1]').fill('<img src=x onerror=window.jahat=1>'); f.locator('[name=nama2]').fill('Yoga'); f.locator('[name=slug]').fill('sari-yoga'); f.locator('[name=tanggal]').fill('2027-08-08T09:00'); f.locator('[name=gaya]').select_option('rumah-peranakan')
        pg.wait_for_function("document.querySelector('#gambar-tema').naturalWidth > 0"); n = len(TULIS); pg.locator('#lihat-tema').click(); fr.locator('#open').wait_for(timeout=20000)
        cek(f'{lebar}: undangan baru dilihat dulu sebelum disimpan', len(TULIS) == n and 'theme-rumah-peranakan' in fr.locator('body').get_attribute('class') and not fr.locator('body').evaluate('() => window.jahat'))
        if OUT: pg.screenshot(path=f'{OUT}/baru-{lebar}.png')
        pg.locator('#lihat-dulu').get_by_role('button', name='Kembali').click(); f.get_by_role('button', name='Simpan pengaturan acara').click(); utama.wait_for()
        cek(f'{lebar}: disimpan sebagai draf, lanjut ke Isi undangan', DB['e'][-1]['status'] == 'draft' and DB['e'][-1]['style'] == 'rumah-peranakan' and pg.url.endswith('sari-yoga/isi'), pg.url)
        cek(f'{lebar}: tanpa error', not errs and not pg.evaluate('window.jahat'), errs); c.close()
    b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
