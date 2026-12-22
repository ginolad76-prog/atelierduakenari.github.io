/* MESIN BERSAMA iPadBooth (sumber: repo Dua Kenari, disalin ke Koi lewat salin-mesin.mjs). */
/* iPadBooth · cetak struk ke printer thermal Bluetooth 80 mm / 58 mm (ESC/POS, mis. iWare portable).
   Web Bluetooth: Chrome Android/laptop, dan iPad lewat browser Bluefy (Safari iPad tidak mendukung Bluetooth di web).
   Gambar diubah ke hitam-putih selebar area cetak (80 mm = 576 titik, 58 mm = 384 titik @203 dpi) dengan dithering,
   lalu dikirim sebagai GS v 0. Ukuran kertas: BOOTH_CONFIG.kertasMm (bawaan 80). */
(function(g){
"use strict";
const KERTAS={80:576,58:384};
// Ukuran kertas: pilihan kru di layar hasil (diingat di alat ini) → BOOTH_CONFIG.kertasMm → 80 mm.
const KUNCI_KERTAS="booth.kertasMm";
function kertas(){let m=null;try{m=Number(localStorage.getItem(KUNCI_KERTAS))}catch(e){}
  if(KERTAS[m])return m;const o=Number(g.BOOTH_STRUK_MM);if(KERTAS[o])return o; // setelan pemilik (booth_settings.print.struk_mm)
  const c=Number(((typeof window!=="undefined"&&window.BOOTH_CONFIG)||{}).kertasMm);return KERTAS[c]?c:80}
function aturKertas(mm){if(!KERTAS[mm])return;try{localStorage.setItem(KUNCI_KERTAS,String(mm))}catch(e){}}
const lebar=()=>KERTAS[kertas()];

/* rgba (Uint8ClampedArray) w x h → byte ESC/POS: reset, gambar raster per 24 baris, majukan kertas. */
/* Mutu foto thermal (203 dpi, 1 bit). Tiap foto: level otomatis (persentil isi, kertas putih diabaikan), gamma otomatis
   (rata-rata wajah ke ~0,60; 0,68 membuat wajah terlalu putih, uji 6 Des 2026; karena kertas thermal cenderung gelap), unsharp mask 3x3, lalu dithering:
   halus = Floyd–Steinberg serpentine (tanpa pola cacing/pita, kulit lembut); tajam = unsharp kuat + Atkinson;
   kontras = level lebih ketat + Atkinson (foto gelap/latar ramai). Pilihan pemilik: booth_settings.print.mutu. */
const MUTU={halus:{usm:0.6,clip:0.01,ke:"fs"},tajam:{usm:0.8,clip:0.01,ke:"atkinson"},kontras:{usm:0.7,clip:0.03,ke:"fs",kontras:1.25}};
function olah(rgba,w,h,m){const n=w*h,v=new Float32Array(n),isi=[];
  for(let i=0;i<n;i++){const a=rgba[i*4+3]/255;v[i]=255-(255-(0.299*rgba[i*4]+0.587*rgba[i*4+1]+0.114*rgba[i*4+2]))*a;if(v[i]<235)isi.push(v[i])}
  if(isi.length<n*0.02)return v; // hampir semua kertas/teks: biarkan
  isi.sort((a,b)=>a-b);const lo=isi[Math.floor(isi.length*m.clip)],hi=Math.max(lo+1,isi[Math.floor(isi.length*(1-m.clip))-1]);
  // gamma diukur di tengah gambar (wajah biasanya di tengah): foto melawan cahaya, wajah tetap terang
  let jml=0,c=0;for(let y=Math.floor(h*0.15);y<h*0.6;y++)for(let x=Math.floor(w*0.3);x<w*0.7;x++){const t=v[y*w+x];if(t<235){jml+=Math.min(1,Math.max(0,(t-lo)/(hi-lo)));c++}}
  const rata=Math.min(0.9,Math.max(0.1,c?jml/c:0.5)),gm=Math.min(1.8,Math.max(0.4,Math.log(0.6)/Math.log(rata))),k=m.kontras||1;
  for(let i=0;i<n;i++){if(v[i]>=235){v[i]=255;continue}if(v[i]<6){v[i]=0;continue} // tinta template (hitam murni): tetap pekat, tidak ikut ditaburi titik
    let t=Math.min(1,Math.max(0,(v[i]-lo)/(hi-lo)));t=Math.pow(t,gm);t=Math.min(1,Math.max(0,(t-0.5)*k+0.5));v[i]=t*254}
  // Kontras lokal (radius besar, integral image): wajah melawan cahaya terangkat tanpa membuat latar terang jadi putih semua.
  {const r=Math.max(4,Math.round(Math.min(w,h)/20)),I2=new Float64Array((w+1)*(h+1));
    for(let y=0;y<h;y++){let baris=0;for(let x=0;x<w;x++){baris+=v[y*w+x];I2[(y+1)*(w+1)+x+1]=I2[y*(w+1)+x+1]+baris}}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(v[i]>=255||v[i]<=0)continue; // tinta hitam murni (teks, QR) tidak diubah
      const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1);
      const rata=(I2[y1*(w+1)+x1]-I2[y0*(w+1)+x1]-I2[y1*(w+1)+x0]+I2[y0*(w+1)+x0])/((x1-x0)*(y1-y0));
      v[i]=Math.min(254,Math.max(0,v[i]+0.45*(v[i]-rata)+(rata<90?0.25*(90-rata):0)))}} // bagian gelap diangkat sedikit
  if(m.usm){const b=new Float32Array(n);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,c=0;
      for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=h)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=w)continue;s+=v[yy*w+xx];c++}}
      b[y*w+x]=s/c}
    for(let i=0;i<n;i++)if(v[i]<255&&v[i]>0)v[i]=Math.min(254,Math.max(0,v[i]+m.usm*(v[i]-b[i])))}
  return v}
