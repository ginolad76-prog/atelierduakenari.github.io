// Tes database Buku Tamu: schema Undangan Digital + guestbook.sql dijalankan di PGlite (Postgres lokal).
// Jalankan: npm install, lalu npm test (di folder ini).
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readFileSync } from 'node:fs'
import { test, before } from 'node:test'
import assert from 'node:assert/strict'

const f = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const O = '00000000-0000-0000-0000-0000000000a1', X = '00000000-0000-0000-0000-0000000000b2'
let db, key

async function as(uid, sql, params = []) {
  return db.transaction(async (tx) => {
    if (uid === null) await tx.exec('set local role anon')
    else await tx.exec(`set local role authenticated; select set_config('request.jwt.claim.sub', '${uid}', true)`)
    return (await tx.query(sql, params)).rows
  })
}
const err = async (p) => { try { await p } catch (e) { return String(e.message) } return 'NO_ERROR' }
const one = async (uid, sql, params) => Object.values((await as(uid, sql, params))[0])[0]
const feed = (since = null) => one(null, 'select gb_tv_feed($1, $2)', ['acara-a', since])
const wish = (name, text, anon = false, slug = 'acara-a') => as(null, 'select submit_wish($1, null, $2, $3, $4, null)', [slug, name, text, anon])

before(async () => {
  db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(f('./shim.sql'))
  await db.exec(f('../../../undangan-digital/supabase/schema.sql'))
  await db.exec(f('../../../undangan-digital/supabase/pintu.sql'))
  await db.exec(f('../../../bersama/supabase/perangkat.sql'))
  await db.exec(f('../guestbook.sql'))
  await db.query(`insert into auth.users(id, email) values ($1, 'o@x.test'), ($2, 'x@x.test')`, [O, X])
  await db.query('insert into pemilik(user_id) values ($1) on conflict do nothing', [X])   // akun pertama otomatis pemilik; X juga pemilik (acara lain)
  const pk = '{"paket":{"buku-tamu-digital":{"pilihan":"polaroid","tambahan":["kapsul","checkin"]}}}'
  await as(O, `insert into events(slug, style, status, config) values ('acara-a', 'pixel', 'live', $1), ('acara-draft', 'pixel', 'draft', $1), ('acara-tanpa-paket', 'pixel', 'live', '{}')`, [pk])
  await as(X, `insert into events(slug, style, status, config) values ('acara-b', 'pixel', 'live', $1)`, [pk])
})

test('tamu (anon) tidak bisa membaca tabel langsung', async () => {
  for (const t of ['wishes', 'guestbook_keys', 'guestbook_moderation', 'guestbook_entries', 'time_capsule'])
    assert.match(await err(as(null, `select * from ${t}`)), /permission denied/, t)
})

test('ucapan dari HP masuk ke TV; nama disembunyikan bila tamu memilih', async () => {
  await wish('Tante Rina', 'Selamat menempuh hidup baru!')
  await wish('Om Budi', 'Bahagia selalu.', true)
  const d = await feed()
  assert.equal(d.items.length, 2)
  assert.equal(d.items[0].name, 'Tante Rina')
  assert.equal(d.items[1].name, null)
  assert.equal((await feed(d.now)).items.length, 0, 'since: tidak mengulang ucapan lama')
})

test('acara draft / slug salah tidak tampil di TV', async () => {
  assert.equal(await one(null, 'select gb_tv_feed($1, null)', ['acara-draft']), null)
  assert.equal(await one(null, 'select gb_tv_feed($1, null)', ['tidak-ada']), null)
})

test('kode moderasi: hanya pemilik acara yang bisa membuat, hash tidak terbaca', async () => {
  assert.match(await err(as(X, `select guestbook_new_key('acara-a')`)), /tidak ditemukan/)
  assert.match(await err(as(null, `select guestbook_new_key('acara-a')`)), /permission denied/)
  key = await one(O, `select guestbook_new_key('acara-a')`)
  assert.match(key, /^[a-z0-9]{10}$/)
  assert.equal((await as(O, 'select * from guestbook_keys')).length, 0)
})

test('kode salah ditolak; kode benar melihat semua ucapan', async () => {
  assert.match(await err(as(null, 'select gb_mod_list($1, $2)', ['acara-a', 'salahsalah'])), /Kode moderasi salah/)
  assert.match(await err(as(null, 'select gb_mod_list($1, $2)', ['acara-b', key])), /Kode moderasi salah/)
  const d = await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key.toUpperCase()])
  assert.equal(d.items.length, 2)
  assert.equal(d.approval, false)
})

test('sembunyikan ucapan: hilang dari TV dan id-nya dikirim agar TV menghapusnya', async () => {
  const { items } = await feed()
  await as(null, 'select gb_mod_set($1, $2, $3, $4)', ['acara-a', key, items[0].id, 'hide'])
  const d = await feed()
  assert.deepEqual(d.items.map((i) => i.id), [items[1].id])
  assert.deepEqual(d.hidden, [items[0].id])
  await as(null, 'select gb_mod_set($1, $2, $3, $4)', ['acara-a', key, items[0].id, 'show'])
  assert.equal((await feed()).items.length, 2)
})

