"""Builds two bundles from every product's SQL in dependency order, plus the sample invitations:
  supabase/JALANKAN-PERTAMA.sql  project lama "dua-kenari" (schema public)
  supabase/JALANKAN-DI-USAHA.sql project bersama "Usaha Koi & Kenari" (schema kenari, lihat supabase/USAHA.md)
Run from the repo root: python supabase/gabung.py   (then: node supabase/uji.mjs && node supabase/uji-usaha.mjs)"""
import json
import pathlib
import re
import subprocess

root = pathlib.Path(__file__).resolve().parent.parent

def committed(p):
    # Read the committed version, so half-finished edits of other sessions never reach the bundle.
    return subprocess.run(['git', 'show', f'HEAD:{p}'], cwd=root, capture_output=True, check=True).stdout.decode('utf-8-sig').replace('\r\n', '\n')

PARTS = [  # order matters: core tables first, shared devices next, then products
    ('Undangan Digital: events, guests, rsvps, wishes', 'produk/undangan-digital/supabase/schema.sql'),
    ('Pintu Tamu: undangan khusus tamu yang diundang', 'produk/undangan-digital/supabase/pintu.sql'),
    ('Perangkat acara bersama (event_devices)', 'produk/bersama/supabase/perangkat.sql'),
    ('Foto & musik undangan (Supabase Storage)', 'supabase/penyimpanan.sql'),
    ('iPadBooth', 'produk/ipadbooth-acara/supabase/booth.sql'),
    ('Buku Tamu Digital', 'produk/buku-tamu-digital/supabase/guestbook.sql'),
    ('Serah Terima', 'produk/serah-terima/supabase/delivery.sql'),
    ('Telepon Pesan Suara', 'produk/telepon-pesan-suara/supabase/audio.sql'),
    ('QR Digicam', 'produk/qr-digicam/supabase/digicam.sql'),
    ('Lagu Acara (Virtual Vinyl Player)', 'produk/vinyl-player/supabase/vinyl.sql'),
    ('Lagu Acara: ganti sampul/file + sakelar link tamu', 'produk/vinyl-player/supabase/ganti-lagu.sql'),
]
def contoh():
    out = []
    out.append('-- ===================== Acara CONTOH untuk uji coba (boleh dihapus kapan saja)')
    PRESET = json.loads(committed('produk/bersama/tema-preset.json'))
    # Sample events get every service at its fullest option so each product can be tried in Supabase.
    PAKET_CONTOH = {'undangan-digital': {'pilihan': 'personal'},
                    'telepon-pesan-suara': {'pilihan': 'gagang', 'tambahan': ['film-suara', 'foto-penelepon', 'pesan-jauh']},
                    'ipadbooth-acara': {'pilihan': 'keliling-stand', 'jam': 3, 'tambahan': ['video', 'cetak']}, 'qr-digicam': {'pilihan': 'album-tv'},
                    'buku-tamu-digital': {'pilihan': 'polaroid'},
                    'serah-terima': {'pilihan': 'standar'}}
    contoh = subprocess.run(['git', 'ls-tree', '--name-only', 'HEAD', 'produk/undangan-digital/events/'], cwd=root,
                            capture_output=True, check=True, text=True).stdout.split()
    for f in sorted(pathlib.PurePosixPath(x) for x in contoh if pathlib.PurePosixPath(x).name.startswith('contoh-')):
        ev = json.loads(committed(str(f)))
        slug, style = f.stem, ev.pop('style')
        guests = ev.pop('demo_guests', {})
        ev.pop('demo_wishes', None)
        # Missing theme keys fall back to the style's preset, so one sample looks the same in every product.
        base = {k: v for k, v in PRESET.get(style, {}).items() if k not in ('nama', 'lama')}
        ev['theme'] = {**base, **(ev.get('theme') or {})}
        ev['paket'] = {**PAKET_CONTOH, **(ev.get('paket') or {})}
        ev.setdefault('suka_ucapan', True); ev.setdefault('konfirmasi_hadiah', True)  # samples show likes, replies and gift confirmation live  # a sample's own packages win, every other service stays on for testing
        cfg = json.dumps(ev, ensure_ascii=False).replace("'", "''")
        out.append(f"insert into public.events(slug, style, config, status, owner) values ('{slug}', '{style}', '{cfg}'::jsonb, 'live', null) "
                   "on conflict (slug) do update set style = excluded.style, config = excluded.config, status = 'live';")
        for code, g in guests.items():
            g = g if isinstance(g, dict) else {'name': g}  # demo_guests: "nama" or {name, grp, max}
            q = lambda v: 'null' if v is None else "'" + str(v).replace("'", "''") + "'"
            out.append(f"insert into public.guests(event_id, code, name, grp, max_pax) select id, {q(code)}, {q(g['name'])}, {q(g.get('grp'))}, "
                       f"{int(g['max']) if g.get('max') else 'null'} from public.events where slug = '{slug}' "
                       "on conflict (event_id, code) do update set name = excluded.name, grp = excluded.grp, max_pax = excluded.max_pax;")
    return out