function dither(rgba,w,h,mutu){const m=MUTU[mutu||g.BOOTH_MUTU]||MUTU.tajam,abu=olah(rgba,w,h,m);
  for(let y=0;y<h;y++){const kiri=y%2===0; // serpentine: arah bolak-balik tiap baris
    for(let j=0;j<w;j++){const x=kiri?j:w-1-j,d=kiri?1:-1,i=y*w+x,lama=abu[i],baru=lama<128?0:255,e=lama-baru;abu[i]=baru;
      const tambah=(xx,yy,f)=>{if(xx>=0&&xx<w&&yy<h)abu[yy*w+xx]+=e*f};
      if(m.ke==="atkinson"){tambah(x+d,y,1/8);tambah(x+2*d,y,1/8);tambah(x-d,y+1,1/8);tambah(x,y+1,1/8);tambah(x+d,y+1,1/8);tambah(x,y+2,1/8)}
      else{tambah(x+d,y,7/16);tambah(x-d,y+1,3/16);tambah(x,y+1,5/16);tambah(x+d,y+1,1/16)}}}
  return abu}
function escpos(rgba,w,h){const abu=dither(rgba,w,h);
  const bw=Math.ceil(w/8),keluar=[0x1b,0x40]; // ESC @
  // Blok raster besar (256 baris): printer mencetak tiap blok utuh tanpa berhenti-mulai. Blok 24 baris + data BLE yang
  // lebih lambat dari kepala cetak = garis putih melintang di foto (terlihat di uji ODI ZM03, 4 Des 2026).
  for(let y0=0;y0<h;y0+=256){const n=Math.min(256,h-y0);
    keluar.push(0x1d,0x76,0x30,0,bw&255,bw>>8,n&255,n>>8); // GS v 0
    for(let y=y0;y<y0+n;y++)for(let bx=0;bx<bw;bx++){let b=0;
      for(let k=0;k<8;k++){const x=bx*8+k;if(x<w&&abu[y*w+x]===0)b|=0x80>>k}keluar.push(b)}
  }
  keluar.push(0x1b,0x64,4); // ESC d 4: majukan 4 baris supaya bisa disobek
  return new Uint8Array(keluar);
}

