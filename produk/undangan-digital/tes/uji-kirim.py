# Uji halaman Kirim undangan (tanpa server data). python produk/undangan-digital/tes/uji-kirim.py http://127.0.0.1:<port>
import sys; from urllib.parse import unquote; from playwright.sync_api import sync_playwright
BASE = sys.argv[1]; hasil = []
def cek(n, ok, info=''): hasil.append(bool(ok)); print(('LOLOS ' if ok else 'GAGAL ') + n + (f'  ({info})' if not ok else ''), flush=True)
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for lebar in (320, 393, 1200):
        c = b.new_context(viewport={'width': lebar, 'height': 800}); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('response', lambda r: errs.append(r.url) if r.status >= 400 else None)
        g.goto(f'{BASE}/produk/undangan-digital/kirim/?e=contoh-rumah-kenari&g=rumah-kenari')
        cek(f'{lebar}: daftar kirim baru muncul sesudah ada nama', not g.locator('#siap').is_visible())
        g.fill('#nama', '<img src=x onerror=window.jahat=1>\nTante Ratna\nTante Ratna\n'); contoh = g.locator('#contoh')
        cek(f'{lebar}: contoh pesan memakai nama tamu pertama', '<img src=x' in contoh.inner_text() and '{nama}' not in contoh.inner_text() and '{link}' not in contoh.inner_text())
        wa = unquote(g.locator('.wa').nth(1).get_attribute('href')); cek(f'{lebar}: pesan WA berisi nama dan link tamu itu, nama dobel sekali saja', g.locator('#daftar li').count() == 2 and '*Tante Ratna*' in wa and 'kepada=Tante%20Ratna' in wa and '{' not in wa, wa)
        g.get_by_text('Ubah pesan').click(); g.fill('#pesan', 'Halo {nama}, buka {link}'); cek(f'{lebar}: ubah pesan langsung terlihat di contoh', contoh.inner_text().startswith('Halo <img') and unquote(g.locator('.wa').nth(1).get_attribute('href')).split('text=')[1].startswith('Halo Tante Ratna, buka http'))
        g.evaluate("document.querySelectorAll('.wa').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()))"); g.locator('.wa').nth(1).click()
        cek(f'{lebar}: yang sudah dikirim dihitung', g.locator('#hitung').inner_text() == '1 dari 2 terkirim', g.locator('#hitung').inner_text())
        g.reload(); cek(f'{lebar}: daftar, pesan, dan tanda terkirim tetap ada sesudah dimuat ulang', g.locator('#hitung').inner_text() == '1 dari 2 terkirim' and contoh.inner_text().startswith('Halo'))
        cek(f'{lebar}: tidak melebar, tombol minimal 44 px, nama jahat tidak berjalan, tanpa error', g.evaluate("document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.btn,.pilih button,summary')].every((e) => e.getBoundingClientRect().height >= 44) && !window.jahat") and not errs, errs); c.close()
    b.close()
print('SEMUA LOLOS' if all(hasil) else 'ADA YANG GAGAL'); sys.exit(0 if all(hasil) else 1)
