// Tes database Telepon Pesan Suara: schema Undangan + perangkat bersama + audio.sql di PGlite (Postgres lokal).
// Jalankan dari folder ini: node --test uji.mjs  (memakai PGlite yang sudah dipasang di buku-tamu-digital/supabase/tes).
import { PGlite } from '../../../buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist/index.js'
import { pgcrypto } from '../../../buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js'
import { readFileSync } from 'node:fs'
import { test, before } from 'node:test'
import assert from 'node:assert/strict'

const f = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const O = '00000000-0000-0000-0000-0000000000a1', X = '00000000-0000-0000-0000-0000000000b2'
const M1 = '11111111-2222-4333-8444-555555555551', M2 = '11111111-2222-4333-8444-555555555552'
const T1 = 'tokenDengarTamuSatu1234', T2 = 'tokenDengarTamuDua12345'
const key = (slug, n) => `events/${slug}/telepon-pesan-suara/2027-09-11/aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}.weba`
const K1 = key('acara-a', 1), K2 = key('acara-a', 2)
let db, code, listen

async function as(who, sql, params = []) {
  return db.transaction(async (tx) => {
    if (who === null) await tx.exec('set local role anon')
    else if (who === 'svc') await tx.exec('set local role service_role')
    else await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${who}', true)`)
    return (await tx.query(sql, params)).rows
  })
}
const err = async (p) => { try { await p } catch (e) { return String(e.message) } return 'NO_ERROR' }
const one = async (who, sql, params) => Object.values((await as(who, sql, params))[0])[0]
const reg = (c, id, tok, k, extra = [null, null]) =>
  one(null, `select register_audio('acara-a', $1, $2, $3, $4, 12.34, 'audio/webm;codecs=opus', $5, $6, now())`, [c, id, tok, k, ...extra])

before(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(f('../../../buku-tamu-digital/supabase/tes/shim.sql'))
  await db.exec('create schema if not exists extensions; grant usage on schema extensions to anon, authenticated;')
  await db.exec(f('../../../undangan-digital/supabase/schema.sql'))
  await db.exec(f('../../../bersama/supabase/perangkat.sql'))
  await db.exec(f('../audio.sql'))
  await db.exec(f('../audio.sql')) // aman dijalankan ulang
  await db.query(`insert into auth.users(id, email) values ($1, 'o@x.test'), ($2, 'x@x.test')`, [O, X])
  await db.query(`insert into pemilik(user_id) values ($1) on conflict do nothing`, [X]) // schema baru: hanya pemilik terdaftar yang boleh membuat acara
  await as(O, `insert into events(slug, style, status, config) values ('acara-a', 'minimal', 'live', '{"names":["Nadia","Fajar"]}')`)
  await as(O, `insert into guests(event_id, code, name) select id, 'k7x2', 'Tante Rina' from events where slug = 'acara-a'`)
  await as(X, `insert into events(slug, style, status) values ('acara-b', 'minimal', 'live')`)
  code = await one(O, `select device_new('acara-a', 'Telepon 1')`)
})

test('tamu tidak bisa membaca atau menulis tabel langsung', async () => {
  for (const t of ['audio_messages', 'audio_listen_keys'])
    assert.match(await err(as(null, `select * from ${t}`)), /permission denied/, t)
  assert.match(await err(as(null, `select audio_boleh_lihat('acara-a', 'x', array['y'])`)), /permission denied/)
})

test('kode perangkat salah ditolak', async () => {
  assert.equal(await one(null, `select audio_device_ok('acara-a', 'salahsalah')`), false)
  assert.equal(await one(null, `select audio_device_ok('acara-a', $1)`, [code]), true)
  assert.match(await err(reg('salahsalah', M1, T1, null)), /Kode perangkat salah/)
})

test('pesan offline: pending dulu, lalu ready; kirim ulang tidak dobel', async () => {
  assert.equal((await one(null, `select get_my_message($1)`, [T1])).status, 'dikirim')
  assert.equal(await reg(code, M1, T1, null, ['K7X2', 'nama ketikan']), 'pending')
  assert.equal((await one(null, `select get_my_message($1)`, [T1])).status, 'dikirim')
  assert.equal(await reg(code, M1, T1, K1, ['K7X2', 'nama ketikan']), 'ready')
  assert.equal(await reg(code, M1, T1, K1, ['K7X2', 'nama ketikan']), 'ready')
  assert.equal(await one(O, `select count(*)::int from audio_messages`), 1)
  const m = await one(null, `select get_my_message($1)`, [T1])
  assert.equal(m.status, 'ada'); assert.equal(m.r2_key, K1); assert.equal(m.guest_name, 'Tante Rina') // nama dari QR undangan
  assert.deepEqual(m.names, ['Nadia', 'Fajar'])
})