/* Kanvas struk (+ QR di bawahnya) → kanvas 384 titik. qrSvgUrl: data URL gambar QR (opsional). */
async function siapkan(cv,qrGambar,teksQr,mm){
  const L=KERTAS[mm]||lebar(),k=L/384,s=L/cv.width,h1=Math.round(cv.height*s),q=qrGambar?Math.round(240*k):0,h=h1+(q?q+Math.round(70*k):0);
  const c=document.createElement("canvas");c.width=L;c.height=h;const x=c.getContext("2d");
  x.fillStyle="#fff";x.fillRect(0,0,L,h);x.drawImage(cv,0,0,L,h1);
  if(q){x.imageSmoothingEnabled=false;x.drawImage(qrGambar,(L-q)/2,h1+10,q,q);
    x.fillStyle="#000";x.font=`600 ${Math.round(20*k)}px system-ui,sans-serif`;x.textAlign="center";x.fillText(teksQr||"",L/2,h1+q+Math.round(44*k),L-20)}
  return c;
}

// Layanan BLE printer thermal. Urutan PRIORITAS = pasangan service -> characteristic tulis yang sudah terbukti
// (ODI ZM03 "Printer001": 18f0/2af1, juga 49535343 & e7810a71). Lainnya dicari otomatis.
// UUID ditulis lengkap (teks): Bluefy iPhone menolak requestDevice seketika bila ada UUID berupa angka (diuji 4 Des 2026).
const PRIORITAS=[["000018f0-0000-1000-8000-00805f9b34fb","00002af1-0000-1000-8000-00805f9b34fb"],["49535343-fe7d-4ae5-8fa9-9fafd205e455","49535343-8841-43f4-a8d4-ecbe34729bb3"],
  ["e7810a71-73ae-499d-8c15-faa9aef0c3f2","bef8d6c9-9c21-4c9e-b632-bd58c1009f9f"]];
const LAYANAN=["000018f0-0000-1000-8000-00805f9b34fb","0000ff00-0000-1000-8000-00805f9b34fb","0000ffe0-0000-1000-8000-00805f9b34fb","0000fee7-0000-1000-8000-00805f9b34fb","0000ae30-0000-1000-8000-00805f9b34fb","e7810a71-73ae-499d-8c15-faa9aef0c3f2","49535343-fe7d-4ae5-8fa9-9fafd205e455"];
const SARING=[{namePrefix:"Printer"},{namePrefix:"ZM"},{namePrefix:"MPT"},{namePrefix:"RPP"},{namePrefix:"PT-"},{namePrefix:"BlueTooth"},
  {services:["000018f0-0000-1000-8000-00805f9b34fb"]},{services:["49535343-fe7d-4ae5-8fa9-9fafd205e455"]},{services:["e7810a71-73ae-499d-8c15-faa9aef0c3f2"]}];
let tulis=null,alat=null,menyambung=null,cariSemua=false;
const didukung=()=>!!(g.navigator&&navigator.bluetooth&&navigator.bluetooth.requestDevice);

/* Log cetak: ?debug=1 di alamat halaman menampilkan log di layar (untuk screenshot). */
const LOG=g.CETAK_LOG=g.CETAK_LOG||[];
function log(...a){const t=new Date().toTimeString().slice(0,8)+" "+a.map(x=>x instanceof Error?`${x.name}: ${x.message}`:typeof x==="object"?JSON.stringify(x):String(x)).join(" ");
  LOG.push(t);if(LOG.length>40)LOG.shift();try{console.log("[cetak]",t)}catch(e){}
  try{if(!/[?&]debug=1/.test(location.search))return;let el=document.getElementById("cetak-log");
    if(!el){el=document.createElement("pre");el.id="cetak-log";el.style.cssText="position:fixed;left:4px;right:4px;bottom:4px;max-height:40vh;overflow:auto;z-index:99999;margin:0;padding:6px;background:rgba(0,0,0,.85);color:#9f9;font:11px/1.3 monospace;white-space:pre-wrap;pointer-events:none";document.body.appendChild(el)}
    el.textContent=LOG.join("\n");el.scrollTop=el.scrollHeight}catch(e){}}

