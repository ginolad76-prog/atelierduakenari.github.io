# Tema pilihan pelanggan (theme.layar) di semua layar tamu: warnanya dipakai DAN semua tulisan + kotak isian terbaca,
# untuk tema terang dan gelap. Server tiruan: TIDAK ke database asli.
# python produk/bersama/tes/uji-tema-layar.py http://127.0.0.1:<port> [folder-gambar]
import re, sys
from playwright.sync_api import sync_playwright
BASE = sys.argv[1] + '/produk/'; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
DASAR = {'bg': '#F4EDE0', 'fg': '#3A2A20', 'accent': '#5A1414', 'card': '#FBF6EC', 'font_display': 'Cormorant SC', 'font_body': 'EB Garamond', 'warna': 'marun'}
HURUF = {'font_display': 'Fredoka', 'font_body': 'Fredoka', 'hiasan': 'polos'}
LAYAR = {'terang': {'bg': '#FFD9E6', 'fg': '#230410', 'accent': '#C2185B', 'card': '#FFEEF4', **HURUF}, 'gelap': {'bg': '#12204A', 'fg': '#F7F0E0', 'accent': '#D2A955', 'card': '#2A365C', **HURUF}}
TV = {'width': 1280, 'height': 720}; HP = {'width': 390, 'height': 760}
HAL = [('Kamera tamu', 'qr-digicam/?e=rina-budi&k=qrdigi12', HP), ('Kenangan Saya', 'tamu/?e=rina-budi', HP), ('Kirim ucapan', 'buku-tamu-digital/tulis/?e=rina-budi&k=qrtamu12', HP),
       ('Penerima tamu', 'buku-tamu-digital/checkin/?e=rina-budi', HP), ('HP penerima tamu', 'buku-tamu-digital/hp/?e=rina-budi', HP), ('Buku tamu TV', 'buku-tamu-digital/tv/?e=rina-budi&k=qrtamu12', TV),
       ('Telepon', 'telepon-pesan-suara/?e=rina-budi', HP), ('Pesan suara jauh', 'telepon-pesan-suara/jauh/?e=rina-budi&k=jauh1234', HP), ('Lagu Acara', 'vinyl-player/?e=rina-budi&k=dengar12', HP),
       ('Serah terima', 'serah-terima/?d=tautan-kenangan-1234', HP), ('Booth', 'ipadbooth-acara/uji/', TV)]
