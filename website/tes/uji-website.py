# Uji website: halaman akar & gambar tautan. Dari akar repo: python website/tes/uji-website.py http://127.0.0.1:<port>
import os, re, struct, sys
from pathlib import Path
from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; hasil = []
def cek(nama, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama)
def ukuran_jpg(b):
    i = 2
    while b[i] == 0xFF and b[i + 1] not in (0xC0, 0xC2): i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    h, w = struct.unpack('>HH', b[i + 5:i + 9]); return w, h
for f in ('index.html', 'website/index.html'):
    t = Path(f).read_text(encoding='utf-8'); g = re.search(r'og:image" content="https://kenari\.dkandco\.id/([^"]+)"', t)
    cek(f'{f}: judul, deskripsi, canonical, tanpa noindex', '<title>' in t and 'name="description"' in t and 'rel="canonical" href="https://kenari.dkandco.id/website/"' in t and 'noindex' not in t)
    b = Path(g[1]).read_bytes() if g and Path(g[1]).exists() else b''
    cek(f'{f}: gambar tautan ada, 1200x630, < 300 KB', b and ukuran_jpg(b) == (1200, 630) and len(b) < 300_000)
t = Path('website/index.html').read_text(encoding='utf-8')
cek('DP 50%, lunas H-7 (keputusan pemilik 16 Des 2026, sama dengan uang_aturan)', 'DP 50% untuk mengunci tanggal, pelunasan paling lambat 7 hari sebelum acara' in t and 'DP 30%' not in t)
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    halaman = b.new_page  # config dikosongkan: sakelar pemilik (situs.js) tidak bertanya ke database asli
    def new_page(**k): g = halaman(**k); g.route('**/undangan-digital/config.js', lambda r: r.fulfill(body='', content_type='text/javascript')); return g
    b.new_page = new_page
    pg = b.new_page(viewport={'width': 360, 'height': 780}); pg.goto(f'{BASE}/'); pg.wait_for_url('**/website/', timeout=8000)
    cek('akar tetap mengalihkan ke website/', pg.locator('h1').first.is_visible())
    # -- nama kalian: diketik sekali, tampil di lima layanan; kode jahat jadi tulisan biasa; tidak dikirim ke mana pun --
    pg = b.new_page(viewport={'width': 1280, 'height': 800}); kirim = []; pg.on('request', lambda r: kirim.append(r.url) if r.method != 'GET' or 'Rina' in r.url else None); pg.goto(f'{BASE}/website/')
    pg.fill('#n1', 'Rina<img src=x onerror=window.JAHAT=1>'); pg.fill('#n2', 'Fajar'); pg.wait_for_timeout(600)
    kartu = pg.evaluate("[...document.querySelectorAll('.lay')].map(d => /Rina<img/.test(d.querySelector('.lukis')?.textContent || ''))")
    cek('nama kalian: tampil di lima layanan', len(kartu) == 5 and all(kartu))
    cek('nama kalian: kode jahat hanya jadi tulisan, tidak terkirim', not pg.evaluate("window.JAHAT || document.querySelectorAll('.nm img').length") and not kirim)
    pg.fill('#n1', ''); pg.fill('#n2', ''); pg.wait_for_timeout(600)
    cek('nama kalian: dikosongkan kembali ke contoh', 'Laras' in pg.locator('.nm').first.text_content())
    # -- pemilik 29 Des: "mudah diliat langsung instinct tif": lima layanan bergambar terlihat sesudah satu layar gulir, satu ketukan sampai di isinya --
    for w, h in ((320, 640), (375, 667), (393, 760), (430, 932), (844, 390), (820, 1180), (1180, 820), (1440, 900)):
        for mode in ('gerak', 'kurangi gerakan', 'dijeda') if w in (375, 844, 1440) else ('gerak',):
            pg = b.new_page(viewport={'width': w, 'height': h}, reduced_motion='reduce' if mode == 'kurangi gerakan' else 'no-preference')
            if mode == 'dijeda': pg.add_init_script("localStorage.setItem('dk-jeda','1')")
            pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(400); awal = pg.locator('.pilih a').first.is_visible() and pg.evaluate("document.querySelector('.pilih').getBoundingClientRect().top") < h - 60
            pg.evaluate("scrollTo({top:innerHeight,behavior:'instant'})"); pg.wait_for_timeout(250)
            r = pg.evaluate("[...document.querySelectorAll('.pilih a')].map(a=>{const r=a.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [r.top>=64&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth, a.contains(t), r.width>=44, Math.round(a.querySelector('.plat').offsetHeight), a.innerText.length>9]})")
            beres = len(r) == 5 and all(x[0] and x[1] and x[2] and x[4] for x in r) and len({x[3] for x in r}) == 1 and not awal
            KEADAAN = "()=>{const p=document.querySelector('.pilih'),s=getComputedStyle(p);return [scrollY,innerWidth,innerHeight,s.visibility,s.opacity,document.documentElement.className,...[...document.querySelectorAll('.pilih a')].map(a=>{const r=a.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [r.left,r.top,r.right,r.bottom].map(Math.round).concat(a.contains(t)||(t&&t.outerHTML.slice(0,60)))})]}"
            if not beres: print('RINCIAN', awal, r, pg.evaluate(KEADAAN)); pg.wait_for_timeout(1500); print('SESUDAH 1,5 DETIK', pg.evaluate(KEADAAN))
            cek(f'{w}x{h} {mode}: lima pilihan utuh di layar kedua, bisa diketuk, plakat sama tinggi', beres)
            if mode == 'gerak' and w in (393, 820, 1440) or mode == 'kurangi gerakan' and w == 375:
                for i, nama in enumerate(('Undangan Digital', 'Halo, Pengantin!', 'iPadBooth', 'QR Digicam', 'Buku Tamu Digital')):
                    pg.evaluate("scrollTo({top:innerHeight,behavior:'instant'})"); pg.wait_for_timeout(150); pg.locator('.pilih a').nth(i).click(); pg.wait_for_timeout(1000)
                    k = pg.evaluate("i=>{const r=document.querySelectorAll('.lay')[i],a=r.querySelector('h3').getBoundingClientRect(),d=r.querySelector('.lnk').getBoundingClientRect();return [r.querySelector('h3').textContent,a.top>64&&a.bottom<innerHeight&&a.left>=0&&a.right<=innerWidth,d.top>64&&d.bottom<=innerHeight&&d.left>=0]}", i)
                    cek(f'{w} {mode}: ketuk {nama} = isinya dan langkah berikutnya terlihat', k == [nama, True, True])
            pg.close()
    pg = b.new_page(viewport={'width': 393, 'height': 760}); pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(400); g = pg.locator('.hero .cta .ghost'); cek('393: "Lihat layanan" di layar pertama', g.is_visible() and g.bounding_box()['y'] + g.bounding_box()['height'] <= 760 and g.bounding_box()['height'] >= 44)
    g.click(); pg.wait_for_timeout(1600); cek('393: "Lihat layanan" sampai di lima lukisan', pg.locator('.pilih').evaluate("e=>getComputedStyle(e).opacity") == '1' and pg.evaluate("[...document.querySelectorAll('.pilih a')].every(a=>a.getBoundingClientRect().bottom<=innerHeight)"))
    cek('393: halaman lebih pendek dari 15 layar (tadinya 16,4)', pg.evaluate('document.documentElement.scrollHeight/innerHeight') < 15); pg.close()
    # -- semua lebar: halaman tidak bisa digeser ke samping, harga tetap di dalam kertasnya --
    pg = b.new_page(viewport={'width': 320, 'height': 900}); pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(500); lebar = {}
    for w in (320, 390, 600, 700, 717, 740, 768, 1000, 1100, 1280):
        pg.set_viewport_size({'width': w, 'height': 900}); pg.wait_for_timeout(150)
        lebar[w] = pg.evaluate("[document.documentElement.scrollWidth - innerWidth, Math.max(...[...document.querySelectorAll('.menu-paket')].map(e => e.scrollWidth - e.clientWidth))]")
    cek(f'320-1280: tidak bisa digeser ke samping {({w: v for w, v in lebar.items() if max(v) > 0} or "")}', all(max(v) <= 0 for v in lebar.values())); pg.close()
    # -- layar: tidak melebar, tombol WA di layar pertama, kelopak tidak melewati tulisan, tanpa galat --
    for w, h in ((320, 640), (360, 780), (768, 1024), (859, 1100), (1280, 800)):
        pg = b.new_page(viewport={'width': w, 'height': h}); err = []; pg.on('pageerror', lambda e: err.append(str(e)))
        pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(700)
        u = pg.evaluate('''() => { const k = (s) => document.querySelector(s).getBoundingClientRect(), g = document.querySelector('.hero .gugur')?.getBoundingClientRect();
          return { lebih: document.documentElement.scrollWidth - innerWidth, wa: k('.hero .btn.gold').bottom, kena: !!g && ['.hero h1', '.hero .lead', '.hero .cta'].some((s) => { const t = k(s); return t.bottom > g.top && t.right > g.left; }), lipat: [...document.querySelectorAll('.lipat')].map((d) => d.open) }; }''')
        cek(f'{w}: tidak melebar, tombol WA tanpa gulir, tanpa galat', u['lebih'] <= 0 and u['wa'] <= h and not err)
        cek(f'{w}: kelopak tidak melewati tulisan', not u['kena'])
        L = pg.evaluate("[...document.querySelectorAll('.lay')].map(d=>[d.querySelector('h3').getBoundingClientRect().height>0,d.open])")
        cek(f'{w}: lima nama layanan terlihat, penjelasannya terbuka', L == [[True, True]] * 5)
        cek(f'{w}: isi paket {"terbuka" if w >= 700 else "terlipat, bisa dibuka"}', u['lipat'] == [w >= 700] * 3)
        if w == 360:
            cek('360: kartu layanan sama tinggi', pg.evaluate("(()=>{const t=[...document.querySelectorAll('.lay>div')].map(e=>e.offsetHeight);return Math.max(...t)-Math.min(...t)})()") <= 2)
            cek('360: gambar layanan selebar kartunya', pg.evaluate("[...document.querySelectorAll('.lay')].every(d=>d.clientWidth-d.querySelector('.bk-l').clientWidth<=1)"))
            pg.locator('.faq-lain > summary').click(); cek('360: 9 pertanyaan terjangkau', sum(x.is_visible() for x in pg.locator('.faq details:not(.faq-lain) summary').all()) == 9)
            cek('360: tema lama tidak dipromosikan', not any(t in pg.locator('main').inner_text() for t in ('Modern Minimal', 'Keraton Jawa', 'Pixel Kenangan')) and pg.locator('img[src*="p7.webp"]').count() == 0)
            cek('360: tulisan "Lihat isi paket" terbaca di kartu marun', pg.evaluate("getComputedStyle(document.querySelector('.pc.hi .lipat>summary')).color") == 'rgb(255, 243, 220)')
            pg.locator('.lipat summary').first.click(); cek('360: isi paket muncul setelah diketuk', pg.locator('.lipat .isi').first.is_visible())
        pg.close()
    # -- rumah di tengah layar (laptop: di kanan, tidak tertimpa judul), diam maupun digulir; tombol WA tidak menutupi kartu undangan --
    for w, h in ((320, 640), (393, 852), (430, 932), (768, 1024), (900, 700), (1280, 800), (1920, 1000)):
        pg = b.new_page(viewport={'width': w, 'height': h}); pg.goto(f'{BASE}/website/', wait_until='domcontentloaded'); pg.wait_for_timeout(1300)
        U = "(()=>{const k=s=>document.querySelector(s).getBoundingClientRect(),r=k('.l2 img');return innerWidth>=700&&innerWidth>innerHeight?Math.max(0,k('.hero h1 em').left+k('.hero h1 em').width*.6-r.left):Math.abs(r.left+r.width/2-innerWidth/2)})()"
        d = pg.evaluate(U); pg.evaluate("scrollTo({top:120,behavior:'instant'})"); pg.wait_for_timeout(200); d2 = pg.evaluate(U) if w < h else d
        cek(f'{w}: rumah di tempatnya, bebas dari judul ({d:.1f} px, digulir {d2:.1f} px)', max(d, d2) <= 2)
        if w in (393, 430):
            pg.locator('#undangan .inv').scroll_into_view_if_needed(); pg.wait_for_timeout(700); cek(f'{w}: tombol WA mengambang tersembunyi di atas kartu undangan', not pg.locator('.wa-float').is_visible())
        pg.close()
    # -- layar lebar (pelajaran iPadBooth 26 Des): tablet tegak punya tepi lega dan gambar layanan besar; ikon kepala halaman berdekatan --
    for w, h in ((390, 844), (820, 1180), (1180, 820), (1440, 900)):
        pg = b.new_page(viewport={'width': w, 'height': h}); pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(900)
        r = pg.evaluate("()=>{const k=s=>document.querySelector(s).getBoundingClientRect(),a=k('.top [data-bunyi]'),j=k('#jeda'),n=k('#nav');return{tepi:k('#layanan .wrap').left,gbr:k('.lay .bk-l').width,sela:j.left-a.right,menu:a.left-n.right}}")
        if w >= 820: cek(f'{w}: tepi isi lega ({r["tepi"]:.0f} px)', r['tepi'] >= 28)
        if w == 820:
            t = pg.evaluate("()=>({isi:[...document.querySelectorAll('.lipat,.lay')].every(d=>d.open),k:[...document.querySelectorAll('.pc')].map(e=>{const r=e.getBoundingClientRect();return[Math.round(r.top),Math.round(r.width)]})})")
            cek(f'820: isi paket dan layanan terbuka semua, dua paket lain berdampingan {t["k"]}', t['isi'] and t['k'][0][0] == t['k'][2][0] and t['k'][1][1] > 700)
        x = pg.evaluate("()=>{const g=document.querySelector('.kontak .gugur');if(!g||!g.checkVisibility())return 'tidak ada';return getComputedStyle(g).maskImage}")
        cek(f'{w}: kuntum gugur tidak melewati tulisan kontak', x == 'tidak ada' or (w >= 860 and 'gradient' in x))  # perangkat ringan: kelopak memang tidak dipasang
        if w == 820: cek(f'820: gambar layanan besar ({r["gbr"]:.0f} px)', r['gbr'] >= 220)
        cek(f'{w}: ikon suara dan jeda berdekatan ({r["sela"]:.0f} px)', 0 <= r['sela'] <= 16)
        if w >= 860: cek(f'{w}: ikon suara dekat menu ({r["menu"]:.0f} px)', 0 <= r['menu'] <= 24)
        pg.close()
    # -- berjalan ke rumah: menggulir mendekatkan rumah; kurangi gerakan dan tombol jeda = gambar diam, tanpa jarak gulir tambahan untuk yang pertama --
    for diam in (False, True):
        pg = b.new_page(viewport={'width': 390, 'height': 844}, reduced_motion='reduce' if diam else 'no-preference'); pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(700)
        R = "(()=>document.querySelector('.l2 img').getBoundingClientRect().width)()"; T = "(()=>{const h=document.querySelector('.hero'),g=document.querySelector('.pilih');return h.offsetHeight-document.querySelector('.panggung').offsetHeight-(getComputedStyle(g).position=='sticky'?0:g.offsetHeight)})()"
        a = pg.evaluate(R); pg.evaluate("scrollTo({top:300,behavior:'instant'})"); pg.wait_for_timeout(250); z = pg.evaluate(R); t = pg.evaluate(T)
        if diam: cek('kurangi gerakan: rumah diam, tanpa jarak gulir tambahan', z == a and t == 0)
        elif pg.evaluate("document.documentElement.classList.contains('jalan-masuk')"):
            pg.evaluate("document.querySelector('#jeda').click()"); pg.wait_for_timeout(250); cek('digulir: rumah mendekat, tombol jeda menghentikannya', z > a * 1.2 and t > 300 and abs(pg.evaluate(R) - a) < 1)
            pg.evaluate("document.querySelector('#jeda').click()"); isi = pg.evaluate("""async () => { const k = [], h = document.querySelector('.hero'), T = h.offsetHeight - innerHeight; for (const p of [.5, .75, 1]) { scrollTo({ top: p * T, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 200)); k.push([getComputedStyle(document.querySelector('.pintu')).visibility, getComputedStyle(document.querySelector('.ruang')).visibility]); } return k.flat().join() }""")
            cek('masuk rumah: pintu tampil, ruang hijau di baliknya, lalu tinggal ruangnya', isi == 'visible,visible,visible,visible,hidden,visible')
            pg.evaluate("scrollTo({top:0,behavior:'instant'})"); pg.wait_for_timeout(200); pg.evaluate("scrollTo({top:7000,behavior:'instant'})"); pg.wait_for_timeout(300); cek('melompat jauh ke bawah: bilah atas memakai warna gelap', not pg.evaluate("document.body.classList.contains('siang')"))
            for w, h in ((393, 852), (1440, 900)):
                pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(200)
                geser = pg.evaluate("""async () => { const h = document.querySelector('.hero'), T = h.offsetHeight - document.querySelector('.panggung').offsetHeight, k = []; for (const p of [.18, .22, .26, .36]) { scrollTo({ top: p * T, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 200)); const a = document.querySelector('.l2 img').getBoundingClientRect(), b = document.querySelector('.pintu').getBoundingClientRect(); k.push([Math.abs(a.left + a.width * .5 - b.left - b.width / 2), Math.abs(a.top + a.height * .7409 - b.top - b.height / 2), 300 * Math.abs(a.height * .1182 / (b.height * .52) - 1)]); } return k }""")
                cek(f'{w}: pintu kecil di rumah = pintu besar, titik dan besarnya sama selama mendekat ({max(map(max, geser)):.1f})', max(map(max, geser)) < 5)
        pg.close()
    # -- kotak sejenis sama tinggi dan setangkup kiri-kanan (pemilik 27 Des: "kurang simetris beberapa kotak teks") --
    for w, h in ((390, 844), (820, 1180), (1440, 900)):
        pg = b.new_page(viewport={'width': w, 'height': h}, reduced_motion='reduce'); pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(700)
        r = pg.evaluate('''() => { const k = (s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility()).map((e) => e.getBoundingClientRect()), beda = (a) => a.length ? Math.max(...a) - Math.min(...a) : 0, j = {};
          for (const s of ['.lay .plat', '.pilih .plat', '.ic .plat', '.meja', '.steps>li>div', '.faq summary']) { const r = k(s); j[s] = innerWidth >= 700 && innerWidth < 1000 && s == '.meja' ? beda([r[0].height, r[2].height]) : beda(r.map((x) => x.height)); }
          if (innerWidth >= 1000) j.paket = beda(k('.menu-paket').map((x) => x.height));
          j.papan = Math.max(...k('.sh,.tanya,.svc,.nama-kalian,.dinding').map((x) => Math.abs(x.left - (innerWidth - x.right)))); return j; }''')
        cek(f'{w}: kotak sejenis sama tinggi dan setangkup {({a: round(c) for a, c in r.items() if c > 2}) or ""}', all(c <= 2 for c in r.values())); pg.close()
    # -- bagian berhias tidak bisa tergulir ke samping di dalamnya (25 Des: formulir pernah tergeser 30 px sesudah Kirim) --
    pg = b.new_page(viewport={'width': 390, 'height': 844}); pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(900)
    for s in ('.hero', '.kontak'):
        g = pg.evaluate("s=>{const e=document.querySelector(s),i=document.createElement('i');i.style.cssText='position:absolute;left:100%;top:0;width:60px;height:9px';e.append(i);e.scrollLeft=50;const x=e.scrollLeft;i.remove();return x}", s)
        cek(f'{s}: isi tidak bisa tergeser ke samping ({g})', g == 0)
    pg.close()
    import datetime as T
    HARI = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']
    for hari, tg, bl, th in re.findall(r'(SENIN|SELASA|RABU|KAMIS|JUMAT|SABTU|MINGGU) · (\d\d) · (\d\d) · (\d{4})', Path('mockups/produk.html').read_text(encoding='utf-8')):
        cek(f'sumber gambar: {tg}-{bl}-{th} memang hari {hari.title()}', HARI[T.date(int(th), int(bl), int(tg)).weekday()] == hari.title())
    # -- huruf: dari situs sendiri, termuat, dan halaman tidak bergeser walau huruf datang terlambat --
    for hal, wajib in (('/website/', {'DM Serif Display', 'Jost', 'Cormorant Garamond'}), ('/produk/undangan-digital/', {'DM Serif Display', 'Jost'})):
        pg = b.new_page(viewport={'width': 360, 'height': 780}); luar = []; pg.on('request', lambda r: 'fonts.g' in r.url and luar.append(r.url))
        pg.route('**/*.woff2', lambda r: (pg.wait_for_timeout(350), r.continue_())); pg.route('**/*.mp4', lambda r: r.abort())
        pg.add_init_script("window.geser=0;new PerformanceObserver(l=>{for(const e of l.getEntries())if(!e.hadRecentInput)geser+=e.value}).observe({type:'layout-shift',buffered:true})")
        pg.goto(BASE + hal, wait_until='domcontentloaded'); pg.wait_for_timeout(2600)
        ada = set(pg.evaluate("[...document.fonts].filter(f=>f.status=='loaded').map(f=>f.family.replace(/[\"']/g,''))")); g = pg.evaluate('geser')
        cek(f'{hal}: huruf merek termuat, tanpa server luar', wajib <= ada and not luar); cek(f'{hal}: pergeseran {g:.3f} <= 0.1', g <= .1); pg.close()
    # -- galeri contoh undangan: merek dan jalan kembali di layar pertama, tidak melebar, semua gambar termuat --
    for w, h in ((320, 640), (375, 812), (820, 1180), (1180, 820)):
        pg = b.new_page(viewport={'width': w, 'height': h}); pg.goto(f'{BASE}/produk/undangan-digital/'); pg.wait_for_timeout(500)
        pg.evaluate("document.querySelectorAll('main img').forEach(i=>i.loading='eager')"); pg.wait_for_timeout(900)
        u = pg.evaluate("""() => ({ lebih: document.documentElement.scrollWidth - innerWidth, atas: ['.merek', '.atas .balik'].every((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.top >= 0 && r.bottom < 90 && r.height >= 44; }),
          gambar: [...document.querySelectorAll('main a')].every((a) => a.querySelector('img')?.naturalWidth > 0), kartu: document.querySelector('main a').getBoundingClientRect().top < innerHeight / 2 })""")
        cek(f'galeri {w}: tidak melebar, merek + Kembali di atas, gambar termuat, kartu pertama terlihat', u['lebih'] <= 0 and u['atas'] and u['gambar'] and u['kartu']); pg.close()
    # -- Lagu Acara tanpa tautan lengkap: ada merek dan jalan keluar yang berguna; sinyal putus: bisa dicoba lagi --
    for w, h in ((320, 640), (375, 812), (820, 1180), (1180, 820)):
        pg = halaman(viewport={'width': w, 'height': h}); pg.goto(f'{BASE}/produk/vinyl-player/'); pg.wait_for_selector('.dk-gagal h1')
        T = pg.locator('.dk-gagal div a, .dk-gagal div button').all_inner_texts()
        cek(f'lagu {w}: tautan tidak lengkap = contoh + website, tanpa Coba lagi, tidak melebar', T == ['Dengar contohnya', 'Lihat Atelier Dua Kenari'] and pg.locator('.pintu .merek').is_visible() and pg.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        pg.close()
    pg = halaman(viewport={'width': 375, 'height': 812}); n = []; jawab = {'isi': None}
    def server(r):
        n.append(1); r.abort() if jawab['isi'] is None else r.fulfill(status=200, content_type='application/json', body=jawab['isi'])
    pg.route('**/*supabase.co/**', server); pg.goto(f'{BASE}/produk/vinyl-player/?e=contoh-x&k=abcdefghij'); pg.wait_for_selector('.dk-gagal button')
    sebelum = len(n); pg.locator('.dk-gagal button').click(); pg.wait_for_timeout(400)
    cek('lagu: sinyal putus = Coba lagi memanggil server lagi tanpa memuat ulang halaman', len(n) > sebelum and pg.locator('.dk-gagal button').inner_text() == 'Coba lagi')
    jawab['isi'] = 'null'; pg.locator('.dk-gagal button').click(); pg.wait_for_function("document.querySelector('.dk-gagal h1').textContent.includes('tidak berlaku')")
    cek('lagu: tautan kedaluwarsa = tanpa Coba lagi', pg.locator('.dk-gagal button').count() == 0)
    pg.locator('.dk-gagal a').first.click(); pg.wait_for_selector('#daftar li[data-i]')
    cek('lagu: "Dengar contohnya" membuka pemutar contoh', pg.locator('#gagal').is_hidden() and pg.locator('.sampul').is_visible()); pg.close()
    # -- tujuh contoh undangan: 4 + 3 di tablet tegak, sebaris di layar lebar --
    for w, mau in ((820, [4, 3]), (1180, [7])):
        pg = b.new_page(viewport={'width': w, 'height': 900}); pg.goto(f'{BASE}/website/'); pg.wait_for_timeout(500)
        L = pg.evaluate("Object.values([...document.querySelectorAll('.ic')].reduce((o,e)=>{const y=Math.round(e.offsetTop/90);o[y]=(o[y]||0)+1;return o},{}))")
        cek(f'website {w}: contoh undangan tersusun {mau}', L == mau); pg.close()
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
