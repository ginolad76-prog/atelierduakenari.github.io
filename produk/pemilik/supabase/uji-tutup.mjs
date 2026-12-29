// Uji sakelar "tutup sementara": kiriman benar-benar berhenti di server, HP disuruh mencoba lagi (503), dan sesudah dibuka kiriman yang sama masuk.
// PGlite lokal, TIDAK pernah ke database asli. Jalankan dari akar repo setelah `python supabase/gabung.py`: node produk/pemilik/supabase/uji-tutup.mjs
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const proj = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\/]$/, '');
const pg = `${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist`;
const { PGlite } = await import(pathToFileURL(`${pg}/index.js`).href);
const { pgcrypto } = await import(pathToFileURL(`${pg}/contrib/pgcrypto.js`).href);
const baca = (f) => readFileSync(`${proj}/${f}`, 'utf8');
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(baca('produk/buku-tamu-digital/supabase/tes/shim.sql'));
await db.exec(`create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema storage to anon, authenticated, service_role; grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
  create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;`);
const bundel = baca('supabase/JALANKAN-DI-USAHA.sql');
await db.exec(bundel);

const O = '00000000-0000-4000-8000-0000000000a1', S = 'acara-uji', K = 'kodeuji1', SESI = 'sesi-hp-tamu-0001';
await db.exec(`insert into auth.users(id, email) values ('${O}', 'pemilik@contoh.test'); insert into kenari.pemilik(user_id) values ('${O}');
  insert into kenari.events(slug, style, status, config, owner) values ('${S}', 'jawa', 'live', '{"names":["Rina","Budi"],"paket":{"qr-digicam":{"pilihan":"album"},"kuis-pengantin":{"pilihan":"satu"}}}', '${O}');
  insert into kenari.event_devices(event_id, code_hash) select id, extensions.crypt('${K}', extensions.gen_salt('bf', 4)) from kenari.events;
  insert into kenari.guests(event_id, code, name) select id, 'tamu01', 'Bu Sari' from kenari.events;
  insert into kenari.guestbook_checkins(event_id, guest_id) select event_id, id from kenari.guests;
  insert into kenari.kuis_soal(event_id, urut, teks, pilihan, benar) select id, 1, 'Kota pertama mereka bertemu?', array['Samarinda','Bontang'], 0 from kenari.events;`);
const sebagai = async (uid, q, p) => {
  await db.exec(uid ? `set role authenticated; set request.jwt.claim.sub = '${uid}'` : 'set role anon');
  try { return Object.values((await db.query(q, p)).rows[0] ?? {})[0]; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); }
};
const tamu = (q, p) => sebagai(null, q, p), pemilik = (q, p) => sebagai(O, q, p);
let versi = 0;
const atur = async (isi) => { versi = await pemilik('select kenari.sakelar_simpan($1::jsonb, $2)', [JSON.stringify(isi), versi]); };
const n = async (t) => (await db.query(`select count(*)::int n from kenari.${t}`)).rows[0].n;
const uuid = (i) => `00000000-0000-4000-9000-${String(i).padStart(12, '0')}`;
const pesan = (i) => tamu(`select kenari.register_audio($1, $2, $3, $4, $5, 8, 'audio/webm')`, [S, K, uuid(i), `token-dengar-ulang-${i}`, `events/${S}/telepon-pesan-suara/2026-12-29/${uuid(i)}.weba`]);
const foto = (i) => tamu('select kenari.register_photo($1, $2, $3, $4)', [S, K, SESI, `events/${S}/qr-digicam/2026-12-29/${uuid(i)}.jpg`]);
const layar = (mode, i) => tamu(`select kenari.layar_perintah($1, $2, 'utama', $3, null, $4)`, [S, K, mode, uuid(i)]);
const undi = () => tamu(`select kenari.undian_tarik($1, $2, 'Kipas')`, [S, K]);
const gabung = (nama, sesi = SESI) => tamu('select kenari.kuis_gabung($1, $2, $3)', [S, sesi, nama]);
// Kode PT503 dijawab PostgREST sebagai HTTP 503: antrean HP menyimpan dan mencoba lagi. Kode biasa (400) membuat foto digicam ditandai ditolak selamanya.
const tertutup = (janji, nama) => assert.rejects(janji, (e) => { assert.equal(e.code, 'PT503', e.message); assert.match(e.message, new RegExp(`^${nama}.*sedang ditutup sementara`)); return true; });