# Kontras tiap tulisan yang terlihat terhadap warna di belakangnya. Di atas gambar, gradasi, atau langit malam TV (canvas) tidak bisa dihitung: dilewati, dinilai dari potret layar.
BACA = '''() => {
  const w = (c) => { let v = (c.match(/[\\d.]+/g) || [0, 0, 0, 0]).map(Number); if (/^color\\(srgb/.test(c)) v = [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1]; return [v[0], v[1], v[2], v[3] ?? 1]; };
  const L = (c) => { const [r, g, b] = c.slice(0, 3).map((x) => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const belakang = (e) => { const lapis = []; for (let a = e; a; a = a.parentElement) { const s = getComputedStyle(a), c = w(s.backgroundColor); if (s.backgroundImage !== 'none' && a !== document.body && a !== document.documentElement) return null; if (a === document.body && a.classList.contains('scene-dark')) return null; if (c[3] > 0) lapis.push(c); if (c[3] >= 1) break; }
    return lapis.reverse().reduce((b, c) => b.map((x, i) => x * (1 - c[3]) + c[i] * c[3]), [255, 255, 255]); };
  const kontras = (e) => { const b = belakang(e); if (!b) return 99; const t = w(getComputedStyle(e).color), k = [L(t.slice(0, 3).map((x, i) => x * t[3] + b[i] * (1 - t[3]))), L(b)].sort((x, y) => y - x); return (k[0] + .05) / (k[1] + .05); };
  const tampak = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > 0 && r.top < innerHeight && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest('script, style, svg, :disabled, [aria-hidden=true]'); };
  const buruk = [], sudah = new Set(), jalan = document.createTreeWalker(document.body, 4); let n;
  while ((n = jalan.nextNode())) { const e = n.parentElement; if (!n.data.trim() || sudah.has(e) || !tampak(e)) continue; sudah.add(e); const s = getComputedStyle(e), px = parseFloat(s.fontSize), k = kontras(e); if (k < (px >= 24 || (px >= 18.6 && +s.fontWeight >= 700) ? 3 : 4.5)) buruk.push(`"${n.data.trim().slice(0, 30)}" ${k.toFixed(1)}`); }
  for (const e of document.querySelectorAll('input:not([type=checkbox], [type=radio], [type=file], [type=range], [type=color]), textarea, select')) if (tampak(e) && kontras(e) < 4.5) buruk.push(`ketikan di #${e.id} ${kontras(e).toFixed(1)}`);
  return buruk;
}'''
H = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
CFG = "{SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}}"; CFG_BOOTH = "{supabaseUrl:'https://stub.test',supabaseKey:'x',r2SignUrl:'https://stub.test/r2',skema:{},merek:'dk'}"
def acara(layar):
    ev = {'slug': 'rina-budi', 'style': 'gebyok-asri', 'names': ['Rina', 'Budi'], 'title': 'Rina & Budi', 'date': '2027-06-06T10:00:00+08:00', 'timezone': 'Asia/Makassar', 'city': 'Samarinda', 'label': 'Pernikahan', 'theme': {**DASAR, 'layar': layar},
          'paket': {'qr-digicam': {'pilihan': 'album-tv'}, 'telepon-pesan-suara': {'pilihan': 'satu'}, 'buku-tamu-digital': {'pilihan': 'tv'}, 'ipadbooth-acara': {'pilihan': 'cetak'}, 'vinyl-player': {'pilihan': 'x'}, 'kuis-pengantin': {'pilihan': 'x'}}}
    lagu = [{'id': f't{i}', 'title': f'Lagu {i}', 'artist': 'Dua Kenari', 'duration_ms': 200000, 'moment': 'Dansa', 'r2_key': f'{i}.mp3', 'cover_key': None} for i in (1, 2)]
    sampul = {k: ev[k] for k in ('names', 'theme', 'style', 'label')}
    return {'get_event': ev, 'delivery_cover': sampul, 'booth_event': {'style': ev['style'], 'config': ev}, 'vinyl_public': {'phase': 'live', 'now_playing': None, 'tracks': lagu, 'event': {**ev, 'vinyl': {'pesan_sambut': 'Terima kasih sudah datang.', 'gaya': 'acara'}}}}
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    for nama_tema, layar in LAYAR.items():
        data = acara(layar); rgb = [int(layar['bg'][i:i + 2], 16) for i in (1, 3, 5)]
        def server(r):
            u = r.request.url; fn = u.split('/rpc/')[-1].split('?')[0] if '/rpc/' in u else ''
            r.fulfill(json=data.get(fn) if fn else [], headers=H)
        for nama, url, ukuran in HAL:
            c = b.new_context(viewport=ukuran, reduced_motion='reduce', service_workers='block'); errs = []
            c.add_init_script("localStorage.setItem('dk.booth.pasang', JSON.stringify({slug:'rina-budi',code:'boothuji'}))")
            c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body=f'window.UNDANGAN_CONFIG={CFG};', content_type='text/javascript'))
            c.route('**/ipadbooth-acara/config.js', lambda r: r.fulfill(body=f'window.BOOTH_CONFIG={CFG_BOOTH};', content_type='text/javascript'))
            c.route('https://stub.test/**', server); c.route(re.compile(r'https://(?!stub\.test)'), lambda r: r.abort())
            pg = c.new_page(); pg.on('pageerror', lambda e: errs.append(str(e)[:120])); pg.goto(BASE + url)
            try: pg.wait_for_function("getComputedStyle(document.documentElement).getPropertyValue('--tema-bg').trim().toUpperCase() === %r" % layar['bg'], timeout=8000); tema = True
            except Exception: tema = False
            pg.wait_for_timeout(700); buruk = pg.evaluate(BACA)
            if OUT: pg.screenshot(path=f"{OUT}/tema-layar-{nama_tema}-{re.sub(r'[^a-z]+', '-', nama.lower())}.png")
            cek(f'{nama_tema}: {nama} memakai warna pelanggan', tema)
            cek(f'{nama_tema}: {nama} semua tulisan terbaca', not buruk, buruk[:5]); cek(f'{nama_tema}: {nama} tanpa error', not errs, errs[:2]); c.close()
    b.close()
print(f'{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
