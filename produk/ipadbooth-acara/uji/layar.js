/* iPadBooth Acara · layar kiosk (iPad atau HP). Satu aplikasi untuk dua mode:
   - MODE UJI: acara contoh Undangan Digital, hasil hanya di alat ini.
   - MODE ACARA: config.js terisi + "Pasang ke acara" (slug + kode perangkat bersama) → antrean offline ke R2 (kirim.js).
   Kamera: alat ini (depan/belakang) atau HP lain lewat WebRTC (PeerJS), foto resolusi penuh dari HP.
   Fitur mengikuti FITUR-200.md no. 93–125 dan bagian A; yang menyala tergantung events.config.paket. */
(function(){
"use strict";
const $=id=>document.getElementById(id);
const A=window.BoothAcara,K=window.BoothKamera,KO=window.BoothKomposisi,I=window.BoothInti;
const CFG=window.BOOTH_CONFIG||{},KR=window.BoothKirim;
const G=window.DKGerak||{sibuk:(b,f)=>Promise.resolve().then(f),goyang(){},layar(){},pop(){},detak(w,t){if(w)w.textContent=t},segel(){},kabar(){},getar(){}}; // produk/bersama/gerak.js
// Inisial pengantin untuk segel lilin sukses (Sekar & Wisnu -> S&W).
const inisial=()=>{const T=window.DK_TEMA,t=TEMA[S.acara];return (T&&t&&T.inisial(t.names).join("&"))||"dk"};
const AWALAN="dk-uji-",KOSONG="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

/* ---------- Acara contoh (satu ekosistem dengan Undangan Digital) ----------
   Tema dari events.theme; bila kosong, preset bersama produk/bersama/tema-preset.json sesuai gaya. */
const ACARA=["contoh-jawa","contoh-pixel","contoh-minimal","contoh-banjar","contoh-bugis","contoh-kutai-dayak","contoh-peranakan",
  "contoh-islami","contoh-cat-air","contoh-scrapbook","contoh-vinyl","contoh-pesta","contoh-ulang-tahun-anak","contoh-surat"];
// Paket contoh (chat utama): keliling + stand 3 jam; tambahan dinyalakan supaya semua fitur bisa dicoba.
const PAKET_CONTOH={"ipadbooth-acara":{pilihan:"keliling-stand",jam:3,tambahan:["video","cetak"]}};
const TEMA={};
let PRESET={};

function dariEvent(ev,style){ // events.config → bentuk yang dipakai booth
  const th=Object.assign({},PRESET[style]||{},ev.theme||{});
  if(!th.motif)th.motif=style;delete th.nama;
  return {names:ev.names,date:ev.date,timezone:ev.timezone,contoh:!!ev.is_sample,kredit:ev.kredit!==false,
    paket:ev.is_sample&&!(ev.paket||{})["ipadbooth-acara"]?Object.assign({},ev.paket,PAKET_CONTOH):ev.paket||null, // acara contoh selalu bisa dicoba
    theme:th,booth:Object.assign({},ev.booth||{})};
}
async function muatAcara(){
  try{PRESET=await (await fetch("../../bersama/tema-preset.json")).json()}catch(e){PRESET={}}
  await Promise.all(ACARA.map(async slug=>{
    try{const ev=await (await fetch(`../../undangan-digital/events/${slug}.json`)).json();TEMA[slug]=dariEvent(ev,ev.style)}catch(e){}
  }));
  if(!Object.keys(TEMA).length) // cadangan bila Undangan Digital tidak ikut diunggah
    TEMA.cadangan=dariEvent({names:["Laras","Bima"],date:"2027-02-14T10:00:00+08:00",is_sample:true},"jawa");
  const sel=$("tema");sel.textContent="";
  for(const k of ACARA.concat("cadangan").filter(k=>TEMA[k])){const o=document.createElement("option");o.value=k;o.textContent=TEMA[k].names.join(" & ");sel.appendChild(o)}
  return sel.options[0].value;
}
const NAMA_GAYA={single:"1 foto",strip2:"Strip 2",strip3:"Strip 3",strip4:"Strip 4",grid4:"Kolase 4",receipt:"Struk",poster:"Poster film",tiket:"Tiket konser"};

const S={tema:null,gaya:"single",sumber:null,mirror:false,peer:null,conn:null,kode:null,tunggu:{},sibuk:false,kunci:null,
  urlHasil:null,urlVideo:null,hasil:null,paket:null,tambahan:[],hitung:3,overlay:{},acara:null};
const ACR={pasang:null};

function layar(id){for(const s of document.querySelectorAll(".layar")){const tampil=s.id===id;if(tampil&&s.hidden)G.layar(s);s.hidden=!tampil}kunciLayar()}
function galat(t){const p=$("galat-awal");p.textContent=t;p.hidden=!t;if(t)G.goyang(p)}
async function kunciLayar(){try{if(!S.kunci&&navigator.wakeLock){S.kunci=await navigator.wakeLock.request("screen");S.kunci.onrelease=()=>{S.kunci=null}}}catch(e){}}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")kunciLayar()});

/* ---------- Tema & paket ---------- */
async function pakaiTema(nama){
  const t=TEMA[nama];S.acara=nama;
  window.DK_TEMA.terapkan(t.theme); // satu acara = satu tema (produk/bersama/tema.js)
  terapkanPaket(t.paket);
  // Kredit "dibuat oleh dua kenari" + watermark "dk" mati bila events.config.kredit === false (KONVENSI, FITUR 2 & 120).
  const booth=Object.assign({},t.booth,t.kredit?{}:{hide_brand:true});
  S.tema=A.temaDariAcara(Object.assign({},t,{booth}));
  $("judul-acara").textContent=S.tema.config.title;
  const u=A.urlFont(S.tema);
  if(u&&!document.querySelector(`link[href="${u}"]`)){const l=document.createElement("link");l.rel="stylesheet";l.href=u;document.head.appendChild(l)}
  $("pita").textContent=ACR.pasang?(t.contoh?"CONTOH · ":"ACARA · ")+S.tema.config.title:(t.contoh?"CONTOH · MODE UJI · hasil hanya di alat ini":"MODE UJI");
  S.overlay={};S.warna=null;isiGaya();
}
/* Paket (events.config.paket["ipadbooth-acara"]): keliling = kru membawa iPad ke tamu (kamera belakang, 1 foto, hitung 2);
   stand = booth tetap (kamera depan atau HP di tripod, strip, hitung 3); keliling-stand = semua. null = mode uji tanpa paket. */
const NAMA_PAKET={keliling:"Keliling",stand:"Stand","keliling-stand":"Keliling + Stand"};
const SUMBER_PAKET={keliling:["environment"],stand:["user","hp"],"keliling-stand":["user","environment","hp"]};
function terapkanPaket(semua){
  const info=$("paket-info"),pilih=document.querySelector(".pilih");
  S.paket=semua?semua["ipadbooth-acara"]||null:null;S.hitung=3;S.tambahan=[];
  for(const b of document.querySelectorAll(".opsi"))b.hidden=false;
  pilih.hidden=false;$("sub-awal").hidden=false;info.hidden=true;
  if(!semua)return;
  if(!S.paket||!SUMBER_PAKET[S.paket.pilihan]){
    pilih.hidden=true;$("sub-awal").hidden=true;info.hidden=false;
    info.textContent="iPadBooth tidak termasuk paket acara ini. Hubungi admin Dua Kenari bila ini keliru.";return}
  const m=S.paket.pilihan,boleh=SUMBER_PAKET[m];
  S.tambahan=(S.paket.tambahan||[]).filter(t=>typeof t==="string");
  for(const b of document.querySelectorAll(".opsi"))b.hidden=!boleh.includes(b.dataset.sumber);
  if(m==="keliling"){S.hitung=2;S.gaya="single"}else S.gaya="single"; // kru awam: 1 foto lebar muat keluarga/rombongan; strip tetap bisa dipilih
  info.textContent=`Paket ${NAMA_PAKET[m]}`+(S.paket.jam?` · ${S.paket.jam} jam`:"")+(S.tambahan.length?` · tambahan: ${S.tambahan.join(", ")}`:"");info.hidden=false;
}
/* Warna foto (gaya galeri, referensi pemilik). Bawaan dari events.config.booth.filter, pilihan kru diingat per acara. */
const kunciWarna=()=>"dk.booth.warna."+S.acara;
function warnaAktif(){
  if(!S.warna){let w=null;try{w=localStorage.getItem(kunciWarna())}catch(e){}
    S.warna=I.FILTER[w]?w:(I.FILTER[S.tema.config.filter]?S.tema.config.filter:"asli")}
  return S.warna;
}
function isiWarna(id,saatPilih){
  const box=$(id),aktif=warnaAktif();box.textContent="";
  const daftar=I.FILTER_GALERI.includes(aktif)?I.FILTER_GALERI:[aktif].concat(I.FILTER_GALERI);
  for(const w of daftar){const b=document.createElement("button");b.type="button";b.role="radio";b.textContent=I.FILTER[w].nama;
    b.setAttribute("aria-checked",String(w===aktif));
    b.onclick=()=>{S.warna=w;try{localStorage.setItem(kunciWarna(),w)}catch(e){}isiWarna(id,saatPilih);G.pop(box.querySelector('[aria-checked="true"]'));if(saatPilih)saatPilih(w)};box.appendChild(b)}
  const f=I.FILTER[aktif];$("vid").style.filter=f.css||"none"; // pratinjau kira-kira; hasil akhir diproses per piksel
  $("cermin").style.setProperty("--vinyet",String(f.vinyet||0));
}
function isiGaya(){
  isiWarna("warna");
  const box=$("gaya");box.textContent="";
  if(!S.tema.layouts.includes(S.gaya))S.gaya=S.tema.layouts[0];
  for(const g of S.tema.layouts){const b=document.createElement("button");b.type="button";b.role="radio";b.textContent=NAMA_GAYA[g]||g;
    b.setAttribute("aria-checked",String(g===S.gaya));b.onclick=()=>{S.gaya=g;isiGaya();G.pop(box.querySelector('[aria-checked="true"]'))};box.appendChild(b)}
  const vid=S.tambahan.includes("video")&&S.sumber!=="hp"&&!!K.mimeRekam();
  const s=I.tataLetak(S.gaya).slots[0];$("cermin").style.setProperty("--rasio",(s.w/s.h).toFixed(4)); // semua kotak foto dalam satu bingkai sama bentuknya
  $("video-sakelar").hidden=!vid;if(!vid)$("pakai-video").checked=false;
}
async function siapFont(){
  const f=[S.tema.ui.fontDisplay,S.tema.ui.fontBody,"DM Serif Display","Jost"].filter(Boolean);
  try{await Promise.all(f.flatMap(n=>[document.fonts.load(`400 40px "${n}"`),document.fonts.load(`600 40px "${n}"`)]))}catch(e){}
}
// Bingkai PNG unggahan pemilik per gaya (events.config.booth.frames). Gagal dimuat = tanpa bingkai, booth tetap jalan.
// Ubin monogram dari tema acara (data SVG), dimuat sekali per acara. Gagal = tanpa monogram.
async function monogramImg(){
  const u=S.tema.config.monogram;if(!u)return null;
  if(S.monoUrl!==u){S.monoUrl=u;S.monoImg=await KO.muatGambar(u).catch(()=>null)}
  return S.monoImg;
}
async function bingkaiPng(layout){
  const u=S.tema.frames[layout];if(!u)return null;
  if(!(layout in S.overlay))S.overlay[layout]=await KO.muatGambar(u).catch(()=>null);
  return S.overlay[layout];
}

/* ---------- Kamera alat ini ---------- */
const KUNCI_KAMERA="dk.booth.kamera";
async function kameraSendiri(hadap){
  try{await K.buka($("vid"),hadap)}catch(e){
    galat(e.kode==="izin"?"Kamera tidak diizinkan. Buka pengaturan browser, izinkan kamera, lalu coba lagi.":
      e.kode==="tidak-ada"?"Kamera ini tidak ditemukan di alat ini.":"Kamera tidak bisa dibuka: "+e.message);return}
  S.sumber=hadap;S.mirror=hadap==="user";try{localStorage.setItem(KUNCI_KAMERA,hadap)}catch(e){} // nyala ulang = langsung ke booth
  $("sumber-info").textContent=hadap==="user"?"Kamera depan alat ini":"Kamera belakang alat ini";
  masukBooth();
}

/* ---------- Kamera HP lain ---------- */
function buatKode(){const h="ABCDEFGHJKMNPQRSTUVWXYZ23456789",b=new Uint8Array(6);crypto.getRandomValues(b);return [...b].map(v=>h[v%h.length]).join("")}
function status(t){$("status-sambung").textContent=t}
function tutupPeer(){try{S.conn&&S.conn.close()}catch(e){}try{S.peer&&S.peer.destroy()}catch(e){}S.peer=S.conn=null}
function kameraHp(){
  if(typeof Peer==="undefined"){galat("Fitur kamera HP butuh internet. Sambungkan alat ini ke WiFi/hotspot lalu muat ulang.");return}
  K.tutup();tutupPeer();layar("l-sambung");
  S.kode=buatKode();$("kode").textContent=S.kode;
  const url=new URL("kamera.html?k="+S.kode,location.href).href;
  const q=qrcode(0,"M");q.addData(url);q.make();$("qr").innerHTML=q.createSvgTag({cellSize:4,margin:0,scalable:true});
  status("Menyiapkan sambungan…");
  const p=S.peer=new Peer(AWALAN+S.kode);
  p.on("open",()=>status("Siap. Pindai QR dengan HP kamera."));
  p.on("error",e=>{
    if(e.type==="unavailable-id")return kameraHp(); // kode bentrok, buat ulang
    status(e.type==="network"||e.type==="server-error"||e.type==="socket-error"?"Tidak tersambung ke internet. Cek WiFi/hotspot.":"Gangguan sambungan: "+e.type)});
  p.on("disconnected",()=>{if(S.peer===p&&!p.destroyed)try{p.reconnect()}catch(e){}});
  p.on("connection",c=>{
    if(S.conn&&S.conn.open)S.conn.close(); // satu HP kamera saja
    S.conn=c;c.on("data",terimaData);
    c.on("close",()=>{if(S.conn===c&&S.sumber==="hp"){$("sumber-info").textContent="HP kamera terputus";$("ke").textContent="HP terputus. Buka lagi halaman kamera di HP."}});
  });
  p.on("call",call=>{
    status("HP tersambung, menunggu gambar…");call.answer();
    call.on("stream",async st=>{
      const v=$("vid");v.srcObject=st;v.muted=true;await v.play().catch(()=>{});
      S.sumber="hp";$("sumber-info").textContent="Kamera HP · kode "+S.kode;$("ke").textContent="";masukBooth();
    });
  });
}
function terimaData(d){
  if(!d||typeof d!=="object")return;
  if(d.t==="info"){S.mirror=!!d.depan;$("cermin").classList.toggle("balik",S.mirror)}
  if(d.t==="foto"&&S.tunggu[d.id]){S.tunggu[d.id](d.buf);delete S.tunggu[d.id]}
}
// Minta foto resolusi penuh dari HP; bila tidak datang 8 detik, ambil bingkai video yang diterima.
async function jepretHp(){
  const v=$("vid");if(!S.conn||!S.conn.open)return K.jepret(v);
  const id=Math.random().toString(36).slice(2);
  const buf=await new Promise(ok=>{S.tunggu[id]=ok;S.conn.send({t:"jepret",id});setTimeout(()=>{if(S.tunggu[id]){delete S.tunggu[id];ok(null)}},8000)});
  if(!buf)return K.jepret(v);
  try{return await createImageBitmap(new Blob([buf],{type:"image/jpeg"}))}catch(e){return K.jepret(v)}
}

/* ---------- Status alat: sinyal, antrean, sewa, baterai (FITUR 11, 110, 123) ---------- */
const ST={antre:0,galat:null,baterai:null};
function kunciSewa(){return "dk.booth.sewa."+(ACR.pasang?ACR.pasang.slug:S.acara)}
function mulaiSewa(){try{if(!localStorage.getItem(kunciSewa()))localStorage.setItem(kunciSewa(),String(Date.now()))}catch(e){}}
function sisaSewa(){
  if(!S.paket||!S.paket.jam)return null;let t0=null;try{t0=Number(localStorage.getItem(kunciSewa()))}catch(e){}
  if(!t0)return null;return S.paket.jam*3600e3-(Date.now()-t0);
}
function jam(ms){const m=Math.max(0,Math.round(Math.abs(ms)/60000));return `${Math.floor(m/60)}j ${String(m%60).padStart(2,"0")}m`}
function segarStatus(){
  const on=navigator.onLine,bag=[on?"● Online":"● Offline"];
  if(ACR.pasang)bag.push(ST.antre?`${ST.antre} foto menunggu`:"semua terkirim");
  const s=sisaSewa();if(s!=null)bag.push(s>0?`sisa sewa ${jam(s)}`:`lewat ${jam(s)} dari paket`);
  if(ST.baterai!=null)bag.push(`baterai ${ST.baterai}%`);
  const el=$("sinyal");el.textContent=bag.join(" · ");
  el.classList.toggle("waspada",!on||(s!=null&&s<15*60e3)||(ST.baterai!=null&&ST.baterai<=20));
}
addEventListener("online",segarStatus);addEventListener("offline",segarStatus);setInterval(segarStatus,30000);
(async()=>{try{if(navigator.getBattery){const b=await navigator.getBattery();const f=()=>{ST.baterai=b.charging?null:Math.round(b.level*100);segarStatus()};b.onlevelchange=b.onchargingchange=f;f()}}catch(e){}})();

/* ---------- Booth ---------- */
function masukBooth(){galat("");$("cermin").classList.toggle("balik",S.mirror);isiGaya();segarStatus();layar("l-booth")}
const tidur=ms=>new Promise(r=>setTimeout(r,ms));
// Bunyi hitung mundur (tanpa file): bip tiap angka, nada tinggi saat jepret. Lansia/anak tahu kapan senyum tanpa membaca.
const BUNYI={ctx:null};
function bunyi(hz,ms){try{const c=BUNYI.ctx||(BUNYI.ctx=new (window.AudioContext||window.webkitAudioContext)());if(c.state==="suspended")c.resume();
  const o=c.createOscillator(),g=c.createGain();o.frequency.value=hz;g.gain.setValueAtTime(0.25,c.currentTime);g.gain.exponentialRampToValueAtTime(0.001,c.currentTime+ms/1000);
  o.connect(g).connect(c.destination);o.start();o.stop(c.currentTime+ms/1000)}catch(e){}}
async function hitungMundur(n){const h=$("hitung");for(let i=n;i>0;i--){G.detak(h,String(i));bunyi(660,180);await tidur(900)}G.detak(h,"");bunyi(1320,260)}
function kilat(){const k=$("kilat");k.classList.add("on");requestAnimationFrame(()=>requestAnimationFrame(()=>k.classList.remove("on")))}
// Cahaya redup (FITUR 109): K.terang (mesin bersama); gelap = layar putih sebagai lampu untuk kamera depan.

async function mulai(){
  if(S.sibuk)return;S.sibuk=true;$("mulai").disabled=true;mulaiSewa();
  let rek=null;
  try{
    const n=I.LAYOUT[S.gaya].shots,shots=[],v=$("vid");
    const gelap=K.terang(v)<0.3;
    if($("pakai-video").checked&&S.sumber!=="hp")rek=K.rekam(); // klip gerak di sekitar foto pertama
    for(let i=0;i<n;i++){
      $("ke").textContent=n>1?`Foto ${i+1} dari ${n}`:"";
      await hitungMundur(S.hitung);
      if(gelap&&S.mirror){$("kilat").classList.add("lampu");await tidur(250)} // layar jadi lampu untuk selfie
      kilat();
      shots.push(S.sumber==="hp"?await jepretHp():K.jepret(v));
      $("kilat").classList.remove("lampu");
      if(i===0&&rek){await tidur(700);S.videoMentah=await rek.selesai();rek=null}
      if(i<n-1)await tidur(500);
    }
    $("ke").textContent="Merangkai…";
    await siapFont();
    const atur=Object.assign({filter:warnaAktif()},gelap?{brightness:1.25,contrast:1.06,saturation:1.04}:{});
    const o={layout:S.gaya,shots,config:S.tema.config,mirror:S.mirror,tanggal:true,lang:"id",waktu:new Date(),atur,overlay:await bingkaiPng(S.gaya),monogram:await monogramImg()};
    const cv=KO.rangkai(o);
    const blob=await KO.keJpeg(cv,0.86); // 0.86: hemat kuota, tetap tajam untuk cetak 4x6 (FITUR 122)
    S.hasil={blob,cv,o,video:null,mentah:S.videoMentah};S.videoMentah=null;
    if(S.hasil.mentah&&n===1&&gifAktif())S.hasil.klip=StrukHidup.ambilKlip(S.hasil.mentah); // dibaca sekarang supaya "Pakai" tidak menunggu
    if(S.hasil.mentah){$("ke").textContent="Membuat video berbingkai…";S.hasil.video=await videoBerbingkai(S.hasil.mentah,cv,o).catch(()=>null)}
    tampilTinjau();
  }catch(e){$("ke").textContent="";G.kabar("Foto gagal: "+(e.message||e)+". Ketuk Mulai untuk mencoba lagi.","galat")}
  finally{if(rek)rek.batal();S.sibuk=false;$("mulai").disabled=false}
}

/* Video gerak berbingkai (FITUR 102): klip diputar ulang ke kanvas di dalam kotak foto pertama, di atas hasil berbingkai,
   lalu direkam lagi. Setengah resolusi supaya ringan di iPad. */
async function videoBerbingkai(mentah,cv,o){
  const mime=K.mimeRekam();if(!mime||!mentah)return null;
  const L=I.tataLetak(o.layout),sk=0.5,s=L.slots[0];
  const c=document.createElement("canvas");c.width=Math.round(L.w*sk);c.height=Math.round(L.h*sk);const x=c.getContext("2d");
  const v=document.createElement("video");v.muted=true;v.playsInline=true;v.src=URL.createObjectURL(mentah);
  await new Promise((ok,gagal)=>{v.onloadeddata=ok;v.onerror=()=>gagal(new Error("video"));setTimeout(ok,3000)});
  const rec=new MediaRecorder(c.captureStream(24),{mimeType:mime,videoBitsPerSecond:2000000}),potong=[];
  rec.ondataavailable=e=>{if(e.data&&e.data.size)potong.push(e.data)};
  const css=(I.FILTER[(o.atur||{}).filter]||{}).css||"none"; // warna video: ctx.filter bila didukung (Chrome); Safari tanpa warna
  const gambar=()=>{x.drawImage(cv,0,0,c.width,c.height);
    if(v.videoWidth){const p=I.potongCover(v.videoWidth,v.videoHeight,s.w,s.h);x.save();if("filter" in x)x.filter=css;
      if(o.mirror){x.translate((s.x+s.w)*sk,s.y*sk);x.scale(-1,1);x.drawImage(v,p.sx,p.sy,p.sw,p.sh,0,0,s.w*sk,s.h*sk)}
      else x.drawImage(v,p.sx,p.sy,p.sw,p.sh,s.x*sk,s.y*sk,s.w*sk,s.h*sk);x.restore()}
    if(o.overlay)x.drawImage(o.overlay,0,0,c.width,c.height)};
  gambar();rec.start(250);await v.play().catch(()=>{});
  await new Promise(ok=>{const t=setInterval(()=>{gambar();if(v.ended||v.currentTime>=(v.duration||3)-0.05){clearInterval(t);ok()}},40);setTimeout(()=>{clearInterval(t);ok()},6000)});
  await new Promise(ok=>{rec.onstop=ok;rec.stop()});URL.revokeObjectURL(v.src);
  const b=new Blob(potong,{type:I.mimeDasar(mime)});return b.size>1000?b:null;
}

/* ---------- Tinjau → pakai (FITUR 105) ---------- */
function tampilTinjau(){
  if(S.urlHasil)URL.revokeObjectURL(S.urlHasil);if(S.urlVideo)URL.revokeObjectURL(S.urlVideo);
  S.urlHasil=URL.createObjectURL(S.hasil.blob);$("hasil-img").src=S.urlHasil;
  const hv=$("hasil-vid");
  if(S.hasil.video){S.urlVideo=URL.createObjectURL(S.hasil.video);hv.src=S.urlVideo;hv.hidden=false;$("hasil-img").hidden=true;hv.play().catch(()=>{})}
  else{hv.hidden=true;hv.removeAttribute("src");$("hasil-img").hidden=false;S.urlVideo=null}
  isiWarna("warna-tinjau",gantiWarnaHasil);$("warna-tinjau").hidden=false;
  $("aksi-tinjau").hidden=false;$("aksi-selesai").hidden=true;$("qr-tamu").hidden=true;$("f-wa").hidden=true;$("catatan-uji").hidden=true;
  $("ke").textContent="";layar("l-hasil");
}
/* Ganti warna setelah foto diambil: rangkai ulang dari jepretan asli (tanpa foto ulang). */
async function gantiWarnaHasil(w){
  const h=S.hasil;if(!h||S.sibuk)return;S.sibuk=true;$("pakai").disabled=true;
  try{h.o.atur=Object.assign({},h.o.atur,{filter:w});h.cv=KO.rangkai(h.o);h.blob=await KO.keJpeg(h.cv,0.86);
    if(h.mentah)h.video=await videoBerbingkai(h.mentah,h.cv,h.o).catch(()=>null);tampilTinjau()}
  finally{S.sibuk=false;$("pakai").disabled=false}
}
function pakai(){return G.sibuk($("pakai"),simpanHasil).then(()=>G.segel(inisial(),"tersimpan"),e=>{$("warna-tinjau").hidden=false;G.kabar("Foto belum tersimpan: "+(e.message||e),"galat")})}
/* GIF di halaman hasil tamu (../gif.js, mesin yang sama dengan booth Koi): cetakan kecil dititipkan di dalam berkas fotonya.
   Beberapa foto bergiliran pindah kotak; satu foto memakai klip geraknya. Bawaan nyala, dimatikan per acara di dasbor. */
function gifAktif(){return !!window.BoothGif&&!!window.StrukHidup&&!(S.paket&&S.paket.gif===false)}
async function titipGif(h){
  if(!gifAktif())return h.blob;const o=h.o,n=o.shots.length;
  if(n>1)return BoothGif.titip(h.blob,k=>KO.rangkai(Object.assign({},o,{shots:o.shots.map((_,i)=>o.shots[(i+k)%n])})),n,BoothGif.JEDA_FOTO,10e6);
  const K=h.klip?await h.klip.catch(()=>[]):[],m=Math.min(8,K.length);if(m<4)return h.blob;
  const jarak=K.length>=16?2:1,awal=K.length-1-(m-1)*jarak;
  return BoothGif.titip(h.blob,k=>KO.rangkai(Object.assign({},o,{shots:[K[awal+k*jarak]]})),m,BoothGif.JEDA_KLIP,10e6);
}
async function simpanHasil(){
  const h=S.hasil;if(!h)throw new Error("tidak ada foto");$("warna-tinjau").hidden=true;
  if(ACR.pasang&&!h.gif){h.blob=await titipGif(h);h.gif=true}
  {
    await simpanFoto({id:crypto.randomUUID(),acara:S.acara,gaya:S.gaya,t:Date.now(),blob:h.blob,video:h.video||null,sembunyi:false});
    $("unduh").href=S.urlHasil;$("cetak").hidden=!S.tambahan.includes("cetak");
    S.linkTamu=null;
    if(ACR.pasang){ // mode acara: antre unggah ke R2, QR tamu langsung (aktif begitu foto terkirim)
      const {id,share}=await KR.tambah({slug:ACR.pasang.slug,code:ACR.pasang.code,blob:h.blob,kind:"foto",layout:S.gaya,ext:"jpg"});
      if(h.video)await KR.tambah({slug:ACR.pasang.slug,code:ACR.pasang.code,blob:h.video,kind:"video",layout:S.gaya,ext:/mp4/.test(h.video.type)?"mp4":"webm"});
      S.linkTamu=new URL((CFG.hasilUrl||"../m/")+`?f=${id}&s=${encodeURIComponent(share)}`,location.href).href;
      const q=qrcode(0,"M");q.addData(S.linkTamu);q.make();$("qr-hasil").innerHTML=q.createSvgTag({cellSize:4,margin:0,scalable:true});
      $("qr-tamu").hidden=false;
    }else $("catatan-uji").hidden=false;
    $("ke-wa").hidden=!S.linkTamu;
    $("aksi-tinjau").hidden=true;$("aksi-selesai").hidden=false;G.layar($("aksi-selesai"));
  }
}
// Cetak di tempat (FITUR 113): AirPrint/printer dari dialog cetak browser, ukuran 4x6 inci.
function cetak(){$("cetak-img").src=S.linkTamu&&S.hasil&&S.hasil.cv?cetakanQr(S.hasil.cv,S.linkTamu):S.urlHasil;document.body.classList.add("mencetak");setTimeout(()=>{window.print();document.body.classList.remove("mencetak")},300)}
// QR bawa pulang kecil di sudut kiri bawah cetakan (kanan bawah = merek kecil dk). Lebar ±0,6 inci di 300 dpi supaya tetap terpindai.
function cetakanQr(cv,link){
  const c=document.createElement("canvas");c.width=cv.width;c.height=cv.height;const x=c.getContext("2d");x.drawImage(cv,0,0);
  const q=qrcode(0,"M");q.addData(link);q.make();const n=q.getModuleCount(),uk=Math.max(170,Math.round(c.width*0.15)),m=uk/n,p=Math.round(uk*0.08),
    lbl=Math.round(uk*0.16),X=Math.round(c.width*0.03),Y=c.height-Math.round(c.width*0.03)-uk-p*2-lbl;
  x.fillStyle="#fff";x.fillRect(X,Y,uk+p*2,uk+p*2+lbl);x.fillStyle="#111";
  for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(q.isDark(r,k))x.fillRect(X+p+k*m,Y+p+r*m,Math.ceil(m),Math.ceil(m));
  x.font=`600 ${Math.round(lbl*0.62)}px Jost,system-ui,sans-serif`;x.textAlign="center";x.textBaseline="middle";
  x.fillText("Unduh di rumah",X+p+uk/2,Y+p*1.4+uk+lbl/2,uk+p);
  return c.toDataURL("image/jpeg",0.92);
}
// Kirim ke WhatsApp tamu (FITUR 114): hanya link hasil, nomor diketik dengan izin tamu dan tidak disimpan.
function kirimWa(e){
  e.preventDefault();let no=$("wa-no").value.replace(/\D/g,"");if(no.startsWith("0"))no="62"+no.slice(1);
  if(!S.linkTamu)return G.kabar("Link foto belum siap.","galat");
  if(!/^62\d{8,13}$/.test(no)){G.goyang($("wa-no"));G.kabar("Nomor WhatsApp belum benar. Contoh: 0812 3456 7890","galat");$("wa-no").focus();return}
  location.href=`https://wa.me/${no}?text=`+encodeURIComponent(`Foto booth dari ${S.tema.config.title}: ${S.linkTamu}`);
}

/* ---------- Galeri acara di alat ini (IndexedDB) ----------
   shortcut: galeri & slideshow hanya dari alat ini; slideshow semua tablet butuh r2-sign GET untuk kode perangkat (diminta ke chat utama). */
const DB={buka:null};
function db(){return DB.buka||(DB.buka=new Promise((ok,gagal)=>{const r=indexedDB.open("dk-uji-booth",1);
  r.onupgradeneeded=()=>r.result.createObjectStore("foto",{keyPath:"id"});r.onsuccess=()=>ok(r.result);r.onerror=()=>gagal(r.error)}))}
async function simpanFoto(rec){try{const d=await db();await new Promise((ok,gagal)=>{const t=d.transaction("foto","readwrite");t.objectStore("foto").put(rec);t.oncomplete=ok;t.onerror=()=>gagal(t.error)})}catch(e){}}
async function semuaFoto(){try{const d=await db();return await new Promise((ok,gagal)=>{const r=d.transaction("foto").objectStore("foto").getAll();r.onsuccess=()=>ok(r.result.sort((a,b)=>b.t-a.t));r.onerror=()=>gagal(r.error)})}catch(e){return []}}
const fotoAcara=async()=>(await semuaFoto()).filter(f=>f.acara===S.acara);
const urlGaleri=[];
function lepasUrl(){while(urlGaleri.length)URL.revokeObjectURL(urlGaleri.pop())}
async function bukaGaleri(){
  lepasUrl();const kisi=$("kisi");kisi.textContent="";
  const semua=await fotoAcara(),tampil=semua.filter(f=>!f.sembunyi).length,vid=semua.filter(f=>f.video).length;
  const gaya={};for(const f of semua)gaya[f.gaya]=(gaya[f.gaya]||0)+1;
  const top=Object.entries(gaya).sort((a,b)=>b[1]-a[1])[0];
  $("galeri-info").textContent=semua.length?`${semua.length} foto · ${vid} video · ${tampil} tampil di slideshow`+(top?` · gaya favorit: ${NAMA_GAYA[top[0]]||top[0]}`:""):
    "Belum ada foto untuk acara ini. Ambil foto dulu di booth.";
  for(const f of semua){
    const fig=document.createElement("figure");fig.className=f.sembunyi?"sembunyi":"";
    const im=document.createElement("img");const u=URL.createObjectURL(f.blob);urlGaleri.push(u);im.src=u;im.alt="Foto booth";
    const b=document.createElement("button");b.type="button";b.textContent=f.sembunyi?"Tampilkan":"Sembunyikan";
    b.onclick=async()=>{f.sembunyi=!f.sembunyi;await simpanFoto(f);bukaGaleri();G.kabar(f.sembunyi?"Foto disembunyikan dari slideshow.":"Foto tampil lagi di slideshow.","sukses")};
    fig.append(im,b);kisi.appendChild(fig);
  }
  $("mulai-slide").disabled=!tampil;$("buat-poster").disabled=!tampil;
  layar("l-galeri");
}
/* Slideshow TV (FITUR 107/111): mode acara + ada sinyal = foto SEMUA tablet acara dari server
   (booth_gallery → r2-sign get dengan kode perangkat), diperbarui tiap menit; selain itu foto alat ini. */
const SL={timer:null,segar:null,i:0,daftar:[],url:null};
async function daftarServer(){
  const rows=await KR.rpc("booth_gallery",{p_slug:ACR.pasang.slug,p_code:ACR.pasang.code,p_since:null});
  const files=rows.filter(r=>r.kind==="foto").map(r=>r.r2_key).slice(0,200);if(!files.length)return [];
  const r=await fetch(CFG.r2SignUrl,{method:"POST",headers:{"Content-Type":"application/json",apikey:CFG.supabaseKey,Authorization:"Bearer "+CFG.supabaseKey},
    body:JSON.stringify({mode:"get",slug:ACR.pasang.slug,product:"ipadbooth-acara",key:ACR.pasang.code,files})});
  if(!r.ok)throw new Error("r2-sign "+r.status);
  const {urls}=await r.json();return files.map(f=>({url:urls[f]})).filter(x=>x.url);
}
async function isiSlide(){
  if(ACR.pasang&&navigator.onLine)try{const d=await daftarServer();if(d.length){SL.daftar=d;return}}catch(e){}
  SL.daftar=(await fotoAcara()).filter(f=>!f.sembunyi);
}
async function mulaiSlide(){
  await isiSlide();if(!SL.daftar.length)return;
  SL.i=0;$("slide-nama").textContent=S.tema.config.title;layar("");$("l-slide").hidden=false;
  try{await document.documentElement.requestFullscreen()}catch(e){}
  const ganti=()=>{if(!SL.daftar.length)return;const im=$("slide-img"),f=SL.daftar[SL.i++%SL.daftar.length];im.classList.add("pudar");
    setTimeout(()=>{if(SL.url){URL.revokeObjectURL(SL.url);SL.url=null}
      if(f.url)im.src=f.url;else{SL.url=URL.createObjectURL(f.blob);im.src=SL.url}im.classList.remove("pudar")},400)};
  ganti();SL.timer=setInterval(ganti,5000);SL.segar=setInterval(isiSlide,60000);
}
function tutupSlide(){clearInterval(SL.timer);clearInterval(SL.segar);SL.timer=SL.segar=null;$("l-slide").hidden=true;if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});bukaGaleri()}

