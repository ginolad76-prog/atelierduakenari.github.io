# Uji mode Susunan acara + hitung mundur dan Penutup (Playwright + Chrome). config.js di-stub: TIDAK ke database asli.
# Jam dibekukan dengan page.clock supaya hitung mundur bisa dicek pasti.
# Jalankan: python produk/layar-acara/tes/uji-susunan.py http://127.0.0.1:<port> <folder-gambar>
import json, sys, time
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
WITA = timezone(timedelta(hours=8))
RUNDOWN = [{"time": "09.00", "title": "Akad nikah"}, {"time": "11.00", "title": "Resepsi", "note": "Gedung utama"}, {"time": "13.00", "title": "Foto bersama keluarga"}]
def acara(**x):
    a = {"names": ["Sekar", "Wisnu"], "date": "2027-06-06T09:00:00+08:00", "timezone": "Asia/Makassar", "city": "Samarinda",
         "theme": {"bg": "#1D2742", "fg": "#F7F1E3", "accent": "#D2A955"}, "paket": {"kuis-pengantin": {"pilihan": "x"}}, "rundown": RUNDOWN}
    a.update(x); return a
hasil = []
def cek(n, ok): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n)
STUB = "window.UNDANGAN_CONFIG={SUPABASE_URL:'https://stub.test',SUPABASE_ANON_KEY:'x',SKEMA:{}};"

def buka(b, w, h, jam, a, baca=None, angka=None):
    pg = b.new_page(viewport={'width': w, 'height': h})
    pg.err = []; pg.on('pageerror', lambda e: pg.err.append(str(e)))
    pg.clock.set_fixed_time(datetime(2027, 6, 6, *jam, tzinfo=WITA))
    pg.route('**/undangan-digital/config.js', lambda r: r.fulfill(content_type='application/javascript', body=STUB))
    pg.route('https://fonts.**/**', lambda r: r.abort())
    pg.route('**/kuis-pengantin/tv/**', lambda r: r.fulfill(content_type='text/html', body='<p>kuis</p>'))
    pg.route('https://stub.test/**', lambda r: r.fulfill(json=a if 'get_event' in r.request.url else (angka if 'layar_angka' in r.request.url else (baca or {}))))
    pg.goto(BASE + '/produk/layar-acara/?e=sekar-wisnu'); pg.wait_for_selector('#memuat', state='hidden', timeout=8000); time.sleep(2.6)
    return pg
mode = lambda pg: pg.evaluate("document.body.dataset.mode")

def rapi(pg, w, h, sel):
    kecil = pg.evaluate("[...document.querySelectorAll('body *')].filter(e=>e.offsetParent&&[...e.childNodes].some(n=>n.nodeType==3&&n.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<innerHeight*0.028).map(e=>e.textContent.trim().slice(0,25))")
    cek(f'{w}: tidak ada teks kecil (<2,8% tinggi) {kecil[:3]}', not kecil)
    tepi = pg.evaluate(f"[...document.querySelectorAll('{sel} *')].filter(e=>{{const r=e.getBoundingClientRect();return r.width&&(r.left<innerWidth*.04||r.right>innerWidth*.96||r.top<innerHeight*.04||r.bottom>innerHeight*.96)}}).map(e=>e.tagName+'.'+e.className)")
    cek(f'{w}: tidak ada isi di tepi 4% {tepi[:3]}', not tepi)
    tabrak = pg.evaluate(f"(()=>{{const k=[...document.querySelectorAll('{sel} :is(p,h1,h2,li,figure)')].filter(e=>e.offsetParent).map(e=>[e,e.getBoundingClientRect()]);const o=[];for(const[a,ra]of k)for(const[b,rb]of k)if(a!==b&&!a.contains(b)&&!b.contains(a)&&ra.left<rb.right-1&&rb.left<ra.right-1&&ra.top<rb.bottom-1&&rb.top<ra.bottom-1)o.push(a.className+'/'+b.className);return o}})()")
    cek(f'{w}: tidak ada teks bertumpuk {tabrak[:2]}', not tabrak)
    cek(f'{w}: tanpa geser', pg.evaluate('document.documentElement.scrollWidth<=innerWidth && document.documentElement.scrollHeight<=innerHeight'))
    cek(f'{w}: tanpa error JS {pg.err[:1]}', not pg.err)