test('kode acara A tidak bisa menyentuh ucapan acara B', async () => {
  await wish('Tamu B', 'Ucapan di acara lain', false, 'acara-b')
  const idB = (await one(null, 'select gb_tv_feed($1, null)', ['acara-b'])).items[0].id
  assert.match(await err(as(null, 'select gb_mod_set($1, $2, $3, $4)', ['acara-a', key, idB, 'hide'])), /tidak ditemukan/)
})

test('mode persetujuan: ucapan baru baru tampil setelah disetujui', async () => {
  await as(null, 'select gb_mod_approval($1, $2, true)', ['acara-a', key])
  assert.equal((await feed()).items.length, 0)
  const since = (await feed()).now
  await wish('Sepupu', 'Doa terbaik untuk kalian.')
  const list = (await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])).items
  const target = list.find((w) => w.name === 'Sepupu')
  assert.equal(target.approved, false)
  await as(null, 'select gb_mod_set($1, $2, $3, $4)', ['acara-a', key, target.id, 'approve'])
  const d = await feed(since)
  assert.deepEqual(d.items.map((i) => i.text), ['Doa terbaik untuk kalian.'])
  await as(null, 'select gb_mod_approval($1, $2, false)', ['acara-a', key])
})

test('buku tamu: semua ucapan yang tampil, urut waktu, tanpa yang disembunyikan', async () => {
  const { items } = await feed()
  await as(null, 'select gb_mod_set($1, $2, $3, $4)', ['acara-a', key, items[2].id, 'hide'])
  const b = await one(null, 'select gb_book($1, $2)', ['acara-a', key])
  assert.deepEqual(b.wishes.map((w) => w.name), ['Tante Rina', null])
  assert.equal(b.style, 'pixel')
  assert.match(await err(as(null, 'select gb_book($1, $2)', ['acara-a', 'bukankode'])), /Kode moderasi salah/)
})

test('kode lama tidak berlaku setelah kode baru dibuat', async () => {
  const old = key
  key = await one(O, `select guestbook_new_key('acara-a')`)
  assert.match(await err(as(null, 'select gb_mod_list($1, $2)', ['acara-a', old])), /Kode moderasi salah/)
})

// ---------- tahap 4 ----------
let dev
test('kode perangkat: hanya pemilik yang bisa membuat; tamu tidak bisa mengecek kode langsung', async () => {
  assert.match(await err(as(X, `select device_new('acara-a', 'Tablet polaroid')`)), /tidak ditemukan/)
  dev = await one(O, `select device_new('acara-a', 'Tablet polaroid')`)
  assert.match(dev, /^[a-z0-9]{8}$/)
  assert.match(await err(as(null, 'select device_event($1, $2)', ['acara-a', dev])), /permission denied/)
})

test('polaroid: perlu kode perangkat dan path file acara itu sendiri', async () => {
  const ok = 'events/acara-a/buku-tamu-digital/2027-02-14/abc123.jpg'
  assert.match(await err(as(null, 'select gb_entry_add($1, $2, $3, $4)', ['acara-a', 'salah123', 'Budi', ok])), /Kode perangkat salah/)
  assert.match(await err(as(null, 'select gb_entry_add($1, $2, $3, $4)', ['acara-a', dev, 'Budi', 'events/acara-b/buku-tamu-digital/2027-02-14/x.jpg'])), /File tidak valid/)
  assert.match(await err(as(null, 'select gb_entry_add($1, $2, $3, $4)', ['acara-a', dev, 'Budi', 'events/acara-a/buku-tamu-digital/../../x.jpg'])), /File tidak valid/)
  await as(null, 'select gb_entry_add($1, $2, $3, $4)', ['acara-a', dev, 'Budi', ok])
  const m = await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])
  assert.equal(m.entries.length, 1)
  await as(null, 'select gb_mod_set_entry($1, $2, $3, $4)', ['acara-a', key, m.entries[0].id, 'hide'])
  assert.equal((await one(null, 'select gb_book($1, $2)', ['acara-a', key])).entries.length, 0)
})

