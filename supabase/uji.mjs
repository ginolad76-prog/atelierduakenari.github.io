// Runs supabase/JALANKAN-PERTAMA.sql on a local PGlite with the Supabase shim, then exercises the guest RPCs as anon.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const proj = fileURLToPath(new URL('..', import.meta.url)).replace(/[\/]$/, ''); // repo root; reuses the PGlite install in produk/buku-tamu-digital/supabase/tes
const { PGlite } = await import(pathToFileURL(`${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist/index.js`).href);
const { pgcrypto } = await import(pathToFileURL(`${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js`).href);
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));
// Like real Supabase: pgcrypto lives in schema "extensions", and auth.role() exists.
await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;`);
const sql = readFileSync(`${proj}/supabase/JALANKAN-PERTAMA.sql`, 'utf8');
await db.exec(sql);
await db.exec(sql); // must be safe to run twice

const anon = async (q, p) => { await db.exec('set role anon'); try { return await db.query(q, p); } finally { await db.exec('reset role'); } };
const ev = (await anon(`select public.get_event('contoh-kampung-pesta','k7x2') as e`)).rows[0].e;
assert.equal(ev.guest_name, 'Ibu Ratna & Keluarga'); assert.equal(ev.style, 'kampung-pesta'); assert.deepEqual(ev.names, ['Nadira', 'Rizky']);
assert.equal((await anon(`select public.get_event('tidak-ada', null) as e`)).rows[0].e, null);

await anon(`select public.submit_rsvp('contoh-kampung-pesta','k7x2','apa saja','yes',3)`);
await anon(`select public.submit_rsvp('contoh-kampung-pesta','k7x2','apa saja','no',0)`); // change answer, still one row
await anon(`select public.submit_rsvp('contoh-kampung-pesta',null,'Andi','yes',2)`);
const r = (await db.query(`select name, attend, people from rsvps order by name`)).rows;
assert.equal(r.length, 2); assert.equal(r.find((x) => x.name === 'Ibu Ratna & Keluarga').attend, false);
await db.query(`insert into auth.users(id, email) values ('11111111-1111-1111-1111-111111111111','a@x'), ('22222222-2222-2222-2222-222222222222','b@x') on conflict do nothing`);
assert.deepEqual((await db.query(`select user_id from pemilik`)).rows.map((x) => x.user_id), ['11111111-1111-1111-1111-111111111111']); // only the first sign-up
assert.equal((await db.query(`select count(*)::int n from events where owner is null`)).rows[0].n, 0); // the first owner takes the samples
await db.query(`update guests set max_pax = 2 where code = 'k7x2'`); // per-invitation cap
assert.equal((await anon(`select public.get_event('contoh-kampung-pesta','k7x2') as e`)).rows[0].e.guest_max, 2);
await anon(`select public.submit_rsvp('contoh-kampung-pesta','k7x2','x','yes',5)`);
assert.equal((await db.query(`select people from rsvps where guest_id is not null`)).rows[0].people, 2);

// Extra RSVP questions (config.rsvp_tanya): only known ids are kept, numbers clamped, text trimmed.
await db.query(`update events set config = config || '{"rsvp_tanya":[{"id":"menu","label":"Menu","tipe":"pilihan","pilihan":["Biasa","Vegetarian"]},{"id":"anak","label":"Anak","tipe":"angka"}]}' where slug = 'contoh-kampung-pesta'`);
await anon(`select public.submit_rsvp_v2('contoh-kampung-pesta','k7x2','x','yes',1,'{"menu":" Vegetarian ","anak":"5000","hack":"x"}')`);
assert.deepEqual((await db.query(`select answers from rsvps where guest_id is not null`)).rows[0].answers, { menu: 'Vegetarian', anak: 999 });
await anon(`select public.submit_rsvp_v2('contoh-kampung-pesta',null,'Andi','no',0,'{"anak":"dua"}')`); // bad number dropped
assert.deepEqual((await db.query(`select answers from rsvps where name = 'Andi'`)).rows[0].answers, {});
await anon(`select public.submit_rsvp_v2('contoh-kampung-pesta',null,'Andi','yes',1,'"bukan objek"')`); // not an object: RSVP still saved
assert.equal((await db.query(`select attend from rsvps where name = 'Andi'`)).rows[0].attend, true);

await anon(`select public.submit_wish('contoh-kampung-pesta','k7x2','x','Selamat ya!',false,'')`);
await anon(`select public.submit_wish('contoh-kampung-pesta',null,'Rahasia','Bahagia selalu',true,'')`);
await anon(`select public.submit_wish('contoh-kampung-pesta',null,'Bot','spam',false,'http://spam')`); // honeypot: ignored
const w = (await anon(`select * from public.get_wishes('contoh-kampung-pesta')`)).rows;
assert.equal(w.length, 2); assert.ok(w.some((x) => x.name === null && x.text === 'Bahagia selalu'));
for (let i = 0; i < 2; i++) await anon(`select public.submit_wish('contoh-kampung-pesta','k7x2','x','lagi ${i}',false,'')`);
await assert.rejects(anon(`select public.submit_wish('contoh-kampung-pesta','k7x2','x','keempat',false,'')`), /Terlalu banyak/);

// Likes, the couple's reply, and the RSVP label on each wish.
const sari = (await anon(`select * from public.get_wishes('contoh-kampung-pesta')`)).rows.find((x) => x.text === 'Selamat ya!');
assert.equal(sari.attend, 'yes'); assert.equal(sari.likes, 0); assert.ok(sari.id);
assert.equal((await anon(`select public.like_wish('contoh-kampung-pesta', $1) n`, [sari.id])).rows[0].n, 1);
const sebagai = async (uid, q, p) => { await db.exec(`set role authenticated; set request.jwt.claim.sub = '${uid}'`); try { return await db.query(q, p); } finally { await db.exec(`reset role; reset request.jwt.claim.sub`); } };
await assert.rejects(sebagai('22222222-2222-2222-2222-222222222222', `select public.reply_wish($1, 'bukan acaraku')`, [sari.id]), /bukan acara Anda/);
await sebagai('11111111-1111-1111-1111-111111111111', `select public.reply_wish($1, 'Terima kasih, Bu!')`, [sari.id]);
assert.equal((await anon(`select * from public.get_wishes('contoh-kampung-pesta')`)).rows.find((x) => x.id === sari.id).reply, 'Terima kasih, Bu!');
await assert.rejects(anon(`select public.reply_wish($1, 'tamu tidak boleh')`, [sari.id]), /permission denied/);

// Gift confirmations: guests can only add (rate limited), the owner reads them.
await anon(`select public.submit_gift('contoh-kampung-pesta','k7x2',null,'transfer','BCA a.n. Sari')`);
await anon(`select public.submit_gift('contoh-kampung-pesta',null,'Bot','kado','x','http://spam')`); // honeypot
await assert.rejects(anon(`select public.submit_gift('contoh-kampung-pesta',null,'Andi','emas','x')`), /Pilihan tidak valid/);
for (let i = 0; i < 2; i++) await anon(`select public.submit_gift('contoh-kampung-pesta','k7x2',null,'qris','')`);
await assert.rejects(anon(`select public.submit_gift('contoh-kampung-pesta','k7x2',null,'kado','')`), /Terlalu banyak/);
assert.equal((await db.query(`select count(*)::int n from gift_confirms`)).rows[0].n, 3);
await assert.rejects(anon(`select * from public.gift_confirms`), /permission denied/);
assert.equal((await sebagai('11111111-1111-1111-1111-111111111111', `select count(*)::int n from public.gift_confirms`)).rows[0].n, 3);
assert.equal((await sebagai('22222222-2222-2222-2222-222222222222', `select count(*)::int n from public.gift_confirms`)).rows[0].n, 0);

await assert.rejects(anon(`select * from public.events`), /permission denied/);
await assert.rejects(anon(`insert into public.wishes(event_id,name,body) select id,'x','yy' from events limit 1`), /permission denied/);
// An account created before the owner rule existed can claim the owner role, but only while nobody holds it.
const pemilikLama = (await db.query(`select user_id from pemilik`)).rows;
await db.query(`delete from pemilik`);
assert.equal((await sebagai('22222222-2222-2222-2222-222222222222', `select public.klaim_pemilik_pertama() ok`)).rows[0].ok, true);
assert.equal((await sebagai('11111111-1111-1111-1111-111111111111', `select public.klaim_pemilik_pertama() ok`)).rows[0].ok, false); // taken already
await assert.rejects(anon(`select public.klaim_pemilik_pertama()`), /permission denied/);
await db.query(`delete from pemilik`); for (const x of pemilikLama) await db.query(`insert into pemilik(user_id) values ($1)`, [x.user_id]);
// The dashboard's paste-in SQL (app.js sqlPemilik) for an account that is not the owner: it becomes the only owner and takes every event.
const sqlPemilik = (0, eval)(readFileSync(`${proj}/produk/pemilik/app.js`, 'utf8').match(/const sqlPemilik = (\(id, email\) => `[^`]*`)/)[1]);
const U2 = '22222222-2222-2222-2222-222222222222', ownerLama = (await db.query(`select id, owner from events`)).rows;
await db.exec(sqlPemilik(U2, 'b@x').replaceAll('kenari.', 'public.')); // the paste-in targets the shared project (schema kenari); this bundle is schema public
assert.deepEqual((await db.query(`select user_id from pemilik`)).rows.map((x) => x.user_id), [U2]);
assert.equal((await db.query(`select count(*)::int n from events where owner is distinct from $1`, [U2])).rows[0].n, 0);
assert.equal((await sebagai(U2, `select public.is_pemilik() ok`)).rows[0].ok, true);
await db.query(`delete from pemilik`); for (const x of pemilikLama) await db.query(`insert into pemilik(user_id) values ($1)`, [x.user_id]);
for (const x of ownerLama) await db.query(`update events set owner = $1 where id = $2`, [x.owner, x.id]);

