"""Membuat file CONTOH untuk mockup halaman serah terima (foto, buku tamu, poster, pesan suara, film).
Jalankan:  python contoh/buat-contoh.py   (butuh Pillow + ffmpeg). Semua file diberi label CONTOH.
"""
import json, math, random, re, subprocess, shutil, sys, zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).parent
OUT = HERE / "media"
FONTS = Path("C:/Windows/Fonts")
random.seed(7)

SLUG = "contoh-jawa"
PRODUK = HERE.parent.parent
BASE = json.loads((HERE / f"{SLUG}.base.json").read_text(encoding="utf-8"))
# Satu sumber acara: nama, tanggal, gaya, dan tema dari Undangan Digital.
ACARA = json.loads((PRODUK / "undangan-digital" / "events" / f"{SLUG}.json").read_text(encoding="utf-8"))
css = (PRODUK / "undangan-digital" / "themes" / ACARA["style"] / "theme.css").read_text(encoding="utf-8")
T = {k: (re.search(rf"--{k}:(#[0-9A-Fa-f]{{6}})", css) or [None, d])[1] for k, d in
     (("bg", "#FBF6EC"), ("fg", "#2A2320"), ("accent", "#8A6D3B"), ("card", "#FFFFFF"))}
T.update({k: v for k, v in (ACARA.get("theme") or {}).items() if k in T})
NAMES = " & ".join(ACARA["names"])
BULAN = "JANUARI FEBRUARI MARET APRIL MEI JUNI JULI AGUSTUS SEPTEMBER OKTOBER NOVEMBER DESEMBER".split()
y, mo, d = map(int, ACARA["date"][:10].split("-"))
TANGGAL = f"{d} {BULAN[mo - 1]} {y}"
WISHES = ACARA.get("demo_wishes", []) + BASE["contoh_ucapan"]


def font(name, size):
    for f in ([name] if isinstance(name, str) else name):
        p = FONTS / f
        if p.exists():
            return ImageFont.truetype(str(p), size)
    return ImageFont.load_default(size)


SERIF, SERIF_I, SANS = "georgia.ttf", "georgiai.ttf", "segoeui.ttf"
hexrgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
BG, FG, AC, CARD = map(hexrgb, (T["bg"], T["fg"], T["accent"], T["card"]))