out = ['-- ATELIER DUA KENARI · jalankan di SQL Editor project Supabase "dua-kenari". Aman diulang.',
       '-- File ini DIBUAT OTOMATIS oleh supabase/gabung.py dari SQL tiap produk. Jangan diedit langsung.', '',
       # Sejak Des 2026 Kenari tinggal di project bersama Tjap Dua Koi. Bundel lama ini memberi hak ke SEMUA tabel public
       # dan memakai nama cb_* milik Koi, jadi ia menolak berjalan di sana (pos_notas = tabel Kasir Koi).
       'do $$ begin',
       "  if to_regclass('public.pos_notas') is not null or to_regnamespace('kenari') is not null then",
       "    raise exception 'Ini project bersama Usaha Koi & Kenari: jalankan supabase/JALANKAN-DI-USAHA.sql, bukan JALANKAN-PERTAMA.sql';",
       '  end if;',
       'end $$;', '']
# New Supabase projects may skip auto-granting tables to the API; signed-in owners still need them (RLS decides rows).
# This runs FIRST, so a product file can still take a right away afterwards (e.g. no DELETE on audio_messages). Anon gets nothing.
out += ['-- ===================== Hak akses API untuk pemilik yang login (baris tetap dijaga RLS; produk boleh mencabut sesudahnya)',
        'grant usage on schema public to anon, authenticated;',
        'alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;',
        'alter default privileges in schema public grant usage, select on sequences to authenticated;',
        'grant select, insert, update, delete on all tables in schema public to authenticated;',
        'grant usage, select on all sequences in schema public to authenticated;', '']
for title, p in PARTS:
    out += [f'-- ===================== {title} ({p})', committed(p), '']
out += contoh()
target = root / 'supabase/JALANKAN-PERTAMA.sql'
target.write_text('\n'.join(out) + '\n', encoding='utf-8', newline='\n')
print('ok', target.stat().st_size, 'bytes,', len(PARTS), 'bagian')