test('kapsul waktu: terkunci sampai ulang tahun pertama, hanya pemilik yang melihat jadwal kirim', async () => {
  await as(O, `update events set config = config || '{"date":"2027-02-14T10:00:00+08:00"}' where slug = 'acara-a'`)
  const d = await one(null, 'select gb_capsule_submit($1, $2, $3, null)', ['acara-a', 'Om Budi', 'Selamat ulang tahun pernikahan pertama!'])
  assert.equal(new Date(d).toISOString().slice(0, 10), '2028-02-14')
  let c = await one(null, 'select gb_capsule_open($1, $2)', ['acara-a', key])
  assert.equal(c.count, 1); assert.equal(c.items.length, 0, 'belum boleh dibuka')
  await db.query(`update time_capsule set kirim_pada = current_date`)
  c = await one(null, 'select gb_capsule_open($1, $2)', ['acara-a', key])
  assert.equal(c.items[0].text, 'Selamat ulang tahun pernikahan pertama!')
  assert.equal((await as(O, 'select * from gb_capsules_due(0)')).length, 1)
  assert.equal((await as(X, 'select * from gb_capsules_due(0)')).length, 0)
  assert.match(await err(as(null, 'select * from gb_capsules_due(0)')), /permission denied/)
  assert.equal(await one(O, `select gb_capsule_mark_sent('acara-a')`), 1)
  assert.equal((await as(O, 'select * from gb_capsules_due(0)')).length, 0)
})

test('check-in: kode tamu undangan -> nama muncul sekali di TV', async () => {
  const ev = (await db.query(`select id from events where slug = 'acara-a'`)).rows[0].id
  await db.query(`insert into guests(event_id, code, name) values ($1, 'k7x2', 'Ibu Sari & Keluarga')`, [ev])
  const since = (await feed()).now
  assert.match(await err(as(null, 'select gb_checkin($1, $2, $3)', ['acara-a', dev, 'zzzz'])), /tidak ditemukan/)
  assert.deepEqual(await one(null, 'select gb_checkin($1, $2, $3)', ['acara-a', dev, 'K7X2']), { name: 'Ibu Sari & Keluarga', first: true })
  assert.equal((await one(null, 'select gb_checkin($1, $2, $3)', ['acara-a', dev, 'k7x2'])).first, false)
  assert.deepEqual((await feed(since)).arrivals.map((a) => a.name), ['Ibu Sari & Keluarga'])
})

test('check-in lewat nama: perlu kode perangkat, hasil terbatas', async () => {
  assert.match(await err(as(null, 'select * from gb_guest_search($1, $2, $3)', ['acara-a', 'salah123', 'sari'])), /Kode perangkat salah/)
  const r = await as(null, 'select * from gb_guest_search($1, $2, $3)', ['acara-a', dev, 'SARI'])
  assert.deepEqual(r, [{ code: 'k7x2', name: 'Ibu Sari & Keluarga', checked_in: true }])
  assert.equal((await as(null, 'select * from gb_guest_search($1, $2, $3)', ['acara-a', dev, '%'])).length, 0)
})

test('paket: tanpa paket Buku Tamu, TV & fitur tambahan tidak jalan; paket "tv" tidak bisa polaroid', async () => {
  assert.equal(await one(null, 'select gb_tv_feed($1, null)', ['acara-tanpa-paket']), null)
  assert.match(await err(as(null, 'select gb_capsule_submit($1, $2, $3, null)', ['acara-tanpa-paket', 'Budi', 'Halo dari masa lalu'])), /Tidak termasuk paket/)
  await as(O, `update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"tv","tambahan":[]}}}' where slug = 'acara-a'`)
  assert.match(await err(as(null, 'select gb_entry_add($1, $2, $3, $4)', ['acara-a', dev, 'Budi', 'events/acara-a/buku-tamu-digital/2027-02-14/b.jpg'])), /Tidak termasuk paket/)
  assert.match(await err(as(null, 'select gb_checkin($1, $2, $3)', ['acara-a', dev, 'k7x2'])), /Tidak termasuk paket/)
  assert.ok(await one(null, 'select gb_tv_feed($1, null)', ['acara-a']), 'paket tv: layar TV tetap jalan')
})

// ---------- FITUR-200 ----------
test('sorotan, kata kasar ditahan, log moderasi', async () => {
  await as(O, `update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"polaroid","tambahan":["kapsul","checkin"]}}}' where slug = 'acara-a'`)
  await wish('Iseng', 'dasar bangsat kalian')
  let d = await feed()
  assert.ok(!d.items.some((i) => /bangsat/.test(i.text)), 'kata kasar tidak langsung tampil')
  const m = await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])
  const kasar = m.items.find((i) => /bangsat/.test(i.text)), baik = m.items.find((i) => i.name === 'Tante Rina')
  assert.equal(kasar.kasar, true)
  assert.equal((await db.query('select gb_kasar($1) as k', ['Asuransi keluarga'])).rows[0].k, false, 'kata yang mengandung "asu" tidak ikut tersaring')
  await as(null, 'select gb_mod_set($1, $2, $3, $4)', ['acara-a', key, baik.id, 'star'])
  d = await feed()
  assert.equal(d.items.find((i) => i.id === baik.id).star, true)
  assert.equal(typeof d.hadir, 'number')
  const log = (await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])).log
  assert.equal(log[0].action, 'star'); assert.match(log[0].target, /Tante Rina/)
  assert.match(await err(as(null, 'select * from guestbook_log')), /permission denied/)
})

