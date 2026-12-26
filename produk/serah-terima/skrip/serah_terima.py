"""Serah Terima Kenangan · skrip laptop pemilik.

  python serah_terima.py siapkan <slug> [--musik lagu.mp3] [--hari 75] [--tegak]
      1) unduh file acara dari R2  2) film ucapan  3) ZIP album  4) unggah ke Google Drive
      5) isi halaman serah terima + buat PIN. Aman diulang: yang sudah selesai dilewati, tidak ada file dobel.
  python serah_terima.py pengingat            daftar acara yang mendekati batas masa simpan
  python serah_terima.py hapus <slug>         hapus file acara dari R2 SETELAH dicek lengkap di Drive
  python serah_terima.py pin <slug>           buat PIN baru (PIN lama tidak berlaku)

Kunci rahasia TIDAK ada di repo: ~/.dua-kenari/rahasia.env, google-client.json, google-token.json (lihat README).
Untuk uji tanpa internet: tambahkan --lokal <folder> (R2, Drive, dan database diganti folder di laptop).
"""
import argparse
import hashlib
import json
import os
import re
import secrets
import sys
import textwrap
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import film  # noqa: E402

RAHASIA = Path.home() / ".dua-kenari"
ARSIP = Path(os.environ.get("DUA_KENARI_ARSIP", Path.home() / "DuaKenari-Arsip"))
HALAMAN = "https://kenari.dkandco.id/produk/serah-terima/"
FOTO = {".jpg", ".jpeg", ".png", ".webp", ".heic"}
VIDEO = {".mp4", ".mov", ".m4v", ".webm"}
SUARA = {".m4a", ".mp3", ".wav", ".ogg", ".opus", ".aac", ".webm", ".weba"}  # Telepon menyimpan audio/webm sebagai .weba
BULAN = "Januari Februari Maret April Mei Juni Juli Agustus September Oktober November Desember".split()
SEMUA_LAYANAN = ["film", "guestbook", "album", "voice", "poster", "interview", "interview_film"]
# Tidak ikut dihapus dari R2 saat masa simpan habis: kapsul waktu Buku Tamu dibuka minimal 1 tahun setelah acara.
SIMPAN_LAMA = ("buku-tamu-digital/kapsul/",)



def baris_kartu(tanya):
    """Kartu pertanyaan di film wawancara (maks. 6 baris). Mode Podcast menyimpan 3 kartu sebagai "A | B | C":
    tiap pertanyaan bernomor mendapat 2 baris, sisanya dipendekkan, supaya ketiganya terbaca utuh di kartu."""
    if " | " in tanya:
        baris = []
        for i, t in enumerate(tanya.split(" | ")[:3], 1):
            w = textwrap.wrap(f"{i}. {t}", 30)
            baris += w[:1] + ([textwrap.shorten(" ".join(w[1:]), 30, placeholder="…")] if len(w) > 1 else [])
        return baris[:6]
    return textwrap.wrap(tanya, 30)[:6]

def lapor(*a):
    print(*a, flush=True)


def baca_env():
    f = RAHASIA / "rahasia.env"
    if not f.exists():
        raise SystemExit(f"File kunci belum ada: {f}\nIkuti README bagian 'Pasang sekali'.")
    env = {}
    for baris in f.read_text(encoding="utf-8").splitlines():
        if "=" in baris and not baris.strip().startswith("#"):
            k, v = baris.split("=", 1)
            env[k.strip()] = v.strip().strip('"')
    return env


def sha(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


# =====================================================================
# Penyimpanan acara (R2) — asli & versi uji di laptop
# =====================================================================
class R2:
    def __init__(self, env):
        import boto3  # dipasang lewat requirements.txt
        self.bucket = env.get("R2_BUCKET", "dua-kenari-media")
        self.s3 = boto3.client("s3", endpoint_url=f"https://{env['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                               aws_access_key_id=env["R2_ACCESS_KEY_ID"], aws_secret_access_key=env["R2_SECRET_ACCESS_KEY"],
                               region_name="auto")

    def daftar(self, prefix):
        out = []
        for hal in self.s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix):
            for o in hal.get("Contents", []):
                out.append({"key": o["Key"], "size": o["Size"], "waktu": o["LastModified"].isoformat()})
        return out

    def unduh(self, key, tujuan):
        self.s3.download_file(self.bucket, key, str(tujuan))

    def hapus(self, keys):
        for i in range(0, len(keys), 1000):
            self.s3.delete_objects(Bucket=self.bucket, Delete={"Objects": [{"Key": k} for k in keys[i:i + 1000]], "Quiet": True})


class R2Lokal:
    def __init__(self, root):
        self.root = Path(root)

    def daftar(self, prefix):
        base = self.root / prefix
        return [{"key": p.relative_to(self.root).as_posix(), "size": p.stat().st_size,
                 "waktu": datetime.fromtimestamp(p.stat().st_mtime, timezone.utc).isoformat()}
                for p in sorted(base.rglob("*")) if p.is_file()] if base.exists() else []

    def unduh(self, key, tujuan):
        Path(tujuan).write_bytes((self.root / key).read_bytes())

    def hapus(self, keys):
        for k in keys:
            (self.root / k).unlink(missing_ok=True)


