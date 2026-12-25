// Cadangan malam database Kenari (schema "kenari"). Hanya MEMBACA lewat REST; berkas dikunci sebelum menyentuh disk.
//   node supabase/cadangan/cadangan.mjs ambil <folder>                         perlu KENARI_URL, KENARI_SECRET, BACKUP_SANDI
//   node supabase/cadangan/cadangan.mjs pulihkan <berkas.enc> <hasil.sql> [uuid-pemilik-lama=uuid-baru]   perlu BACKUP_SANDI
// Repo publik: jangan pernah mencetak isi baris atau jawaban server ke log. Yang tidak ikut: akun (auth) dan foto/suara di R2.
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

const wajib = (nama) => process.env[nama] || gagal(`${nama} belum diisi. Cadangan TIDAK dibuat.`);
function gagal(pesan) { throw Object.assign(new Error(pesan), { aman: true }); }
// Tabel yang pasti ada, menurut SQL yang dipakai memasang database.
const TABEL = [...new Set([...readFileSync(new URL('../JALANKAN-DI-USAHA.sql', import.meta.url), 'utf8').matchAll(/^\s*create table (?:if not exists )?kenari\.(\w+)/gm)].map((m) => m[1]))].sort();

// Format sama dengan: openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt
const kunci = (sandi, garam) => { const k = pbkdf2Sync(sandi, garam, 600000, 48, 'sha256'); return [k.subarray(0, 32), k.subarray(32)]; };
function tutup(isi, sandi) { const garam = randomBytes(8), c = createCipheriv('aes-256-cbc', ...kunci(sandi, garam)); return Buffer.concat([Buffer.from('Salted__'), garam, c.update(isi), c.final()]); }
function buka(b, sandi) {
  try { const d = createDecipheriv('aes-256-cbc', ...kunci(sandi, b.subarray(8, 16))); return JSON.parse(gunzipSync(Buffer.concat([d.update(b.subarray(16)), d.final()]))); }
  catch { return gagal('Sandi salah atau berkas rusak.'); }
}

async function ambil(folder) {
  const sandi = wajib('BACKUP_SANDI'), rahasia = wajib('KENARI_SECRET'), alamat = `${wajib('KENARI_URL')}/rest/v1/`;
  if (sandi.length < 20) gagal('BACKUP_SANDI minimal 20 huruf: berkasnya bisa diunduh siapa saja dari repo publik.');
  const minta = async (nama, path, header = {}) => {
    const r = await fetch(alamat + path, { headers: { apikey: rahasia, 'Accept-Profile': 'kenari', ...header }, signal: AbortSignal.timeout(60000) }).catch(() => gagal(`${nama}: server tidak menjawab.`));
    return r.ok ? r : gagal(`${nama}: server menjawab ${r.status}.`);
  };
  const { definitions = {} } = await (await minta('daftar tabel', '')).json(), hilang = TABEL.filter((t) => !definitions[t]);
  if (hilang.length) gagal(`Tabel tidak terbaca: ${hilang.join(', ')}.`);
  const tables = {}; let rows = 0;
  for (const t of Object.keys(definitions).sort()) {
    const kolom = Object.entries(definitions[t].properties), pk = kolom.filter(([, v]) => v.description?.includes('<pk/>')), urut = (pk.length ? pk : kolom).map(([k]) => k).join(',');
    const isi = []; let total;
    do { // per 1000 baris (batas PostgREST)
      const r = await minta(t, `${t}?select=*&order=${urut}`, { Prefer: 'count=exact', Range: `${isi.length}-${isi.length + 999}` }), bagian = await r.json();
      total = Number(r.headers.get('content-range')?.split('/')[1]); isi.push(...bagian);
      if (!bagian.length) break;
    } while (isi.length < total);
    if (isi.length !== total) gagal(`${t}: tidak lengkap (${isi.length} dari ${total}).`);
    tables[t] = isi; rows += total;
  }
  if (!tables.events.length) gagal('Database kosong: tidak ada satu pun acara.');
  const terkunci = tutup(gzipSync(JSON.stringify({ app: 'Kenari', dibuat: new Date().toISOString(), rows, tables }), { level: 9 }), sandi);
  if (buka(terkunci, sandi).rows !== rows) gagal('Berkas tidak bisa dibuka kembali.');
  const nama = `kenari-${new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10)}.json.gz.enc`; // tanggal WITA
  writeFileSync(join(folder, nama), terkunci);
  console.log(`Cadangan jadi dan sudah dicoba dibuka: ${Object.keys(tables).length} tabel, ${rows} baris, ${Math.ceil(terkunci.length / 1024)} KB.`);
}

