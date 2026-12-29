# Uji tata letak dasbor pemilik (audit 24 Des 2026, RANCANGAN/kenari/AUDIT-TATA-LETAK-DASBOR-24DES.md).
# Data CONTOH + server palsu (stub.test): TIDAK menulis ke database asli.
# Jalankan dari akar repo: python produk/pemilik/tes/uji-tata-letak.py http://127.0.0.1:<port>
import json, os, sys
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]
now = datetime.now(timezone(timedelta(hours=8)))  # WITA, sama dengan dasbor (UTC salah hari antara 00.00-08.00 WITA)
d = lambda n: (now + timedelta(days=n)).strftime('%Y-%m-%dT10:00:00+08:00')
PAKET = {"undangan-digital": {"pilihan": "personal"}}
def ev(i, slug, nm, hari, st):
    return {"id": i, "slug": slug, "style": "gebyok-asri", "status": st, "created_at": "2026-12-01",
            "config": {"names": nm, "date": d(hari), "city": "Samarinda", "label": "Undangan Pernikahan", "paket": PAKET, "schedule": [{"title": "Akad"}]}}
EVS = [ev("e1", "rina-budi", ["Rina", "Budi"], 3, "live"), ev("e2", "sari-andi", ["Sari", "Andi"], 10, "draft"), ev("e4", "hari-h", ["Dina", "Eko"], 0, "live")]
ATURAN = {"id": 1, "contoh": False, "dp_persen": 50, "lunas_hari": 7, "tahan_hari": 3, "ajak_teman_persen": 10, "ajak_voucher_persen": 30, "ajak_voucher_hari": 365,
          "kuesioner_aktif": False, "portal_aktif": False, "rekening": "", "aturan_batal": "Contoh."}
PES = [{"id": "p1", "event_id": "e1", "klien_nama": "Rina", "klien_wa": "081200000000", "status": "ditahan", "token": "tok1", "tanggal_acara": d(3)[:10]},
       {"id": "p2", "event_id": "e2", "klien_nama": "Sari", "klien_wa": "", "status": "lunas", "token": "tok2", "tanggal_acara": d(10)[:10]}]
TAG = [{"id": "t1", "pesanan_id": "p1", "judul": "DP 50%", "jumlah": 4000000, "jatuh_tempo": d(-1)[:10], "nomor": "INV-1", "dibuat": d(-5)}]
TABEL = {"events": EVS, "uang_aturan": [ATURAN], "pesanan": PES, "tagihan": TAG, "pembayaran": [], "calon_klien": [],
         "cb_kru": [{"id": "k1", "nama": "Andi", "aktif": True, "asal": "kenari", "wa": ""}], "cb_tas": [],
         "persiapan": [{"id": "x1", "event_id": "e1", "h": -2, "judul": "Cetak kartu meja", "selesai": None}], "kru_tugas": [], "kru_brief": [],
         "guests": [{"id": "g1", "event_id": "e1", "code": "abc123", "name": "Pak Joko", "grp": "Kantor", "max_pax": 2, "phone": "", "sent_at": None}]}
TULIS = []
def server(route):
    r = route.request; u = r.url
    fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
    if r.method not in ('GET', 'HEAD'): TULIS.append((r.method, fn or u.split('/rest/v1/')[-1], r.post_data))
    if fn == 'is_pemilik': return route.fulfill(json=True)
    if fn == 'peran_saya': return route.fulfill(json='pemilik')
    if fn == 'staf_daftar': return route.fulfill(json=[])
    if fn: return route.fulfill(json=None)
    if r.method == 'HEAD': return route.fulfill(status=200, headers={'content-range': '0-0/0'})
    t = u.split('/rest/v1/')[-1].split('?')[0]
    if r.method == 'PATCH' and t == 'events':
        b = json.loads(r.post_data); e = next(x for x in EVS if f"id=eq.{x['id']}" in u)
        return route.fulfill(json=[{**e, **b}])
    if r.method != 'GET': return route.fulfill(json=[])
    rows = TABEL.get(t, [])
    for kol in ('event_id', 'slug', 'pesanan_id'):
        if f'{kol}=eq.' in u: rows = [x for x in rows if f"{kol}=eq.{x.get(kol)}" in u]
    return route.fulfill(json=rows)

