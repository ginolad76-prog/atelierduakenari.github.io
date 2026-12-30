# Halaman Buku Tamu di HP 360: tidak melebar (huruf biasa dan 130%), judul tidak tertutup tanda CONTOH; QR di TV terbaca. Data contoh saja, database asli tidak disentuh.
# Dari akar repo: python produk/buku-tamu-digital/uji-rupa.py http://127.0.0.1:<port>/produk [folder-foto]
import io, os, sys
from pathlib import Path
import zxingcpp
from PIL import Image, ImageFilter
from playwright.sync_api import sync_playwright
B, FOTO, hasil = sys.argv[1].rstrip('/') + '/buku-tamu-digital', Path(sys.argv[2]) if len(sys.argv) > 2 else None, []
if FOTO: FOTO.mkdir(parents=True, exist_ok=True)
def cek(nama, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama + (f'  ({info})' if not ok else ''), flush=True)
HAL = {'gambar': 'd=demo', 'poster': 'k=demo', 'hp': 'k=demo', 'coba': '', 'kapsul': 'k=demo', 'kapsul-buka': 'k=demo&buka=1', 'polaroid': 'd=demo', 'checkin': 'd=demo', 'hapus': '', 'moderasi': 'k=demo', 'tulis': '', 'meja': 'd=demo', 'rekap': 'k=demo'}
UKUR = """() => { const w = innerWidth, o = [], t = [], c = document.querySelector('#contoh:not([hidden])')?.getBoundingClientRect();
  const gulir = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (['auto', 'scroll'].includes(getComputedStyle(p).overflowX)) return true; };
  for (const e of document.querySelectorAll('body *')) { if (e.closest('svg,.hp,.contoh,[aria-hidden=true]') || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || gulir(e)) continue; const r = e.getBoundingClientRect(), n = e.tagName + '#' + e.id + '.' + e.className;
    if (r.width && (r.right > w + 1 || r.left < -1)) o.push([n, Math.round(r.left), Math.round(r.right)]);
    if (![...e.childNodes].some(x => x.nodeType == 3 && x.textContent.trim())) continue; const g = document.createRange(); g.selectNodeContents(e); const q = g.getBoundingClientRect();
    if (q.width && q.left < 12) t.push([n, Math.round(q.left)]); if (c && /^H1/.test(n) && q.right > c.left && q.top < c.bottom && q.bottom > c.top) t.push([n, 'tertutup CONTOH']); }
  return { lebih: document.documentElement.scrollWidth - w, o: o.slice(0, 5), t: t.slice(0, 5) } }"""
DEKAT = """() => { const s = document.querySelector('.bt-bisu'); if (!s?.checkVisibility()) return null; const o = new Set();
  for (let y = 0; y <= document.documentElement.scrollHeight - innerHeight + 20; y += 20) { scrollTo({ top: y, behavior: 'instant' }); const a = s.getBoundingClientRect();
    for (const e of document.querySelectorAll('button,a,input,select')) { if (e === s || !e.checkVisibility()) continue; const r = e.getBoundingClientRect(); if (r.left < a.right + 8 && r.right > a.left - 8 && r.top < a.bottom && r.bottom > a.top) o.add(e.id || e.textContent.trim().slice(0, 20)); } }
  scrollTo({ top: 0, behavior: 'instant' }); return [...o] }"""
