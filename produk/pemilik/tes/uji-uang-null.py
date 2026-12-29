# Uji tab Uang dasbor pemilik: tidak ada tulisan "null" di layar, dan simpan aturan tidak menulis "null" ke database.
# config.js di-stub; server palsu di dalam uji. TIDAK ke database asli.
# Jalankan dari akar repo: python produk/pemilik/tes/uji-uang-null.py http://127.0.0.1:<port>
import json, sys
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]
tgl = (datetime.now(timezone.utc) + timedelta(days=40)).strftime('%Y-%m-%d')
EV = {"id": "e1", "slug": "rina-budi", "style": "gebyok-asri", "status": "draft", "created_at": "2026-12-01",
      "config": {"names": ["Rina", "Budi"], "date": tgl + "T10:00:00+08:00", "paket": {"undangan-digital": {"pilihan": "personal"}}}}
ATURAN = {"id": 1, "contoh": False, "dp_persen": 50, "lunas_hari": 7, "tahan_hari": 3, "ajak_teman_persen": 10, "ajak_voucher_persen": 30,
          "ajak_voucher_hari": 365, "kuesioner_aktif": False, "portal_aktif": False, "rekening": None, "aturan_batal": None}
PES = {"id": "p1", "event_id": "e1", "klien_nama": "Rina", "klien_wa": "", "token": "t" * 36, "tanggal_acara": tgl, "total": 3000000,
       "status": "ditahan", "catatan": "", "dibuat": "2026-12-01T00:00:00Z"}
S = {}
def server(route):
    r = route.request; u = r.url
    if r.method == 'PATCH' and 'uang_aturan' in u: S['patch'] = r.post_data; return route.fulfill(status=204, body='')
    fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
    if fn == 'is_pemilik': return route.fulfill(json=True)
    if fn == 'peran_saya': return route.fulfill(json='pemilik')
    if fn: return route.fulfill(json=None)
    if '/rest/v1/uang_aturan' in u: return route.fulfill(json=[ATURAN])
    if '/rest/v1/pesanan' in u: return route.fulfill(json=[PES] if S['ada_pesanan'] else [])
    if '/rest/v1/tagihan' in u: return route.fulfill(json=[{"id": "t1", "pesanan_id": "p1", "judul": "DP", "jumlah": 1500000, "jatuh_tempo": tgl, "dibuat": "2026-12-01"}] if S['ada_pesanan'] else [])
    if '/rest/v1/events' in u: return route.fulfill(json=[EV])
    if r.method == 'HEAD': return route.fulfill(status=200, headers={'content-range': '0-0/0'})
    return route.fulfill(json=[])
hasil = []
def cek(n, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n)
def teks_null(pg):  # node teks yang isinya persis "null" (bukan bagian kalimat)
    return pg.evaluate("(()=>{const w=document.createTreeWalker(document.querySelector('main'),NodeFilter.SHOW_TEXT);let n=0,x;while(x=w.nextNode())if(x.textContent.trim()==='null')n++;return n})()")
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for ada in (False, True):
        S.clear(); S['ada_pesanan'] = ada
        pg = b.new_page(viewport={'width': 390, 'height': 844})
        err = []; pg.on('pageerror', lambda e: err.append(str(e)))
        pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"))
        pg.route('https://stub.test/**', server)
        pg.route('https://fonts.**/**', lambda r: r.abort())
        pg.add_init_script("localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
        pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/uang')
        pg.wait_for_selector('#uang-acara details summary', timeout=10000); pg.wait_for_timeout(500)
        nama = 'dengan pesanan' if ada else 'tanpa pesanan'
        cek(f'{nama}: tidak ada tulisan "null" di tab Uang ({teks_null(pg)})', teks_null(pg) == 0)
        pg.locator('#uang-acara details summary').last.click()
        cek(f'{nama}: kolom rekening & aturan batal kosong (bukan "null")', pg.locator('textarea[name=rekening]').input_value() == '' and pg.locator('textarea[name=batal]').input_value() == '')
        pg.locator('#uang-acara details form button[type=submit]').last.click(); pg.wait_for_timeout(600)
        body = json.loads(S.get('patch') or '{}')
        cek(f'{nama}: simpan aturan mengirim rekening/aturan batal kosong, tanpa teks "null"', body.get('rekening') == '' and body.get('aturan_batal') == '' and '"null"' not in (S.get('patch') or ''))
        for hal, tunggu in (('calon', '#calon-isi details'), ('acara/rina-budi/kru', '#kru-acara .kartu')):
            pg.evaluate('h => location.hash = h', hal); pg.wait_for_selector(tunggu, timeout=10000); pg.wait_for_timeout(300)
            cek(f'{nama}: tidak ada tulisan "null" di {hal}', teks_null(pg) == 0)
        cek(f'{nama}: tanpa error JS {err[:1]}', not err)
        pg.close()
    b.close()
print('SEMUA LOLOS' if all(hasil) else f'GAGAL {hasil.count(False)}')
sys.exit(0 if all(hasil) else 1)
