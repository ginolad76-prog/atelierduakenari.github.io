"""Buku Tamu, Halo, dan Booth dipakai bergantian di satu tablet, lalu sinyal hilang: ketiganya harus tetap terbuka.
Server tiruan mengganti config.js dan semua alamat luar diblokir, jadi database asli tidak pernah disentuh. Jalankan: python uji-offline.py"""
import functools, http.server, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
AKAR = Path(__file__).resolve().parents[2]
class Server(http.server.ThreadingHTTPServer): request_queue_size = 256
class Diam(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()  # simpanan biasa browser tidak boleh menolong
    def do_GET(self):
        if not self.path.split("?")[0].endswith("/config.js"): return super().do_GET()
        isi = b"window.UNDANGAN_CONFIG={};window.BOOTH_CONFIG={merek:'dk'};"
        self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.send_header("Content-Length", str(len(isi))); self.end_headers(); self.wfile.write(isi)
srv = Server(("127.0.0.1", 0), functools.partial(Diam, directory=str(AKAR)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}/"; gagal = []
APL = {"Buku Tamu": "buku-tamu-digital/buku/?e=contoh-rumah-kenari", "Halo": "telepon-pesan-suara/?e=contoh-rumah-kenari", "Booth": "ipadbooth-acara/uji/?e=contoh-rumah-kenari"}
AWALAN = {"Buku Tamu": "dk-bukutamu-", "Halo": "dk-telepon-", "Booth": "dk-booth-"}
def cek(nama, ok, info=""):
    print(("LULUS  " if ok else "GAGAL  ") + nama + (f"  ({info})" if info != "" else ""), flush=True); ok or gagal.append(nama)
# ready tidak pernah gagal sendiri, jadi diberi batas 20 detik supaya uji ini tidak macet
SIAP = """Promise.race([navigator.serviceWorker.ready.then(() => ''), new Promise((r) => setTimeout(async () => { const d = await navigator.serviceWorker.getRegistrations();
  r('belum siap: ' + (d.map((x) => [x.scope, x.installing?.state, x.waiting?.state, x.active?.state].join(' ')).join(' | ') || 'tidak terdaftar')); }, 20000))])"""
teks = lambda p: " ".join(p.inner_text("body").split())
with sync_playwright() as pw:
    br = pw.chromium.launch(channel="chrome", headless=True, args=["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    c = br.new_context(viewport={"width": 1180, "height": 820}); p = c.new_page(); nyala = {}
    p.goto(B + "bersama/sentuh.css"); p.evaluate("Promise.all(['dk-telepon-v1','dk-booth-v1','aplikasi-lain-v1'].map((n) => caches.open(n)))")
    for n, u in APL.items():
        for _ in range(2):  # kunjungan kedua sudah dilayani service worker, seperti pemakaian sebenarnya
            p.goto(B + u); siap = p.evaluate(SIAP); p.wait_for_timeout(1500)
            if siap: break
        nyala[n] = teks(p); cek(f"{n} terbuka saat ada sinyal", len(nyala[n]) > 20 and not siap, siap or nyala[n][:70])
    ada = p.evaluate("caches.keys()")
    for n, a in AWALAN.items(): cek(f"simpanan {n} masih ada, satu versi saja", sum(k.startswith(a) for k in ada) == 1, ada)
    cek("simpanan aplikasi lain tidak ikut terhapus", "aplikasi-lain-v1" in ada)
    srv.shutdown(); srv.server_close(); c.set_offline(True)
    for n, u in APL.items():
        p = c.new_page()  # tab baru: satu kegagalan tidak menyeret aplikasi berikutnya
        try: p.goto(B + u); p.wait_for_timeout(1500); t = teks(p)
        except Exception as e: t = "tidak terbuka: " + str(e)[:90]
        cek(f"{n} tetap terbuka tanpa sinyal", t[:40] == nyala[n][:40], t[:90])
    br.close()
print(len(gagal), "gagal", flush=True); sys.exit(1 if gagal else 0)
