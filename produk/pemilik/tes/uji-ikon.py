# Uji ikon layar utama dasbor pemilik: manifest terbaca, ikon ada dengan ukuran benar, nama pendek, judul iPhone.
# Tanpa browser dan tanpa pustaka tambahan. Jalankan dari akar repo: python produk/pemilik/tes/uji-ikon.py
import json, re, struct, sys
from pathlib import Path
D = Path('produk/pemilik')
hasil = []
def cek(nama, ok):
    hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama)
def png(p):  # (lebar, tinggi, punya_alfa)
    b = Path(p).read_bytes()
    if b[:8] != b'\x89PNG\r\n\x1a\n': return None
    w, h, _, warna = struct.unpack('>IIBB', b[16:26])
    return w, h, warna in (4, 6)
m = json.loads((D / 'manifest.webmanifest').read_text(encoding='utf-8'))
cek(f'nama pendek "{m["short_name"]}" maks. 12 huruf', 0 < len(m['short_name']) <= 12)
cek('start_url & scope di dalam dasbor', m['start_url'].startswith('./') and m['scope'] == './')
for i in m['icons']:
    p = D / i['src']; info = png(p) if p.exists() else None
    w = int(i['sizes'].split('x')[0])
    cek(f'{i["src"]} ({i.get("purpose", "any")}) ada, {w}x{w}, tanpa transparan', info and info[:2] == (w, w) and not info[2])
cek('ada ikon maskable 512', any(i.get('purpose') == 'maskable' and i['sizes'] == '512x512' for i in m['icons']))
html = (D / 'index.html').read_text(encoding='utf-8')
apple = re.search(r'rel="apple-touch-icon" href="([^"]+)"', html)
info = png(D / apple.group(1)) if apple and (D / apple.group(1)).exists() else None
cek('ikon iPhone 180x180 tanpa transparan', info and info[:2] == (180, 180) and not info[2])
cek('judul di bawah ikon iPhone = nama pendek', f'name="apple-mobile-web-app-title" content="{m["short_name"]}"' in html)
print(f'\n{sum(hasil)}/{len(hasil)} lolos')
sys.exit(0 if all(hasil) else 1)