// Grants run first in the bundle, so a product can still take a right away (Telepon: no DELETE on audio_messages).
const priv = async (t, p) => (await db.query(`select has_table_privilege('authenticated', '${t}', '${p}') ok`)).rows[0].ok;
assert.equal(await priv('public.events', 'SELECT'), true);
assert.equal(await priv('public.audio_messages', 'UPDATE'), true);
assert.equal(await priv('public.audio_messages', 'DELETE'), false);
console.log('OK: schema runs twice; get_event, rsvp upsert, wishes, anon flag, honeypot, rate limit, table lockout, grants order');

// KEAMANAN: a code made for the digicam table QR (shown to guests) only works for digicam, never for the guestbook desk.
const evId = (await db.query(`select id from events where slug = 'contoh-kampung-pesta'`)).rows[0].id;
await db.query(`insert into event_devices(event_id, label, code_hash, produk) values ($1, 'QR meja', extensions.crypt('qrmeja01', extensions.gen_salt('bf')), 'qr-digicam'),
  ($1, 'Tablet', extensions.crypt('tablet01', extensions.gen_salt('bf')), null)`, [evId]);
const dev = async (code, produk) => (await db.query(`select public.device_event('contoh-kampung-pesta', $1, $2) id`, [code, produk])).rows[0].id;
assert.equal(await dev('qrmeja01', 'qr-digicam'), evId);
assert.equal(await dev('qrmeja01', 'buku-tamu-digital'), null);
assert.equal(await dev('qrmeja01', 'vinyl-player'), null);
assert.equal(await dev('tablet01', 'buku-tamu-digital'), evId); // general device code keeps working everywhere
assert.equal(await dev('qrmeja01', null), evId); // old r2-sign (no product) still accepted until redeployed
await assert.rejects(anon(`select public.gb_guest_search('contoh-kampung-pesta', 'qrmeja01', 'ib')`));
// Per-event wish cap: changing the name cannot get past 30 wishes a minute.
await db.query(`update events set status = 'live' where slug = 'contoh-kampung-pesta'`);
await db.query(`delete from wishes`);
for (let i = 0; i < 30; i++) await anon(`select public.submit_wish('contoh-kampung-pesta', null, $1, 'Selamat ya', false, '')`, [`Tamu ${i}`]);
await assert.rejects(anon(`select public.submit_wish('contoh-kampung-pesta', null, 'Tamu baru', 'Selamat ya', false, '')`), /Terlalu banyak/);
console.log('OK: digicam QR code scoped to digicam; per-event wish cap');

