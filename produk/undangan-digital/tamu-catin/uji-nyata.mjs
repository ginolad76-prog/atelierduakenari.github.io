// Uji sambungan penuh: halaman catin, halaman tagihan, dan undangan memakai fungsi SQL yang sama dengan database asli, di PGlite lokal.
// Tidak menyentuh Supabase. Jalankan setelah commit SQL + python supabase/gabung.py: node produk/undangan-digital/tamu-catin/uji-nyata.mjs [folder potret]
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const proj = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\\/]$/, ''), out = process.argv[2] || join(tmpdir(), 'uji-catin-nyata'); mkdirSync(out, { recursive: true });
const pg = `${proj}/produk/buku-tamu-digital/supabase/tes/node_modules/@electric-sql/pglite/dist`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { PGlite } = await import(pathToFileURL(`${pg}/index.js`).href), { pgcrypto } = await import(pathToFileURL(`${pg}/contrib/pgcrypto.js`).href);
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(readFileSync(`${proj}/produk/buku-tamu-digital/supabase/tes/shim.sql`, 'utf8'));
await db.exec(`create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
  create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), current_user::text) $$;
  create schema storage; grant usage on schema storage to anon, authenticated;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, created_at timestamptz default now());
  alter table storage.objects enable row level security; grant all on storage.objects to anon, authenticated;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:greatest(cardinality(string_to_array(name, '/')) - 1, 0)] $$;`);
