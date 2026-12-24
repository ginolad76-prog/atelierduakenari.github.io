// Uji pratinjau halaman tamu catin di Chrome tanpa layar. Pakai: node produk/undangan-digital/tamu-catin/uji.mjs [folder potret]   (env LEBAR, TINGGI, GELAP=1, HURUF=2)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
const out = process.argv[2] || join(tmpdir(), 'uji-tamu-catin'); mkdirSync(out, { recursive: true });
const akar = fileURLToPath(new URL('.', import.meta.url)), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const JENIS = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.jpg': 'image/jpeg' };
const srv = createServer((q, s) => { try { const p = new URL(q.url, 'http://x').pathname.replace(/^\/$/, '/index.html'); if (p.includes('..')) throw 0; const b = readFileSync(join(akar, p)); s.setHeader('Content-Type', JENIS[extname(p)] || 'text/plain'); s.end(b); } catch { s.statusCode = 404; s.end(); } });
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const port = 9300 + Math.floor(Math.random() * 600);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'tc-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 60 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0, gagal = 0; const tunggu = new Map(), salah = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (tunggu.has(m.id)) { tunggu.get(m.id)(m.result); tunggu.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') salah.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) salah.push(m.params.entry.text); };
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; tunggu.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) salah.push(r.exceptionDetails.exception?.description); return r.result?.value; };
const foto = async (n, penuh) => writeFileSync(join(out, `${n}.png`), Buffer.from((await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!penuh, ...(penuh ? { clip: { x: 0, y: 0, width: L, height: await ev('document.documentElement.scrollHeight'), scale: 1 } } : {}) })).data, 'base64'));
const cek = (n, ok, ket = '') => { console.log(ok ? 'ok   ' : 'GAGAL', n, ok ? '' : JSON.stringify(ket)); if (!ok) gagal++; };
const L = +(process.env.LEBAR || 390), T = +(process.env.TINGGI || 844);
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: L, height: T, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: process.env.GELAP ? 'dark' : 'light' }] });
await send('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/` }); await sleep(1500); await ev('document.fonts.ready.then(()=>1)');
if (process.env.HURUF) await ev(`document.documentElement.style.fontSize='${16 * process.env.HURUF}px';document.body.style.fontSize='${17 * process.env.HURUF}px'`);
const muat = async (n) => cek(`tidak melebar: ${n}`, await ev('document.documentElement.scrollWidth<=innerWidth && ![...document.querySelectorAll("button,a,input,textarea,h1,h2,p")].some(e=>{const r=e.getBoundingClientRect();return r.width>1&&(r.right>innerWidth+1||r.left<-1)&&!e.closest("dialog:not([open])")})'));
const q = (s) => `document.querySelector(${JSON.stringify(s)})`, klik = (s) => ev(`${q(s)}.click()`), teks = (s) => ev(`${q(s)}.textContent`);
const isi = (s, v) => ev(`{const e=${q(s)};e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}))}`), n = () => ev('document.querySelectorAll("#daftar li").length');

await foto('1-pin'); await muat('PIN');
await isi('#pin', '1111'); await klik('#form-pin button'); cek('PIN salah ditolak', /Sisa 4/.test(await teks('#pin-salah')) && await ev(`${q('#layar-tamu')}.hidden`));
await isi('#pin', '2709'); await klik('#form-pin button'); cek('PIN benar membuka daftar', await ev(`!${q('#layar-tamu')}.hidden`)); cek('lima tamu contoh', await n() === 5, await n());
await foto('2-daftar', true); await muat('daftar');
await klik('#izin .utama'); cek('izin diberikan', /Sari sekarang/.test(await teks('#kabar span'))); await klik('#kabar button'); cek('izin diurungkan', await ev(`!${q('#izin')}.hidden`));
await isi('#nama', 'Om Budi & Tante Sri 0812-3456-7890\nDAVID & Istri\ndavid & istri\nMeja 12\n<img src=x onerror=window.jahat=1>'); cek('jumlah di tombol', /5 tamu/.test(await teks('#tombol-tambah')), await teks('#tombol-tambah'));
await klik('#tombol-tambah'); await sleep(700); cek('dobel dilewati', await n() === 9 && /1 nama dobel/.test(await teks('#kabar span')), [await n(), await teks('#kabar span')]);
cek('nomor terpisah dari nama', await ev(`${q('#daftar li b')}.textContent==='Om Budi & Tante Sri' && ${q('#daftar li a')}.href.startsWith('https://wa.me/6281234567890?text=')`), await ev(`${q('#daftar li a')}.href`));
cek('"Meja 12" tetap nama', await ev('[...document.querySelectorAll("#daftar b")].some(b=>b.textContent==="Meja 12")')); cek('kode jahat jadi tulisan biasa', await ev('!window.jahat && !document.querySelector("#daftar img")'));
cek('nama & lolos di link', await ev(`{const u=new URL(${q('#daftar li a')}.href);const l=u.searchParams.get('text').match(/https\\S+/)[0];new URL(l).searchParams.get('kepada')==='Om Budi & Tante Sri'}`));
await foto('3-tambah'); cek('bawaan resepsi saja', /Resepsi saja/.test(await teks('#daftar .nama'))); await klik('#kabar button'); await klik('#g-akad'); await klik('#tombol-tambah'); cek('tambah tamu akad saja', /Akad saja/.test(await teks('#daftar .nama')), await teks('#daftar .nama')); await klik('#kabar button'); cek('tambah diurungkan, tulisan kembali', await n() === 5 && await ev(`${q('#nama')}.value.includes('Meja 12')`)); await isi('#nama', '');
await klik('#tombol-tambah'); cek('kosong ditolak', /Tulis dulu/.test(await teks('#nama-salah'))); await isi('#nama', '0812 3456 7890'); await klik('#tombol-tambah'); cek('nomor tanpa nama ditolak', await n() === 5 && /Tulis nama/.test(await teks('#nama-salah'))); await isi('#nama', '');
await klik('#daftar .nama'); await sleep(200); await foto('4-ubah'); await muat('ubah'); cek('batas tidak di bawah HP terpakai', await ev(`${q('#r-kurang')}.disabled`));
await isi('#r-hp', '123'); await klik('#form-rinci .utama'); cek('nomor salah ditolak', /belum benar/.test(await teks('#r-salah'))); await isi('#r-hp', ''); await klik('#rg-akad'); await klik('#r-lebih'); await klik('#form-rinci .utama'); cek('ubah ke akad saja', /Akad saja/.test(await teks('#daftar .nama'))); cek('batas tersimpan', /2 dari 3 HP/.test(await teks('#daftar .nama')), await teks('#daftar .nama'));
await klik('#daftar li:nth-child(2) .nama'); await klik('#r-hapus'); cek('hapus ikut menutup permintaannya', await n() === 4 && await ev(`${q('#izin')}.hidden`)); await klik('#kabar button'); cek('hapus diurungkan', await n() === 5 && await ev(`!${q('#izin')}.hidden`));
const wa = (nama) => ev(`{const li=[...document.querySelectorAll('#daftar li')].find(l=>l.querySelector('b').textContent===${JSON.stringify(nama)});new URL(li.querySelector('a').href).searchParams.get('text')}`);
{ const [ak, re, dua] = [await wa('Tante Lia'), await wa('Teman kantor Fahri'), await wa('Bapak Rudi sekeluarga')];
  cek('beda hari: akad saja hanya tanggal akad', /17 September/.test(ak) && !/19 September|resepsi/.test(ak), ak); cek('beda hari: resepsi saja hanya tanggal resepsi', /19 September/.test(re) && !/17 September|akad/.test(re), re); cek('beda hari: keduanya dua tanggal', /17 September.*19 September/.test(dua), dua);
  await klik('#beda'); const satu = await wa('Bapak Rudi sekeluarga'); cek('hari sama: satu tanggal', /akad nikah dan resepsi pada Minggu, 19 September/.test(satu) && !/17/.test(satu), satu); await klik('#beda'); }
await ev(`${q('details')}.open=true`); await isi('#pesan', 'tanpa link'); cek('pesan tanpa link ditolak', /belum dipakai/.test(await teks('#pesan-salah')) && await ev(`decodeURIComponent(${q('#daftar li a')}.href).includes('serambi-malam')`)); await ev(`${q('details')}.open=false`);
await klik('[data-sisi=tamu]'); await sleep(200); await foto('5-hp-ketiga'); await muat('HP ketiga');
await klik('#pintu-isi button'); cek('nama wajib', /nama kalian/.test(await teks('#pintu-isi .salah'))); await isi('#siapa', 'Yusuf'); await klik('#pintu-isi button'); await foto('6-menunggu');
await klik('[data-sisi=catin]'); cek('permintaan sampai ke catin', /Yusuf/.test(await teks('#izin li'))); await foto('7-izin'); await klik('#izin .utama'); await klik('[data-sisi=tamu]'); cek('HP ketiga dibolehkan', /Silakan masuk/.test(await teks('#pintu-isi h1'))); await foto('8-boleh');
cek('tanpa error', !salah.length, salah); console.log(gagal ? `${gagal} GAGAL` : 'SEMUA OK'); chrome.kill(); srv.close(); process.exit(gagal ? 1 : 0);
