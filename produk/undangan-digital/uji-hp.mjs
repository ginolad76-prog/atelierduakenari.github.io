// Uji HP: membuka satu contoh di Chrome tanpa layar (375x812, mode demo), memotret tiap bagian, dan memeriksa:
// tidak ada error console, tidak ada yang melebar keluar layar, dan sampul berfoto tidak memuat lencana (lencana menutupi wajah).
// Pakai (server lokal di 127.0.0.1:8790 menyajikan folder produk/):
//   node produk/undangan-digital/uji-hp.mjs contoh-gebyok-asri [folder-keluaran] [dpr]
// Keluar dengan kode 1 bila ada yang gagal.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [slug = 'contoh-gebyok-asri', out = join(tmpdir(), 'uji-hp', slug), dpr = '1', u = 'k7x2'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const exe = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(exe, ['--headless=new', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'uf-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); const errs = [];
ws.onmessage = async (e) => {
  const m = JSON.parse(e.data);
  if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Fetch.requestPaused') send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from('window.UNDANGAN_CONFIG={};').toString('base64') });
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
};
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.value;
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }] });
const LEBAR = +(process.env.LEBAR || 375), TINGGI = +(process.env.TINGGI || 812); // LEBAR=390 / 430 for other phones
await send('Emulation.setDeviceMetricsOverride', { width: LEBAR, height: TINGGI, deviceScaleFactor: +dpr, mobile: true });
await send('Page.navigate', { url: `http://127.0.0.1:8790/undangan-digital/u/?e=${slug}&u=${u}` });
await sleep(4500);
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); writeFileSync(join(out, name + '.jpg'), Buffer.from(r.data, 'base64')); };
await shot('00-sampul');
const sampul = await ev(`({foto: !!document.querySelector('#cover.ber-foto, #cover.sampul-lengkung'), lencana: document.querySelectorAll('#cover .lencana').length})`);
await ev(`document.getElementById('open').click()`); await sleep(5000);
await ev(`document.querySelectorAll('.dlg-next,button').forEach(b=>{if(/Lanjut|Lewati|Tarik/.test(b.textContent))b.click()})`); await sleep(2800);
await shot('01-pembuka');
const secs = await ev(`[...document.querySelectorAll('main .sec')].filter(s=>!s.hidden&&s.offsetHeight).map(s=>s.className.split(' ').slice(1,2)[0])`);
let i = 2;
// Corner and floating controls (sound, pause, CONTOH, dress code, music) must not sit on visible text or buttons, and
// centred items (credit chip, share buttons, dress code) must really be centred (owner, 10 Des: "ada mereng").
const TINDIH = `(()=>{const W=innerWidth,H=innerHeight,ok=(e)=>{const c=getComputedStyle(e);return c.visibility!=='hidden'&&+c.opacity>0.05&&e.offsetParent!==null||c.position==='fixed'&&c.visibility!=='hidden'&&+c.opacity>0.05};
  const kotak=(e)=>e.getBoundingClientRect(),kena=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
  const atas=[...document.querySelectorAll('.bunyi-u,.ad-gerak,.contoh,.ad-dress,.music')].filter(e=>!e.hidden&&ok(e)&&kotak(e).width);
  const isi=[...document.querySelectorAll('main h1,main h2,main h3,main p,main label,main a.btn,main button,main img,.credit-isi')].filter(e=>{const r=kotak(e);return r.width&&r.bottom>0&&r.top<H&&ok(e)&&!e.closest('.sb-dek,[aria-hidden="true"],.nav-bawah')});
  // text: the glyphs' own boxes (a centred heading's element box spans the whole width); images and buttons: their box
  const bentuk=(e)=>{if(!e.matches('h1,h2,h3,p,label'))return [kotak(e)];const r=document.createRange();r.selectNodeContents(e);return [...r.getClientRects()].filter(x=>x.width>1)};
  const out=[];for(const a of atas)for(const b of isi)if(bentuk(b).some(x=>kena(kotak(a),x)))out.push('menimpa: '+a.className.split(' ')[0]+' di atas '+b.tagName+' '+(b.textContent||b.alt||'').trim().slice(0,24));
  for(const e of document.querySelectorAll('.credit-isi,.sec.share .btn,.ad-dress')){const r=kotak(e);if(!r.width||r.bottom<0||r.top>H||!ok(e))continue;const d=Math.round((r.left+r.right)/2-W/2);if(Math.abs(d)>2)out.push('tidak di tengah: '+e.className.split(' ')[0]+' geser '+d+'px')}
  return [...new Set(out)].slice(0,6)})()`;
