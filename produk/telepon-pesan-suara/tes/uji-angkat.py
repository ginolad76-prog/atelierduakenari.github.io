"""Uji browser: mode angkat gagang + rekam video. Kamera & mikrofon tiruan Chrome; database asli tidak pernah disentuh (config.js dan server diganti tiruan).
Jalankan: python uji-angkat.py [folder-foto]"""
import functools, http.server, json, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
AKAR = Path(__file__).resolve().parents[2]; FOTO = Path(sys.argv[1]) if len(sys.argv) > 1 else None
class Diam(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Diam, directory=str(AKAR)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}/telepon-pesan-suara/"; gagal = []
def cek(nama, ok, info=""):
    print(("LULUS  " if ok else "GAGAL  ") + nama + (f"  ({info})" if info != "" else "")); ok or gagal.append(nama)
# Dibuat cepat: nada dan suara mesin dipendekkan; perilaku lain asli.
CEPAT = """{const g0 = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => { if (c.video && document.body.dataset.gagang !== 'belum') window.KAMERA_DIMINTA = true; return g0(c); };}
window.speechSynthesis && (speechSynthesis.speak = (u) => { (window.UCAP ||= []).push(u.text); setTimeout(() => u.onend && u.onend(), 150); });"""
TANPA_KAMERA = """{const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = (c) => c.video ? Promise.reject(new DOMException('x', 'NotAllowedError')) : g(c);}"""
PESAN = """async () => { const d = await new Promise((r) => { const q = indexedDB.open('telepon-pesan-suara', 1); q.onupgradeneeded = () => q.result.createObjectStore('messages', { keyPath: 'id' }).createIndex('event_slug', 'event_slug'); q.onsuccess = () => r(q.result); });
  const a = await new Promise((r) => { const q = d.transaction('messages').objectStore('messages').getAll(); q.onsuccess = () => r(q.result); }); d.close();
  return Promise.all(a.sort((x, y) => x.created_at.localeCompare(y.created_at)).map(async (m) => ({ mime: m.mime, duration: m.duration, video: !!m.video, status: m.status, name: m.guest_name, photo: !!m.photo, diBaris: m.audio?.byteLength || 0, isi: (await TPS_VIDEO.isi(m))?.byteLength || 0 }))); }"""
layar = lambda p: p.evaluate("document.querySelector('[data-screen]:not([hidden])')?.dataset.screen")
def tunggu(p, nama, ms=15000): p.wait_for_function("n => document.querySelector('[data-screen]:not([hidden])')?.dataset.screen === n", arg=nama, timeout=ms)
def foto(p, n):
    if FOTO: FOTO.mkdir(exist_ok=True); p.screenshot(path=str(FOTO / f"{n}.png"))