test('permintaan hapus dari tamu: masuk ke moderasi, ditandai selesai', async () => {
  await as(null, 'select gb_delete_request($1, $2, $3, $4, null)', ['acara-a', 'Budi', 'polaroid', 'Tolong hapus foto saya'])
  await as(null, 'select gb_delete_request($1, $2, $3, $4, $5)', ['acara-a', 'Bot', 'semua', null, 'http://spam'])
  assert.match(await err(as(null, 'select gb_delete_request($1, $2, $3, $4, null)', ['acara-a', 'Budi', 'rahasia', null])), /check|violates/)
  let r = (await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])).requests
  assert.deepEqual(r.map((x) => x.name), ['Budi'])
  await as(null, 'select gb_mod_request_done($1, $2, $3)', ['acara-a', key, r[0].id])
  r = (await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])).requests
  assert.equal(r.length, 0)
})

test('buku: daftar pesan suara kosong bila tabel telepon belum ada', async () => {
  const b = await one(null, 'select gb_book($1, $2)', ['acara-a', key])
  assert.deepEqual(b.voices, [])
  assert.ok(b.wishes.some((w) => w.star))
})

test('176: gambar tamu hanya dari tablet berkode perangkat, jenisnya tercatat', async () => {
  await as(O, `update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"polaroid","tambahan":["kapsul","checkin"]}}}' where slug = 'acara-a'`)
  const k = 'events/acara-a/buku-tamu-digital/2027-02-14/gambar-1.png'
  assert.match(await err(as(null, 'select gb_entry_add($1, $2, $3, $4, $5)', ['acara-a', null, 'Ani', k, 'gambar'])), /Kode perangkat salah/)
  assert.match(await err(as(null, 'select gb_entry_add($1, $2, $3, $4, $5)', ['acara-a', dev, 'Ani', k, 'video'])), /Jenis tidak valid/)
  await as(null, 'select gb_entry_add($1, $2, $3, $4, $5)', ['acara-a', dev, 'Ani', k, 'gambar'])
  const m = await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])
  assert.ok(m.entries.some((e) => e.kind === 'gambar' && e.name === 'Ani'))
})

test('meja penerima tamu: check-in undangan & tanpa undangan, hadiah pribadi, rekap pengantin', async () => {
  const id = () => crypto.randomUUID()
  const catat = (a) => one(null, 'select gb_meja_catat($1,$2,$3,$4,$5,$6,$7)', ['acara-a', dev, a.id ?? null, a.code ?? null, a.nama ?? null, a.asal ?? null, a.pax ?? 1])
  const hadiah = (a) => one(null, 'select gb_meja_hadiah($1,$2,$3,$4,$5,$6,$7,$8)', ['acara-a', dev, a.id, a.checkin, a.jenis, a.r2 ?? null, a.catatan ?? null, a.nominal ?? null])
  assert.match(await err(catat({ id: id(), nama: 'Budi' })), /Tidak termasuk paket/)
  await as(O, `update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"meja-tamu"}}}' where slug = 'acara-a'`)
  const ev = await one(O, `select id from events where slug = 'acara-a'`)
  await as(O, `insert into guests(event_id, code, name) values ($1, 'mj01', 'Keluarga Rahman') on conflict do nothing`, [ev])
  assert.match(await err(one(null, 'select gb_meja_catat($1,$2,$3,null,$4,null,1)', ['acara-a', 'salahsalah', id(), 'Budi'])), /Kode perangkat salah/)

  const cid = id()
  const a = await catat({ id: cid, code: 'MJ01', pax: 4 })
  assert.equal(a.name, 'Keluarga Rahman'); assert.equal(a.first, true)
  const ulang = await catat({ id: id(), code: 'mj01', pax: 5 })
  assert.equal(ulang.id, a.id, 'tamu undangan tidak dobel'); assert.equal(ulang.first, false)
  assert.equal((await (await one(null, 'select array_agg(code) from gb_guest_search($1,$2,$3)', ['acara-a', dev, 'rahm']))).length, 1)

  const wid = id()
  const w = await catat({ id: wid, nama: 'Pak Joko', asal: 'kantor', pax: 2 })
  assert.equal(w.id, wid)
  assert.equal((await catat({ id: wid, nama: 'Pak Joko', asal: 'kantor', pax: 3 })).first, false, 'kirim ulang antrean')
  assert.match(await err(catat({ id: id(), nama: 'X', asal: 'musuh' })), /Asal tidak valid/)

  const g1 = id()
  await hadiah({ id: g1, checkin: a.id, jenis: 'amplop', catatan: 'amplop putih', nominal: 500000, r2: 'events/acara-a/buku-tamu-digital/2027-02-14/hadiah-1.jpg' })
  await hadiah({ id: g1, checkin: a.id, jenis: 'amplop' })   // kirim ulang: tidak dobel
  await hadiah({ id: id(), checkin: wid, jenis: 'kado', catatan: 'kotak biru' })
  assert.match(await err(hadiah({ id: id(), checkin: a.id, jenis: 'emas' })), /Jenis tidak valid/)
  assert.match(await err(hadiah({ id: id(), checkin: a.id, jenis: 'kado', r2: 'events/acara-b/buku-tamu-digital/2027-02-14/x.jpg' })), /File tidak valid/)
  assert.match(await err(hadiah({ id: id(), checkin: id(), jenis: 'kado' })), /Tamu tidak ditemukan/)

  // pribadi: tamu tidak bisa membaca, pemilik lain tidak melihat, pemilik acara melihat
  assert.match(await err(as(null, 'select * from guestbook_gifts')), /permission denied/)
  assert.equal((await as(X, 'select * from guestbook_gifts')).length, 0)
  assert.equal((await as(O, 'select * from guestbook_gifts')).length, 2)

  assert.match(await err(one(null, 'select gb_meja_rekap($1,$2)', ['acara-a', 'salahsalah'])), /Kode moderasi salah/)
  let r = await one(null, 'select gb_meja_rekap($1,$2)', ['acara-a', key])
  const rahman = r.tamu.find((t) => t.nama === 'Keluarga Rahman'), joko = r.tamu.find((t) => t.nama === 'Pak Joko')
  assert.equal(rahman.pax, 5); assert.equal(rahman.undangan, true); assert.equal(rahman.perangkat, 'Tablet polaroid')
  assert.equal(rahman.hadiah.length, 1); assert.equal(rahman.hadiah[0].nominal, null, 'nominal tidak disimpan tanpa izin klien')
  assert.equal(joko.asal, 'kantor'); assert.equal(joko.pax, 3); assert.equal(joko.hadiah[0].jenis, 'kado')

  await as(O, `update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook','{}') || '{"catat_nominal":true}') where slug = 'acara-a'`)
  await hadiah({ id: id(), checkin: wid, jenis: 'amplop', nominal: 250000 })
  r = await one(null, 'select gb_meja_rekap($1,$2)', ['acara-a', key])
  assert.equal(r.catat_nominal, true)
  assert.equal(r.tamu.find((t) => t.nama === 'Pak Joko').hadiah[1].nominal, 250000)
})