# =====================================================================
# Google Drive — asli & versi uji. Setiap file diberi tanda dk_key, jadi tidak pernah dobel.
# =====================================================================
class Drive:
    FOLDER = "application/vnd.google-apps.folder"

    def __init__(self):
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
        scope = ["https://www.googleapis.com/auth/drive.file"]  # hanya file yang dibuat skrip ini
        token = RAHASIA / "google-token.json"
        cred = Credentials.from_authorized_user_file(str(token), scope) if token.exists() else None
        if not cred or not cred.valid:
            if cred and cred.expired and cred.refresh_token:
                try:
                    cred.refresh(Request())
                except Exception:  # Google Cloud mode "Testing": token mati tiap 7 hari, cukup login lagi di browser
                    cred = None
            if not cred or not cred.valid:
                klien = RAHASIA / "google-client.json"
                if not klien.exists():
                    raise SystemExit(f"Belum ada {klien}. Ikuti README bagian 'Login Google Drive'.")
                lapor("Browser akan terbuka. Pilih akun Google Dua Kenari, lalu klik Izinkan.")
                cred = InstalledAppFlow.from_client_secrets_file(str(klien), scope).run_local_server(
                    port=0, success_message="Selesai. Laptop Dua Kenari sudah terhubung ke Google Drive. Tab ini boleh ditutup.")
            token.write_text(cred.to_json(), encoding="utf-8")
        self.api = build("drive", "v3", credentials=cred, cache_discovery=False)

    def folder(self, nama, induk=None):
        q = f"mimeType='{self.FOLDER}' and trashed=false and name='{nama.replace(chr(39), chr(92) + chr(39))}'"
        q += f" and '{induk}' in parents" if induk else " and 'root' in parents"
        ada = self.api.files().list(q=q, fields="files(id)", spaces="drive").execute()["files"]
        if ada:
            return ada[0]["id"]
        meta = {"name": nama, "mimeType": self.FOLDER, **({"parents": [induk]} if induk else {})}
        return self.api.files().create(body=meta, fields="id").execute()["id"]

    def isi(self, akar):
        """Semua file bertanda dk_key di bawah folder akar: {dk_key: {id, size, md5}}."""
        hasil, antre = {}, [akar]
        while antre:
            f = antre.pop()
            tok = None
            while True:
                r = self.api.files().list(q=f"'{f}' in parents and trashed=false", pageToken=tok, pageSize=1000,
                                          fields="nextPageToken, files(id, mimeType, size, md5Checksum, appProperties)").execute()
                for x in r["files"]:
                    if x["mimeType"] == self.FOLDER:
                        antre.append(x["id"])
                    elif (x.get("appProperties") or {}).get("dk_key"):
                        hasil[x["appProperties"]["dk_key"]] = {"id": x["id"], "size": int(x.get("size", 0)), "md5": x.get("md5Checksum")}
                tok = r.get("nextPageToken")
                if not tok:
                    break
        return hasil

    def unggah(self, path, nama, induk, dk_key, ganti_id=None):
        from googleapiclient.http import MediaFileUpload
        media = MediaFileUpload(str(path), resumable=True, chunksize=8 << 20)
        if ganti_id:
            return self.api.files().update(fileId=ganti_id, media_body=media, fields="id").execute()["id"]
        meta = {"name": nama, "parents": [induk], "appProperties": {"dk_key": dk_key[:120]}}
        return self.api.files().create(body=meta, media_body=media, fields="id").execute()["id"]

    def bagikan(self, fid):
        self.api.permissions().create(fileId=fid, body={"type": "anyone", "role": "reader"}, fields="id").execute()

    @staticmethod
    def url_folder(fid):
        return f"https://drive.google.com/drive/folders/{fid}"

    @staticmethod
    def url_file(fid):
        return f"https://drive.google.com/file/d/{fid}/preview"


class DriveLokal:
    """Pengganti Drive untuk uji: folder biasa + index.json berisi dk_key."""

    def __init__(self, root):
        self.root = Path(root)
        self.root.mkdir(parents=True, exist_ok=True)
        self.idx_file = self.root / "_index.json"
        self.idx = json.loads(self.idx_file.read_text(encoding="utf-8")) if self.idx_file.exists() else {}
        self.unggahan = 0

    def _simpan(self):
        self.idx_file.write_text(json.dumps(self.idx, indent=1), encoding="utf-8")

    def folder(self, nama, induk=None):
        p = (self.root / induk / nama) if induk else (self.root / nama)
        p.mkdir(parents=True, exist_ok=True)
        return p.relative_to(self.root).as_posix()

    def isi(self, akar):
        hasil = {}
        for k, v in self.idx.items():
            p = self.root / v["id"]
            if v["id"].startswith(akar + "/") and p.exists():
                hasil[k] = {"id": v["id"], "size": p.stat().st_size, "md5": sha(p)}
        return hasil

    def unggah(self, path, nama, induk, dk_key, ganti_id=None):
        fid = ganti_id or f"{induk}/{nama}"
        (self.root / fid).write_bytes(Path(path).read_bytes())
        self.idx[dk_key] = {"id": fid}
        self._simpan()
        self.unggahan += 1
        return fid

    def bagikan(self, fid):
        pass

    def url_folder(self, fid):
        return (self.root / fid).as_uri()

    def url_file(self, fid):
        return (self.root / fid).as_uri()


# =====================================================================
# Database (Supabase, kunci service_role hanya di laptop) — asli & versi uji
# =====================================================================
TIDAK_ADA = ('"PGRST205"', '"PGRST204"', '"42P01"', '"42703"')  # tabel / kolom tidak ada