test('id pesan tidak bisa diambil alih dengan token lain', async () => {
  assert.match(await err(reg(code, M1, 'tokenLainYangBeda12345', K1)), /sudah dipakai/)
})

test('path file harus di folder telepon acara itu', async () => {
  assert.match(await err(reg(code, M2, T2, key('acara-b', 2))), /Lokasi file/)
  assert.match(await err(reg(code, M2, T2, K2.replace('telepon-pesan-suara', 'ipadbooth-acara'))), /Lokasi file/)
  assert.equal(await reg(code, M2, T2, K2, [null, 'Om Bambang']), 'ready')
})

test('r2-sign: token tamu hanya membuka file miliknya sendiri', async () => {
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [T1, [K1]]), true)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [T1, [K2]]), false)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [T1, [K1, K2]]), false)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-b', $1, $2)`, [T1, [K1]]), false)
})

test('pengantin: kunci dengar rahasia membuka semua pesan acaranya', async () => {
  assert.match(await err(as(X, `select audio_new_listen_key('acara-a')`)), /tidak ditemukan/)
  listen = await one(O, `select audio_new_listen_key('acara-a')`)
  assert.equal(listen.length, 32)
  assert.match(await err(as(null, `select audio_inbox('acara-a', 'kunci-salah')`)), /Link dengar salah/)
  const box = await one(null, `select audio_inbox('acara-a', $1)`, [listen])
  assert.equal(box.messages.length, 2); assert.equal(box.messages[0].guest_name, 'Tante Rina')
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [listen, [K1, K2]]), true)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [listen, [K1, key('acara-a', 9)]]), false)
  const old = listen
  listen = await one(O, `select audio_new_listen_key('acara-a')`) // ganti kunci: yang lama mati
  assert.match(await err(as(null, `select audio_inbox('acara-a', $1)`, [old])), /Link dengar salah/)
})

test('tamu minta hapus: hilang dari kotak suara dan link', async () => {
  assert.equal(await one(null, `select delete_my_message($1)`, [T2]), true)
  assert.equal((await one(null, `select get_my_message($1)`, [T2])).status, 'dihapus')
  assert.equal((await one(null, `select audio_inbox('acara-a', $1)`, [listen])).messages.length, 1)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [T2, [K2]]), false)
})

test('pemilik bisa menyembunyikan dan menghapus; pemilik lain tidak melihat', async () => {
  assert.equal((await as(X, `select id from audio_messages`)).length, 0)
  await as(O, `update audio_messages set status = 'hidden' where id = $1`, [M1])
  assert.equal((await one(null, `select audio_inbox('acara-a', $1)`, [listen])).messages.length, 0)
  assert.match(await err(as(O, `delete from audio_messages where id = $1`, [M2])), /permission denied/) // hapus = tanda saja
  await as(O, `update audio_messages set status = 'hidden', delete_requested_at = now() where id = $1`, [M1])
  assert.equal(await one(O, `select count(*)::int from audio_messages`), 2)
  assert.equal((await as(O, `select actor from audio_log where action = 'dihapus_pemilik' and message_id = $1`, [M1]))[0].actor, O)
})

test('batas kiriman: >10 pesan pada menit rekaman yang sama ditolak; kirim ulang tetap boleh', async () => {
  const base = '44444444-2222-4333-8444-5555555555'
  for (let i = 10; i < 20; i++)
    await one(null, `select register_audio('acara-a', $1, $2, $3, null, 5, 'audio/mp4', null, null, '2026-01-01T10:00:30Z')`, [code, base + i, 'tokenBatas' + i + 'xxxxxxx'])
  assert.match(await err(one(null, `select register_audio('acara-a', $1, $2, $3, null, 5, 'audio/mp4', null, null, '2026-01-01T10:00:40Z')`,
    [code, base + '20', 'tokenBatas20xxxxxxx'])), /Terlalu banyak/)
  assert.equal(await one(null, `select register_audio('acara-a', $1, $2, $3, null, 5, 'audio/mp4', null, null, '2026-01-01T10:00:30Z')`,
    [code, base + '10', 'tokenBatas10xxxxxxx']), 'pending') // id lama: kirim ulang antrean tidak dihitung
  assert.equal(await one(null, `select register_audio('acara-a', $1, $2, $3, null, 5, 'audio/mp4', null, null, '2026-01-01T10:01:05Z')`,
    [code, base + '21', 'tokenBatas21xxxxxxx']), 'pending') // menit berikutnya boleh lagi
})

