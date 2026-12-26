"""Builds produk/bersama/tema-preset.json: one events.config.theme per invitation style, read from that style's theme.css.
The invitation style is the source of truth, so every service of one event uses the same colours and fonts.
Run from the repo root: python produk/bersama/buat-tema-preset.py"""
import json
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[2]
themes = root / 'produk/undangan-digital/themes'
NAMA = {
    'pixel': 'Pixel Kenangan', 'jawa': 'Keraton Jawa', 'gebyok-asri': 'Gebyok Asri', 'rumah-kenari': 'Rumah Kenari', 'serambi-malam': 'Serambi Malam', 'dermaga-senja': 'Dermaga Senja', 'kampung-pesta': 'Kampung Pesta', 'rumah-peranakan': 'Rumah Peranakan', 'kereta-malam': 'Kereta Malam', 'bugis': 'Bugis Makassar', 'banjar': 'Banjar Sasirangan',
    'kutai-dayak': 'Kutai & Dayak', 'peranakan': 'Peranakan', 'surat': 'Surat & Perangko', 'bioskop': 'Tiket Bioskop',
    'scrapbook': 'Scrapbook Polaroid', 'vinyl': 'Vinyl & Kaset', 'strip': 'Strip Photobooth', 'minimal': 'Modern Minimal', 'cat-air': 'Taman Cat Air',
    'islami': 'Islami Elegan', 'segel-lilin': 'Segel Lilin', 'pusaka-senja': 'Pusaka Senja', 'lukis': 'Lukis Nusantara', 'taman': 'Taman Mawar', 'ruang-teduh': 'Ruang Teduh', 'komik': 'Komik Pahlawan', 'ulang-tahun-anak': 'Ulang Tahun Anak', 'pesta': 'Pesta & Sweet Seventeen', 'kota-neon': 'Kota Neon',
}

# Tema yang masih ditawarkan. Yang lain bertanda "lama": tidak muncul di pilihan acara baru, tetapi acara yang sudah
# memakainya tetap tampil normal. Mengembalikan satu tema = tambahkan di sini lalu jalankan skrip ini lagi.
DIJUAL = {'gebyok-asri', 'rumah-kenari', 'serambi-malam', 'dermaga-senja', 'kampung-pesta', 'rumah-peranakan', 'kereta-malam'}

# Nama warna bawaan untuk tema yang punya pilihan warna sendiri (baris .theme-x[data-warna=...] di theme.css-nya).
WARNA_BAWAAN = {'gebyok-asri': 'Marun', 'rumah-kenari': 'Hijau Botol', 'serambi-malam': 'Emas', 'dermaga-senja': 'Emas Lampu', 'rumah-peranakan': 'Merah Lak', 'kereta-malam': 'Biru Malam'}

def var(css, name):
    m = re.search(rf'--{name}\s*:\s*([^;]+);', css)
    return m.group(1).strip() if m else None

def font(value):
    m = re.match(r"\s*'([^']+)'", value or '')
    return m.group(1) if m else None

# Styles whose theme.css is not written yet get a starting palette here; rerun this script once theme.css exists.
SEMENTARA = {
    'surat': ':root{--bg:#F3EBDD;--fg:#2F2A24;--accent:#A03C2C;--card:#E8DCC6;--font-display:\'IM Fell English\';--font-body:\'Lora\'}',
    'bioskop': ':root{--bg:#121014;--fg:#F4EEE2;--accent:#D9A441;--card:#221D22;--font-display:\'Limelight\';--font-body:\'Jost\'}',
}

preset = {}
for style, nama in NAMA.items():
    f = themes / style / 'theme.css'
    css = f.read_text(encoding='utf-8-sig') if f.exists() else SEMENTARA[style]
    t = {'nama': nama, 'bg': var(css, 'bg'), 'fg': var(css, 'fg'), 'accent': var(css, 'accent'), 'card': var(css, 'card'),
         'font_display': font(var(css, 'font-display')), 'font_body': font(var(css, 'font-body')), 'motif': style}
    # A theme.css still in progress may lack a variable: fill it from the starting palette, else the brand body font.
    cadangan = SEMENTARA.get(style, ":root{--font-body:'Jost'}")
    for k, name in (('bg', 'bg'), ('fg', 'fg'), ('accent', 'accent'), ('card', 'card')):
        t[k] = t[k] or var(cadangan, name)
    t['font_display'] = t['font_display'] or font(var(cadangan, 'font-display'))
    t['font_body'] = t['font_body'] or font(var(cadangan, 'font-body')) or 'Jost'
    # The style's frame (bingkai) lives in its theme.js; other services draw the same frame and monogram pattern from it.
    js = themes / style / 'theme.js'
    m = re.search(r"bingkai:\s*'([^']+)'", js.read_text(encoding='utf-8-sig')) if js.exists() else None
    if m:
        t['bingkai'] = m.group(1)
    pilihan = re.findall(r'\[data-warna=([a-z]+)\]\{/\* ([^*]+?) \*/ --accent:(#[0-9A-Fa-f]{6})', css)
    if pilihan:
        t['warna'] = [{'id': '', 'nama': WARNA_BAWAAN[style], 'accent': t['accent']}] + [{'id': i, 'nama': n, 'accent': h} for i, n, h in pilihan]
    if style not in DIJUAL:
        t['lama'] = True
    missing = [k for k, v in t.items() if not v]
    assert not missing, f'{style}: tidak ada {missing} di theme.css'
    assert all(re.fullmatch(r'#[0-9A-Fa-f]{3,8}', t[k]) for k in ('bg', 'fg', 'accent', 'card')), f'{style}: warna bukan hex'
    preset[style] = t

out = root / 'produk/bersama/tema-preset.json'
out.write_text(json.dumps(preset, ensure_ascii=False, indent=2) + '\n', encoding='utf-8', newline='\n')
print('ok', len(preset), 'tema')
