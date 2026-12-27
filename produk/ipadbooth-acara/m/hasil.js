/* Halaman hasil tamu (dari QR booth): ?f=<id foto>&s=<kode bagikan>.
   booth_photo_get → 'dikirim' (cek ulang tiap 15 dtk) | 'dihapus' | 'ada' → r2-sign mode get → tampilkan + unduh. */
(function(){
"use strict";
const $=id=>document.getElementById(id),CFG=window.BOOTH_CONFIG||{};
const q=new URLSearchParams(location.search),F=q.get("f")||"",SH=q.get("s")||"";
let urlBlob=null,timer=null;
const G=window.DKGerak||{sibuk:(b,f)=>Promise.resolve().then(f),layar(){},kabar(){},segel(){}}; // produk/bersama/gerak.js

function tampil(id){for(const s of document.querySelectorAll("main > section")){const t=s.id===id;if(t&&s.hidden)G.layar(s);s.hidden=!t}}
function galat(t){$("galat").textContent=t;tampil("s-galat")}
const hdr={"Content-Type":"application/json",apikey:CFG.supabaseKey,Authorization:"Bearer "+CFG.supabaseKey};
async function rpc(fn,a){const r=await fetch(CFG.supabaseUrl.replace(/\/+$/,"")+"/rest/v1/rpc/"+fn,{method:"POST",headers:{...hdr,...CFG.skema},body:JSON.stringify(a)});
  if(!r.ok)throw new Error("Server "+r.status);return r.json()}

function pakaiTema(d){
  window.DK_TEMA.terapkan(d.theme); // satu acara = satu tema (produk/bersama/tema.js)
  if(Array.isArray(d.names))$("judul").textContent=d.names.join(" & ");
  if(d.kredit===false)document.querySelector(".kredit").hidden=true; // events.config.kredit === false
}

// Lembar bagikan HP (Simpan Gambar, WA, IG); tidak bisa = unduh.
async function bagi(b,nama){const f=new File([b],nama,{type:b.type});
  if(navigator.canShare&&navigator.canShare({files:[f]}))return navigator.share({files:[f]});
  const u=URL.createObjectURL(b),a=document.createElement("a");a.href=u;a.download=nama;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}
/* GIF dari cetakan kecil di dalam fotonya. Foto lama atau GIF dimatikan untuk acara ini: bagiannya tidak muncul. */
async function siapkanGif(b){
  $("gif").hidden=true;let isi=null;try{isi=window.BoothGif&&BoothGif.petik(new Uint8Array(await b.arrayBuffer()))}catch(e){}if(!isi)return;
  const bs=$("gif-simpan"),bv=$("gif-video"),info=$("gif-info"),im=$("gif-img"),gagal=e=>{console.error(e);info.textContent="HP ini belum bisa membuatnya. Foto kalian di atas tetap aman."};
  im.alt=$("gif-judul").textContent=isi.jeda<40?"Gaya kalian, diulang terus":"Foto kalian gantian tampil";im.src=URL.createObjectURL(isi.gambar[0]);$("gif").hidden=false;
  const simpan=async(t,x,nama,asal)=>{try{await bagi(x,nama);t.textContent=asal;info.textContent="Tersimpan. Buat Story Instagram, pakai yang video."}
    catch(e){if(e&&e.name==="NotAllowedError")t.textContent="Siap, ketuk sekali lagi";else{t.textContent=asal;if(!(e&&e.name==="AbortError"))gagal(e)}}};
  let vid=null;bv.onclick=async()=>{if(!vid){bv.disabled=true;try{vid=await BoothGif.video(isi,p=>{bv.textContent=`Videonya lagi dibuat ${Math.round(p*100)}%`})}catch(e){bv.hidden=true;return gagal(e)}bv.disabled=false}
    await simpan(bv,vid,"foto-booth-gerak."+(vid.type.includes("mp4")?"mp4":"webm"),"Simpan jadi video")};
  try{const g=await BoothGif.buat(isi);im.src=URL.createObjectURL(g);bs.textContent="Simpan GIF";bs.disabled=false;bs.onclick=()=>simpan(bs,g,"foto-booth.gif","Simpan GIF")}
  catch(e){bs.hidden=true;gagal(e)}
}

async function muat(){
  clearTimeout(timer);
  if(!CFG.supabaseUrl||!CFG.r2SignUrl)return galat("Halaman ini belum disambungkan ke server (mode uji).");
  if(!/^[0-9a-f-]{36}$/.test(F)||SH.length<16)return galat("Link tidak lengkap. Pindai ulang QR dari booth.");
  try{
    const d=await rpc("booth_photo_get",{p_id:F,p_share:SH});
    if(d.status==="dikirim"){tampil("s-kirim");timer=setTimeout(muat,15000);return}
    if(d.status==="dihapus")return tampil("s-hapus");
    pakaiTema(d);
    const s=await fetch(CFG.r2SignUrl,{method:"POST",headers:hdr,body:JSON.stringify({mode:"get",slug:d.slug,product:"ipadbooth-acara",key:SH,files:[d.r2_key]})});
    if(!s.ok)throw new Error("Link foto "+s.status);
    const url=(await s.json()).urls[d.r2_key];
    const b=await (await fetch(url)).blob(); // blob: unduhan bernama file, tidak membuka tab R2
    if(urlBlob)URL.revokeObjectURL(urlBlob);urlBlob=URL.createObjectURL(b);
    $("foto").src=urlBlob;$("unduh").href=urlBlob;
    const file=new File([b],"foto-booth.jpg",{type:b.type||"image/jpeg"});
    if(navigator.canShare&&navigator.canShare({files:[file]})){$("bagikan").hidden=false;$("bagikan").onclick=()=>G.sibuk($("bagikan"),()=>navigator.share({files:[file]})).catch(()=>{})}
    tampil("s-ada");siapkanGif(b);
  }catch(e){galat("Periksa sinyal HP lalu coba lagi. ("+(e.message||e)+")")}
}
$("coba").onclick=()=>G.sibuk($("coba"),muat);
$("unduh").addEventListener("click",()=>G.kabar("Foto diunduh ke HP-mu.","sukses"));
$("hapus").onclick=()=>G.sibuk($("hapus"),()=>rpc("booth_photo_delete",{p_id:F,p_share:SH}))
  .then(()=>{tampil("s-hapus");G.kabar("Foto sudah dihapus dari album acara.","sukses")},e=>galat("Gagal menghapus. Coba lagi. ("+e.message+")"));
muat();
})();
