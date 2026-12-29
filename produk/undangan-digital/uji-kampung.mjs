// Uji Kampung Pesta di Chrome tanpa layar: semua tempat dijalani, lalu RSVP, ucapan, dan kado dikirim ke database PALSU (isi kirimannya diperiksa).
// Pakai: node produk/undangan-digital/uji-kampung.mjs <lebar> <tinggi> <folder potret> [polos|tenang]   (keluar 1 bila ada yang gagal)
// polos = tanpa WebGL, tenang = prefers-reduced-motion. Database asli tidak pernah disentuh.
import { spawn } from 'node:child_process'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join, extname, normalize } from 'node:path';
const [W, H, OUT, CARA] = [+process.argv[2], +process.argv[3], process.argv[4], process.argv[5]], POLOS = CARA === 'polos'; mkdirSync(OUT, { recursive: true });
const M = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }, AKAR = join(import.meta.dirname, '..');
const NAMA = 'Bapak H. Muhammad Rudiansyah & Keluarga', kiriman = [], ucapan = [{ id: 'a1', name: 'Tante Ratna', text: 'Sehat terus kalian berdua.', attend: 'yes', likes: 2 }];
const srv = createServer(async (q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const jawab = (o) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (p.endsWith('/undangan-digital/config.js')) { r.writeHead(200, { 'Content-Type': 'text/javascript' }); return r.end(`window.UNDANGAN_CONFIG={SUPABASE_URL:location.origin+'/palsu',SUPABASE_ANON_KEY:'uji'};`); }
  if (p.startsWith('/palsu/')) {
    let b = ''; for await (const x of q) b += x; const fn = p.split('/').pop(), isi = JSON.parse(b || '{}');
    if (fn === 'get_event') { const e = JSON.parse(await readFile(join(AKAR, 'undangan-digital/events/contoh-kampung-pesta.json'))); delete e.demo_guests; delete e.demo_wishes; return jawab({ ...e, guest_name: NAMA, guest_group: 'keluarga', guest_max: 4, suka_ucapan: true, konfirmasi_hadiah: true }); }
    if (fn === 'get_wishes') return jawab(ucapan);
    kiriman.push([fn, isi]); if (fn === 'submit_wish') ucapan.unshift({ id: 'b' + ucapan.length, name: isi.p_name, text: isi.p_text }); return jawab(null);
  }
  try { const b = await readFile(join(AKAR, normalize(p))); r.writeHead(200, { 'Content-Type': M[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(p === '/favicon.ico' ? 204 : 404); r.end(); }
}); await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
const port = 9300 + Math.floor(Math.random() * 600), sl = ms => new Promise(r => setTimeout(r, ms));
const ch = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--hide-scrollbars', ...(POLOS ? ['--disable-gpu', '--disable-3d-apis'] : []), `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'kp-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 60 && !t; i++) { await sl(150); t = await fetch(`http://127.0.0.1:${port}/json`).then(r => r.json()).then(l => l.find(x => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(ok => { ws.onopen = ok; }); let n = 0; const tg = new Map(), salah = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { tg.get(m.id)?.(m.result); tg.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') salah.push('error: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text)); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') salah.push('konsol: ' + m.params.args.map(a => a.description || a.value).join(' ')); if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) salah.push('hilang: ' + m.params.response.url); };
const k = (method, params = {}) => new Promise(ok => { const id = ++n, batas = setTimeout(() => { salah.push('Chrome tidak menjawab: ' + method + ' ' + JSON.stringify(params).slice(0, 160)); ok(); }, 12000); tg.set(id, x => { clearTimeout(batas); ok(x); }); ws.send(JSON.stringify({ id, method, params })); }), js = async s => (await k('Runtime.evaluate', { expression: s, awaitPromise: true, returnByValue: true }))?.result?.value;
let no = 0; const potret = async nama => writeFileSync(join(OUT, `${no++}-${nama}.jpg`), Buffer.from((await k('Page.captureScreenshot', { format: 'jpeg', quality: 82 })).data, 'base64'));
const sampai = async (s, ms = 9000) => { for (let i = 0; i < ms / 100; i++) { if (await js(s)) return true; await sl(100); } salah.push('tidak terjadi: ' + s); return false; };
const ketuk = async s => { const p = await js(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return;if(!e.closest('#papan'))e.scrollIntoView({block:'nearest',behavior:'instant'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,o=document.elementFromPoint(x,y);return{x,y,kena:e.contains(o)}})()`); if (!p || !p.kena) return salah.push('tak bisa diketuk: ' + s); await titik(p.x, p.y); };
const titik = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await k('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
const lebar = async di => { const o = await js(`[...document.querySelectorAll('body *')].filter(e=>{const s=getComputedStyle(e);if(s.visibility==='hidden'||e.closest('#papan,.gal,svg,.hp,.skip,.lightbox,[aria-hidden=true],.pemutar')||e.closest('.qb')?.getAnimations().some(a=>a.playState==='running'))return false;const r=e.getBoundingClientRect();return r.width&&(r.right>innerWidth+1||r.left<-1)}).map(e=>e.tagName+'.'+e.className+'#'+e.id).slice(0,4).join(',')`); if (o) salah.push(`melebar di ${di}: ${o}`); };
await k('Page.enable'); await k('Runtime.enable'); await k('Network.enable'); await k('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: W < 800 }); if (CARA === 'tenang') await k('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await k('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/undangan-digital/u/?e=contoh-kampung-pesta&u=k7x2` });
await sampai(`document.body&&document.body.matches('.siap,.polos')&&!document.querySelector('#cover').hidden`); await sl(900); await potret('sampul'); await lebar('sampul');
if (POLOS && !await js(`document.body.matches('.polos')`)) salah.push('mode polos tidak menyala');
await ketuk('[data-tokoh="1"]'); await ketuk('#open'); if (!await sampai(`document.querySelector('#cover').hidden`)) { console.log('GAGAL: undangan tidak terbuka'); ch.kill(); process.exit(1); } await sl(1100); await potret('masuk'); if (!POLOS) await sampai('KP.aku.jalan===null&&Math.hypot(KP.aku.p[0]-7.85,KP.aku.p[1]+5.2)<.1'); await sl(1200); await potret('dalam'); await lebar('dalam');
const URUT = ['mempelai', 'acara', 'galeri', 'foto', 'ucapan', 'kado'];
for (const u of URUT) {
  if (u === 'mempelai') await ketuk('#sapa [data-ke]'); else if (u === 'acara') { await js('history.back()'); await sl(700); await potret('ajakan'); await ketuk('#sapa [data-ke]'); } else await ketuk('.kaki [data-ke]').catch(() => { });
  if (!CARA) { await sl(1500); if (['mempelai', 'galeri', 'kado'].includes(u)) await potret('jalan-' + u); }
  await sampai(`document.querySelector('#lembar').classList.contains('naik')&&document.querySelector('#menu .kini')?.dataset.ke==='${u}'`); await sl(1000); await potret(u); await lebar(u);
  if (!POLOS && !await js(`Math.hypot(KP.aku.p[0]-KP.JALUR['${u}'][0][0],KP.aku.p[1]-KP.JALUR['${u}'][0][1])<.05`)) salah.push('tokoh tidak sampai di ' + u);
  const tampil = await js(`[...document.querySelectorAll('#main>.sec')].filter(e=>e.offsetHeight).map(e=>e.dataset.di||'penutup').join()`), harus = { mempelai: 3, acara: 4, galeri: 2, foto: 1, ucapan: 1, kado: 2 }[u];
  if (tampil.split(',').length !== harus || tampil.split(',').some(x => x !== u && !(u === 'kado' && x === 'penutup'))) salah.push(`isi ${u} salah: ${tampil}`);
  const isi = async (tombol, siap, nama) => { await js(`document.querySelector('${tombol}').scrollIntoView({block:'center'})`); await sl(250); await potret(nama + '-formulir'); await ketuk(tombol); await sampai(siap); await sl(300); };
  if (u === 'acara') { await js(`document.querySelector('#rsvp-form').attend[0].click();document.querySelector('#rsvp-count').value='3'`); await isi('#rsvp-btn', `!document.querySelector('#rsvp-ok').hidden`, 'rsvp'); await sl(1300); await potret('rsvp-terkirim'); }
  if (u === 'galeri') { await js(`document.querySelector('.gal-open').scrollIntoView({block:'center'})`); await sl(300); await potret('foto-geser'); const y0 = await js(`document.querySelector('#isi').scrollTop`); await ketuk('.gal-open'); await sl(500); await js('history.back()'); await sl(500); if (Math.abs(await js(`document.querySelector('#isi').scrollTop`) - y0) > 60) salah.push('sesudah melihat foto, tamu tidak lagi di galeri'); if (await js(`document.querySelector('#lightbox').open||!document.querySelector('#lembar').classList.contains('naik')`)) salah.push('kembali dari foto besar ikut menutup lembar'); }
  if (u === 'ucapan') { await js(`document.querySelector('#wish-text').value='<img src=x onerror=alert(1)> Selamat ya'`); await isi('#wish-btn', `document.querySelector('.wish-list li p')?.textContent.includes('<img')`, 'ucapan'); if (await js(`!!document.querySelector('.wish-list img')`)) salah.push('kode jahat lolos'); await sl(1300); await potret('ucapan-terkirim'); }
  if (u === 'kado') await isi('#gift-btn', `!document.querySelector('#gift-ok').hidden`, 'kado');
  await js(`document.querySelector('#isi').scrollTop=1e5`); await sl(150); if (u !== 'ucapan') await potret(u + '-bawah');
}
await js('history.back()'); await sl(700); if (await js(`document.querySelector('#lembar').classList.contains('naik')`)) salah.push('tombol kembali tidak menutup lembar'); await potret('selesai');
await ketuk('#semua'); await sl(800); if (await js(`[...document.querySelectorAll('#main>.sec:not([hidden])')].some(e=>!e.offsetHeight)`)) salah.push('Semua info tidak lengkap'); await potret('semua'); await lebar('semua'); await ketuk('#tutup'); await sl(600);
const kirim = (fn) => kiriman.filter(x => x[0] === fn).map(x => x[1]);
const [r, w, h] = ['submit_rsvp', 'submit_wish', 'submit_gift'].map(kirim), sama = (o) => o?.p_slug === 'contoh-kampung-pesta' && o.p_code === 'k7x2' && o.p_name === NAMA;
if (r.length !== 1 || !sama(r[0]) || r[0].p_attend !== 'yes' || r[0].p_count !== 3) salah.push('kiriman RSVP salah: ' + JSON.stringify(r));
if (w.length !== 1 || !sama(w[0]) || !w[0].p_text.endsWith('Selamat ya')) salah.push('kiriman ucapan salah: ' + JSON.stringify(w));
if (h.length !== 1 || !sama(h[0]) || h[0].p_via !== 'transfer') salah.push('kiriman kado salah: ' + JSON.stringify(h));
if (kirim('undangan_buka').length !== 1) salah.push('pembukaan undangan tidak tercatat sekali');
if (!CARA) { // ketuk papan lantai di dekat tokoh -> jalan; ketuk "Langsung sampai" -> loncat
  const a = await js('KP.aku.p.join()'); await js(`KP.aku.p=[.6,-.847]`); await sl(2500); await potret('alun'); await titik(W / 2, H / 2 - 40); await sl(500); if (a === await js('KP.aku.p.join()')) salah.push('ketuk lantai tidak menjalankan tokoh'); await sl(1500); await js(`document.querySelector('#lembar').classList.contains('naik')&&document.querySelector('#tutup').click()`); await sl(500);
  await ketuk('#menu [data-ke="kado"]'); await sl(350); await ketuk('#lewati'); await sl(400); if (!await js(`document.querySelector('#lembar').classList.contains('naik')`)) salah.push('tombol Langsung sampai gagal');
  const f = await js(`new Promise(r=>{let n=0,a=performance.now();const g=()=>{n++;performance.now()-a>1500?r(Math.round(n/1.5)):requestAnimationFrame(g)};g()})`); console.log('gambar per detik (laptop):', f);
}
console.log(`${W}x${H}${CARA ? ' ' + CARA : ''}:`, salah.length ? 'GAGAL\n' + salah.join('\n') : 'OK'); ws.close(); ch.kill(); srv.close(); process.exit(salah.length ? 1 : 0);
