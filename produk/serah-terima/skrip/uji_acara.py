"""Uji satu acara contoh lengkap, tanpa internet (R2, Drive, Supabase diganti folder).
Jalankan:  python skrip/uji_acara.py [folder-uji]
Memeriksa: arsip lengkap, file disembunyikan tidak ikut, jalan ulang tidak dobel, lanjut setelah terputus,
pengingat masa simpan, penghapusan aman (menolak bila Drive kurang), status archived.
"""
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import uuid
from contextlib import redirect_stdout
from pathlib import Path

ROOT = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "uji-acara-dua-kenari"
if ROOT.exists():
    shutil.rmtree(ROOT)
os.environ["DUA_KENARI_ARSIP"] = str(ROOT / "arsip")
sys.path.insert(0, str(Path(__file__).parent))
import serah_terima as st  # noqa: E402

PRODUK = Path(__file__).resolve().parents[2]
CONTOH = PRODUK / "serah-terima" / "contoh" / "media"
SLUG = "contoh-jawa"
R2 = ROOT / "lokal" / "r2" / "events" / SLUG
hasil = []


def bagian(m):
    return set(m) - {"stats", "voice_zip"}  # bagian halaman saja


def cek(nama, ok, info=""):
    hasil.append(ok)
    print(("  LOLOS  " if ok else "  GAGAL  ") + nama + (f"  ({info})" if info else ""))


def taruh(produk, src, ext=None, nama=None):
    p = R2 / produk / "2027-06-06" / (nama or f"{uuid.uuid4()}{ext or Path(src).suffix}")
    p.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy(src, p)
    return f"events/{SLUG}/{p.relative_to(R2).as_posix()}"


def ff(*a):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *a], check=True)


def jalan(*argv):
    buf = io.StringIO()
    try:
        with redirect_stdout(buf):
            r = st.main(["--lokal", str(ROOT / "lokal"), *argv])
        return r, buf.getvalue(), 0
    except SystemExit as e:
        return None, buf.getvalue() + str(e.code if not isinstance(e.code, int) else ""), e.code if isinstance(e.code, int) else 1


def isi_drive():
    return sorted(p.relative_to(ROOT / "lokal" / "drive").as_posix() for p in (ROOT / "lokal" / "drive").rglob("*") if p.is_file() and p.name != "_index.json")


