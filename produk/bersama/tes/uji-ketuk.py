# Uji tetap: tautan harus pindah halaman saat DISENTUH di iPhone (pelajaran bug Koi 23 Des, diteruskan PUSAT).
# Safari iPhone bisa membatalkan pindah halaman bila halaman menambah isi baru atau mengklik sesuatu lewat kode
# selama jari menyentuh tautan (antara touchstart dan click). sentuh.js (riak), bunyi.js (getar iPhone lewat sakelar)
# dan gerak.js (riak emas) dipakai banyak produk Kenari, jadi uji ini menjaga:
#   1. tidak ada elemen baru dan tidak ada klik lewat kode saat pointerdown/touchstart di sebuah TAUTAN (a[href]);
#   2. tombol biasa tetap mendapat riak (efek tidak hilang);
#   3. ketukan sungguhan di tautan benar-benar pindah halaman.
# Jalankan dari akar repo: python produk/bersama/tes/uji-ketuk.py   (perlu playwright + webkit)
# config.js diganti kosong: tidak menyentuh database asli.
import pathlib, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

AKAR = pathlib.Path(__file__).resolve().parents[3]
with socket.socket() as s:
    s.bind(("127.0.0.1", 0)); PORT = s.getsockname()[1]
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"], cwd=AKAR, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = f"http://127.0.0.1:{PORT}/"
# Halaman uji buatan: semua bentuk tautan yang disasar sentuh.js / gerak.js, plus satu tombol biasa.
UJI = """<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/produk/bersama/sentuh.css"></head><body style="font:16px sans-serif;padding:20px">
<nav class="nav"><a href="/produk/bersama/tes/tujuan.html?d=nav">Menu nav</a></nav>
<p><a class="tombol" href="/produk/bersama/tes/tujuan.html?d=tombol">Tautan tombol</a></p>
<p><a class="btn" href="/produk/bersama/tes/tujuan.html?d=btn">Tautan btn</a></p>
<p><a class="kartu" href="/produk/bersama/tes/tujuan.html?d=kartu" style="display:block;padding:20px;border:1px solid">Tautan kartu</a></p>
<p><a role="button" href="/produk/bersama/tes/tujuan.html?d=role">Tautan role button</a></p>
<p><a href="/produk/bersama/tes/tujuan.html?d=polos">Tautan polos</a></p>
<p><button class="tombol" type="button" id="tombol-biasa">Tombol biasa</button></p>
<script src="/produk/bersama/SKRIP"></script><script src="/produk/bersama/bunyi.js"></script></body></html>"""
TUJUAN = "<!doctype html><title>tujuan</title><p>sampai</p>"
# Halaman produk sungguhan yang memuat sentuh.js / gerak.js (tanpa server: config kosong, tampil apa adanya).
PRODUK = ["produk/undangan-digital/index.html", "produk/qr-digicam/index.html", "produk/serah-terima/index.html",
          "produk/telepon-pesan-suara/index.html", "produk/buku-tamu-digital/index.html", "produk/vinyl-player/index.html",
          "produk/ipadbooth-acara/m/index.html", "produk/pemilik/index.html", "produk/vinyl-player/pemutar/index.html", "produk/vinyl-player/remote/index.html", "produk/vinyl-player/kelola/index.html", "produk/vinyl-player/pribadi/index.html"]
# Buku Tamu dengan data contoh (?demo=1): tautan yang baru muncul saat ada data ikut diperiksa.
PRODUK += [f"produk/buku-tamu-digital/{h}/index.html?e=contoh-gebyok-asri&demo=1&d=demo&k=demo" for h in ("coba", "meja", "hp", "rekap", "tulis", "moderasi", "buku", "kapsul", "checkin")]
PERIKSA = """(sel)=>{const el=document.querySelector(sel),r=el.getBoundingClientRect(),x=r.left+r.width*.6,y=r.top+r.height/2;
  const o=new MutationObserver(()=>{});o.observe(document.documentElement,{childList:true,subtree:true});
  let klik=0;const hit=(e)=>{klik++};document.addEventListener('click',hit,true);
  el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,composed:true,pointerType:'touch',isPrimary:true,clientX:x,clientY:y}));
  try{el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,cancelable:true,touches:[new Touch({identifier:1,target:el,clientX:x,clientY:y})]}))}catch(e){}
  document.removeEventListener('click',hit,true);
  const b=[];o.takeRecords().forEach(r=>r.addedNodes.forEach(n=>n.nodeType===1&&b.push(n.className||n.tagName)));o.disconnect();
  el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerType:'touch',clientX:x,clientY:y}));
  return {baru:b,klik}}"""