// Pintu Tamu: a locked invitation shows only its cover to strangers, the shared code becomes a personal guest code,
// requests wait for the owner, and RSVP/wish/gift without a guest code are refused while the door is on.
await db.exec(`delete from wishes; delete from gift_confirms`); // earlier caps must not hide the door's own errors
await db.query(`update events set config = config || '{"pintu":{"aktif":true,"kode":"Mawar25-Koral","wa":"0812-3456-7890"}}' where slug = 'contoh-kampung-pesta'`);
const kunci = (await anon(`select public.get_event('contoh-kampung-pesta', null) as e`)).rows[0].e;
assert.equal(kunci.pintu_terkunci, true); assert.equal(kunci.pintu_bersama, true); assert.equal(kunci.pintu_wa, '081234567890');
assert.deepEqual(kunci.names, ['Nadira', 'Rizky']);
for (const k of ['schedule', 'gift', 'gallery', 'couple', 'pintu', 'guest_name']) assert.equal(kunci[k], undefined, `${k} must stay hidden`);
assert.ok(kunci.paket && kunci.theme, 'other products (buku tamu, telepon, digicam) still read paket and theme');
const buka = (await anon(`select public.get_event('contoh-kampung-pesta','k7x2') as e`)).rows[0].e;
assert.equal(buka.guest_name, 'Ibu Ratna & Keluarga'); assert.equal(buka.pintu, undefined, 'the shared code never reaches a guest'); assert.equal(buka.pintu_terkunci, undefined);
await assert.rejects(anon(`select public.submit_rsvp('contoh-kampung-pesta',null,'Orang Asing','yes',2)`), /hanya untuk tamu yang diundang/);
await assert.rejects(anon(`select public.submit_wish('contoh-kampung-pesta',null,'Orang Asing','Halo semua',false,'')`), /hanya untuk tamu yang diundang/);
await assert.rejects(anon(`select public.submit_gift('contoh-kampung-pesta',null,'Orang Asing','transfer','', '')`), /hanya untuk tamu yang diundang/);
await anon(`select public.submit_rsvp('contoh-kampung-pesta','k7x2','x','yes',1)`); // invited guest: fine
assert.equal((await anon(`select public.pintu_masuk('contoh-kampung-pesta','salah','Tante Rina') k`)).rows[0].k, null, 'wrong code');
const kodeRina = (await anon(`select public.pintu_masuk('contoh-kampung-pesta',' mawar25-koral ','Tante Rina') k`)).rows[0].k;
assert.match(kodeRina, /^[a-f0-9]{12}$/, 'personal codes are long enough not to be guessed');
// KEAMANAN: someone holding the shared code cannot fetch another guest's personal code by typing their name
const kodeRina2 = (await anon(`select public.pintu_masuk('contoh-kampung-pesta','MAWAR25KORAL','tante rina') k`)).rows[0].k;
assert.notEqual(kodeRina2, kodeRina, 'same name gets a new code, never the existing one');
assert.match((await anon(`select public.pintu_masuk('contoh-kampung-pesta','MAWAR25-KORAL','Ibu Ratna & Keluarga') k`)).rows[0].k, /^[a-f0-9]{12}$/, 'a name already on the list is not stuck');
assert.equal((await anon(`select public.get_event('contoh-kampung-pesta', $1) as e`, [kodeRina])).rows[0].e.guest_name, 'Tante Rina');
await anon(`select public.submit_rsvp('contoh-kampung-pesta',$1,'x','yes',2)`, [kodeRina]);
for (let i = 0; i < 99; i++) assert.equal((await anon(`select public.pintu_masuk('contoh-kampung-pesta','tebak${i}','X Y') k`)).rows[0].k, null);
await assert.rejects(anon(`select public.pintu_masuk('contoh-kampung-pesta','tebak-lagi','X Y')`), /Terlalu banyak percobaan/, 'guessing is capped');
// KEAMANAN: a flood of wrong guesses must not lock out guests who hold the right code
assert.match((await anon(`select public.pintu_masuk('contoh-kampung-pesta','MAWAR25-KORAL','Orang Lain') k`)).rows[0].k, /^[a-f0-9]{12}$/);
// asking the couple
await anon(`select public.pintu_minta_izin('contoh-kampung-pesta','Om Budi','0813 1111 2222','Teman kantor Bima','')`);
await anon(`select public.pintu_minta_izin('contoh-kampung-pesta','Bot','0813 9999 9999','', 'http://spam')`); // honeypot
await assert.rejects(anon(`select public.pintu_minta_izin('contoh-kampung-pesta','Om Budi','12','','')`), /tidak valid/);
assert.equal((await anon(`select count(*)::int n from pintu_minta`).catch(() => ({ rows: [{ n: -1 }] }))).rows[0].n, -1, 'guests cannot read requests');
const minta = (await db.query(`select id, phone, status from pintu_minta`)).rows;
assert.equal(minta.length, 1); assert.equal(minta[0].phone, '6281311112222');
await assert.rejects(sebagai('22222222-2222-2222-2222-222222222222', `select public.pintu_setujui($1)`, [minta[0].id]), /bukan acara Anda/);
const kodeBudi = (await sebagai('11111111-1111-1111-1111-111111111111', `select public.pintu_setujui($1) k`, [minta[0].id])).rows[0].k;
assert.equal((await sebagai('11111111-1111-1111-1111-111111111111', `select public.pintu_setujui($1) k`, [minta[0].id])).rows[0].k, kodeBudi, 'approving twice keeps one guest');
assert.equal((await db.query(`select name, grp, phone from guests where code = $1`, [kodeBudi])).rows[0].grp, 'Minta izin');
await anon(`select public.submit_wish('contoh-kampung-pesta',$1,'x','Selamat, Bima!',false,'')`, [kodeBudi]);
// KEAMANAN: wishes (guest names, attendance) stay behind the door; a guest with a code still sees them
assert.equal((await anon(`select count(*)::int n from public.get_wishes('contoh-kampung-pesta')`)).rows[0].n, 0, 'stranger sees no wishes');
assert.equal((await anon(`select count(*)::int n from public.get_wishes('contoh-kampung-pesta', 'nope')`)).rows[0].n, 0, 'wrong code sees no wishes');
assert.ok((await anon(`select count(*)::int n from public.get_wishes('contoh-kampung-pesta', $1)`, [kodeBudi])).rows[0].n > 0, 'invited guest sees wishes');
// door off again: everything as before
await db.query(`update events set config = config - 'pintu' where slug = 'contoh-kampung-pesta'`);
assert.equal((await anon(`select public.get_event('contoh-kampung-pesta', null) as e`)).rows[0].e.pintu_terkunci, undefined);
await anon(`select public.submit_rsvp('contoh-kampung-pesta',null,'Tamu Tanpa Kode','yes',1)`);
assert.ok((await anon(`select count(*)::int n from public.get_wishes('contoh-kampung-pesta')`)).rows[0].n > 0, 'door off: wishes public again');
// KEAMANAN: an RSVP without a code cannot be overwritten later by someone typing the same name
await anon(`select public.submit_rsvp('contoh-kampung-pesta',null,'tamu tanpa kode','yes',1)`); // same person tapping twice: fine
await db.query(`update rsvps set updated_at = now() - interval '1 hour' where lower(name) = 'tamu tanpa kode'`);
await assert.rejects(anon(`select public.submit_rsvp('contoh-kampung-pesta',null,'TAMU TANPA KODE','no',0)`), /sudah mengisi/);
assert.equal((await db.query(`select attend from rsvps where lower(name) = 'tamu tanpa kode'`)).rows[0].attend, true, 'original answer kept');
// KEAMANAN: the Telepon listen key kept for the guest book (guestbook.kunci_suara / link_suara) never reaches a guest
await db.query(`update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook','{}') || '{"kunci_suara":"rahasia","link_suara":"https://x/?k=rahasia","catat_nominal":true}') where slug = 'contoh-kampung-pesta'`);
const gb = (await anon(`select public.get_event('contoh-kampung-pesta', null) as e`)).rows[0].e.guestbook;
assert.equal(gb.kunci_suara, undefined); assert.equal(gb.link_suara, undefined); assert.equal(gb.catat_nominal, true, 'other guestbook settings stay');
// jadwal per kelompok: alamat akad tidak pernah terkirim ke tamu kelompok lain atau ke link umum
await db.query(`insert into events(slug, style, config, status, owner) select 'uji-kelompok', 'gebyok-asri', '{"names":["A","B"],"date":"2027-09-19T08:00:00+08:00","schedule":[{"title":"Akad","start":"2027-09-19T08:00:00+08:00","place":"Rumah Rahasia","groups":["Keluarga"]},{"title":"Resepsi","start":"2027-09-20T10:00:00+08:00","place":"Gedung"}],"rundown":[{"title":"Ijab","groups":["keluarga"]},{"title":"Makan"}]}', 'live', owner from events limit 1`);
await db.query(`insert into guests(event_id, code, name, grp) select id, 'kel1', 'Bu Kel', ' keluarga ' from events where slug = 'uji-kelompok' union all select id, 'tem1', 'Teman', 'teman' from events where slug = 'uji-kelompok'`);
const lihat = async (k) => (await anon(`select public.get_event('uji-kelompok', ${k ? `'${k}'` : 'null'}) as e`)).rows[0].e;
const kel = await lihat('kel1'); assert.deepEqual(kel.schedule.map((s) => s.title), ['Akad', 'Resepsi']); assert.equal(kel.rundown.length, 2); assert.equal(kel.date, '2027-09-19T08:00:00+08:00');
for (const k of ['tem1', null]) { const e = await lihat(k); assert.ok(!/Rahasia|Akad|Ijab/.test(JSON.stringify(e))); assert.deepEqual(e.schedule.map((s) => s.title), ['Resepsi']); assert.equal(e.date, '2027-09-20T10:00:00+08:00', 'tanggal pindah ke acara yang terlihat'); }
await db.query(`update events set status = 'archived' where slug = 'uji-kelompok'`); // arsip, bukan hapus: riwayat menolak hapus acara yang punya tamu
console.log('OK: Pintu Tamu (sampul saja, kode bersama, minta izin, RSVP/ucapan/hadiah terkunci); kunci suara tidak bocor');