test('meja-tamu = superset tv: formulir, TV, moderasi, buku jalan; polaroid tetap terpisah; tambahan dari tambahan', async () => {
  await as(O, `update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"meja-tamu","tambahan":["kapsul","cetak-buku","checkin"]}}}' where slug = 'acara-a'`)
  await wish('Tamu Meja', 'Selamat dari meja depan')
  assert.ok((await feed()).items.some((i) => i.name === 'Tamu Meja'), 'TV jalan')
  assert.ok((await one(null, 'select gb_mod_list($1, $2)', ['acara-a', key])).items.length > 0, 'moderasi jalan')
  assert.ok((await one(null, 'select gb_book($1, $2)', ['acara-a', key])).wishes.length > 0, 'buku jalan')
  assert.equal((await as(null, 'select * from gb_guest_search($1, $2, $3)', ['acara-a', dev, 'rahm'])).length, 1, 'cari nama')
  await as(null, 'select gb_capsule_submit($1, $2, $3, null)', ['acara-a', 'Budi', 'Halo setahun lagi'])
  assert.match(await err(as(null, 'select gb_entry_add($1, $2, $3, $4, $5)', ['acara-a', dev, 'Ani', 'events/acara-a/buku-tamu-digital/2027-02-14/p.jpg', 'polaroid'])), /Tidak termasuk paket/)
})

test('serah terima: kode moderasi mendapat alamat kenangan hanya bila sudah siap', async () => {
  assert.equal(await one(null, 'select gb_serah($1,$2)', ['acara-a', key]), null, 'tabel serah terima belum ada')
  assert.match(await err(one(null, 'select gb_serah($1,$2)', ['acara-a', 'salahsalah'])), /Kode moderasi salah/)
  await db.exec(`create table public.deliveries (event_id uuid unique, token text, status text); revoke all on public.deliveries from anon, authenticated`)
  await db.query(`insert into deliveries values ((select id from events where slug = 'acara-a'), 'tok123', 'preparing')`)
  assert.equal(await one(null, 'select gb_serah($1,$2)', ['acara-a', key]), null, 'belum siap')
  await db.query(`update deliveries set status = 'ready'`)
  assert.equal(await one(null, 'select gb_serah($1,$2)', ['acara-a', key]), 'tok123')
  assert.match(await err(as(null, 'select token from deliveries')), /permission denied/, 'tamu tidak bisa membaca token langsung')
  await db.exec('drop table public.deliveries')
})

