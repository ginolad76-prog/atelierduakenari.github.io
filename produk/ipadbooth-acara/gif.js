/* GIF photobooth (pemilik 27 Des: "Fitur gif buat photo", "Photobooth yang semua"). Booth menitipkan beberapa cetakan kecil di dalam photo.jpg
   (segmen APP15, seperti pratinjau.js; aplikasi foto melewatinya), halaman QR memetiknya lalu merakit GIF di HP tamu.
   Karena yang dititipkan cetakan jadi, mesin ini tidak perlu tahu tema atau bentuknya. Tanpa database dan penyimpanan baru. */
(function(g){
"use strict";
const TANDA="DKGIF\0",MAKS=65533-TANDA.length-2,LUAS=437400; // 540 x 810 titik per gambar
const skala=(w,h)=>Math.min(1,Math.sqrt(LUAS/(w*h)));
// Tiap segmen: tanda, nomor gambar, jeda (1/100 detik), lalu isi JPEG.
function sisip(foto,isi,jeda){
  if(foto[0]!==0xff||foto[1]!==0xd8)throw new Error("bukan JPEG");
  const p=foto[2]===0xff&&foto[3]===0xe0?4+foto[4]*256+foto[5]:2,t=new TextEncoder().encode(TANDA),seg=[];
  isi.forEach((d,k)=>{for(let i=0;i<d.length;i+=MAKS){const x=d.subarray(i,i+MAKS),n=x.length+t.length+4;seg.push(new Uint8Array([0xff,0xef,n>>8,n&255]),t,new Uint8Array([k,jeda]),x)}});
  return {p,seg}}
function petik(f){
  if(f[0]!==0xff||f[1]!==0xd8)return null;const G=[],T=TANDA.length;let jeda=0;
  for(let i=2;i+4<=f.length&&f[i]===0xff&&f[i+1]!==0xda;){const l=f[i+2]*256+f[i+3],a=i+4,z=i+2+l;if(l<2||z>f.length)return null;
    if(f[i+1]===0xef&&l>T+4&&String.fromCharCode(...f.subarray(a,a+T))===TANDA){const k=f[a+T];if(k>15)return null;jeda=f[a+T+1];(G[k]=G[k]||[]).push(f.subarray(a+T+2,z))}i=z}
  return G.length>1&&jeda&&Array.from(G).every(Boolean)?{jeda,gambar:G.map(p=>new Blob(p,{type:"image/jpeg"}))}:null}
// Gagal di sini tidak boleh mengganggu foto: kembalikan foto apa adanya, halaman QR nanti tanpa GIF.
async function titip(foto,lukis,n,jeda,maks){ // lukis(k) -> kanvas cetakan ke-k
  try{const isi=[];for(let k=0;k<n;k++){const a=lukis(k),s=skala(a.width,a.height),c=document.createElement("canvas");c.width=Math.round(a.width*s);c.height=Math.round(a.height*s);
      const x=c.getContext("2d");x.imageSmoothingQuality="high";x.drawImage(a,0,0,c.width,c.height);a.width=a.height=0;
      const b=await new Promise(ok=>c.toBlob(ok,"image/jpeg",.85));c.width=c.height=0;isi.push(new Uint8Array(await b.arrayBuffer()))}
    const {p,seg}=sisip(new Uint8Array(await foto.slice(0,64).arrayBuffer()),isi,jeda),jadi=new Blob([foto.slice(0,p),...seg,foto.slice(p)],{type:"image/jpeg"});return jadi.size>maks?foto:jadi}
  catch(e){console.warn("GIF dilewati:",e);return foto}}

/* Palet bersama semua gambar (potong median), 255 warna + 1 tembus. */
function palet(D){const H=new Uint32Array(32768),R=new Float64Array(32768*3);
  for(const d of D)for(let i=0;i<d.length;i+=12){const k=d[i]>>3<<10|d[i+1]>>3<<5|d[i+2]>>3;H[k]++;R[k*3]+=d[i];R[k*3+1]+=d[i+1];R[k*3+2]+=d[i+2]}
  const buat=W=>{const a=[31,31,31],b=[0,0,0];let n=0;for(const k of W){n+=H[k];for(let c=0;c<3;c++){const v=k>>(10-c*5)&31;if(v<a[c])a[c]=v;if(v>b[c])b[c]=v}}const r=b.map((v,c)=>v-a[c]),c=r.indexOf(Math.max(...r));return {W,n,c,nilai:r[c]*Math.sqrt(n)}};
  const K=[buat([...H.keys()].filter(k=>H[k]))];
  while(K.length<255){let j=0;for(let i=1;i<K.length;i++)if(K[i].nilai>K[j].nilai)j=i;const {W,n,c,nilai}=K[j];if(!nilai)break;
    const s=10-c*5;W.sort((a,b)=>(a>>s&31)-(b>>s&31));let m=0,i=0;while(i<W.length-1&&(m+=H[W[i]])<n/2)i++;i=Math.max(1,Math.min(W.length-1,i+1));K.splice(j,1,buat(W.slice(0,i)),buat(W.slice(i)))}
  const P=new Uint8Array(768);K.forEach(({W,n},i)=>{for(let c=0;c<3;c++){let v=0;for(const k of W)v+=R[k*3+c];P[i*3+c]=Math.round(v/n)}});return {P,n:K.length}}
function lzw(px){const out=[];let blok=[],bit=0,nb=0,uk=9,kode=258;const T=new Map(),byte=b=>{blok.push(b);if(blok.length===255){out.push(255,...blok);blok=[]}},
  tulis=v=>{bit|=v<<nb;nb+=uk;while(nb>=8){byte(bit&255);bit>>>=8;nb-=8}};
  out.push(8);tulis(256);let p=px[0];
  for(let i=1;i<px.length;i++){const k=px[i],q=p<<8|k,a=T.get(q);if(a!==undefined){p=a;continue}
    tulis(p);if(kode<4096){T.set(q,kode);if(kode===1<<uk&&uk<12)uk++;kode++}else{tulis(256);T.clear();uk=9;kode=258}p=k}
  tulis(p);tulis(257);if(nb)byte(bit&255);if(blok.length)out.push(blok.length,...blok);out.push(0);return new Uint8Array(out)}
const napas=()=>new Promise(ok=>setTimeout(ok));
/* D = piksel RGBA tiap gambar, seukuran. Titik yang tidak berubah ditulis tembus supaya berkasnya kecil dan bingkainya tidak berkedip. */
async function rakit(D,w,h,jeda){
  const {P,n}=palet(D),peta=new Int16Array(32768).fill(-1),B=[0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5].map(v=>(v-7.5)*.8),u=v=>[v&255,v>>8],jepit=v=>v<0?0:v>255?255:v;
  const dekat=k=>{if(peta[k]>=0)return peta[k];const r=(k>>10)*8+4,q=(k>>5&31)*8+4,b=(k&31)*8+4;let j=0,m=1e9;for(let i=0;i<n;i++){const x=P[i*3]-r,y=P[i*3+1]-q,z=P[i*3+2]-b,d=x*x*2+y*y*4+z*z*3;if(d<m){m=d;j=i}}return peta[k]=j};
  const O=[new TextEncoder().encode("GIF89a"),new Uint8Array([...u(w),...u(h),0xf7,0,0]),P,new Uint8Array([0x21,0xff,11,...new TextEncoder().encode("NETSCAPE2.0"),3,1,0,0,0])],L=new Uint8ClampedArray(D[0]);
  for(let f=0;f<D.length;f++){const d=D[f],px=new Uint8Array(w*h);
    for(let y=0,i=0,a=0;y<h;y++)for(let x=0;x<w;x++,i++,a+=4){
      if(f&&Math.abs(d[a]-L[a])+Math.abs(d[a+1]-L[a+1])+Math.abs(d[a+2]-L[a+2])<30){px[i]=255;continue}
      const t=B[(y&3)<<2|x&3];px[i]=dekat(jepit(d[a]+t)>>3<<10|jepit(d[a+1]+t)>>3<<5|jepit(d[a+2]+t)>>3);L[a]=d[a];L[a+1]=d[a+1];L[a+2]=d[a+2]}
    O.push(new Uint8Array([0x21,0xf9,4,5,...u(jeda),255,0,0x2c,0,0,0,0,...u(w),...u(h),0]),lzw(px));await napas()}
  O.push(new Uint8Array([0x3b]));return new Blob(O,{type:"image/gif"})}
// Satu foto = klip maju lalu mundur (bumerang); beberapa foto = bergiliran.
const urutan=(n,bumerang)=>[...Array(n).keys(),...(bumerang?Array.from({length:n-2},(_,i)=>n-2-i):[])];
async function gambarKe(b){const u=URL.createObjectURL(b);try{return await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error("gambar GIF rusak"));i.src=u})}finally{URL.revokeObjectURL(u)}}
async function buat(isi){const I=await Promise.all(isi.gambar.map(gambarKe)),w=I[0].width,h=I[0].height,c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d",{willReadFrequently:true});
  const D=I.map(i=>{x.drawImage(i,0,0,w,h);return x.getImageData(0,0,w,h).data});return rakit(urutan(D.length,isi.jeda<40).map(k=>D[k]),w,h,isi.jeda)}
