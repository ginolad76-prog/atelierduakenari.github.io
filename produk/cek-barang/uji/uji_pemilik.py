"""Uji layar pemilik tahap 2 (urutan, pindah, satuan, riwayat) di server tiruan, tidak menyentuh database asli.
python uji_pemilik.py koi|kenari <akar-repo> <folder-gambar>"""
import base64, json, os, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright

mode, akar, out = sys.argv[1:4]
port = {'koi': 18931, 'kenari': 18941}[mode]
asal = f'http://127.0.0.1:{port}'
dasar = asal + ('/kasir' if mode == 'koi' else '/produk') + '/cek-barang/'
os.makedirs(out, exist_ok=True)
galat = []


def cek(nama, ya):
    print('OK   ' if ya else 'GAGAL', nama)
    if not ya: galat.append(nama)


def token(peran):
    b = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
    return b({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b({'peran': peran, 'aal': 'aal2', 'sub': '11111111-1111-4111-8111-111111111111', 'exp': int(time.time()) + 36000}) + '.c2ln'


def sesi(peran):
    ex = int(time.time()) + 36000
    return json.dumps({'access_token': token(peran), 'refresh_token': 'x', 'expires_at': ex, 'expires_in': 36000, 'token_type': 'bearer', 'user': {'id': 'p'}})


data = lambda: json.load(urllib.request.urlopen(asal + '/__data'))
srv = subprocess.Popen(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'server.mjs'), mode, str(port), akar], stdout=subprocess.DEVNULL)
try:
    time.sleep(1.5)
    with sync_playwright() as p:
        br = p.chromium.launch(channel='chrome')
        cx = br.new_context(viewport={'width': 393, 'height': 852}, device_scale_factor=2, color_scheme='dark', is_mobile=True, has_touch=True, service_workers='block', reduced_motion='reduce')
        cx.set_default_timeout(20000)
        cx.route('**/kenari-cek-barang/**', lambda r: r.continue_(url=r.request.url.replace('/kenari-cek-barang', '/cek-barang')))
        cx.route('**/kenari-cek-barang', lambda r: r.continue_(url=r.request.url.replace('/kenari-cek-barang', '/cek-barang')))
        pg = cx.new_page(); err = []; pg.on('pageerror', lambda e: err.append(str(e)))
        pg.goto(dasar)
        pg.evaluate("([k,p,t,m])=>{ if(m==='koi'){localStorage.setItem('kasir-auth',k);localStorage.setItem('kolamkoi-admin-auth',p)} else sessionStorage.setItem('dk-owner',t) }", [sesi('kasir'), sesi('pemilik'), token('pemilik'), mode])

        def foto(n):
            for tema in ('dark', 'light'):
                pg.emulate_media(color_scheme=tema, reduced_motion='reduce'); pg.wait_for_timeout(350); pg.screenshot(path=f'{out}/{mode}-{n}-{tema}.png', full_page=True)
            for w in (320,):
                pg.set_viewport_size({'width': w, 'height': 640}); cek(f'{n} {w}px tanpa geser samping', pg.evaluate('document.documentElement.scrollWidth<=innerWidth'))
            pg.set_viewport_size({'width': 393, 'height': 852})

        buka = lambda h: (pg.goto(dasar + f'pemilik.html?x={time.time()}#{h}'), pg.wait_for_selector('#isi h1'))
        kabar = lambda t: pg.wait_for_selector(f'#kabar:has-text("{t}")')
        buka('riwayat'); cek('riwayat kosong punya penjelasan', pg.is_visible('text=Belum ada ubahan')); foto('riwayat-kosong')

        # urutan tas
        buka('atur'); awal = pg.eval_on_selector_all('.kartu-tas .tas-nama', 'e=>e.map(x=>x.textContent)')
        pg.click('text=Ubah urutan'); pg.click('.daftar-urut li:nth-child(1) button[aria-label^=Turunkan]'); pg.click('.daftar-urut li:nth-child(2) button[aria-label^=Turunkan]'); kabar('Urutan tersimpan'); foto('urutan')
        pg.click('text=Ubah urutan'); pg.wait_for_function("n=>document.querySelectorAll('.tas-nama')[2]?.textContent===n", arg=awal[0])
        cek('dua geseran cepat tersimpan', [t['nama'] for t in sorted(data()['tas'], key=lambda t: t['urut'])] == [awal[1], awal[2], awal[0]])

        # satuan, salah nama, pindah
        pg.click('.kartu-tas >> nth=2'); pg.wait_for_selector('.atur-barang')
        nama = pg.inner_text('.atur-nama >> nth=0').split('\n')[0]
        b = pg.locator('.atur-barang').first; b.locator('summary').click()
        b.get_by_label('Satuan').fill('pcs'); b.get_by_label('Nama barang').fill('Salah ketik'); b.get_by_text('Simpan', exact=True).click(); kabar('Tersimpan')
        cek('kepala baris ikut satuan', 'pcs' in pg.inner_text('.atur-jumlah >> nth=0')); foto('barang')
        b.get_by_label('Ada di tas').select_option(label=awal[1]); b.get_by_text('Simpan', exact=True).click(); kabar('Dipindah ke')
        pg.wait_for_function("()=>![...document.querySelectorAll('.atur-nama')].some(x=>x.textContent.startsWith('Salah ketik'))"); cek('barang pindah', True)

        # diubah lagi sesudahnya: layar bilang dulu apa yang akan ditimpa
        x = next(y for y in data()['barang'] if y['nama'] == 'Salah ketik')
        urllib.request.urlopen(urllib.request.Request(f"{asal}/rest/v1/cb_barang?id=eq.{x['id']}", json.dumps({'nama': 'Nama ketiga'}).encode(), {'Authorization': 'Bearer ' + token('pemilik')}, method='PATCH'))

        # riwayat + kembalikan
        buka('riwayat'); pg.wait_for_selector('.ubahan'); foto('riwayat')
        lama = pg.locator('li', has_text='menjadi Salah ketik'); cek('peringatan sebelum menimpa', f'Nama sekarang Nama ketiga. Kalau dikembalikan, jadi {nama}.' in lama.inner_text())
        lama.get_by_role('button').click(); kabar('Sudah dikembalikan')
        pg.wait_for_selector('text=Isinya sudah kembali'); x = next(y for y in data()['barang'] if y['nama'] == nama)
        cek('nama kembali, pindahnya tetap', next(t for t in data()['tas'] if t['id'] == x['tas_id'])['nama'] == awal[1]); foto('riwayat-kembali')
        buka('jadwal'); cek('jadwal bisa diurutkan', pg.is_visible('text=Ubah urutan')); foto('jadwal')

        # sakelar: matikan, kru melihat tulisannya, lalu Kembalikan dari Riwayat
        s = pg.locator('form', has_text='Cek Barang dipakai'); s.get_by_label('Cek Barang dipakai').uncheck(); s.get_by_label('Tulisan untuk kru').fill('Libur dulu ya'); s.get_by_text('Simpan', exact=True).click(); kabar('Cek Barang dimatikan')
        buka('ringkas'); cek('ringkasan bilang dimatikan', pg.is_visible('text=Cek Barang sedang dimatikan')); foto('ringkas-mati')
        if mode == 'kenari': pg.evaluate("()=>{sessionStorage.removeItem('dk-owner');localStorage.setItem('cb-kode',JSON.stringify('contoh12'))}")
        pg.goto(dasar + '?m=1'); pg.wait_for_selector('text=Libur dulu ya'); cek('kru tidak melihat daftar tas', pg.locator('.kartu-tas').count() == 0); foto('kru-mati')
        if mode == 'kenari': pg.evaluate("t=>sessionStorage.setItem('dk-owner',t)", token('pemilik'))
        buka('riwayat'); pg.click('li:has-text("Libur dulu ya") button'); kabar('Sudah dikembalikan'); cek('menyala lagi', data()['setelan'][0]['nyala'])

        # sinyal putus: tidak pura-pura tersimpan
        buka('riwayat'); n = len(data()['riwayat'])
        off = lambda v: urllib.request.urlopen(urllib.request.Request(asal + '/__offline', json.dumps({'on': v}).encode()))
        off(True); pg.click('.kartu-cek button >> nth=0'); kabar('Sinyal lemah'); off(False)
        cek('tombol hidup lagi, tidak ada yang berubah', pg.is_enabled('.kartu-cek button >> nth=0') and len(data()['riwayat']) == n)

        # HP kru melihat satuan
        x['satuan'] = 'pcs'; tk = token('pemilik')
        urllib.request.urlopen(urllib.request.Request(f"{asal}/rest/v1/cb_barang?id=eq.{x['id']}", json.dumps({'satuan': 'pcs'}).encode(), {'Authorization': 'Bearer ' + tk}, method='PATCH'))
        if mode == 'kenari': pg.evaluate("()=>{sessionStorage.removeItem('dk-owner');localStorage.setItem('cb-kode',JSON.stringify('contoh12'))}")
        pg.goto(dasar + '?k=1'); pg.click(f'.kartu-tas:has-text("{awal[1]}")'); pg.wait_for_selector('.barang')
        cek('kru melihat satuan', pg.locator('.barang-nama', has_text='pcs').count() == 1); foto('kru')
        cek(f'tanpa galat JS {err}', not err); br.close()
finally:
    srv.kill()
print('GAGAL:', galat); sys.exit(bool(galat))
