"""Builds produk/bersama/tema-preset.json: one events.config.theme per invitation style, read from that style's theme.css.
The invitation style is the source of truth, so every service of one event uses the same colours and fonts.
Run from the repo root: python produk/bersama/buat-tema-preset.py"""
import json
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[2]
themes = root / 'produk/undangan-digital/themes'
NAMA = {
    'pixel': 'Pixel Kenangan', 'jawa': 'Keraton Jawa', 'gebyok-asri': 'Gebyok Asri', 'rumah-kenari': 'Rumah Kenari', 'serambi-malam': 'Serambi Malam', 'dermaga-senja': 'Dermaga Senja', 'kampung-pesta': 'Kampung Pesta', 'rumah-peranakan': 'Rumah Peranakan', 'kereta-malam': 'Kereta Malam', 'minimal': 'Modern Minimal',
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

preset = {}
for style, nama in NAMA.items():
    f = themes / style / 'theme.css'
    css = f.read_text(encoding='utf-8-sig')
    t = {'nama': nama, 'bg': var(css, 'bg'), 'fg': var(css, 'fg'), 'accent': var(css, 'accent'), 'card': var(css, 'card'),
         'font_display': font(var(css, 'font-display')), 'font_body': font(var(css, 'font-body')) or 'Jost', 'motif': style}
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