test('jejak aktivitas: dibuat, dikirim, didengar, dihapus tercatat; tamu tidak bisa membaca log', async () => {
  const acts = (await as(O, `select action from audio_log order by id`)).map((x) => x.action)
  for (const a of ['dibuat', 'dikirim', 'didengar_tamu', 'kotak_dibuka', 'dihapus_tamu', 'disembunyikan', 'dihapus_pemilik']) assert.ok(acts.includes(a), a)
  assert.equal((await as(O, `select actor from audio_log where action = 'disembunyikan'`))[0].actor, O)
  assert.match(await err(as(null, `select * from audio_log`)), /permission denied/)
  assert.equal((await as(X, `select * from audio_log`)).length, 0)
  assert.match(await err(as(O, `delete from audio_log`)), /permission denied/)
})

test('beberapa telepon & kotak orang tua: label telepon dan tujuan tersimpan, tampil di kotak suara', async () => {
  const id = '55555555-2222-4333-8444-555555555555'
  assert.equal(await one(null, `select register_audio('acara-a', $1, $2, $3, $4, 8, 'audio/mp4', null, 'Pakde', now(), 'Telepon 2', 'orangtua')`,
    [code, id, 'tokenOrangTua1234567', key('acara-a', 5)]), 'ready')
  const m = (await one(null, `select audio_inbox('acara-a', $1)`, [listen])).messages.find((x) => x.id === id)
  assert.equal(m.phone, 'Telepon 2'); assert.equal(m.untuk, 'orangtua')
  assert.equal(await one(O, `select untuk from audio_messages where id = $1`, [M1]), 'pengantin') // bawaan
})

test('perangkat dicabut: berhenti menerima', async () => {
  await as(O, `update event_devices set revoked = true`)
  assert.match(await err(reg(code, '33333333-2222-4333-8444-555555555553', 'tokenTigaTamu123456', null)), /Kode perangkat salah/)
})

test('foto penelepon: hanya tablet acara, hanya pesan bertoken cocok, tidak bisa ditimpa; tampil di kotak & boleh dilihat', async () => {
  await as(O, `update event_devices set revoked = false`)
  const id = '66666666-2222-4333-8444-555555555556', tok = 'tokenFotoTamu12345678'
  const foto = key('acara-a', 6).replace('.weba', '.jpg'), foto2 = key('acara-a', 7).replace('.weba', '.jpg')
  await one(null, `select register_audio('acara-a', $1, $2, $3, $4, 6, 'audio/mp4', null, 'Om Budi', now())`, [code, id, tok, key('acara-a', 6)])
  const ph = (c, t, k) => one(null, `select register_audio_photo('acara-a', $1, $2, $3, $4)`, [c, id, t, k])
  assert.match(await err(ph('salahsalah', tok, foto)), /Kode perangkat salah/)
  assert.match(await err(ph(code, 'tokenLainLainLain1234', foto)), /tidak ditemukan/)
  assert.match(await err(ph(code, tok, key('acara-a', 6))), /Lokasi foto/)          // bukan .jpg
  assert.match(await err(ph(code, tok, foto.replace('acara-a', 'acara-b'))), /Lokasi foto/) // folder acara lain
  assert.equal(await ph(code, tok, foto), true)
  assert.equal(await ph(code, tok, foto2), true)                                      // kirim ulang: tetap foto pertama
  assert.equal(await one(O, `select photo_r2_key from audio_messages where id = $1`, [id]), foto)
  const m = (await one(null, `select audio_inbox('acara-a', $1)`, [listen])).messages.find((x) => x.id === id)
  assert.equal(m.photo_r2_key, foto)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [listen, [foto, key('acara-a', 6)]]), true)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [tok, [foto]]), true)
  assert.equal(await one('svc', `select audio_boleh_lihat('acara-a', $1, $2)`, [tok, [foto2]]), false)
})

