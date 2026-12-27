"""Uji GIF booth acara dari ujung ke ujung, server tiruan: python produk/ipadbooth-acara/uji-gif.py [folder-hasil]
Booth asli dengan kamera uji browser -> foto yang diunggah -> halaman hasil tamu -> GIF dan video terunduh. Tidak menyentuh database asli."""
import functools,http.server,json,re,sys,threading
from pathlib import Path
from playwright.sync_api import sync_playwright
A=Path(__file__).resolve().parents[2];OUT=Path(sys.argv[1]) if len(sys.argv)>1 else None;KANAL="msedge" if sys.platform=="win32" else "chrome"
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a):pass
sv=http.server.ThreadingHTTPServer(("127.0.0.1",0),functools.partial(H,directory=str(A)));threading.Thread(target=sv.serve_forever,daemon=True).start();U=f"http://127.0.0.1:{sv.server_port}"
CORS={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"}
def sesi(b,gaya,gif=True,video=False):
    foto=[];paket={"pilihan":"keliling-stand","jam":3,"tambahan":["video","cetak"],**({} if gif else {"gif":False})}
    def rute(r):
        q=r.request;u=q.url
        if u.startswith(U):return r.continue_()
        if q.method=="OPTIONS":return r.fulfill(status=204,headers=CORS)
        if "/rpc/booth_event" in u:return r.fulfill(headers=CORS,json={"style":"klasik","config":{"names":["Ayu","Bima"],"paket":{"ipadbooth-acara":paket}}})
        if "/rpc/booth_photo_get" in u:return r.fulfill(headers=CORS,json={"status":"ada","slug":"uji","r2_key":"k.jpg","names":["Ayu","Bima"],"theme":{}})
        if "/r2-sign" in u:return r.fulfill(headers=CORS,json={"key":"k.jpg","url":"https://r2.invalid/k.jpg","headers":{"content-type":"image/jpeg"},"urls":{"k.jpg":"https://r2.invalid/k.jpg"}})
        if "r2.invalid" in u:
            if q.method=="PUT":
                d=q.post_data_buffer or b""
                if d[:2]==b"\xff\xd8":foto.append(d)
                return r.fulfill(headers=CORS,body="")
            return r.fulfill(headers=CORS,body=foto[0],content_type="image/jpeg")
        if "/rpc/" in u:return r.fulfill(headers=CORS,json={})
        return r.abort()
    c=b.new_context(viewport={"width":820,"height":1180},permissions=["camera"],service_workers="block");c.route("**/*",rute);E=[]
    c.add_init_script("localStorage.setItem('dk.booth.pasang',JSON.stringify({slug:'uji',code:'abc'}));Object.defineProperty(navigator,'canShare',{value:undefined})")
    g=c.new_page();g.on("pageerror",lambda e:E.append(str(e)));g.goto(U+"/produk/ipadbooth-acara/uji/");g.locator("[data-sumber=user]").click();g.locator("#gaya button").first.wait_for()
    g.locator("#gaya button",has_text=gaya).first.click()
    if video:g.locator("#pakai-video").check()
    g.wait_for_function("document.querySelector('#vid').videoWidth>0");g.locator("#mulai").click();g.locator("#pakai").click(timeout=40000);g.locator("#qr-tamu svg").wait_for(timeout=20000)
    for _ in range(60):
        if foto:break
        g.wait_for_timeout(250)
    assert foto,"foto tidak terunggah";g.close()
    h=c.new_page();h.set_viewport_size({"width":393,"height":852});h.on("pageerror",lambda e:E.append(str(e)));h.goto(U+"/produk/ipadbooth-acara/m/?f=11111111-1111-4111-8111-111111111111&s=0123456789abcdef01234567");h.locator("#s-ada").wait_for();return c,h,E
def main():
    with sync_playwright() as p:
        b=p.chromium.launch(channel=KANAL,args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream"])
        for nama,gaya,video,jumlah in (("strip","Strip",False,None),("satu","1 foto",True,14)):
            c,h,E=sesi(b,gaya,video=video);h.wait_for_function("!document.querySelector('#gif-simpan').disabled",timeout=30000)
            with h.expect_download() as d:h.locator("#gif-simpan").click()
            isi=Path(d.value.path()).read_bytes();assert isi[:6]==b"GIF89a" and isi[-1]==0x3b;n=isi.count(b"\x21\xf9\x04");assert n==jumlah if jumlah else 2<=n<=4,(nama,n)
            with h.expect_download(timeout=60000) as d2:h.locator("#gif-video").click()
            v=Path(d2.value.path()).read_bytes();assert len(v)>20000,len(v);h.wait_for_timeout(300);t=h.locator("#gif-info").inner_text();assert "Tersimpan" in t,t;assert not E,E
            if OUT:(OUT/f"kenari-{nama}.gif").write_bytes(isi);(OUT/f"kenari-{nama}{Path(d2.value.suggested_filename).suffix}").write_bytes(v);h.screenshot(path=str(OUT/f"kenari-{nama}.png"),full_page=True)
            print("lolos",nama,n,"gambar",len(isi)//1024,"KB, video",len(v)//1024,"KB");c.close()
        c,h,E=sesi(b,"Strip",gif=False);h.wait_for_timeout(800);assert h.locator("#gif").is_hidden() and not E;print("lolos dimatikan per acara: bagian GIF tidak muncul");b.close()
main()