const tindih = (await ev(TINDIH)).map((t) => `pembuka: ${t}`); // top of the page, controls showing
for (const c of secs.slice(1)) {
  await ev(`(()=>{const s=document.querySelector('main .sec.${c}');s.classList.add('ad-in');s.scrollIntoView({block:'start'})})()`); await sleep(2200);
  await shot(String(i++).padStart(2, '0') + '-' + c);
  tindih.push(...(await ev(TINDIH)).map((t) => `${c}: ${t}`));
}
// bottom of the page: the credit chip and the share buttons sit exactly in the middle
await ev(`scrollTo(0, document.body.scrollHeight)`); await sleep(1200);
tindih.push(...(await ev(TINDIH)).map((t) => `bawah: ${t}`));
const over = await ev(`[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>${LEBAR + 1}||r.left<-1)&&!e.closest('.fl-o,.ad-partikel,.ad-buka-scene,.jw-hias,.jw-buket,.sl-tekan,.lk-bunga,.hk-buket,.hk-ronce,.tm-mawar,.tm-walet,.bu-laut,.bu-kilap-w,.bu-udara,.bu-merak,.bu-sudut,.bu-hujan,.bu-kupu-lapis,.bu-taman,.bu-merak-sampul,.bu-sela,.bu-rumah-tutup,.bu-panggung,.kebun,.pk-sampul,.pk-panggung,.pk-lampion-baris,.pk-gerbang,.pk-sudut,.pk-hujan,.pk-kupu-lapis,.pk-ronce,.pk-awan,.jw-sela,.pk-sela,.pk-naskah,.pk-tutup-bebek,.pk-tutup-rumah,.pk-langit,.pk-kilau,.pk-serpih,.bu-sl,.jw-tutup-merak,.jw-tutup-rumah,.jw-serpih,.jw-pojok,.jw-naskah,.gj-pohon-ki,.gj-pohon-ka,.gj-kaki,.gj-untai,.gj-pojok-ki,.gj-pojok-ka,.gj-kupu,.gj-tangkai-ki,.gj-tangkai-ka,.gj-wayang,.gj-semak,.gj-potret-bunga,.fl-wayang,.fl-potret-bunga,.fl-semak,.fl-pohon-ki,.fl-pohon-ka,.sm-lengkung,.sm-lentera-ki,.sm-lentera-ka,.sm-pojok-ki,.sm-pojok-ka,.sm-rumpun-ki,.sm-rumpun-ka,.sm-kurma-ki,.sm-kurma-ka,.sm-cemara-ki,.sm-cemara-ka,.sm-kaki,.sm-kunang,.rk-untai,.rk-pojok-ki,.rk-pojok-ka,.rk-rumpun-ki,.rk-rumpun-ka,.rk-sulur,.rk-cemara-ki,.rk-cemara-ka,.rk-kaki,.rk-kupu,.fl-pulang,.kn-latar,.lightbox,.sb-dek,.cover,.skip,.hp')}).slice(0,8).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right))`);
const sw = await ev(`document.documentElement.scrollWidth`);
const galat = errs.filter((e) => !/favicon|adegan\/latar\.webp/.test(e));
const gagal = [...(secs.length ? [] : ['undangan tidak terbuka (server 8790 belum jalan?)']), ...galat.map((e) => `error: ${e}`), ...over.map((o) => `melebar: ${o}`), ...tindih, ...(sw > LEBAR ? [`scrollWidth ${sw}`] : []),
  ...(sampul.foto && sampul.lencana ? ['lencana di atas sampul berfoto'] : [])];
console.log(gagal.length ? `GAGAL ${slug}: ${gagal.join(' | ')}` : `OK ${slug}: ${secs.length} bagian, foto di ${out}`);
chrome.kill(); process.exit(gagal.length ? 1 : 0);
