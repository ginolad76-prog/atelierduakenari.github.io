# Uji tampilan Akun > Staf, tab Riwayat + Kembalikan, dan tanda ubahan 24 jam di beranda (dasbor pemilik).
# config.js di-stub; server palsu di dalam uji meniru fungsi staf.sql. TIDAK ke database asli.
# Jalankan dari akar repo: python produk/pemilik/tes/uji-staf-ui.py http://127.0.0.1:<port> <folder-gambar>
import json, sys, time
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
kini = datetime.now(timezone.utc)
iso = lambda d: d.isoformat()
tgl = (kini + timedelta(days=10)).strftime('%Y-%m-%dT10:00:00+08:00')
EVENTS = [{"id": "e1", "slug": "rina-budi", "style": "jawa", "status": "live", "created_at": "2026-12-01", "config": {"names": ["Rina", "Budi"], "date": tgl, "paket": {"undangan-digital": {"pilihan": "personal"}}}},
          {"id": "e2", "slug": "contoh", "style": "jawa", "status": "draft", "created_at": "2026-11-01", "config": {"names": ["A", "B"], "is_sample": True}}]
S = {}
def awal():
    S.clear()
    S['staf'] = [{"user_id": "u1", "email": "manajer@contoh.test", "nama": "Rani", "peran": "manajer", "uang_nyala": False, "dicabut": None, "acara": []},
                 {"user_id": "u2", "email": "admin@contoh.test", "nama": "Dodi", "peran": "admin", "uang_nyala": False, "dicabut": None, "acara": ["e1"]}]
    S['riwayat'] = [
        {"id": 3, "oleh": "u1", "oleh_nama": "Rani", "oleh_jenis": "manajer", "bagian": "config.names", "baris": None, "sebelum": ["Rina", "Budy"], "sesudah": ["Rina", "Budi"], "dikembalikan_dari": None, "dibuat": iso(kini - timedelta(hours=2))},
        {"id": 2, "oleh": None, "oleh_nama": "pengantin", "oleh_jenis": "pengantin", "bagian": "tamu", "baris": "g1", "sebelum": None, "sesudah": {"id": "g1", "name": "Pak Joko", "event_id": "e1"}, "dikembalikan_dari": None, "dibuat": iso(kini - timedelta(hours=5))},
        {"id": 1, "oleh": "o", "oleh_nama": "pemilik@contoh.test", "oleh_jenis": "pemilik", "bagian": "status", "baris": None, "sebelum": "draft", "sesudah": "live", "dikembalikan_dari": None, "dibuat": iso(kini - timedelta(days=3))}]
    S['panggil'] = []
def server(route):
    r = route.request; u = r.url; b = json.loads(r.post_data or '{}') if r.method == 'POST' else {}
    fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
    if fn: S['panggil'].append((fn, b))
    if fn == 'is_pemilik': return route.fulfill(json=True)
    if fn == 'staf_daftar': return route.fulfill(json=S['staf'])
    if fn == 'staf_tambah':
        if b.get('p_email') == 'belum@contoh.test': return route.fulfill(status=400, json={'message': 'Email ini belum punya akun. Buat akunnya dulu, lalu tambahkan lagi.'})
        S['staf'].append({"user_id": "u3", "email": b['p_email'], "nama": b['p_nama'], "peran": b['p_peran'], "uang_nyala": False, "dicabut": None, "acara": []})
        return route.fulfill(json="u3")
    if fn == 'staf_cabut':
        for x in S['staf']:
            if x['user_id'] == b['p_user']: x['dicabut'] = iso(kini)
        return route.fulfill(status=204, body='')
    if fn == 'staf_ubah':
        for x in S['staf']:
            if x['user_id'] == b['p_user']: x['peran'], x['uang_nyala'] = b['p_peran'], b['p_uang']
        return route.fulfill(status=204, body='')
    if fn == 'staf_tugaskan':
        for x in S['staf']:
            if x['user_id'] == b['p_user']: x['acara'] = [a for a in x['acara'] if a != b['p_event']] + ([b['p_event']] if b['p_nyala'] else [])
        return route.fulfill(status=204, body='')
    if fn == 'riwayat_daftar': return route.fulfill(json=S['riwayat'] if b.get('p_event') == 'e1' else [])
    if fn == 'riwayat_kembalikan':
        asal = next(x for x in S['riwayat'] if x['id'] == b['p_id'])
        S['riwayat'].insert(0, {**asal, "id": 9, "oleh_nama": "pemilik@contoh.test", "oleh_jenis": "pemilik", "sebelum": asal['sesudah'], "sesudah": asal['sebelum'], "dikembalikan_dari": asal['id'], "dibuat": iso(kini)})
        return route.fulfill(status=204, body='')
    if fn == 'riwayat_bersihkan': return route.fulfill(json=0)
    if '/rest/v1/events' in u: return route.fulfill(json=EVENTS)
    if r.method == 'HEAD': return route.fulfill(status=200, headers={'content-range': '0-0/0'})
    return route.fulfill(json=[])
