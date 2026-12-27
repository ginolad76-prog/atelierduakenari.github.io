/* Kampung Pesta (26 Des 2026): undangan yang dijelajahi. Peta 3D sudah dirender (RANCANGAN/undangan/kampung-pesta-main/bangun.py), tokoh tamu
   berjalan di atasnya (WebGL). Semua isi dan formulir tetap milik mesin undangan: #main dipindah ke dalam lembar, lalu tiap tempat hanya
   menampilkan bagiannya (data-di), jadi RSVP, ucapan, kado, kelompok tamu, dan kunci HP memakai jalur data yang sama dengan tema lain.
   tinggi.webp: R = tinggi permukaan (supaya tokoh tertutup tiang, tenda, pohon), G = air, B = bohlam. */
window.UNDANGAN_THEME = (() => {
'use strict';
const A = '../themes/kampung-pesta/a/';
document.body.insertAdjacentHTML('beforeend', `<canvas id="peta" aria-hidden="true"></canvas>
<div id="dalam"><div id="papan"></div><div id="atas"><b></b><button type="button" id="semua">Semua info</button></div>
  <button type="button" id="lewati">Langsung sampai</button><div id="sapa"></div><nav id="menu" aria-label="Tempat di kampung"></nav></div>
<div id="lembar" role="dialog"><button type="button" id="tutup" aria-label="Tutup"><svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>
  <div id="isi"><img class="kepala" alt="" hidden><div class="badan"><div class="kaki"></div></div></div></div>`);
const $ = s => document.querySelector(s), cos = Math.cos, sin = Math.sin, PI = Math.PI;
const YAW = 38 * PI / 180, PIT = 47 * PI / 180, CY = cos(YAW), SY = sin(YAW), CP = cos(PIT), SP = sin(PIT), LANTAI = .55, LEBAR = 14.0625, TINGGI = 25;
const keLayar = (x, y, z = LANTAI) => [x * CY + y * SY, (-x * SY + y * CY) * SP + z * CP];
const keLantai = (a, b) => { const v = (b - LANTAI * CP) / SP; return [a * CY - v * SY, a * SY + v * CY]; };
const HEMAT = matchMedia('(prefers-reduced-motion: reduce)').matches, TENANG = () => HEMAT || document.body.classList.contains('ad-diam'); // ad-diam = tombol jeda gerak
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tamu = () => $('#cover [data-bind=guest]').textContent;

/* ===== jalur papan: titik berdiri tiap tempat, lalu belokannya sampai jalan utama ===== */
const U = -.847;
const JALUR = {
  mempelai: [[-4.5, 5.0], [-4.4, 3.8], [-3.8, 3.1], [-3.8, U]],
  acara: [[-5.3, U]],
  galeri: [[3.0, 2.9], [2.95, 2.3], [2.95, U]],
  ucapan: [[.3, -6.1], [.3, -4.6], [-1.1, -4.45], [-1.1, U]],
  foto: [[5.95, -2.25], [5.3, -2.25], [5.3, U]],
  kado: [[3.6, -11.2], [4.3, -11.1], [4.3, -9.35], [3.4, -9.0], [3.4, -8.1], [7.85, -8.1]],
  gerbang: [[7.85, -9.2], [7.85, -8.1], [7.85, -2.25], [5.95, -2.25]]
};
const titik = [], sisi = [];
const nomor = ([x, y]) => { let i = titik.findIndex(t => Math.hypot(t[0] - x, t[1] - y) < .01); return i < 0 ? titik.push([x, y]) - 1 : i; };
Object.values(JALUR).forEach(j => j.map(nomor).forEach((n, i, a) => i && sisi.push([a[i - 1], n])));
nomor([.6, U]); const utama = titik.map((t, i) => [t, i]).filter(([t]) => t[1] === U).sort((a, b) => a[0][0] - b[0][0]).map(q => q[1]);
utama.forEach((n, i) => i && sisi.push([utama[i - 1], n]));
const jarak = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function terdekat(p) {
  let o = null;
  for (const [a, b] of sisi) {
    const A = titik[a], B = titik[b], d = [B[0] - A[0], B[1] - A[1]], t = Math.max(0, Math.min(1, ((p[0] - A[0]) * d[0] + (p[1] - A[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2))), q = [A[0] + d[0] * t, A[1] + d[1] * t], j = jarak(p, q);
    if (!o || j < o.j) o = { j, q, a, b };
  }
  return o;
}
function rute(p, q) {
  const s = terdekat(p), e = terdekat(q);
  if ((s.a === e.a && s.b === e.b) || jarak(s.q, e.q) < .01) return [s.q, e.q];
  const d = titik.map(() => Infinity), dari = [], sisa = new Set(titik.keys());
  for (const n of [s.a, s.b]) d[n] = jarak(s.q, titik[n]);
  while (sisa.size) {
    let u = -1; for (const n of sisa) if (u < 0 || d[n] < d[u]) u = n;
    sisa.delete(u);
    for (const [a, b] of sisi) { const v = a === u ? b : b === u ? a : -1; if (v >= 0) { const k = d[u] + jarak(titik[u], titik[v]); if (k < d[v]) { d[v] = k; dari[v] = u; } } }
  }
  let n = d[e.a] + jarak(titik[e.a], e.q) < d[e.b] + jarak(titik[e.b], e.q) ? e.a : e.b; const o = [e.q];
  while (n !== undefined) { o.unshift(titik[n]); n = dari[n]; }
  return [s.q, ...o].filter((t, i, a) => !i || jarak(t, a[i - 1]) > .01);
}

/* ===== tempat, dan bagian undangan yang dibuka di sana ===== */
const T = {
  mempelai: { bagian: 'hero quote couple', nama: 'Mempelai', papan: 'Sapa pengantin', di: [-4.5, 7.4, 3.6], gb: 'dekat-pelaminan', kecil: [598, 392, 62] },
  acara: { bagian: 'countdown schedule rsvp guide', nama: 'Acara', papan: 'Tenda akad', di: [-5.5, 1.1, 3.7], gb: 'dekat-akad', kecil: [232, 692, 74] },
  galeri: { bagian: 'story gallery', nama: 'Galeri', papan: 'Layar tancap', di: [2.61, 5.1, 3.2], gb: 'dekat-layar', kecil: [935, 712, 74] },
  foto: { bagian: 'kp-foto', nama: 'Foto', papan: 'Bilik foto', di: [6.42, -1, 3.1], gb: 'dekat-foto', kecil: [882, 1130, 78] },
  ucapan: { bagian: 'wishes', nama: 'Ucapan', papan: 'Pohon ucapan', di: [-.79, -5.65, 3.9], gb: 'dekat-pohon', kecil: [222, 1040, 104] },
  kado: { bagian: 'gift', nama: 'Kado', papan: 'Meja kado', di: [3.16, -9.5, 3.2], gb: 'dekat-kado', kecil: [250, 1440, 70] }
};
let URUT = Object.keys(T); // tempat tanpa isi (misalnya kado yang tidak diisi) dibuang di siapkanTempat()
const PANGGIL = ['Bapak', 'Ibu', 'Mas', 'Mbak'], utamaIsi = $('#main');
let pilihan = 0;

/* ===== WebGL ===== */
const kanvas = $('#peta'), gl = kanvas.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: true });
const VS = 'attribute vec2 p;uniform vec4 K;uniform vec2 C,Z;varying vec2 s,q;void main(){q=p;s=K.xy+p*K.zw;gl_Position=vec4((s-C)/Z,0,1);}';
const UV = 'precision highp float;varying vec2 s,q;uniform sampler2D G,H,O;uniform float t;vec2 uv(vec2 a){return vec2(a.x/14.0625+.5,.5-a.y/25.);}';
const FS_PETA = UV + `
float acak(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}
float riak(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(acak(i),acak(i+vec2(1,0)),f.x),mix(acak(i+vec2(0,1)),acak(i+1.),f.x),f.y);}
void main(){vec2 u=uv(s);vec3 h=texture2D(H,u).rgb;vec2 v=u;float air=h.g;
 if(air>.5&&t>0.){vec2 w=vec2(sin(s.y*7.+t*1.1+sin(s.x*3.+t*.7)),cos(s.x*5.-t*.9+s.y*4.))*vec2(.0022,.0011);if(texture2D(H,u+w).g>.5&&texture2D(H,u+w*2.).g>.5)v=u+w;}
 vec3 c=texture2D(G,v).rgb;
 if(air>.5&&t>0.){float k=riak(s*vec2(2.2,8.)+vec2(t*.35,t*.22))*riak(s*vec2(1.6,6.)-vec2(t*.27,-t*.18));c+=(c*.9+vec3(.03,.045,.075))*smoothstep(.45,.85,k);}
 if(h.b>.5&&t>0.)c*=.96+.05*sin(t*2.+s.x*1.7+s.y*.9);
 gl_FragColor=vec4(c,1.);}`;
// jenis 0 = tokoh, 1 = bayangan, 2 = lingkaran penanda, 3 = lentera di air, 4 = cahayanya di air
const FS_TOKOH = UV + `uniform vec4 S;uniform vec2 F;uniform float J;
void main(){float z=texture2D(H,uv(s)).r*6.-.2;
 if(J<.5){float naik=max(0.,(s.y-F.y)/${CP.toFixed(5)});if(z>.55+naik+.10)discard;vec4 c=texture2D(O,vec2(S.x+(q.x*.5+.5)*S.z,S.y+(.5-q.y*.5)*S.w));if(c.a<.01)discard;gl_FragColor=c;}
 else if(J>2.5){if(J>3.5){if(z>.12)discard;float r=length(q);gl_FragColor=vec4(vec3(1.,.50,.17)*S.x*pow(max(0.,1.-r),2.),0.);}
  else{float n=max(0.,(s.y-F.y)/${CP.toFixed(5)});if(z>n+.10)discard;vec4 c=texture2D(O,q*vec2(.5,-.5)+.5);if(c.a<.01)discard;gl_FragColor=c*S.x;}}
 else{if(abs(z-.54)>.07)discard;float r=length(q);if(J<1.5){float a=.5*smoothstep(1.,.25,r);gl_FragColor=vec4(0,0,0,a);}
  else{float a=smoothstep(.70,.76,r)*(1.-smoothstep(.90,.97,r));gl_FragColor=vec4(vec3(1.,.87,.62)*a,a);}}}`;
let PG = {}, TX = {};
function program(f) {
  const p = gl.createProgram();
  for (const [j, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(j); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); }
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); const u = {}; for (const n of ['K', 'C', 'Z', 'G', 'H', 'O', 't', 'S', 'F', 'J']) u[n] = gl.getUniformLocation(p, n); return { p, u };
}
const gambar = f => new Promise((ya, tidak) => { const i = new Image(); i.onload = () => ya(i); i.onerror = () => tidak(Error(f)); i.src = `${A}${f}.webp`; });
async function muat(f, tajam, pre) {
  if (TX[f]) return; const i = await gambar(f), x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!pre); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, pre ? gl.RGBA : gl.RGB, pre ? gl.RGBA : gl.RGB, gl.UNSIGNED_BYTE, i);
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, tajam ? gl.NEAREST : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, tajam ? gl.NEAREST : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  TX[f] = x;
}
function siapkan() {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  PG = { peta: program(FS_PETA), tokoh: program(FS_TOKOH) }; gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}

