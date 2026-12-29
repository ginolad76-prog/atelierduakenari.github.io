// Tes database Lagu Acara: schema Undangan + perangkat bersama + vinyl.sql di PGlite (Postgres lokal).
// Jalankan: node --test produk/vinyl-player/supabase/tes/uji.mjs   (memakai PGlite di produk/buku-tamu-digital/supabase/tes)
import { readFileSync } from 'node:fs'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { test, before } from 'node:test'
import assert from 'node:assert/strict'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const f = (p) => readFileSync(root + p, 'utf8')
const lib = root + 'produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist/'
const { PGlite } = await import(pathToFileURL(lib + 'index.js').href)
const { pgcrypto } = await import(pathToFileURL(lib + 'contrib/pgcrypto.js').href)

const O = '00000000-0000-0000-0000-0000000000a1', X = '00000000-0000-0000-0000-0000000000b2'
let db, code, codeLain, kunci
async function as(uid, sql, params = []) {
  return db.transaction(async (tx) => {
    if (uid === null) await tx.exec('set local role anon')
    else if (uid === 'service') await tx.exec('set local role service_role')
    else await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true)`)
    return (await tx.query(sql, params)).rows
  })
}
const err = async (p) => { try { await p } catch (e) { return String(e.message) } return 'NO_ERROR' }
const one = async (uid, sql, params) => Object.values((await as(uid, sql, params))[0])[0]
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const key = (n, ext = 'mp3', slug = 'acara-a') => `events/${slug}/vinyl-player/2027-02-14/${uuid(n)}.${ext}`
const sha = (n) => String(n).repeat(64).slice(0, 64)
const tambah = (n, kelas = 'private_event', c = code, extra = {}) => one(null,
  'select vinyl_track_add($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
  ['acara-a', c, key(n), extra.cover ?? null, `Lagu ${n}`, 'Artis', 48000, 'audio/mpeg', 900000, sha(n), kelas, extra.attest ?? true])
const st = (host = false) => one(null, 'select vinyl_state($1,$2,$3)', ['acara-a', code, host])
const cmd = (c, payload = {}, ver = null, id = crypto.randomUUID()) => one(null, 'select vinyl_command($1,$2,$3,$4,$5,$6,$7)', ['acara-a', code, c, payload, ver, id, 'HP Rina'])
const host = (type, extra = {}) => one(null, 'select vinyl_host($1,$2,$3,$4,$5,$6,$7)', ['acara-a', code, type, extra.v ?? null, extra.track ?? null, extra.status ?? null, extra.pos ?? null])
const jeda = () => new Promise((r) => setTimeout(r, 300))

before(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(f('produk/buku-tamu-digital/supabase/tes/shim.sql'))
  await db.exec(f('produk/undangan-digital/supabase/schema.sql'))
  await db.exec(f('produk/bersama/supabase/perangkat.sql'))
  await db.exec(f('produk/vinyl-player/supabase/vinyl.sql'))
  await db.exec(f('produk/vinyl-player/supabase/vinyl.sql')) // aman dijalankan ulang
  await db.exec(`do $$ begin create role service_role; exception when duplicate_object then null; end $$; grant usage on schema public to service_role;`)
  await db.query(`insert into auth.users(id, email) values ($1, 'o@x.test'), ($2, 'x@x.test')`, [O, X])
  await as(O, `insert into events(slug, style, status, config) values
    ('acara-a', 'banjar', 'live', '{"names":["Siti","Fauzi"],"paket":{"vinyl-player":{}}}'),
    ('acara-tanpa', 'banjar', 'live', '{}')`)
  code = await one(O, `select device_new('acara-a', 'iPad pelaminan')`)
  codeLain = await one(O, `select device_new('acara-tanpa', 'iPad')`)
})

test('perangkat: kode benar diterima, paket wajib aktif', async () => {
  assert.equal(await one(null, 'select vinyl_device_ok($1,$2)', ['acara-a', code]), true)
  assert.equal(await one(null, 'select vinyl_device_ok($1,$2)', ['acara-a', 'salahsekali']), false)
  assert.equal(await one(null, 'select vinyl_device_ok($1,$2)', ['acara-tanpa', codeLain]), false, 'paket vinyl-player tidak dibeli')
})

test('tamu tidak bisa menyentuh tabel', async () => {
  for (const t of ['vinyl_tracks', 'vinyl_room_state', 'vinyl_commands_seen']) assert.match(await err(as(null, `select * from ${t}`)), /permission denied/)
  assert.match(await err(as(X, `select vinyl_listen_key_new('acara-a')`)), /tidak ditemukan/)
})

test('lagu: pernyataan wajib, alamat R2 diperiksa, duplikat, kuota', async () => {
  assert.match(await err(tambah(1, 'private_event', code, { attest: false })), /pernyataan/)
  assert.match(await err(one(null, 'select vinyl_track_add($1,$2,$3,null,$4,$5,$6,$7,$8,$9,$10,true)',
    ['acara-a', code, 'events/acara-lain/vinyl-player/2027-02-14/x.mp3', 'x', '', 48000, 'audio/mpeg', 9000, sha(9), 'private_event'])), /tidak sah/)
  const a = await tambah(1, 'original_artist_owned', code, { cover: key(101, 'webp') })
  await tambah(2, 'private_event'); await tambah(3, 'personal_private')
  assert.equal((await tambah(1)).duplikat, true)
  assert.equal(a.title, 'Lagu 1')
  assert.equal((await st()).playlist.length, 2, 'lagu pribadi tidak masuk daftar putar acara')
})

test('ruang: pemutar offline, perintah, versi, idempoten, laju, kunci', async () => {
  assert.match(await err(cmd('PLAY', {}, 0)), /offline/)
  let s = await st(true)
  const p = await cmd('PLAY', {}, s.state.version)
  assert.equal(p.state.status, 'playing'); assert.equal(p.state.updated_by, 'HP Rina')
  await jeda()
  const id = crypto.randomUUID()
  const a = await cmd('NEXT', {}, p.state.version, id)
  assert.match(await err(cmd('NEXT', {}, p.state.version)), /Barusan diubah/)
  await jeda()
  assert.equal((await cmd('NEXT', {}, p.state.version, id)).duplikat, true)
  assert.notEqual(a.state.track_id, p.state.track_id)
  assert.equal((await cmd('PAUSE')).state.status, 'paused')
  assert.match(await err(cmd('PLAY', {}, a.state.version + 1)), /Pelan-pelan/)
  await jeda()
  await as(O, `select vinyl_lock('acara-a', true)`)
  await jeda()
  assert.match(await err(cmd('PAUSE')), /dikunci/)
  assert.equal((await cmd('VOLUME', { volume: 40 })).state.volume, 40)
  await as(O, `select vinyl_lock('acara-a', false)`)
  const sebelum = await db.query(`select count(*)::int n from vinyl_commands_seen`)
  await db.query(`update vinyl_commands_seen set at = now() - interval '1 hour'`)
  await jeda(); await cmd('VOLUME', { volume: 50 })
  assert.equal((await db.query(`select count(*)::int n from vinyl_commands_seen`)).rows[0].n, 1, `baris lama dibersihkan (sebelumnya ${sebelum.rows[0].n})`)
})

test('pemutar: ack, lagu habis lanjut, resync', async () => {
  await jeda()
  let s = await st(true)
  await cmd('PLAY', { track_id: s.playlist[0].id }, s.state.version)
  s = await st(true)
  await host('ack', { v: s.state.version })
  assert.equal((await st()).state.acked_version, s.state.version)
  assert.equal((await host('ended', { track: uuid(999) })).state.track_id, s.state.track_id, 'laporan basi diabaikan')
  const lanjut = await host('ended', { track: s.state.track_id })
  assert.notEqual(lanjut.state.track_id, s.state.track_id); assert.equal(lanjut.state.status, 'playing')
  const r = await host('resync', { track: s.state.track_id, status: 'paused', pos: 12345 })
  assert.deepEqual([r.state.track_id, r.state.status, r.state.position_ms], [s.state.track_id, 'paused', 12345])
})

test('tamu: kunci dengar, lagu pribadi tersembunyi, r2-sign hanya file yang boleh', async () => {
  assert.equal(await one(null, `select vinyl_public('acara-a','belumada')`), null)
  kunci = await one(O, `select vinyl_listen_key_new('acara-a')`)
  const pub = await one(null, 'select vinyl_public($1,$2)', ['acara-a', kunci])
  assert.deepEqual(pub.tracks.map((t) => t.title).sort(), ['Lagu 1', 'Lagu 2'])
  assert.deepEqual(pub.event.names, ['Siti', 'Fauzi'])
  const lihat = (k, files) => one('service', 'select vinyl_boleh_lihat($1,$2,$3)', ['acara-a', k, files])
  assert.equal(await lihat(kunci, [key(1), key(101, 'webp'), key(2)]), true)
  assert.equal(await lihat(kunci, [key(3)]), false, 'lagu pribadi')
  assert.equal(await lihat(code, [key(2)]), true, 'pemutar acara')
  assert.equal(await lihat(code, [key(3)]), false, 'pemutar pun tidak boleh lagu pribadi')
  assert.equal(await lihat('salahsekali', [key(1)]), false)
  assert.match(await err(as(null, 'select vinyl_boleh_lihat($1,$2,$3)', ['acara-a', kunci, [key(1)]])), /permission denied/)
  // Sesudah acara: perintah ditolak, lagu tetap ada sebagai kenangan; setelah masa kenangan habis, kosong.
  await db.query(`update events set config = config || '{"vinyl":{"selesai":"2020-01-01T00:00:00Z"}}' where slug = 'acara-a'`)
  assert.match(await err(cmd('PAUSE')), /selesai/)
  assert.equal((await one(null, 'select vinyl_public($1,$2)', ['acara-a', kunci])).phase, 'keepsake')
  await db.query(`update events set config = config || '{"vinyl":{"selesai":"2020-01-01T00:00:00Z","kenangan_sampai":"2020-02-01T00:00:00Z"}}' where slug = 'acara-a'`)
  const habis = await one(null, 'select vinyl_public($1,$2)', ['acara-a', kunci])
  assert.equal(habis.tracks.length, 0)
  assert.equal(await lihat(kunci, [key(1)]), false)
})

test('pemilik: melihat dan mengubah lagu acaranya sendiri saja', async () => {
  assert.equal((await as(O, `select count(*)::int n from vinyl_tracks`))[0].n, 3)
  assert.equal((await as(X, `select count(*)::int n from vinyl_tracks`))[0].n, 0)
  await as(O, `update vinyl_tracks set guest_visible = false where title = 'Lagu 2'`)
  assert.equal((await as(X, `update vinyl_tracks set hidden = true returning id`)).length, 0)
  assert.match(await err(as(O, `update vinyl_tracks set r2_key = 'events/lain/x.mp3'`)), /permission denied/, 'alamat file tidak bisa diganti')
  assert.match(await err(as(O, `insert into vinyl_room_state(event_id) select id from events limit 1`)), /permission denied/)
})

// ---------- ganti-lagu.sql (menunggu izin pemilik) ----------
test('ganti file & sampul: hanya pemilik, isian lain tetap, bisa dikembalikan', async () => {
  await db.exec(f('produk/vinyl-player/supabase/ganti-lagu.sql')); await db.exec(f('produk/vinyl-player/supabase/ganti-lagu.sql'))
  const baris = async () => (await as(O, `select * from vinyl_tracks where title = 'Lagu 1'`))[0]
  const a = await baris(), ganti = (uid, r2, cover, n, setuju = true) => as(uid, 'select vinyl_ganti($1,$2,$3,$4,$5,$6,$7,$8)', [a.id, r2, cover, r2 && 60000, r2 && 'audio/mpeg', r2 && 700000, r2 && sha(n), setuju])
  assert.match(await err(ganti(null, key(81), null, 7)), /permission denied/, 'tamu')
  assert.match(await err(ganti(X, key(81), null, 7)), /tidak ditemukan/, 'akun lain')
  assert.match(await err(ganti(O, key(81), null, 7, false)), /pernyataan hak/)
  assert.match(await err(ganti(O, key(81, 'mp3', 'acara-tanpa'), null, 7)), /tidak sah/, 'file acara lain')
  assert.match(await err(ganti(O, key(81), null, 2)), /sudah dipakai lagu lain/)
  await ganti(O, key(81), null, 7); let b = await baris()
  assert.deepEqual([b.r2_key, b.duration_ms, b.title, b.artist, b.position, b.moment], [key(81), 60000, a.title, a.artist, a.position, a.moment])
  await as(O, 'select vinyl_ganti_batal($1)', [a.id]); b = await baris(); assert.deepEqual([b.r2_key, b.sha256, b.duration_ms], [a.r2_key, a.sha256, a.duration_ms])
  await ganti(O, null, key(82, 'jpg')); b = await baris(); assert.deepEqual([b.r2_key, b.cover_key], [a.r2_key, key(82, 'jpg')])
  assert.match(await err(as(X, 'select vinyl_ganti_batal($1)', [a.id])), /Tidak ada/)
})
test('sakelar tamu mati: daftar kosong dan file tertutup, pemutar acara tetap jalan', async () => {
  const atur = (v) => db.query(`update events set config = jsonb_set(config, '{vinyl}', $1) where slug = 'acara-a'`, [v]), baca = () => one(null, 'select vinyl_public($1,$2)', ['acara-a', kunci])
  await atur({}); const buka = await baca(), k = buka.tracks[0].r2_key; assert.equal(await one('service', 'select vinyl_boleh_lihat($1,$2,$3)', ['acara-a', kunci, [k]]), true)
  await atur({ tamu_tutup: true }); const t = await baca(); assert.equal(t.tracks.length, 0); assert.equal(t.now_playing, null); assert.equal(t.event.vinyl.tamu_tutup, true)
  assert.equal(await one('service', 'select vinyl_boleh_lihat($1,$2,$3)', ['acara-a', kunci, [k]]), false); assert.equal(await one('service', 'select vinyl_boleh_lihat($1,$2,$3)', ['acara-a', code, [k]]), true)
})
test('BATAL-ganti-lagu.sql mengembalikan seperti semula', async () => {
  await db.exec(f('produk/vinyl-player/supabase/BATAL-ganti-lagu.sql'))
  assert.equal((await as(O, 'select * from vinyl_tracks limit 1'))[0].sebelum, undefined); assert.ok((await one(null, 'select vinyl_public($1,$2)', ['acara-a', kunci])).tracks.length > 0)
})