hasil = []
def cek(nama, ok):
    hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama)
def buka(b, w, h, hal):
    pg = b.new_page(viewport={'width': w, 'height': h})
    pg.dialog = []; pg.err = []
    pg.on('dialog', lambda x: (pg.dialog.append(x.message), x.dismiss()))
    pg.on('pageerror', lambda e: pg.err.append(str(e)))
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"))
    pg.route('https://stub.test/**', server)
    pg.route('https://fonts.**/**', lambda r: r.abort())
    pg.add_init_script("localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
    pg.goto(f'{BASE}/produk/pemilik/{hal}'); pg.wait_for_selector('#nav:not([hidden])', timeout=10000); pg.wait_for_timeout(1200)
    return pg
def atas(pg, sel):
    loc = pg.locator(f'{sel} >> visible=true')
    if not loc.count(): return 1e9
    return loc.first.evaluate("(e)=>{scrollTo(0,0);return e.getBoundingClientRect().top+scrollY}")
layar = lambda pg: pg.evaluate("()=>{const n=document.querySelector('#nav');return getComputedStyle(n).position==='fixed'?n.getBoundingClientRect().top:innerHeight}")
terlihat = lambda pg, sel: pg.locator(sel).count() > 0 and pg.locator(sel).first.is_visible()

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome' if not os.environ.get('CHROME') else None, executable_path=os.environ.get('CHROME') or None)
    # ---- 4: menu bawah = yang dipakai tiap hari ----
    pg = buka(b, 390, 844, '#beranda')
    nav = [x.strip() for x in pg.locator('#nav a').all_inner_texts()]
    cek(f'menu = Beranda, Acara, Calon, Kalender, Akun {nav}', [n.split('\n')[0] for n in nav] == ['Beranda', 'Acara', 'Calon', 'Kalender', 'Akun'])
    # ---- 3: Beranda: acara & tagihan di layar pertama ----
    cek('Hari ini disembunyikan bila tidak ada acara hari ini (data: ada acara hari-h)', terlihat(pg, '#hari-ini a'))
    batas = layar(pg)
    cek(f'acara 7 hari pertama terlihat tanpa gulir ({atas(pg, "#minggu-ini a"):.0f} < {batas})', atas(pg, '#minggu-ini a') + 60 <= batas)
    cek('tanpa kartu Piringan Pribadi di Beranda', not terlihat(pg, '#v-beranda a[href*="vinyl-player/pribadi"]'))
    pg.close()
    TABEL_E = list(EVS); EVS[:] = [e for e in EVS if e['id'] != 'e4']
    pg = buka(b, 390, 844, '#beranda')
    cek('kotak Hari ini tersembunyi saat kosong', not terlihat(pg, '#v-beranda .sorot'))
    cek(f'tagihan terlihat di layar pertama ({atas(pg, "#tagihan-beranda li"):.0f})', atas(pg, '#tagihan-beranda li') + 50 <= layar(pg))
    pg.goto(f'{BASE}/produk/pemilik/#akun'); pg.wait_for_timeout(500)
    cek('Akun berisi Piringan Pribadi, Uji coba, Produk', all(terlihat(pg, f'#v-akun a[href*="{x}"]') for x in ('vinyl-player/pribadi', '#uji', '#produk')))
    pg.close()
    EVS[:] = TABEL_E
    # ---- 5: buka acara langsung ke tab yang dibutuhkan ----
    pg = buka(b, 390, 844, '#acara/rina-budi')
    cek('acara H-3 dengan tagihan belum lunas terbuka di Uang', pg.locator('#t-uang').get_attribute('aria-selected') == 'true')
    urut = [t.strip() for t in pg.locator('#tab a').all_inner_texts()]
    cek(f'urutan tab {urut}', urut == ['Pantau', 'Tamu', 'Buku Tamu', 'Uang', 'Kru', 'Isi undangan', 'Atur acara', 'Tema', 'Kode & link', 'Kuis', 'Riwayat'])
    pg.goto(f'{BASE}/produk/pemilik/#acara/sari-andi'); pg.wait_for_timeout(900)
    cek('acara lunas terbuka di Tamu', pg.locator('#t-tamu').get_attribute('aria-selected') == 'true')
    pg.goto(f'{BASE}/produk/pemilik/#acara/hari-h'); pg.wait_for_timeout(900)
    cek('acara hari H terbuka di Pantau', pg.locator('#t-pantau').get_attribute('aria-selected') == 'true')
    pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/tamu'); pg.wait_for_selector('#tamu-list li', timeout=8000)
    cek(f'Tamu: tombol "Tambah tamu" di layar pertama ({atas(pg, "#tamu-undangan summary.tambah-tamu"):.0f})', atas(pg, '#tamu-undangan summary.tambah-tamu') + 44 <= layar(pg))
    cek('Tamu: daftar tamu di atas Pintu tamu', atas(pg, '#tamu-list') < atas(pg, '#tamu-undangan .pintu-tamu summary'))
    pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/kru'); pg.wait_for_timeout(1200)
    cek(f'Kru: "Tambahkan ke acara" di layar pertama ({atas(pg, "#kru-acara button:text-is(\'Tambahkan ke acara\')"):.0f})', atas(pg, "#kru-acara button:text-is('Tambahkan ke acara')") + 44 <= layar(pg))
    pg.close()
    # ---- 2: catat uang tanpa kotak OK/Batal ----
    pg = buka(b, 390, 844, '#acara/rina-budi/uang'); pg.wait_for_selector("#uang-acara button:text-is('Catat uang diterima')", timeout=8000)
    cek(f'"Catat uang diterima" di layar pertama ({atas(pg, "#uang-acara button:text-is(\'Catat uang diterima\')"):.0f})', atas(pg, "#uang-acara button:text-is('Catat uang diterima')") + 44 <= layar(pg))
    baris = pg.evaluate("()=>[...document.querySelectorAll('#uang-acara .tombol-baris')].map(x=>x.textContent)")
    cek('"Batalkan pesanan" tidak sebaris dengan "Buka invoice klien"', not any('Batalkan pesanan' in x and 'Buka invoice' in x for x in baris))
    TULIS.clear(); pg.locator("#uang-acara button:text-is('Catat uang diterima')").click(); pg.wait_for_timeout(300)
    cek('form catat muncul di tempat (tanpa kotak dialog)', terlihat(pg, '#uang-acara form.catat-bayar') and not pg.dialog)
    pg.locator('#uang-acara form.catat-bayar button[type=submit]').click(); pg.wait_for_timeout(600)  # sentuh.js menahan ketukan kirim kedua < 0,4 dtk
    cek('belum pilih Tunai/Transfer: tidak terkirim, ada pesan di tempat', not [t for t in TULIS if t[1] == 'bayar_catat'] and 'Tunai atau Transfer' in pg.locator('#uang-acara form.catat-bayar [role=alert]').inner_text())
    pg.locator('#uang-acara form.catat-bayar label:has-text("Transfer")').click()
    pg.locator('#uang-acara form.catat-bayar button[type=submit]').click(); pg.wait_for_timeout(600)
    kirim = [json.loads(t[2]) for t in TULIS if t[1] == 'bayar_catat']
    cek(f'tersimpan sebagai transfer 4 juta {kirim}', kirim and kirim[0]['p_cara'] == 'transfer' and kirim[0]['p_jumlah'] == 4000000 and kirim[0]['p_tagihan'] == 't1')
    pg.close()
    # ---- 1: Paket di atas, tersimpan sendiri ----
    pg = buka(b, 390, 844, '#acara/rina-budi/atur')
    cek(f'Paket ada di layar pertama tab Atur ({atas(pg, "#form-acara fieldset.paket select"):.0f})', atas(pg, '#form-acara fieldset.paket select') + 44 <= layar(pg))
    pg.fill('#form-acara [name=nama1]', 'NAMA BELUM DISIMPAN')
    TULIS.clear(); pg.select_option('[name="paket:qr-digicam"]', index=1); pg.wait_for_timeout(800)
    patch = [json.loads(t[2]) for t in TULIS if t[0] == 'PATCH' and t[1].startswith('events')]
    cek('ganti paket langsung tersimpan', patch and patch[0]['config']['paket'].get('qr-digicam'))
    cek('yang tersimpan hanya paket (nama lama tetap, isian lain tidak ikut)', patch and patch[0]['config']['names'] == ['Rina', 'Budi'] and set(patch[0]) == {'config'})
    cek('ada tanda "Paket tersimpan"', 'tersimpan' in pg.locator('#form-acara fieldset.paket [role=status]').inner_text().lower())
    pg.close()
    pg = buka(b, 390, 844, '#baru')
    cek('acara baru: Nama & waktu tetap di atas, paket tidak tersimpan sendiri', atas(pg, '#form-acara [name=nama1]') < atas(pg, '#form-acara fieldset.paket'))
    TULIS.clear(); pg.select_option('[name="paket:qr-digicam"]', index=1); pg.wait_for_timeout(500)
    cek('acara baru: tidak ada tulisan ke server', not TULIS)
    cek(f'tanpa error JS {pg.err[:1]}', not pg.err)
    pg.close()
    EVS[0]['config']['names'] = ['Muhammad Rizky Ramadhan', 'Putri Ayu Lestari Ningsih']
    pg = buka(b, 320, 640, '#acara/rina-budi/pantau')
    n = pg.evaluate("()=>[...document.querySelectorAll('.remah,h1')].filter(e=>e.checkVisibility()&&e.textContent.includes('Muhammad Rizky')).length")
    cek(f'320: nama acara di kepala halaman cukup sekali ({n})', n == 1)
    cek('320: petunjuk posisi tetap menyebut tab', 'Pantau' in pg.locator('.remah >> visible=true').inner_text())
    pg.close()
    # ---- ringkas teks (pemilik 28 Des): yang kosong satu baris, penjelasan di tombol "?", pilihan tambahan ikut layanannya ----
    EVS[0]['config']['names'] = ['Rina', 'Budi']
    pg = buka(b, 393, 852, '#acara/rina-budi/pantau')
    n = pg.locator('#pantau p >> visible=true').filter(has_text='Belum ada').count(); cek(f'Pantau: tidak ada deretan "Belum ada" ({n})', n == 0)
    cek('Pantau: bagian kosong diganti satu baris atau satu gambar', terlihat(pg, '#pantau-belum') or terlihat(pg, '#pantau-contoh'))
    if terlihat(pg, '#pantau-contoh'): cek('Pantau: tiga gambar termuat, masing-masing bernama', pg.locator('#pantau-contoh li').evaluate_all('async a=>{for(const e of a)await e.querySelector("img").decode();return a.length==3&&a.every(e=>e.querySelector("strong").innerText&&e.querySelector("span").innerText)}'))
    pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/tema'); pg.wait_for_timeout(1200)
    j = pg.locator('#tema-acara .jelas'); ada = j.count() > 0
    cek('Penjelasan tertutup sampai "?" diketuk', ada and not j.locator('p').first.is_visible())
    if ada: j.locator('summary').first.click()
    cek('Ketuk "?": penjelasan lengkap terbuka', ada and j.locator('p').first.is_visible())
    pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/atur'); pg.wait_for_timeout(1200)
    s = pg.locator('[name="paket:telepon-pesan-suara"]'); x = pg.locator('[name="tambahan:telepon-pesan-suara"]').first
    s.select_option(''); cek('Atur acara: pilihan tambahan sembunyi bila layanan tidak dipakai', not x.is_visible())
    s.select_option(index=1); cek('Atur acara: pilihan tambahan tampil setelah layanan dipilih', x.is_visible())
    cek(f'ringkas: tanpa error JS {pg.err[:1]}', not pg.err); pg.close()
    # ---- layar lebar (pelajaran iPadBooth 26 Des): empat daftar beranda dua kolom, semuanya di layar pertama; tablet tegak & HP tetap satu kolom ----
    KOLOM = "()=>['minggu-ini','tagihan-beranda','agenda','tindakan'].map(i=>{const r=document.getElementById(i).getBoundingClientRect();return[Math.round(r.left),Math.round(r.top+scrollY)]})"
    for w, h, n in ((390, 844, 1), (820, 1180, 1), (1180, 820, 2), (1440, 900, 2)):
        pg = buka(b, w, h, '#beranda'); k = pg.evaluate(KOLOM)
        cek(f'{w}: beranda {n} kolom {k}', len({x for x, _ in k}) == n)
        cek(f'{w}: keterangan "Lewat 1 hari" di dalam kartu tagihan', 'Lewat 1 hari' in pg.locator('#tagihan-beranda li a').first.inner_text())
        cek(f'{w}: keterangan agenda tidak diawali titik pemisah', not pg.locator('#agenda .catatan').first.inner_text().strip().startswith('·'))
        cek(f'{w}: tidak melebar ke samping', pg.evaluate('document.documentElement.scrollWidth') <= w)
        if n == 1: cek(f'{w}: urutan daftar tetap', [y for _, y in k] == sorted(y for _, y in k))
        else: cek(f'{w}: "Perlu ditindaklanjuti" di layar pertama ({atas(pg, "#tindakan li"):.0f})', atas(pg, '#tindakan li') + 50 <= layar(pg))
        if n == 2:
            pg.evaluate("document.body.dataset.peran='admin'"); L = pg.evaluate("()=>[document.querySelector('#minggu-ini').offsetWidth,document.querySelector('#v-beranda').offsetWidth]")
            cek(f'{w}: staf melihat satu daftar selebar halaman {L}', L[0] > L[1] - 4)
        pg.close()
    # ---- calon klien (29 Des): yang menunggu balasan di layar pertama, tambah di kanan atas, tindakan jarang dilipat ----
    TABEL['calon_klien'] = [{"id":"c1","nama":"Nadia & Rizky","wa":"6281200000001","tanggal_acara":d(60)[:10],"jenis_acara":"pernikahan","tahap":"baru","layanan":["undangan-digital","qr-digicam"],"dibuat":d(-2),"lokasi":"Gedung contoh","jumlah_tamu":300,"sumber":"instagram","pesan":"","ajak_kode":None,"ajak_event":None,"event_id":None,"alasan_batal":None,"penawaran":None},{"id":"c2","nama":"Putri","wa":"6281200000002","tanggal_acara":None,"jenis_acara":"lamaran","tahap":"dibalas","layanan":[],"dibuat":d(-4),"lokasi":"","jumlah_tamu":None,"sumber":"google","pesan":"","ajak_kode":None,"ajak_event":None,"event_id":None,"alasan_batal":None,"penawaran":None}]
    for w, h in ((375, 667), (390, 844), (820, 1180)):
        pg = buka(b, w, h, '#calon'); k = pg.locator('.calon').first
        cek(f'{w}: calon yang menunggu balasan dan tombol balasnya terlihat tanpa gulir', 'Nadia' in k.inner_text() and atas(pg, '.calon .tombol.utama') + 44 <= layar(pg))
        cek(f'{w}: tidak melebar, tidak ada label kosong, tombol minimal 44 px', pg.evaluate("document.documentElement.scrollWidth<=innerWidth&&![...document.querySelectorAll('#v-calon .catatan')].some(e=>/:\\s*$/.test(e.textContent))&&[...document.querySelectorAll('#v-calon :is(button,select,.tombol,summary)')].filter(e=>e.checkVisibility()).every(e=>e.getBoundingClientRect().height>=43.5)"))
        k.locator('summary').click(); cek(f'{w}: tindakan lain: DP, batal, dan sumber tetap ada', k.get_by_role('button', name='DP sudah masuk').is_visible() and k.get_by_label('Alasan batal').is_visible() and k.get_by_label('Sumber klien').is_visible())
        TULIS.clear(); pg.locator('#calon-baru').click(); fokus = pg.evaluate("document.activeElement.name"); pg.fill('#calon-form [name=nama]', 'Maya'); pg.fill('#calon-form [name=wa]', '081234567890'); pg.locator('#calon-form [type=submit]').click(); pg.wait_for_timeout(500)
        t = [json.loads(x[2]) for x in TULIS if x[0] == 'POST' and x[1].startswith('calon_klien')]
        cek(f'{w}: calon baru: kursor langsung di nama, tersimpan sekali, formulir menutup', fokus == 'nama' and len(t) == 1 and t[0]['nama'] == 'Maya' and t[0]['wa'] == '6281234567890' and not pg.locator('#calon-form').is_visible() and pg.locator('#calon-baru').inner_text() == '+ Calon baru' and not pg.err); pg.close()
    TABEL['calon_klien'] = []
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos')
sys.exit(0 if all(hasil) else 1)
