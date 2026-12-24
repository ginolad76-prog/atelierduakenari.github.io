# Ikon dasbor Kenari dengan pola ikon Koi yang sudah disetujui pemilik (koi.dkandco.id/kasir/ikon-180.png):
# latar polos satu warna, bingkai emas tipis, medali logo di sepertiga atas, SATU kata besar krem, kata kecil emas diapit garis.
# Jalankan di folder berisi konten/aset/logo-ig-avatar.png (huruf: Bahnschrift bawaan Windows).
# Logo = "dk + kepala kenari" dari konten/aset/logo-ig-avatar.png (tidak digambar ulang).
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
MARUN, MARUN_GELAP, KREM, EMAS = (94, 28, 38), (70, 18, 27), (251, 246, 236), (210, 169, 85)
S = 2048  # gambar besar lalu dikecilkan supaya tajam
def huruf(ukuran, gaya=b'Bold Condensed'):
    f = ImageFont.truetype('C:/Windows/Fonts/bahnschrift.ttf', ukuran); f.set_variation_by_name(gaya); return f
def ikon(besar, kecil, aman=False):
    im = Image.new('RGB', (S, S), MARUN); d = ImageDraw.Draw(im)
    # cahaya lembut di atas (seperti ikon Koi), tetap satu warna
    g = Image.new('L', (S, S), 0); ImageDraw.Draw(g).ellipse((-S * .3, -S * .55, S * 1.3, S * .55), fill=40); g = g.filter(ImageFilter.GaussianBlur(S * .08))
    im.paste(Image.new('RGB', (S, S), (130, 50, 60)), (0, 0), g)
    k = 0.80 if aman else 1.0  # maskable: semua isi masuk lingkaran 80%
    c = S / 2; j = lambda v: c + (v - c) * k
    if not aman:
        t = S * .045; d.rounded_rectangle((t, t, S - t, S - t), radius=S * .17, outline=EMAS, width=int(S * .009))
    # medali: lingkaran marun gelap bercincin emas, isi logo asli (dk krem + kenari emas)
    r = S * .2 * k; cy = j(S * .31)
    d.ellipse((c - r, cy - r, c + r, cy + r), fill=MARUN_GELAP, outline=EMAS, width=int(S * .008))
    logo = Image.open('logo-ig-avatar.png').convert('RGB').crop((190, 270, 890, 800))  # tanda + sedikit latar marun asli
    lw = int(r * 1.5); lh = int(logo.height * lw / logo.width); logo = logo.resize((lw, lh), Image.LANCZOS)
    lg = Image.open('logo-ig-avatar.png').convert('RGB'); bgc = lg.getpixel((5, 5))
    # ganti latar marun logo dengan marun gelap medali, supaya tidak terlihat kotak
    import numpy as np
    a = np.array(logo).astype(float); bg = np.array(bgc, float); tgt = np.array(MARUN_GELAP, float)
    dist = np.sqrt(((a - bg) ** 2).sum(-1, keepdims=True)); w = np.clip(dist / 80, 0, 1)
    logo = Image.fromarray((a * w + tgt * (1 - w)).astype('uint8'))
    im.paste(logo, (int(c - lw / 2), int(cy - lh / 2 + r * .05)))
    # kata besar
    fb = huruf(int(S * .25 * k))
    while d.textlength(besar, font=fb) > S * .74 * k: fb = huruf(fb.size - 8)
    yb = j(S * .555); d.text((c, yb), besar, font=fb, fill=KREM, anchor='mt')
    # kata kecil emas diapit garis
    fk = huruf(int(S * .1 * k), b'SemiBold'); yk = j(S * .83)
    d.text((c, yk), kecil, font=fk, fill=EMAS, anchor='mm')
    lebar = d.textlength(kecil, font=fk) / 2 + S * .04 * k; gl = S * .07 * k
    for s in (-1, 1): d.line((c + s * lebar, yk, c + s * (lebar + gl), yk), fill=EMAS, width=int(S * .008))
    return im
if __name__ == '__main__':
    for nama, besar, kecil in [('K1', 'ADMIN', 'KENARI'), ('K2', 'KENARI', 'ADMIN')]:
        for u in (180, 192, 512): ikon(besar, kecil).resize((u, u), Image.LANCZOS).save(f'ikon-{nama}-{u}.png')
        ikon(besar, kecil, aman=True).resize((512, 512), Image.LANCZOS).save(f'ikon-{nama}-maskable-512.png')
    print('ok')
