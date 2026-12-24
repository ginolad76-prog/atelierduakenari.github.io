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
with sync_playwright() as p:
    b = p.chromium.launch(channel=None if os.environ.get('CHROME') else 'chrome', executable_path=os.environ.get('CHROME') or None)
    pg = b.new_page(viewport={'width': 360, 'height': 780}); pg.goto(f'{BASE}/'); pg.wait_for_url('**/website/', timeout=8000)
    cek('akar tetap mengalihkan ke website/', pg.locator('h1').first.is_visible())
    # -- layar --
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
