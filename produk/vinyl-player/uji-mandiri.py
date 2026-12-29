# Uji "pemilik mandiri" Lagu Acara: lagu tersimpan di perangkat, musik jalan terus saat internet putus,
# lagu tersembunyi muncul lagi, artis/sampul/file bisa diganti, dan sakelar tamu. Server Supabase & R2 palsu di laptop ini;
# tidak menyentuh database asli. python produk/vinyl-player/uji-mandiri.py [folder-gambar]
import base64, functools, http.server, json, pathlib, re, sys, threading, time, urllib.parse, zlib
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
AKAR = pathlib.Path(__file__).resolve().parents[2]
MP3 = (AKAR / 'produk/vinyl-player/contoh/lagu-contoh.mp3').read_bytes()
_c = lambda t, d: len(d).to_bytes(4, 'big') + t + d + zlib.crc32(t + d).to_bytes(4, 'big')
PNG = b'\x89PNG\r\n\x1a\n' + _c(b'IHDR', bytes([0, 0, 0, 40, 0, 0, 0, 40, 8, 2, 0, 0, 0])) + _c(b'IDAT', zlib.compress((b'\0' + b'\x9e\x2b\x3a' * 40) * 40)) + _c(b'IEND', b'')
# MP3 yang membawa gambar sampul sendiri di dalamnya (ID3v2.3 APIC)
_apic = b'\0image/png\0\3\0' + PNG; _tag = b'APIC' + len(_apic).to_bytes(4, 'big') + b'\0\0' + _apic
MP3_SAMPUL = b'ID3\3\0\0' + bytes((len(_tag) >> x) & 127 for x in (21, 14, 7, 0)) + _tag + MP3
gagal = []
def cek(n, ok, ket=''):
    print(('OK    ' if ok else 'GAGAL ') + n + ('' if ok else f'  {ket}'), flush=True)
    if not ok: gagal.append(n)

class Palsu:
    def __init__(s):
        s.lagu = [dict(id=f'00000000-0000-4000-8000-00000000000{i}', title=f'Lagu {i}', artist='Artis', duration_ms=20000, moment=None, r2_key=f'events/uji/lagu{i}.mp3', cover_key=None,
                       rights_class='original_artist_owned', guest_visible=True, position=i, bytes=160000, hidden=False, sebelum=None) for i in (1, 2, 3)]
        s.vinyl = {'crossfade_ms': 1000}; s.ruang = dict(version=1, status='stopped', track_id=None, started_at=None, offset_ms=0, volume=80, locked=False, acked_version=0, updated_by='')
        s.unduh = []; s.resync = []; s.ganti = []; s.gantung = False; s.rusak = None
    def main(s): return [x for x in s.lagu if not x['hidden']]
    def paket(s):
        l = s.main(); t = next((x for x in l if x['id'] == s.ruang['track_id']), None)
        return dict(state=s.ruang, track=t, host_online=True, server_now=int(time.time() * 1000), phase='live', event=dict(slug='uji', title='Siti & Fauzi', names=['Siti', 'Fauzi'], theme={}, vinyl=s.vinyl), playlist=l)
    def pindah(s, tid, status='playing', ms=0): s.ruang.update(version=s.ruang['version'] + 1, track_id=tid, status=status, offset_ms=ms, started_at=int(time.time() * 1000) if status == 'playing' else None)
    def rpc(s, fn, a):
        ids = [x['id'] for x in s.main()]; i = ids.index(s.ruang['track_id']) if s.ruang['track_id'] in ids else -1
        if fn == 'vinyl_device_ok': return True
        if fn == 'vinyl_host':
            if a['p_type'] == 'resync': s.resync.append(a); s.pindah(a['p_track_id'], a['p_status'], a['p_position_ms'])
            if a['p_type'] == 'ended' and a['p_track_id'] == s.ruang['track_id']: s.pindah(ids[(i + 1) % len(ids)])
        if fn == 'vinyl_command':
            c = a['p_cmd']
            if c == 'PLAY': s.pindah((a['p_payload'] or {}).get('track_id') or s.ruang['track_id'] or ids[0])
            if c == 'PAUSE': s.pindah(s.ruang['track_id'], 'paused')
            if c in ('NEXT', 'PREV'): s.pindah(ids[(i + (1 if c == 'NEXT' else -1)) % len(ids)])
        if fn in ('device_new',): return 'kodeuji1'
        if fn == 'vinyl_track_exists': return None
        if fn == 'vinyl_tamu': s.vinyl = {**s.vinyl, 'tamu_tutup': not a['p_buka']}; return None
        if fn == 'vinyl_ganti':
            s.ganti.append(a)
            t = next(x for x in s.lagu if x['id'] == a['p_id']); t['sebelum'] = {k: t[k] for k in ('r2_key', 'cover_key', 'duration_ms', 'bytes')}
            for k, p in [('r2_key', 'p_r2_key'), ('cover_key', 'p_cover_key'), ('duration_ms', 'p_duration_ms'), ('bytes', 'p_bytes')]:
                if a.get(p): t[k] = a[p]
            return None
        if fn == 'vinyl_ganti_batal':
            t = next(x for x in s.lagu if x['id'] == a['p_id']); b = t['sebelum']; t['sebelum'] = {k: t[k] for k in b}; t.update(b); return None
        return s.paket()

