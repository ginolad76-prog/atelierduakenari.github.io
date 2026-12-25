# Uji gabungan remote HP kru + layar proyektor. Server palsu di dalam uji meniru aturan layar.sql (kode kru, versi, undian).
# TIDAK ke database asli. Jalankan: python produk/layar-acara/tes/uji-remote.py http://127.0.0.1:<port> <folder-gambar>
import json, sys, time, uuid
from playwright.sync_api import sync_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
ACARA = {"names": ["Sekar", "Wisnu"], "date": "2027-06-06T09:00:00+08:00", "theme": {}, "paket": {"qr-digicam": {}, "buku-tamu-digital": {}, "kuis-pengantin": {}},
         "rundown": [{"time": "09.00", "title": "Akad nikah"}, {"time": "11.00", "title": "Resepsi"}]}
KRU = 'kru12345'
S = {'keadaan': {}, 'undian': [], 'hadir': ['Pak Joko', 'Bu Sari']}
def baca():
    menang = [u for u in S['undian'] if not u['batal']]
    return {'keadaan': [{'peran': p, 'mode': m, 'versi': v} for p, (m, v) in sorted(S['keadaan'].items())], 'undian': menang[-1] if menang else None}
def server(route):
    r = route.request; u = r.url; b = json.loads(r.post_data or '{}')
    gagal = lambda m: route.fulfill(status=400, json={'message': m})
    if 'get_event' in u: return route.fulfill(json=ACARA)
    if 'layar_baca' in u: return route.fulfill(json=baca())
    if b.get('p_code') != KRU: return gagal('Kode kru salah atau acara belum aktif')
    if 'layar_perintah' in u:
        perans = list(S['keadaan']) or ['utama'] if b['p_peran'] == 'semua' else [b['p_peran']]
        if b['p_peran'] == 'semua' and 'utama' not in perans: perans.append('utama')
        for p in perans:
            m, v = S['keadaan'].get(p, (None, 0)); S['keadaan'][p] = (b['p_mode'], v + 1)
        return route.fulfill(json={**baca(), 'konflik': False})
    if 'undian_tarik' in u:
        sudah = {x['nama'] for x in S['undian']}; sisa = [n for n in S['hadir'] if n not in sudah]
        if not sisa: return gagal('Semua tamu yang hadir sudah pernah menang: undian habis')
        w = {'id': str(uuid.uuid4()), 'nama': sisa[0], 'hadiah': b['p_hadiah'], 'batal': False}; S['undian'].append(w)
        return route.fulfill(json={**w, 'sisa': len(sisa) - 1})
    if 'undian_batal' in u:
        for x in S['undian']:
            if x['id'] == b['p_id']: x['batal'] = True
        return route.fulfill(status=204, body='')
    return route.fulfill(json=[])
hasil = []
def cek(n, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n)
def siapkan(pg):
    pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e)))
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"))
    pg.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    for t in ['qr-digicam', 'buku-tamu-digital', 'kuis-pengantin']: pg.route(f'**/{t}/tv/**', lambda r, t=t: r.fulfill(content_type='text/html', body=f'<p>{t}</p>'))
    pg.route('https://stub.test/**', server)
def teks(pg, sel, isi, s=6):
    for _ in range(int(s / .25)):
        if isi in pg.locator(sel).inner_text(): return True
        time.sleep(.25)
    return False
