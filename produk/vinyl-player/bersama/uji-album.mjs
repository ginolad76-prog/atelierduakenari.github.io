// node produk/vinyl-player/bersama/uji-album.mjs
import assert from 'node:assert/strict';
import { normal, album, buat, ubah, buang, masukkan, keluarkan, susun, suka, setJenis, lupakan, penyimpan } from './album.js';
import { Antrean } from './antrean.js';
const lama = { jenis: { 'a.mp3': 'Pop' }, rak: [{ nama: 'Santai malam', lagu: ['a.mp3', 'b.mp3', 'a.mp3'] }, { nama: '' }, null] };
let m = normal(lama);
assert.deepEqual(m.rak, [{ id: 'n:Santai malam', nama: 'Santai malam', catatan: '', sampul: '', lagu: ['a.mp3', 'b.mp3'] }]); // rak lama selamat
assert.deepEqual(normal(null), { jenis: {}, suka: [], rak: [] });
const dua = (f) => { f(m); f(m); };
dua(buat('x1', 'Galau', 'hujan', ['c.mp3'])); assert.equal(m.rak.length, 2);
dua(masukkan('x1', ['a.mp3', 'b.mp3'])); assert.deepEqual(album(m, 'x1').lagu, ['c.mp3', 'a.mp3', 'b.mp3']);
album(m, 'x1').lagu.push('d.mp3'); // dari HP lain
dua(susun('x1', ['b.mp3', 'c.mp3', 'hilang.mp3', 'a.mp3'])); assert.deepEqual(album(m, 'x1').lagu, ['b.mp3', 'c.mp3', 'a.mp3', 'd.mp3']);
dua(keluarkan('x1', 'c.mp3')); assert.deepEqual(album(m, 'x1').lagu, ['b.mp3', 'a.mp3', 'd.mp3']);
dua(suka('a.mp3', true)); dua(suka('b.mp3', true)); assert.deepEqual(m.suka, ['b.mp3', 'a.mp3']); dua(suka('b.mp3', false)); assert.deepEqual(m.suka, ['a.mp3']);
dua(ubah('x1', { nama: 'Galau 2' })); assert.equal(album(m, 'x1').nama, 'Galau 2');
dua(setJenis('a.mp3', '')); assert.deepEqual(m.jenis, {});
dua(lupakan('a.mp3')); assert.ok(!JSON.stringify(m).includes('a.mp3'));
dua(buang('x1')); assert.equal(m.rak.length, 1);
masukkan('tidak-ada', ['z.mp3'])(m); assert.ok(!JSON.stringify(m).includes('z.mp3'));
assert.deepEqual(normal(JSON.parse(JSON.stringify(m))), m);

// Simpan: dua perangkat tidak saling menimpa; gagal baca tidak pernah menulis.
let cloud = normal({ rak: [{ id: 'a', nama: 'A', lagu: ['1'] }] }), layar = normal(null), putus = false, tulisan = 0, pesan = '';
const simpan = penyimpan({ baca: async () => { if (putus) throw new Error('putus'); return normal(structuredClone(cloud)); }, tulis: async (x) => { tulisan++; cloud = structuredClone(x); }, dapat: () => layar, pasang: (x) => { layar = x; }, galat: (e) => { pesan = e.message; } });
await Promise.all([simpan(buat('b', 'B')), simpan(masukkan('a', ['2'])), simpan(suka('1', true))]);
assert.deepEqual(cloud.rak.map((r) => [r.id, r.lagu]), [['a', ['1', '2']], ['b', []]]); assert.deepEqual(layar, cloud); assert.deepEqual(cloud.suka, ['1']);
putus = true; const n0 = tulisan; assert.equal(await simpan(buang('a')), false); assert.equal(tulisan, n0); assert.equal(pesan, 'putus'); assert.equal(cloud.rak.length, 2);

// Antrean
const id = (q) => q.berikutnya().map((x) => x.id).join('');
let q = new Antrean(); q.mulai(['a', 'b', 'c', 'd'], 'b'); assert.equal(id(q), 'cda');
q.tambah(['x']); q.tambah(['y'], true); assert.equal(id(q), 'yxcda');
assert.equal(q.lanjut(), 'y'); assert.equal(q.lanjut(), 'x'); assert.equal(q.lanjut(), 'c'); assert.equal(q.mundur(), 'x'); assert.equal(q.mundur(), 'y'); assert.equal(q.mundur(), 'b'); assert.equal(q.lanjut(), 'c');
q.buang(0); assert.equal(id(q), 'ab'); assert.equal(q.lanjut(), 'a'); assert.equal(id(q), 'bc'); q.lupakan('b'); assert.equal(id(q), 'c'); assert.equal(q.lanjut(), 'c'); assert.equal(q.lanjut(), 'a');
q = new Antrean({ acak: true }); q.mulai([...'abcdefgh'], 'c');
for (let putaran = 0; putaran < 3; putaran++) { const janji = q.berikutnya()[0].id, lihat = new Set([q.kini]); if (putaran === 0) assert.equal(q.lanjut(), janji); for (let i = putaran ? 0 : 1; i < 7; i++) lihat.add(q.lanjut()); if (putaran === 0) assert.equal(lihat.size + 1, 8 + (lihat.has(janji) ? 1 : 0)); }
q = new Antrean(); q.mulai(['a'], 'a'); assert.equal(id(q), ''); assert.equal(q.lanjut(), 'a');
q = new Antrean(); assert.equal(q.lanjut(), null); assert.equal(q.mundur(), null);
q = new Antrean(); q.tambah(['z']); q.mulai(['a', 'b'], 'a'); assert.equal(q.lanjut(), 'z'); assert.equal(q.lanjut(), 'b');
console.log('LULUS uji-album');