/* ===== keadaan ===== */
const aku = { p: [7.85, -9.2], arah: 0, jalan: null, jauh: 0, laju: 0, g: 0, kecil: 1 };
const lewat = [{ g: 4, a: [-3.2, -1.18], b: [4.6, -1.18], v: 1.5, k: .7, d: 0, jauh: 0, dir: 1 }, { g: 3, a: [2.7, 2.2], b: [2.7, -.5], v: .8, k: .9, d: 1, jauh: 0, dir: 1 }];
let kam = [0, 3.6], tinggi = TINGGI, mau = TINGGI, geser = null, mulai = false, tujuan = null, penanda = 0, buka = null, waktu = 0, kini = 0, jalanLoop = false;
const sudah = new Set();
// lentera teratai yang hanyut di air: [a, b] titik layar dari-ke. 6 sudah menyala; tiap tempat yang didatangi menyalakan 2 lagi
const LENTERA = [[-.2, -3.6, 2.6, -4.7], [1.3, 1.9, -.4, 2.5], [-3.6, -9.6, -.6, -10.2], [-2.6, 7.6, -4.0, 6.6], [3.6, -8.3, 5.4, -8.8], [5.8, .9, 6.6, -.2], [.9, -4.6, 2.6, -3.4], [-.3, .9, 1.0, 1.4], [-5.8, -9.0, -4.0, -10.9], [2.0, 3.6, 3.4, 3.0], [4.4, -10.4, 1.9, -10.9], [-6.4, 1.6, -5.9, 2.7],
  [-1.9, -4.5, -.4, -3.9], [-6.6, -3.4, -5.6, -4.3], [.3, -10.9, 2.0, -9.9], [5.0, 5.4, 5.6, 7.2], [-2.6, -8.9, -1.4, -9.3], [5.6, -6.0, 6.6, -7.2]].map(([a, b, c, d], i) => ({ a, b, c, d, f: i * 2.4, n: i < 6 ? 1 : 0 }));