D = Palsu()
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def handle(self):
        try: super().handle()
        except ConnectionError: pass  # peramban sengaja memutus permintaan yang menggantung
    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*'); self.send_header('Access-Control-Allow-Headers', '*'); self.send_header('Access-Control-Allow-Methods', '*'); super().end_headers()
    def kirim(self, isi, kode=200, jenis='application/json'):
        b = isi if isinstance(isi, bytes) else json.dumps(isi).encode(); self.send_response(kode); self.send_header('Content-Type', jenis); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self): self.kirim(b'')
    def badan(self): n = int(self.headers.get('Content-Length') or 0); return self.rfile.read(n) if n else b''
    def do_PUT(self): self.badan(); self.kirim(b'')
    def do_POST(self):
        if D.gantung: time.sleep(12)
        a = json.loads(self.badan() or b'{}')
        if self.path.startswith('/functions'):
            if a['mode'] == 'put': return self.kirim(dict(url=f'http://127.0.0.1:{R2.server_port}/berkas/baru.{a["ext"]}', headers={'content-type': 'application/octet-stream'}, key=f'events/uji/baru.{a["ext"]}'))
            return self.kirim(dict(urls={f: f'http://127.0.0.1:{R2.server_port}/berkas/{f}' for f in a['files']}))
        self.kirim(D.rpc(self.path.rsplit('/', 1)[1], a))
    def do_PATCH(self):
        a = json.loads(self.badan())
        if '/events' in self.path: D.vinyl = a['config']['vinyl']
        else: next(x for x in D.lagu if x['id'] in self.path).update(a); D.lagu.sort(key=lambda x: x['position'])
        self.send_response(204); self.end_headers()
    def do_GET(self):
        p = urllib.parse.unquote(self.path)
        if p.startswith('/berkas/'):
            D.unduh.append(p[8:])
            if D.rusak and D.rusak in p: return self.kirim(b'', 500)
            return self.kirim(MP3 if p.endswith('.mp3') else PNG, jenis='audio/mpeg' if p.endswith('.mp3') else 'image/png')
        if p.startswith('/rest/v1/events'): return self.kirim([dict(id='e1', status='live', config=dict(names=['Siti', 'Fauzi'], paket={'vinyl-player': {}}, vinyl=D.vinyl))])
        if p.startswith('/rest/v1/vinyl_tracks'): return self.kirim([x for x in D.lagu if not (x['hidden'] and 'hidden=eq.false' in p)])
        if p.startswith('/rest/v1/vinyl_room_state'): return self.kirim([dict(status=D.ruang['status'], track_id=D.ruang['track_id'], locked=False, host_seen_at=None)])
        if p.endswith('/undangan-digital/config.js'): return self.kirim(f'window.UNDANGAN_CONFIG={{SUPABASE_URL:"http://127.0.0.1:{SB.server_port}",SUPABASE_ANON_KEY:"x",SKEMA:{{}}}};'.encode(), jenis='text/javascript')
        super().do_GET()
