# Uji tab "Buku Tamu" di dasbor (sakelar, ubah, hapus, kembalikan, tempel Excel, foto) dan layar tamu saat sakelar mati.
# Server tiruan: TIDAK ke database asli. python produk/pemilik/tes/uji-buku.py http://127.0.0.1:<port> [folder-gambar]
import copy, json, pathlib, re, sys, traceback
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None
LEBAR = [int(x) for x in sys.argv[3:]]
AKAR = pathlib.Path(__file__).resolve().parents[2]
SQL = (AKAR / 'buku-tamu-digital/supabase/guestbook.sql').read_text(encoding='utf8')
PARAM = {m[1]: set(re.findall(r'\b(p_\w+)', m[2])) for m in re.finditer(r'create or replace function public\.(gb_(?:catatan_\w+|tempel|atur))\(([^)]*)\)', SQL)}
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
STUB = "window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"
# Baris sambungan di index.html dan app.js (milik chat UI Website & Dasbor). Sudah terpasang = tidak diubah lagi.
def sambung(nama, s):
    if 'buku-tamu-acara' in s: return s
    def g(a, b):
        nonlocal s
        assert a in s, a; s = s.replace(a, b, 1)
    if nama == 'index.html':
        g('      <a role="tab" id="t-uang"', '      <a role="tab" id="t-buku" aria-controls="buku-tamu-acara" aria-selected="false">Buku Tamu</a>\n      <a role="tab" id="t-uang"')
        g('    <section id="isi-undangan"', '    <section id="buku-tamu-acara" role="tabpanel" aria-labelledby="t-buku" hidden></section>\n    <section id="isi-undangan"')
        g('<link rel="stylesheet" href="../bersama/sentuh.css">', '<link rel="stylesheet" href="buku.css?v=1">\n<link rel="stylesheet" href="../bersama/sentuh.css">')
        g('<script src="kru.js', '<script src="buku.js?v=1"></script>\n<script src="kru.js')
    else:
        g("if (['pantau', 'tamu', ", "if (['pantau', 'tamu', 'buku', "); g("['tamu', '#tamu-undangan'], ", "['tamu', '#tamu-undangan'], ['buku', '#buku-tamu-acara'], ")
        g("tamu: 'Tamu', isi:", "tamu: 'Tamu', buku: 'Buku Tamu', isi:"); g("for (const t of ['pantau', 'tamu', ", "for (const t of ['pantau', 'tamu', 'buku', ")
        g("    if (id === 'kru' && sedang)", "    if (id === 'buku' && sedang) window.DK_BUKU?.muat(sedang);\n    if (id === 'kru' && sedang)")
    return s
def acara(**gb): return {'id': 'e1', 'slug': 'rina-budi', 'style': 'gebyok-asri', 'status': 'live', 'created_at': '2026-12-01', 'config': {'names': ['Rina', 'Budi'], 'date': '2027-06-06T10:00:00+08:00', 'city': 'Samarinda', 'label': 'Pernikahan', 'guestbook': {'catat_nominal': True, **gb}, 'paket': {'buku-tamu-digital': {'pilihan': 'meja-tamu', 'tambahan': ['kapsul']}}}}
JAHAT = '<img src=x onerror=window.jahat=1>'
def data():
    c = lambda i, nama, g=None, **k: {'id': f'c{i}', 'event_id': 'e1', 'guest_id': g and f'g{i}', 'guests': g and {'name': g}, 'nama': None if g else nama, 'asal': None if g else 'teman', 'pax': 2, 'pihak': 'pria', 'at': '2027-06-06T03:00:00Z', **k}
    h = lambda i, ci, **k: {'id': f'h{i}', 'event_id': 'e1', 'checkin_id': f'c{ci}', 'jenis': 'amplop', 'nominal': 200000, 'nomor': f'A-{i}', 'catatan': None, 'r2_key': None, 'created_at': '2027-06-06T03:01:00Z', **k}
    return {'guestbook_checkins': [c(1, None, 'Tante Rina'), c(2, 'Pak Budi Santoso'), c(3, JAHAT), c(4, 'Keluarga Besar Haji Muhammad Syarifuddin Rahmatullah bin Abdurrahman')] + [c(i, f'Tamu {i}') for i in range(5, 75)],
            'guestbook_gifts': [h(1, 1), h(2, 1, jenis='kado', nominal=None, catatan='Panci'), h(3, 2)], 'guests': [{'id': 'g1', 'name': 'Tante Rina'}, {'id': 'g9', 'name': 'Om Joko'}],
            'guestbook_entries': [{'id': 'p1', 'guest': 'Sari', 'kind': 'polaroid', 'r2_key': 'k1', 'hidden': False, 'created_at': '2027-06-06T03:00:00Z'}], 'riwayat': [], 'ev': acara(), 'cara': 'ok', 'panggil': []}
