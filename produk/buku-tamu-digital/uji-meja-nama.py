"""Uji nama tamu di Meja Penerima Tamu sesudah kode dipindai (mode LIVE dengan server palsu; database asli tidak disentuh):
python produk/buku-tamu-digital/uji-meja-nama.py http://127.0.0.1:8790/produk [folder-gambar]"""
import sys, time
from playwright.sync_api import sync_playwright
B, OUT = sys.argv[1].rstrip('/'), sys.argv[2] if len(sys.argv) > 2 else None
HD = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
STUB = "window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"
TAMU = {'ani123': 'Bu Ani & Pak "Joko"', 'budi45': 'Pak Budi'}
gagal = []; tahan = []; mode = {'nama': 'hidup', 'catat': 'hidup'}; dicatat = []
def cek(nama, ok, info=''):
    print(('LOLOS ' if ok else 'GAGAL ') + nama, '' if ok else info)
    if not ok: gagal.append(nama)
def jawab_nama(r, kode): r.fulfill(headers=HD, json={**ACARA, 'guest_name': TAMU.get(kode)})
ACARA = {'names': ['Rina', 'Budi'], 'date': '2027-06-06T10:00:00+08:00', 'style': 'gebyok-asri', 'guestbook': {}, 'paket': {'buku-tamu-digital': {'pilihan': 'meja-tamu'}}}
def server(r):
    if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=HD)
    fn, a = r.request.url.split('/rpc/')[-1], r.request.post_data_json or {}
    if fn == 'get_event':
        k = a.get('p_code')
        if not k: return r.fulfill(headers=HD, json=ACARA)
        if mode['nama'] == 'mati': return r.abort()
        if mode['nama'] == 'lambat': return tahan.append((r, k))
        return jawab_nama(r, k)
    if fn == 'gb_meja_catat':
        if mode['catat'] == 'mati': return r.abort()
        dicatat.append(a); return r.fulfill(headers=HD, json={'id': a['p_id'], 'name': TAMU.get(a['p_code'], a['p_nama']), 'first': True, 'hadiah': 0})
    r.fulfill(headers=HD, json={'gb_meja_info': {'pos': None, 'mode': 'santai', 'nomor': 0}}.get(fn))
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome'); c = b.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce', service_workers='block')
    c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript')); c.route('https://stub.test/**', server)
    pg = c.new_page(); pg.set_default_timeout(20000); galat = []; pg.on('pageerror', lambda e: galat.append(str(e)))
    nama = lambda: pg.text_content('#t-nama')
    def buka():
        pg.goto(f'{B}/buku-tamu-digital/meja/?e=rina-budi&d=abcdef12'); pg.wait_for_selector('#main:not([hidden])')
    # jalur pemindai USB: kode diketik cepat lalu Enter; isian kode memakai fungsi yang sama
    def pindai(kode): pg.evaluate("k => { document.querySelector('#kode').value = k; document.querySelector('#kode-form').requestSubmit(); }", kode); pg.wait_for_selector('#s-tamu:not([hidden])')
    def tunggu(js, *a):
        try: pg.wait_for_function(js, arg=a[0] if a else None, timeout=4000); return True
        except Exception: return False
    def lepas():
        for r, k in tahan: jawab_nama(r, k)
        tahan.clear(); pg.wait_for_timeout(400)
    NAMA = "n => document.querySelector('#t-nama').textContent === n"
    buka()
    pindai('ANI123'); cek('sinyal hidup: nama tampil sebelum Simpan', tunggu(NAMA, TAMU['ani123']) and not dicatat, nama())
    if OUT: pg.screenshot(path=f'{OUT}/meja-nama.png')
    pg.click('#batal')
    pindai('salah9'); pg.wait_for_timeout(500); cek('kode tidak dikenal: kode tetap tampil', nama() == 'Kode salah9', nama()); pg.click('#batal')
    mode['nama'] = 'lambat'
    pindai('ani123'); cek('sinyal lambat: kode tampil dan Simpan siap dipencet', nama() == 'Kode ani123' and pg.is_enabled('#simpan'), nama())
    pg.click('#batal'); pindai('budi45'); pg.wait_for_timeout(200)
    ani = [t for t in tahan if t[1] == 'ani123']; [tahan.remove(t) for t in ani]; [jawab_nama(*t) for t in ani]; pg.wait_for_timeout(400)
    cek('nama terlambat tidak menimpa tamu berikutnya', len(ani) == 1 and nama() == 'Kode budi45', (len(ani), nama()))
    lepas(); cek('nama tamu yang sedang dibuka tetap masuk', nama() == 'Pak Budi', nama()); pg.click('#batal')
    pindai('ani123'); pg.click('#batal'); pg.click('#walkin'); pg.fill('#t-nama-in', 'Tante Lia'); lepas()
    cek('nama terlambat tidak menimpa ketikan kru', pg.input_value('#t-nama-in') == 'Tante Lia' and pg.is_hidden('#t-nama'), nama()); pg.click('#batal')
    t0 = time.time(); pindai('budi45'); pg.click('#simpan'); ok = tunggu("() => document.querySelector('#ok-h').textContent === 'Pak Budi tercatat'")
    cek('Simpan tidak menunggu nama', ok and len(tahan) == 1 and dicatat[-1]['p_code'] == 'budi45', (time.time() - t0, pg.text_content('#ok-h'))); lepas()
    mode.update(nama='mati', catat='mati'); buka()
    pindai('ani123'); pg.wait_for_timeout(500); cek('sinyal mati: kode tampil tanpa pesan galat', nama() == 'Kode ani123' and pg.is_hidden('#t-err'), nama())
    pg.click('#simpan'); cek('sinyal mati: tetap tersimpan di HP', tunggu("() => document.querySelector('#ok-h').textContent === 'Kode ani123 tercatat'") and pg.evaluate("BT.meja.antre.list().then(l => l.map(v => v.code).join())") == 'ani123')
    mode.update(nama='hidup'); buka(); pindai('ani123')
    cek('dipindai lagi saat sinyal kembali: nama menggantikan kode', tunggu(NAMA, TAMU['ani123']), nama())
    cek('tanpa galat', not galat, galat); b.close()
print('SEMUA LOLOS' if not gagal else f'ADA YANG GAGAL {len(gagal)}'); sys.exit(bool(gagal))