# ===================== Project bersama "Usaha Koi & Kenari" (sejak Des 2026) =====================
# Tabel & fungsi Kenari pindah ke schema "kenari" di project Tjap Dua Koi. File produk tetap ditulis dengan "public.";
# di sini diterjemahkan, lalu diperiksa supaya tidak ada satu baris pun yang menyentuh milik Koi (schema public, auth, Storage).
PARTS_USAHA = (PARTS[:5] + [('iPadBooth: wawancara tamu', 'produk/ipadbooth-acara/supabase/wawancara.sql')] + PARTS[5:]
               + [('Cek Barang Rutin', 'produk/cek-barang/supabase/cek-barang.sql'),
                  ('Cek Barang tahap 2: riwayat + Kembalikan, urutan, satuan', 'produk/cek-barang/supabase/cek-barang-2.sql'),
                  ('Kru Acara (butuh Cek Barang)', 'produk/kru-acara/supabase/kru-acara.sql'),
                  ('Panduan kru: isi hanya di database (butuh Kru Acara)', 'produk/kru-acara/supabase/panduan.sql'),
                  ('Pesanan & Uang (invoice, DP, pelunasan)', 'produk/pesanan/supabase/pesanan.sql'),
                  ('Calon Klien (formulir tanya website)', 'produk/calon-klien/supabase/calon.sql'),
                  ('Kuis Pengantin Live', 'produk/kuis-pengantin/supabase/kuis.sql'),
                  ('Kuesioner klien + portal acara (butuh Pesanan & Kru Acara)', 'produk/pesanan/supabase/kuesioner.sql'),
                  ('Satu dasbor: peran staf + riwayat ubahan', 'produk/pemilik/supabase/staf.sql'),
                  ('Sakelar website: pengumuman, layanan, bagian halaman', 'produk/pemilik/supabase/sakelar.sql'),
                  ('Layar Acara: remote layar + undian', 'produk/layar-acara/supabase/layar.sql'),
                  ('Tamu catin: PIN + daftar tamu pengantin (butuh Pesanan & Staf)', 'produk/undangan-digital/supabase/catin.sql'),
                  ('Tutup sementara: Halo, QR Digicam, Kuis, Layar Acara (butuh Sakelar)', 'produk/pemilik/supabase/tutup.sql')])
BUCKET_KENARI = {'undangan', 'kenari-cek-barang'}

def ke_kenari(sql, p=''):
    s = re.sub(r'\bpublic\.', 'kenari.', sql)
    s = re.sub(r'(search_path\s*(?:=|to)\s*)public\b', r'\1kenari', s, flags=re.I)
    s = re.sub(r'\bschema\s+public\b', 'schema kenari', s, flags=re.I)
    # Member Kolam Koi juga bisa membuat akun di project ini: akun pertama TIDAK boleh otomatis jadi pemilik.
    s = re.sub(r'^create trigger dk_pemilik_pertama after insert on auth\.users[^\n]*\n', '', s, flags=re.M)
    if p.endswith('cek-barang.sql'):  # bucket & policy Storage bernama sama dengan Cek Barang Tjap Dua Koi
        s = s.replace("'cek-barang'", "'kenari-cek-barang'")
        s = re.sub(r'(policy\s+(?:if\s+exists\s+)?)(cb_\w+)(\s+on\s+storage\.)', r'\1kenari_\2\3', s)  # hanya nama policy; tabel cb_unggah tetap
    return s

def periksa(s):
    salah = []
    if re.search(r'\bpublic\.', s): salah.append('masih ada "public."')
    if re.search(r'\bschema\s+public\b', s, re.I): salah.append('masih ada "schema public"')
    salah += [f'search_path bukan kenari: {m.group(0)[:70]}' for m in re.finditer(r'search_path\s*(?:=|to)\s*([^\n;]*)', s, re.I)
              if not m.group(1).strip().strip("'").lower().startswith('kenari')]
    salah += [f'hak bawaan di luar schema kenari: {m.group(0)[:70]}' for m in re.finditer(r'alter\s+default\s+privileges[^;]*;', s, re.I)
              if not re.search(r'in\s+schema\s+kenari\b', m.group(0), re.I)]
    salah += [f'menyentuh auth: {m.group(0)[:70]}' for m in re.finditer(r'[^\n]*\b(?:on|insert\s+into|update|delete\s+from|truncate|alter\s+table)\s+(?:if\s+exists\s+)?auth\.\w+[^\n]*', s, re.I)
              if not re.match(r'\s*drop trigger if exists dk_pemilik_pertama on auth\.users;', m.group(0))]
    salah += [f'alter tabel Storage: {m.group(0)[:70]}' for m in re.finditer(r'alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?storage\.\w+', s, re.I)]
    salah += [f'policy Storage harus berawalan kenari_/undangan_pemilik_: {m.group(1)}'
              for m in re.finditer(r'(?:create|drop)\s+policy\s+(?:if\s+exists\s+)?(\w+)\s+on\s+storage\.', s, re.I)
              if not re.match(r'(kenari_|undangan_pemilik_)', m.group(1))]
    salah += [f'bucket bukan milik Kenari: {m.group(1)}' for m in re.finditer(r"insert\s+into\s+storage\.buckets[^;]*?values\s*\(\s*'([^']+)'", s, re.I | re.S)
              if m.group(1) not in BUCKET_KENARI]
    if salah:
        raise SystemExit('JALANKAN-DI-USAHA.sql DITOLAK (project ini juga dipakai Tjap Dua Koi):\n- ' + '\n- '.join(salah))