def server(db):
    def f(r):
        q = r.request; u = q.url; fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
        jawab = lambda isi, s=200: r.fulfill(status=s, json=isi, headers=H)
        if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
        if 'r2-sign' in u: return jawab({'urls': {}})
        if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
        t = u.split('/rest/v1/')[-1].split('?')[0]
        if fn in PARAM:
            p = json.loads(q.post_data); assert set(p) == PARAM[fn], (fn, p, PARAM[fn])
            if fn == 'gb_catatan_daftar' and db.pop('muatputus', 0): return r.abort()
            if fn == 'gb_catatan_daftar': return jawab(db['riwayat'][::-1]) if db['cara'] != 'belum' else jawab({'message': 'Could not find the function kenari.gb_catatan_daftar(p_event) in the schema cache'}, 404)
            db['panggil'].append((fn, p))
            if db['cara'] == 'putus': return r.abort()
            if db['cara'] == 'tolak': return jawab({'message': db['pesan']}, 400)
            C, G = db['guestbook_checkins'], db['guestbook_gifts']; cat = lambda **k: db['riwayat'].append({'id': len(db['riwayat']) + 1, 'dibuat': '2027-06-06T04:00:00Z', 'dikembalikan': None, 'sebelum': None, 'sesudah': None, **k}) or len(db['riwayat'])
            if fn == 'gb_atur':
                gb = db['ev']['config']['guestbook']; m = {**gb.get('mati', {}), **p['p_ubah'].get('mati', {})}; lama = gb.get('teks', {}); gb.update(p['p_ubah']); gb['mati'] = m
                if 'teks' in p['p_ubah']: gb['teks_lama'] = lama
                return jawab(gb)
            if fn == 'gb_catatan_ubah':
                x = next(x for x in C + G if x['id'] == p['p_id']); assert all(x[k] == v for k, v in p['p_lama'].items()); x.update(p['p_isi']); cat(aksi='ubah', jenis=p['p_jenis'], nama='Pak Budi', sebelum=p['p_lama'], sesudah=p['p_isi']); return r.fulfill(status=204, headers=H)
            if fn == 'gb_catatan_hapus':
                x = next(x for x in C + G if x['id'] == p['p_id']); ikut = [h for h in G if h['checkin_id'] == x['id']] if x in C else [x]
                if x in C: C.remove(x)
                for h in ikut: G.remove(h)
                return jawab(cat(aksi='hapus', jenis=p['p_jenis'], nama='Tante Rina', sebelum={'hadir': x if p['p_jenis'] == 'hadir' else None, 'hadiah': ikut}))
            if fn == 'gb_catatan_kembalikan':
                x = db['riwayat'][p['p_id'] - 1]; x['dikembalikan'] = 'x'
                if x['aksi'] == 'hapus': G.extend(x['sebelum']['hadiah']); C.insert(0, x['sebelum']['hadir']) if x['sebelum']['hadir'] else None
                return r.fulfill(status=204, headers=H)
            B = p['p_baris']; cat(aksi='tempel', jenis='hadir', sesudah={'hadir': [b['id'] for b in B], 'hadiah': [b['hadiah']['id'] for b in B if 'hadiah' in b]}); return jawab({'tamu': len(B), 'hadiah': len([b for b in B if 'hadiah' in b])})
        if fn: return jawab({'is_pemilik': True, 'peran_saya': 'pemilik', 'staf_daftar': []}.get(fn))
        if q.method == 'PATCH':
            db['panggil'].append((t, json.loads(q.post_data))); x = db[t][0]; x.update(json.loads(q.post_data)); return jawab([x])
        if t == 'events': return jawab([db['ev']])
        off = int((re.search(r'offset=(\d+)', u) or [0, 0])[1]); return jawab(db.get(t, [])[off:off + 1000])
    return f