const arah = (dx, dy) => ((Math.round((Math.atan2(dx, -dy) - YAW) / (PI / 4)) % 8) + 8) % 8;
const zumTinggi = () => { const a = kanvas.clientWidth / kanvas.clientHeight; return Math.min(12.5, LEBAR / a); };
const penuh = () => { const a = kanvas.clientWidth / kanvas.clientHeight; return Math.min(TINGGI, LEBAR / a); };

function jalanKe(q, saat) {
  const r = rute(aku.p, q), L = r.reduce((s, t, i) => i ? s + jarak(t, r[i - 1]) : 0, 0); tujuan = { q: r[r.length - 1], saat }; geser = null; penanda = 1;
  if (TENANG() || L < .05) { aku.p = r[r.length - 1]; aku.jalan = null; tiba(); return; }
  aku.jalan = r.slice(1); aku.laju = Math.max(2.5, L / 5); document.body.classList.add('berjalan');
}
function tiba() { aku.jalan = null; document.body.classList.remove('berjalan'); aku.arah = 0; penanda = 0; const s = tujuan && tujuan.saat; tujuan = null; if (s) s(); }
function langkah(o, dt) {
  let sisa = aku.laju * dt; aku.jauh += Math.min(sisa, 3.2 * dt);
  while (aku.jalan && sisa > 0) { const t = aku.jalan[0], d = jarak(aku.p, t); if (d > 1e-3) aku.arah = arah(t[0] - aku.p[0], t[1] - aku.p[1]); if (d <= sisa) { aku.p = t.slice(); sisa -= d; aku.jalan.shift(); if (!aku.jalan.length) return tiba(); } else { aku.p = [aku.p[0] + (t[0] - aku.p[0]) * sisa / d, aku.p[1] + (t[1] - aku.p[1]) * sisa / d]; sisa = 0; } }
}