with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    # ---- irisan 1: di tengah acara, layar menunjukkan kegiatan berikutnya + hitung mundur ----
    for w, h in [(1280, 720), (1920, 1080)]:
        pg = buka(b, w, h, (10, 35), acara())
        pg.keyboard.press('PageDown'); time.sleep(.6)
        cek(f'{w}: clicker dari sambutan ke susunan acara', mode(pg) == 'susunan')
        t = pg.locator('#susunan').inner_text()
        cek(f'{w}: berikutnya Resepsi', 'Berikutnya' in t and 'Resepsi' in pg.locator('#su-judul').inner_text())
        cek(f'{w}: hitung mundur 25:00 ({pg.locator("#su-hitung").inner_text()})', pg.locator('#su-hitung').inner_text().strip() == '25:00')
        cek(f'{w}: kegiatan yang sedang jalan ditandai', 'Akad nikah' in pg.locator('#su-daftar [aria-current]').inner_text())
        cek(f'{w}: keterangan kegiatan berikutnya tampil', 'Gedung utama' in t)
        tinggi = pg.evaluate("parseFloat(getComputedStyle(document.querySelector('#su-hitung')).fontSize)")
        cek(f'{w}: hitung mundur besar >= 12% tinggi ({tinggi:.0f}px)', tinggi >= 0.12 * h)
        rapi(pg, w, h, '#susunan')
        pg.screenshot(path=f'{OUT}/susunan-{w}.png')
        pg.close()
    # ---- irisan 2: tepi waktu ----
    pg = buka(b, 1280, 720, (14, 0), acara())
    pg.keyboard.press('PageDown'); time.sleep(.5)
    cek('setelah kegiatan terakhir: sedang berlangsung, tanpa hitung mundur', 'Foto bersama keluarga' in pg.locator('#su-judul').inner_text() and pg.locator('#su-hitung').is_hidden() and 'Sedang berlangsung' in pg.locator('#susunan').inner_text())
    pg.close()
    pg = buka(b, 1280, 720, (8, 0), acara(date="2027-06-09T09:00:00+08:00"))
    pg.keyboard.press('PageDown'); time.sleep(.5)
    cek(f'beberapa hari sebelum acara: hitung hari ({pg.locator("#su-hitung").inner_text()})', '3 hari' in pg.locator('#su-hitung').inner_text() and 'Akad nikah' in pg.locator('#su-judul').inner_text())
    pg.close()
    pg = buka(b, 1280, 720, (10, 35), acara(rundown=[]))
    pg.keyboard.press('PageDown'); time.sleep(.4)
    cek('tanpa susunan acara: mode dilewati', mode(pg) == 'kuis')
    pg.close()
    jadwal = [{"title": "Akad", "start": "2027-06-06T09:00", "place": "Masjid Islamic Center"}, {"title": "Resepsi", "start": "2027-06-06T19:00", "place": "Hotel Mesra"}]
    pg = buka(b, 1280, 720, (18, 30), acara(rundown=[], schedule=jadwal))
    pg.keyboard.press('PageDown'); time.sleep(.4)
    cek(f'tanpa rundown: pakai jadwal acara ({pg.locator("#su-hitung").inner_text()})', mode(pg) == 'susunan' and 'Resepsi' in pg.locator('#su-judul').inner_text() and pg.locator('#su-hitung').inner_text().strip() == '30:00' and 'Hotel Mesra' in pg.locator('#susunan').inner_text())
    pg.close()
    panjang = [{"time": f"{8 + i:02d}.00", "title": f"Kegiatan nomor {i + 1} dengan nama yang cukup panjang sekali"} for i in range(12)]
    pg = buka(b, 1280, 720, (13, 30), acara(rundown=panjang))
    pg.keyboard.press('PageDown'); time.sleep(.5)
    cek(f'susunan panjang: paling banyak 5 baris tampil ({pg.locator("#su-daftar li").count()})', pg.locator('#su-daftar li').count() <= 5 and 'nomor 6' in pg.locator('#su-daftar [aria-current]').inner_text())
    rapi(pg, 1280, 720, '#susunan')
    pg.close()
    pg = buka(b, 1280, 720, (10, 35), acara(rundown=[{"time": "setelah akad", "title": "Sungkeman"}, {"time": "11.00", "title": "Resepsi"}]))
    pg.keyboard.press('PageDown'); time.sleep(.4)
    cek('jam tidak terbaca: baris tetap tampil, hitung mundur ke jam berikutnya yang terbaca', 'Sungkeman' in pg.locator('#su-daftar').inner_text() and pg.locator('#su-hitung').inner_text().strip() == '25:00')
    pg.close()
    # ---- irisan 3: penutup dari remote kru ----
    baca = {"keadaan": [{"peran": "utama", "mode": "penutup", "versi": 2}], "undian": None}
    for w, h in [(1280, 720), (1920, 1080)]:
        pg = buka(b, w, h, (21, 0), acara(), baca)
        pg.wait_for_timeout(2500)
        cek(f'{w}: remote memilih penutup', mode(pg) == 'penutup')
        t = pg.locator('#penutup').inner_text()
        cek(f'{w}: penutup berisi terima kasih + nama', 'Terima kasih' in t and 'Sekar' in t and 'Wisnu' in t)
        cek(f'{w}: QR ke website Kenari', pg.locator('#penutup svg').count() >= 1 and 'kenari.dkandco.id' in t)
        rapi(pg, w, h, '#penutup')
        pg.screenshot(path=f'{OUT}/penutup-{w}.png')
        pg.close()
    # ---- irisan 4: angka hidup (hanya jumlah) ----
    baca = {"keadaan": [{"peran": "utama", "mode": "angka", "versi": 2}], "undian": None}
    for w, h in [(1280, 720), (1920, 1080)]:
        pg = buka(b, w, h, (20, 0), acara(), baca, {"hadir": 128, "ucapan": 45, "foto": 1312})
        pg.wait_for_timeout(4500)
        cek(f'{w}: remote memilih angka hidup', mode(pg) == 'angka')
        t = pg.locator('#angka').inner_text()
        cek(f'{w}: tiga angka tampil ({t!r})', all(x in t for x in ['128', '45', '1.312']) and 'tamu hadir' in t and 'ucapan' in t and 'foto' in t)
        rapi(pg, w, h, '#angka')
        pg.screenshot(path=f'{OUT}/angka-{w}.png')
        pg.close()
    pg = buka(b, 1280, 720, (8, 0), acara(), baca, {"hadir": 0, "ucapan": 0, "foto": 0})
    pg.wait_for_timeout(4500)
    t = pg.locator('#angka').inner_text()
    cek(f'semua nol: ajakan pindai QR, bukan angka 0 ({t!r})', 'Pindai' in t and '0' not in t)
    pg.close()
    pg = buka(b, 1280, 720, (20, 0), acara(), baca, {"hadir": 7, "ucapan": 0, "foto": 3})
    pg.wait_for_timeout(4500)
    t = pg.locator('#angka').inner_text()
    cek(f'angka nol disembunyikan ({t!r})', '7' in t and '3' in t and 'ucapan' not in t)
    pg.close()
    b.close()
print(f'\n{sum(hasil)}/{len(hasil)} lolos')
sys.exit(0 if all(hasil) else 1)
