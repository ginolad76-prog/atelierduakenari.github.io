# Uji sakelar website: dasbor #website sampai halaman pengunjung berubah. Server tiruan: TIDAK ke database asli.
# python produk/pemilik/tes/uji-sakelar.py http://127.0.0.1:<port> [folder-gambar]
import json, os, sys, time
from datetime import datetime, timedelta, timezone
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'}
DB = {'v': [], 'cara': 'ok'}; KIRIM = []
def tambah(isi, dari=None): DB['v'].insert(0, {'versi': len(DB['v']) + 1, 'isi': isi, 'dari': dari, 'pada': datetime.now(timezone.utc).isoformat()}); return len(DB['v'])
def server(r):
    q = r.request; u = q.url; fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else None
    if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
    if fn and fn.startswith('sakelar_'):
        if DB['cara'] == 'putus': return r.abort()
        if DB['cara'] == 'belum': return r.fulfill(status=404, json={'message': 'Could not find the function kenari.' + fn + ' in the schema cache'}, headers=H)
        if fn == 'sakelar_baca': return r.fulfill(json={'versi': len(DB['v']), 'isi': DB['v'][0]['isi'] if DB['v'] else {}}, headers=H)
        if fn == 'sakelar_riwayat': return r.fulfill(json=DB['v'], headers=H)
        d = json.loads(q.post_data); KIRIM.append(d)
        if d['p_dari'] != len(DB['v']): return r.fulfill(status=400, json={'message': 'Baru saja diubah di HP lain. Muat ulang dulu.'}, headers=H)
        if fn == 'sakelar_simpan': return r.fulfill(json=tambah(d['p_isi']), headers=H)
        return r.fulfill(json=tambah({} if d['p_versi'] == 0 else next(x['isi'] for x in DB['v'] if x['versi'] == d['p_versi']), d['p_versi']), headers=H)
    if fn: return r.fulfill(json={'is_pemilik': True, 'peran_saya': DB.get('peran', 'pemilik'), 'staf_daftar': []}.get(fn), headers=H)
    if q.method == 'HEAD': return r.fulfill(status=200, headers={**H, 'content-range': '0-0/0'})
    return r.fulfill(json=[], headers=H)