// Deteksi fitur, bukan OS: iPhone/iPad dengan browser Bluefy punya navigator.bluetooth dan boleh memakai jalur ini.
const PESAN_BLE="Printer belum tersambung. Nyalakan printer, dekatkan ke HP, lalu coba lagi. Kalau tetap gagal: di iPhone/iPad pakai 'Gambar ke app printer', di Android pakai RawBT.";
const KUNCI_ALAT="booth.printerId";
async function pilihTulis(srv){
  for(const [s,c] of PRIORITAS){try{const k=await (await srv.getPrimaryService(s)).getCharacteristic(c);
    if(k.properties.writeWithoutResponse||k.properties.write){log("tulis lewat",s,c);return k}}catch(e){}}
  for(const l of await srv.getPrimaryServices())for(const c of await l.getCharacteristics())
    if(c.properties.writeWithoutResponse||c.properties.write){log("tulis lewat (cari)",l.uuid,c.uuid);return c}
  return null}
async function pasang(a){alat=a;if(!a.__pasang){a.__pasang=1;a.addEventListener("gattserverdisconnected",()=>{tulis=null;log("printer terputus")})}
  try{localStorage.setItem(KUNCI_ALAT,a.id);localStorage.setItem(KUNCI_ALAT+".nama",a.name||"Printer")}catch(e){}
  let srv;try{srv=await alat.gatt.connect()}catch(e){log("connect gagal",e);throw new Error(PESAN_BLE)}
  tulis=await pilihTulis(srv);if(!tulis){log("tidak ada characteristic tulis");throw new Error(PESAN_BLE)}
  log("tersambung",alat.name||"");return alat.name||"Printer"}
/* PENTING: requestDevice dipanggil SEBELUM await apa pun (izin ketukan Bluefy/Chrome hilang setelah menunggu).
   Pertama: daftar disaring (nama "Printer"/ZM/MPT/RPP... atau service printer); gagal sekali -> berikutnya semua perangkat. */
function sambung(){
  if(!didukung())return Promise.reject(new Error("Browser ini tidak bisa Bluetooth. Di iPhone/iPad pakai browser Bluefy; di Android pakai Chrome."));
  const opsi=cariSemua?{acceptAllDevices:true,optionalServices:LAYANAN}:{filters:SARING,optionalServices:LAYANAN};
  log("requestDevice",cariSemua?"semua":"saring");
  let p;try{p=navigator.bluetooth.requestDevice(opsi)}catch(e){p=Promise.reject(e)}
  return p.then(pasang,e=>{log("requestDevice gagal",e);cariSemua=true;throw new Error(PESAN_BLE)})}
// Mulai menyambung SEKARANG (panggil di awal handler klik). Sudah tersambung/sedang menyambung = pakai yang ada.
function mulai(){if(tulis)return Promise.resolve();if(menyambung)return menyambung;
  // Printer diingat tapi tidak tersambung: buka daftar printer SEKARANG (bukan setelah connect gagal: izin ketukan sudah hilang).
  menyambung=(alat&&alat.gatt&&alat.gatt.connected?pasang(alat):sambung()).finally(()=>{menyambung=null});
  menyambung.catch(()=>{});return menyambung}
// Printer terakhir (bila browser mengizinkan getDevices) disiapkan saat halaman dibuka, tanpa menunggu ketukan.
try{const id=localStorage.getItem(KUNCI_ALAT);if(id&&didukung()&&navigator.bluetooth.getDevices)
  navigator.bluetooth.getDevices().then(ds=>{const a=ds.find(d=>d.id===id);if(a&&!alat){alat=a;log("printer lama dikenali",a.name||"")}}).catch(()=>{})}catch(e){}

/* Laju kirim. Uji ODI ZM03 (5 Des 2026): 180 byte tiap 10 ms membuat buffer printer meluap, beberapa byte hilang, header
   GS v 0 bergeser, sisa data gambar tercetak sebagai huruf acak. Sekarang: potongan 100 byte, ±5 KB/detik, dan jeda
   tiap 2 KB supaya printer sempat membakar (foto gelap memperlambat kepala cetak). Bila characteristic mendukung "write"
   (dengan balasan), itu yang dipakai: tiap potongan ditunggu sampai diterima. */
const KIRIM={potong:100,jeda:20,tiap:2048,jedaTiap:120};
const tunggu=ms=>new Promise(ok=>setTimeout(ok,ms));
async function kirimKe(k,data,atur){const {potong,jeda,tiap,jedaTiap}=Object.assign({},KIRIM,atur),balas=!!k.properties.write;
  log("kirim",data.length,"byte",balas?"write":"wwr");
  for(let i=0;i<data.length;i+=potong){const p=data.slice(i,i+potong);
    if(balas)await (k.writeValueWithResponse||k.writeValue).call(k,p);
    else{await k.writeValueWithoutResponse(p);await tunggu(jeda)}
    if(Math.floor((i+potong)/tiap)>Math.floor(i/tiap))await tunggu(jedaTiap)}}
