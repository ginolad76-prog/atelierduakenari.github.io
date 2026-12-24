# Ikon layar utama dasbor Kenari dari tanda merek yang sudah ada. Jalankan di folder sumber (butuh logo-ig-avatar.png & kenari-siluet.png dari konten/aset dan brand/logo-exploration): python buat-ikon.py
import numpy as np
from PIL import Image
from scipy import ndimage
MARUN, KREM, EMAS, TINTA = (94, 28, 38), (251, 246, 236), (210, 169, 85), (28, 20, 16)
im = np.array(Image.open('logo-ig-avatar.png').convert('RGB')).astype(float)
bg = im[5, 5]
# pisahkan campuran 3 warna per piksel (latar, krem, emas) supaya tepi halus tetap benar
K, E = np.array(KREM, float) - bg, np.array(EMAS, float) - bg
M = np.array([[K @ K, K @ E], [K @ E, E @ E]]); Mi = np.linalg.inv(M)
P = im - bg; w = np.stack([P @ K, P @ E], -1) @ Mi.T
w = np.clip(w, 0, 1); tot = w.sum(-1, keepdims=True); w = np.where(tot > 1, w / tot, w)
a_krem, a_emas = w[..., 0], w[..., 1]
burung = ndimage.binary_fill_holes(a_emas > .5)
a_mata = np.clip(burung.astype(float) - a_emas, 0, 1) * (np.indices(burung.shape)[1] < 800)  # lubang mata saja
y0, y1, x0, x1 = 299, 768, 222, 862
def tanda(latar, huruf, mata):  # potong tanda dk+burung jadi RGBA di atas transparan
    sub = lambda a: a[y0:y1, x0:x1, None]
    rgb = sub(a_krem) * huruf + sub(a_emas) * EMAS + sub(a_mata) * mata
    a = np.clip(sub(a_krem) + sub(a_emas) + sub(a_mata), 0, 1)
    rgb = np.where(a > 0, rgb / np.maximum(a, 1e-6), 0)
    return Image.fromarray(np.dstack([rgb, a * 255]).astype('uint8'), 'RGBA')
sil = np.array(Image.open('kenari-siluet.png').convert('L')) < 128
lab, n = ndimage.label(sil); besar = np.argmax(np.bincount(lab.ravel())[1:]) + 1
sil = lab == besar; ys, xs = np.where(sil); sil = sil[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
def ikon(arah, ukuran, lebar=0.64):
    S = 1024
    kanvas = Image.new('RGBA', (S, S), (*(KREM if arah == 'A' else TINTA), 255))
    if arah == 'A': m = tanda(KREM, np.array(MARUN, float), np.array(MARUN, float))
    else:
        m = Image.fromarray((sil * 255).astype('uint8'), 'L'); g = Image.new('RGBA', m.size, (*EMAS, 255)); g.putalpha(m); m = g
    w = int(S * lebar); h = int(m.height * w / m.width)
    if h > S * lebar: h = int(S * lebar); w = int(m.width * h / m.height)
    m = m.resize((w, h), Image.LANCZOS)
    kanvas.alpha_composite(m, ((S - w) // 2, (S - h) // 2 + (8 if arah == 'A' else 0)))
    return kanvas.convert('RGB').resize((ukuran, ukuran), Image.LANCZOS)
if __name__ == '__main__':
    for arah in 'AB':
        for u in (180, 192, 512): ikon(arah, u).save(f'ikon-{arah}-{u}.png')
    print('ok')
