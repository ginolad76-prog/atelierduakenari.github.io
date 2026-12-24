# Uji gambar tautan (WhatsApp dll.) halaman yang dibagikan. Tanpa browser. Dari akar repo: python website/tes/uji-tautan.py
import re, struct, subprocess, sys
from pathlib import Path
hasil = []; dipakai = set()
def cek(nama, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + nama)
def ukuran(b):
    i = 2
    while b[i] == 0xFF and b[i + 1] not in (0xC0, 0xC2): i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    h, w = struct.unpack('>HH', b[i + 5:i + 9]); return w, h
for f in subprocess.run(['git', 'grep', '-l', 'bersama/tautan/', '--', 'produk/*.html'], capture_output=True, text=True).stdout.split():
    kepala = Path(f).read_text(encoding='utf-8').split('</head>')[0]; a = lambda k: re.search(rf'property="og:{k}" content="([^"]+)"', kepala)
    g = a('image')[1].replace('https://kenari.dkandco.id/', ''); dipakai.add(Path(g).name)
    cek(f'{f}: judul + keterangan pendek, tanpa og:url (tautannya berkode)', len(a('title')[1]) <= 65 and len(a('description')[1]) <= 90 and not a('url'))
    b = Path(g).read_bytes(); cek(f'  {g} 1200x630 dan < 300 KB', ukuran(b) == (1200, 630) and len(b) < 300_000)
cek(f'16 halaman memakai 10 gambar ({len(hasil) // 2}, {len(dipakai)})', len(hasil) // 2 == 16 and dipakai == {p.name for p in Path('produk/bersama/tautan').glob('*.jpg')})
print(f'\n{sum(hasil)}/{len(hasil)} lolos'); sys.exit(0 if all(hasil) else 1)