test('penerima tamu banyak pos: pos dari label, nomor hadiah A-, mode Private, pihak, rekap', async () => {
  const id = () => crypto.randomUUID()
  await as(O, `update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"meja-tamu"}}}' where slug = 'acara-a'`)
  const posA = await one(O, `select device_new('acara-a', 'Pos A')`), posB = await one(O, `select device_new('acara-a', 'Pos B2')`)
  const info = (d) => one(null, 'select gb_meja_info($1,$2)', ['acara-a', d])
  const catat = (d, a) => one(null, 'select gb_meja_catat($1,$2,$3,$4,$5,$6,$7,$8,$9)', ['acara-a', d, a.id ?? id(), a.code ?? null, a.nama ?? null, null, a.pax ?? 1, a.pihak ?? null, a.izin ?? false])
  const hadiah = (d, checkin, nomor, hid = id()) => one(null, 'select gb_meja_hadiah($1,$2,$3,$4,$5,null,null,null,$6)', ['acara-a', d, hid, checkin, 'amplop', nomor])

  let i = await info(posA)
  assert.equal(i.pos, 'A'); assert.equal(i.mode, 'santai'); assert.equal(i.nomor, 0)
  assert.equal((await info(posB)).pos, 'B2', 'dua HP di satu pos: B2')
  assert.equal((await info(dev)).pos, null, 'perangkat tanpa label pos tetap jalan')

  // nomor hadiah: awalan pos wajib, kembar ditolak, kirim ulang (id sama) aman
  const t1 = await catat(posA, { nama: 'Pak Andi', pihak: 'pria' })
  const h1 = id()
  await hadiah(posA, t1.id, 'a-1', h1)
  await hadiah(posA, t1.id, 'A-1', h1)
  assert.match(await err(hadiah(posA, t1.id, 'A-1')), /sudah dipakai/)
  assert.match(await err(hadiah(posA, t1.id, 'B2-5')), /Nomor hadiah tidak valid/, 'pos A tidak boleh memakai awalan pos lain')
  assert.match(await err(hadiah(posA, t1.id, 'A-x')), /Nomor hadiah tidak valid/)
  assert.equal((await info(posA)).nomor, 1, 'saran nomor berikutnya dari server')
  assert.match(await err(catat(posA, { nama: 'X', pihak: 'tetangga' })), /Pihak tidak valid/)

  // tamu undangan yang sudah masuk lewat pos lain: dikabarkan
  const ev = await one(O, `select id from events where slug = 'acara-a'`)
  await as(O, `insert into guests(event_id, code, name) values ($1, 'pos01', 'Ibu Wati') on conflict do nothing`, [ev])
  await catat(posB, { code: 'pos01', pihak: 'wanita' })
  const lagi = await catat(posA, { code: 'pos01' })
  assert.equal(lagi.first, false); assert.equal(lagi.pos_awal, 'B2'); assert.ok(lagi.at_awal)

  // mode Private: tanpa undangan ditolak kecuali diizinkan tuan rumah; tamu undangan tetap bisa
  await as(O, `update events set config = jsonb_set(config, '{guestbook}', coalesce(config->'guestbook','{}') || '{"mode_tamu":"private"}') where slug = 'acara-a'`)
  assert.equal((await info(posA)).mode, 'private')
  assert.match(await err(catat(posA, { nama: 'Orang Asing' })), /Tidak ada di daftar/)
  const izin = await catat(posA, { nama: 'Sepupu Jauh', izin: true })
  assert.equal(izin.first, true)
  assert.equal((await catat(posA, { code: 'pos01' })).first, false)

  // rekap pengantin: pos, pihak, izin, nomor; pengantin bisa ganti mode dengan kode moderasi
  const r = await one(null, 'select gb_meja_rekap($1,$2)', ['acara-a', key])
  assert.equal(r.mode, 'private')
  const andi = r.tamu.find((t) => t.nama === 'Pak Andi'), sepupu = r.tamu.find((t) => t.nama === 'Sepupu Jauh')
  assert.equal(andi.pos, 'A'); assert.equal(andi.pihak, 'pria'); assert.equal(andi.hadiah[0].nomor, 'A-1')
  assert.equal(sepupu.izin, true)
  assert.match(await err(one(null, 'select gb_mod_mode_tamu($1,$2,$3)', ['acara-a', 'salahsalah', 'santai'])), /Kode moderasi salah/)
  assert.equal(await one(null, 'select gb_mod_mode_tamu($1,$2,$3)', ['acara-a', key, 'santai']), 'santai')
  assert.equal((await info(posA)).mode, 'santai')
})

