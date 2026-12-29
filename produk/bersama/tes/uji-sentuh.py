# Efek sentuh tidak boleh ikut gaya "span" milik tombol (ikon menu website pernah jadi 3 garis, tombol jepret Digicam tertutup warna),
# ketikan yang belum terkirim tidak boleh muncul di undangan pasangan lain, dan pesan gagal terbaca di tema gelap.
# Mode contoh / server tiruan: TIDAK ke database asli.   python produk/bersama/tes/uji-sentuh.py http://127.0.0.1:<port> [folder-gambar]
import re, sys
from playwright.sync_api import sync_playwright
B = sys.argv[1]; OUT = sys.argv[2] if len(sys.argv) > 2 else None; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
RIAK = '''(e) => { const w = e.querySelector('.sentuh-wadah'); if (!w) return 'efek sentuh tidak terpasang'; const c = getComputedStyle(w);
  return c.position === 'absolute' && c.backgroundColor === 'rgba(0, 0, 0, 0)' && c.borderTopWidth === '0px' && c.opacity === '1' && Math.abs(w.offsetHeight - e.clientHeight) < 4 ? '' : `${c.position} ${c.backgroundColor} ${w.offsetHeight}/${e.clientHeight}`; }'''
KONTRAS = '''(e) => { const L = (c) => { const [r, g, b] = c.match(/[\\d.]+/g).slice(0, 3).map((x) => (x /= 255) <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  const t = document.createElement('i'); t.style.color = 'var(--bg)'; document.body.append(t); const k = [L(getComputedStyle(e).color), L(/^rgb\\(/.test(getComputedStyle(e).backgroundColor) ? getComputedStyle(e).backgroundColor : getComputedStyle(t).color)].sort((a, b) => b - a); t.remove(); return (k[0] + .05) / (k[1] + .05); }'''
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome', args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    c = b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, service_workers='block')
    c.route('**/undangan-digital/config.js', lambda r: r.fulfill(body='window.UNDANGAN_CONFIG={};', content_type='text/javascript'))
    c.route(re.compile(r'^https://'), lambda r: r.abort())
    g = c.new_page(); g.set_default_timeout(15000)
    def foto(n):
        if OUT: g.screenshot(path=f'{OUT}/sentuh-{n}.png')
    g.goto(B + '/website/'); g.tap('#menu'); g.wait_for_timeout(700); g.tap('#menu'); g.wait_for_timeout(700)
    x = g.eval_on_selector('#menu', RIAK); foto('menu'); cek('ikon menu website tetap dua garis setelah ditekan', not x, x)
    g.goto(B + '/produk/qr-digicam/?e=contoh-kampung-pesta'); g.tap('#agree'); g.wait_for_selector('#shutter:not([disabled])'); g.wait_for_timeout(800); foto('jepret-sebelum')
    g.tap('#shutter'); g.wait_for_timeout(4000); x = g.eval_on_selector('#shutter', RIAK); foto('jepret-sesudah'); cek('tombol jepret Digicam tidak tertutup efek sentuh', not x, x)
    def undangan(s): g.goto(B + f'/produk/undangan-digital/u/?e=contoh-{s}'); g.click('#open', timeout=20000); g.wait_for_selector('#wish-form', state='visible', timeout=25000)
    undangan('gebyok-asri'); g.fill('#wish-text', 'Untuk Sekar dan Wisnu'); g.wait_for_timeout(300)
    undangan('serambi-malam'); cek('ketikan tidak pindah ke undangan pasangan lain', g.input_value('#wish-text') == '', g.input_value('#wish-text'))
    g.fill('#wish-text', ''); g.click('#wish-btn'); g.wait_for_selector('#wish-err', state='visible'); k = g.eval_on_selector('#wish-err', KONTRAS); g.eval_on_selector('#wish-err', "e => e.scrollIntoView({ block: 'center' })"); g.wait_for_timeout(500); foto('galat-gelap')
    cek('pesan gagal terbaca di Serambi Malam (kontras 4,5)', k >= 4.5, f'{k:.1f}')
    undangan('gebyok-asri'); cek('ketikan sendiri tetap tersimpan', g.input_value('#wish-text') == 'Untuk Sekar dan Wisnu', g.input_value('#wish-text')); b.close()
print(f'{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