def label(img):
    d = ImageDraw.Draw(img)
    f = font(SANS, max(14, img.width // 45))
    d.rounded_rectangle((16, 16, 16 + d.textlength("CONTOH", font=f) + 24, 16 + f.size + 16), 8, fill=(0, 0, 0, 140))
    d.text((28, 22), "CONTOH", font=f, fill=(255, 255, 255))


def photo(i, w, h):
    """Foto contoh: gradasi hangat + bokeh, supaya grid terlihat seperti album sungguhan."""
    palettes = [((214, 170, 120), (92, 58, 44)), ((168, 190, 160), (52, 70, 52)), ((232, 200, 180), (120, 72, 80)),
                ((190, 170, 210), (60, 50, 80)), ((240, 214, 160), (130, 90, 40)), ((170, 200, 210), (40, 70, 90))]
    a, b = palettes[i % len(palettes)]
    strip = Image.new("RGB", (1, 256))
    for y in range(256):
        strip.putpixel((0, y), tuple(int(a[k] * (1 - y / 255) + b[k] * y / 255) for k in range(3)))
    img = strip.resize((w, h), Image.BILINEAR)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    for _ in range(26):
        r = random.randint(w // 30, w // 9)
        x, y = random.randint(0, w), random.randint(0, h * 2 // 3)
        g.ellipse((x - r, y - r, x + r, y + r), fill=(255, 245, 220, random.randint(40, 110)))
    glow = glow.filter(ImageFilter.GaussianBlur(w // 80))
    img = Image.alpha_composite(img.convert("RGBA"), glow)
    # dua siluet orang (kepala + badan), bukan foto orang sungguhan
    s = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(s)
    for cx in (w * 0.4, w * 0.6):
        cx += random.randint(-w // 30, w // 30)
        hr = w * 0.07
        top = h * 0.48
        d.ellipse((cx - hr, top - hr, cx + hr, top + hr), fill=(30, 22, 20, 200))
        d.rounded_rectangle((cx - hr * 2, top + hr * 1.2, cx + hr * 2, h + 40), int(hr), fill=(30, 22, 20, 200))
    img = Image.alpha_composite(img, s.filter(ImageFilter.GaussianBlur(2))).convert("RGB")
    label(img)
    return img


def text_center(d, y, text, f, fill, W):
    d.text(((W - d.textlength(text, font=f)) / 2, y), text, font=f, fill=fill)


def wrap(d, text, f, maxw):
    words, lines, line = text.split(), [], ""
    for w in words:
        t = f"{line} {w}".strip()
        if d.textlength(t, font=f) > maxw and line:
            lines.append(line); line = w
        else:
            line = t
    return lines + ([line] if line else [])


def book_pages():
    W, H = 1200, 1600
    pages = []
    # sampul
    p = Image.new("RGB", (W, H), CARD); d = ImageDraw.Draw(p)
    d.rectangle((50, 50, W - 50, H - 50), outline=AC, width=3); d.rectangle((68, 68, W - 68, H - 68), outline=AC, width=1)
    text_center(d, 560, "BUKU TAMU", font(SANS, 34), AC, W)
    text_center(d, 640, NAMES, font(SERIF, 112), FG, W)
    text_center(d, 820, TANGGAL, font(SANS, 32), FG, W)
    pages.append(p)
    for k in range(0, len(WISHES), 3):
        p = Image.new("RGB", (W, H), CARD); d = ImageDraw.Draw(p)
        d.line((100, 120, W - 100, 120), fill=AC, width=2)
        y = 200
        for w in WISHES[k:k + 3]:
            for line in wrap(d, f"“{w['text']}”", font(SERIF_I, 46), W - 240):
                d.text((120, y), line, font=font(SERIF_I, 46), fill=FG); y += 64
            y += 14
            d.text((120, y), f"— {w['name']}", font=font(SANS, 32), fill=AC); y += 120
        text_center(d, H - 120, f"{len(pages) + 1}", font(SANS, 26), AC, W)
        pages.append(p)
    for pg in pages:
        label(pg)
    return pages


def poster(guests):
    W, H = 2480 // 2, 3508 // 2  # A3 setengah resolusi, cukup untuk contoh
    p = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(p)
    # pohon sederhana: batang + daun per tamu
    cx, base = W // 2, H - 360
    d.polygon([(cx - 40, base), (cx + 40, base), (cx + 14, base - 520), (cx - 14, base - 520)], fill=(110, 80, 60))
    for i, g in enumerate(guests):
        ang = random.uniform(0, 2 * math.pi); r = random.uniform(80, 430) ** 1
        x, y = cx + math.cos(ang) * r, base - 760 + math.sin(ang) * r * 0.8
        c = tuple(min(255, max(0, v + random.randint(-25, 25))) for v in AC)
        d.ellipse((x - 26, y - 16, x + 26, y + 16), fill=c)
    text_center(d, 120, "POHON KENANGAN", font(SANS, 40), AC, W)
    text_center(d, 180, NAMES, font(SERIF, 110), FG, W)
    f = font(SANS, 26); y = base + 70; line = ""
    rows = []
    for g in guests:
        t = f"{line} · {g}" if line else g
        if d.textlength(t, font=f) > W - 200:
            rows.append(line); line = g
        else:
            line = t
    rows.append(line)
    for r in rows[:7]:
        text_center(d, y, r, f, FG, W); y += 38
    label(p)
    return p


def ff(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "foto").mkdir(parents=True); (OUT / "buku").mkdir(); (OUT / "suara").mkdir()
    m = BASE["manifest"]

    photos = []
    for i in range(30):
        w, h = (1200, 1600) if i % 3 else (1600, 1200)
        p = photo(i, w, h)
        n = f"foto/foto-{i + 1:02}.jpg"
        p.save(OUT / n, quality=82)
        p.thumbnail((600, 600)); p.save(OUT / f"foto/kecil-{i + 1:02}.jpg", quality=78)
        photos.append({"src": f"contoh/media/{n}", "thumb": f"contoh/media/foto/kecil-{i + 1:02}.jpg", "name": Path(n).name})
    m["album"]["photos"] = photos
    m["album"]["count"] = len(photos)
    import zipfile
    with zipfile.ZipFile(OUT / "album-foto.zip", "w", zipfile.ZIP_STORED) as z:
        for ph in photos:
            z.write(OUT / ph["src"].removeprefix("contoh/media/"), ph["name"])
    m["album"]["zip"] = {"src": "contoh/media/album-foto.zip", "size": (OUT / "album-foto.zip").stat().st_size}

    pages = book_pages()
    m["guestbook"]["pages"] = []
    for i, pg in enumerate(pages):
        n = f"buku/halaman-{i + 1:03}.jpg"; pg.save(OUT / n, quality=85)
        m["guestbook"]["pages"].append({"src": f"contoh/media/{n}"})
    pages[0].save(OUT / "buku-tamu.pdf", save_all=True, append_images=pages[1:], resolution=150)
    m["guestbook"]["pdf"] = {"src": "contoh/media/buku-tamu.pdf", "size": (OUT / "buku-tamu.pdf").stat().st_size}

    guests = BASE["contoh_tamu"]
    pst = poster(guests); pst.save(OUT / "poster-pohon.png")
    pst.thumbnail((900, 1300)); pst.save(OUT / "poster-pohon-kecil.jpg", quality=82)
    m["poster"] = [{"title": "Poster Pohon Kenangan", "file": {"src": "contoh/media/poster-pohon.png", "size": (OUT / "poster-pohon.png").stat().st_size},
                    "preview": {"src": "contoh/media/poster-pohon-kecil.jpg"}, "web": m.pop("poster_web", None)}]

    # pesan suara contoh: nada lembut (bukan suara orang sungguhan)
    m["voice"] = []
    for i, g in enumerate(guests[:6]):
        secs = 8 + i * 3; f0 = 330 + i * 40
        n = f"suara/pesan-{i + 1:02}.m4a"
        ff("-f", "lavfi", "-i", f"sine=f={f0}:d={secs}", "-f", "lavfi", "-i", f"sine=f={f0 * 1.5}:d={secs}",
           "-filter_complex", f"[0][1]amix=2,volume=0.35,tremolo=f=2:d=0.5,afade=t=in:d=0.6,afade=t=out:st={secs - 1}:d=1",
           "-c:a", "aac", "-b:a", "64k", str(OUT / n))
        m["voice"].append({"guest": g, "duration": secs, "file": {"src": f"contoh/media/{n}"}})

    # film contoh: judul, beberapa foto bergerak pelan, penutup. Film sungguhan dibuat skrip film (tahap 3).
    W, H = 1280, 720
    slides = []
    for name, txt in (("judul", [("FILM UCAPAN", SANS, 30, AC), (NAMES, SERIF, 96, FG), (TANGGAL, SANS, 28, FG)]),
                      ("tutup", [("TERIMA KASIH", SANS, 30, AC), ("untuk semua yang hadir & mendoakan", SERIF_I, 44, FG),
                                 ("dibuat oleh dua kenari", SANS, 22, FG)])):
        s = Image.new("RGB", (W, H), BG); d = ImageDraw.Draw(s)
        y = 250
        for t, fn, sz, col in txt:
            text_center(d, y, t, font(fn, sz), col, W); y += sz + 40
        label(s); s.save(OUT / f"film-{name}.png"); slides.append(OUT / f"film-{name}.png")
    inputs, filt = [], []
    seq = [OUT / "film-judul.png"] + [OUT / p["src"].removeprefix("contoh/media/") for p in photos[:6]] + [OUT / "film-tutup.png"]
    for k, img in enumerate(seq):
        inputs += ["-i", str(img)]  # satu gambar; zoompan d=120 membuatnya 4 detik
        filt.append(f"[{k}:v]scale={W * 2}:{H * 2}:force_original_aspect_ratio=increase,crop={W * 2}:{H * 2},"
                    f"zoompan=z='1+0.0015*on':d=120:s={W}x{H}:fps=30,fade=t=in:d=0.6,fade=t=out:st=3.4:d=0.6,setsar=1[v{k}]")
    filt.append("".join(f"[v{k}]" for k in range(len(seq))) + f"concat=n={len(seq)}:v=1:a=0[v]")
    total = 4 * len(seq)
    inputs += ["-f", "lavfi", "-i", f"sine=f=220:d={total}", "-f", "lavfi", "-i", f"sine=f=277:d={total}", "-f", "lavfi", "-i", f"sine=f=330:d={total}"]
    a = len(seq)
    filt.append(f"[{a}][{a + 1}][{a + 2}]amix=3,volume=0.25,tremolo=f=0.25:d=0.6,afade=t=in:d=2,afade=t=out:st={total - 3}:d=3[a]")
    ff(*inputs, "-filter_complex", ";".join(filt), "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-crf", "26", "-preset", "veryfast",
       "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(OUT / "film-ucapan.mp4"))
    m["film"] = {"file": {"src": "contoh/media/film-ucapan.mp4", "size": (OUT / "film-ucapan.mp4").stat().st_size},
                 "poster": {"src": "contoh/media/film-judul.png"}, "duration": total}

    # unduh per bagian: ZIP pesan suara
    with zipfile.ZipFile(OUT / "pesan-suara.zip", "w", zipfile.ZIP_STORED) as z:
        for i, v in enumerate(m["voice"], 1):
            z.write(OUT / v["file"]["src"].removeprefix("contoh/media/"), f"{i:03d} - {v['guest']}.m4a")
    m["voice_zip"] = {"src": "contoh/media/pesan-suara.zip", "size": (OUT / "pesan-suara.zip").stat().st_size}
    # highlight tegak untuk Instagram, dibuat mesin film yang sama dengan skrip sungguhan
    sys.path.insert(0, str(HERE.parent / "skrip"))
    import film as mesin
    hl = mesin.buat_highlight([{"path": OUT / "film-ucapan.mp4", "jenis": "video"}], OUT / "highlight.mp4", OUT / "_kerja",
                              {**T, **(ACARA.get("theme") or {})}, NAMES, TANGGAL, lapor=lambda *_: None)
    shutil.rmtree(OUT / "_kerja", ignore_errors=True)
    m["film"]["highlight"] = {"src": "contoh/media/highlight.mp4", "size": hl.stat().st_size}
    tambah_wawancara(m, mesin)
    m["stats"] = {"foto": len(photos), "pesan_suara": len(m["voice"]), "video": 6, "ucapan": len(WISHES), "tamu": len(guests)}
    (OUT / "highlight.json").unlink(missing_ok=True)

    out = {"pin": BASE["pin"], "paket": BASE.get("paket"), "manifest": m, "drive_url": BASE["drive_url"], "purge_after": BASE["purge_after"]}
    (HERE / f"{SLUG}.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print("Selesai:", OUT)


def tambah_wawancara(m, mesin):
    """Wawancara Tamu (kartu pertanyaan lalu jawaban), pesan suara dari jauh, foto penelepon. Bisa dijalankan sendiri:
    python buat-contoh.py --wawancara  (hanya menambah bagian ini ke contoh yang sudah ada)."""
    klip = [{"jenis": "kartu", "baris": ["Bagaimana mereka", "pertama kali bertemu?"]},
            {"path": OUT / "highlight.mp4", "jenis": "video", "nama": "Dimas, teman kuliah"}]
    fw = mesin.buat_film(klip, OUT / "film-wawancara.mp4", OUT / "_kerja", {**T, **(ACARA.get("theme") or {})}, NAMES, TANGGAL,
                         ["Dimas"], lapor=lambda *_: None, judul="FILM WAWANCARA")[0]
    shutil.rmtree(OUT / "_kerja", ignore_errors=True)
    m["interview"] = {"count": 14, "folder_url": BASE["drive_url"],
                      "film": {"file": {"src": "contoh/media/film-wawancara.mp4", "size": fw.stat().st_size},
                               "duration": round(mesin.probe(fw)[0])}}
    m["voice"][1]["remote"] = True
    m["voice"][0]["photo"] = m["album"]["photos"][3]


def album_cerita(m):
    """Album contoh memakai foto berlisensi bebas yang sama dengan undangannya (undangan-digital/events/foto-contoh/SUMBER.md), dengan jam contoh."""
    g, p, tgl = ACARA["gallery"], ACARA["photos"], ACARA["date"][:10]
    isi = [(g[2], "08:41"), (g[4], "08:52"), (g[0], "09:18"), (p["cover"], "09:34"), (g[1], "11:12"), (p["hero"], "11:46"), (p["countdown"], "12:05"), (p["venue"], "12:31")]
    m["album"]["photos"] = [{"src": x["src"], "thumb": x["src"].replace("w=1080", "w=700"), "name": f"contoh-{i + 1:02}.jpg", "waktu": f"{tgl}T{j}:00+08:00"} for i, (x, j) in enumerate(isi)]
    m["album"]["cover"] = {"src": p["hero"]["src"]}
    m["album"]["momen"] = [{"judul": r["title"], "mulai": f"{tgl}T{r['time'].replace('.', ':')}:00+08:00"} for r in ACARA["rundown"]]
    m["album"]["count"] = m["stats"]["foto"] = len(isi)


if __name__ == "__main__":
    if "--cerita" in sys.argv:
        data = json.loads((HERE / f"{SLUG}.json").read_text(encoding="utf-8"))
        album_cerita(data["manifest"])
        (HERE / f"{SLUG}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    elif "--wawancara" in sys.argv:
        sys.path.insert(0, str(HERE.parent / "skrip"))
        import film as mesin
        data = json.loads((HERE / f"{SLUG}.json").read_text(encoding="utf-8"))
        tambah_wawancara(data["manifest"], mesin)
        (HERE / f"{SLUG}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    else:
        main()