function pulihkan(berkas, hasil, ganti) {
  const d = buka(readFileSync(berkas), wajib('BACKUP_SANDI')), pakai = TABEL.filter((t) => d.tables[t]), q = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const [lama, baru] = ganti?.split('=') || [], uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
  if (ganti && !(uuid.test(lama) && uuid.test(baru))) gagal('Tulis penggantian akun sebagai uuid-lama=uuid-baru.');
  const sql = [`-- Pulihkan data Kenari dari cadangan ${d.dibuat}. BERISI DATA KLIEN: jangan taruh di repo, hapus sesudah dipakai.
-- Jalankan sesudah JALANKAN-DI-USAHA.sql di database yang belum berisi acara klien. Semua berhasil atau tidak sama sekali.
begin;
do $$ begin if exists (select 1 from kenari.events where not coalesce((config->>'is_sample')::boolean, false)) then
  raise exception 'Database ini masih berisi acara klien. Tidak ada yang diubah.'; end if; end $$;
set local session_replication_role = replica;
truncate ${pakai.map((t) => `kenari."${t}"`).join(', ')};`];
  for (const t of pakai) for (let i = 0; i < d.tables[t].length; i += 500) {
    const isi = d.tables[t].slice(i, i + 500), kolom = Object.keys(isi[0]).map((k) => `"${k}"`).join(', '); let teks = JSON.stringify(isi);
    if (lama) teks = teks.replaceAll(lama, baru);
    sql.push(`insert into kenari."${t}" (${kolom}) overriding system value select ${kolom} from jsonb_populate_recordset(null::kenari."${t}", ${q(teks)}::jsonb);`);
  }
  // nomor urut melanjutkan yang terakhir: id otomatis, invoice, kuitansi
  sql.push(`do $$ declare k record; begin for k in select table_name t, column_name c from information_schema.columns where table_schema = 'kenari' and is_identity = 'YES' loop
  execute format('select setval(pg_get_serial_sequence(%L, %L), coalesce(max(%I), 0) + 1, false) from kenari.%I', 'kenari.' || k.t, k.c, k.c, k.t); end loop; end $$;`);
  for (const [seq, t, c] of [['uang_no_invoice', 'tagihan', 'nomor'], ['uang_no_kuitansi', 'pembayaran', 'nomor_kuitansi']])
    sql.push(`select setval('kenari.${seq}', coalesce(max(substring(${c} from '\\d+$')::bigint), 0) + 1, false) from kenari.${t};`);
  sql.push('commit;');
  writeFileSync(hasil, sql.join('\n') + '\n');
  const lain = Object.keys(d.tables).filter((t) => !pakai.includes(t) && d.tables[t].length);
  console.log(`SQL pemulihan jadi: ${pakai.length} tabel, ${d.rows} baris.${lain.length ? ` TIDAK dikenal SQL pemasangan, jadi tidak ikut: ${lain.join(', ')}.` : ''}`);
}

const [perintah, ...arg] = process.argv.slice(2);
try {
  if (perintah === 'ambil' && arg[0]) await ambil(arg[0]); else if (perintah === 'pulihkan' && arg[1]) pulihkan(...arg); else gagal('Pakai: ambil <folder> | pulihkan <berkas.enc> <hasil.sql> [uuid-lama=uuid-baru]');
} catch (e) { console.log(`${process.env.GITHUB_ACTIONS ? '::error title=Cadangan Kenari::' : 'GAGAL: '}${e.aman ? e.message : `Kesalahan ${e.name}.`}`); process.exitCode = 1; }