test('pengaman lengkap pos: QR hanya untuk daftar HP, persetujuan pemilik, batas waktu, cabut, catatan akses, hapus otomatis', async () => {
  const id = () => crypto.randomUUID()
  const hp1 = 'a'.repeat(32), hp2 = 'b'.repeat(32), hpLuar = 'c'.repeat(32)
  const hari = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10)
  const setTanggal = (d) => as(O, `update events set config = jsonb_set(config, '{date}', to_jsonb($1::text)) where slug = 'acara-a'`, [hari(d)])
  await as(O, `update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"meja-tamu"}}}' where slug = 'acara-a'`)
  await setTanggal(0)
  const qr = await one(O, `select device_new('acara-a', 'Pos C', 'buku-tamu-pos')`)
  const daftar = (hp, nama = 'Rani') => one(null, 'select gb_hp_daftar($1,$2,$3,$4)', ['acara-a', qr, hp, nama])
  const info = (hp) => one(null, 'select gb_meja_info($1,$2,$3)', ['acara-a', qr, hp])
  const cari = (hp) => as(null, 'select * from gb_guest_search($1,$2,$3,$4)', ['acara-a', qr, 'a', hp])
  const catat = (hp, nama) => one(null, 'select gb_meja_catat($1,$2,$3,null,$4,null,1,null,false,$5)', ['acara-a', qr, id(), nama, hp])

  // QR pos sendiri bukan kunci: tanpa HP terdaftar tidak bisa apa-apa
  assert.match(await err(info(null)), /HP belum terdaftar/)
  assert.match(await err(cari(null)), /HP belum terdaftar/)
  assert.match(await err(one(null, 'select gb_meja_catat($1,$2,$3,null,$4,null,1)', ['acara-a', qr, id(), 'Penyusup'])), /HP belum terdaftar/)

  // HP kru mendaftar -> menunggu; belum disetujui tidak bisa membaca/mencatat
  assert.equal(await daftar(hp1, 'Rani'), 'menunggu')
  assert.match(await err(info(hp1)), /menunggu persetujuan/)
  assert.match(await err(cari(hp1)), /menunggu persetujuan/)
  // pemilik menyetujui satu ketuk; orang lain (bukan pemilik acara) tidak bisa
  const daftarHp = await one(O, `select gb_hp_list('acara-a')`)
  const rani = daftarHp.hp.find((h) => h.nama === 'Rani')
  assert.equal(rani.pos, 'C'); assert.equal(rani.status, 'menunggu')
  assert.match(await err(one(X, 'select gb_hp_atur($1,$2)', [rani.id, 'disetujui'])), /tidak ditemukan/)
  assert.match(await err(one(null, 'select gb_hp_atur($1,$2)', [rani.id, 'disetujui'])), /permission denied|tidak ditemukan/)
  assert.equal(await one(O, 'select gb_hp_atur($1,$2)', [rani.id, 'disetujui']), 'disetujui')
  assert.equal((await info(hp1)).pos, 'C')
  const t = await catat(hp1, 'Tamu Pos C')
  assert.ok(t.id)

  // HP kedua dengan QR yang sama (mis. diteruskan ke orang luar) tetap tertahan sampai disetujui
  assert.equal(await daftar(hpLuar, 'Orang Luar'), 'menunggu')
  assert.match(await err(catat(hpLuar, 'Palsu')), /menunggu persetujuan/)
  assert.match(await err(cari(hpLuar)), /menunggu persetujuan/)
  // kunci HP salah format ditolak
  assert.match(await err(daftar('xyz', 'A')), /HP tidak valid/)

  // pencarian dibatasi per HP
  for (let i = 0; i < 30; i++) await cari(hp1)
  assert.match(await err(cari(hp1)), /Terlalu banyak pencarian/)

  // pencabutan langsung berlaku
  assert.equal(await one(O, 'select gb_hp_atur($1,$2)', [rani.id, 'dicabut']), 'dicabut')
  assert.match(await err(info(hp1)), /dicabut/)
  // QR pos tidak bisa dipakai untuk unggah foto lewat kode perangkat biasa
  assert.equal((await db.query(`select public.device_event('acara-a', $1, 'buku-tamu-digital') as e`, [qr])).rows[0].e, null)
  assert.equal((await db.query(`select public.gb_hp_boleh('acara-a', $1, $2) as b`, [qr, hp1])).rows[0].b, false, 'HP dicabut tidak boleh unggah')

  // batas waktu: sebelum H-1 12.00 dan sesudah H+1 06.00 WITA QR pos mati, juga untuk HP yang sudah disetujui
  await one(O, 'select gb_hp_atur($1,$2)', [rani.id, 'disetujui'])
  assert.equal((await db.query(`select public.gb_hp_boleh('acara-a', $1, $2) as b`, [qr, hp1])).rows[0].b, true)
  await setTanggal(-3)
  assert.match(await err(info(hp1)), /Di luar waktu acara/)
  assert.match(await err(daftar(hp2, 'Telat')), /Di luar waktu acara/)
  await setTanggal(5)
  assert.match(await err(info(hp1)), /Di luar waktu acara/)
  await setTanggal(0)

  // catatan akses: pemilik melihat siapa melakukan apa
  const log = (await one(O, `select gb_hp_list('acara-a')`)).log
  assert.ok(log.some((l) => l.aksi === 'catat' && l.nama === 'Rani'))
  assert.ok(log.some((l) => l.aksi === 'setujui'))

  // hapus otomatis: klien memilih 30/60/90 hari; lewat batas -> data meja, HP, catatan, foto (antre R2) terhapus
  assert.match(await err(one(null, 'select gb_mod_hapus_hari($1,$2,$3)', ['acara-a', key, 7])), /Pilihan tidak valid/)
  assert.equal(await one(null, 'select gb_mod_hapus_hari($1,$2,$3)', ['acara-a', key, 30]), 30)
  const cid = (await db.query(`select id from guestbook_checkins where nama = 'Tamu Pos C'`)).rows[0].id
  await db.query(`insert into guestbook_gifts(id, event_id, checkin_id, jenis, r2_key) values ($1, (select id from events where slug='acara-a'), $2, 'kado', 'events/acara-a/buku-tamu-digital/2027-02-14/foto1.jpg')`, [id(), cid])
  assert.equal(await one(O, 'select gb_bersihkan()'), 0, 'belum lewat batas: tidak ada yang dihapus')
  await setTanggal(-31)
  assert.ok(await one(O, 'select gb_bersihkan()') > 0)
  assert.equal((await db.query(`select count(*)::int n from guestbook_checkins where event_id = (select id from events where slug='acara-a')`)).rows[0].n, 0)
  assert.equal((await db.query(`select count(*)::int n from gb_hp`)).rows[0].n, 0)
  assert.equal((await db.query(`select count(*)::int n from gb_log where event_id = (select id from events where slug='acara-a')`)).rows[0].n, 0)
  const antre = await one(O, 'select gb_hapus_r2_ambil()')
  assert.ok(antre.includes('events/acara-a/buku-tamu-digital/2027-02-14/foto1.jpg'), 'foto hadiah ikut diantre untuk dihapus dari R2')
  assert.deepEqual(await one(X, 'select gb_hapus_r2_ambil()'), [], 'pemilik lain tidak melihat antrean foto acara ini')
  await one(O, 'select gb_hapus_r2_selesai($1)', [antre])
  assert.deepEqual(await one(O, 'select gb_hapus_r2_ambil()'), [])
  assert.match(await err(as(null, 'select * from gb_hp')), /permission denied/)
  assert.match(await err(as(null, 'select * from gb_log')), /permission denied/)
  await setTanggal(0)
})