def jalan(lebar):
    hasil = []; cek = lambda n, ok, info='': hasil.append((bool(ok), f'{lebar}: {n}' + ('' if ok else f'  ({info})')))
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome'); db = data(); errs = []
        c = b.new_context(viewport={'width': lebar, 'height': 850}, reduced_motion='reduce', device_scale_factor=2 if lebar == 393 else 1)
        c.add_init_script("localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript'))
        c.route(re.compile(r'/pemilik/(#.*)?$'), lambda r: r.fulfill(body=sambung('index.html', (AKAR / 'pemilik/index.html').read_text(encoding='utf8')), content_type='text/html'))
        c.route(re.compile(r'/pemilik/app\.js'), lambda r: r.fulfill(body=sambung('app.js', (AKAR / 'pemilik/app.js').read_text(encoding='utf8')), content_type='text/javascript'))
        c.route('https://stub.test/**', server(db)); c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        pg = c.new_page(); pg.set_default_timeout(8000); pg.on('pageerror', lambda e: errs.append(str(e)))
        foto = lambda n, l=None: OUT and (l or pg).screenshot(path=f'{OUT}/buku-{lebar}-{n}.png')
        def tunggu(sel, t): # gagal = sebutkan apa yang sebenarnya tampil
            try: pg.wait_for_function('([s, t]) => document.querySelector(s)?.textContent.includes(t)', arg=[sel, t])
            except Exception: raise AssertionError(f'menunggu "{t}" di {sel}; status: {pg.locator("#buku-tamu-acara [role=status]").all_text_contents()}; terakhir: {db["panggil"][-1:]}; galat: {errs}')
        kabar = lambda t: tunggu('#buku-kabar', t)
        pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/buku'); pg.locator('#buku-daftar > li').first.wait_for(); L = pg.locator('#buku-daftar > li')
        cek('10 dari 74 tamu tampil, sisanya lewat tombol', L.count() == 10 and pg.locator('#buku-lagi button').inner_text() == 'Tampilkan 10 lagi'); foto('sakelar')
        cek('tidak melebar, semua tombol >= 44 px', pg.evaluate('document.documentElement.scrollWidth <= innerWidth') and pg.evaluate('[...document.querySelectorAll("#buku-tamu-acara :is(button, select, .buku-sakelar)")].every((e) => !e.offsetHeight || e.offsetHeight >= 44)'))
        # sakelar
        s = lambda n: pg.locator('.buku-sakelar', has_text=n).locator('input')
        cek('fitur di luar paket tidak bisa dinyalakan', s('Polaroid').is_disabled() and 'Tidak ada di paket' in pg.locator('.buku-sakelar', has_text='Polaroid').inner_text())
        s('Layar TV').click(); tunggu('#buku-sakelar > p', 'dimatikan')
        cek('sakelar TV terkirim dan teksnya berganti', db['ev']['config']['guestbook']['mati'] == {'tv': True} and not s('Layar TV').is_checked() and 'hanya menampilkan nama' in pg.locator('.buku-sakelar', has_text='Layar TV').inner_text())
        cek('sambutan TV: tidak bisa dinyalakan tanpa tambahan check-in', s('Sambutan tamu di TV').is_disabled())
        db['ev']['config']['paket']['buku-tamu-digital']['tambahan'].append('checkin'); pg.reload(); pg.locator('.buku-sakelar').first.wait_for()
        cek('sambutan TV: menyala dari awal', s('Sambutan tamu di TV').is_checked()); s('Sambutan tamu di TV').click(); tunggu('#buku-sakelar > p', 'dimatikan')
        cek('sambutan TV: sakelar terkirim, sakelar lain tetap', db['ev']['config']['guestbook']['mati'] == {'tv': True, 'sambutan': True}, db['ev']['config']['guestbook']); foto('sambutan', pg.locator('#buku-sakelar'))
        db['cara'] = 'putus'; s('Ucapan tamu').click(); tunggu('#buku-sakelar > p', 'Belum berubah'); cek('sinyal putus: sakelar kembali ke posisi lama', s('Ucapan tamu').is_checked()); db['cara'] = 'ok'
        # teks layar tamu
        pg.locator('#buku-teks summary').click(); X = pg.locator('#buku-teks'); gb = db['ev']['config']['guestbook']; simpan = X.get_by_role('button', name='Simpan tulisan'); balik = X.get_by_role('button', name='Kembalikan tulisan sebelumnya')
        cek('teks: tulisan bawaan terlihat, tombol kembalikan belum ada', X.get_by_label('Tombol kirim').get_attribute('placeholder') == 'Kirim ucapan' and not balik.is_visible())
        X.get_by_label('Judul di TV').fill(' Doa untuk '); simpan.click(); tunggu('#buku-teks [role=status]', 'tersimpan'); cek('teks: hanya yang diisi terkirim', gb['teks'] == {'tv': 'Doa untuk'}, gb['teks'])
        aneh = 'Do\'a & "restu" 💐'; pg.wait_for_timeout(450); X.get_by_label('Judul di TV').fill(aneh); simpan.click(); tunggu('#buku-teks [role=status]', 'tersimpan'); pg.wait_for_timeout(200); cek('teks: petik, apostrof, dan emoji utuh di isian', gb['teks'] == {'tv': aneh} and X.get_by_label('Judul di TV').input_value() == aneh, gb['teks'])
        pg.wait_for_timeout(450); X.get_by_label('Judul di TV').fill('Doa untuk'); simpan.click(); pg.wait_for_timeout(600)
        X.get_by_label('Judul di TV').fill('<b>'); simpan.click(); tunggu('#buku-teks [role=status]', 'tidak boleh'); cek('teks: tanda < ditolak, tidak terkirim', gb['teks'] == {'tv': 'Doa untuk'})
        pg.wait_for_timeout(450); db['cara'] = 'putus'; X.get_by_label('Judul di TV').fill('Kabar untuk'); simpan.click(); tunggu('#buku-teks [role=status]', 'Belum tersimpan'); cek('teks: sinyal putus, isian tetap', X.get_by_label('Judul di TV').input_value() == 'Kabar untuk'); db['cara'] = 'ok'
        pg.wait_for_timeout(450); simpan.click(); tunggu('#buku-teks [role=status]', 'tersimpan'); foto('teks', X); balik.click(); tunggu('#buku-teks [role=status]', 'dikembalikan'); cek('teks: kembali ke tulisan sebelumnya', gb['teks'] == {'tv': 'Doa untuk'} and X.get_by_label('Judul di TV').input_value() == 'Doa untuk', gb['teks'])
        # ubah
        pg.fill('#buku-cari', 'budi'); cek('cari nama', L.count() == 1); t = L.first; t.get_by_role('button', name='Ubah Pak Budi Santoso').click(); foto('ubah')
        t.get_by_label('Jumlah orang').fill('4'); t.get_by_role('button', name='Simpan').click(); kabar('tersimpan')
        cek('hanya kolom yang berubah dikirim, dengan isi lamanya', db['panggil'][-1] == ('gb_catatan_ubah', {'p_jenis': 'hadir', 'p_id': 'c2', 'p_lama': {'pax': 2}, 'p_isi': {'pax': 4}}), db['panggil'][-1])
        t.get_by_role('button', name='Ubah amplop').click(); t.get_by_label('Isi amplop').fill('abc'); t.get_by_role('button', name='Simpan').click(); cek('nominal bukan angka ditolak di layar', 'ditulis dengan angka' in t.inner_text())
        t.get_by_label('Isi amplop').fill('Rp 250.000'); t.get_by_label('Hadiah dari').select_option('c1'); pg.wait_for_timeout(450); db.update(cara='tolak', pesan='Catatan ini baru diubah dari HP lain. Muat ulang dulu.'); t.get_by_role('button', name='Simpan').click()
        tunggu('.buku-form [role=status]', 'HP lain'); cek('ditolak server: isian tidak hilang', t.get_by_label('Isi amplop').input_value() == 'Rp 250.000')
        pg.wait_for_timeout(450)   # sentuh.js mengabaikan ketukan kedua di tombol kirim yang sama dalam 0,4 detik
        db['cara'] = 'ok'; t.get_by_role('button', name='Simpan').click(); pg.locator('.buku-form').wait_for(state='detached'); cek('hadiah pindah tamu', db['panggil'][-1][1]['p_isi'] == {'nominal': 250000, 'checkin_id': 'c1'}, db['panggil'][-1])
        # hapus lalu kembalikan
        pg.fill('#buku-cari', 'tante'); L.first.get_by_role('button', name='Hapus Tante Rina').click(); kabar('Tante Rina dan 3 hadiahnya dihapus'); foto('hapus')
        cek('hilang dari daftar', 'Tidak ada nama' in L.first.inner_text()); pg.locator('#buku-kabar button').click(); kabar('Sudah dikembalikan'); cek('kembali lengkap', L.first.locator('.buku-hadiah li').count() == 3)
        db['muatputus'] = 1; L.first.get_by_role('button', name='Hapus kado').click(); kabar('dihapus. Daftar di bawah belum diperbarui'); cek('sinyal putus sesudah berhasil: tidak disebut gagal', not pg.locator('#buku-kabar button').count())
        pg.get_by_role('button', name='Muat ulang').last.click(); kabar('sudah dimuat'); cek('daftar benar sesudah muat ulang', L.first.locator('.buku-hadiah li').count() == 2)
        pg.locator('#buku-riwayat summary').click(); cek('riwayat menyebut isinya', 'Tante Rina dihapus bersama 3 hadiah' in pg.locator('#buku-riwayat').inner_text() and 'jumlah orang: 2 menjadi 4' in pg.locator('#buku-riwayat').inner_text())
        # tempel
        pg.locator('#buku-kertas summary').click(); isi = pg.locator('#buku-tempel')
        isi.fill('Nama\tOrang\tHadiah\tNominal\tCatatan\nOm Joko\t3\tAmplop\t100.000,00\t\nBu Sri\t\tKado\t\tPanci\nTante Rina\t1\tAmplop\t150rb\t\nPak Budi Santoso\t2\t\t\t\nBu Sri\t1\t\t\t\nTamu 7x\tlima\t\t\t\n' + JAHAT + '\t1\t\t\t'); pg.reload(); pg.locator('#buku-kertas summary').click()
        cek('draf tempelan tetap ada sesudah dimuat ulang', 'Om Joko' in isi.input_value()); pg.get_by_role('button', name='Periksa dulu').click(); R = pg.locator('.buku-periksa li'); foto('tempel', pg.locator('#buku-kertas'))
        cek('nama ganda dan isi rusak tidak ikut tercentang', [R.nth(i).locator('input').is_checked() for i in range(7)] == [True, True, True, False, False, False, False], R.all_inner_texts())
        pg.get_by_role('button', name='Simpan 3 baris').click(); kabar('3 tamu dan 3 hadiah'); B = db['panggil'][-1][1]['p_baris']
        cek('isi tempelan benar', [(x.get('guest_id'), x.get('nama'), x['pax'], x['hadiah']['jenis'], x['hadiah'].get('nominal')) for x in B] == [('g9', None, 3, 'amplop', 100000), (None, 'Bu Sri', 1, 'kado', None), ('g1', None, 1, 'amplop', 150000)], B)
        cek('angka uang', pg.evaluate("['Rp 100.000','1,5 jt','150rb','100.000,00','1.500 rb','50000','lima','1.250.000'].map(DK_BUKU.uang)") == [100000, 1500000, 150000, 100000, 1500000, 50000, None, 1250000])
        # foto
        pg.locator('#buku-foto summary').click(); pg.get_by_role('button', name='Sembunyikan foto Sari').click(); pg.get_by_role('button', name='Tampilkan lagi foto Sari').wait_for(); cek('foto disembunyikan', db['panggil'][-1] == ('guestbook_entries', {'hidden': True}))
        cek('teks tamu tidak berjalan sebagai kode, tanpa galat', not pg.evaluate('window.jahat') and not errs, errs); cek('tetap tidak melebar', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        if OUT: pg.screenshot(path=f'{OUT}/buku-{lebar}-penuh.png', full_page=True)
        db['cara'] = 'belum'; pg.reload(); pg.locator('#buku-tamu-acara [role=alert]').wait_for(); cek('SQL belum dipasang = pesan jelas', 'belum dipasang' in pg.locator('#buku-tamu-acara').inner_text())
        b.close()
    return hasil
def tamu(_):
    hasil = []; cek = lambda n, ok, info='': hasil.append((bool(ok), f'tamu: {n}' + ('' if ok else f'  ({info})')))
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome'); mati = {}; teks = {}; bhs = {}; feed = {'mati': False}; errs = []
        c = b.new_context(viewport={'width': 1280, 'height': 720}, reduced_motion='reduce', service_workers='block')
        def srv(r):
            q = r.request; fn = q.url.split('/rpc/')[-1]
            if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
            ev = {**acara(mati=mati, teks=teks, **bhs)['config'], 'style': 'gebyok-asri', 'guest_max': 10}; ev['paket'] = {'buku-tamu-digital': {'pilihan': paketnya[0], 'tambahan': ['kapsul', 'checkin']}}
            if fn == 'submit_wish': return r.fulfill(status=400, json={'message': 'Fitur ini sedang dimatikan pemilik acara'}, headers=H)
            return r.fulfill(json={'get_event': ev, 'gb_tv_feed': {'now': '2027-06-06T03:00:00Z', 'items': [], 'hidden': [], 'arrivals': [], 'hadir': 0, **({'mati': True} if feed['mati'] else {})}, 'gb_meja_info': {'pos': 'A', 'mode': 'santai', 'nomor': 0}}.get(fn), headers=H)
        paketnya = ['meja-tamu']; c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body=STUB, content_type='text/javascript')); c.route('https://stub.test/**', srv)
        def buka(h, q=''):
            pg = c.new_page(); pg.set_default_timeout(20000); pg.on('pageerror', lambda e: errs.append(f'{h}: {e}')); pg.goto(f'{BASE}/produk/buku-tamu-digital/{h}/?e=rina-budi{q}'); pg.wait_for_function('document.querySelector("#loading")?.hidden !== false'); return pg
        pg = buka('tulis'); pg.fill('#name', 'Ani'); pg.fill('#text', 'Selamat ya'); pg.click('#send'); pg.wait_for_function('document.querySelector("#err").textContent.includes("sedang ditutup")'); cek('ditutup saat menulis: tulisan tidak hilang', pg.input_value('#text') == 'Selamat ya')
        for h in ('tulis', 'kapsul'):   # tautan terpotong (tanpa ?e=): pesan jelas, bukan halaman kosong
            pg = c.new_page(); pg.goto(f'{BASE}/produk/buku-tamu-digital/{h}/'); pg.wait_for_timeout(1200); cek(f'{h} tanpa kode acara: ada pesan', len(pg.locator('#failed').inner_text().strip()) > 10); pg.close()
        teks.update(ajakan='W' * 40 + ' ' + 'm' * 49, kirim='Kirim doa ' + 'W' * 14, terima='Makasih ' + 'W' * 20, terbang='Doa kalian ' + 'm' * 49, tv='W' * 30, tv_qr=JAHAT[:32])
        pg = buka('tulis'); pg.set_viewport_size({'width': 360, 'height': 740}); cek('teks pemilik tampil, juga sepanjang batasnya', pg.locator('#lead').inner_text() == teks['ajakan'] and pg.locator('#send').inner_text() == teks['kirim'] and pg.evaluate('document.documentElement.scrollWidth <= innerWidth')); pg.evaluate("document.querySelector('#send').scrollIntoView()"); OUT and pg.screenshot(path=f'{OUT}/buku-teks-tulis.png', full_page=True)
        pg = buka('tv', '&sim=0'); pg.click('#go'); pg.wait_for_timeout(1200); cek('TV: teks pemilik, tidak berjalan sebagai kode, tidak keluar layar', pg.locator('.tv-kicker').text_content() == teks['tv'] and any(teks['tv_qr'] == t for t in pg.locator('[data-t]').all_text_contents()) and not pg.evaluate('window.jahat') and pg.evaluate('document.documentElement.scrollWidth <= innerWidth')); OUT and pg.screenshot(path=f'{OUT}/buku-teks-tv.png')
        pg.set_viewport_size({'width': 1080, 'height': 1920}); pg.wait_for_timeout(500)
        cek('TV tegak: teks terpanjang di dalam layar, tidak menutupi QR', pg.evaluate('''() => { const k = document.querySelector('.tv-kicker').getBoundingClientRect(), n = document.querySelector('.tv-names').getBoundingClientRect(), q = document.querySelector('#qr').getBoundingClientRect(), t = document.querySelector('#qr > p').getBoundingClientRect(), c = document.querySelector('#qr .tv-perangko').getBoundingClientRect();
          return k.left >= 0 && k.right <= innerWidth && k.bottom <= n.top + 4 && q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && (t.left >= c.right || t.top >= c.bottom) && t.right <= q.right + 1 }''')); OUT and pg.screenshot(path=f'{OUT}/buku-teks-tv-tegak.png')
        pg = buka('tulis'); pg.set_viewport_size({'width': 360, 'height': 740}); pg.evaluate("() => { document.querySelector('#done').hidden = false; document.querySelector('#done-msg').textContent = BT.T('Ucapan sedang terbang ke layar.'); const a = [...document.querySelectorAll('body *')].map(e => [e, parseFloat(getComputedStyle(e).fontSize)]); for (const [e, f] of a) e.style.fontSize = f * 1.3 + 'px'; }")
        cek('HP 360 huruf 130%: semua teks terpanjang muat', pg.evaluate('''() => document.documentElement.scrollWidth <= innerWidth && ['#lead', '#send', '#done-title', '#done-msg'].every(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 2 })''')); OUT and pg.screenshot(path=f'{OUT}/buku-teks-130.png', full_page=True)
        aneh = {'ajakan': 'Do\'a "manis" & restu 💐', 'kirim': "Kirim do'a 💌", 'terima': '"Makasih" & peluk 🤍', 'tv': 'Do\'a & "restu" untuk'}; teks.clear(); teks.update(aneh); pg = buka('tulis')
        cek('petik, apostrof, & dan emoji tampil apa adanya', pg.locator('#lead').inner_text() == aneh['ajakan'] and pg.locator('#send').text_content() == aneh['kirim'] and pg.locator('#done-title').text_content() == aneh['terima'])
        bhs['bahasa'] = 'en'; pg = buka('tulis'); cek('halaman Inggris tidak memakai teks pemilik', pg.locator('#send').inner_text() == 'Send wish'); bhs.clear(); teks.clear(); pg.evaluate('localStorage.clear()')
        mati['ucapan'] = True; pg = buka('tulis'); cek('ucapan mati: hanya kapsul', not pg.locator('.seg-tabs').is_visible() and 'kapsul' in pg.locator('#send').inner_text())
        mati['kapsul'] = True; pg = buka('tulis'); cek('dua-duanya mati: layar tenang', 'Ucapan sedang ditutup' in pg.locator('#failed').inner_text() and not pg.locator('#main').is_visible()); OUT and pg.screenshot(path=f'{OUT}/buku-tamu-tutup.png')
        mati['tamu'] = True; pg = buka('checkin', '&d=x'); cek('check-in mati', 'Check-in sedang ditutup' in pg.locator('#failed').inner_text())
        mati['hadiah'] = True; pg = buka('meja', '&d=x'); cek('hadiah mati: bagian hadiah tidak ada di meja', pg.evaluate('document.querySelector(".mj-hadiah").hidden'))
        paketnya[0] = 'polaroid'; mati['foto'] = True
        for h in ('polaroid', 'gambar'): pg = buka(h, '&d=x'); cek(f'{h} mati', 'Sedang ditutup' in pg.locator('#failed').inner_text())
        feed['mati'] = True; pg = buka('tv', '&auto=1'); pg.locator('#istirahat').wait_for(); cek('TV mati: hanya nama pengantin', pg.locator('#istirahat').inner_text().strip() == 'Rina & Budi'); OUT and pg.screenshot(path=f'{OUT}/buku-tv-mati.png')
        feed['mati'] = False; pg.locator('#istirahat').wait_for(state='hidden', timeout=20000); cek('TV menyala lagi sendiri', True); cek('tanpa galat', not errs, errs); b.close()
    return hasil
def aman(f, x):
    try: return f(x)
    except Exception as e: return [(False, f"{f.__name__} {x}: berhenti di baris {next((t.lineno for t in reversed(traceback.extract_tb(e.__traceback__)) if t.filename == __file__), 0)}: {e}")]
with ThreadPoolExecutor(4) as ex: semua = [x for r in [ex.submit(aman, jalan, w) for w in (LEBAR or (320, 393, 1200))] + [ex.submit(aman, tamu, 0)] for x in r.result()]
for ok, n in semua: print(('LOLOS ' if ok else 'GAGAL ') + n)
print('SEMUA LOLOS' if all(o for o, _ in semua) else 'ADA YANG GAGAL', len(semua)); sys.exit(0 if all(o for o, _ in semua) else 1)