PANJANG = """() => [...document.querySelectorAll('p,small,.cap,.note')].filter(e => e.checkVisibility({ visibilityProperty: true }) && !e.closest('.mod-list,.contoh,.mj-hasil,.dk-gagal')).map(e => e.innerText.trim()).filter(t => t.split(/\\s+/).length > 15)"""
KECIL = """() => [...document.querySelectorAll('body *')].filter(e => !e.closest('svg,[aria-hidden=true]') && e.checkVisibility({ visibilityProperty: true }) && [...e.childNodes].some(x => x.nodeType == 3 && x.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map(e => e.textContent.trim().slice(0, 30) + ' ' + getComputedStyle(e).fontSize).slice(0, 6)"""
BESAR = "() => { const a = [...document.querySelectorAll('body *')].map(e => [e, parseFloat(getComputedStyle(e).fontSize)]); for (const [e, f] of a) e.style.fontSize = f * 1.3 + 'px'; }"
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    def buka(url, **k):
        c = b.new_context(service_workers='block', reduced_motion='reduce', **k); c.route('**/*supabase.co/**', lambda r: r.abort()); g = c.new_page(); g.galat = []; g.hilang = []; g.on('response', lambda r: r.status == 404 and g.hilang.append(r.url[-60:])); g.on('pageerror', lambda e: g.galat.append(str(e)[:150])); g.goto(url); return c, g
    for n, q in HAL.items():
        c, g = buka(f"{B}/{n.split('-')[0]}/?e=contoh-gebyok-asri&demo=1&{q}", viewport={'width': 360, 'height': 740}); g.wait_for_timeout(1500)
        if n == 'moderasi': g.wait_for_selector('.bt-tanya', state='visible')   # laptop sibuk: tanpa ini empat uji tombol ? terlewat diam-diam
        if FOTO: g.screenshot(path=FOTO / f'{n}.png', full_page=n != 'coba')
        u = g.evaluate(UKUR); cek(f'{n} 360', u['lebih'] <= 0 and not u['o'] and not u['t'] and not g.galat and not g.hilang, (u, g.galat, g.hilang))
        x = g.evaluate(PANJANG); cek(f'{n} 360: tidak ada penjelasan lebih dari 15 kata', not x, x)
        y = g.evaluate("() => [...document.querySelectorAll('.bt-tanya')].filter(e => e.checkVisibility() && Math.abs((e.getBoundingClientRect().top + e.getBoundingClientRect().bottom) - (e.previousElementSibling.getBoundingClientRect().top + e.previousElementSibling.getBoundingClientRect().bottom)) > 24).length"); cek(f'{n} 360: tombol ? sebaris dengan judulnya', y == 0, y)
        for q in g.query_selector_all('.bt-tanya'):
            if not q.is_visible(): continue
            i = q.get_attribute('popovertarget'); q.click(); t = g.locator('#' + i); g.wait_for_timeout(400); buka_ = t.is_visible() and t.evaluate("e => [...e.querySelectorAll('img')].every(x => x.naturalWidth) && e.scrollHeight <= e.clientHeight + 1"); r = t.bounding_box() or {}
            if FOTO: g.screenshot(path=FOTO / f'{i}.png')
            t.locator('.btn').click(); cek(f'{n} 360: tombol ? {i} membuka dan menutup', buka_ and r['x'] >= 8 and r['x'] + r['width'] <= 352 and not t.is_visible() and q.bounding_box()['width'] >= 44, r)
        x = g.evaluate(KECIL); cek(f'{n} 360: tidak ada tulisan di bawah 13 px', not x, x)
        if n == 'kapsul-buka': x = g.locator('#letters li').count(); cek('kapsul contoh berisi surat contoh', x >= 4 and g.locator('#contoh').is_visible(), x)
        if n == 'tulis':
            lead, cerita = g.locator('#lead'), g.locator('#capsule-note'); g.click('[data-kind=capsule]'); g.wait_for_timeout(400)
            cek('tulis kapsul: tiga gambar termuat, kalimat "muncul di layar acara" hilang', not lead.is_visible() and cerita.is_visible() and g.evaluate("() => { const i = [...document.querySelectorAll('#capsule-note img')]; return i.length === 3 && i.every(x => x.naturalWidth) && document.documentElement.scrollWidth <= innerWidth; }"))
            g.click('[data-kind=wish]'); cek('tulis ucapan: cerita kapsul tersembunyi lagi', lead.is_visible() and not cerita.is_visible())
        d = g.evaluate(DEKAT)
        if d is not None: cek(f'{n} 360: tombol suara tidak menempel tombol lain saat digulir', not d, d)
        g.evaluate(BESAR); g.wait_for_timeout(150); u = g.evaluate(UKUR); cek(f'{n} 360 huruf 130%', u['lebih'] <= 0 and not u['o'], u)
        if FOTO: g.screenshot(path=FOTO / f'{n}-130.png', full_page=n != 'coba')
        c.close()
    for keadaan, isi in (('belum masuk', "window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x'};"), ('gerbang HP pos', None)):
        c = b.new_context(service_workers='block', reduced_motion='reduce', viewport={'width': 360, 'height': 740}); c.route('**/*supabase.co/**', lambda r: r.abort()); c.route('https://stub.test/**', lambda r: r.abort()); g = c.new_page()
        if isi: c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body=isi, content_type='text/javascript'))
        g.goto(f'{B}/hp/?e=acara-uji' if isi else f'{B}/meja/?e=contoh-gebyok-asri&demo=1&d=demo'); g.wait_for_timeout(1500)
        if not isi: g.evaluate("() => { const s = document.querySelector('#s-hp'); for (const e of s.parentElement.children) if (e.tagName == 'SECTION' || e.className.includes('mj-stat')) e.hidden = e !== s; }")
        g.wait_for_timeout(200); u = g.evaluate(UKUR); cek(f'{keadaan} 360', u['lebih'] <= 0 and not u['o'] and not u['t'], u)
        if FOTO: g.screenshot(path=FOTO / f"{keadaan.replace(' ', '-')}.png")
        c.close()
    # TV diputar saat menyala (perangkat dengan "Kurangi gerakan"): kartu tidak menutup QR dan hurufnya tidak menciut
    for mode in ('kenari', 'pohon', 'lampion'):
        for awal, akhir in (((1920, 1080), (1080, 1920)), ((1080, 1920), (1920, 1080))):
            c, g = buka(f'{B}/tv/?e=contoh-rumah-kenari&demo=1&sim=0&mode={mode}', viewport={'width': awal[0], 'height': awal[1]}); g.click('#go'); g.wait_for_selector('.tv-card:not(.out)'); g.wait_for_timeout(800)
            g.set_viewport_size({'width': akhir[0], 'height': akhir[1]}); g.wait_for_timeout(800)
            x = g.evaluate("() => { const r = document.querySelector('#card').getBoundingClientRect(), q = document.querySelector('#qr').getBoundingClientRect(), h = document.querySelector('#head').getBoundingClientRect(); return { tutup: [q, h].some(k => r.right > k.left && r.left < k.right && r.bottom > k.top && r.top < k.bottom), huruf: parseFloat(getComputedStyle(document.querySelector('#text')).fontSize) }; }")
            cek(f'TV {mode} diputar ke {akhir[0]}x{akhir[1]}: kartu tidak menutup QR atau nama, huruf tetap besar', not x['tutup'] and x['huruf'] > 45, x); c.close()
    # Contoh tiap tema: nama tamu bisa dicari di check-in dan meja, dan sapaannya nama orang (pernah "Belum terhubung" dan "[object Object]")
    for tema in ('rumah-kenari', 'gebyok-asri', 'serambi-malam'):
        c, g = buka(f'{B}/checkin/?e=contoh-{tema}&demo=1&d=demo', viewport={'width': 390, 'height': 844}); g.wait_for_selector('#main:not([hidden])'); g.fill('#q', 'keluarga'); g.wait_for_timeout(700)
        n = g.locator('#results button').count(); cek(f'check-in contoh {tema}: nama tamu ditemukan', n > 0 and not g.locator('#err').is_visible(), n)
        if n: g.click('#results button'); g.wait_for_selector('#welcome:not([hidden])'); x = g.inner_text('#hello'); cek(f'check-in contoh {tema}: sapaan memakai nama', 'Keluarga' in x and '[' not in x, x)
        g.goto(f'{B}/meja/?e=contoh-{tema}&demo=1&d=demo'); g.wait_for_timeout(1200); g.locator('input[placeholder*="Rahman"]').first.fill('keluarga'); g.wait_for_timeout(700); x = g.inner_text('body'); cek(f'meja contoh {tema}: nama tamu ditemukan', 'Keluarga' in x and '[object' not in x); c.close()
    # Check-in sampai TV: pita sambutan memuat nama tamu, tidak menutup QR (mendatar dan tegak), lalu hilang sendiri
    for lebar, tinggi in ((1280, 720), (1080, 1920)):
        c, g = buka(f'{B}/tv/?e=contoh-rumah-kenari&demo=1&sim=0&mode=kenari', viewport={'width': lebar, 'height': tinggi}); g.click('#go'); g.wait_for_selector('.tv-card:not(.out)'); h = c.new_page()
        h.goto(f'{B}/checkin/?e=contoh-rumah-kenari&demo=1&d=demo'); h.wait_for_selector('#main:not([hidden])'); h.fill('#code', 'k7x2'); h.press('#code', 'Enter'); h.wait_for_selector('#welcome:not([hidden])'); g.bring_to_front()
        try: g.wait_for_selector('.tv-sambut:not([hidden])', timeout=15000)
        except Exception: pass
        g.wait_for_timeout(1500); x = g.evaluate("() => { const s = document.querySelector('.tv-sambut'), q = document.querySelector('#qr').getBoundingClientRect(), r = s.getBoundingClientRect(), b = s.querySelector('b'); return { teks: s.innerText, tutup: r.right > q.left && r.left < q.right && r.bottom > q.top && r.top < q.bottom, muat: b.scrollWidth <= b.clientWidth }; }")
        if FOTO: g.screenshot(path=FOTO / f'tv-sambut-{lebar}.png')
        cek(f'TV {lebar}: pita sambutan memuat nama tamu dan tidak menutup QR', 'Keluarga' in x['teks'] and not x['tutup'] and x['muat'] and not g.galat and not g.hilang, (x, g.galat, g.hilang))
        # Tulisan duduk di antara dua garis emas pita (garis dicari dari piksel kanvas, di tengah tulisan)
        x = g.evaluate("""() => { const s = document.querySelector('.tv-sambut'), k = s.querySelector('canvas'), r = k.getBoundingClientRect(), z = k.height / r.height, a = s.querySelector('small').getBoundingClientRect(), b = s.querySelector('b').getBoundingClientRect(), c = getComputedStyle(s.querySelector('b')), px = parseFloat(c.fontSize), ekor = parseFloat(c.paddingBottom);
          const d = k.getContext('2d').getImageData(Math.round((b.left + b.width / 2 - r.left) * z), 0, 1, k.height).data, emas = (y) => d[y * 4] > 170 && d[y * 4 + 1] > 130 && d[y * 4 + 2] < 140 && d[y * 4 + 3] > 200, t = Math.round((b.top - r.top) * z); let atas = t, bawah = t;
          while (atas > 0 && !emas(atas)) atas--; while (bawah < k.height && !emas(bawah)) bawah++; return { atas: a.top - r.top - atas / z, bawah: bawah / z - (b.bottom - ekor - r.top), px, ada: atas > 0 && bawah < k.height }; }""")
        cek(f'TV {lebar}: tulisan pita tidak menyentuh garis emas', x['ada'] and x['atas'] > -0.12 * x['px'] and x['bawah'] > -0.12 * x['px'], x)
        g.wait_for_timeout(10500); cek(f'TV {lebar}: pita sambutan hilang sendiri', not g.locator('.tv-sambut').is_visible()); c.close()
    # QR TV: 1280x720 dan tegak; dibaca utuh, lalu dikecilkan sampai setengahnya + kabur (tamu berdiri jauh)
    for lebar, tinggi in ((1280, 720), (1080, 1920)):
        for mode in ('lampion', 'pohon', 'kenari'):
            for dc in ('', '&dc=Ab3dEf6hIj9kLm2nOp5q'):
                if dc and tinggi > lebar: continue   # TV tegak tidak memajang QR kamera
                c, g = buka(f'{B}/tv/?e=contoh-gebyok-asri&demo=1&sim=0&mode={mode}{dc}', viewport={'width': lebar, 'height': tinggi})
                g.click('#go'); g.wait_for_selector('.tv-card:not(.out)'); g.wait_for_timeout(1800); png = g.screenshot(); m = Image.open(io.BytesIO(png)).convert('RGB')
                kecil = m.resize((m.width // 2 + m.width // 8, m.height // 2 + m.height // 8), Image.LANCZOS).filter(ImageFilter.GaussianBlur(.6)); cari = 'qr-digicam/' if dc else '/tulis/'
                isi = [[r.text for r in zxingcpp.read_barcodes(x)] for x in (m, kecil)]
                k = g.evaluate("""() => { const a = document.querySelector('#card').getBoundingClientRect(), q = [...document.querySelectorAll('.tv-qr')].find(e => e.checkVisibility()).getBoundingClientRect(); return { luar: q.left < 0 || q.right > innerWidth || q.bottom > innerHeight, tindih: !(a.right <= q.left || a.left >= q.right || a.bottom <= q.top || a.top >= q.bottom) } }""")
                nm = f"tv {mode} {lebar}x{tinggi}{' kamera' if dc else ''}"
                if FOTO: (FOTO / f"{nm.replace(' ', '-')}.png").write_bytes(png)
                cek(f'{nm}: QR terbaca, juga dari jauh; tidak menutupi kartu', all(any(cari in t for t in i) for i in isi) and not k['luar'] and not k['tindih'] and not g.galat, (isi, k, g.galat)); c.close()
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