with sync_playwright() as pw:
    br = pw.chromium.launch(channel="chrome", headless=True, args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"])
    def buka(q, config="window.UNDANGAN_CONFIG={};", awal="", ukuran=(1180, 820), acara=None):
        c = br.new_context(viewport={"width": ukuran[0], "height": ukuran[1]}, service_workers="block")
        c.route("**/undangan-digital/config.js", lambda r: r.fulfill(body=config, content_type="text/javascript"))
        if acara: c.route("**/undangan-digital/events/contoh-rumah-kenari.json", lambda r: r.fulfill(body=json.dumps(acara), content_type="application/json"))
        c.add_init_script(CEPAT + awal); p = c.new_page(); p.salah = []
        p.on("pageerror", lambda e: p.salah.append(str(e))); p.goto(B + q); tunggu(p, "idle"); return p
    def siap(p): p.click("#idle-title"); p.wait_for_function("document.body.dataset.gagang === 'siap'"); assert layar(p) == "idle"
    GV = "?e=contoh-rumah-kenari&gagang=tahan&video=1"

    p = buka(GV)
    cek("sebelum siap: layar meminta satu sentuhan kru", "sekali" in p.inner_text("#idle-title").lower(), p.inner_text("#idle-title"))
    siap(p); foto(p, "1-siap")
    p.keyboard.down("Space"); tunggu(p, "izin", 20000)
    cek("izin wajah tampil di layar sendiri sebelum kamera menyala", "wajah" in p.inner_text("#izin-teks").lower() and p.evaluate("!window.KAMERA_DIMINTA"), p.inner_text("#izin-teks"))
    ukur = p.evaluate("() => { const t = getComputedStyle(document.querySelector('#izin-teks')); return [parseFloat(t.fontSize), t.opacity]; }")
    cek("teks izin minimal 16 px dan tidak dipudarkan", ukur[0] >= 16 and ukur[1] == "1", ukur)
    cek("waktu baca untuk orang tua minimal 15 detik", p.evaluate("+document.querySelector('[data-screen=izin]').dataset.detik") >= 15)
    p.wait_for_timeout(12000); cek("tamu lambat membaca: 12 detik kemudian belum merekam", layar(p) == "izin" and p.evaluate("!window.KAMERA_DIMINTA"))
    p.click("#izin-setuju")
    p.wait_for_selector("[data-screen=ringing] .cermin", state="visible", timeout=15000); foto(p, "2-hitung")
    muat = "() => [...document.querySelectorAll('[data-screen]:not([hidden]) .key')].filter((b) => b.offsetParent).every((b) => b.getBoundingClientRect().bottom <= innerHeight)"
    cek("iPad mendatar: semua tombol hitung mundur terlihat tanpa menggulir", p.evaluate(muat))
    cek("hitung mundur terlihat bersama cermin", p.inner_text("#hitung") in "321")
    tunggu(p, "record"); p.wait_for_timeout(2600); foto(p, "3-rekam")
    cek("iPad mendatar: tombol selesai terlihat saat merekam", p.evaluate(muat))
    cek("tamu melihat dirinya saat merekam", p.is_visible("[data-screen=record] .cermin"))
    cek("petunjuk lisan meminta nama", any("nama" in u.lower() for u in p.evaluate("window.UCAP")))
    p.keyboard.up("Space"); tunggu(p, "saved"); m = p.evaluate(PESAN); p.wait_for_timeout(700); foto(p, "4-tersimpan")
    cek("tutup gagang = berhenti dan tersimpan sebagai video", len(m) == 1 and m[0]["video"] and m[0]["mime"].startswith("video/"), m)
    cek("isi video ada, tidak ditaruh di daftar pesan", m[0]["isi"] > 20000 and m[0]["diBaris"] == 0)
    p.keyboard.down("Space"); tunggu(p, "ringing"); cek("diangkat lagi dari layar terima kasih: panggilan baru", True)
    p.keyboard.up("Space"); tunggu(p, "idle"); cek("langsung ditutup sebelum rekam: tidak ada pesan", len(p.evaluate(PESAN)) == 1)
    p.evaluate("window.KAMERA_DIMINTA = false"); p.keyboard.down("Space"); tunggu(p, "izin", 20000); p.keyboard.up("Space"); tunggu(p, "idle")
    cek("ditutup saat membaca izin: tidak ada pesan, kamera tidak pernah menyala", len(p.evaluate(PESAN)) == 1 and p.evaluate("!window.KAMERA_DIMINTA"))
    p.keyboard.down("Space"); tunggu(p, "izin", 20000); p.click("#izin-setuju"); tunggu(p, "record", 20000); p.wait_for_timeout(500); p.keyboard.up("Space"); tunggu(p, "idle")
    cek("rekaman terlalu pendek tidak disimpan", len(p.evaluate(PESAN)) == 1)
    # Diangkat lagi saat masih menyimpan: pesan pertama utuh, panggilan kedua jalan.
    p.evaluate("() => { const s = TPS_VIDEO.simpan; TPS_VIDEO.simpan = async (...a) => { await new Promise((r) => setTimeout(r, 900)); return s(...a); }; }")
    p.keyboard.down("Space"); tunggu(p, "izin", 20000); p.click("#izin-setuju"); tunggu(p, "record", 20000); p.wait_for_timeout(2000); p.keyboard.up("Space"); p.wait_for_timeout(250); p.keyboard.down("Space")
    tunggu(p, "ringing"); cek("diangkat saat menyimpan: pesan sebelumnya tetap tersimpan", len(p.evaluate(PESAN)) == 2)
    # Suara saja
    tunggu(p, "izin", 20000); p.click("#izin-suara"); tunggu(p, "ringing"); cek("setelah pilih suara saja, tulisan tidak menyebut wajah", "wajah" not in p.inner_text("#izin").lower(), p.inner_text("#izin"))
    tunggu(p, "record", 20000); cek("suara saja: cermin tidak tampil", not p.is_visible("[data-screen=record] .cermin")); p.wait_for_timeout(2000); p.keyboard.up("Space"); tunggu(p, "saved")
    m = p.evaluate(PESAN); cek("suara saja tersimpan sebagai audio", len(m) == 3 and not m[2]["video"] and m[2]["mime"].startswith("audio/"), m[2]["mime"])
    # Gagang tercabut: trek mikrofon berakhir
    p.evaluate("() => { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => (window.ALIR = await g(c)); }")
    p.keyboard.down("Space"); tunggu(p, "izin", 20000); p.click("#izin-setuju"); tunggu(p, "record", 20000); p.wait_for_timeout(2200)
    p.evaluate("() => { const t = ALIR.getAudioTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); }"); tunggu(p, "saved")
    cek("gagang tercabut saat merekam: yang sudah terekam disimpan", len(p.evaluate(PESAN)) == 4); p.keyboard.up("Space")
    # Halaman pengantin dan dengar ulang memutar video
    p.wait_for_timeout(400); tautan = p.get_attribute("#qr", "data-url")
    q = p.context.new_page(); q.goto(B + "pengantin/?e=contoh-rumah-kenari"); q.wait_for_selector("#msgs li"); q.locator("#msgs li button").first.click(); q.wait_for_function("document.querySelector('#player-video')?.videoWidth > 0", timeout=5000)
    cek("kotak pengantin: video diputar di layar video", q.is_visible("#player-video") and q.evaluate("document.querySelector('#player-video').videoWidth") > 0); 
    if FOTO: q.screenshot(path=str(FOTO / "5-pengantin.png"))
    q.locator("#msgs li button").nth(2).click(); q.wait_for_timeout(400); cek("kotak pengantin: pesan suara tetap pemutar suara", q.is_visible("#player") and not q.is_visible("#player-video"))
    q.goto(tautan); q.wait_for_selector("#player-video", state="visible"); cek("QR tamu: video bisa ditonton ulang", True); q.close()
    cek("tanpa error JavaScript", not p.salah, p.salah); p.context.close()

    for nama, uk, besar in (("iPad tegak", (820, 1180), False), ("HP tegak", (390, 844), False), ("teks sistem 200%", (1180, 820), True)):
        p = buka(GV, ukuran=uk, awal="document.documentElement.style.zoom = '1.6';" if besar else ""); siap(p); p.keyboard.down("Space"); tunggu(p, "izin", 20000)
        p.locator("#izin-setuju").scroll_into_view_if_needed(); foto(p, "8-izin-" + nama.split()[0].lower() + ("-besar" if besar else ""))
        cek(f"{nama}: layar izin tidak melebar dan tombol setuju bisa disentuh", p.evaluate("document.documentElement.scrollWidth <= innerWidth") and p.locator("#izin-setuju").is_visible()
            and p.evaluate("() => { const r = document.querySelector('#izin-setuju').getBoundingClientRect(); return r.height >= 44 && r.bottom <= innerHeight; }")); p.context.close()
    p = buka(GV, awal=TANPA_KAMERA); siap(p); p.keyboard.down("Space"); tunggu(p, "izin", 20000); p.click("#izin-setuju"); tunggu(p, "record", 20000); p.wait_for_timeout(2000); p.keyboard.up("Space"); tunggu(p, "saved"); m = p.evaluate(PESAN)
    cek("kamera ditolak: otomatis suara saja", len(m) == 1 and not m[0]["video"] and m[0]["mime"].startswith("audio/")); p.context.close()

    ev = json.loads((AKAR / "undangan-digital/events/contoh-rumah-kenari.json").read_text(encoding="utf-8")); ev["audio_guestbook"] = {"max_seconds": 3, "izin_detik": 3}
    p = buka(GV, acara=ev); siap(p); p.keyboard.down("Space"); tunggu(p, "izin", 20000); tunggu(p, "record", 20000)
    cek("waktu baca habis tanpa pilihan: hanya suara, kamera tidak menyala", not p.is_visible("[data-screen=record] .cermin") and p.evaluate("!window.KAMERA_DIMINTA")); tunggu(p, "saved", 8000)
    cek("gagang lupa ditutup: berhenti di batas waktu dan tersimpan", len(p.evaluate(PESAN)) == 1 and "kembali" in p.inner_text("#taruh").lower(), p.inner_text("#taruh"))
    p.click("[data-screen=saved] [data-go=idle]"); cek("layar diam mengingatkan menaruh gagang", "kembali" in p.inner_text("#idle-title").lower(), p.inner_text("#idle-title"))
    p.keyboard.up("Space"); p.wait_for_timeout(200); cek("setelah ditaruh, siap untuk tamu berikutnya", "angkat" in p.inner_text("#idle-title").lower()); p.context.close()

    p = buka("?e=contoh-rumah-kenari&gagang=ketuk"); siap(p); p.keyboard.press("Space"); tunggu(p, "ringing"); cek("tanpa tambahan video: izin hanya suara", "wajah" not in p.inner_text("#izin").lower())
    tunggu(p, "record", 20000); p.wait_for_timeout(1900); p.keyboard.press("Space"); tunggu(p, "saved"); m = p.evaluate(PESAN); cek("satu ketukan per angkat/tutup: tersimpan audio", len(m) == 1 and not m[0]["video"]); p.context.close()

    p = buka("?e=contoh-rumah-kenari&video=1"); p.click("#start"); tunggu(p, "name"); p.click("#call"); tunggu(p, "izin", 20000)
    cek("alur sentuh dengan video: tetap lewat layar izin", p.evaluate("!window.KAMERA_DIMINTA")); p.context.close()
    # Alur sentuh lama (tanpa gagang, tanpa video) tetap sama; lalu menu kru mengatur tombol.
    p = buka("?e=contoh-rumah-kenari"); p.click("#start"); tunggu(p, "name"); p.fill("#guest-name", "Tante Rina"); p.click("#call"); tunggu(p, "record", 20000); p.wait_for_timeout(1900); p.click("#stop"); tunggu(p, "saved")
    m = p.evaluate(PESAN); cek("alur sentuh lama tetap jalan", m[0]["name"] == "Tante Rina" and m[0]["mime"].startswith("audio/") and not m[0]["video"])
    p.click("[data-go=idle] >> visible=true"); p.click("#queue-btn"); p.select_option("#gagang-mode", "tahan"); p.click("#gagang-tombol"); p.keyboard.press("F8")
    cek("menu kru: tombol bisa dipilih", "F8" in p.inner_text("#gagang-status"), p.inner_text("#gagang-status"))
    p.keyboard.down("F8"); p.wait_for_timeout(200); cek("menu kru: posisi gagang terlihat, tidak memulai panggilan", "terangkat" in p.inner_text("#gagang-status").lower() and layar(p) == "idle"); p.keyboard.up("F8"); p.wait_for_timeout(200)
    if FOTO: p.locator("#gagang-mode").scroll_into_view_if_needed(); foto(p, "6-menu-kru")
    p.reload(); tunggu(p, "idle"); cek("pilihan tombol diingat tablet", p.evaluate("document.body.dataset.gagang") == "belum"); p.context.close()

    # Server tiruan: unggah video, dan video yang ditolak server lama tidak menahan pesan lain.
    KODE = "localStorage.setItem('telepon:contoh-rumah-kenari:kode','kode-uji-1');"
    def server(tolak):
        p = None; jejak = {"sign": [], "put": [], "reg": []}
        def jawab(r):
            u = r.request.url; b = r.request.post_data_json if r.request.method == "POST" else None
            h = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}
            if r.request.method == "OPTIONS": return r.fulfill(status=204, headers=h)
            if "get_event" in u: return r.fulfill(json={**ev, "is_sample": False, "audio_guestbook": {}, "paket": {"telepon-pesan-suara": {"pilihan": "gagang", "tambahan": ["video-penelepon"]}}}, headers=h)
            if "r2-sign" in u: jejak["sign"].append(b); return r.fulfill(json={"key": f"k{len(jejak['sign'])}", "url": "https://stub.test/r2/x", "headers": {"content-type": "x/y"}}, headers=h)
            if "/r2/" in u: jejak["put"].append(len(r.request.post_data_buffer or b"")); return r.fulfill(status=200, headers=h)
            if "register_audio" in u:
                if tolak and b["p_mime"].startswith("video/"): return r.fulfill(status=400, json={"message": 'new row violates check constraint "audio_messages_mime_check"'}, headers=h)
                jejak["reg"].append(b); return r.fulfill(json="ready", headers=h)
            return r.fulfill(json=None, headers=h)
        c = br.new_context(viewport={"width": 1180, "height": 820}, service_workers="block")
        c.route("**/undangan-digital/config.js", lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x'};", content_type="text/javascript"))
        c.route("https://stub.test/**", jawab); c.add_init_script(CEPAT + KODE + "localStorage.setItem('telepon:gagang', JSON.stringify({mode:'tahan',tombol:'F9'}));"); p = c.new_page(); p.goto(B + "?e=contoh-rumah-kenari"); tunggu(p, "idle"); siap(p); return p, jejak
    p, j = server(False); p.keyboard.down("F9"); tunggu(p, "izin", 20000); p.click("#izin-setuju"); tunggu(p, "record", 20000); p.wait_for_timeout(2500); p.keyboard.up("F9"); tunggu(p, "saved"); p.wait_for_function("document.querySelector('#queue-btn').dataset.state === 'ok'", timeout=9000)
    # Status "ok" juga berarti "antrean kosong", termasuk sebelum pesan sempat masuk antrean: tunggu unggahannya sendiri (maks 15 dtk).
    for _ in range(150):
        if j["sign"] and j["reg"]: break
        p.wait_for_timeout(100)
    print(f"   (unggahan tercatat setelah menunggu {_ * 100} ms)")
    cek("video terunggah dan tercatat", bool(j["sign"]) and bool(j["reg"]) and j["sign"][0]["ext"] in ("mp4", "webm") and j["sign"][0]["size"] > 20000 and j["reg"][0]["p_mime"].startswith("video/"), j["sign"][0]); p.context.close()
    p, j = server(True); p.keyboard.down("F9"); tunggu(p, "izin", 20000); p.click("#izin-setuju"); tunggu(p, "record", 20000); p.wait_for_timeout(2000); p.keyboard.up("F9"); tunggu(p, "saved")
    p.wait_for_timeout(600); p.keyboard.down("F9"); tunggu(p, "izin", 20000); p.click("#izin-suara"); tunggu(p, "record", 20000); p.wait_for_timeout(2000); p.keyboard.up("F9"); tunggu(p, "saved"); p.wait_for_timeout(1500)
    cek("server belum menerima video: pesan suara tetap terkirim, video aman di tablet", len(j["reg"]) == 1 and [x["status"] for x in p.evaluate(PESAN)] == ["local", "done"] and "video" in p.inner_text("#queue-label"), p.inner_text("#queue-label")); p.context.close()
    # Server putus: kru dan tamu tidak boleh melihat pesan mentah browser ("Failed to fetch") atau kode HTTP.
    for nama, balas in (("putus", lambda r: r.abort()), ("galat 503", lambda r: r.fulfill(status=503, body="x"))):
        c = br.new_context(viewport={"width": 360, "height": 780}, service_workers="block")
        c.route("**/undangan-digital/config.js", lambda r: r.fulfill(body="window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x'};", content_type="text/javascript"))
        c.route("https://stub.test/**", balas); p = c.new_page(); p.goto(B + "?e=contoh-rumah-kenari"); tunggu(p, "fail"); t = p.inner_text("#fail-msg")
        cek(f"server {nama}: pesan bahasa Indonesia", "Sambungan ke server" in t and "fetch" not in t and "HTTP" not in t, t); c.close()
    br.close()
srv.shutdown(); print(f"\n{len(gagal)} gagal" + (": " + "; ".join(gagal) if gagal else "")); sys.exit(bool(gagal))
