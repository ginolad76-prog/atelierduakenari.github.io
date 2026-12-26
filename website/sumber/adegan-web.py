# Adegan pembuka website Kenari dari lapisan taman bebas pustaka (RANCANGAN/undangan/rangkai_taman_bebas.py <png> <folder>).
# python adegan-web.py <folder-lapisan> <folder-keluaran>
import sys
import numpy as np
from PIL import Image
L, O = sys.argv[1], sys.argv[2]
buka = lambda n: Image.open(f'{L}/{n}.png').convert('RGBA')
W, H = 1080, 1920
# belakang: tanpa langit (langitnya = marun halaman), dibuat senja, jendela tetap menyala
b = Image.new('RGBA', (W, H))
for n in ('01-jauh', '02-pohon-hijau', '03-pohon-marun', '04-rumah', '05-tanah', '06-semak'): b.alpha_composite(buka(n))
a = np.asarray(b).astype(float); r, g, bl = a[..., 0], a[..., 1], a[..., 2]
nyala = np.clip((r - bl - 62) / 40, 0, 1) * np.clip((g - 120) / 40, 0, 1)
rumah = np.zeros((H, W)); rumah[800:1130, 110:970] = 1; nyala = (nyala * rumah)[..., None]
senja = a[..., :3] * np.array([.78, .69, .63]) + np.array([16, 2, 6])
a[..., :3] = senja * (1 - nyala) + np.array([255, 205, 118]) * nyala
b = Image.fromarray(np.clip(a, 0, 255).astype('uint8'), 'RGBA').crop((0, 560, W, 1800))
b.resize((900, round(b.height * 900 / W)), Image.LANCZOS).save(f'{O}/adegan-taman.webp', quality=55, alpha_quality=70, method=6)
# depan: sepasang kenari direnggangkan (memberi tempat HP contoh di tengah) + bunga
k = buka('09-kenari'); d = Image.new('RGBA', (W, H)); G = 95
kiri, kanan = k.crop((0, 0, 543, H)), k.crop((543, 0, W, H))
d.alpha_composite(kiri.crop((G, 0, 543, H)), (0, 0)); d.alpha_composite(kanan.crop((0, 0, W - 543 - G, H)), (543 + G, 0))
d.alpha_composite(buka('10-taman')); d = d.crop((0, 1330, W, H))
d.resize((960, round(d.height * 960 / W)), Image.LANCZOS).save(f'{O}/adegan-kenari.webp', quality=74, alpha_quality=85, method=6)
for n in ('adegan-taman', 'adegan-kenari'): print(n, Image.open(f'{O}/{n}.webp').size)