function gambarTokoh(P, g, p, kol, brs, k) {
  if (!TX['tokoh-' + g]) return; const [a, b] = keLayar(p[0], p[1]), u = P.u;
  gl.uniform2f(u.F, a, b); gl.uniform1f(u.J, 1); gl.uniform4f(u.K, a, b, .34 * k, .34 * k * SP); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  const w = 240 / 184.32, h = 332 / 184.32, bawah = 46 / 184.32; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, TX['tokoh-' + g]);
  gl.uniform1f(u.J, 0); gl.uniform4f(u.K, a, b - bawah + h / 2, w / 2, h / 2); gl.uniform4f(u.S, kol / 14, brs / 8, 1 / 14, 1 / 8); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}
function lukis() {
  const dpr = Math.min(devicePixelRatio || 1, 2.5), w = Math.round(kanvas.clientWidth * dpr), h = Math.round(kanvas.clientHeight * dpr); if (kanvas.width !== w || kanvas.height !== h) { kanvas.width = w; kanvas.height = h; gl.viewport(0, 0, w, h); }
  gl.clearColor(.039, .082, .216, 1); gl.clear(gl.COLOR_BUFFER_BIT); const Z = [tinggi * w / h / 2, tinggi / 2], t = TENANG() ? 0 : waktu + .01;
  for (const n of ['peta', 'tokoh']) {
    const P = PG[n]; gl.useProgram(P.p); gl.uniform2f(P.u.C, kam[0], kam[1]); gl.uniform2f(P.u.Z, Z[0], Z[1]); gl.uniform1f(P.u.t, t); gl.uniform1i(P.u.G, 0); gl.uniform1i(P.u.H, 1); gl.uniform1i(P.u.O, 2);
    if (n === 'peta') { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, TX.peta); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, TX.tinggi); gl.uniform4f(P.u.K, 0, 0, LEBAR / 2, TINGGI / 2); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); continue; }
    if (TX.lentera) {
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, TX.lentera);
      for (const l of LENTERA) { if (l.n < .01) continue; const g = .5 - .5 * cos(waktu * .045 + l.f), a = l.a + (l.c - l.a) * g, b = l.b + (l.d - l.b) * g + .025 * sin(waktu * 1.3 + l.f), k = l.n * (.86 + .14 * sin(waktu * 5 + l.f * 3) * sin(waktu * 3.1 + l.f)); gl.uniform2f(P.u.F, a, b); gl.uniform4f(P.u.S, .62 * k, 0, 0, 0); gl.uniform1f(P.u.J, 4); gl.uniform4f(P.u.K, a, b, 1.15, .85); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.uniform4f(P.u.S, l.n, 0, 0, 0); gl.uniform1f(P.u.J, 3); gl.uniform4f(P.u.K, a, b + .068, .4, .4); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    }
    if (tujuan) { const [a, b] = keLayar(...tujuan.q), k = .42 + .06 * sin(waktu * 6); gl.uniform1f(P.u.J, 2); gl.uniform4f(P.u.K, a, b, k, k * SP); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    const semua = lewat.map(l => ({ g: l.g, p: [l.a[0] + (l.b[0] - l.a[0]) * l.d, l.a[1] + (l.b[1] - l.a[1]) * l.d], kol: TENANG() ? 12 : Math.floor(l.jauh / l.k * 12) % 12, brs: arah((l.b[0] - l.a[0]) * l.dir, (l.b[1] - l.a[1]) * l.dir), k: l.k }));
    if (mulai) semua.push({ g: aku.g, p: aku.p, kol: aku.jalan ? Math.floor(aku.jauh / 1.15 * 12) % 12 : (!buka && waktu % 7 < 1.6 ? 13 : 12), brs: aku.arah, k: 1 });
    semua.sort((a, b) => keLayar(...b.p)[1] - keLayar(...a.p)[1]).forEach(o => gambarTokoh(P, o.g, o.p, o.kol, o.brs, o.k));
  }
}
const papan = {};
function tataPapan() {
  const w = kanvas.clientWidth, h = kanvas.clientHeight, s = h / tinggi;
  for (const [k, el] of Object.entries(papan)) {
    const di = k === 'aku' ? [aku.p[0], aku.p[1], LANTAI + 2.2] : T[k].di, [a, b] = keLayar(...di), x0 = (a - kam[0]) * s + w / 2, y0 = h / 2 - (b - kam[1]) * s, y = k === 'aku' ? y0 : Math.max(y0, 166), l = el.offsetWidth / 2 + 8, x = k === 'aku' ? x0 : Math.max(l, Math.min(w - l, x0)), tampak = mulai && Math.abs(x - x0) < l * (k === 'aku' ? 1 : 1.6) && y0 > (k === 'aku' ? 120 : 166 - 2.6 * s) && y < h - 130;
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`; el.classList.toggle('ada', tampak);
  }
}
function putaran(ms) {
  if (!jalanLoop) return; const dt = Math.min(.05, (ms - kini) / 1000 || 0); kini = ms; waktu += dt;
  if (aku.jalan) langkah(null, dt);
  LENTERA.forEach((l, i) => { if (i < 6 + sudah.size * 2 && l.n < 1) l.n = Math.min(1, l.n + dt * .7); });
  if (!TENANG()) for (const l of lewat) { const L = jarak(l.a, l.b); l.d += l.dir * l.v * dt / L; l.jauh += l.v * dt; if (l.d > 1) { l.d = 1; l.dir = -1; } if (l.d < 0) { l.d = 0; l.dir = 1; } }
  const [a, b] = keLayar(...aku.p), k = TENANG() ? 1 : 1 - Math.exp(-dt * 3.2); mau = mulai ? zumTinggi() : penuh(); tinggi += (mau - tinggi) * (TENANG() ? 1 : 1 - Math.exp(-dt * 1.9));
  const t = mulai ? (geser || [a, b + (buka && !samping.matches ? -tinggi * .22 : sapaan() ? -1.1 : .9)]) : [0, 3.6]; kam[0] += (t[0] - kam[0]) * k; kam[1] += (t[1] - kam[1]) * k; if (mulai && tinggi < TINGGI * .8) batasi(kam);          // sampul: peta diturunkan supaya pelaminan tidak tertutup nama
  lukis(); tataPapan(); requestAnimationFrame(putaran);
}
function batasi(c) { const a = kanvas.clientWidth / kanvas.clientHeight, x = Math.max(0, LEBAR / 2 - tinggi * a / 2), y = Math.max(0, TINGGI / 2 - tinggi / 2); c[0] = Math.max(-x, Math.min(x, c[0])); c[1] = Math.max(-y, Math.min(y, c[1])); }
const hidupkan = () => { if (!jalanLoop && !document.hidden && gl && TX.peta) { jalanLoop = true; kini = performance.now(); requestAnimationFrame(putaran); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) jalanLoop = false; else hidupkan(); });

/* ===== lembar isi ===== */
const lembar = $('#lembar'), samping = matchMedia('(min-width:900px) and (min-height:521px)'); let asal = null;
const berikut = k => { const i = URUT.indexOf(k); return [...URUT.slice(i + 1), ...URUT.slice(0, i + 1)].find(n => !sudah.has(n)); };
const tujuNama = k => T[k].papan.toLowerCase().replace('sapa pengantin', 'pelaminan');
const sapaan = () => !sudah.size && !samping.matches && document.body.classList.contains('menyapa') && !aku.jalan; // kartu sambutan menutup bagian bawah layar
function sapa(k) { const n = berikut(k), e = $('#sapa'); document.body.classList.toggle('menyapa', !!n); if (!n) return; e.classList.toggle('awal', !sudah.size); e.innerHTML = `<p>Selamat datang! Pengantinnya sudah menunggu.</p><small>Ketuk tempat mana saja, atau mulai dari sini:</small><button class="tb${sudah.size ? ' terang' : ''}" data-ke="${n}">${sudah.size ? 'Lanjut' : 'Jalan'} ke ${tujuNama(n)}</button>`; }
function isikan(k) { // k = tempat, atau 'semua'
  const g = $('.kepala'), t = T[k]; g.hidden = !t || k === 'foto'; if (!g.hidden) { g.src = `${A}${t.gb}.webp`; g.alt = t.papan; }
  utamaIsi.dataset.tempat = k; let awal = true; utamaIsi.querySelectorAll('.sec').forEach(e => { const a = awal && e.offsetHeight > 0; e.toggleAttribute('data-awal', a); if (a) awal = false; }); // bagian teratas tanpa garis pemisah
  dispatchEvent(new Event('resize')); // mesin mengukur ulang nama panjang begitu bagiannya tampil
}
function bukaTempat(k) {
  buka = k; sudah.add(k); const lanjut = berikut(k), lengkap = sudah.size === URUT.length; document.body.classList.toggle('kiri', keLayar(...T[k].di)[0] > 0); sapa(k);
  utamaIsi.toggleAttribute('data-lengkap', lengkap); isikan(k);
  $('.kaki').innerHTML = `<span>${lengkap ? 'Seluruh kampung sudah kalian datangi, lentera di air menyala semua. Sampai jumpa di hari bahagia kami.' : `${sudah.size} dari ${URUT.length} tempat didatangi. Tiap tempat menyalakan lentera di air.`}</span>${lanjut ? `<button type="button" class="tb terang" data-ke="${lanjut}">Lanjut ke ${tujuNama(lanjut)}</button>` : ''}`;
  bukaLembar(T[k].papan); tandai();
}
function bukaLembar(nama) { if (!lembar.classList.contains('naik')) { asal = document.activeElement; history.pushState({ lembar: 1 }, ''); } lembar.setAttribute('aria-label', nama); lembar.classList.add('naik'); lembar.inert = false; $('#isi').scrollTop = 0; $('#tutup').focus({ preventScroll: true }); document.body.classList.add('membaca'); }
function turun() { if (!lembar.classList.contains('naik')) return; lembar.classList.remove('naik'); lembar.inert = true; buka = null; document.body.classList.remove('membaca'); if (asal && asal.focus) asal.focus({ preventScroll: true }); tandai(); }
const tutup = () => { if (history.state && history.state.lembar) history.back(); else turun(); };
addEventListener('popstate', e => { if (!(e.state && e.state.lembar)) turun(); }); // kembali dari foto besar tidak ikut menutup lembar
function ke(k) { if (!mulai) return; turunDiam(); if (!TX.peta) return bukaTempat(k); jalanKe(JALUR[k][0], () => bukaTempat(k)); tandai(k); }
function turunDiam() { if (history.state && history.state.lembar) history.replaceState(null, ''); turun(); }
function semua() { buka = 'semua'; document.body.classList.remove('kiri'); isikan('semua'); $('.kaki').innerHTML = ''; bukaLembar('Semua info'); }
function tandai(k = buka) { document.querySelectorAll('#menu button').forEach(b => { b.classList.toggle('kini', b.dataset.ke === k); b.classList.toggle('sudah', sudah.has(b.dataset.ke)); }); }
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('dialog[open]')) tutup(); });

document.addEventListener('click', e => {
  if (e.target.closest('.skip')) { e.preventDefault(); if (mulai) semua(); else $('#open').focus(); return; }
  const b = e.target.closest('[data-ke],[data-tokoh],#tutup,#semua,#lewati'); if (!b) return;
  if (b.dataset.ke) ke(b.dataset.ke);
  else if (b.dataset.tokoh) pilih(+b.dataset.tokoh);
  else if (b.id === 'tutup') tutup(); else if (b.id === 'semua') semua();
  else if (aku.jalan) { aku.p = aku.jalan[aku.jalan.length - 1].slice(); tiba(); }
});
function pilih(i) { pilihan = i; document.querySelectorAll('[data-tokoh]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.tokoh === i)); }
const tokohSiap = () => gl && TX.peta ? muat('tokoh-' + pilihan, 0, 1).catch(() => { }) : null; // tanpa tokoh, tempatnya tetap bisa dibuka
function masuk() {
  if (mulai) return;
  aku.g = pilihan; lewat[1].g = pilihan === 3 ? 0 : 3; mulai = true; document.body.classList.add('masuk'); $('#dalam').inert = false; hidupkan();
  setTimeout(() => { if (!buka && !aku.jalan && TX.peta) jalanKe([7.85, -5.2], () => sapa('')); else if (!TX.peta) sapa(''); }, TENANG() ? 0 : 1300);
  if (TX.peta) for (const f of ['tokoh-' + pilihan, 'lentera', 'tokoh-4', 'tokoh-' + lewat[1].g]) muat(f, 0, 1).catch(() => { });
}

/* ketuk = jalan, geser = lihat-lihat */
let tekan = null;
kanvas.addEventListener('pointerdown', e => { if (mulai && e.isPrimary) tekan = { x: e.clientX, y: e.clientY, c: kam.slice(), geser: false }; });
addEventListener('pointermove', e => { if (!tekan || !e.isPrimary) return; const dx = e.clientX - tekan.x, dy = e.clientY - tekan.y; if (!tekan.geser && Math.hypot(dx, dy) < 9) return; tekan.geser = true; const s = tinggi / kanvas.clientHeight; geser = [tekan.c[0] - dx * s, tekan.c[1] + dy * s]; batasi(geser); kam = geser.slice(); });
addEventListener('pointercancel', () => { tekan = null; });
addEventListener('pointerup', e => {
  if (!tekan || !e.isPrimary) return; const t = tekan; tekan = null; if (t.geser || e.target !== kanvas) return;
  const s = tinggi / kanvas.clientHeight, a = kam[0] + (e.clientX - kanvas.clientWidth / 2) * s, b = kam[1] - (e.clientY - kanvas.clientHeight / 2) * s;
  // kena sebuah tempat? ukur jarak ke tengah bangunannya di layar
  const kena = URUT.map(k => { const d = T[k].di, [x, y] = keLayar(d[0], d[1] - .6, 1.5); return [Math.hypot(a - x, b - y), k]; }).sort((p, q) => p[0] - q[0])[0]; if (kena[0] < 1.45) return ke(kena[1]);
  const q = keLantai(a, b); if (terdekat(q).j < 1.6) jalanKe(q, () => { });
});

/* ===== mulai ===== */
function siapkanTempat() {
  URUT = URUT.filter(k => T[k].bagian.split(' ').some(b => { const e = utamaIsi.querySelector('.sec.' + b); return e && !e.hidden; }));
  $('#menu').innerHTML = URUT.map(k => { const [x, y, r] = T[k].kecil, z = 52 / (2 * r); return `<button type="button" data-ke="${k}"><i style="background-size:${1080 * z}px auto;background-position:${-(x - r) * z}px ${-(y - r) * z}px"></i>${T[k].nama}</button>`; }).join('');
  for (const k of [...URUT, 'aku']) { const e = document.createElement(k === 'aku' ? 'span' : 'button'); e.className = 'papan' + (k === 'aku' ? ' aku' : ''); if (k !== 'aku') { e.type = 'button'; e.dataset.ke = k; e.tabIndex = -1; } e.textContent = k === 'aku' ? tamu() : T[k].papan; $('#papan').append(e); papan[k] = e; }
}
lembar.inert = true; $('#dalam').inert = true;
async function awal() { siapkan(); TX = {}; await Promise.all([muat('peta'), muat('tinggi', 1)]); await muat('tokoh-' + pilihan, 0, 1).catch(() => { }); if (!mulai) tinggi = penuh(); hidupkan(); document.body.classList.add('siap'); }
if (gl) {
  kanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); jalanLoop = false; }); kanvas.addEventListener('webglcontextrestored', () => awal().catch(() => { }));
  awal().catch(e => { console.error(e); document.body.classList.add('polos'); });
} else document.body.classList.add('polos');
window.KP = { rute, titik, aku, JALUR, T, terdekat, keLantai, keLayar, get kam() { return kam; }, get tinggi() { return tinggi; } }; // dibaca uji-kampung.mjs

return {
    // this style's own words after answering and while there are no wishes yet (engine.js KATA)
    kata: {
      hadir: ['Asyik, {nama} ikut pesta!', 'Lentera untuk {jumlah} orang menyala {tanggal}. Kalau jumlahnya berubah, tinggal ganti.'],
      tidak: ['Yah, belum bisa ikut, ya', 'Makasih sudah bilang, {nama}. Kalau mendadak bisa, ganti jawabannya, kami senang sekali.'],
      kosong: ['Pohonnya belum berbuah ucapan', 'Gantungkan satu untuk {pengantin}. Bebas, lucu juga boleh.'],
    },
  openLabel: 'Masuk ke kampung',
  // QR check-in = kartu tamu bergantung; kotak gelapnya jadi papan dermaga dilihat dari atas, matanya satu warna gelap supaya selalu terbaca iPad
  qr: window.DK_QR && {
    svg: { light: '#FFFDF8', gambar: DK_QR.hias({
      tinta: ['#5A1A34', '#6E2430'],
      titik: (x, y, ada) => `M${x + .02} ${y + (ada(0, -1) ? 0 : .04)}h.96v${ada(0, 1) ? (ada(0, -1) ? 1 : .96) : (ada(0, -1) ? .96 : .92)}h-.96z`,
      mata: `<path d="M-3-3h6v6h-6z" fill="none" stroke="#5A1A34"/><path d="M-1.5-1.5h3v3h-3z" fill="#5A1A34"/>`,
    }) },
    pasang: DK_QR.pasang({ kelas: 'qb-kartu', judul: 'Kartu Tamu Anda', teks: 'Tunjukkan QR di kartu ini ke petugas di pintu masuk. QR ini khusus untuk Anda.',
      atas: `<i class="qb-pita"></i><img class="qb-foto" src="${A}foto-0.webp" width="1080" height="1350" alt="" loading="lazy" decoding="async">` }),
  },
  adegan: { partikel: '' }, // airnya sudah bergerak, tanpa kelopak melayang
  cover(c, ev) {
    $('meta[name="theme-color"]').content = '#0B1C3F';
    c.querySelector('.cover-foto')?.remove(); c.classList.remove('ber-foto'); c.querySelector('.cover-kicker').hidden = true; // petanya sendiri yang jadi sampul
    const d = c.querySelector('.cover-inner'), atas = document.createElement('header'), bawah = document.createElement('div');
    atas.append(d.querySelector('.cover-to'), d.querySelector('.cover-names'), Object.assign(document.createElement('p'), { className: 'kp-tanggal', textContent: $('.date-line').textContent }));
    bawah.className = 'kp-bawah'; bawah.innerHTML = `<h2>Kalian datang sebagai siapa?</h2><div class="pilih">${PANGGIL.map((n, i) => `<button type="button" data-tokoh="${i}"><img src="${A}pilih-${i}.webp" alt="" width="180" height="290">${n}</button>`).join('')}</div>`;
    bawah.append($('#open')); d.append(atas, bawah); pilih(0);
    $('#atas b').textContent = ev.names.join(' & ');
  },
  async open() { // hanya bila gerak menyala; sinyal lemah tidak menahan tamu lebih dari 6 detik
    $('#open').textContent = 'Membuka gerbang…';
    await Promise.race([tokohSiap(), new Promise(ok => setTimeout(ok, 6000))]); masuk(); await new Promise(ok => setTimeout(ok, 650));
  },
  decorate(main, ev) {
    main.querySelector('.hero').append($('#hero-foto')); // namanya dulu, baru fotonya
    main.querySelector('.names').insertAdjacentHTML('afterend', '<p class="kp-sapa">Akhirnya kalian sampai di depan pelaminan. Terima kasih sudah menyempatkan datang.</p>');
    main.querySelector('.sec.share').insertAdjacentHTML('beforebegin', `<section class="sec kp-foto" aria-labelledby="h-kp-foto"><h2 id="h-kp-foto">Cekrek!</h2><p>${PANGGIL[pilihan]} sudah berfoto bersama pengantin.</p>
      <figure class="cetak"><img src="${A}foto-${pilihan}.webp" alt="Tokoh kalian berfoto bersama kedua mempelai di pelaminan" width="1080" height="1350" loading="lazy"><figcaption>${ev.names.map(esc).join(' &amp; ')}<br><span>${esc($('.date-line').textContent)}</span></figcaption></figure></section>`);
    const fotoKartu = main.querySelector('.qb-foto'); if (fotoKartu) fotoKartu.src = `${A}foto-${pilihan}.webp`; // tokoh yang dipilih tamu
    main.querySelector('.sec.rsvp').after(main.querySelector('.sec.guide')); // jawaban hadir lebih dekat ke jadwalnya
    for (const [k, t] of Object.entries(T)) t.bagian.split(' ').forEach(b => { main.querySelector('.sec.' + b).dataset.di = k; });
    siapkanTempat(); $('.badan').prepend(main); masuk();
  },
};
})();