hasil = []
def cek(n, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n)
def panggil(fn): return [b for f, b in S['panggil'] if f == fn]
def buka(b, w, h, hal):
    pg = b.new_page(viewport={'width': w, 'height': h})
    pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e)))
    pg.on('dialog', lambda d: d.accept())
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"))
    pg.route('https://stub.test/**', server)
    pg.route('https://fonts.**/**', lambda r: r.abort())
    pg.add_init_script("localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'t',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
    pg.goto(f'{BASE}/produk/pemilik/{hal}'); pg.wait_for_selector('#nav:not([hidden])', timeout=8000); pg.wait_for_timeout(600)
    return pg
def tunggu(pg, sel, isi, ms=4000):
    for _ in range(ms // 100):
        if isi in pg.locator(sel).inner_text(): return True
        pg.wait_for_timeout(100)
    return False
def rapi(pg, w, sel):
    kecil = pg.evaluate(f"[...document.querySelectorAll('{sel} *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType==3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<14).map(e=>e.textContent.trim().slice(0,30))")
    cek(f'{w}: teks >= 14px {kecil[:3]}', not kecil)
    pendek = pg.evaluate(f"[...document.querySelectorAll('{sel} :is(button,a,select,input:not([type=checkbox]))')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height<44).map(e=>(e.textContent||e.name||e.type).slice(0,30))")
    cek(f'{w}: tombol & isian >= 44px {pendek[:3]}', not pendek)
    sempit = pg.evaluate(f"[...document.querySelectorAll('{sel} input[type=checkbox]')].filter(e=>e.offsetParent&&(e.closest('label')||e).getBoundingClientRect().height<44).length")
    cek(f'{w}: kotak centang punya area sentuh >= 44px ({sempit})', not sempit)
    cek(f'{w}: tanpa geser samping', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    cek(f'{w}: tanpa error JS {pg.err[:1]}', not pg.err)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    # ---- irisan 1: Akun > Staf ----
    for w, h in [(390, 844), (1280, 860)]:
        awal(); pg = buka(b, w, h, '#akun')
        cek(f'{w}: daftar staf tampil (Rani manajer, Dodi admin)', tunggu(pg, '#akun-staf', 'Rani') and 'Dodi' in pg.locator('#akun-staf').inner_text())
        t = pg.locator('#akun-staf').inner_text()
        cek(f'{w}: peran tertulis jelas', 'Manajer' in t and 'Admin' in t)
        rapi(pg, w, '#v-akun')
        pg.screenshot(path=f'{OUT}/staf-{w}.png', full_page=True)
        pg.close()
    awal(); pg = buka(b, 1280, 860, '#akun'); tunggu(pg, '#akun-staf', 'Rani')
    pg.fill('#staf-email', 'belum@contoh.test'); pg.fill('#staf-nama', 'Sari'); pg.select_option('#staf-peran', 'admin'); pg.click('#staf-tambah button[type=submit]')
    cek('email belum punya akun: pesan jelas di dekat isian', tunggu(pg, '#staf-pesan', 'belum punya akun') and pg.locator('#staf-pesan').get_attribute('role') == 'alert')
    pg.fill('#staf-email', 'sari@contoh.test'); pg.click('#staf-tambah button[type=submit]')
    cek('tambah staf: dikirim ke server dengan peran admin', tunggu(pg, '#akun-staf', 'Sari') and panggil('staf_tambah')[-1] == {'p_email': 'sari@contoh.test', 'p_peran': 'admin', 'p_nama': 'Sari'})
    cek('isian dikosongkan setelah berhasil', pg.input_value('#staf-email') == '')
    pg.locator('[data-staf=u1] .staf-uang input').check()
    cek('manajer: sakelar lihat uang dikirim', tunggu(pg, '#akun-staf', 'Rani') and any(x == {'p_user': 'u1', 'p_peran': 'manajer', 'p_uang': True} for x in panggil('staf_ubah')))
    cek('admin tidak punya sakelar uang', pg.locator('[data-staf=u2] .staf-uang').count() == 0)
    cek('admin: daftar acara klien saja (tanpa acara contoh)', pg.locator('[data-staf=u2] .staf-acara input').count() == 1)
    pg.locator('[data-staf=u2] .staf-acara input').uncheck()
    pg.wait_for_timeout(500)
    cek('admin: lepas tugas acara dikirim', {'p_user': 'u2', 'p_event': 'e1', 'p_nyala': False} in panggil('staf_tugaskan'))
    pg.click('[data-staf=u1] .staf-cabut')
    cek('cabut: dikirim, baris jadi "Dicabut"', tunggu(pg, '[data-staf=u1]', 'Dicabut') and panggil('staf_cabut')[-1] == {'p_user': 'u1'})
    cek('staf dicabut tidak punya tombol cabut lagi', pg.locator('[data-staf=u1] .staf-cabut').count() == 0)
    pg.close()
    # ---- irisan 2: tab Riwayat + Kembalikan ----
    for w, h in [(390, 844), (1280, 860)]:
        awal(); pg = buka(b, w, h, '#acara/rina-budi/riwayat')
        cek(f'{w}: tab Riwayat terpilih', pg.locator('#t-riwayat').get_attribute('aria-selected') == 'true')
        cek(f'{w}: riwayat tampil', tunggu(pg, '#riwayat-acara', 'Rani'))
        t = pg.locator('#riwayat-acara').inner_text()
        cek(f'{w}: bagian dibaca manusia (Nama pengantin, Tamu Pak Joko, Status)', 'Nama pengantin' in t and 'Pak Joko' in t and 'Status acara' in t)
        cek(f'{w}: isi lama dan baru tampil', 'Budy' in t and 'Budi' in t)
        cek(f'{w}: pelaku + perannya', 'Rani' in t and 'manajer' in t.lower() and 'pengantin' in t.lower())
        cek(f'{w}: peran tidak ditulis dobel', 'pengantin (pengantin)' not in t.lower())
        cek(f'{w}: nama pengantin pakai &', 'Rina & Budi' in t)
        rapi(pg, w, '#riwayat-acara')
        pg.screenshot(path=f'{OUT}/riwayat-{w}.png', full_page=True)
        pg.close()
    awal(); pg = buka(b, 1280, 860, '#acara/rina-budi/riwayat'); tunggu(pg, '#riwayat-acara', 'Rani')
    pg.click('[data-riwayat="3"] .riwayat-kembali')
    cek('Kembalikan: dikirim ke server lalu daftar dimuat ulang', panggil('riwayat_kembalikan') == [{'p_id': 3}] and tunggu(pg, '#riwayat-acara', 'Dikembalikan'))
    cek('baris hasil Kembalikan ditandai', 'Dikembalikan' in pg.locator('[data-riwayat="9"]').inner_text())
    pg.close()
    # ---- irisan 3: beranda + bersih otomatis ----
    awal(); pg = buka(b, 1280, 860, '#beranda')
    cek('beranda: tanda ubahan 24 jam terakhir (2 ubahan)', tunggu(pg, '#riwayat-baru', '2 ubahan'))
    cek('tanda membuka tab Riwayat acara itu', pg.locator('#riwayat-baru a').first.get_attribute('href') == '#acara/rina-budi/riwayat')
    cek('riwayat lama dibersihkan otomatis sekali saat dasbor dibuka', len(panggil('riwayat_bersihkan')) == 1)
    pg.close()
    awal(); S['riwayat'] = []; pg = buka(b, 1280, 860, '#beranda'); pg.wait_for_timeout(800)
    cek('tanpa ubahan baru: tanda tidak tampil', pg.locator('#riwayat-baru').is_hidden())
    pg.close()
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos')
sys.exit(0 if all(hasil) else 1)