class Supabase:
    def __init__(self, env):
        self.url = env["SUPABASE_URL"].rstrip("/")
        self.key = env["SUPABASE_SERVICE_KEY"]
        self.skema = env.get("SUPABASE_SKEMA", "kenari")  # data Kenari: schema "kenari" di project Usaha Koi & Kenari

    def _req(self, metode, jalur, data=None, prefer=None, boleh_gagal=False):
        h = {"apikey": self.key, "Authorization": f"Bearer {self.key}", "Content-Type": "application/json"}
        if prefer:
            h["Prefer"] = prefer
        if jalur.startswith("/rest/v1/") and self.skema:
            h["Accept-Profile"] = h["Content-Profile"] = self.skema
        req = urllib.request.Request(f"{self.url}{jalur}", method=metode, headers=h,
                                     data=json.dumps(data).encode() if data is not None else None)
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
                return json.loads(body) if body else None
        except urllib.error.HTTPError as e:
            isi = e.read().decode(errors="replace")[:300]
            # boleh_gagal hanya untuk tabel/kolom yang memang belum dipasang (mis. booth_interviews).
            # Error lain (izin ditolak, server) tetap berhenti: kalau tidak, daftar "disembunyikan" bisa kosong diam-diam.
            if boleh_gagal and (e.code == 404 or any(k in isi for k in TIDAK_ADA)):
                return None
            raise SystemExit(f"Supabase menolak ({e.code}): {isi}")

    def acara(self, slug):
        r = self._req("GET", f"/rest/v1/events?slug=eq.{urllib.parse.quote(slug)}&select=id,slug,style,status,config")
        if not r:
            raise SystemExit(f"Acara '{slug}' tidak ditemukan.")
        return r[0]

    def tamu(self, event_id):
        nama = [g["name"] for g in self._req("GET", f"/rest/v1/guests?event_id=eq.{event_id}&select=name") or []]
        nama += [w["name"] for w in self._req("GET", f"/rest/v1/wishes?event_id=eq.{event_id}&hidden=is.false&anon=is.false&select=name") or []]
        return nama

    def disembunyikan(self, event_id):
        """r2_key yang disembunyikan pemilik atau diminta hapus tamu: tidak diarsipkan."""
        e = f"event_id=eq.{event_id}&select=r2_key"
        q = [f"/rest/v1/booth_photos?{e}&status=neq.tampil", f"/rest/v1/booth_photos?{e}&delete_requested_at=not.is.null",
             f"/rest/v1/digicam_photos?{e}&hidden=is.true", f"/rest/v1/digicam_photos?{e}&delete_requested_at=not.is.null",
             f"/rest/v1/audio_messages?{e}&status=eq.hidden", f"/rest/v1/audio_messages?{e}&delete_requested_at=not.is.null",
             f"/rest/v1/guestbook_entries?{e}&hidden=is.true",
             f"/rest/v1/booth_interviews?{e}&status=eq.disembunyikan", f"/rest/v1/booth_interviews?{e}&delete_requested_at=not.is.null"]
        f = f"event_id=eq.{event_id}&select=photo_r2_key&photo_r2_key=not.is.null"
        q += [f"/rest/v1/audio_messages?{f}&status=eq.hidden", f"/rest/v1/audio_messages?{f}&delete_requested_at=not.is.null"]
        keys = set()
        for jalur in q:  # tabel/kolom yang belum dibuat produknya dilewati
            for x in self._req("GET", jalur, boleh_gagal=True) or []:
                keys.update(v for v in x.values() if v)
        return keys

    def jumlah_ucapan(self, event_id):
        return len(self._req("GET", f"/rest/v1/wishes?event_id=eq.{event_id}&hidden=is.false&select=id", boleh_gagal=True) or [])

    def wawancara(self, event_id):
        r = self._req("GET", f"/rest/v1/booth_interviews?event_id=eq.{event_id}&select=r2_key,nama_tamu,pertanyaan", boleh_gagal=True) or []
        return {x["r2_key"]: {"nama": x.get("nama_tamu"), "tanya": x.get("pertanyaan")} for x in r}

    def info_suara(self, event_id):
        r = self._req("GET", f"/rest/v1/audio_messages?event_id=eq.{event_id}&select=*", boleh_gagal=True) or []
        return {x["r2_key"]: {"nama": x.get("guest_name"), "detik": x.get("durasi") or x.get("duration"), "foto": x.get("photo_r2_key"),
                            "jauh": x.get("sumber") == "jauh"} for x in r}

    def waktu_foto(self, event_id):
        """r2_key -> jam foto: saat dijepret (booth) atau saat masuk (Digicam). Dibaca per 1000 baris (batas Supabase)."""
        waktu = {}
        for tabel, kolom in (("booth_photos", "taken_at"), ("digicam_photos", "created_at")):
            mulai = 0
            while True:
                r = self._req("GET", f"/rest/v1/{tabel}?event_id=eq.{event_id}&select=r2_key,{kolom}&order=id&limit=1000&offset={mulai}", boleh_gagal=True) or []
                waktu.update({x["r2_key"]: x[kolom] for x in r if x.get(kolom)})
                if len(r) < 1000:
                    break
                mulai += 1000
        return waktu

    def serahan(self, event_id):
        r = self._req("GET", f"/rest/v1/deliveries?event_id=eq.{event_id}&select=*")
        return r[0] if r else None

    def simpan_serahan(self, event_id, data):
        r = self._req("POST", "/rest/v1/deliveries?on_conflict=event_id", {"event_id": event_id, **data},
                      prefer="resolution=merge-duplicates,return=representation")
        return r[0]

    def set_pin(self, event_id, pin):
        self._req("POST", "/rest/v1/rpc/set_delivery_pin", {"p_event": event_id, "p_pin": pin})

    def arsipkan_acara(self, event_id):
        self._req("PATCH", f"/rest/v1/events?id=eq.{event_id}", {"status": "archived"})

    def pengingat(self):
        return self._req("GET", "/rest/v1/delivery_reminders?select=*&order=purge_after.asc") or []