class S(http.server.ThreadingHTTPServer): request_queue_size = 128
WEB, SB, R2 = (S(('127.0.0.1', 0), functools.partial(H, directory=str(AKAR))) for _ in range(3))
for x in (WEB, SB, R2): threading.Thread(target=x.serve_forever, daemon=True).start()
B = f'http://127.0.0.1:{WEB.server_port}/produk/vinyl-player/'
b64 = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
SESI = json.dumps(dict(access_token=f'a.{b64({"aal": "aal2"})}.c', refresh_token='r', exp=int(time.time() * 1000) + 3600000))

with sync_playwright() as p:
    br = p.chromium.launch(channel='chrome', args=['--autoplay-policy=user-gesture-required'])
    def konteks(w=393, h=852):
        c = br.new_context(viewport={'width': w, 'height': h}); c.route(re.compile(r'https://fonts\.'), lambda r: r.abort())
        c.add_init_script(f"localStorage.setItem('vinyl-kode-pemutar-uji','kodeuji1');localStorage.setItem('vinyl-kode-dasbor-uji','kodeuji1');localStorage.setItem('dk-owner-sesi',{json.dumps(SESI)})"); return c
    def buka(c, a, tunggu=700):
        g = c.new_page(); g.galat = []; g.on('pageerror', lambda e: g.galat.append(str(e))); g.goto(B + a); g.wait_for_timeout(tunggu); return g
    def foto(g, n):
        if OUT: OUT.mkdir(parents=True, exist_ok=True); g.screenshot(path=str(OUT / f'{n}.png'), full_page=True)
    def tunggu(g, js, ms=9000):
        try: g.wait_for_function(js, timeout=ms); return True
        except Exception as e: print('      tunggu:', str(e).splitlines()[0][:160]); return False
    def nyala(g): g.click('#nyalakan', timeout=3000); tunggu(g, "document.querySelector('#mulai').hidden"); g.wait_for_timeout(200)
    JUDUL = "document.querySelector('#judul').textContent"
    def bagian(f):
        global D; D = Palsu()
        try: f()
        except Exception as e: cek(f'{f.__name__}: selesai', False, str(e).splitlines()[0][:200])

    def pemutar_tanpa_internet():
        c = konteks(1180, 820); g = buka(c, 'pemutar/?e=uji')
        g.click('#simpan-semua', timeout=3000); cek('simpan: tiga lagu siap', tunggu(g, "/^Semua 3 lagu/.test(document.querySelector('#simpan-ket').textContent)"), g.inner_text('#simpan-ket')); foto(g, 'pemutar-tersimpan')
        nyala(g); g.keyboard.press(' '); cek('lagu pertama jalan', tunggu(g, f"{JUDUL}==='Lagu 1'"))
        g.wait_for_timeout(800); n = len(D.unduh); c.set_offline(True)
        cek('internet putus terlihat', tunggu(g, "document.querySelector('#koneksi').dataset.s==='putus'"))
        g.keyboard.press('PageDown'); cek('putus: tombol berikutnya jalan', tunggu(g, f"{JUDUL}==='Lagu 2'", 4000))
        g.wait_for_timeout(1500); g.keyboard.press('PageDown'); cek('putus: lagu ketiga jalan', tunggu(g, f"{JUDUL}==='Lagu 3'", 4000))
        g.wait_for_timeout(1300); g.keyboard.press(' '); g.wait_for_timeout(500); a = g.inner_text('#pos'); g.wait_for_timeout(1300); cek('putus: jeda berhenti', a == g.inner_text('#pos'), (a, g.inner_text('#pos')))
        g.keyboard.press(' '); cek('putus: lanjut lagi', tunggu(g, f"document.querySelector('#pos').textContent!=='{a}'", 6000), (a, g.evaluate("[...document.querySelectorAll('#pos,#judul,#koneksi,#tg')].map(x=>x.textContent.trim()+x.className)+document.querySelector('#mulai').hidden"))); cek('putus: tidak mengunduh', len(D.unduh) == n)
        cek('putus: lagu habis lanjut sendiri', tunggu(g, f"{JUDUL}==='Lagu 1'", 24000))
        c.set_offline(False); cek('tersambung lagi: server mengikuti pemutar', tunggu(g, "document.querySelector('#koneksi').dataset.s==='ok'", 9000) and D.resync and D.resync[-1]['p_track_id'] == D.lagu[0]['id'], D.resync)
        cek('pemutar: tanpa galat', not g.galat, g.galat); c.close()
    def mulai_ulang_tanpa_internet():
        c = konteks(1180, 820); g = buka(c, 'pemutar/?e=uji'); g.click('#simpan-semua', timeout=3000); tunggu(g, "/^Semua 3/.test(document.querySelector('#simpan-ket').textContent)"); g.wait_for_timeout(1200)
        c.set_offline(True); g.reload(); g.wait_for_timeout(1500); cek('muat ulang saat putus: layar mulai tampil', g.locator('#nyalakan').is_visible() and g.locator('#nyalakan').is_enabled()); foto(g, 'pemutar-mulai-putus')
        nyala(g); g.keyboard.press(' '); cek('muat ulang saat putus: musik jalan', tunggu(g, f"{JUDUL}==='Lagu 1'&&document.querySelector('#pos').textContent!=='0:00'", 6000)); cek('muat ulang: tanpa galat', not g.galat, g.galat); c.close()
    def sinyal_menggantung():
        c = konteks(1180, 820); g = buka(c, 'pemutar/?e=uji'); g.click('#simpan-semua', timeout=3000); tunggu(g, "/^Semua 3/.test(document.querySelector('#simpan-ket').textContent)")
        nyala(g); g.keyboard.press(' '); tunggu(g, f"{JUDUL}==='Lagu 1'"); D.gantung = True
        cek('sinyal menggantung: lagu berikut tetap jalan', tunggu(g, f"{JUDUL}==='Lagu 2'", 27000)); D.gantung = False; c.close()
    def terkunci_saat_putus():
        c = konteks(1180, 820); g = buka(c, 'pemutar/?e=uji'); g.click('#simpan-semua', timeout=3000); tunggu(g, "/^Semua 3/.test(document.querySelector('#simpan-ket').textContent)")
        nyala(g); g.keyboard.press(' '); cek('terkunci: lagu pertama jalan', tunggu(g, f"{JUDUL}==='Lagu 1'")); D.ruang['locked'] = True; g.wait_for_timeout(2500); c.set_offline(True); tunggu(g, "document.querySelector('#koneksi').dataset.s==='putus'")
        g.keyboard.press('PageDown'); g.wait_for_timeout(700); cek('terkunci + putus: tombol tetap terkunci', g.inner_text('#judul') == 'Lagu 1'); cek('terkunci + putus: lagu habis tetap lanjut', tunggu(g, f"{JUDUL}==='Lagu 2'", 24000)); c.close()
    def lagu_lambat_dimuat():
        c = konteks(1180, 820); c.add_init_script("const m=Cache.prototype.match;Cache.prototype.match=async function(...a){if(window.__lambat)await new Promise(r=>setTimeout(r,2500));return m.apply(this,a)}")
        g = buka(c, 'pemutar/?e=uji'); g.click('#simpan-semua', timeout=3000); tunggu(g, "/^Semua 3/.test(document.querySelector('#simpan-ket').textContent)"); nyala(g); g.keyboard.press(' '); tunggu(g, f"{JUDUL}==='Lagu 1'")
        g.wait_for_timeout(2500); c.set_offline(True); g.evaluate('window.__lambat=true'); cek('lambat dimuat: lagu habis lanjut', tunggu(g, f"{JUDUL}==='Lagu 2'", 26000)); g.wait_for_timeout(6000); cek('lambat dimuat: tidak ada lagu terlewat', g.inner_text('#judul') == 'Lagu 2', g.inner_text('#judul')); c.close()
    def lagu_lambat_mulai():
        c = konteks(1180, 820); c.add_init_script("const m=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=async function(){await m.call(this);if(window.__lambat)await new Promise(r=>setTimeout(r,1500))}")
        g = buka(c, 'pemutar/?e=uji'); g.click('#simpan-semua', timeout=3000); tunggu(g, "/^Semua 3/.test(document.querySelector('#simpan-ket').textContent)"); nyala(g); g.keyboard.press(' '); tunggu(g, f"{JUDUL}==='Lagu 1'")
        g.wait_for_timeout(2500); c.set_offline(True); g.evaluate('window.__lambat=true'); cek('lambat mulai: lagu habis lanjut', tunggu(g, f"{JUDUL}==='Lagu 2'", 26000)); g.wait_for_timeout(6000); cek('lambat mulai: tidak ada lagu terlewat', g.inner_text('#judul') == 'Lagu 2', g.inner_text('#judul')); c.close()
    def simpan_sebagian():
        D.rusak = 'lagu2'; c = konteks(); g = buka(c, 'pemutar/?e=uji&kru=1'); g.click('#simpan-semua', timeout=3000); cek('satu gagal: jumlah jujur', tunggu(g, "/2 dari 3/.test(document.querySelector('#simpan-ket').textContent)"), g.inner_text('#simpan-ket')); cek('mode kru: simpan tidak memulai musik', g.locator('#mulai').is_visible() and D.ruang['status'] == 'stopped'); foto(g, 'pemutar-sebagian')
        D.rusak = None; g.click('#simpan-semua'); cek('coba lagi: lengkap', tunggu(g, "/^Semua 3/.test(document.querySelector('#simpan-ket').textContent)")); cek('coba lagi: yang sudah ada tidak diunduh ulang', D.unduh.count('events/uji/lagu1.mp3') == 1, D.unduh); c.close()
    def lagu_tersembunyi():
        c = konteks(); g = buka(c, 'kelola/?e=uji'); D_id = D.lagu[1]['id']; g.locator(f'li[data-id="{D_id}"] [data-atur]').click(); g.locator(f'li[data-id="{D_id}"] [data-hapus]').click(); g.locator('[data-ya]').click()
        cek('sembunyi: pindah ke daftar tersembunyi', tunggu(g, "document.querySelector('#tersembunyi summary')?.textContent.includes('1')", 4000)); g.click('#tersembunyi summary', timeout=3000); foto(g, 'kelola-tersembunyi'); g.locator('#tersembunyi [data-tampilkan]').click()
        cek('tampilkan lagi: kembali ke daftar', tunggu(g, "document.querySelectorAll('#daftar-lagu li[data-id]').length===3", 4000) and not D.lagu[-1]['hidden']); cek('tampilkan lagi: daftar tersembunyi hilang', not g.locator('#tersembunyi').is_visible()); cek('kelola: tanpa galat', not g.galat, g.galat); c.close()
    def ganti_isi_lagu():
        c = konteks(); g = buka(c, 'kelola/?e=uji'); li = g.locator(f'li[data-id="{D.lagu[0]["id"]}"]'); li.locator('[data-atur]').click()
        li.locator('[data-artis]').fill('Penyanyi Baru', timeout=3000); li.locator('[data-artis]').press('Enter'); g.wait_for_timeout(600); cek('artis tersimpan', D.lagu[0]['artist'] == 'Penyanyi Baru')
        li.locator('[data-file-sampul]').set_input_files({'name': 's.png', 'mimeType': 'image/png', 'buffer': PNG}); g.wait_for_timeout(1500); cek('sampul terganti', D.lagu[0]['cover_key'] == 'events/uji/baru.jpg', D.lagu[0]['cover_key'])
        li.locator('[data-file-lagu]').set_input_files({'name': 'x.mp3', 'mimeType': 'audio/mpeg', 'buffer': MP3_SAMPUL}); g.wait_for_timeout(400); cek('ganti file: minta pernyataan hak dulu', D.lagu[0]['r2_key'] == 'events/uji/lagu1.mp3' and li.locator('.konfirmasi').is_visible()); foto(g, 'kelola-ganti')
        li.locator('[data-setuju-ganti]').check(); li.locator('[data-ya-ganti]').click(); g.wait_for_timeout(2500); cek('file terganti, judul dan artis tetap', D.lagu[0]['r2_key'] == 'events/uji/baru.mp3' and D.lagu[0]['title'] == 'Lagu 1' and D.lagu[0]['artist'] == 'Penyanyi Baru', D.lagu[0])
        li.locator('[data-batal-ganti]').click(timeout=3000); g.wait_for_timeout(900); cek('kembalikan yang lama', D.lagu[0]['r2_key'] == 'events/uji/lagu1.mp3', D.lagu[0]['r2_key']); cek('ganti file: sampul pilihan sendiri tidak tertimpa', 'p_cover_key' in D.ganti[-1] and D.ganti[-1]['p_cover_key'] is None, D.ganti[-1]); cek('ganti: tanpa galat', not g.galat, g.galat); c.close()
    def sakelar():
        c = konteks(); g = buka(c, 'kelola/?e=uji'); cek('sakelar tamu menyala dari awal', g.locator('#s-tamu').is_checked(timeout=3000)); g.locator('#s-tamu').uncheck(); g.wait_for_timeout(700); cek('sakelar tamu mati di server', D.vinyl.get('tamu_tutup') is True, D.vinyl)
        g.locator('#s-berikut').uncheck(); g.wait_for_timeout(900); cek('sakelar judul berikutnya tersimpan', D.vinyl.get('tanpa_berikutnya') is True, D.vinyl); g.fill('#f-kosong', 'Selamat datang di pesta kami'); g.click('#form-atur [type=submit]'); g.wait_for_timeout(900)
        cek('simpan pengaturan tidak menghapus sakelar', D.vinyl.get('tamu_tutup') is True and D.vinyl.get('tanpa_berikutnya') is True and D.vinyl.get('pesan_kosong') == 'Selamat datang di pesta kami', D.vinyl); cek('jalan ke riwayat ada', '#acara/uji/riwayat' in (g.locator('#ke-riwayat').get_attribute('href') or '')); foto(g, 'kelola-sakelar')
        h = buka(c, 'pemutar/?e=uji'); nyala(h); cek('teks TV saat kosong ikut pemilik', h.inner_text('#judul') == 'Selamat datang di pesta kami'); h.keyboard.press(' '); cek('lagu mulai di layar', tunggu(h, f"{JUDUL}==='Lagu 1'")); cek('judul berikutnya tidak tampil', h.inner_text('#berikut') == ''); c.close()
    pilih = [f for f in (pemutar_tanpa_internet, mulai_ulang_tanpa_internet, sinyal_menggantung, terkunci_saat_putus, lagu_lambat_dimuat, lagu_lambat_mulai, simpan_sebagian, lagu_tersembunyi, ganti_isi_lagu, sakelar) if not sys.argv[2:] or f.__name__ in sys.argv[2:]]
    for f in pilih: bagian(f)
    br.close()
print(f'\n{len(gagal)} gagal' if gagal else '\nLULUS semua'); sys.exit(bool(gagal))
