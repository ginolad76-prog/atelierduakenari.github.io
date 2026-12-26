# Uji tab "Tema" dari ujung ke ujung: pemilik memilih -> simpan -> layar tamu ikut. Server tiruan: TIDAK ke database asli.
# python produk/pemilik/tes/uji-tema.py http://127.0.0.1:<port> [folder-gambar]
import io, json, struct, sys, zlib
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
def png(warna, w=80, h=80):  # 70% warna pertama, 30% warna kedua
    baris = b''.join(b'\0' + b''.join(bytes(warna[0] if x < w * .7 else warna[1]) for x in range(w)) for _ in range(h)); c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(baris)) + c(b'IEND', b'')
PAKET = {'kuis-pengantin': {'pilihan': 'x'}}
def ev(i, slug, nm, tema): return {'id': i, 'slug': slug, 'style': 'gebyok-asri', 'status': 'live', 'created_at': '2026-12-01', 'config': {'names': nm, 'date': '2027-06-06T10:00:00+08:00', 'city': 'Samarinda', 'label': 'Pernikahan', 'paket': PAKET, 'gallery': ['jangan-hilang'], 'theme': tema}}
DASAR = {'bg': '#F4EDE0', 'fg': '#3A2A20', 'accent': '#5A1414', 'card': '#FBF6EC', 'font_display': 'Cormorant SC', 'font_body': 'EB Garamond', 'motif': 'gebyok-asri', 'warna': 'marun'}
EVS = [ev('e1', 'rina-budi', ['Rina', 'Budi'], dict(DASAR)), ev('e2', 'sari-andi', ['Sari', 'Andi'], {**DASAR, 'layar': {'bg': '#12204A', 'fg': '#F5EED8', 'accent': '#D2A955', 'card': '#2A365C', 'hiasan': 'polos'}})]
TULIS = []; S = {'gagal': False}
KUIS = {'tahap': 'tutup', 'soal_ke': 0, 'total': 5, 'peserta': 3, 'siap': True, 'sekarang': '2027-01-01T00:00:00Z', 'baca': 3, 'jawab': 15}
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
def server(r):
    q = r.request; u = q.url; fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
    if '/storage/v1/' in u: return r.fulfill(json={}, headers=H)
    if '/functions/' in u: return r.fulfill(status=404, json={}, headers=H)
    if fn: return r.fulfill(json={'is_pemilik': True, 'peran_saya': 'pemilik', 'staf_daftar': [], 'get_event': EVS[0]['config'] | {'style': EVS[0]['style']}, 'kuis_status': KUIS}.get(fn), headers=H)
    if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
    t = u.split('/rest/v1/')[-1].split('?')[0]
    if q.method == 'PATCH' and t == 'events':
        if S['gagal']: return r.abort()
        b = json.loads(q.post_data); TULIS.append(b); EVS[0].update(b); return r.fulfill(json=[EVS[0]], headers=H)
    return r.fulfill(json=EVS if t == 'events' else [], headers=H)