// Satu antrean tulis: dua cetakan tidak pernah tercampur di printer yang sama.
let antre=Promise.resolve();
function kirim(data){const p=antre.then(()=>kirimSatu(data));antre=p.catch(()=>{});return p}
async function kirimSatu(data){
  if(!tulis)await mulai(); // bila belum dimulai di handler klik, Bluefy bisa menolak: pesan jelas tetap keluar
  if(!tulis)throw new Error(PESAN_BLE);
  try{await kirimKe(tulis,data)}
  catch(e){log("tulis gagal",e);tulis=null;throw new Error("Printer terputus saat mencetak. Dekatkan HP ke printer lalu coba lagi.")}
  log("selesai kirim")}

async function cetak(cv,qrGambar,teksQr,salinan=1,mm){
  const c=await siapkan(cv,qrGambar,teksQr,mm),d=c.getContext("2d").getImageData(0,0,c.width,c.height).data,data=escpos(d,c.width,c.height);
  for(let i=0;i<Math.max(1,Math.min(2,salinan|0));i++)await kirim(data);
}
/* Struk sebagai gambar hitam-putih (titik dithering sama persis dengan yang dikirim ke printer) untuk app printer / AirPrint. */
async function gambarStruk(cv,qrGambar,teksQr,mm){
  const c=await siapkan(cv,qrGambar,teksQr,mm),x=c.getContext("2d"),im=x.getImageData(0,0,c.width,c.height),abu=dither(im.data,c.width,c.height);
  for(let i=0;i<abu.length;i++){const v=abu[i]===0?0:255;im.data[i*4]=im.data[i*4+1]=im.data[i*4+2]=v;im.data[i*4+3]=255}
  x.putImageData(im,0,0);return c}
/* Menu Bagikan (iPad/iPhone/Android: AirPrint atau app printer); tidak bisa = unduh. Hasil: "bagikan" | "batal" | "unduh". */
async function bagikan(c,nama,tipe="image/png"){const b=await new Promise((ok,no)=>c.toBlob(x=>x?ok(x):no(new Error("Gambar gagal dibuat")),tipe,0.95));
  const f=new File([b],nama,{type:tipe});
  if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]});log("bagikan ok");return "bagikan"}
    catch(e){log("bagikan gagal",e);if(e&&e.name==="AbortError")return "batal"}}
  // Tanpa menu Bagikan (mis. Bluefy): gambar ditampilkan besar; tekan lama -> Simpan/Bagikan -> app printer. Tidak pernah diam.
  log("bagikan tidak ada: tampilkan gambar");const u=URL.createObjectURL(b),el=document.createElement("div");
  el.setAttribute("role","dialog");el.dataset.boothBagikan="";el.style.cssText="position:fixed;inset:0;z-index:99998;background:rgba(0,0,0,.88);display:flex;flex-direction:column;align-items:center;gap:12px;padding:16px;overflow:auto";
  el.innerHTML=`<p style="color:#fff;font:600 16px system-ui;text-align:center;margin:0">Tekan lama gambar ini → Simpan / Bagikan, lalu cetak dari app printer.</p>
    <img alt="Gambar struk" style="max-width:100%;background:#fff" src="${u}"><a href="${u}" download="${nama}" style="color:#fff;font:600 16px system-ui;min-height:44px;display:flex;align-items:center">Unduh gambar</a>
    <button type="button" style="min-height:48px;padding:0 24px;font:700 16px system-ui;border-radius:12px;border:0">Tutup</button>`;
  el.querySelector("button").onclick=()=>{el.remove();URL.revokeObjectURL(u)};document.body.appendChild(el);return "tampil"}
const tersambung=()=>!!tulis;
const nama=()=>alat&&alat.name||(()=>{try{return localStorage.getItem(KUNCI_ALAT+".nama")||""}catch(e){return ""}})();

