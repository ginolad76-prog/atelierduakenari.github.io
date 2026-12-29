// Server tiruan untuk menguji Cek Barang TANPA database asli: menyajikan berkas repo, mengganti config.js
// supaya menunjuk ke server ini, dan meniru fungsi cb_*, tabel cb_*, serta Storage di memori.
// Pakai: node produk/cek-barang/uji/server.mjs <kenari|koi> [port] [akar-repo]
// Data contoh di sini HANYA untuk uji (berlabel CONTOH) dan tidak pernah dikirim ke Supabase.
// POST /__offline {"on":true} memutus semua panggilan API (meniru sinyal hilang). GET /__data = isi database tiruan.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const mode = process.argv[2] || 'kenari';
const port = Number(process.argv[3]) || (mode === 'koi' ? 8812 : 8811);
const akar = process.argv[4] || fileURLToPath(new URL(mode === 'koi' ? '../../../../../DESIGNER TJAP DUA KOI BUAT POSTINGAN/CLAUDE/toko-teh-website/' : '../../../', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon' };
const KRU = 'contoh12', KRU_NAMA = 'Kru CONTOH';
let offline = false;

// ---------- data tiruan ----------
const now = () => new Date().toISOString();
const db = { tas: [], barang: [], jadwal: [], kru: [], cek: [], baris: [], riwayat: [], setelan: [{ id: '00000000-0000-4000-8000-000000000001', nyala: true, pesan: 'Cek Barang sedang tidak dipakai.' }], obj: new Map() };
const tas = (nama, tempat, isi, urut) => { const t = { id: randomUUID(), nama, tempat, urut, foto_patokan: null, arsip: false, dibuat: now() }; db.tas.push(t); isi.forEach(([n, j, c], i) => db.barang.push({ id: randomUUID(), tas_id: t.id, nama: n, jumlah: j, satuan: '', catatan: c || '', urut: i, arsip: false, dibuat: '2026-01-01T00:00:00Z' })); return t; };
const gambar = (judul, isi, warna) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#d9cdb4"/><rect x="14" y="14" width="372" height="272" rx="18" fill="${warna}"/>${isi.map((n, i) => `<g transform="translate(${30 + (i % 3) * 120} ${40 + Math.floor(i / 3) * 110})"><rect width="100" height="80" rx="10" fill="#fffdf8" opacity=".9"/><text x="50" y="46" font-family="sans-serif" font-size="13" text-anchor="middle" fill="#333">${n}</text></g>`).join('')}<text x="200" y="285" font-family="sans-serif" font-size="12" text-anchor="middle" fill="#fff">${judul}</text></svg>`);
if (mode === 'koi') {
  db.jadwal.push({ id: randomUUID(), nama: 'Buka karavan', harian: true, urut: 1, aktif: true }, { id: randomUUID(), nama: 'Tutup karavan', harian: true, urut: 2, aktif: true });
  const a = tas('CONTOH Kotak alat seduh', 'Rak bawah karavan', [['Teko', 2], ['Saringan teh', 3], ['Gelas takar', 2], ['Termos', 1, 'tutup biru']], 0);
  tas('CONTOH Laci kasir', 'Meja depan', [['Tablet kasir', 1], ['Printer struk', 1], ['Kabel cas', 2]], 1);
  tas('CONTOH Kotak lampu', 'Atap karavan', [['Lampu gantung', 6], ['Kabel roll', 1]], 2);
  a.foto_patokan = `patokan/${a.id}-1.jpg`; db.obj.set(a.foto_patokan, gambar('PATOKAN (CONTOH)', ['Teko', 'Teko', 'Saringan', 'Gelas takar', 'Termos', 'Saringan'], '#2f6b4f'));
} else {
  db.jadwal.push({ id: randomUUID(), nama: 'Sebelum berangkat', harian: false, urut: 1, aktif: true }, { id: randomUUID(), nama: 'Setelah pulang acara', harian: false, urut: 2, aktif: true });
  const a = tas('CONTOH Tas iPad 1', 'Lemari alat', [['iPad', 2], ['Charger iPad', 2], ['Tripod', 1, 'kaki hitam'], ['Ring light', 1]], 0);
  tas('CONTOH Kotak printer', 'Lemari alat', [['Printer foto', 1], ['Kertas foto (pak)', 3], ['Kabel daya', 1]], 1);
  tas('CONTOH Tas telepon', 'Rak atas', [['Telepon antik', 1], ['Kartu memori', 2]], 2);
  a.foto_patokan = `patokan/${a.id}-1.jpg`; db.obj.set(a.foto_patokan, gambar('PATOKAN (CONTOH)', ['iPad', 'iPad', 'Charger', 'Charger', 'Tripod', 'Ring light'], '#5E1C26'));
  db.kru.push({ id: randomUUID(), nama: KRU_NAMA, kode: KRU, aktif: true, dibuat: now() });
}
// satu cek kemarin dengan tripod rusak, supaya ringkasan punya isi
{
  const t = db.tas[0], cid = randomUUID(), f = `cek/contoh/${cid}-0.jpg`, fr = `cek/contoh/${cid}-1.jpg`;
  const isi = db.barang.filter((b) => b.tas_id === t.id);
  db.obj.set(f, gambar('FOTO CEK (CONTOH)', isi.flatMap((b) => Array(b.jumlah).fill(b.nama)).slice(0, 5), mode === 'koi' ? '#3f7d5f' : '#7a3340'));
  db.obj.set(fr, gambar('BAGIAN RUSAK (CONTOH)', [isi[2].nama], '#8a5a00'));
  db.cek.push({ id: cid, tas_id: t.id, jadwal_id: db.jadwal[0].id, jadwal_nama: db.jadwal[0].nama, oleh_nama: mode === 'koi' ? 'Karyawan CONTOH' : KRU_NAMA, foto: f, catatan: '', waktu: new Date(Date.now() - 3 * 3600e3).toISOString(), waktu_hp: new Date(Date.now() - 3 * 3600e3 - 60e3).toISOString() });
  isi.forEach((b, i) => db.baris.push({ cek_id: cid, barang_id: b.id, nama: b.nama, jumlah: b.jumlah, ada: i === 1 ? b.jumlah - 1 : b.jumlah, status: i === 2 ? 'rusak' : 'ada', catatan: i === 2 ? 'Kaki goyang, sekrup hilang' : '', foto: i === 2 ? fr : null }));
}

// ---------- siapa ----------
const klaim = (h) => { const t = (h || '').replace(/^Bearer /, ''); if (t === 'pemilik') return { peran: 'pemilik', aal: 'aal2', sub: 'p' }; try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64url')); } catch { return {}; } };
const gagal = (code, message, kode) => { const e = new Error(message); e.code = code; e.kode = kode; throw e; };
function siapa(q, body) {
  const k = klaim(q.headers.authorization);
  if (k.peran === 'pemilik') return { nama: 'Pemilik', folder: mode === 'koi' ? k.sub : `u-${k.sub}`, pemilik: true, aal: k.aal };
  if (mode === 'koi' && k.peran === 'kasir') return { nama: k.nama || 'Karyawan CONTOH', folder: k.sub };
  if (mode === 'kenari') { const x = db.kru.find((r) => r.aktif && r.kode === String(body?.p_kode || '').toLowerCase()); if (x) return { nama: x.nama, kru: x.id }; }
  gagal(400, mode === 'koi' ? 'Khusus karyawan' : 'Kode kru salah atau sudah dicabut', '28000');
}
const pemilikSaja = (q) => { const k = klaim(q.headers.authorization); if (k.peran !== 'pemilik' || k.aal !== 'aal2') gagal(400, 'Khusus pemilik', 'P0001'); };
const tglWita = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Asia/Makassar' });
const folderKru = new Map(); // token -> kru id

// Tiruan cek-barang-2.sql: riwayat ubahan. Aturan aslinya diuji di supabase/uji-2.mjs.
const LEWAT = ['id', 'urut', 'dibuat'];
function ubah(jenis, r, isi, dari = null) {
  const k = Object.keys(isi).filter((x) => !LEWAT.includes(x) && r[x] !== isi[x]);
  const ambil = (o) => Object.fromEntries(k.map((x) => [x, o[x]]));
  if (k.length) db.riwayat.unshift({ id: db.riwayat.length + 1, jenis, baris: r.id, sebelum: ambil(r), sesudah: ambil(isi), dari, dibuat: now() });
  Object.assign(r, isi);
}
const NAMA = { nama: 'Nama', tas_id: 'Tas', jumlah: 'Jumlah', satuan: 'Satuan', catatan: 'Catatan', tempat: 'Disimpan di', foto_patokan: 'Foto patokan', harian: 'Wajib setiap hari', aktif: 'Dipakai', arsip: 'Diarsipkan', nyala: 'Cek Barang dipakai', pesan: 'Tulisan untuk kru' };
const nilaiR = (k, o) => (k === 'tas_id' ? db.tas.find((t) => t.id === o.tas_id)?.nama : o[k]) ?? null;
const RPC = {
  cb_setelan_simpan(q, b) { pemilikSaja(q); ubah('setelan', db.setelan[0], { nyala: b.p_nyala, pesan: b.p_pesan }); return null; },
  cb_riwayat_daftar(q) { pemilikSaja(q); return db.riwayat.map((r) => { const x = db[r.jenis].find((y) => y.id === r.baris);
    return { id: r.id, jenis: r.jenis, pada: r.dibuat, oleh: 'Pemilik CONTOH', dikembalikan_dari: r.dari, judul: x.nama || 'Cek Barang', tas: r.jenis === 'barang' ? nilaiR('tas_id', x) : null,
      perubahan: !r.sebelum ? [{ kunci: 'nama', nama: 'Nama', sebelum: null, sesudah: r.sesudah.nama, sekarang: x.arsip || x.aktif === false ? null : x.nama }]
        : Object.keys(r.sebelum).map((k) => ({ kunci: k, nama: NAMA[k], sebelum: nilaiR(k, r.sebelum), sesudah: nilaiR(k, r.sesudah), sekarang: nilaiR(k, x) })) }; }); },
  cb_riwayat_kembalikan(q, b) { pemilikSaja(q); const r = db.riwayat.find((x) => x.id === b.p_id); if (!r) gagal(400, 'Ubahan tidak ditemukan'); ubah(r.jenis, db[r.jenis].find((x) => x.id === r.baris), r.sebelum || (r.jenis === 'jadwal' ? { aktif: false } : { arsip: true }), r.id); return null; },
  cb_urutkan(q, b) { pemilikSaja(q); b.p_ids.forEach((id, i) => { db[b.p_jenis].find((x) => x.id === id).urut = i + 1; }); return null; },
  is_pemilik: (q) => klaim(q.headers.authorization).peran === 'pemilik',
  cb_data(q, b) {
    const s = siapa(q, b);
    return { nama: s.nama, sekarang: now(), tutup: db.setelan[0].nyala ? null : db.setelan[0].pesan, pemilik: !!s.pemilik, jadwal: db.jadwal.filter((j) => j.aktif).sort((x, y) => x.urut - y.urut).map(({ id, nama }) => ({ id, nama })),
      tas: db.tas.filter((t) => !t.arsip).sort((x, y) => x.urut - y.urut).map((t) => ({ id: t.id, nama: t.nama, tempat: t.tempat, patokan: mode === 'koi' ? t.foto_patokan : undefined,
        terakhir: db.cek.filter((c) => c.tas_id === t.id).map((c) => c.waktu).sort().pop() || null,
        barang: db.barang.filter((x) => x.tas_id === t.id && !x.arsip).sort((x, y) => x.urut - y.urut).map(({ id, nama, jumlah, satuan, catatan }) => ({ id, nama, jumlah, satuan, catatan })) })),
      acara: mode === 'kenari' ? [{ id: '00000000-0000-4000-8000-0000000000a1', nama: 'CONTOH Laras & Bima', tanggal: new Date(Date.now() + 86400e3).toISOString() }] : [] };
  },
  cb_mulai(q, b) { const s = siapa(q, b); if (s.folder) return s.folder; const t = 't' + randomBytes(16).toString('hex'); folderKru.set(t, s.kru); return t; },
  cb_kirim(q, b) {
    const s = siapa(q, b), c = b.p_cek;
    const ada = db.cek.find((x) => x.id === c.id); if (ada) return { status: 'sudah', waktu: ada.waktu };
    const t = db.tas.find((x) => x.id === c.tas && !x.arsip); if (!t) gagal(400, 'Tas tidak ditemukan atau sudah diarsipkan');
    const fotoOk = (p) => p && p.startsWith(`cek/${s.folder || ''}`.replace(/\/$/, '')) && p.includes(c.id) && db.obj.has(p) && (s.folder ? p.split('/')[1] === s.folder : folderKru.get(p.split('/')[1]) === s.kru);
    if (!fotoOk(c.foto)) gagal(400, 'Foto isi tas belum terunggah');
    const baris = [];
    for (const x of db.barang.filter((y) => y.tas_id === t.id && !y.arsip)) {
      const r = c.barang.find((y) => y.id === x.id); if (!r) gagal(400, `Barang belum dicentang: ${x.nama}`);
      if (!['ada', 'rusak', 'hilang'].includes(r.status)) gagal(400, `Status barang tidak sah: ${x.nama}`);
      const n = r.status === 'hilang' ? 0 : r.ada ?? x.jumlah; if (n < 0 || n > x.jumlah) gagal(400, `Jumlah ${x.nama} harus 0 sampai ${x.jumlah}`);
      if (r.status === 'rusak' && !String(r.catatan || '').trim()) gagal(400, `Tulis catatan untuk barang rusak: ${x.nama}`);
      if (r.status === 'rusak' && (!fotoOk(r.foto) || r.foto === c.foto)) gagal(400, `Foto barang rusak belum ada: ${x.nama}`);
      baris.push({ cek_id: c.id, barang_id: x.id, nama: x.nama, jumlah: x.jumlah, ada: n, status: n === 0 && r.status === 'ada' ? 'hilang' : r.status, catatan: r.catatan || '', foto: r.status === 'rusak' ? r.foto : null });
    }
    const j = db.jadwal.find((x) => x.id === c.jadwal);
    const w = now();
    db.cek.push({ id: c.id, tas_id: t.id, jadwal_id: j?.id || null, jadwal_nama: j?.nama || '', acara: c.acara ? 'CONTOH Laras & Bima' : null, oleh_nama: s.nama, foto: c.foto, catatan: c.catatan || '', waktu: w, waktu_hp: c.waktu_hp });
    db.baris.push(...baris);
    return { status: 'baru', waktu: w };
  },
  cb_kru_baru(q, b) { pemilikSaja(q); const kode = randomBytes(6).toString('base64').replace(/[^a-z0-9]/gi, '').toLowerCase().slice(0, 8).padEnd(8, 'k'); db.kru.push({ id: randomUUID(), nama: b.p_nama, kode, aktif: true, dibuat: now() }); return kode; },
  cb_ringkas(q, b) {
    pemilikSaja(q);
    const hari = b.p_tanggal || tglWita(Date.now());
    const masalahBaris = (r) => r.status !== 'ada' || r.ada < r.jumlah;
    const cek = db.cek.filter((c) => tglWita(c.waktu) === hari).sort((x, y) => (x.waktu < y.waktu ? 1 : -1)).map((c) => { const t = db.tas.find((x) => x.id === c.tas_id); const rs = db.baris.filter((r) => r.cek_id === c.id);
      return { id: c.id, tas: t.nama, tas_id: t.id, jadwal: c.jadwal_nama, oleh: c.oleh_nama, waktu: c.waktu, waktu_hp: c.waktu_hp, foto: c.foto, patokan: t.foto_patokan, catatan: c.catatan, acara: c.acara || null, jml: rs.length, masalah: rs.filter(masalahBaris).map(({ nama, status, ada, jumlah, catatan, foto }) => ({ nama, status, ada, jumlah, catatan, foto })) }; });
    const belum = db.jadwal.filter((j) => j.aktif && (j.harian || mode === 'kenari')).flatMap((j) => db.tas.filter((t) => !t.arsip && !db.cek.some((c) => c.tas_id === t.id && c.jadwal_id === j.id && tglWita(c.waktu) === hari)).map((t) => ({ tas: t.nama, jadwal: j.nama })));
    const masalah = db.barang.filter((x) => !x.arsip).flatMap((x) => { const r = db.baris.filter((y) => y.barang_id === x.id && y.status !== 'belum').map((y) => ({ ...y, c: db.cek.find((c) => c.id === y.cek_id) })).sort((p, q2) => (p.c.waktu < q2.c.waktu ? 1 : -1))[0];
      return r && masalahBaris(r) ? [{ barang: x.nama, tas: db.tas.find((t) => t.id === x.tas_id).nama, status: r.status, ada: r.ada, jumlah: r.jumlah, catatan: r.catatan, foto: r.foto, oleh: r.c.oleh_nama, waktu: r.c.waktu }] : []; });
    return { hari, cek, belum, masalah };
  },
};

// ---------- tabel (REST, khusus pemilik) ----------
const TABEL = { cb_tas: 'tas', cb_barang: 'barang', cb_jadwal: 'jadwal', cb_kru: 'kru', cb_setelan: 'setelan' };
function rest(q, nama, url, body) {
  pemilikSaja(q);
  const daftar = db[TABEL[nama]]; if (!daftar) gagal(404, 'Tabel tidak ada');
  const id = (url.searchParams.get('id') || '').replace(/^eq\./, '');
  const sembunyi = (r) => { const { kode, ...x } = r; return x; };
  if (q.method === 'GET') {
    const embed = (url.searchParams.get('select') || '').includes('cb_barang');
    return daftar.filter((r) => (!id || r.id === id) && (url.searchParams.get('arsip') !== 'eq.false' || !r.arsip)).sort((x, y) => (x.urut ?? 0) - (y.urut ?? 0)).map((r) => ({ ...sembunyi(r), ...(embed ? { cb_barang: db.barang.filter((b) => b.tas_id === r.id) } : {}) }));
  }
  if (q.method === 'POST') { const r = { id: randomUUID(), arsip: false, aktif: true, catatan: '', tempat: '', jumlah: 1, satuan: '', urut: 0, dibuat: now(), ...body }; if (!String(r.nama || '').trim()) gagal(400, 'Nama wajib diisi'); daftar.push(r); if (TABEL[nama] !== 'kru') db.riwayat.unshift({ id: db.riwayat.length + 1, jenis: TABEL[nama], baris: r.id, sebelum: null, sesudah: { nama: r.nama }, dari: null, dibuat: now() }); return [sembunyi(r)]; }
  if (q.method === 'PATCH') { const r = daftar.find((x) => x.id === id); if (!r) return []; if (TABEL[nama] === 'kru') Object.assign(r, body); else ubah(TABEL[nama], r, body); return [sembunyi(r)]; }
  gagal(405, 'Tidak boleh');
}

// ---------- server ----------
const baca = (q) => new Promise((ok) => { const b = []; q.on('data', (c) => b.push(c)); q.on('end', () => ok(Buffer.concat(b))); });
const kirim = (res, code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }); res.end(type === 'application/json' ? JSON.stringify(data) : data); };
createServer(async (q, res) => {
  const url = new URL(q.url, `http://${q.headers.host}`);
  const p = decodeURIComponent(url.pathname);
  try {
    if (p === '/__offline') { offline = JSON.parse(await baca(q) || '{}').on; return kirim(res, 200, { offline }); }
    if (p === '/__data') return kirim(res, 200, { ...db, obj: [...db.obj.keys()] });
    if (/^\/(rest|storage|auth)\//.test(p)) {
      if (offline) return q.socket.destroy();
      if (p.startsWith('/storage/v1/object/sign/cek-barang/')) { const b = db.obj.get(p.slice('/storage/v1/object/sign/cek-barang/'.length)); return b ? kirim(res, 200, b, b[0] === 0x3c ? 'image/svg+xml' : 'image/jpeg') : kirim(res, 404, { message: 'tidak ada' }); }
      const raw = await baca(q);
      if (p === '/storage/v1/object/sign/cek-barang') { // pemilik: semua; karyawan Koi: hanya foto patokan (sama dengan aturan Storage)
        const k = klaim(q.headers.authorization), boleh = (x) => (k.peran === 'pemilik' && k.aal === 'aal2') || (mode === 'koi' && k.peran === 'kasir' && x.startsWith('patokan/'));
        return kirim(res, 200, JSON.parse(raw).paths.map((x) => ({ path: x, signedURL: boleh(x) && db.obj.has(x) ? `/object/sign/cek-barang/${x}?token=uji` : null }))); }
      if (p.startsWith('/storage/v1/object/cek-barang/')) {
        const path = p.slice('/storage/v1/object/cek-barang/'.length);
        if (db.obj.has(path)) return kirim(res, 400, { message: 'The resource already exists', error: 'Duplicate' });
        db.obj.set(path, raw); return kirim(res, 200, { Key: path });
      }
      const body = raw.length ? JSON.parse(raw) : {};
      if (p.startsWith('/rest/v1/rpc/')) { const f = RPC[p.slice(13)]; if (!f) return kirim(res, 404, { message: 'fungsi tidak ada' }); return kirim(res, 200, f(q, body)); }
      if (p.startsWith('/rest/v1/')) return kirim(res, 200, rest(q, p.slice(9), url, body));
      return kirim(res, 404, {});
    }
    // berkas statis; config.js diganti supaya menunjuk ke server ini
    if (p.endsWith('/undangan-digital/config.js')) return kirim(res, 200, `window.UNDANGAN_CONFIG={SUPABASE_URL:location.origin,SUPABASE_ANON_KEY:'uji'};`, MIME['.js']);
    if (p === '/kasir/config.js') return kirim(res, 200, `window.KASIR_CONFIG={supabaseUrl:location.origin,supabaseKey:'uji'};`, MIME['.js']);
    let f = normalize(join(akar, p)); if (!f.startsWith(normalize(akar))) return kirim(res, 403, 'no', 'text/plain');
    if (p.endsWith('/')) f = join(f, 'index.html');
    return kirim(res, 200, await readFile(f), MIME[extname(f)] || 'application/octet-stream');
  } catch (e) {
    if (e.code === 'ENOENT') return kirim(res, 404, 'tidak ada', 'text/plain');
    return kirim(res, e.code >= 400 ? e.code : 400, { message: e.message, code: e.kode });
  }
}).listen(port, '127.0.0.1', () => console.log(`Cek Barang tiruan (${mode}) di http://127.0.0.1:${port}/  kode kru uji: ${KRU}`));