// belum ada pengaturan sama sekali, dan pengaturan tanpa "tutup": semua jalan
await pesan(1); await atur({ bagian: ['cara'] }); await foto(1);
const kunci = await pemilik('select kenari.kuis_kunci_baru($1)', [S]);
const maju = (dari) => tamu('select kenari.kuis_maju($1, $2, $3)', [S, kunci, dari]);
await gabung('Meja 3'); await maju('tutup:0');

// isian
for (const x of ['x', ['undangan-digital'], ['qr-digicam', 'qr-digicam'], [1]]) await assert.rejects(atur({ tutup: x }), /tidak dikenal/, JSON.stringify(x));
await assert.rejects(tamu('select kenari.sakelar_simpan($1::jsonb, $2)', [JSON.stringify({ tutup: ['qr-digicam'] }), versi]), /permission denied/);

// satu ditutup, yang lain tetap jalan
await atur({ tutup: ['telepon-pesan-suara'] });
assert.deepEqual((await tamu('select kenari.sakelar_baca()')).isi.tutup, ['telepon-pesan-suara'], 'halaman tamu bisa membacanya');
await tertutup(pesan(2), 'Halo, Pengantin!'); await foto(2); await layar('susunan', 1); await maju('tunggu:0');
assert.deepEqual([await n('audio_messages'), await n('digicam_photos')], [1, 2]);

// semua ditutup
await atur({ tutup: ['telepon-pesan-suara', 'qr-digicam', 'kuis-pengantin', 'layar-acara'] });
await tertutup(foto(3), 'QR Digicam');
await tertutup(gabung('Meja 4', 'sesi-hp-tamu-0002'), 'Kuis Pengantin'); await tertutup(maju('soal:1'), 'Kuis Pengantin');
await db.exec(`update kenari.kuis_sesi set mulai = now() - interval '5 seconds'`);
await tertutup(tamu('select kenari.kuis_jawab($1, $2, 1, 0)', [S, SESI]), 'Kuis Pengantin');
await tertutup(layar('kuis', 2), 'Layar Acara'); await tertutup(undi(), 'Layar Acara');
await layar('diam', 3); // layar sambutan selalu boleh: proyektor tidak pernah tertahan di layar lain
await pemilik('select kenari.kuis_kunci_baru($1)', [S]); // menyiapkan acara dari dasbor tetap bisa
assert.equal((await tamu('select kenari.get_event($1)', [S])).names[0], 'Rina', 'membaca tidak ikut ditutup');
assert.deepEqual([await n('audio_messages'), await n('digicam_photos'), await n('kuis_peserta'), await n('kuis_jawab'), await n('layar_undian')], [1, 2, 1, 0, 0]);

// dibuka lagi lewat Kembalikan: kiriman yang tadi tertahan masuk utuh, tidak ada yang dobel
versi = await pemilik('select kenari.sakelar_kembalikan(1, $1)', [versi]);
await pesan(2); await foto(3); await foto(3); await undi(); await layar('undian', 4);
assert.equal((await db.query(`select status from kenari.audio_messages where id = '${uuid(2)}'`)).rows[0].status, 'ready');
assert.deepEqual([await n('audio_messages'), await n('digicam_photos'), await n('layar_undian')], [2, 3, 1]);

// pembatal: penjaga hilang, sakelar lain tetap; juga lewat pembatal sakelar website (tabelnya hilang, layanan tidak boleh ikut mati)
await atur({ tutup: ['qr-digicam'] }); await tertutup(foto(4), 'QR Digicam');
await db.exec(baca('produk/pemilik/supabase/BATAL-tutup.sql'));
await foto(4); assert.equal((await tamu('select kenari.sakelar_baca()')).versi, versi);
await db.exec(bundel); await tertutup(foto(5), 'QR Digicam');
await db.exec(baca('produk/pemilik/supabase/BATAL-sakelar.sql')); await foto(5); await pesan(3); await layar('kuis', 5);
console.log('OK: tutup sementara 4 layanan, jawaban 503, kiriman tertahan masuk sesudah dibuka, dua pembatal');