/* ---------- Cetak foto (printer foto 4R / 4x6 inci, AirPrint) ----------
   Tiap frame ditata supaya satu kertas 4x6 @300 dpi terpakai penuh, tanpa sisa terbuang:
   strip = 2 strip berdampingan (gunting tengah), kartu = 2 kartu ukuran asli 63x88 mm berdampingan (kertas mendatar),
   tiket = 2 tiket bertumpuk (kertas mendatar), 1 foto/kolase/poster = penuh. Dua salinan = untuk berdua. */
const LEMBAR_DATAR=["card","tiket"];
function garisPotong(x,X,Y,W,H){const p=30,g=14;x.save();x.strokeStyle="#9a9a9a";x.lineWidth=2;x.beginPath();
  for(const [cx,cy,dx,dy] of [[X,Y,-1,-1],[X+W,Y,1,-1],[X,Y+H,-1,1],[X+W,Y+H,1,1]]){
    x.moveTo(cx+dx*g,cy);x.lineTo(cx+dx*(g+p),cy);x.moveTo(cx,cy+dy*g);x.lineTo(cx,cy+dy*(g+p))}
  x.stroke();x.restore()}
/* QR kenangan di cetakan foto (Cetakan Hidup, 22 Des 2026): tamu scan dari kertasnya, lalu fotonya bergerak di HP.
   Tempat per layout Koi = bidang kosong di kaki bingkai (tidak menutup foto); booth acara/merek lain: pojok kanan bawah.
   Koordinat kanvas rangkai (300 dpi). teks = tinggi tulisan "Scan" di bawah QR (0 bila terlalu kecil). */
const QR_KOI={single:[930,1505,200],grid4:[930,1505,200],strip2:[452,1548,128],strip3:[452,1548,128],strip4:[452,1548,128],
  poster:[44,1540,190],card:[598,758,122],tiket:[1240,410,190]};
function tempatQr(layout){const I=g.BoothInti,L=I.tataLetak(layout),k=I.MEREK==="koi"&&QR_KOI[layout];
  const s=k?k[2]:Math.max(130,Math.round(Math.min(L.w,L.h)*0.15)),teks=s>=150?Math.round(s*0.16):0,m=Math.round(Math.min(L.w,L.h)*0.03);
  return k?{x:k[0],y:k[1],s,teks}:{x:L.w-s-m,y:L.h-s-teks-m,s,teks}}
function gambarQr(x,url,q,teks){if(!g.qrcode||!url)return;const r=g.qrcode(0,"M");r.addData(url);r.make();
  const n=r.getModuleCount(),pad=Math.round(q.s*0.07),m=(q.s-2*pad)/n;
  x.save();x.fillStyle="#fff";x.beginPath();if(x.roundRect)x.roundRect(q.x,q.y,q.s,q.s+q.teks,q.s*0.08);else x.rect(q.x,q.y,q.s,q.s+q.teks);x.fill();x.fillStyle="#111";
  for(let a=0;a<n;a++)for(let b=0;b<n;b++)if(r.isDark(a,b))x.fillRect(q.x+pad+b*m,q.y+pad+a*m,Math.ceil(m),Math.ceil(m));
  if(q.teks&&teks){x.font=`600 ${Math.round(q.teks*0.62)}px system-ui,sans-serif`;x.textAlign="center";x.textBaseline="middle";x.fillText(teks,q.x+q.s/2,q.y+q.s+q.teks*0.38,q.s-pad)}
  x.restore()}