/* Poster kenangan otomatis (FITUR 125): hingga 12 foto tampil dalam satu kertas 4x6 bertema acara. */
async function posterKenangan(){
  const daftar=(await fotoAcara()).filter(f=>!f.sembunyi).slice(0,12);if(!daftar.length)return;
  await siapFont();
  const c=S.tema.config,W=1200,H=1800,cv=KO.kanvas(W,H),x=cv.getContext("2d");
  x.fillStyle=c.paper;x.fillRect(0,0,W,H);
  const kol=daftar.length>6?3:2,bar=Math.ceil(daftar.length/kol),m=60,atas=230,g=20;
  const w=(W-2*m-(kol-1)*g)/kol,h=Math.min((H-atas-m-140-(bar-1)*g)/bar,w*1.5);
  for(let i=0;i<daftar.length;i++){
    const im=await createImageBitmap(daftar[i].blob),X=m+(i%kol)*(w+g),Y=atas+Math.floor(i/kol)*(h+g),p=I.potongCover(im.width,im.height,w,h);
    x.drawImage(im,p.sx,p.sy,p.sw,p.sh,X,Y,w,h);x.strokeStyle=c.accent;x.lineWidth=3;x.strokeRect(X,Y,w,h);
  }
  x.fillStyle=c.ink;x.textAlign="center";x.font=`400 84px ${c.fontDisplay||"Georgia,serif"}`;x.fillText(c.title,W/2,130,W-2*m);
  x.font=`400 34px ${c.fontDisplay||"Georgia,serif"}`;x.fillText(c.subtitle||"",W/2,185,W-2*m);
  if(c.merek!==false){x.font="500 24px Jost,system-ui,sans-serif";x.globalAlpha=.7;x.fillText("dibuat oleh dua kenari",W/2,H-50);x.globalAlpha=1}
  const b=await KO.keJpeg(cv,0.9),a=document.createElement("a");a.href=URL.createObjectURL(b);a.download="poster-kenangan.jpg";
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

/* ---------- Mode acara (database dua-kenari + R2) ----------
   Aktif bila config.js terisi dan perangkat dipasang dengan slug + kode perangkat bersama (event_devices). */
const KUNCI_PASANG="dk.booth.pasang";
function bacaPasang(){try{return JSON.parse(localStorage.getItem(KUNCI_PASANG)||"null")}catch(e){return null}}
async function pasangAcara(slug,code){
  const ev=await KR.rpc("booth_event",{p_slug:slug,p_code:code});
  if(!ev)throw new Error("Alamat acara atau kode perangkat salah, atau acara belum aktif.");
  TEMA[slug]=dariEvent(Object.assign({},ev.config||{},{paket:(ev.config||{}).paket||{}}),ev.style);
  const sel=$("tema");sel.textContent="";const o=document.createElement("option");o.value=slug;o.textContent=(TEMA[slug].names||[slug]).join(" & ");sel.appendChild(o);
  $("tema-label").hidden=true;
  ACR.pasang={slug,code};try{localStorage.setItem(KUNCI_PASANG,JSON.stringify(ACR.pasang))}catch(e){}
  $("p-lepas").hidden=false;$("ke-kru").textContent="Menu kru";$("f-pasang").querySelector(".tombol.emas").textContent="Pasang ulang";
  await pakaiTema(slug);
}
async function siapAcara(){
  if(!KR.aktif(CFG))return false;
  KR.mulai(CFG);$("ke-kru").textContent="Menu kru: pasang ke acara";
  KR.dengar(s=>{ST.antre=s.menunggu;ST.galat=s.galat;segarStatus();
    $("antrean").textContent=s.menunggu?`${s.menunggu} foto menunggu sinyal untuk dikirim`+(s.galat?` (terakhir: ${s.galat})`:""):`Semua foto terkirim (${s.terkirim})`});
  const p=bacaPasang();
  if(p)try{await pasangAcara(p.slug,p.code);return true}catch(e){galat("Belum bisa membuka acara "+p.slug+": "+e.message+" Foto tetap bisa diambil; coba pasang ulang lewat Menu kru saat ada sinyal.")}
  return false;
}
$("f-pasang").onsubmit=e=>{e.preventDefault();galat("");$("p-galat").hidden=true;
  const slug=$("p-slug").value.trim().toLowerCase(),code=$("p-kode").value.trim().toLowerCase();
  if(!slug||!code){G.goyang(!slug?$("p-slug"):$("p-kode"));return}
  G.sibuk($("f-pasang").querySelector(".tombol.emas"),()=>pasangAcara(slug,code)).then(()=>{$("d-kru").close();G.kabar("Booth terpasang ke acara.","sukses")},x=>{$("p-galat").textContent=x.message;$("p-galat").hidden=false;G.goyang($("f-pasang"))})};
$("p-lepas").onclick=()=>{try{localStorage.removeItem(KUNCI_PASANG)}catch(e){}location.reload()};

/* ---------- Menu kru (FITUR 17): di mode acara dikunci dengan kode perangkat, supaya tamu tidak keluar dari booth ---------- */
function bukaMenuKru(){
  const d=$("d-kru"),kunci=!!ACR.pasang;
  $("pin-label").hidden=!kunci;$("pin-ok").hidden=!kunci;$("kru-aksi").hidden=kunci;$("pin-galat").hidden=true;$("p-galat").hidden=true;$("pin").value="";
  $("f-pasang").hidden=kunci||!KR.aktif(CFG);
  d.showModal();if(kunci)$("pin").focus();
}
$("f-pin").onsubmit=e=>{e.preventDefault();
  if($("pin").value.trim().toLowerCase()===ACR.pasang.code){$("kru-aksi").hidden=false;$("f-pasang").hidden=!KR.aktif(CFG);$("pin-label").hidden=true;$("pin-ok").hidden=true}
  else{$("pin-galat").textContent="Kode salah.";$("pin-galat").hidden=false;G.goyang($("pin"));$("pin").select()}};
$("kru-tutup").onclick=()=>$("d-kru").close();
for(const b of document.querySelectorAll("[data-kru]"))b.onclick=async()=>{
  $("d-kru").close();const a=b.dataset.kru;
  if(a==="kamera"){K.tutup();tutupPeer();S.sumber=null;layar("l-awal")}
  if(a==="galeri")bukaGaleri();
  if(a==="layar")try{await document.documentElement.requestFullscreen()}catch(e){G.kabar("Layar penuh tidak didukung browser ini. Di iPad: Bagikan → Tambah ke Layar Utama.","info")}
};

/* ---------- Sambungan tombol ---------- */
$("ke-galeri").onclick=bukaGaleri;
$("ke-kru").onclick=bukaMenuKru;
$("tutup-galeri").onclick=()=>{lepasUrl();layar(S.sumber?"l-booth":"l-awal")};
$("mulai-slide").onclick=mulaiSlide;
$("tutup-slide").onclick=tutupSlide;
$("buat-poster").onclick=posterKenangan;
for(const b of document.querySelectorAll(".opsi"))b.onclick=()=>{galat("");const s=b.dataset.sumber;s==="hp"?kameraHp():kameraSendiri(s)};
$("tema").onchange=e=>pakaiTema(e.target.value);
$("mulai").onclick=mulai;
// Satu tangan (FITUR 104): ketuk di mana saja pada gambar kamera untuk mulai.
$("cermin").onclick=()=>{if(!S.sibuk)mulai()};
$("pakai").onclick=pakai;
$("ulang").onclick=()=>{S.hasil=null;layar("l-booth")};
$("lagi").onclick=()=>{S.hasil=null;layar("l-booth")};
$("cetak").onclick=()=>{
  const C=window.BoothCetak,h=S.hasil;
  if(h&&h.o.layout==="receipt"&&C&&C.didukung())return cetakStruk(); // dari booth toko: struk ke printer thermal Bluetooth
  G.kabar("Membuka dialog cetak 4×6…","info");cetak()};
// Struk ke printer thermal Bluetooth (mesin bersama cetak.js), QR foto tamu ikut tercetak bila sudah ada.
async function cetakStruk(){
  const C=window.BoothCetak,b=$("cetak");if(S.mencetak)return;S.mencetak=true;b.disabled=true;
  C.mulai(); // sambung printer sekarang, sebelum await (Bluefy menolak requestDevice setelah menunggu)
  try{let qr=null;
    if(S.linkTamu){const q=qrcode(0,"M");q.addData(S.linkTamu);q.make();qr=new Image();
      qr.src="data:image/svg+xml,"+encodeURIComponent(q.createSvgTag({cellSize:6,margin:2}));await qr.decode().catch(()=>{})}
    G.kabar("Mencetak struk…","info");await C.cetak(S.hasil.cv,qr,"Pindai untuk foto",1);G.kabar("Struk tercetak","sukses");
  }catch(e){C.log(e);G.kabar("Printer belum tersambung. Nyalakan printer, lalu ketuk Cetak lagi.","galat")}
  finally{S.mencetak=false;b.disabled=false}}
$("ke-wa").onclick=()=>{$("f-wa").hidden=false;$("wa-no").focus()};
$("f-wa").onsubmit=kirimWa;
$("ganti").onclick=bukaMenuKru;
/* Tombol fisik (kru awam): tombol besar USB/Bluetooth, clicker presentasi, atau remote shutter mode Android mengirim
   Enter/Spasi/PageDown/panah kanan/volume. Satu tombol menjalankan seluruh alur: jepret → pakai → foto berikutnya.
   iPad tidak meneruskan tombol volume ke halaman web; pakai tombol yang mengirim Enter/Spasi/PageDown. */
const TOMBOL_FISIK=new Set(["Enter"," ","PageDown","ArrowRight","AudioVolumeUp","VolumeUp","MediaPlayPause","Unidentified"]);
document.addEventListener("keydown",e=>{
  if(!TOMBOL_FISIK.has(e.key)||e.repeat||document.querySelector("dialog[open]")||/^(INPUT|TEXTAREA|SELECT)$/.test((e.target||{}).tagName||""))return;
  const tampak=id=>!$(id).hidden;
  if(tampak("l-booth")){e.preventDefault();if(!S.sibuk)mulai()}
  else if(tampak("l-hasil")){e.preventDefault();if(!$("aksi-tinjau").hidden){if(!S.sibuk)pakai()}else{S.hasil=null;layar("l-booth")}}
});
$("batal-sambung").onclick=()=>{tutupPeer();layar("l-awal")};
if("serviceWorker" in navigator)navigator.serviceWorker.register("../sw.js",{scope:"../"}).catch(()=>{}); // PWA + buka offline (FITUR 18)
muatAcara().then(async awal=>{const terpasang=await siapAcara();if(!terpasang)await pakaiTema(awal);segarStatus();
  // Mode kiosk: alat yang sudah dipasang ke acara langsung membuka booth dengan kamera terakhir (tanpa setelan di lokasi).
  let k=null;try{k=localStorage.getItem(KUNCI_KAMERA)}catch(e){}
  if(terpasang&&(k==="user"||k==="environment")&&!document.querySelector(`.opsi[data-sumber="${k}"]`).hidden)kameraSendiri(k)});
})();