KONTRAS = "(s) => { const e = document.querySelector(s), k = getComputedStyle(document.documentElement); return window.DK_TEMA.kontras(k.getPropertyValue('--tema-fg').trim(), k.getPropertyValue('--tema-bg').trim()); }"
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for lebar in (360, 1200):
        EVS[0]['config']['theme'] = dict(DASAR); TULIS.clear()
        c = b.new_context(viewport={'width': lebar, 'height': 800}, reduced_motion='reduce'); errs = []
        c.add_init_script("localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        c.route('https://stub.test/**', server); c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
        pg.goto(f'{BASE}/produk/pemilik/#acara/rina-budi/tema'); pg.wait_for_selector('.ta-pratinjau figure')
        cek(f'{lebar}: tab Tema terbuka, tombol simpan mati selama belum ada perubahan', pg.locator('#t-tema').get_attribute('aria-selected') == 'true' and pg.locator('#ta-simpan').is_disabled())
        pg.get_by_role('button', name='Ikut gaya undangan').scroll_into_view_if_needed(); cek(f'{lebar}: pratinjau tetap terlihat saat memilih di bagian bawah', pg.evaluate("(() => { const r = document.querySelector('.ta-kanvas').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && document.elementFromPoint(r.left + 20, r.top + 20)?.closest('.ta-kanvas') !== null; })()"))
        nyasar = pg.evaluate("[...document.querySelectorAll('.ta section, .ta div')].flatMap(e => [...e.childNodes]).filter(n => n.nodeType === 3 && /^(0|false|null|undefined)$/.test(n.data.trim())).length"); cek(f'{lebar}: tidak ada tulisan nyasar', not nyasar)
        potong = pg.evaluate("[...document.querySelectorAll('.ta-kanvas')].filter(k => { const r = k.getBoundingClientRect(); return [...k.querySelectorAll('*')].some(e => { const q = e.getBoundingClientRect(); return q.top < r.top - 1 || q.bottom > r.bottom + 1 || q.right > r.right + 1; }); }).length"); cek(f'{lebar}: isi pratinjau tidak terpotong', not potong, potong)
        cek(f'{lebar}: tidak melebar', pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        sempit = pg.evaluate("[...document.querySelectorAll('#tema-acara button, #tema-acara select, #tema-acara input[type=color]')].filter(e => e.offsetHeight && e.offsetHeight < 44).map(e => e.textContent)"); cek(f'{lebar}: semua tombol minimal 44 px', not sempit, sempit)
        pg.get_by_role('button', name='Merah muda').click(); pg.get_by_role('button', name='Ceria', exact=True).click(); pg.get_by_role('button', name='Tanpa hiasan').click()
        cek(f'{lebar}: pilihan bertanda dan fokus tidak hilang', pg.get_by_role('button', name='Merah muda').get_attribute('aria-pressed') == 'true' and pg.evaluate("document.activeElement.textContent") == 'Tanpa hiasan')
        S['gagal'] = True; pg.locator('#ta-simpan').click(); pg.wait_for_function("document.querySelector('#ta-status').textContent.includes('Belum tersimpan')")
        cek(f'{lebar}: gagal simpan = pesan jelas, pilihan tetap', pg.get_by_role('button', name='Merah muda').get_attribute('aria-pressed') == 'true' and pg.locator('#ta-simpan').is_enabled()); S['gagal'] = False
        pg.locator('#ta-simpan').click(); pg.wait_for_function("document.querySelector('#ta-status').textContent.includes('Tersimpan')")
        t = TULIS[-1]['config']['theme']; L = t['layar']
        cek(f'{lebar}: tersimpan di theme.layar, warna undangan dan isi lain utuh', L['font_display'] == 'Fredoka' and L['hiasan'] == 'polos' and all(t[k] == v for k, v in DASAR.items()) and TULIS[-1]['config']['gallery'] == ['jangan-hilang'] and set(L) <= {'bg', 'fg', 'accent', 'card', 'font_display', 'font_body', 'hiasan', 'gambar'}, L)
        if OUT: pg.evaluate('scrollTo(0, 330)'); pg.wait_for_timeout(300); pg.screenshot(path=f'{OUT}/tema-dasbor-{lebar}.png')
        for nama, url, tunggu in [('Layar TV', 'layar-acara/?e=rina-budi', '#diam:not([hidden])'), ('TV kuis', 'kuis-pengantin/tv/?e=rina-budi', '#l-pesan.on'), ('HP kuis', 'kuis-pengantin/?e=rina-budi', 'main input')]:
            x = c.new_page(); x.goto(f'{BASE}/produk/{url}'); x.wait_for_selector(tunggu)
            bg = x.evaluate("getComputedStyle(document.body).backgroundColor"); rgb = f"rgb({int(L['bg'][1:3], 16)}, {int(L['bg'][3:5], 16)}, {int(L['bg'][5:7], 16)})"
            cek(f'{lebar}: {nama} ikut warna pelanggan dan terbaca', bg == rgb and x.evaluate(KONTRAS, 'body') >= 7, f'{bg} vs {rgb}')
            cek(f'{lebar}: {nama} tanpa hiasan sesuai pilihan', not x.evaluate("[...document.querySelectorAll('.tm-kenari,.piala,.taman')].some(e => e.checkVisibility())"))
            if OUT and lebar == 1200: x.set_viewport_size({'width': 360, 'height': 700} if 'HP' in nama else {'width': 1280, 'height': 720}); x.screenshot(path=f"{OUT}/tema-{url.split('/?')[0].replace('/', '-')}.png")
            x.close()
        # warna dari gambar pelanggan: hijau Hulk + ungu
        with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Ambil warna dari gambar pelanggan').click()
        fc.value.set_files({'name': 'ide.png', 'mimeType': 'image/png', 'buffer': png(((40, 120, 40), (110, 40, 140)))}); pg.wait_for_selector('[aria-label="Saran dari gambar"]')
        cek(f'{lebar}: gambar pelanggan menghasilkan 3 saran warna', pg.locator('[aria-label="Saran dari gambar"] button').count() == 3)
        with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Ambil warna dari gambar pelanggan').click()
        fc.value.set_files({'name': 'x.png', 'mimeType': 'image/png', 'buffer': b'bukan gambar'}); pg.wait_for_function("document.querySelector('#tema-acara').textContent.includes('Gambar tidak bisa dibaca')"); cek(f'{lebar}: berkas rusak = pesan jelas', True)
        # gambar sendiri sebagai latar TV
        pg.get_by_role('button', name='Gambar dari pelanggan', exact=True).click()
        with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Pilih gambar', exact=True).click()
        fc.value.set_files({'name': 'latar.png', 'mimeType': 'image/png', 'buffer': png(((40, 120, 40), (110, 40, 140)))}); pg.wait_for_selector('text=Ganti gambar')
        pg.locator('#ta-simpan').click(); pg.wait_for_function("document.querySelector('#ta-status').textContent.includes('Tersimpan')"); t = TULIS[-1]['config']['theme']
        cek(f'{lebar}: gambar latar tersimpan ke folder acara ini', t['layar']['hiasan'] == 'foto' and '/undangan/rina-budi/foto-' in t['layar']['gambar'], t['layar'])
        x = c.new_page(); x.goto(f'{BASE}/produk/layar-acara/?e=rina-budi'); x.wait_for_selector('#diam:not([hidden])'); cek(f'{lebar}: Layar TV memakai gambar itu', t['layar']['gambar'] in x.evaluate("getComputedStyle(document.querySelector('#diam'), '::before').backgroundImage")); x.close()
        pg.get_by_role('button', name='Kembali ke tema sebelumnya').click(); pg.wait_for_function("document.querySelector('#ta-status').textContent.includes('sebelumnya dipakai')")
        cek(f'{lebar}: kembali ke tema sebelumnya', TULIS[-1]['config']['theme']['layar']['hiasan'] == 'polos')
        pg.locator('.ta-lain select').select_option('e2'); cek(f'{lebar}: salin tema dari acara lain', pg.get_by_role('button', name='Biru tua emas').count() == 1 and pg.locator('#ta-simpan').is_enabled())
        pg.get_by_role('button', name='Ikut warna undangan').click(); pg.wait_for_function("document.querySelector('#ta-status').textContent.includes('ikut warna undangan')")
        cek(f'{lebar}: ikut warna undangan = pilihan layar dilepas', 'layar' not in TULIS[-1]['config']['theme'] and TULIS[-1]['config']['theme']['bg'] == DASAR['bg'])
        cek(f'{lebar}: tanpa error', not errs, errs[:2]); c.close()
    b.close()
print(f'{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