def mode(pg): return pg.evaluate('document.body.dataset.mode')
def tunggu(pg, m, s=6):
    for _ in range(int(s / .25)):
        if mode(pg) == m: return True
        time.sleep(.25)
    return False

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    layar = b.new_page(viewport={'width': 1280, 'height': 720}); siapkan(layar)
    layar.goto(BASE + '/produk/layar-acara/?e=sekar-wisnu&k=QRDIGI'); layar.wait_for_selector('#memuat', state='hidden')
    hp = b.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True); siapkan(hp)
    hp.goto(BASE + '/produk/layar-acara/remote/?e=sekar-wisnu'); hp.wait_for_selector('#masuk:not([hidden])')
    cek('remote: nama acara tampil', 'Sekar & Wisnu' in hp.locator('#acara').inner_text())
    hp.fill('#kode', 'salah999'); hp.click('#masuk button'); hp.wait_for_selector('#salah:not([hidden])')
    cek('remote: kode salah ditolak dengan pesan jelas', 'Kode kru salah' in hp.locator('#salah').inner_text())
    hp.fill('#kode', KRU); hp.click('#masuk button'); hp.wait_for_selector('#kendali:not([hidden])')
    cek('remote: kode benar membuka kendali', True)
    cek('layar: masuknya remote tidak mengubah layar', tunggu(layar, 'diam', 3))
    hp.get_by_role('button', name='Kuis').click()
    cek('layar mengikuti remote: kuis (<= 6 detik)', tunggu(layar, 'kuis'))
    hp.get_by_role('button', name='Slideshow foto').click()
    cek('layar mengikuti remote: slideshow', tunggu(layar, 'digicam'))
    hp.get_by_role('button', name='Susunan acara').click()
    cek('layar mengikuti remote: susunan acara', tunggu(layar, 'susunan'))
    hp.get_by_role('button', name='Penutup').click()
    cek('layar mengikuti remote: penutup', tunggu(layar, 'penutup') and 'Terima kasih' in layar.locator('#penutup').inner_text())
    hp.click('#tenang')
    cek('layar tenang: kembali ke sambutan', tunggu(layar, 'diam'))
    hp.fill('#hadiah', 'Rice cooker'); hp.click('#undi button')
    cek('undian: layar pindah ke undian', tunggu(layar, 'undian'))
    time.sleep(2.6)
    cek('undian: nama pemenang besar di layar', 'Pak Joko' in layar.locator('#undian-nama').inner_text() and 'Rice cooker' in layar.locator('#undian-hadiah').inner_text())
    layar.screenshot(path=f'{OUT}/undian-1280.png')
    cek('remote: pemenang terakhir tampil', 'Pak Joko' in hp.locator('#p-nama').inner_text())
    hp.on('dialog', lambda d: d.accept()); hp.click('#batal')
    cek('batal: layar kembali ke "Siap diundi"', teks(layar, '#undian-nama', 'Siap diundi'))
    cek('tombol remote tidak tertinggal pudar setelah dipakai', hp.evaluate("document.querySelectorAll('.sibuk').length") == 0)
    hp.fill('#hadiah', 'Kipas'); hp.click('#undi button')
    cek('tarik lagi: pemenang berikutnya bukan yang dibatalkan', teks(layar, '#undian-nama', 'Bu Sari'))
    hp.fill('#hadiah', 'Setrika'); hp.click('#undi button')
    dekat = '''()=>{const t=document.querySelector('#undi button').getBoundingClientRect(),k=[...document.querySelectorAll('#undi [role=status]')].find(e=>e.textContent.includes('habis'));if(!k)return null;const r=k.getBoundingClientRect();return Math.round(r.top-t.bottom)}'''
    for _ in range(24):
        jarak = hp.evaluate(dekat)
        if jarak is not None: break
        time.sleep(.25)
    cek(f'undian habis: pesan tepat di bawah tombol Tarik pemenang ({jarak} px)', jarak is not None and 0 <= jarak <= 40)
    cek('undian habis: pesan terlihat utuh tanpa menggulir', hp.evaluate("()=>{const r=document.querySelector('#undi-kabar').getBoundingClientRect();return r.height>0&&r.top>=0&&r.bottom<=innerHeight}"))
    pendek = hp.evaluate("[...document.querySelectorAll('button,input')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height<44).map(e=>e.textContent.trim().slice(0,20)||e.id)")
    cek(f'remote: tombol >= 44px {pendek}', not pendek)
    cek('remote: tanpa geser samping', hp.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    kecil = hp.evaluate("[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType==3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<14).map(e=>e.textContent.trim().slice(0,20))")
    cek(f'remote: teks >= 14px {kecil}', not kecil)
    hp.screenshot(path=f'{OUT}/remote-390.png', full_page=True)
    cek(f'tanpa error JS {layar.err[:1]} {hp.err[:1]}', not layar.err and not hp.err)
    b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL')
sys.exit(0 if all(hasil) else 1)  # tanpa ini GitHub mengira lulus walau ada yang gagal