/* Aplikasi yang menolak GIF (Story Instagram): gambar yang sama jadi video 9:16 lewat penyandi Struk Hidup (struk-hidup.js + mp4-kecil.js). */
async function video(isi,maju){const I=await Promise.all(isi.gambar.map(gambarKe)),U=urutan(I.length,isi.jeda<40),{W,H}=g.StrukHidup,k=Math.min(W*.89/I[0].width,H*.86/I[0].height),w=I[0].width*k,h=I[0].height*k,putaran=U.length*isi.jeda/100,lama=Math.ceil(3/putaran-1e-6)*putaran; // putaran utuh, minimal 3 detik (syarat Reels)
  const v={lama,gambar(x,t){x.fillStyle="#5E1C26";x.fillRect(0,0,W,H);x.drawImage(I[U[Math.floor(t*100/isi.jeda+1e-6)%U.length]],(W-w)/2,(H-h)/2,w,h)}};
  for(let i=0;i<3;i++){const b=await g.StrukHidup.rekam(v,maju);if(b&&b.size>1000)return b} // perekam cadangan (tanpa WebCodecs) bisa kosong di percobaan pertama
  throw new Error("video kosong")}
g.BoothGif={sisip,petik,titip,rakit,urutan,buat,video,JEDA_FOTO:70,JEDA_KLIP:10};
})(typeof window!=="undefined"?window:globalThis);