gagal, jumlah = [], 0
def cek(nama, ok, ket=""):
    print(("OK    " if ok else "GAGAL ") + nama + (f"  {ket}" if ket and not ok else ""))
    if not ok: gagal.append(nama)
try:
    time.sleep(1)
    with sync_playwright() as p:
        br = p.webkit.launch()
        ctx = br.new_context(**p.devices["iPhone 13"])
        ctx.add_init_script("Object.defineProperty(navigator,'vibrate',{value:undefined})")  # seperti iPhone: getar lewat sakelar
        ctx.route("**/undangan-digital/config.js", lambda r: r.fulfill(content_type="application/javascript", body="window.UNDANGAN_CONFIG={};"))
        ctx.route("**/produk/bersama/tes/tujuan.html*", lambda r: r.fulfill(content_type="text/html", body=TUJUAN))
        for skrip in ["sentuh.js", "gerak.js"]:
            ctx.route(f"**/produk/bersama/tes/uji-{skrip[:-3]}.html", (lambda isi: lambda r: r.fulfill(content_type="text/html", body=isi))(UJI.replace("SKRIP", skrip)))
            pg = ctx.new_page(); pg.goto(BASE + f"produk/bersama/tes/uji-{skrip[:-3]}.html", wait_until="domcontentloaded"); pg.wait_for_timeout(800)
            n = pg.locator("a[href]").count()
            for i in range(n):
                pg.evaluate(f"document.querySelectorAll('a[href]')[{i}].id='t{i}'")
                h = pg.evaluate(PERIKSA, f"#t{i}"); jumlah += 1
                cek(f"{skrip}: tautan '{pg.inner_text(f'#t{i}')}' tanpa isi baru / klik lewat kode saat disentuh", not h["baru"] and not h["klik"], h)
            if skrip == "sentuh.js":
                h = pg.evaluate(PERIKSA, "#tombol-biasa")
                cek("sentuh.js: tombol biasa tetap mendapat riak", any("sentuh" in str(x) for x in h["baru"]), h)
            for d in ["tombol", "kartu", "polos"]:
                pg.goto(BASE + f"produk/bersama/tes/uji-{skrip[:-3]}.html", wait_until="domcontentloaded"); pg.wait_for_timeout(600)
                b = pg.locator(f'a[href*="d={d}"]').bounding_box()
                pg.touchscreen.tap(b["x"] + b["width"] * .6, b["y"] + b["height"] / 2)
                try: pg.wait_for_url(f"**d={d}", timeout=5000, wait_until="commit"); ok = True
                except Exception: ok = False
                cek(f"{skrip}: ketuk tautan {d} pindah halaman", ok)
            pg.close()
        for hal in PRODUK:
            pg = ctx.new_page(); pg.goto(BASE + hal, wait_until="domcontentloaded"); pg.wait_for_timeout(2000)
            pg.evaluate("document.documentElement.classList.remove('ringan')")
            idx = pg.evaluate("()=>[...document.querySelectorAll('a[href]')].map((a,i)=>a.getClientRects().length&&!a.closest('[hidden]')?i:-1).filter(i=>i>=0)")
            buruk = []
            for i in idx:
                pg.evaluate(f"document.querySelectorAll('a[href]')[{i}].dataset.ujiKetuk='{i}'")
                h = pg.evaluate(PERIKSA, f'[data-uji-ketuk="{i}"]'); jumlah += 1
                if h["baru"] or h["klik"]: buruk.append((pg.evaluate(f"document.querySelectorAll('a[href]')[{i}].textContent.trim().slice(0,25)"), h))
            cek(f"{hal}: {len(idx)} tautan aman disentuh", not buruk, buruk[:3])
            pg.close()
        br.close()
finally:
    srv.terminate()
print(f"\n{'LULUS' if not gagal else 'GAGAL'}: {jumlah} tautan diperiksa, {len(gagal)} gagal")
sys.exit(1 if gagal else 0)