test('pesan dari jauh: hanya bila tambahan dibeli, file harus dari tiket kode tamu itu, maks 2 per tamu, jebakan bot', async () => {
  const J = (n) => `events/acara-a/telepon-pesan-suara/2027-09-11/aaaaaaaa-bbbb-4ccc-8ddd-00000000009${n}.weba`
  const tiket = (c, k) => one('svc', `select audio_jauh_tiket_baru('acara-a', $1, $2)`, [c, k])
  const kirim = (id, tok, k, extra = {}) => one(null,
    `select register_audio_jauh('acara-a', $1, $2, $3, $4, $5, 'audio/webm;codecs=opus', $6, $7)`,
    [extra.code ?? 'K7X2', id, tok, k, extra.dur ?? 20, extra.name ?? 'ketikan', extra.web ?? null])
  const id = (n) => `77777777-2222-4333-8444-55555555555${n}`, tok = (n) => `tokenJauhTamu${n}xxxxxxxx`
  assert.equal(await tiket('k7x2', J(1)), false)                                       // tambahan belum dibeli
  assert.match(await err(as(null, `select audio_jauh_tiket_baru('acara-a', 'k7x2', 'x')`)), /permission denied/)
  await as(O, `update events set config = config || '{"paket":{"telepon-pesan-suara":{"pilihan":"gagang","tambahan":["pesan-jauh"]}}}' where slug = 'acara-a'`)
  assert.equal(await tiket('salah1', J(1)), false)                                     // kode tamu salah
  assert.equal(await tiket('k7x2', key('acara-b', 1)), false)                          // folder acara lain
  for (const n of [1, 2, 3]) assert.equal(await tiket('k7x2', J(n)), true)
  assert.equal(await tiket('k7x2', J(4)), false)                                       // >3 tiket dalam 10 menit
  assert.match(await err(kirim(id(1), tok(1), J(9))), /Lokasi file/)                   // file tanpa tiket
  assert.match(await err(kirim(id(1), tok(1), J(1), { code: 'salah1' })), /tidak berlaku/)
  assert.match(await err(kirim(id(1), tok(1), J(1), { dur: 70 })), /Durasi/)
  assert.equal(await kirim(id(5), tok(5), J(1), { web: 'http://spam' }), 'ready')       // bot: pura-pura berhasil
  assert.equal(await one(O, `select count(*)::int from audio_messages where id = $1`, [id(5)]), 0)
  assert.equal(await kirim(id(1), tok(1), J(1)), 'ready')
  assert.equal(await kirim(id(1), tok(1), J(1)), 'ready')                              // kirim ulang aman
  const row = (await as(O, `select guest_name, sumber, status from audio_messages where id = $1`, [id(1)]))[0]
  assert.deepEqual(row, { guest_name: 'Tante Rina', sumber: 'jauh', status: 'ready' })  // nama resmi dari undangan
  assert.match(await err(kirim(id(2), tok(2), J(1))), /sudah dipakai|duplicate/)         // file yang sama untuk pesan lain
  assert.equal(await kirim(id(2), tok(2), J(2)), 'ready')
  assert.match(await err(kirim(id(3), tok(3), J(3))), /Batas pesan/)                    // maks 2 per kode tamu
  assert.equal((await one(null, `select get_my_message($1)`, [tok(1)])).status, 'ada')
  const m = (await one(null, `select audio_inbox('acara-a', $1)`, [listen])).messages.find((x) => x.id === id(1))
  assert.equal(m.sumber, 'jauh')
  assert.equal(await one(O, `select sumber from audio_messages where id = $1`, [M1]), 'telepon')  // bawaan
})

test('video penelepon: format video diterima, format lain tetap ditolak; SQL tambahan bisa dibatalkan', async () => {
  const kv = `events/acara-a/telepon-pesan-suara/2027-09-11/aaaaaaaa-bbbb-4ccc-8ddd-00000000009`
  const catat = (n, mime, ext) => one(null, `select register_audio('acara-a', $1, $2, $3, $4, 20, $5, null, null, now() - make_interval(hours => $6))`,
    [code, `11111111-2222-4333-8444-5555555559${n}0`, `tokenVideoPenelepon${n}`, `${kv}${n}.${ext}`, mime, n])
  assert.equal(await catat(1, 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'), 'ready')
  assert.equal(await catat(2, 'video/webm;codecs=vp8,opus', 'webm'), 'ready')
  assert.match(await err(catat(3, 'video/quicktime', 'mp4')), /mime_check/)
  assert.match(await err(catat(4, 'text/html', 'mp4')), /mime_check/)
  assert.match(await err(catat(5, 'video/mp4', 'html')), /Lokasi file/)
  // Dipasang di database hidup (schema kenari) lewat dua file ini: uji pasang -> batal -> pasang.
  const sql = (p) => f(p).replaceAll('kenari.', 'public.')
  await db.exec(sql('../BATAL-video-penelepon.sql')); assert.match(await err(catat(6, 'video/mp4', 'mp4')), /mime_check/, 'setelah batal video ditolak lagi')
  await db.exec(sql('../video-penelepon.sql')); assert.equal(await catat(7, 'video/mp4', 'mp4'), 'ready')
})