usaha = ['-- ATELIER DUA KENARI · schema "kenari" di project bersama "Usaha Koi & Kenari" (trqjrhgtvvfviwcdhccp). Aman diulang.',
         '-- File ini DIBUAT OTOMATIS oleh supabase/gabung.py dari SQL tiap produk (nama schema diganti kenari). Jangan diedit langsung.',
         '-- Tidak menyentuh tabel, fungsi, policy, atau bucket Tjap Dua Koi; supabase/uji-usaha.mjs memeriksanya. Panduan: supabase/USAHA.md.', '',
         'create schema if not exists kenari;',
         "select set_config('search_path', 'kenari, extensions', true); -- nama tanpa schema jatuh ke kenari, hanya selama skrip ini",
         '-- Hak akses API (baris tetap dijaga RLS). Seperti project Supabase baru: fungsi boleh dipanggil, tiap produk mencabut yang tidak boleh.',
         '-- Anon tidak mendapat tabel apa pun. service_role dipakai Edge Function r2-sign dan skrip serah terima.',
         'grant usage on schema kenari to anon, authenticated, service_role;',
         'alter default privileges in schema kenari grant execute on functions to anon, authenticated, service_role;',
         'alter default privileges in schema kenari grant select, insert, update, delete on tables to authenticated;',
         'alter default privileges in schema kenari grant usage, select on sequences to authenticated;',
         'alter default privileges in schema kenari grant all on tables to service_role;',
         'alter default privileges in schema kenari grant all on sequences to service_role;',
         'grant select, insert, update, delete on all tables in schema kenari to authenticated;',
         'grant usage, select on all sequences in schema kenari to authenticated;',
         'grant all on all tables in schema kenari to service_role;',
         'grant all on all sequences in schema kenari to service_role;', '']
for title, p in PARTS_USAHA:
    usaha += [f'-- ===================== {title} ({p})', ke_kenari(committed(p), p), '']
usaha += [ke_kenari('\n'.join(contoh())), '',
          '-- ===================== Khusus project bersama (bukan dari file produk)',
          '-- Member Kolam Koi juga bisa membuat akun di sini, jadi "akun pertama otomatis jadi pemilik" dimatikan: tidak ada trigger',
          '-- di auth.users, dan klaim_pemilik_pertama hanya menjawab "apakah saya pemilik". Pemilik baru: lihat supabase/USAHA.md.',
          'drop trigger if exists dk_pemilik_pertama on auth.users;',
          'create or replace function kenari.klaim_pemilik_pertama() returns boolean language sql stable security definer set search_path = kenari as $$',
          '  select exists (select 1 from pemilik where user_id = auth.uid());',
          '$$;']
periksa('\n'.join(usaha))
target = root / 'supabase/JALANKAN-DI-USAHA.sql'
target.write_text('\n'.join(usaha) + '\n', encoding='utf-8', newline='\n')
print('ok', target.stat().st_size, 'bytes,', len(PARTS_USAHA), 'bagian (schema kenari)')