test('KEAMANAN: undangan terkunci, layar TV tanpa kode perangkat tidak membocorkan ucapan, nama tamu, atau jumlah hadir', async () => {
  const lain = await one(X, `select device_new('acara-b', 'Layar TV')`), tv = await one(O, `select device_new('acara-a', 'Layar TV')`)
  const baca = (d) => one(null, 'select gb_tv_feed($1, null, $2)', ['acara-a', d])
  const terbuka = await feed()
  assert.ok(terbuka.items.length > 0 && !terbuka.kunci, 'acara biasa: TV tetap jalan tanpa kode')
  const idA = (await db.query(`select id from events where slug = 'acara-a'`)).rows[0].id
  const cek = async () => {
    for (const d of [null, '', 'salahsalah', lain]) {
      const k = await baca(d)
      assert.deepEqual([k.kunci, k.items, k.hidden, k.arrivals, k.hadir], [true, [], [], [], 0], `kode ${d}`)
    }
    assert.equal((await feed()).items.length, 0, 'panggilan lama tanpa parameter kode juga kosong')
    assert.equal((await baca(tv)).items.length, terbuka.items.length, 'kode perangkat acara ini: ucapan tampil')
  }
  await db.query(`insert into undangan_atur(event_id, mode) values ($1, 'kunci')`, [idA]); await cek()
  await db.query('delete from undangan_atur where event_id = $1', [idA])
  await db.query(`update events set config = config || '{"pintu":{"aktif":true}}' where id = $1`, [idA]); await cek()
  await db.query(`update events set config = config - 'pintu' where id = $1`, [idA])
})

test('KEAMANAN: kapsul waktu punya batas total 3.000 per acara', async () => {
  const idA = (await db.query(`select id from events where slug = 'acara-a'`)).rows[0].id
  await db.query(`update events set config = config || '{"paket":{"buku-tamu-digital":{"pilihan":"tv","tambahan":["kapsul"]}}}' where id = $1`, [idA])
  await db.query(`insert into time_capsule(event_id, guest, pesan, kirim_pada, created_at) select $1, 'Isi ' || n, 'pesan', current_date, now() - interval '1 day' from generate_series(1, 3000) n`, [idA])
  assert.match(await err(as(null, 'select gb_capsule_submit($1, $2, $3, null)', ['acara-a', 'Tamu baru', 'Halo dari masa lalu'])), /sudah penuh/)
  await db.query(`delete from time_capsule where guest like 'Isi %'`)
  assert.ok(await one(null, 'select gb_capsule_submit($1, $2, $3, null)', ['acara-a', 'Tamu baru', 'Halo dari masa lalu']))
})