function lembarFoto(cv,layout,qr){
  const datar=LEMBAR_DATAR.includes(layout),W=datar?1800:1200,H=datar?1200:1800,c=document.createElement("canvas");c.width=W;c.height=H;
  const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,W,H);
  if(/^strip/.test(layout)){x.drawImage(cv,0,0,600,1800);x.drawImage(cv,600,0,600,1800);
    x.strokeStyle="rgba(0,0,0,.25)";x.setLineDash([10,14]);x.beginPath();x.moveTo(600,0);x.lineTo(600,30);x.moveTo(600,1770);x.lineTo(600,1800);x.stroke()}
  else if(layout==="card"){const cw=744,ch=1039,gap=(W-2*cw)/3,Y=(H-ch)/2; // 2 kartu ukuran asli
    for(const X of [gap,2*gap+cw]){x.drawImage(cv,X,Y,cw,ch);garisPotong(x,X,Y,cw,ch)}}
  else if(layout==="tiket"){const th=Math.floor(H/2)-24,tw=Math.round(th*1800/700),X=(W-tw)/2; // 2 tiket bertumpuk
    for(const Y of [12,H/2+12]){x.drawImage(cv,X,Y,tw,th);garisPotong(x,X,Y,tw,th)}}
  else x.drawImage(cv,0,0,W,H);
  if(qr&&qr.url){const q=tempatQr(layout),L=g.BoothInti.tataLetak(layout);
    // tiap salinan di lembar diberi QR yang sama (posisi dan skala sama dengan gambarnya)
    const salin=/^strip/.test(layout)?[[0,0,1],[600,0,1]]:layout==="card"?(()=>{const cw=744,gap=(W-2*cw)/3,Y=(H-1039)/2;return [[gap,Y,1],[2*gap+cw,Y,1]]})()
      :layout==="tiket"?(()=>{const th=Math.floor(H/2)-24,k=th/700,X=(W-Math.round(th*1800/700))/2;return [[X,12,k],[X,H/2+12,k]]})():[[0,0,W/L.w]];
    for(const [ox,oy,k] of salin){x.save();x.translate(ox,oy);x.scale(k,k);gambarQr(x,qr.url,q,qr.teks);x.restore()}}
  return c;
}
/* Kirim ke printer foto: lembar share iOS/Android (pilih Print / aplikasi printer) → dialog cetak → unduh. */
async function cetakFoto(cv,layout,namaFile,qr){
  const c=lembarFoto(cv,layout,qr),b=await new Promise(ok=>c.toBlob(ok,"image/jpeg",0.95));
  const file=new File([b],(namaFile||"foto-booth")+".jpg",{type:"image/jpeg"});
  if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file]});return "bagikan"}
  const url=URL.createObjectURL(b),datar=LEMBAR_DATAR.includes(layout),f=document.createElement("iframe");
  f.style.cssText="position:fixed;width:0;height:0;border:0;right:0;bottom:0";document.body.appendChild(f);
  f.srcdoc=`<!doctype html><style>@page{size:${datar?"6in 4in":"4in 6in"};margin:0}html,body{margin:0}img{width:100%;height:auto;display:block}</style><img src="${url}">`;
  await new Promise(ok=>{f.onload=ok;setTimeout(ok,1500)});
  try{f.contentWindow.focus();f.contentWindow.print();return "cetak"}
  catch(e){const a=document.createElement("a");a.href=url;a.download=file.name;a.click();return "unduh"}
  finally{setTimeout(()=>{f.remove();URL.revokeObjectURL(url)},60000)}
}

/* Cetak ulang dari foto hasil yang tersimpan (Kasir tab Booth / Pemilik Booth Memori). url = URL bertanda tangan.
   atur: {struk_mm, salinan, bt}. Receipt: Bluetooth bila diminta & didukung, selain itu gambar hitam-putih -> Bagikan. Lainnya: lembar 4R. */
async function cetakUlang(url,layout,atur={}){
  if(layout==="receipt"&&atur.bt&&didukung())mulai(); // sebelum await: izin ketukan masih ada
  const im=new Image();im.crossOrigin="anonymous";im.src=url;await im.decode();
  const cv=document.createElement("canvas");cv.width=im.naturalWidth;cv.height=im.naturalHeight;cv.getContext("2d").drawImage(im,0,0);
  if(layout==="receipt"){const mm=KERTAS[atur.struk_mm]?atur.struk_mm:kertas();
    if(atur.bt&&didukung()){await cetak(cv,null,"",atur.salinan||1,mm);return "cetak"}
    return bagikan(await gambarStruk(cv,null,"",mm),"struk-tjapduakoi.png")}
  return cetakFoto(cv,layout,"foto-booth-"+layout)}

g.BoothCetak={MUTU,tempatQr,KIRIM,kirimKe,cetakUlang,mulai,kirim,log,didukung,sambung,cetak,siapkan,escpos,dither,gambarStruk,bagikan,tersambung,nama,lebar,kertas,aturKertas,KERTAS,lembarFoto,cetakFoto};
})(typeof window!=="undefined"?window:globalThis);