def main():
    if not CONTOH.exists():
        sys.exit("Jalankan dulu: python contoh/buat-contoh.py")
    print("Menyiapkan acara contoh di 'R2' tiruan …")
    foto = sorted((CONTOH / "foto").glob("foto-*.jpg"))
    booth_foto = [taruh("ipadbooth", f) for f in foto[:6]]
    digicam = [taruh("qr-digicam", f) for f in foto[6:11]]
    tmp = ROOT / "tmp"; tmp.mkdir(parents=True)
    for i, (w, h, suara) in enumerate([(720, 1280, True), (1280, 720, True), (720, 1280, False)]):
        v = tmp / f"v{i}.mp4"
        a = ["-f", "lavfi", "-i", f"testsrc2=s={w}x{h}:r=30:d=2"] + (["-f", "lavfi", "-i", "sine=f=440:d=2"] if suara else [])
        ff(*a, "-c:v", "libx264", "-pix_fmt", "yuv420p", *(["-c:a", "aac"] if suara else []), str(v))
        taruh("ipadbooth", v)
    suara = {taruh("telepon-pesan-suara", f, ext=".weba" if n == "Tante Maya" else None): {"nama": n, "detik": None}  # .weba = audio/webm dari Telepon
             for f, n in zip(sorted((CONTOH / "suara").glob("*.m4a"))[:3], ["Keluarga Hasan", "Tante Maya", "Om Bambang"])}
    k_suara = list(suara)
    suara[k_suara[1]]["jauh"] = True  # pesan suara dari jauh
    wawancara = {}
    for i, (tanya, nama, ext) in enumerate([("Bagaimana mereka pertama kali bertemu?", "Dimas", ".webm"),
                                            ("Doa untuk pengantin", "Bu Ratna", ".mp4"), ("Doa untuk pengantin", "Minta hapus", ".mp4")]):
        v = tmp / f"w{i}{ext}"
        ff("-f", "lavfi", "-i", "testsrc2=s=720x1280:r=30:d=2", "-f", "lavfi", "-i", "sine=f=330:d=2",
           *(["-c:v", "libvpx", "-b:v", "500k", "-c:a", "libopus"] if ext == ".webm" else ["-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac"]), str(v))
        wawancara[taruh("ipadbooth-acara", v)] = {"nama": nama, "tanya": tanya}
    vt = tmp / "penelepon.mp4"  # tambahan video-penelepon
    ff("-f", "lavfi", "-i", "testsrc2=s=1280x720:r=24:d=2", "-f", "lavfi", "-i", "sine=f=220:d=2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", str(vt))
    suara[taruh("telepon-pesan-suara", vt)] = {"nama": "Pakde Joko", "detik": 2}
    suara[k_suara[0]]["foto"] = taruh("telepon-pesan-suara", foto[11], nama="penelepon-1.jpg")  # foto penelepon
    tersembunyi = taruh("telepon-pesan-suara", sorted((CONTOH / "suara").glob("*.m4a"))[0], nama="dihapus.m4a")
    suara[tersembunyi] = {"nama": "Tamu minta hapus", "detik": None, "foto": taruh("telepon-pesan-suara", foto[12], nama="penelepon-dihapus.jpg")}
    taruh("buku-tamu-digital", CONTOH / "buku-tamu.pdf", nama="buku-tamu.pdf")
    for i, p in enumerate(sorted((CONTOH / "buku").glob("*.jpg"))):
        taruh("buku-tamu-digital", p, nama=f"halaman-{i + 1:03}.jpg")
    taruh("buku-tamu-digital", CONTOH / "poster-pohon.png", nama="poster-pohon.png")
    disembunyikan = [booth_foto[2], tersembunyi, suara[tersembunyi]["foto"], list(wawancara)[2]]  # tamu minta foto / pesan (beserta fotonya) dihapus
    kapsul = R2 / "buku-tamu-digital" / "kapsul" / "pesan-1.m4a"  # kapsul waktu: tidak boleh ikut dihapus
    kapsul.parent.mkdir(parents=True); shutil.copy(sorted((CONTOH / "suara").glob("*.m4a"))[0], kapsul)

    acara = json.loads((PRODUK / "undangan-digital" / "events" / f"{SLUG}.json").read_text(encoding="utf-8"))
    # paket lengkap milik uji ini sendiri, supaya tidak ikut berubah bila acara contoh bersama diubah
    acara["paket"] = json.loads((PRODUK / "serah-terima" / "contoh" / f"{SLUG}.base.json").read_text(encoding="utf-8"))["paket"]
    acara["serah_terima"] = {"retention_days": 60}
    db = {"events": {SLUG: {"style": acara["style"], "status": "live", "config": acara}},
          "tamu": {SLUG: ["Bapak Rudi & Keluarga", "Dimas & Laras", "Nadia"]},
          "suara": suara, "disembunyikan": disembunyikan, "ucapan": 26, "wawancara": wawancara,
          "waktu_foto": {**{k: f"2027-06-06T0{9 - i // 3}:{10 + i}:00+08:00" for i, k in enumerate(booth_foto)}, digicam[0]: "2027-06-06T04:30:00+00:00"}}
    (ROOT / "lokal" / "db.json").write_text(json.dumps(db, ensure_ascii=False), encoding="utf-8")
    total_r2 = len(list(R2.rglob("*.*")))
    print(f"{total_r2} file di R2 tiruan, {len(disembunyikan)} disembunyikan\n")

    print("1. Siapkan pertama kali")
    r, out, kode = jalan("siapkan", SLUG)
    cek("berhasil", kode == 0 and r is not None, out.strip().splitlines()[-1] if kode else "")
    if not r:
        print(out); sys.exit(1)
    m = r["row"]["manifest"]
    cek("arsip Drive lengkap", r["cocok"] == r["wajib"] == total_r2 - len(disembunyikan), f"{r['cocok']}/{r['wajib']}")
    cek("foto disembunyikan TIDAK ikut", disembunyikan[0] not in json.dumps(json.loads((ROOT / "lokal" / "drive" / "_index.json").read_text())))
    cek("isi halaman: film, buku tamu, album, suara, poster", bagian(m) == {"film", "guestbook", "album", "voice", "poster", "interview"}, ",".join(m))
    cek("album 10 foto + ZIP", m["album"]["count"] == 10 and "zip" in m["album"], m["album"]["count"])
    w = [p.get("waktu") for p in m["album"]["photos"]]
    cek("foto urut jam asli, yang tanpa jam di belakang", w[:6] == ["2027-06-06T08:13:00+08:00", "2027-06-06T08:14:00+08:00", "2027-06-06T08:15:00+08:00",
        "2027-06-06T09:10:00+08:00", "2027-06-06T09:11:00+08:00", "2027-06-06T04:30:00+00:00"] and not any(w[6:]), w)
    cek("momen acara ikut dengan jam mulai", len(m["album"].get("momen", [])) >= 2 and all(x["judul"] and "T" in x["mulai"] for x in m["album"]["momen"]), m["album"].get("momen"))
    cek("3 pesan suara + 1 video penelepon dengan nama", [v["guest"] for v in m["voice"]] == ["Keluarga Hasan", "Tante Maya", "Om Bambang", "Pakde Joko"])
    cek("video penelepon masuk Pesan Suara, bukan Video Booth", [bool(v.get("video")) for v in m["voice"]] == [False, False, False, True]
        and any("Pesan Suara/" in p and p.endswith("Pakde Joko.mp4") for p in isi_drive()), [p for p in isi_drive() if "Joko" in p])
    cek("buku tamu: PDF + halaman flipbook", "pdf" in m["guestbook"] and len(m["guestbook"]["pages"]) >= 2)
    cek("PIN 6 angka dibuat & disimpan", bool(r["pin"]) and len(r["pin"]) == 6 and (ROOT / "arsip" / SLUG / "PIN.txt").exists())
    cek("masa simpan 60 hari", r["row"]["retention_days"] == 60 and r["row"]["purge_after"][:10] > r["row"]["ready_at"][:10])
    film_dur = m["film"]["duration"]
    cek("film ucapan jadi", film_dur > 10, f"{film_dur} dtk")
    hl = next((ROOT / "arsip" / SLUG / "hasil").glob("Highlight*.mp4"), None)
    info = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration",
                                      "-of", "json", str(hl)], capture_output=True, text=True).stdout) if hl else {}
    cek("highlight Instagram tegak <= 60 dtk", bool(hl) and info["streams"][0]["height"] > info["streams"][0]["width"]
        and float(info["format"]["duration"]) <= 60 and "highlight" in m["film"], f"{float(info.get('format', {}).get('duration', 0)):.0f} dtk")
    cek("ZIP pesan suara (unduh per bagian)", "voice_zip" in m)
    cek("foto penelepon ikut pesan suara, bukan album", "photo" in m["voice"][0] and m["album"]["count"] == 10
        and any(p.endswith("Pesan Suara/penelepon-1.jpg") for p in isi_drive()), [p for p in isi_drive() if "penelepon" in p])
    iw = m.get("interview", {})
    cek("wawancara tamu: 2 klip + film, yang dihapus tidak ikut", iw.get("count") == 2 and iw.get("film", {}).get("duration", 0) > 5
        and len([p for p in isi_drive() if "/Wawancara Tamu/" in p]) == 2 and m["stats"]["video"] == 3, iw)
    cek("pesan suara dari jauh berlabel", any("(dari jauh)" in p for p in isi_drive()) and m["voice"][1].get("remote"))
    cek("pesan dihapus: suara & fotonya tidak diarsip", not any("dihapus" in p for p in isi_drive()))
    cek("statistik kenangan", m.get("stats", {}).get("foto") == 10 and m["stats"]["pesan_suara"] == 4 and m["stats"]["ucapan"] == 26, m.get("stats"))
    drive1 = isi_drive()

    print("\n2. Dijalankan ulang (tidak boleh dobel)")
    r2, out, _ = jalan("siapkan", SLUG)
    cek("tidak ada unggahan baru", "0 file diunggah" in out, [l for l in out.splitlines() if "diunggah" in l][0].strip())
    cek("isi Drive sama persis", isi_drive() == drive1, f"{len(drive1)} file")
    cek("PIN tidak berubah", r2["pin"] is None)

    print("\n3. Terputus di tengah, lalu dijalankan lagi")
    korban = next(p for p in (ROOT / "lokal" / "drive").rglob("*.jpg"))
    korban.unlink()  # unggahan ini 'belum selesai'
    asli = next((ROOT / "arsip" / SLUG / "asli").rglob("*.m4a"))
    asli.unlink()
    (asli.parent / (asli.name + ".part")).write_bytes(b"setengah")
    r3, out, _ = jalan("siapkan", SLUG)
    cek("hanya file yang hilang yang diulang", "1 file diunggah" in out and "(1 baru diunduh" in out,
        " / ".join(l.strip() for l in out.splitlines() if "diunggah" in l or "baru diunduh" in l))
    cek("tetap tidak dobel", isi_drive() == drive1)

    print("\n4. Pengingat masa simpan")
    _, out, _ = jalan("pengingat")
    cek("acara muncul di daftar pengingat", SLUG in out and "60 hari" in out, out.strip().splitlines()[-1].strip())

    print("\n4b. Paket: hanya layanan yang dibeli")
    dbj = json.loads((ROOT / "lokal" / "db.json").read_text(encoding="utf-8"))
    dbj["events"][SLUG]["config"]["paket"] = {"buku-tamu-digital": {"pilihan": "tv"}, "qr-digicam": {"pilihan": "album"}, "serah-terima": {"pilihan": "standar"}}
    (ROOT / "lokal" / "db.json").write_text(json.dumps(dbj, ensure_ascii=False), encoding="utf-8")
    r4, out, _ = jalan("siapkan", SLUG)
    cek("tanpa Telepon & Booth video: halaman hanya buku tamu, poster, album", bagian(r4["row"]["manifest"]) == {"guestbook", "poster", "album"},
        ",".join(r4["row"]["manifest"]))
    cek("arsip Drive tetap lengkap (semua file asli)", r4["cocok"] == r4["wajib"])
    dbj = json.loads((ROOT / "lokal" / "db.json").read_text(encoding="utf-8"))
    dbj["events"][SLUG]["config"]["paket"] = {"telepon-pesan-suara": {"pilihan": "satu", "tambahan": ["film-suara"]}}
    (ROOT / "lokal" / "db.json").write_text(json.dumps(dbj, ensure_ascii=False), encoding="utf-8")
    r5, out, _ = jalan("siapkan", SLUG)
    cek("Telepon + tambahan film-suara: film & surat suara", bagian(r5["row"]["manifest"]) == {"film", "voice"}, ",".join(r5["row"]["manifest"]))

    print("\n5. Penghapusan aman")
    _, out, kode = jalan("hapus", SLUG, "--ya")
    cek("menolak sebelum masa simpan habis", kode != 0 and "belum habis" in out)
    (ROOT / "lokal" / "drive" / next(x for x in drive1 if "/Album Foto/" in x)).unlink()
    _, out, kode = jalan("hapus", SLUG, "--ya", "--paksa")
    cek("menolak bila arsip Drive kurang", kode == 2 and len(list(R2.rglob("*.*"))) == total_r2, "R2 tetap utuh")
    jalan("siapkan", SLUG)
    _, out, kode = jalan("hapus", SLUG, "--ya", "--paksa")
    sisa = len(list(R2.rglob("*.*"))) if R2.exists() else 0
    dbj = json.loads((ROOT / "lokal" / "db.json").read_text(encoding="utf-8"))
    cek("R2 kosong setelah dihapus, kecuali kapsul waktu", kode == 0 and sisa == 1 and kapsul.exists(), f"sisa {sisa}")
    cek("status serah terima 'purged', acara 'archived'", dbj["deliveries"][SLUG]["status"] == "purged" and dbj["events"][SLUG]["status"] == "archived")
    cek("arsip Drive tetap ada", len(isi_drive()) == len(drive1))
    _, out, _ = jalan("pengingat")
    cek("hilang dari daftar pengingat", SLUG not in out)

    print("\n6. Database asli: tabel yang belum dipasang")
    import urllib.error
    import urllib.request
    asli = urllib.request.urlopen

    def palsu(kode, isi):
        def buka(req, timeout=None):
            raise urllib.error.HTTPError(req.full_url, kode, "x", {}, io.BytesIO(isi.encode()))
        return buka
    sb = st.Supabase({"SUPABASE_URL": "https://contoh.supabase.co", "SUPABASE_SERVICE_KEY": "x"})
    try:
        urllib.request.urlopen = palsu(404, '{"code":"PGRST205","message":"Could not find the table"}')
        cek("booth_interviews belum ada = tanpa wawancara", sb.wawancara("e1") == {} and sb.disembunyikan("e1") == set())
        urllib.request.urlopen = palsu(403, '{"code":"42501","message":"permission denied for table booth_photos"}')
        try:
            sb.disembunyikan("e1")
            berhenti = False
        except SystemExit:
            berhenti = True
        cek("izin ditolak = berhenti, bukan dianggap kosong", berhenti)
    finally:
        urllib.request.urlopen = asli

    print(f"\n{sum(hasil)}/{len(hasil)} lolos")
    sys.exit(0 if all(hasil) else 1)


if __name__ == "__main__":
    main()