nanti = lambda jam: (datetime.now(timezone.utc) + timedelta(hours=jam)).isoformat()
PAPAN = lambda **k: {'nyala': True, 'judul': 'Kami libur 1 Januari', 'isi': 'Pesan kalian kami balas lagi tanggal 2.', 'jenis': 'libur', 'sampai': nanti(48), 'tempat': ['website', 'tamu'], **k}
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    errs = []
    def konteks(w, h=850, pemilik=False, **k):
        c = b.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce', **k)
        if pemilik: c.add_init_script("if (location.protocol === 'http:') localStorage.setItem('dk-owner-sesi', JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'r',exp:Date.now()+36e5,email:'pemilik@contoh.test'}))")
        c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};", content_type='text/javascript'))
        c.route('https://stub.test/**', server); c.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
        c.on('page', lambda g: g.on('pageerror', lambda e: errs.append(str(e)))); return c
    def tamu(w=393, jalur='/website/', c=None):
        g = (c or konteks(w)).new_page(); g.goto(BASE + jalur); g.wait_for_timeout(900); return g
    LEBAR = 'document.documentElement.scrollWidth <= innerWidth'

    # -- pemilik di HP: ubah, lihat dulu, terbitkan, pengunjung melihat, kembalikan --
    c = konteks(393, pemilik=True, device_scale_factor=2 if OUT else 1); g = c.new_page(); g.on('dialog', lambda d: d.accept())
    g.goto(f'{BASE}/produk/pemilik/#akun'); g.locator('a[href="#website"]').click(); g.locator('#website-form').wait_for()
    cek('dibuka dari Akun; belum ada ubahan = tombol terbit belum muncul', not g.locator('#website-terbit').is_visible() and not g.locator('#website-lihat').is_visible() and not g.locator('#papan-isi').is_visible())
    if OUT: g.screenshot(path=f'{OUT}/sakelar-hp-awal.png', full_page=True)
    s = lambda n: g.locator('#v-website .kartu:not(#kartu-tutup)').get_by_role('switch', name=n)
    s('Pasang pengumuman').check(); g.locator('#website-terbit').click()
    cek('judul kosong = diberi tahu, tidak terkirim', 'Judul pengumuman belum diisi' in g.locator('#website-kabar').inner_text() and not KIRIM)
    g.locator('.papan-jenis label', has_text='Libur').click(); g.locator('#papan-judul').fill('Kami libur 1 Januari'); g.locator('#papan-isi textarea').fill('Pesan <b>kalian</b> kami balas lagi tanggal 2.')
    s('QR Digicam').uncheck(); s('Paket dan harga').uncheck()
    cek('contoh papan di dasbor ikut ketikan', 'Kami libur 1 Januari' in g.locator('#papan-contoh').inner_text() and 'jelas-kalender' in g.locator('#papan-contoh img').get_attribute('src'))
    kecil = g.evaluate("[...document.querySelectorAll('#v-website :is(button, a.tombol, label.sakelar, .centang, input[type=text], textarea)')].filter(e => e.offsetWidth && e.getBoundingClientRect().height < 44).map(e => e.textContent || e.id)")
    cek('semua yang ditekan minimal 44 px, halaman tidak melebar', not kecil and g.evaluate(LEBAR), kecil)
    if OUT: g.screenshot(path=f'{OUT}/sakelar-hp-isi.png', full_page=True)
    g.reload(); g.locator('#website-form').wait_for()
    cek('draf bertahan sesudah halaman dimuat ulang', g.locator('#papan-judul').input_value() == 'Kami libur 1 Januari' and not s('QR Digicam').is_checked())
    with c.expect_page() as baru: g.locator('#website-lihat').click()
    l = baru.value; l.locator('.dk-pratinjau').wait_for(); l.wait_for_timeout(500)
    cek('Lihat dulu: website memakai draf, belum ada yang terbit', 'Kami libur' in l.locator('.dk-papan').inner_text() and l.locator('#paket').count() == 0 and not DB['v']); l.close()
    t = tamu(); cek('pengunjung belum melihat apa pun sebelum Terbitkan', t.locator('.dk-papan').count() == 0 and t.locator('.lay').count() == 5 and t.locator('#paket').count() == 1); t.context.close()
    DB['cara'] = 'putus'; g.locator('#website-terbit').click(); g.wait_for_function("document.querySelector('#website-kabar').textContent.includes('Belum terbit')")
    cek('sinyal putus saat terbit = bilang belum terbit, isian aman, bisa dicoba lagi', g.locator('#papan-judul').input_value() == 'Kami libur 1 Januari' and g.locator('#website-terbit').is_enabled() and not DB['v']); DB['cara'] = 'ok'
    g.wait_for_timeout(450)  # sentuh.js sengaja mengabaikan ketukan kedua di tombol kirim dalam 0,4 detik
    g.locator('#website-terbit').click(); g.wait_for_function("document.querySelector('#website-kabar').textContent.includes('Sudah terbit')")
    x = DB['v'][0]['isi']; cek('terkirim sekali, isinya tepat', len(DB['v']) == 1 and len(KIRIM) == 1 and x['layanan'] == ['qr-digicam'] and x['bagian'] == ['paket'] and set(x) == {'pengumuman', 'layanan', 'bagian', 'tutup', 'isian'} and x['isian'] == {} and x['pengumuman']['sampai'].endswith('+08:00'), x)
    for w in (320, 393, 768, 1280):
        t = tamu(w); q = t.evaluate("({lay:document.querySelectorAll('.lay').length, pilih:document.querySelectorAll('.pilih a').length, paket:!!document.querySelector('#paket, a[href=\"#paket\"]'), cek:document.querySelectorAll('#form-tanya [name=layanan]').length, h:document.querySelector('#layanan h2').textContent, b:document.querySelector('#nama-kalian button').textContent, digicam:document.body.innerText.includes('QR Digicam')})")
        cek(f'{w}: Digicam dan Paket hilang dari halaman, menu, dan formulir; jumlah di judul ikut', q == {'lay': 4, 'pilih': 4, 'paket': False, 'cek': 4, 'h': 'Empat layanan, satu gaya acara', 'b': 'Pasang di empat layanan', 'digicam': False}, q)
        k = t.locator('.dk-papan').bounding_box(); cta = t.locator('.hero .btn.gold').bounding_box()
        cek(f'{w}: papan utuh di layar, tidak menutupi judul dan tombol WhatsApp, tidak melebar', k['x'] >= 0 and k['x'] + k['width'] <= w and k['y'] + k['height'] <= 850 and k['y'] >= cta['y'] + cta['height'] and t.evaluate(LEBAR), (k, cta))
        cek(f'{w}: kode di isi hanya jadi tulisan', '<b>kalian</b>' in t.locator('.dk-papan p').inner_text() and t.locator('.dk-papan b').count() == 0)
        if OUT: t.screenshot(path=f'{OUT}/sakelar-web-{w}.png'); t.locator('#layanan').scroll_into_view_if_needed(); t.locator('.svc').screenshot(path=f'{OUT}/sakelar-layanan-{w}.png')
        t.evaluate("document.querySelector('#tanya').scrollIntoView()"); t.wait_for_timeout(500)
        k, f = t.locator('.dk-papan').bounding_box(), t.locator('.wa-float').bounding_box(); cek(f'{w}: tombol WA melayang tidak tertutup papan', f['y'] + f['height'] <= k['y'] or f['x'] >= k['x'] + k['width'], (k, f))
        t.locator('.dk-papan button').click(); t.reload(); t.wait_for_timeout(700); cek(f'{w}: papan yang ditutup tidak muncul lagi di kunjungan itu', t.locator('.dk-papan').count() == 0); t.context.close()
    # -- server mati: isi terakhir di HP itu; belum pernah berkunjung = bawaan --
    c2 = konteks(393); t = tamu(c=c2); DB['cara'] = 'putus'; t.close(); t = tamu(c=c2); cek('server mati, pernah berkunjung: tetap isi terakhir', t.locator('.lay').count() == 4 and t.locator('.dk-papan').count() == 1); c2.close()
    t = tamu(); cek('server mati, kunjungan pertama: halaman bawaan utuh', t.locator('.lay').count() == 5 and t.locator('#paket').count() == 1 and t.locator('.dk-papan').count() == 0); t.context.close(); DB['cara'] = 'ok'
    # -- dua HP: HP kedua memakai versi lama --
    s('iPadBooth').uncheck(); tambah({'bagian': ['cara']}); g.locator('#website-terbit').click(); g.wait_for_function("document.querySelector('#website-kabar').textContent.includes('HP lain')")
    cek('dua HP bersamaan: yang kedua ditolak, tidak menimpa', DB['v'][0]['isi'] == {'bagian': ['cara']})
    g.reload(); g.wait_for_function("document.querySelector('#website-kabar')?.textContent.includes('draf lama')"); cek('sesudah dimuat ulang memakai yang terbaru dan bilang draf lama tidak dipakai', not s('Cara kerja').is_checked() and s('iPadBooth').is_checked())
    # -- kembalikan --
    if OUT: g.screenshot(path=f'{OUT}/sakelar-hp-riwayat.png', full_page=True)
    g.locator('.riwayat-kembali').last.click(); g.wait_for_function("document.querySelector('#website-kabar').textContent.includes('dikembalikan')")
    cek('Pakai yang ini: versi lama jadi yang tayang', DB['v'][0]['dari'] == 1 and DB['v'][0]['isi']['bagian'] == ['paket'] and s('Pasang pengumuman').is_checked())
    g.get_by_role('button', name='Buka dan tampilkan semua, tanpa pengumuman').click(); g.wait_for_timeout(600); cek('Tampilkan semua: kembali ke bawaan', DB['v'][0]['isi'] == {} and s('QR Digicam').is_checked() and not s('Pasang pengumuman').is_checked())
    for n in ('Undangan Digital', 'Halo, Pengantin!', 'iPadBooth', 'QR Digicam'): s(n).uncheck()
    s('Buku Tamu Digital').click(); cek('layanan terakhir tidak bisa dimatikan', s('Buku Tamu Digital').is_checked() and 'minimal satu' in g.locator('#layanan-galat').inner_text())
    # -- pengumuman lewat waktu: mati sendiri dan tidak menghalangi sakelar lain --
    g.evaluate("localStorage.removeItem('dk-situs-draf')"); tambah({'pengumuman': PAPAN(sampai=nanti(-1)), 'layanan': ['ipadbooth-acara']}); g.reload(); g.locator('#website-form').wait_for()
    t = tamu(); cek('lewat waktu: papan hilang sendiri, layanan tetap tersembunyi', t.locator('.dk-papan').count() == 0 and t.locator('.lay').count() == 4); t.context.close()
    s('iPadBooth').check(); g.locator('#website-terbit').click(); g.wait_for_function("document.querySelector('#website-kabar').textContent.includes('Sudah terbit')"); cek('sakelar lain tetap bisa terbit sesudah pengumuman lewat', DB['v'][0]['isi']['pengumuman']['nyala'] is False and DB['v'][0]['isi']['layanan'] == [])
    # -- belum dipasang di server; laptop; staf --
    DB['cara'] = 'belum'; g.reload(); g.wait_for_timeout(700); cek('SQL belum dipasang: dijelaskan, tidak error', 'belum dipasang' in g.locator('#website-isi').inner_text())
    t = tamu(); cek('SQL belum dipasang: website tetap utuh', t.locator('.lay').count() == 5); t.context.close(); DB['cara'] = 'ok'; c.close()
    c = konteks(1280, pemilik=True); g = c.new_page(); g.goto(f'{BASE}/produk/pemilik/#website'); g.locator('#website-form').wait_for(); g.get_by_role('switch', name='Pasang pengumuman').check(); g.wait_for_timeout(300); cek('laptop: tidak melebar', g.evaluate(LEBAR))
    if OUT: g.screenshot(path=f'{OUT}/sakelar-laptop.png', full_page=True)
    c.close(); DB['peran'] = 'admin'; c = konteks(393, pemilik=True); g = c.new_page(); g.goto(f'{BASE}/produk/pemilik/#website'); g.wait_for_timeout(900); cek('staf tidak bisa membuka layar ini', not g.locator('#v-website').is_visible()); c.close(); DB['peran'] = 'pemilik'
    # -- jumlah layanan tersisa 1-4 tetap rapi di tengah --
    for sisa in (1, 2, 3, 4):
        tambah({'layanan': ['buku-tamu-digital', 'qr-digicam', 'ipadbooth-acara', 'telepon-pesan-suara'][:5 - sisa]})
        for w in (393, 768, 1280):
            t = tamu(w); d = t.evaluate("(()=>{const h=innerWidth<700,s=document.querySelector(h?'.dinding':'.svc').getBoundingClientRect(),b={};for(const e of document.querySelectorAll(h?'.dinding a':'.lay')){const r=e.getBoundingClientRect(),y=Math.round(r.top/40);(b[y]??=[]).push(r)}return Math.max(...Object.values(b).map(a=>Math.abs((a[0].left+a.at(-1).right)/2-(s.left+s.right)/2)))})()")
            cek(f'sisa {sisa} layanan di {w}: tiap baris di tengah', d <= 2, d); t.context.close()
    # -- halaman tamu --
    tambah({'pengumuman': PAPAN(jenis='gangguan')})
    for jalur in ('/produk/qr-digicam/?e=x', '/produk/kuis-pengantin/?e=x'):
        t = tamu(393, jalur); k = t.locator('.dk-papan').bounding_box(); cek(f'{jalur}: papan di atas, ikut mengalir', k['y'] < 40 and t.evaluate("getComputedStyle(document.querySelector('.dk-papan')).position") == 'relative' and t.evaluate(LEBAR), k)
        if OUT: t.screenshot(path=f"{OUT}/sakelar-{jalur.split('/')[2]}.png")
        t.context.close()
    tambah({'pengumuman': PAPAN(tempat=['website'])}); t = tamu(393, '/produk/kuis-pengantin/?e=x'); cek('hanya website dipilih: halaman tamu bersih', t.locator('.dk-papan').count() == 0); t.context.close()
    cek('tanpa error di semua halaman', not errs, errs[:3]); b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