class DBLokal:
    """Database pengganti untuk uji: satu file JSON."""

    def __init__(self, file):
        self.file = Path(file)
        self.d = json.loads(self.file.read_text(encoding="utf-8"))

    def _simpan(self):
        self.file.write_text(json.dumps(self.d, indent=1, ensure_ascii=False), encoding="utf-8")

    def acara(self, slug):
        e = self.d["events"].get(slug) or sys.exit(f"Acara '{slug}' tidak ditemukan.")
        return {"id": slug, "slug": slug, **e}

    def tamu(self, event_id):
        return self.d.get("tamu", {}).get(event_id, [])

    def disembunyikan(self, event_id):
        return set(self.d.get("disembunyikan", []))

    def info_suara(self, event_id):
        return self.d.get("suara", {})

    def wawancara(self, event_id):
        return self.d.get("wawancara", {})

    def waktu_foto(self, event_id):
        return self.d.get("waktu_foto", {})

    def jumlah_ucapan(self, event_id):
        return self.d.get("ucapan", 0)

    def serahan(self, event_id):
        return self.d.setdefault("deliveries", {}).get(event_id)

    def simpan_serahan(self, event_id, data):
        row = self.d.setdefault("deliveries", {}).setdefault(event_id, {"event_id": event_id, "token": secrets.token_hex(18),
                                                                          "status": "preparing", "retention_days": 75})
        row.update(data)
        if row.get("ready_at"):
            ra = datetime.fromisoformat(row["ready_at"])
            row["purge_after"] = (ra + timedelta(days=row["retention_days"])).isoformat()
        self._simpan()
        return row

    def set_pin(self, event_id, pin):
        self.d["deliveries"][event_id]["pin_hash"] = hashlib.sha256(pin.encode()).hexdigest()
        self._simpan()

    def arsipkan_acara(self, event_id):
        self.d["events"][event_id]["status"] = "archived"
        self._simpan()

    def pengingat(self):
        now = datetime.now(timezone.utc)
        out = []
        for eid, r in self.d.get("deliveries", {}).items():
            if r.get("status") == "ready":
                sisa = (datetime.fromisoformat(r["purge_after"]) - now).total_seconds() / 86400
                out.append({"slug": eid, "names": self.d["events"][eid]["config"].get("names"), "purge_after": r["purge_after"], "days_left": int(-(-sisa // 1))})
        return sorted(out, key=lambda x: x["purge_after"])


# =====================================================================
# Langkah-langkah
# =====================================================================
def jenis(key):
    """(layanan, jenis file) dari jalur R2 events/<slug>/<produk>/..."""
    bagian = key.split("/")
    produk = bagian[2] if len(bagian) > 3 else ""
    ext = Path(key).suffix.lower()
    nama = Path(key).name.lower()
    if produk.startswith("telepon") and (ext in SUARA or ext == ".mp4"):  # .mp4/.webm = video penelepon, tetap bagian Pesan Suara
        return "suara", "suara"
    if produk.startswith("telepon") and ext in FOTO:
        return "suara", "foto-penelepon"  # audio_messages.photo_r2_key
    if produk.startswith("buku-tamu"):
        if ext == ".pdf" and not nama.startswith("poster"):
            return "bukutamu", "pdf"
        if nama.startswith("poster"):
            return "bukutamu", "poster"
        if nama.startswith("halaman-") and ext in FOTO:
            return "bukutamu", "halaman"
        if ext in FOTO:
            return "album", "foto"  # polaroid
    if ext in FOTO:
        return "album", "foto"
    if ext in VIDEO:
        return "booth", "video"
    return "lain", "lain"


def video_penelepon(key):
    """Telepon menyimpan suara sebagai .weba/.m4a/.ogg; .mp4/.webm selalu berisi gambar (tambahan 'video-penelepon')."""
    return key.split("/")[2].startswith("telepon") and Path(key).suffix.lower() in (".mp4", ".webm")


def layanan_dibeli(paket):
    """Bagian halaman yang aktif menurut events.config.paket (katalog: produk/bersama/paket.json). None = acara lama tanpa paket."""
    if not isinstance(paket, dict):
        return None
    tambahan = lambda k, i: i in ((paket.get(k) or {}).get("tambahan") or [])  # noqa: E731
    s = set()
    if paket.get("buku-tamu-digital"):
        s |= {"guestbook", "poster"}
    if paket.get("ipadbooth-acara") or paket.get("qr-digicam"):
        s.add("album")
    if paket.get("telepon-pesan-suara"):
        s.add("voice")
    if tambahan("telepon-pesan-suara", "film-suara") or tambahan("ipadbooth-acara", "video"):
        s.add("film")
    if paket.get("wawancara-tamu"):
        s.add("interview")
    if tambahan("wawancara-tamu", "film-wawancara"):
        s.add("interview_film")
    return s


def tema_acara(ev):
    """Warna & huruf = gaya undangan (themes/<gaya>/theme.css) ditimpa config.theme klien — sama dengan halaman web."""
    tema = {}
    css = Path(__file__).resolve().parents[2] / "undangan-digital" / "themes" / str(ev.get("style") or "") / "theme.css"
    if css.exists():
        teks = css.read_text(encoding="utf-8")
        for k in ("bg", "fg", "accent", "card"):
            m = re.search(rf"--{k}:\s*(#[0-9A-Fa-f]{{6}})", teks)
            if m:
                tema[k] = m.group(1)
        for k, var in (("font_display", "font-display"), ("font_body", "font-body")):
            m = re.search(rf"--{var}:\s*'([^']+)'", teks)
            if m:
                tema[k] = m.group(1)
    tema["motif"] = ev.get("style")
    tema.update({k: v for k, v in ((ev.get("config") or {}).get("theme") or {}).items() if v})  # config.theme = satu sumber
    return tema


def momen_acara(cfg):
    """Susunan acara dengan jam mulai, untuk mengelompokkan foto: rundown (jam saja) atau schedule undangan. Tanpa jam = tidak dipakai."""
    dasar = re.match(r"(\d{4}-\d{2}-\d{2})T[\d:]+(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$", str(cfg.get("date") or ""))
    hasil = []
    for r in cfg.get("rundown") or []:
        j = re.search(r"(\d{1,2})[.:](\d{2})", str(r.get("time") or ""))
        if r.get("title") and j and dasar:
            hasil.append({"judul": r["title"], "mulai": f"{dasar[1]}T{int(j[1]):02d}:{j[2]}:00{dasar[2]}"})
    if not hasil:
        hasil = [{"judul": s["title"], "mulai": s["start"]} for s in cfg.get("schedule") or [] if s.get("title") and s.get("start")]
    return sorted(hasil, key=lambda m: datetime.fromisoformat(m["mulai"].replace("Z", "+00:00")))


def tanggal_indo(iso):
    y, m, d = map(int, iso[:10].split("-"))
    return f"{d} {BULAN[m - 1]} {y}"


def aman(teks):
    return re.sub(r'[\\/:*?"<>|]+', "", teks).strip()[:60] or "tamu"


def siapkan(ctx, slug, musik=None, hari=None, tegak=False):
    db, r2, drive = ctx["db"], ctx["r2"], ctx["drive"]
    ev = db.acara(slug)
    cfg = ev.get("config") or {}
    st_cfg = cfg.get("serah_terima") or {}
    beli = layanan_dibeli(cfg.get("paket"))
    layanan = beli if beli is not None else (st_cfg.get("services") or SEMUA_LAYANAN)
    folder = ARSIP / slug
    asli, hasil = folder / "asli", folder / "hasil"
    nama_pasangan = " & ".join(cfg.get("names") or [slug])
    merek = "" if cfg.get("kredit") is False else "dibuat oleh dua kenari"  # paket premium tanpa kredit
    tgl = (cfg.get("date") or datetime.now().isoformat())[:10]

    # ---- 1. unduh dari R2 (lewati yang sudah ada & ukurannya sama) ----
    lapor(f"\n1/5  Mengunduh file acara '{slug}' dari R2 …")
    sembunyi = db.disembunyikan(ev["id"])
    semua = r2.daftar(f"events/{slug}/")
    berkas = [o for o in semua if o["key"] not in sembunyi]
    baru = 0
    for o in berkas:
        p = asli / o["key"].split("/", 2)[2]
        o["path"] = p
        if p.exists() and p.stat().st_size == o["size"]:
            continue
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_name(p.name + ".part")
        r2.unduh(o["key"], tmp)
        tmp.replace(p)
        baru += 1
    lapor(f"     {len(berkas)} file ({baru} baru diunduh, {len(sembunyi & {o['key'] for o in semua})} disembunyikan tidak ikut)")

    for o in berkas:
        o["layanan"], o["jenis"] = jenis(o["key"])
    berkas.sort(key=lambda o: (o["key"].split("/")[3] if o["key"].count("/") > 3 else "", o["waktu"], o["key"]))
    info_suara = db.info_suara(ev["id"])
    info_wawancara = db.wawancara(ev["id"])  # klip Wawancara Tamu ada di folder ipadbooth-acara; dikenali dari tabelnya
    for o in berkas:
        if o["key"] in info_wawancara:
            o["layanan"], o["jenis"] = "wawancara", "wawancara"
    wawancara = [o for o in berkas if o["jenis"] == "wawancara"]
    foto = [o for o in berkas if o["jenis"] == "foto"]
    suara = [o for o in berkas if o["jenis"] == "suara"]
    video = [o for o in berkas if o["jenis"] == "video"]
    per_key = {o["key"]: o for o in berkas}
    foto_suara = {k: per_key[v["foto"]] for k, v in info_suara.items() if v.get("foto") in per_key}  # suara -> foto penelepon

    # ---- 2. film ucapan ----
    film_path = highlight = None
    if "film" in layanan and (video or suara):
        lapor("\n2/5  Membuat film ucapan …")
        musik = musik or next((p for p in sorted(folder.glob("musik.*"))), None)
        if not musik:
            lapor("     (tanpa musik: taruh file 'musik.mp3' di folder acara atau pakai --musik)")
        klip = [{"path": o["path"], "jenis": "video" if o["jenis"] == "video" or video_penelepon(o["key"]) else "suara",
                 "nama": (info_suara.get(o["key"]) or {}).get("nama")} for o in berkas if o["jenis"] in ("video", "suara")]
        tamu = db.tamu(ev["id"]) + [k["nama"] for k in klip if k.get("nama")]
        film_path, dur, lewat = film.buat_film(klip, hasil / "Film Ucapan.mp4", folder / "kerja-film", tema_acara(ev),
                                              nama_pasangan, tanggal_indo(tgl).upper(), tamu, musik,
                                              "tegak" if tegak else "lebar", lapor=lambda m: lapor("    " + m), merek=merek)
        highlight = film.buat_highlight(klip, hasil / "Highlight 60 detik.mp4", folder / "kerja-film", tema_acara(ev), nama_pasangan,
                                        tanggal_indo(tgl).upper(), musik, merek, lapor=lambda m: None)
        if highlight:
            lapor(f"     highlight Instagram: {film.probe(highlight)[0]:.0f} detik, tegak 9:16")
        lapor(f"     film jadi: {int(dur // 60)} menit {int(dur % 60)} detik" + (f", {len(lewat)} klip rusak dilewati: {', '.join(lewat)}" if lewat else ""))
    else:
        lapor("\n2/5  Film ucapan: tidak dipesan / tidak ada klip, dilewati")

    film_w = None
    if "interview_film" in layanan and wawancara:
        lapor("\n2b   Membuat film wawancara …")
        klip_w, tanya_lalu = [], None
        for o in sorted(wawancara, key=lambda o: (info_wawancara[o["key"]].get("tanya") or "", o["waktu"])):
            w = info_wawancara[o["key"]]
            if w.get("tanya") and w["tanya"] != tanya_lalu:
                klip_w.append({"jenis": "kartu", "baris": baris_kartu(w["tanya"])})
                tanya_lalu = w["tanya"]
            klip_w.append({"path": o["path"], "jenis": "video", "nama": w.get("nama")})  # webm/mp4 dijadikan mp4 oleh ffmpeg
        film_w, dur_w, _ = film.buat_film(klip_w, hasil / "Film Wawancara.mp4", folder / "kerja-film", tema_acara(ev),
                                          nama_pasangan, tanggal_indo(tgl).upper(),
                                          [w["nama"] for w in info_wawancara.values() if w.get("nama")], musik,
                                          "tegak" if tegak else "lebar", lapor=lambda m: lapor("    " + m), merek=merek,
                                          judul="FILM WAWANCARA")
        lapor(f"     film wawancara jadi: {int(dur_w // 60)} menit {int(dur_w % 60)} detik")

    # ---- 3. ZIP album ----
    zip_path = None
    if "album" in layanan and foto:
        lapor("\n3/5  Membuat ZIP album …")
        zip_path = hasil / "Album Foto.zip"
        tanda = [[o["key"], o["size"]] for o in foto]
        cat = zip_path.with_suffix(".json")
        if zip_path.exists() and cat.exists() and json.loads(cat.read_text()) == tanda:
            lapor("     ZIP sudah ada dan tidak berubah, dilewati")
        else:
            tmp = zip_path.with_suffix(".part")
            tmp.parent.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED) as z:  # foto sudah terkompresi
                for i, o in enumerate(foto, 1):
                    z.write(o["path"], f"{i:04d}-{o['key'].split('/')[2]}{o['path'].suffix.lower()}")
            tmp.replace(zip_path)
            cat.write_text(json.dumps(tanda))
            lapor(f"     {len(foto)} foto, {zip_path.stat().st_size / 1e6:.0f} MB")

    suara_zip = None
    if "voice" in layanan and suara:
        suara_zip = hasil / "Pesan Suara.zip"
        tanda = [[o["key"], o["size"]] + ([foto_suara[o["key"]]["key"]] if o["key"] in foto_suara else []) for o in suara]
        cat = suara_zip.with_suffix(".json")
        if not (suara_zip.exists() and cat.exists() and json.loads(cat.read_text()) == tanda):
            tmp = suara_zip.with_suffix(".part")
            tmp.parent.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(tmp, "w", zipfile.ZIP_STORED) as z:
                for i, o in enumerate(suara, 1):
                    siapa = (info_suara.get(o["key"]) or {}).get("nama")
                    dasar = f"{i:03d} - {aman(siapa) if siapa else 'tamu'}" + (" (dari jauh)" if (info_suara.get(o["key"]) or {}).get("jauh") else "")
                    z.write(o["path"], dasar + o["path"].suffix.lower())
                    if o["key"] in foto_suara:
                        z.write(foto_suara[o["key"]]["path"], dasar + foto_suara[o["key"]]["path"].suffix.lower())
            tmp.replace(suara_zip)
            cat.write_text(json.dumps(tanda))

    # ---- 4. Google Drive ----
    lapor("\n4/5  Mengunggah ke Google Drive …")
    akar = drive.folder("Dua Kenari")
    f_acara = drive.folder(aman(f"{tgl} {nama_pasangan}"), akar)
    sub = {}

    def ke(nama_sub):
        if nama_sub not in sub:
            sub[nama_sub] = drive.folder(nama_sub, f_acara)
        return sub[nama_sub]

    ada = drive.isi(f_acara)
    naik = [0, 0]

    def unggah(path, nama, nama_sub, dk_key):
        cur = ada.get(dk_key)
        size = Path(path).stat().st_size
        if cur and cur["size"] == size and (not cur.get("md5") or cur["md5"] == sha(path)):
            naik[1] += 1
            return cur["id"]
        fid = drive.unggah(path, nama, ke(nama_sub) if nama_sub else f_acara, dk_key, cur["id"] if cur else None)
        ada[dk_key] = {"id": fid, "size": size}
        naik[0] += 1
        return fid

    LETAK = {"foto": "Album Foto", "video": "Video Booth", "suara": "Pesan Suara", "pdf": "Buku Tamu", "halaman": "Buku Tamu",
             "poster": "Poster", "foto-penelepon": "Pesan Suara", "wawancara": "Wawancara Tamu", "lain": "Lainnya"}
    for i, o in enumerate(berkas, 1):
        nama = Path(o["key"]).name
        if o["jenis"] == "suara":
            siapa = (info_suara.get(o["key"]) or {}).get("nama")
            jauh = " (dari jauh)" if (info_suara.get(o["key"]) or {}).get("jauh") else ""
            nama = f"{i:03d} - {aman(siapa)}{jauh}{o['path'].suffix}" if siapa else nama
        elif o["jenis"] == "wawancara":
            siapa = info_wawancara[o["key"]].get("nama")
            nama = f"{i:03d} - {aman(siapa)}{o['path'].suffix}" if siapa else nama
        o["drive"] = unggah(o["path"], nama, LETAK[o["jenis"]], o["key"])
        if i % 25 == 0:
            lapor(f"     {i}/{len(berkas)} file asli …")
    tambahan = folder / "tambahan"  # PDF buku tamu / poster yang diunduh manual dari halaman Buku Tamu
    for p in sorted(tambahan.glob("*")) if tambahan.exists() else []:
        o = {"key": f"tambahan/{p.name}", "path": p, "size": p.stat().st_size, "layanan": "bukutamu",
             "jenis": "poster" if p.name.lower().startswith("poster") else ("pdf" if p.suffix.lower() == ".pdf" else "halaman")}
        o["drive"] = unggah(p, p.name, LETAK[o["jenis"]], o["key"])
        berkas.append(o)
    film_id = unggah(film_path, "Film Ucapan.mp4", None, "hasil/film-ucapan.mp4") if film_path else None
    zip_id = unggah(zip_path, "Album Foto.zip", None, "hasil/album-foto.zip") if zip_path else None
    suara_zip_id = unggah(suara_zip, "Pesan Suara.zip", None, "hasil/pesan-suara.zip") if suara_zip else None
    fw_id = unggah(film_w, "Film Wawancara.mp4", None, "hasil/film-wawancara.mp4") if film_w else None
    hl_id = unggah(highlight, "Highlight 60 detik.mp4", None, "hasil/highlight.mp4") if highlight else None
    drive.bagikan(f_acara)  # siapa pun yang punya link bisa melihat (link hanya ada di balik PIN)
    lapor(f"     {naik[0]} file diunggah, {naik[1]} sudah ada (dilewati)")

    # Cek lengkap: setiap file R2 yang bukan disembunyikan harus ada di Drive dengan ukuran sama.
    ada = drive.isi(f_acara)
    cocok = sum(1 for o in semua if o["key"] in ada and ada[o["key"]]["size"] == o["size"])
    wajib = len([o for o in semua if o["key"] not in sembunyi])

    # ---- 5. halaman serah terima ----
    lapor("\n5/5  Mengisi halaman serah terima …")
    F = lambda o: {"id": o["drive"], "name": Path(o["key"]).name, "size": o["size"]}  # noqa: E731
    manifest = {}
    if film_id:
        manifest["film"] = {"file": {"id": film_id, "size": film_path.stat().st_size}, "duration": round(film.probe(film_path)[0])}
        if hl_id:
            manifest["film"]["highlight"] = {"id": hl_id, "size": highlight.stat().st_size}
    bt = [o for o in berkas if o["layanan"] == "bukutamu"]
    pdf = next((o for o in bt if o["jenis"] == "pdf"), None)
    hal = sorted((o for o in bt if o["jenis"] == "halaman"), key=lambda o: o["key"])
    if "guestbook" in layanan and (pdf or hal):
        manifest["guestbook"] = {**({"pdf": F(pdf)} if pdf else {}), "pages": [F(o) for o in hal]}
    if foto and "album" in layanan:
        jam = db.waktu_foto(ev["id"])
        foto = sorted(foto, key=lambda o: (jam.get(o["key"]) is None, datetime.fromisoformat(jam[o["key"]].replace("Z", "+00:00")).timestamp() if jam.get(o["key"]) else 0))
        momen = momen_acara(ev.get("config") or {})
        manifest["album"] = {"photos": [{**F(o), **({"waktu": jam[o["key"]]} if jam.get(o["key"]) else {})} for o in foto], **({"momen": momen} if momen else {}), "count": len(foto), "folder_url": drive.url_folder(ke("Album Foto")),
                             **({"zip": {"id": zip_id, "size": zip_path.stat().st_size}} if zip_id else {})}
    if suara and "voice" in layanan:
        manifest["voice"] = [{"file": F(o), "guest": (info_suara.get(o["key"]) or {}).get("nama"),
                              **({"photo": F(foto_suara[o["key"]])} if o["key"] in foto_suara else {}),
                              **({"video": True} if video_penelepon(o["key"]) else {}),
                              **({"remote": True} if (info_suara.get(o["key"]) or {}).get("jauh") else {}),
                              "duration": (info_suara.get(o["key"]) or {}).get("detik") or round((film.probe(o["path"]) or [0])[0])} for o in suara]
    if wawancara and "interview" in layanan:
        manifest["interview"] = {"count": len(wawancara), "folder_url": drive.url_folder(ke("Wawancara Tamu"))}
        if fw_id:
            manifest["interview"]["film"] = {"file": {"id": fw_id, "size": film_w.stat().st_size}, "duration": round(film.probe(film_w)[0])}
    if suara_zip_id:
        manifest["voice_zip"] = {"id": suara_zip_id, "size": suara_zip.stat().st_size}
    manifest["stats"] = {"foto": len(foto), "pesan_suara": len(suara), "video": len(video), "ucapan": db.jumlah_ucapan(ev["id"]),
                         "tamu": len(set(db.tamu(ev["id"])))}
    pos = [o for o in bt if o["jenis"] == "poster"]
    if pos and "poster" in layanan:
        manifest["poster"] = [{"title": "Poster Pohon Kenangan" if "pohon" in o["key"].lower() else "Poster kenangan", "file": F(o)} for o in pos]

    lama = db.serahan(ev["id"]) or {}
    data = {"manifest": manifest, "drive_url": drive.url_folder(f_acara), "film_url": drive.url_file(film_id) if film_id else None,
            "status": "ready" if lama.get("status") != "purged" else "purged",
            "ready_at": lama.get("ready_at") or datetime.now(timezone.utc).isoformat(),
            "r2_file_count": wajib, "drive_file_count": cocok}
    if hari or st_cfg.get("retention_days"):
        data["retention_days"] = int(hari or st_cfg["retention_days"])
    row = db.simpan_serahan(ev["id"], data)
    pin = None
    if not row.get("pin_hash"):
        pin = buat_pin(ctx, ev, row)
    link = f"{ctx['halaman']}?d={row['token']}"
    lapor(f"\nSELESAI. Arsip Drive lengkap: {cocok}/{wajib} file asli.")
    lapor(f"Link untuk pengantin: {link}")
    if pin:
        lapor(f"PIN: {pin}   (juga disimpan di {folder / 'PIN.txt'})")
    lapor(f"Masa simpan di R2 sampai: {row.get('purge_after', '')[:10]}")
    return {"link": link, "pin": pin, "row": row, "cocok": cocok, "wajib": wajib}


def buat_pin(ctx, ev, row):
    pin = f"{secrets.randbelow(10 ** 6):06d}"
    ctx["db"].set_pin(ev["id"], pin)
    folder = ARSIP / ev["slug"]
    folder.mkdir(parents=True, exist_ok=True)
    nama = " & ".join((ev.get("config") or {}).get("names") or [])
    link = f"{ctx['halaman']}?d={row['token']}"
    (folder / "PIN.txt").write_text(
        f"PIN: {pin}\nLink: {link}\n\nPesan WhatsApp untuk pengantin:\n"
        f"Halo {nama}! Semua kenangan dari hari bahagia kalian sudah kami rangkai di satu halaman: film ucapan, foto, "
        f"buku tamu, dan pesan suara.\n\nBuka: {link}\nPIN: {pin}\n\nSemua file juga sudah tersimpan di Google Drive. "
        f"Terima kasih sudah memercayakan hari istimewa kalian kepada kami. — Atelier Dua Kenari\n", encoding="utf-8")
    return pin


def pengingat(ctx, batas=14):
    rows = ctx["db"].pengingat()
    if not rows:
        lapor("Tidak ada acara yang sedang menunggu masa simpan habis.")
        return rows
    lapor("Masa simpan di R2 (acara yang sudah diserahkan):")
    for r in rows:
        nama = " & ".join(r.get("names") or [])
        d = r["days_left"]
        tanda = "LEWAT, siap dihapus" if d <= 0 else ("SEGERA" if d <= batas else "")
        lapor(f"  {r['slug']:<24} {nama:<24} sampai {r['purge_after'][:10]}  ({d} hari)  {tanda}")
    return rows


def hapus(ctx, slug, ya=False, paksa=False):
    """Hapus file acara dari R2 hanya bila semua file sudah terbukti ada di Drive."""
    db, r2, drive = ctx["db"], ctx["r2"], ctx["drive"]
    ev = db.acara(slug)
    row = db.serahan(ev["id"])
    if not row or row.get("status") != "ready":
        raise SystemExit("Acara ini belum diserahkan (jalankan 'siapkan' dulu) atau sudah dihapus.")
    batas = datetime.fromisoformat(row["purge_after"])
    if datetime.now(timezone.utc) < batas and not paksa:
        raise SystemExit(f"Masa simpan belum habis (sampai {row['purge_after'][:10]}). Tambahkan --paksa kalau memang mau hapus lebih awal.")
    cfg = ev.get("config") or {}
    f_acara = drive.folder(aman(f"{(cfg.get('date') or '')[:10]} {' & '.join(cfg.get('names') or [slug])}"), drive.folder("Dua Kenari"))
    ada = drive.isi(f_acara)
    sembunyi = db.disembunyikan(ev["id"])
    semua = r2.daftar(f"events/{slug}/")
    kurang = [o["key"] for o in semua if o["key"] not in sembunyi and not (o["key"] in ada and ada[o["key"]]["size"] == o["size"])]
    lapor(f"R2: {len(semua)} file ({len(sembunyi & {o['key'] for o in semua})} disembunyikan). "
          f"Drive: {len(semua) - len(kurang) - len(sembunyi & {o['key'] for o in semua})} cocok.")
    if kurang:
        lapor("BATAL. File ini belum ada di Drive (jalankan 'siapkan' lagi):")
        for k in kurang[:20]:
            lapor("  -", k)
        raise SystemExit(2)
    if not ya:
        if input(f"Ketik HAPUS untuk menghapus {len(semua)} file '{slug}' dari R2: ").strip() != "HAPUS":
            raise SystemExit("Dibatalkan.")
    tetap = [o["key"] for o in semua if o["key"].split("/", 2)[2].startswith(SIMPAN_LAMA)]
    r2.hapus([o["key"] for o in semua if o["key"] not in tetap])
    if tetap:
        lapor(f"{len(tetap)} file kapsul waktu TIDAK dihapus (disimpan minimal 1 tahun).")
    db.simpan_serahan(ev["id"], {"status": "purged", "purged_at": datetime.now(timezone.utc).isoformat(),
                                 "drive_file_count": len(semua) - len(sembunyi & {o['key'] for o in semua})})
    db.arsipkan_acara(ev["id"])
    lapor(f"Selesai: {len(semua)} file dihapus dari R2, acara ditandai 'archived'. Halaman serah terima tetap jalan dari Drive.")


def konteks(lokal):
    if lokal:
        root = Path(lokal)
        return {"db": DBLokal(root / "db.json"), "r2": R2Lokal(root / "r2"), "drive": DriveLokal(root / "drive"),
                "halaman": "http://localhost:8091/serah-terima/"}
    env = baca_env()
    return {"db": Supabase(env), "r2": R2(env), "drive": Drive(), "halaman": env.get("SERAH_TERIMA_URL", HALAMAN)}


def main(argv=None):
    ap = argparse.ArgumentParser(description="Serah Terima Kenangan · Atelier Dua Kenari")
    ap.add_argument("perintah", choices=["siapkan", "pengingat", "hapus", "pin"])
    ap.add_argument("slug", nargs="?")
    ap.add_argument("--musik")
    ap.add_argument("--hari", type=int, choices=range(60, 91), metavar="60-90")
    ap.add_argument("--tegak", action="store_true", help="film format tegak 9:16 (untuk HP/Story)")
    ap.add_argument("--ya", action="store_true", help="hapus tanpa konfirmasi")
    ap.add_argument("--paksa", action="store_true", help="hapus sebelum masa simpan habis")
    ap.add_argument("--lokal", help="folder uji (tanpa R2/Drive/Supabase sungguhan)")
    a = ap.parse_args(argv)
    if a.perintah != "pengingat" and not a.slug:
        ap.error("slug acara wajib diisi")
    ctx = konteks(a.lokal)
    if a.perintah == "siapkan":
        return siapkan(ctx, a.slug, a.musik, a.hari, a.tegak)
    if a.perintah == "pengingat":
        return pengingat(ctx)
    if a.perintah == "hapus":
        return hapus(ctx, a.slug, a.ya, a.paksa)
    ev = ctx["db"].acara(a.slug)
    row = ctx["db"].serahan(ev["id"]) or sys.exit("Jalankan 'siapkan' dulu.")
    lapor("PIN baru:", buat_pin(ctx, ev, row))


if __name__ == "__main__":
    main()