await db.exec(readFileSync(`${proj}/supabase/JALANKAN-DI-USAHA.sql`, 'utf8')); await db.exec('set search_path to kenari, extensions'); await db.exec('delete from guests'); // tamu contoh bawaan bundel (database lokal)
const P = '11111111-1111-1111-1111-111111111111'; await db.query(`insert into auth.users(id, email) values ($1,'p@x')`, [P]); await db.query(`insert into pemilik(user_id) values ($1)`, [P]);
let giliran = Promise.resolve(); // satu sambungan: peran tidak boleh tercampur antar permintaan
const sebagai = (role, uid, q, p) => { const x = giliran.then(async () => { await db.exec(`set role ${role}; set request.jwt.claim.sub = '${uid}'`); try { return (await db.query(q, p)).rows; } finally { await db.exec('reset role; reset request.jwt.claim.sub'); } }); giliran = x.catch(() => {}); return x; };
const pem = async (q, p) => Object.values((await sebagai('authenticated', P, q, p))[0] ?? {})[0], nilai = (q, p) => { const x = giliran.then(async () => Object.values((await db.query(q, p)).rows[0] ?? {})[0]); giliran = x.catch(() => {}); return x; };
const hari = (n) => new Date(Date.now() + 8 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
const contohCfg = JSON.parse(readFileSync(`${proj}/produk/undangan-digital/events/contoh-serambi-malam.json`, 'utf8')); delete contohCfg.is_sample; delete contohCfg.demo_guests; delete contohCfg.demo_wishes;
const acara = async (slug, n) => { const e = await pem(`insert into events(slug, style, config, status, owner) values ($1,'serambi-malam',$2,'live',$3) returning id`, [slug, JSON.stringify({ ...contohCfg, date: `${hari(n + 2)}T10:00:00+08:00`, schedule: n ? [
  { title: 'Akad Nikah', start: `${hari(n)}T08:00:00+08:00`, place: 'Masjid', groups: ['akad', 'keluarga'] }, { title: 'Resepsi', start: `${hari(n + 2)}T10:00:00+08:00`, place: 'Gedung', groups: ['teman', 'keluarga'] }] : [{ title: 'Resepsi', start: `${hari(0)}T10:00:00+08:00` }] }), P]);
  await pem(`select pesanan_buat($1,'Klien',null,$2,5000000,0)`, [e, hari(n)]); return { id: e, ...(await pem(`select catin_pin_buat($1)`, [e])) }; };
const A = await acara('acara-a', 60), B = await acara('acara-b', 0);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
let mati = false; const panggilan = [];
const srv = createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname), j = (o, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(s === 204 ? '' : JSON.stringify(o)); };
  const potong = []; for await (const c of q) potong.push(c);
  if (p.endsWith('/undangan-digital/config.js')) { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(`window.UNDANGAN_CONFIG={SUPABASE_URL:location.origin,SUPABASE_ANON_KEY:'tiruan',SKEMA:{}};`); }
  if (p.startsWith('/rest/v1/rpc/')) {
    if (mati) return q.socket.destroy();
    const fn = p.split('/').pop(), a = JSON.parse(Buffer.concat(potong) || '{}'), k = Object.keys(a); panggilan.push(a.p_aksi || fn); await sleep(120);
    try {
      if (!/^\w+$/.test(fn) || k.some((x) => !/^\w+$/.test(x))) throw new Error('nama aneh');
      const set = await nilai(`select proretset from pg_proc where proname = $1 and pronamespace = 'kenari'::regnamespace limit 1`, [fn]);
      const rows = await sebagai('anon', '', `select ${set ? '*' : '1 as x, f.*'} from ${fn}(${k.map((x, i) => `${x} => $${i + 1}`)}) f`, k.map((x) => (a[x] && typeof a[x] === 'object' ? JSON.stringify(a[x]) : a[x])));
      if (set) return j(rows); const v = Object.values(rows[0])[1]; return v == null || v === '' ? (fn.startsWith('submit') || fn === 'tamu_kirim' ? j(null, 204) : j(null)) : j(v);
    } catch (e) { return j({ message: e.message }, 400); }
  }
  const f = normalize(join(proj, 'produk', p.endsWith('/') ? `${p}index.html` : p)); if (!f.startsWith(normalize(join(proj, 'produk'))) || !existsSync(f)) return j({}, 404);
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const ASAL = `http://127.0.0.1:${srv.address().port}`;
const port = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--hide-scrollbars', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cn-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 60 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0, gagal = 0; const tunggu = new Map(), galat = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (tunggu.has(m.id)) { tunggu.get(m.id)(m.result ?? {}); tunggu.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') galat.push(m.params.exceptionDetails.exception?.description?.slice(0, 200)); };
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; tunggu.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) galat.push(`uji: ${r.exceptionDetails.exception?.description?.slice(0, 200)}`); return r.result?.value; };
const sampai = async (x, ms = 9000) => { for (const a = Date.now(); Date.now() - a < ms; await sleep(100)) if (typeof x === 'function' ? await x() : await ev(x)) return true; return false; };
const cek = (n, ok, ket = '') => { console.log(ok ? 'ok   ' : 'GAGAL', n, ok ? '' : JSON.stringify(ket)?.slice(0, 400)); if (!ok) gagal++; };
const foto = async (n) => writeFileSync(join(out, `${n}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
const q = (s) => `document.querySelector(${JSON.stringify(s)})`, klik = (s) => ev(`${q(s)}.click()`), teks = (s) => ev(`${q(s)}?.textContent||''`), isi = (s, v) => ev(`{const e=${q(s)};e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))}`);
const buka = async (u, tunggui) => { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url: ASAL + u }); await sampai(tunggui); };
const CATIN = (x) => `/undangan-digital/tamu-catin/#t=${x.token}`, PINTU = `!!${q('#form-pin button')}&&document.readyState==='complete'`, DAFTAR = `${q('#layar-tamu')}&&!${q('#layar-tamu')}.hidden`;
const masuk = async (x, pin = x.pin) => { await isi('#pin', pin); await klik('#form-pin button'); }, tahanLink = () => ev(`document.addEventListener('click',(e)=>{if(e.target.closest('a'))e.preventDefault()})`);
const baris = (nama) => `[...document.querySelectorAll('#daftar li')].find(l=>l.querySelector('b').textContent===${JSON.stringify(nama)})`;
const undangan = (kode, x = '') => buka(`/undangan-digital/u/?e=acara-a&u=${kode}${x}`, `${q('#cover')}&&!${q('#cover')}.hidden`), hpBaru = () => ev('localStorage.clear()');
const batas = setTimeout(() => { cek('selesai dalam 100 detik', false); tutup(); }, 100000), tutup = () => { clearTimeout(batas); chrome.kill(); srv.close(); console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); process.exit(gagal ? 1 : 0); };
try {
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  // ---------- masuk ----------
  await buka('/undangan-digital/tamu-catin/#t=potongan', `/belum lengkap/.test(document.body.textContent)`); cek('link terpotong dijelaskan', /Link belum lengkap/.test(await teks('#layar-pin')) && await ev(`${q('.peraga')}.hidden`));
  await buka(CATIN({ token: 'a'.repeat(36) }), PINTU); await masuk(A); cek('token salah ditolak', await sampai(`/sudah diganti/.test(${q('#pin-salah')}.textContent)`), await teks('#pin-salah'));
  await buka(CATIN(A), PINTU); await masuk(A, A.pin === '0000' ? '1111' : '0000'); cek('PIN salah: sisa coba', await sampai(`/Sisa 4/.test(${q('#pin-salah')}.textContent)`), await teks('#pin-salah')); await foto('1-pin');
  await masuk(A); cek('PIN benar membuka daftar kosong', await sampai(DAFTAR) && /Belum ada tamu/.test(await teks('#kosong')) && await teks('#pasangan') === 'Aisyah & Fahri', await teks('#pin-salah')); await tahanLink();
  // ---------- tambah ----------
  mati = true; await isi('#nama', 'Tante Lia\nDimas 0812 3456 7890\n<img src=x onerror=window.jahat=1>'); await klik('#g-keduanya'); await klik('#tombol-tambah');
  cek('sinyal putus: tulisan tetap ada', await sampai(`/Sinyal putus/.test(${q('#nama-salah')}.textContent)`) && /Tante Lia/.test(await ev(`${q('#nama')}.value`)), await teks('#nama-salah')); mati = false;
  await send('Page.reload'); await sleep(400); cek('muat ulang: PIN diingat, tulisan kembali', await sampai(DAFTAR) && /Dimas/.test(await ev(`${q('#nama')}.value`))); await tahanLink();
  await klik('#g-keduanya'); panggilan.length = 0; await ev(`{const b=${q('#tombol-tambah')};b.click();b.click()}`); await sampai(`document.querySelectorAll('#daftar li').length===3`);
  cek('ketuk dua kali = satu kiriman, tiga tamu di database', panggilan.filter((x) => x === 'tambah').length === 1 && await nilai(`select count(*)::int from guests where event_id=$1 and grp='keluarga'`, [A.id]) === 3, panggilan); cek('kode jahat jadi tulisan biasa', await ev('!window.jahat'));
  await isi('#nama', 'Salah Tulis'); await klik('#tombol-tambah'); await sampai(baris('Salah Tulis')); await klik('#kabar button'); cek('tambah diurungkan sampai database', await sampai(async () => await nilai(`select count(*)::int from guests where event_id=$1`, [A.id]) === 3) && await ev(`${q('#nama')}.value`) === 'Salah Tulis'); await isi('#nama', '');
  const wa = await ev(`new URL(${baris('Dimas')}.querySelector('a').href).searchParams.get('text')`), kode = await nilai(`select code from guests where name='Dimas'`), lia = await nilai(`select code from guests where name='Tante Lia'`);
  cek('pesan WA: dua hari dan link pribadi', /akad nikah pada .* dan resepsi pada /.test(wa) && wa.includes(`/undangan-digital/u/s/serambi-malam.html?e=acara-a&u=${kode}`) && !wa.includes(A.token), wa); await foto('2-daftar');
  // ---------- kirim, ubah, hapus ----------
  const kirim = (n, k) => nilai(`select ${k} is not null from guests g left join tamu_atur a on a.guest_id=g.id where g.name=$1`, [n]);
  await ev(`${baris('Dimas')}.querySelector('a').click()`); cek('terkirim tercatat', await sampai(async () => await kirim('Dimas', 'sent_at'))); await sleep(500); await klik('#kabar button'); cek('terkirim diurungkan', await sampai(async () => !(await kirim('Dimas', 'sent_at'))));
  await ev(`${baris('Dimas')}.querySelector('a').click()`); await sampai(`/Ingatkan/.test(${baris('Dimas')}.textContent)`); await sleep(400); await ev(`${baris('Dimas')}.querySelector('a').click()`); cek('pengingat tercatat', await sampai(async () => await kirim('Dimas', 'a.diingatkan')));
  await ev(`${baris('Tante Lia')}.querySelector('button').click()`); await klik('#rg-akad'); await klik('#o-lebih'); await klik('#r-simpan'); cek('ubah tersimpan', await sampai(async () => await nilai(`select grp||max_pax from guests where name='Tante Lia'`) === 'akad3'), await teks('#r-salah')); await sampai(`!${q('#rinci')}.open`);
  const ada = () => nilai(`select exists(select 1 from guests where name like '%img%')`), jahat = 'img src=x onerror=window.jahat=1', hapus = async () => { await ev(`${baris(jahat)}.querySelector('button').click()`); await klik('#r-hapus'); };
  await hapus(); cek('hapus menunggu dulu', await ada() && !(await ev(`!!${baris(jahat)}`))); await klik('#kabar button'); cek('hapus diurungkan tanpa menyentuh database', await ev(`!!${baris(jahat)}`) && !panggilan.slice(-2).includes('hapus'));
  await hapus(); await ev(`dispatchEvent(new Event('pagehide'))`); cek('halaman ditinggalkan: hapus dikirim', await sampai(async () => !(await ada())));
  await ev(`${q('details')}.open=true`); await isi('#pesan', 'Halo {nama}, {jadwal}: {link}'); cek('pesan tersimpan sendiri', await sampai(async () => await nilai(`select pesan like 'Halo%' from catin_akses where event_id=$1`, [A.id]) === true));
  // ---------- tagihan ----------
  await buka(`/pesanan/#t=${A.token}`, `/Tamu undangan/.test(document.body.textContent)`); cek('halaman tagihan menuju daftar tamu', (await ev(`document.querySelector('a[href*="tamu-catin"]')?.href`) || '').endsWith(CATIN(A))); await foto('3-tagihan');
  // ---------- Pantau ----------
  const hp = (n) => nilai(`select count(*)::int from tamu_hp h join guests g on g.id=h.guest_id where g.name=$1 and h.status='masuk'`, [n]);
  await undangan(kode, '&lihat=1'); await klik('#open'); await sleep(500); cek('catin melihat undangan: tidak dihitung', await hp('Dimas') === 0);
  await undangan(kode); await sleep(400); cek('memuat sampul: belum dihitung', await hp('Dimas') === 0); await klik('#open'); cek('Buka dihitung', await sampai(async () => await hp('Dimas') === 1)); await undangan(kode); await klik('#open'); await sleep(500); cek('HP yang sama tidak dihitung lagi', await hp('Dimas') === 1);
  // ---------- Kunci ----------
  await buka(CATIN(A), DAFTAR); await klik('#m-kunci'); cek('mode Kunci tersimpan', await sampai(async () => await nilai(`select mode from undangan_atur where event_id=$1`, [A.id]) === 'kunci'));
  await undangan(kode); cek('Kunci: HP terdaftar langsung masuk', await ev(`!${q('#open')}.hidden && !${q('#pintu')} && /Dimas/.test(${q('.cover-to')}.textContent)`));
  await hpBaru(); await undangan(kode); cek('Kunci: HP kedua masih dapat jatah', await hp('Dimas') === 2 && await ev(`!${q('#open')}.hidden`)); await ev(`sessionStorage.hp2=JSON.stringify({...localStorage})`);
  await hpBaru(); await undangan(kode); cek('Kunci: HP ketiga melihat pintu, bukan isi', await ev(`${q('#open')}.hidden && /sudah dibuka di 2 HP/.test(${q('#pintu')}.textContent) && !document.querySelector('#sched').children.length`), await teks('#pintu')); await sleep(1800); await foto('4-pintu');
  await klik('#pintu button'); cek('nama wajib', /nama kalian/.test(await teks('#pintu .pintu-pesan'))); await isi('#pintu-siapa', 'Sari'); await sleep(900); await klik('#pintu button'); cek('permintaan terkirim', await sampai(`/Permintaan terkirim/.test(${q('#pintu')}.textContent)`, 4000), [await teks('#pintu'), panggilan.slice(-3)]); await foto('5-menunggu');
  await ev(`localStorage.setItem('x-hp3',JSON.stringify({...localStorage}))`);
  await buka(CATIN(A), DAFTAR); await sampai(`!${q('#izin')}.hidden`); cek('catin melihat permintaan', /Sari ingin membuka undangan milik Dimas/.test(await teks('#izin-daftar'))); await klik('#izin .utama'); await ev(`dispatchEvent(new Event('pagehide'))`); await sampai(async () => await hp('Dimas') === 3);
  await undangan(kode); cek('sesudah diizinkan, HP ketiga masuk', await ev(`!${q('#open')}.hidden && !${q('#pintu')}`));
  await klik('#open'); await sleep(1200); await ev(`[...document.querySelectorAll('button')].find(b=>/Lewati/.test(b.textContent))?.click()`); await sampai(`!${q('#main')}.hidden`, 20000);
  await sleep(600); await klik('#rsvp-form [value=yes]'); await klik('#rsvp-btn'); cek('Kunci: konfirmasi hadir sampai', await sampai(async () => await nilai(`select count(*)::int from rsvps r join guests g on g.id=r.guest_id where g.name='Dimas' and r.attend`) === 1));
  await isi('#wish-text', 'Selamat ya!'); await klik('#wish-btn'); cek('Kunci: ucapan sampai dan terbaca di HP ini', await sampai(`/Selamat ya!/.test(${q('#main')}.textContent)`));
  const luar = async (fn, a) => fetch(`${ASAL}/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(a) }).then((r) => r.json());
  cek('Kunci: ucapan tidak bocor lewat jalur lama', (await luar('get_wishes', { p_slug: 'acara-a', p_code: kode })).length === 0 && (await luar('get_wishes', { p_slug: 'acara-a', p_code: null })).length === 0);
  await undangan(lia); cek('tamu akad saja: hanya jadwal akad', await ev(`/Akad Nikah/.test(${q('#sched')}.textContent) && !/Resepsi/.test(${q('#sched')}.textContent)`));
  // ---------- hari-H dan PIN terkunci ----------
  await buka(CATIN(B), PINTU); await masuk(B); await sampai(DAFTAR); cek('hari terakhir: daftar ditutup, pilihan acara disembunyikan', await ev(`${q('#tambah')}.hidden && !${q('#tutup')}.hidden && ${q('#rinci .pilih-acara')}.hidden`)); await foto('6-tutup');
  await ev('sessionStorage.clear()'); await buka(CATIN(B), PINTU); for (let i = 0; i < 5; i++) { await masuk(B, B.pin === '0000' ? '1111' : '0000'); await sleep(450); } cek('lima kali salah: terkunci dengan jam', /Terlalu banyak PIN salah\. Coba lagi .*\d/.test(await teks('#pin-salah')), await teks('#pin-salah'));
  cek('tanpa error', !galat.length, galat.slice(0, 4));
} catch (e) { cek('jalan sampai akhir', false, e.stack); await foto('gagal'); }
tutup();
