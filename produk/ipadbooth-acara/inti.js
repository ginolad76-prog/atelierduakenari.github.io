/* iPadBooth · MESIN BERSAMA (penyedia: Atelier Dua Kenari). Logika murni (tanpa DOM): layout cetak, filter piksel, bahasa, util.
   Satu mesin untuk booth toko Tjap Dua Koi dan booth acara Dua Kenari (keputusan pemilik 9 Des 2026: "setuju 1 mesin").
   Sumber utama: repo Dua Kenari produk/ipadbooth-acara/ (inti.js, kamera.js, komposisi.js). Repo Koi booth/ = salinan
   lewat produk/ipadbooth-acara/salin-mesin.mjs. Ubah di sumber, lalu salin; jangan ubah salinannya.
   Merek dipilih lewat BOOTH_CONFIG.merek: "koi" (bawaan, tampilan toko teh) atau "dk" (acara: teks dari tema acara + merek kecil dk).
   Dipakai kiosk, halaman QR, dan uji Node (_uji/test_booth_inti.mjs). */
(function(g){
"use strict";
const MEREK=((g.BOOTH_CONFIG||{}).merek)==="dk"?"dk":"koi";

/* ---------- Layout cetak 300 dpi ----------
   strip = 2x6 inci (600x1800), single/grid = 4x6 inci (1200x1800). Footer = area merek. */
const LAYOUT={
  single:{shots:1,w:1200,h:1800},
  strip2:{shots:2,w:600,h:1800},
  strip3:{shots:3,w:600,h:1800},
  strip4:{shots:4,w:600,h:1800},
  grid4:{shots:4,w:1200,h:1800},
  receipt:{shots:1,w:600,h:MEREK==="koi"?1800:1300}, // struk thermal 2 inci (Koi: isi ramai, tanpa bidang kosong; acara: struk ringkas)
  card:{shots:1,w:744,h:1039},    // kartu 63x88 mm @300dpi
  poster:{shots:1,w:1200,h:1800}, // Koi Scene Memory: poster film 4x6
  tiket:{shots:1,w:1800,h:700}    // Koi Music Memory: tiket konser 6x2.3 inci
};
const LAYOUT_URUT=["single","strip2","strip3","strip4","grid4","receipt","card","poster","tiket"];
const LAYOUT_PENUH=["poster","tiket"]; // foto memenuhi area; teks ditumpuk di atas foto

function tataLetak(nama){
  const L=LAYOUT[nama];if(!L)throw new Error("Layout tidak dikenal: "+nama);
  if(nama==="receipt")return MEREK==="koi"?{w:L.w,h:L.h,shots:1,margin:36,slots:[{x:36,y:250,w:528,h:528}],footer:{x:0,y:810,w:L.w,h:L.h-810}} // foto selebar mungkin di 58 mm
    :{w:L.w,h:L.h,shots:1,margin:36,slots:[{x:56,y:250,w:488,h:488}],footer:{x:0,y:770,w:L.w,h:L.h-770}};
  if(nama==="poster")return {w:L.w,h:L.h,shots:1,margin:0,slots:[{x:0,y:0,w:1200,h:1800}],footer:{x:0,y:1100,w:L.w,h:700}};
  if(nama==="tiket")return {w:L.w,h:L.h,shots:1,margin:40,slots:[{x:40,y:40,w:560,h:620}],footer:{x:640,y:40,w:1120,h:620}};
  if(nama==="card")return {w:L.w,h:L.h,shots:1,margin:34,slots:[{x:58,y:122,w:628,h:500}],footer:{x:0,y:640,w:L.w,h:L.h-640}};
  const strip=L.w===600,m=strip?36:60,gap=strip?18:30,footer=strip?300:320;
  const slots=[];const areaH=L.h-m-footer;
  if(nama==="grid4"){
    const sw=(L.w-2*m-gap)/2,sh=(areaH-gap)/2;
    for(let r=0;r<2;r++)for(let c=0;c<2;c++)slots.push({x:m+c*(sw+gap),y:m+r*(sh+gap),w:sw,h:sh});
  }else{
    const n=L.shots,sh=(areaH-(n-1)*gap)/n,sw=L.w-2*m;
    for(let i=0;i<n;i++)slots.push({x:m,y:m+i*(sh+gap),w:sw,h:sh});
  }
  const bulat=r=>({x:Math.ceil(r.x),y:Math.ceil(r.y),w:Math.floor(r.w),h:Math.floor(r.h)}); // tak pernah melewati footer
  return {w:L.w,h:L.h,shots:L.shots,margin:m,slots:slots.map(bulat),footer:bulat({x:0,y:L.h-footer,w:L.w,h:footer})};
}

/* Potongan sumber supaya gambar sw x sh menutupi kotak tujuan tanpa gepeng (object-fit: cover). */
function potongCover(sw,sh,dw,dh){
  const rs=sw/sh,rd=dw/dh;
  if(rs>rd){const w=sh*rd;return {sx:(sw-w)/2,sy:0,sw:w,sh:sh}}
  const h=sw/rd;return {sx:0,sy:(sh-h)/2,sw:sw,sh:h};
}

/* ---------- Filter ----------
   Diproses per piksel (Safari iPad belum andal mendukung ctx.filter). */
/* Gaya warna "galeri" (referensi pemilik: foto pernikahan editorial) memakai kolom tambahan:
   hitam = titik hitam diangkat (matte), putih = batas sorot (roll-off), bayang/sorot = rona [r,g,b] di bayangan/sorotan,
   merah = kekuatan warna merah/marun, hijau = kekuatan warna hijau (daun dibuat kalem),
   glow/grain/vinyet = efek kanvas (lihat efekKanvas), css = pratinjau kira-kira di layar kamera. */
const FILTER={
  asli:{nama:"Asli",css:"none"},
  galeri:{nama:"Hangat Galeri",c:1.04,s:0.94,hitam:12,putih:244,bayang:[4,1,-3],sorot:[9,0,-10],merah:1.08,hijau:0.86,vinyet:0.12,grain:0.015,
    css:"contrast(1.06) saturate(0.92) sepia(0.14) brightness(1.01)"},
  marun:{nama:"Marun Malam",br:0.92,c:1.22,s:0.9,hitam:6,putih:222,bayang:[12,-3,2],sorot:[25,-7,-18],merah:1.4,hijau:0.55,vinyet:0.5,grain:0.05,
    css:"contrast(1.18) saturate(0.95) sepia(0.12) brightness(0.92)"},
  galerimono:{nama:"Hitam Putih",s:0,c:1.18,br:1.02,hitam:6,putih:250,sorot:[3,2,0],vinyet:0.15,grain:0.03,
    css:"grayscale(1) contrast(1.28)"},
  kabut:{nama:"Kabut Cahaya",br:1.04,c:0.88,s:0.8,hitam:24,putih:249,sorot:[10,0,-10],bayang:[4,2,0],glow:0.4,grain:0.03,
    css:"contrast(0.86) saturate(0.84) brightness(1.08) sepia(0.08)"},
  kaca:{nama:"Kaca Beralur",br:1.03,c:0.92,s:0.8,hitam:14,putih:250,sorot:[4,4,6],beralur:0.045,grain:0.02,
    css:"contrast(0.92) saturate(0.8) blur(1.5px) brightness(1.03)"},
  film:{nama:"Film Krem",c:0.95,s:0.8,hitam:24,putih:238,bayang:[-5,4,9],sorot:[12,6,-5],merah:1.05,hijau:0.85,vinyet:0.22,grain:0.1,
    css:"contrast(0.94) saturate(0.8) sepia(0.2) brightness(1.03)"},
  hangat:{nama:"Hangat",r:1.07,b:0.9,s:1.05,css:"sepia(0.15) saturate(1.1)"},
  sejuk:{nama:"Sejuk",r:0.93,b:1.08,s:0.95,css:"saturate(0.95) hue-rotate(-8deg)"},
  mono:{nama:"Mono",s:0,c:1.22,br:1.02,css:"grayscale(1) contrast(1.22)"}, // hitam lebih pekat, putih bersih (audit Koi 8 Des)
  sepia:{nama:"Sepia",sepia:1,c:1.02,css:"sepia(1)"},
  pudar:{nama:"Pudar",c:0.86,s:0.82,lift:22,css:"contrast(0.86) saturate(0.82) brightness(1.06)"},
  cerah:{nama:"Cerah",br:1.07,c:1.08,s:1.15,css:"brightness(1.07) contrast(1.08) saturate(1.15)"}
};
const FILTER_URUT=["asli","hangat","sejuk","mono","sepia","pudar","cerah"]; // pilihan booth toko (punya terjemahan di TEKS)
const FILTER_GALERI=["asli","galeri","galerimono"]; // pemilik 9 Des 2026: filter dikurangi, intinya rapi-tajam-cerah (rapikan); marun/film tetap ada untuk kru // booth acara
const jepit=v=>v<0?0:v>255?255:v;

/* data: Uint8ClampedArray RGBA. atur: {filter, brightness, contrast, saturation} dengan 1 = netral (0.5..1.5). */
function filterPiksel(data,atur){
  const f=FILTER[(atur&&atur.filter)||"asli"]||FILTER.asli;
  const br=(f.br||1)*((atur&&atur.brightness)||1),c=(f.c||1)*((atur&&atur.contrast)||1);
  const s=(f.s===undefined?1:f.s)*((atur&&atur.saturation)||1);
  const rk=f.r||1,bk=f.b||1,sep=f.sepia||0,lift=f.lift||0;
  const hitam=f.hitam||0,putih=f.putih||255,by=f.bayang,so=f.sorot,mr=f.merah||1,hj=f.hijau||1;
  const galeri=hitam||putih!==255||by||so||mr!==1||hj!==1;
  const lk=f.kulit!==undefined?f.kulit:(galeri&&f.s!==0?0.6:0); // filter galeri: kulit tidak ikut memerah
  if(br===1&&c===1&&s===1&&rk===1&&bk===1&&!sep&&!lift&&!galeri)return data;
  const rentang=(putih-hitam)/255;
  for(let i=0;i<data.length;i+=4){
    const r0=data[i],g0=data[i+1],b0=data[i+2];let r=data[i]*br,gg=data[i+1]*br,b=data[i+2]*br;
    r=(r-128)*c+128;gg=(gg-128)*c+128;b=(b-128)*c+128;
    const y=0.299*r+0.587*gg+0.114*b;
    let sat=s;
    if(mr!==1||hj!==1){ // saturasi per warna: merah/marun dikuatkan, hijau dikalemkan
      const wm=(r-(gg>b?gg:b))/255,wh=(gg-(r>b?r:b))/255;
      if(wm>0)sat*=1+(mr-1)*Math.min(1,wm*2.5);if(wh>0)sat*=1+(hj-1)*Math.min(1,wh*3);
    }
    r=y+(r-y)*sat;gg=y+(gg-y)*sat;b=y+(b-y)*sat;
    r*=rk;b*=bk;
    if(sep){const r0=r,g0=gg,b0=b;
      r=r0*(1-0.607*sep)+g0*0.769*sep+b0*0.189*sep;
      gg=r0*0.349*sep+g0*(1-0.314*sep)+b0*0.168*sep;
      b=r0*0.272*sep+g0*0.534*sep+b0*(1-0.869*sep)}
    if(lift){r=lift+r*(255-lift)/255;gg=lift+gg*(255-lift)/255;b=lift+b*(255-lift)/255}
    if(galeri){
      const l=(y<0?0:y>255?255:y)/255,wb=(1-l)*(1-l),ws=l*l;
      if(by){r+=by[0]*wb;gg+=by[1]*wb;b+=by[2]*wb}
      if(so){r+=so[0]*ws;gg+=so[1]*ws;b+=so[2]*ws}
      r=hitam+jepit(r)*rentang;gg=hitam+jepit(gg)*rentang;b=hitam+jepit(b)*rentang;
    }
    if(lk&&r0>g0&&g0>b0&&r0>60&&r0-b0>15&&r0-g0<130){ // lindungi kulit: rona kulit asli, terang dari filter
      const k=Math.min(1,(r0-b0-15)/40)*lk,yo=0.299*r+0.587*gg+0.114*b,s2=yo/(0.299*r0+0.587*g0+0.114*b0||1);
      r+=(r0*s2-r)*k;gg+=(g0*s2-gg)*k;b+=(b0*s2-b)*k}
    data[i]=jepit(r);data[i+1]=jepit(gg);data[i+2]=jepit(b);
  }
  return data;
}

/* Rapikan otomatis / Cantik HD (sebelum filter): terang/kontras otomatis dari histogram, kulit dihaluskan, sisanya ditajamkan.
   Terang diubah lewat luminans (rasio), jadi warna kulit tidak ikut memerah. Kulit hanya dihaluskan pada tekstur tipis,
   jadi mata, alis, dan tahi lalat tetap jelas. Bintik kamera (foto gelap) tidak ikut dipertajam, malah dihaluskan.
   Tanpa ctx.filter (Safari): blur = kecilkan lalu besarkan. kekuatan 0..1. */
function rapikan(ctx,w,h,buatKanvas,kekuatan){
  const kk=kekuatan===undefined?1:kekuatan;if(!kk||w<8||h<8)return;
  const d=ctx.getImageData(0,0,w,h),p=d.data,n=w*h,hist=new Uint32Array(256);
  let sr=0,sg=0,sb=0;for(let i=0;i<p.length;i+=4){hist[(p[i]*77+p[i+1]*150+p[i+2]*29)>>8]++;sr+=p[i];sg+=p[i+1];sb+=p[i+2]}
  let lo=0,hi=255,c=0;while(lo<128&&(c+=hist[lo])<n*0.005)lo++;c=0;while(hi>128&&(c+=hist[hi])<n*0.002)hi--;
  hi=Math.max(hi,lo+60);const sk=Math.min(1.2,255/(hi-lo));
  let m=0,m0=0;for(let v=0;v<256;v++){m+=hist[v]*Math.min(255,Math.max(0,(v-lo)*sk));m0+=hist[v]*v}m/=n;m0/=n;
  const gelap=Math.max(0,Math.min(1,(120-m0)/60)); // 0 = foto terang, 1 = foto malam
  const gam=Math.min(1,Math.max(0.82-0.34*gelap,Math.log(Math.max(0.45,m0/255))/Math.log(Math.max(0.05,m/255)))); // gelap -> diangkat
  const lut=new Uint8ClampedArray(256);
  for(let v=0;v<256;v++){const a=Math.min(1,Math.max(0,(v-lo)*sk/255)),b=Math.max(255*Math.pow(a,gam),v<48?v*v/48:v);lut[v]=v+(b-v)*kk} // tidak pernah lebih gelap; hanya hitam yang boleh didalamkan
  const kabur=f=>{const k=buatKanvas(Math.max(4,Math.round(w/f)),Math.max(4,Math.round(h/f)));
    k.getContext("2d").drawImage(ctx.canvas,0,0,w,h,0,0,k.width,k.height);
    const b=buatKanvas(w,h),bx=b.getContext("2d");bx.imageSmoothingQuality="high";bx.drawImage(k,0,0,w,h);return bx.getImageData(0,0,w,h).data};
  const halus=kabur(Math.max(4,w/180)),tajam=kabur(2);
  const ambang=4+12*gelap,lum=(r,g,b)=>0.299*r+0.587*g+0.114*b,abu=(sr+sg+sb)/3;
  const wb=v=>Math.min(1.5,Math.max(0.7,1+(abu/Math.max(1,v)-1)*0.35*gelap*kk)),wr=wb(sr),wg=wb(sg),wbb=wb(sb); // foto malam: kurangi warna lampu kuning
  for(let i=0;i<p.length;i+=4){
    const r=p[i],g=p[i+1],b=p[i+2],hr=halus[i],hg=halus[i+1],hb=halus[i+2];
    const kulit=(hr>hg&&hg>hb&&hr>50&&hr-hb>15&&hr-hg<90)?Math.min(1,(hr-hb-15)/40):0; // rona kulit dari warna halus: topeng tidak bertotol
    const y=lum(r,g,b),wk=0.85*kk*kulit*Math.max(0,1-Math.abs(y-lum(hr,hg,hb))/28); // tekstur tipis saja
    let R=(r+(hr-r)*wk)*wr,G=(g+(hg-g)*wk)*wg,B=(b+(hb-b)*wk)*wbb;
    const dt=y-lum(tajam[i],tajam[i+1],tajam[i+2]),ad=dt<0?-dt:dt;
    const sh=ad<=ambang?-dt*gelap*(1-wk)*kk:(dt-(dt<0?-ambang:ambang))*0.85*(1-kulit)*kk; // bintik dihaluskan, detail ditajamkan
    const y1=lum(R,G,B)+sh,yc=y1<0?0:y1>255?255:y1,t=lut[yc|0],k=t/Math.max(1,yc);
    R=(R+sh)*k;G=(G+sh)*k;B=(B+sh)*k;
    const mx=R>G?(R>B?R:B):(G>B?G:B);
    if(mx>255){const q=(255-t)/Math.max(1,mx-t);R=t+(R-t)*q;G=t+(G-t)*q;B=t+(B-t)*q} // jangan geser warna saat terpotong
    p[i]=jepit(R);p[i+1]=jepit(G);p[i+2]=jepit(B);
  }
  ctx.putImageData(d,0,0);
}

/* Efek setelah warna, di kanvas ukuran w x h: glow (cahaya lembut menyebar dari bagian terang), vinyet, grain film.
   Tanpa ctx.filter (Safari): blur dibuat dengan mengecilkan lalu membesarkan gambar. acak = fungsi 0..1 (tes bisa memberi seed). */
function efekKanvas(ctx,w,h,nama,buatKanvas,acak){
  const f=FILTER[nama]||{};acak=acak||Math.random;
  if(f.beralur){ // kaca beralur: tiap alur memampatkan irisan lebih lebar di belakangnya + kilap tepi
    const salin=buatKanvas(w,h),sx=salin.getContext("2d");sx.drawImage(ctx.canvas,0,0,w,h,0,0,w,h);
    const kecil=buatKanvas(Math.max(8,w>>3),Math.max(8,h>>3));kecil.getContext("2d").drawImage(salin,0,0,kecil.width,kecil.height);
    sx.globalAlpha=0.55;sx.drawImage(kecil,0,0,w,h);sx.globalAlpha=1; // sedikit buram
    const a=Math.max(6,Math.round(w*f.beralur)),ambil=a*1.9;
    const kilap=ctx.createLinearGradient(0,0,a,0);
    kilap.addColorStop(0,"rgba(255,255,255,0)");kilap.addColorStop(0.78,"rgba(255,255,255,0.16)");
    kilap.addColorStop(0.9,"rgba(0,0,0,0.12)");kilap.addColorStop(1,"rgba(255,255,255,0)");
    for(let x0=0;x0<w;x0+=a){const lb=Math.min(a,w-x0),s0=Math.max(0,Math.min(w-ambil,x0+lb/2-ambil/2));
      ctx.drawImage(salin,s0,0,ambil,h,x0,0,lb,h);
      ctx.save();ctx.translate(x0,0);ctx.fillStyle=kilap;ctx.fillRect(0,0,lb,h);ctx.restore()}
  }
  if(f.glow){
    const k=buatKanvas(Math.max(8,Math.round(w/24)),Math.max(8,Math.round(h/24))),kx=k.getContext("2d");
    kx.drawImage(ctx.canvas,0,0,w,h,0,0,k.width,k.height);
    ctx.save();ctx.globalCompositeOperation="screen";ctx.globalAlpha=f.glow;ctx.imageSmoothingQuality="high";
    ctx.drawImage(k,0,0,w,h);ctx.restore();
  }
  if(f.vinyet){
    const g=ctx.createRadialGradient(w/2,h/2,Math.min(w,h)*0.35,w/2,h/2,Math.hypot(w,h)/2);
    g.addColorStop(0,"rgba(0,0,0,0)");g.addColorStop(1,`rgba(20,10,8,${f.vinyet})`);
    ctx.save();ctx.fillStyle=g;ctx.fillRect(0,0,w,h);ctx.restore();
  }
  if(f.grain){
    const d=ctx.getImageData(0,0,w,h),p=d.data,a=f.grain*255;
    for(let i=0;i<p.length;i+=4){const n=(acak()-0.5)*a;p[i]=jepit(p[i]+n);p[i+1]=jepit(p[i+1]+n);p[i+2]=jepit(p[i+2]+n)}
    ctx.putImageData(d,0,0);
  }
}

/* ---------- Receipt Studio (kenangan, BUKAN bukti bayar) ---------- */
const STRUK={
  klasik:{id:"Struk Kenangan",en:"Memory Receipt",item:{id:["Teh tarik hangat","Tawa lepas","Momen spesial"],en:["Warm teh tarik","Free laughter","A special moment"]}},
  sahabat:{id:"Struk Persahabatan",en:"Friendship Receipt",item:{id:["Teman setia","Cerita tanpa ujung","Lelucon rahasia"],en:["Loyal friend","Endless stories","Inside jokes"]}},
  ultah:{id:"Struk Ulang Tahun",en:"Birthday Receipt",item:{id:["Kue & lilin","Doa terbaik","Satu tahun lagi"],en:["Cake & candles","Best wishes","One more year"]}},
  kencan:{id:"Struk Kencan",en:"Date Receipt",item:{id:["Senyum curi-curi","Obrolan sampai malam","Janji ketemu lagi"],en:["Stolen smiles","Late-night talks","A promise to meet again"]}},
  // Kategori khas (isi diacak per sesi). jenis: makanan = menu & harga ala kopitiam; ramalan = 3 ramalan; lagu = playlist.
  makanan:{id:"Struk Makanan",en:"Food Receipt",jenis:"makanan",hias:"makanan"},
  ramalan:{id:"Struk Ramalan",en:"Fortune Receipt",jenis:"ramalan",hias:"ramalan"},
  playlist:{id:"Struk Playlist",en:"Playlist Receipt",jenis:"lagu",hias:"musik",lagu:"campur"},
  hindia:{id:"Struk Lagu Hindia",en:"Hindia Songs Receipt",jenis:"lagu",hias:"musik",lagu:"hindia"},
  perunggu:{id:"Struk Lagu Perunggu",en:"Perunggu Songs Receipt",jenis:"lagu",hias:"musik",lagu:"perunggu"},
  // Tiket & surat ala-ala (jenis "form": data di STRUK_DATA.form). Tambahan 9 Des 2026 (ide pemilik: tema bandara).
  bandara:{id:"Boarding Pass",en:"Boarding Pass",jenis:"form",form:"bandara"},
  bioskop:{id:"Tiket Bioskop",en:"Cinema Ticket",jenis:"form",form:"bioskop"},
  kapal:{id:"Tiket Kapal Mahakam",en:"Mahakam Boat Ticket",jenis:"form",form:"kapal"},
  resep:{id:"Resep Bahagia",en:"Happiness Prescription",jenis:"form",form:"resep"},
  saldo:{id:"Mutasi Saldo Kenangan",en:"Memory Bank Statement",jenis:"form",form:"saldo"}
};
// Data acak struk khas. Judul lagu & nama musisi saja (tanpa lirik, tanpa durasi); judul dicek dari daftar rilis (Des 2026).
const STRUK_DATA={
  makanan:{id:[["Teh Tarik Tjap Dua Koi",18000],["Teh Tarik Es",20000],["Kopi O Kopitiam",15000],["Roti Kaya Bakar",16000],["Bagel Telur Keju",28000],
    ["Wrap Ayam Sambal Matah",30000],["Teh Susu Gula Aren",22000],["Roti Bakar Srikaya",15000],["Es Teh Leci",18000],["Kentang Goreng Garam Laut",20000],
    ["Kue Lapis Legit",12000],["Teh Melati Hangat",12000],["Kopi Susu Karavan",20000],["Pisang Goreng Madu",15000],["Martabak Mini Coklat",18000]],
    en:[["Tjap Dua Koi Pulled Tea",18000],["Iced Pulled Tea",20000],["Kopitiam Black Coffee",15000],["Kaya Toast",16000],["Egg & Cheese Bagel",28000],
    ["Sambal Matah Chicken Wrap",30000],["Palm Sugar Milk Tea",22000],["Srikaya Toast",15000],["Iced Lychee Tea",18000],["Sea Salt Fries",20000],
    ["Layered Spice Cake",12000],["Warm Jasmine Tea",12000],["Caravan Milk Coffee",20000],["Honey Banana Fritters",15000],["Mini Chocolate Martabak",18000]]},
  ramalan:{id:[["CINTA",["Ada yang diam-diam menyimpan fotomu.","Hatimu sedang dirawat orang yang tepat.","Pesan yang kamu tunggu akan datang.","Cinta datang lewat obrolan sederhana."]],
    ["REZEKI",["Rezeki datang dari arah tak terduga minggu ini.","Tabunganmu tumbuh pelan tapi pasti.","Peluang baru datang dari teman lama.","Keputusan beranimu akan dibalas manis."]],
    ["KESEHATAN",["Tidur cukup malam ini, besok kamu bersinar.","Minum air putih lebih banyak, kulitmu berterima kasih.","Jalan kaki sore membawa ide bagus.","Tawa hari ini obat paling ampuh."]]],
    en:[["LOVE",["Someone quietly keeps your photo.","Your heart is cared for by the right person.","The message you're waiting for is coming.","Love arrives through a simple chat."]],
    ["FORTUNE",["Luck comes from an unexpected place this week.","Your savings grow slowly but surely.","A new chance comes from an old friend.","Your brave choice will be sweetly rewarded."]],
    ["HEALTH",["Sleep well tonight, you'll shine tomorrow.","Drink more water, your skin will thank you.","An evening walk brings a good idea.","Today's laughter is the best medicine."]]]},
  warna:{id:["Hijau Teh","Merah Lentera","Emas Koi","Biru Mahakam","Putih Melati","Jingga Senja"],en:["Tea Green","Lantern Red","Koi Gold","Mahakam Blue","Jasmine White","Sunset Orange"]},
  lagu:{
    hindia:["Evaluasi","Secukupnya","Besok Mungkin Kita Sampai","Rumah ke Rumah","Membasuh","Untuk Apa / Untuk Apa?",
      "Belum Tidur","Evakuasi","Jam Makan Siang","Dehidrasi","Apapun Yang Terjadi","Mata Air"].map(j=>[j,"Hindia"]),
    perunggu:["33x","Biang Lara","Tarung Bebas","Pastikan Riuh Akhiri Malammu","Ini Abadi","Kalibata, 2012","Pikiran Yang Matang"].map(j=>[j,"Perunggu"]),
    lain:[["Hati-Hati di Jalan","Tulus"],["Monokrom","Tulus"],["Bertaut","Nadin Amizah"],["Rumpang","Nadin Amizah"],["Sial","Mahalini"],
      ["Gala Bunga Matahari","Sal Priadi"],["Kita Usahakan Rumah Itu","Sal Priadi"],["Sampai Jadi Debu","Banda Neira"],["Melukis Senja","Budi Doremi"],
      ["Dan","Sheila on 7"],["Sephia","Sheila on 7"],["Kangen","Dewa 19"],["Komang","Raim Laode"],["Tak Segampang Itu","Anggi Marito","3:58"]]}
};

/* Struk "form": judul, besar (kode asal → tujuan), baris [label, pilihan] atau pasang (acak n pasangan), catatan, barcode hias.
   Token nilai: #JAM = jam sekarang, # = angka acak, @ = huruf acak. */
STRUK_DATA.form={
  bandara:{judul:{id:"BOARDING PASS · KOI AIR",en:"BOARDING PASS · KOI AIR"},
    besar:{asal:["AAP",{id:"Samarinda",en:"Samarinda"}],tujuan:{id:[["BHG","Bahagia"],["RDU","Rindu"],["MSD","Masa Depan"],["LBR","Liburan"],["MPI","Mimpi"],["PLG","Pulang"]],en:[["HPY","Happiness"],["HME","Home"],["DRM","Dreams"],["FTR","The Future"],["HOL","Holiday"]]}},
    baris:[[{id:"PENERBANGAN",en:"FLIGHT"},["KA-###"]],[{id:"GERBANG",en:"GATE"},["A#","B#","C#"]],[{id:"KURSI",en:"SEAT"},["#@"]],
      [{id:"KELAS",en:"CLASS"},{id:["Bisnis Kenangan","Ekonomi Bahagia","Utama Tawa"],en:["Memory Business","Happy Economy","First Laugh"]}],
      [{id:"BOARDING",en:"BOARDING"},["#JAM"]],[{id:"BAGASI",en:"BAGGAGE"},{id:["Penuh cerita","Oleh-oleh senyum","Rindu 20 kg"],en:["Full of stories","Souvenir smiles","20 kg of longing"]}]],
    catatan:{id:["Pintu ditutup kalau kamu belum senyum.","Kenakan sabuk pengaman, perjalanan ini seru.","Penumpang wajib bawa teman foto."],en:["Gate closes until you smile.","Fasten your seatbelt: fun ride ahead.","Passengers must bring a photo buddy."]},barcode:true},
  kapal:{judul:{id:"TIKET KAPAL SUNGAI MAHAKAM",en:"MAHAKAM RIVER BOAT TICKET"},
    besar:{asal:["SMD",{id:"Samarinda",en:"Samarinda"}],tujuan:{id:[["TGR","Tenggarong"],["MLK","Melak"],["SNJ","Senja"],["BHG","Bahagia"]],en:[["TGR","Tenggarong"],["MLK","Melak"],["SST","Sunset"],["HPY","Happiness"]]}},
    baris:[[{id:"KAPAL",en:"BOAT"},{id:["KM Koi Berenang","KM Teh Tarik","KM Lampion"],en:["MV Swimming Koi","MV Teh Tarik","MV Lantern"]}],[{id:"DERMAGA",en:"PIER"},["#"]],
      [{id:"DEK",en:"DECK"},{id:["Atas, dekat jendela","Bawah, dekat teh"],en:["Upper, by the window","Lower, by the tea"]}],[{id:"BERANGKAT",en:"DEPARTS"},["#JAM"]],
      [{id:"BAWAAN",en:"CARRY-ON"},{id:["Bekal tawa","Cerita panjang","Foto kenangan"],en:["Packed laughs","Long stories","Memory photos"]}]],
    catatan:{id:["Lihat matahari tenggelam di Mahakam, jangan lupa foto.","Kapal berangkat tepat waktu, kenangan tidak."],en:["Watch the Mahakam sunset, and take a photo.","The boat leaves on time; memories don't."]},barcode:true},
  bioskop:{judul:{id:"TIKET BIOSKOP · STUDIO KOI",en:"CINEMA TICKET · STUDIO KOI"},
    besar:{teks:{id:["Kisah Kita","Teh Sore di Mahakam","Dua Koi Satu Cerita","Senyum Terakhir di Karavan"],en:["Our Story","Tea Time on the Mahakam","Two Koi, One Story","Last Smile at the Caravan"]}},
    baris:[[{id:"STUDIO",en:"STUDIO"},["#"]],[{id:"KURSI",en:"SEAT"},["@#"]],[{id:"JAM TAYANG",en:"SHOWTIME"},["#JAM"]],
      [{id:"GENRE",en:"GENRE"},{id:["Komedi Romantis","Drama Persahabatan","Petualangan"],en:["Rom-com","Friendship Drama","Adventure"]}],
      [{id:"RATING",en:"RATING"},["SU"]],[{id:"CAMILAN",en:"SNACK"},{id:["Popcorn + teh tarik","Roti bakar + es teh"],en:["Popcorn + teh tarik","Toast + iced tea"]}]],
    catatan:{id:["Matikan ponsel, nyalakan senyum.","Kamu pemeran utamanya hari ini."],en:["Phones off, smiles on.","You're the lead role today."]},barcode:true},
  resep:{judul:{id:"APOTEK KOI · RESEP BAHAGIA",en:"KOI PHARMACY · HAPPY Rx"},
    baris:[[{id:"DOKTER",en:"DOCTOR"},{id:["dr. Koi, Sp.B (Bahagia)"],en:["Dr. Koi, MD (Joy)"]}],[{id:"PASIEN",en:"PATIENT"},{id:["Kamu yang lagi senyum"],en:["You, smiling"]}]],
    pasang:{n:5,id:[["R/ Tertawa lepas","3x sehari"],["R/ Teh tarik hangat","1 gelas sore"],["R/ Peluk teman","Sesuai perlu"],["R/ Tidur cukup","8 jam"],["R/ Jalan sore","15 menit"],["R/ Foto bareng","Setiap ketemu"],["R/ Bilang terima kasih","Sebanyaknya"]],
      en:[["Rx Big laughs","3x a day"],["Rx Warm teh tarik","1 cup at dusk"],["Rx Hug a friend","As needed"],["Rx Good sleep","8 hours"],["Rx Evening walk","15 minutes"],["Rx Group photo","Every meetup"],["Rx Say thank you","Often"]]},
    catatan:{id:["Tidak ada efek samping selain pipi pegal.","Habiskan, jangan dibagi setengah."],en:["No side effects except sore cheeks.","Finish the dose; share the joy."]}},
  saldo:{judul:{id:"MUTASI SALDO KENANGAN",en:"MEMORY BANK STATEMENT"},
    baris:[[{id:"NO. REK",en:"ACCOUNT"},["####-####-##"]],[{id:"NAMA",en:"NAME"},{id:["Tamu Spesial"],en:["Special Guest"]}]],
    pasang:{n:5,id:[["CR Tawa lepas","+1.000"],["CR Teman baru","+500"],["CR Teh tarik","+250"],["DB Galau","-0"],["CR Pelukan","+750"],["CR Foto bareng","+999"],["DB Drama","-0"]],
      en:[["CR Big laugh","+1,000"],["CR New friend","+500"],["CR Teh tarik","+250"],["DB Blues","-0"],["CR Hug","+750"],["CR Group photo","+999"],["DB Drama","-0"]]},
    total:{id:["SALDO AKHIR","∞"],en:["CLOSING BALANCE","∞"]},
    catatan:{id:["Saldo kenangan tidak bisa ditarik, hanya bisa ditambah.","Bunga: 100% bahagia per kunjungan."],en:["Memories can't be withdrawn, only added.","Interest: 100% joy per visit."]}}
};
// Isi acak per struk (unik tiap sesi, tetap sama selama satu sesi): pesanan tambahan, ramalan koi, koi pelindung.
const STRUK_ACAK={
  item:{id:["Hoki koi","Pelukan wangi teh","Foto tanpa kedip","Gaya andalan","Senyum lebar","Rambut paling rapi","Pose candid","Tawa kecil",
              "Mata berbinar","Cerita lucu","Momen langka","Teman terbaik","Gula aren cinta","Uap teh pagi","Lampion menyala","Angin Mahakam"],
        en:["Koi luck","Tea-scented hug","No-blink photo","Signature pose","Big smile","Best hair day","Candid pose","Little laugh",
              "Sparkling eyes","Funny story","Rare moment","Best friend","Palm sugar love","Morning tea steam","Glowing lanterns","Mahakam breeze"]},
  ramal:{id:["Rezekimu mengalir seperti teh tarik: pelan, manis, dan tidak berhenti.","Hari ini ada kabar baik dari arah yang tidak kamu duga.",
              "Seseorang diam-diam mengagumi senyummu.","Langkah kecil hari ini jadi cerita besar bulan depan.","Koi berenang melawan arus, kamu juga bisa.",
              "Teman lama akan menghubungimu dalam waktu dekat.","Simpan struk ini: keberuntunganmu sedang naik.","Kesabaranmu minggu ini dibalas manis.",
              "Ada pintu baru terbuka, beranikan diri mengetuk.","Tawa hari ini menyembuhkan lelah seminggu.","Hal yang kamu tunggu sudah dekat.",
              "Jadilah koi: tenang di permukaan, kuat di dalam.","Rencana yang tertunda akan menemukan waktunya.","Senyummu hari ini menular ke tiga orang.",
              "Keberanian kecil membawa hadiah besar.","Malam ini tidurmu nyenyak, besok harimu cerah.","Ada rezeki di gelas teh berikutnya.",
              "Orang di sebelahmu beruntung punya kamu.","Doamu sedang dalam perjalanan pulang.","Hari baik dimulai dari foto ini."],
         en:["Your fortune flows like teh tarik: slow, sweet and unstoppable.","Good news is coming from an unexpected direction.",
              "Someone quietly admires your smile.","Today's small step becomes next month's big story.","Koi swim against the current, so can you.",
              "An old friend will reach out soon.","Keep this receipt: your luck is rising.","Your patience this week will be sweetly rewarded.",
              "A new door is opening, be brave and knock.","Today's laughter heals a whole week of tiredness.","What you're waiting for is close.",
              "Be like a koi: calm on the surface, strong inside.","Delayed plans will find their moment.","Your smile today spreads to three people.",
              "Small courage brings big rewards.","Tonight you'll sleep well, tomorrow will be bright.","There's luck in your next cup of tea.",
              "The person beside you is lucky to have you.","Your prayers are on their way home.","A good day starts with this photo."]},
  koi:["Kohaku","Showa","Sanke","Tancho","Asagi","Ogon","Shusui","Bekko","Utsuri","Kujaku"]
};
// Acak berbenih (mulberry32 dari teks benih): benih sama = struk sama (pratinjau = hasil akhir).
function acak(benih){let h=1779033703^String(benih||"").length;for(const c of String(benih||""))h=Math.imul(h^c.charCodeAt(0),3432918353),h=h<<13|h>>>19;
  let a=h>>>0;return ()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}}
const STRUK_URUT=["klasik","makanan","ramalan","playlist","hindia","perunggu","sahabat","ultah","kencan","bandara","kapal","bioskop","resep","saldo"];

/* ---------- Kartu Koi (TCG original Koi Universe) ---------- */
const ELEMEN={
  air:{id:"Air",en:"Water",warna:"#3d6fb6",kekuatan:{id:"Arus Tenang: memulihkan semangat teman satu kolam.",en:"Calm Current: restores the spirit of pond-mates."}},
  api:{id:"Api",en:"Fire",warna:"#b3262e",kekuatan:{id:"Sisik Bara: menghangatkan suasana paling dingin.",en:"Ember Scales: warms the coldest room."}},
  angin:{id:"Angin",en:"Wind",warna:"#4c9b78",kekuatan:{id:"Riak Angin: selalu datang tepat waktu.",en:"Wind Ripple: always arrives right on time."}},
  tanah:{id:"Tanah",en:"Earth",warna:"#8a6d2c",kekuatan:{id:"Batu Kolam: teguh menjaga janji.",en:"Pond Stone: keeps every promise."}},
  bulan:{id:"Bulan",en:"Moon",warna:"#5b5f8f",kekuatan:{id:"Cahaya Bulan: bersinar paling terang di malam hari.",en:"Moonlight: shines brightest at night."}},
  matahari:{id:"Matahari",en:"Sun",warna:"#C9A24B",kekuatan:{id:"Fajar Emas: membawa keberuntungan pagi.",en:"Golden Dawn: brings morning luck."}}
};
const ELEMEN_URUT=["air","api","angin","tanah","bulan","matahari"];
const RARITY_WARNA={"Common":"#8f9993","Uncommon":"#4c9b78","Rare":"#3d6fb6","Super Rare":"#7b4fb3","Ultra Rare":"#C9A24B",
  "Epic":"#b3262e","Legendary":"#e0b84f","Secret Rare":"#d8d2c4"};

/* ---------- Tema ---------- */
const TEMA_DASAR={paper:"#F6EFDF",ink:"#0E4D32",accent:"#C9A24B",pattern:"fret",font:"serif",
  title:"Tjap Dua Koi",subtitle:"",showLogo:true,filter:"asli"};
const temaCfg=c=>Object.assign({},TEMA_DASAR,c||{});
const FONT={serif:'"Shippori Mincho","Noto Serif JP",Georgia,serif',sans:'"Inter",system-ui,sans-serif',
  mono:'"JetBrains Mono",ui-monospace,monospace'};

/* ---------- Bahasa ---------- */
const TEKS={
  id:{mulai:"Sentuh untuk mulai",slogan:"Create. Experience. Collect.",sambut:"Ciptakan kenangan di atelier kami",
    setuju:"Sebelum mulai",setujuIsi:"Foto dan video gerak kamu disimpan aman selama {hari} hari, hanya bisa dibuka lewat QR milikmu. Setelah itu dihapus otomatis.",
    setujuCek:"Saya setuju difoto dan hasilnya disimpan sesuai aturan di atas",lanjut:"Lanjut",kembali:"Kembali",
    pilihGaya:"Pilih gaya foto",pilihTema:"Pilih tema",
    single:"Satu Foto",strip2:"Strip 2 Foto",strip3:"Strip 3 Foto",strip4:"Strip 4 Foto",grid4:"Kolase 2×2",
    receipt:"Struk Kenangan",hidup:"Struk Hidup (video)",card:"Kartu Koi",jenisStruk:"Jenis struk",namaKartu:"Nama karakter",elemen:"Elemen",
    bukanBayar:"BUKAN BUKTI PEMBAYARAN",kartuAsli:"Kartu asli Koi Universe",
    poster:"Poster Film",tiket:"Tiket Konser",judulAdegan:"Judul film / momen",pemeran:"Dibintangi",artis:"Artis / band",lagu:"Lagu favorit",
    fotoKe:"Foto {i} dari {n}",siap:"Siap?",senyum:"Senyum!",ambil:"Ambil foto",
    tinjau:"Cek hasilnya",ulang:"Ulang",filter:"Filter",terang:"Terang",kontras:"Kontras",saturasi:"Warna",
    pesan:"Tulisan (opsional)",tanggal:"Tampilkan tanggal",simpan:"Jadikan kenangan",
    proses:"Merangkai kenanganmu…",unggah:"Mengunggah {p}%",hasil:"Kenanganmu siap",
    pindai:"Pindai QR dengan HP untuk unduh, putar ulang, dan bagikan",berlaku:"Berlaku sampai {tgl}",
    selesai:"Selesai",cetak:"Cetak struk",cetakFoto:"Cetak foto (4R)",cetakFoto_bagikan:"Pilih Print atau aplikasi printer foto.",cetakFoto_cetak:"Pilih printer foto, kertas 4R / 4x6.",cetakFoto_unduh:"Gambar disimpan; cetak lewat aplikasi printer foto.",kertas:"Lebar kertas printer",salinan:"Salinan: {n}",cetakJalan:"Mencetak…",cetakDingin:"Printer istirahat dulu biar awet… {n}",cetakOk:"Struk tercetak. Sobek pelan ke samping.",cetakQr:"Scan: simpan foto & video",cetakSimpan:"Cetak struk (app printer)",cetakBagikan:"Pilih app printer thermal (mis. iPrint / Thermer) atau Print.",cetakTanpaBt:"Gambar struk siap: simpan/bagikan lalu cetak lewat aplikasi printer. Untuk cetak langsung, buka booth di Bluefy (iPhone/iPad) atau Chrome (Android).",acara:"Mau booth seperti ini di pernikahan atau acaramu? Atelier Dua Kenari, saudara Tjap Dua Koi. Info ada di halaman QR.",gerak:"Motion Memory ikut tersimpan",tanpaGerak:"Video gerak tidak tersedia di perangkat ini; foto tetap tersimpan",
    kameraGagal:"Kamera tidak bisa dibuka. Panggil kru kami ya.",kameraIzin:"Izinkan kamera di Pengaturan iPad → Safari → Kamera.",
    gagal:"Ada kendala. Coba lagi atau panggil kru.",cobaLagi:"Coba lagi",rawat:"Sedang dirapikan sebentar",
    batal:"Batal",habis:"Waktu habis, kembali ke awal",ganti:"Ganti kamera",
    tiketJudul:"Masukkan kode tiket",tiketIsi:"Kode 6 huruf dari halaman tiket di HP kamu.",tiketKode:"Kode tiket",tiketCek:"Pakai kode",
    tiketBeli:"Belum punya tiket? Pindai untuk beli dengan poin Kolam Koi atau QRIS.",
    qrisSini:"Bayar QRIS di sini",qrisAjak:"Mau foto di booth ini? Bayar langsung di sini",qrisAjakMulai:"mulai {rp}",qrisLangkah1:"Pilih jenis foto",qrisLangkah2:"Scan QRIS & bayar (semua e-wallet / m-banking)",qrisLangkah3:"Kasir konfirmasi, langsung mulai foto",tiketAtau:"Sudah punya kode tiket?",produkJudul:"Mau foto apa?",produkKosong:"Belum ada produk booth yang dijual. Hubungi kasir.",qrisJudul:"{produk} · bayar {rp} lewat QRIS",qrisIsi:"Scan QRIS ini dengan aplikasi bank/e-wallet. Setelah bayar, tunjukkan kode di bawah ke kasir.",qrisKode:"Kode untuk kasir",qrisTunggu:"Menunggu kasir menerima pembayaran… Layar ini lanjut sendiri.",qrisDitolak:"Pembayaran QRIS tidak diterima kasir.",
    tiket_tidak_ada:"Kode tidak ditemukan. Cek lagi hurufnya.",tiket_dipakai:"Kode ini sudah dipakai.",
    tiket_menunggu:"Pembayaranmu masih dicek kasir. Tunggu sebentar ya.",tiket_ditolak:"Kode ini tidak berlaku. Hubungi kasir.",
    kenangan:"KARTU KENANGAN · TANPA NILAI TUKAR",kenanganIsi:"Kartu kenang-kenangan: tidak bisa ditukar, dijual, atau dipakai di Kolam Koi.",
    tiketPilih:"Pilih cara mulai",hargaMulaiKecil:"mulai",tiketPilihIsi:"Tiga cara, hasil fotonya sama. Pilih yang paling gampang buatmu.",tiketKodeIsi:"Kode 6 huruf dari kasir atau dari halaman tiket di HP kamu.",tiketMemberJudul:"Member Kolam Koi: tukar poin",tiketMemberIsi:"Pindai dengan HP, tukar poin jadi tiket (bisa juga bayar QRIS dari HP). Lalu ketik kodenya di kotak kode.",tiketMemberPoin:"{n} poin per tiket",
    jejakLabel:"Langkah {i} dari {n}",jejakSetuju:"Setuju",jejakTiket:"Tiket",jejakGaya:"Gaya",jejakTema:"Tema",jejakFoto:"Foto",jejakQr:"QR",
    sambutSlogan:"Sepasang koi, secangkir teh",sambutLangkah1:"Pilih gaya",sambutLangkah2:"Berpose",sambutLangkah3:"Pindai QR",sambutMulaiRp:"mulai {rp}",
    setujuLead:"Privasimu kami jaga. Begini foto kamu disimpan:",setujuFakta1:"Aman {hari} hari",setujuFakta1b:"Foto & video gerak tersimpan rapi",
    setujuFakta2:"Hanya lewat QR milikmu",setujuFakta2b:"Kamu yang pilih mau dibagi ke siapa",setujuFakta3:"Lalu dihapus otomatis",setujuFakta3b:"Tanpa perlu minta ke kru",
    produkIsi:"Pilih satu, lalu bayar QRIS di layar berikutnya.",produkGaya:"{n} pilihan gaya",produkLangkah:"Langkah 1 dari 3",
    qrisLangkahIni:"Langkah 2 dari 3",qrisTotal:"Total bayar",qrisSisa:"Sisa waktu {w}",
    gayaIsi:"Tiap gaya punya bingkai sendiri. Ketuk satu untuk lanjut.",gayaTiket:"Sesuai tiketmu",fotoN:"{n} foto",fotoN1:"1 foto",
    temaIsi:"Pratinjau sudah memakai gaya {gaya} pilihanmu.",pilihStruk:"Pilih struk kamu",pilihStrukIsi:"Pilih kategori dulu, lalu satu struk. Fotomu di atas, isinya diacak tiap foto.",kategoriStruk:"Kategori struk",kat_musik:"Musik",kat_momen:"Momen",kat_seru:"Seru-seruan",ketStruk_sahabat:"Buat foto bareng teman",ketStruk_ultah:"Buat yang lagi ulang tahun",ketStruk_kencan:"Buat kamu berdua",kat_tiket:"Tiket & Surat",ketStruk_bandara:"Terbang ke Bahagia dari Samarinda",ketStruk_bioskop:"Kursi, studio, dan film kalian",ketStruk_kapal:"Menyusuri Sungai Mahakam",ketStruk_resep:"Obat tertawa 3x sehari",ketStruk_saldo:"Saldo kenangan yang terus bertambah",jejakStruk:"Struk",strukDipilih:"Jenis struk: {nama} · isinya diacak tiap foto",ketStruk_klasik:"Pesanan lucu: tawa lepas, momen spesial",ketStruk_makanan:"Menu & harga ala kopitiam",ketStruk_ramalan:"Ramalan cinta, rezeki, kesehatan",ketStruk_playlist:"5 lagu Indonesia, seperti pemutar musik",ketStruk_hindia:"Daftar lagu Hindia",ketStruk_perunggu:"Daftar lagu Perunggu",kameraPetunjuk:"Ketuk tombol emas. Hitung mundur 3 detik, lalu senyum!",bidikMata:"Mata di garis · kotak = yang dicetak",
    tinjauIsi:"Atur sesukamu, lalu jadikan kenangan.",grpJepretan:"Jepretan",grpWarna:"Warna & cahaya",grpTulisan:"Tulisan di bingkai",
    hasilLangkah1:"Buka kamera HP",hasilLangkah2:"Pindai QR ini",hasilLangkah3:"Unduh & bagikan",hasilKembali:"Layar kembali ke awal sendiri",
    galatBantu:"Tidak apa-apa, coba sekali lagi. Kalau masih gagal, panggil kru kami ya.",prosesIsi:"Sebentar ya, bingkai & tulisan sedang dirangkai.",
    asli:"Asli",hangat:"Hangat",sejuk:"Sejuk",mono:"Monokrom",sepia:"Sepia",pudar:"Pudar",cerah:"Cerah"},
  en:{mulai:"Touch to begin",slogan:"Create. Experience. Collect.",sambut:"Craft a memory in our atelier",
    setuju:"Before we begin",setujuIsi:"Your photos and motion clip are stored securely for {hari} days and can only be opened with your own QR. After that they are deleted automatically.",
    setujuCek:"I agree to be photographed and to have the result stored as described above",lanjut:"Continue",kembali:"Back",
    pilihGaya:"Choose your format",pilihTema:"Choose a theme",
    single:"Single Photo",strip2:"2-Photo Strip",strip3:"3-Photo Strip",strip4:"4-Photo Strip",grid4:"2×2 Collage",
    receipt:"Memory Receipt",hidup:"Living Receipt (video)",card:"Koi Card",jenisStruk:"Receipt type",namaKartu:"Character name",elemen:"Element",
    bukanBayar:"NOT A PROOF OF PAYMENT",kartuAsli:"Genuine Koi Universe card",
    poster:"Movie Poster",tiket:"Concert Ticket",judulAdegan:"Film / moment title",pemeran:"Starring",artis:"Artist / band",lagu:"Favourite song",
    fotoKe:"Photo {i} of {n}",siap:"Ready?",senyum:"Smile!",ambil:"Take photo",
    tinjau:"Review",ulang:"Retake",filter:"Filter",terang:"Brightness",kontras:"Contrast",saturasi:"Colour",
    pesan:"Caption (optional)",tanggal:"Show date",simpan:"Make it a memory",
    proses:"Crafting your memory…",unggah:"Uploading {p}%",hasil:"Your memory is ready",
    pindai:"Scan the QR with your phone to download, replay and share",berlaku:"Available until {tgl}",
    selesai:"Done",cetak:"Print receipt",cetakFoto:"Print photo (4x6)",cetakFoto_bagikan:"Choose Print or the photo printer app.",cetakFoto_cetak:"Choose the photo printer, 4x6 paper.",cetakFoto_unduh:"Image saved; print it from the photo printer app.",kertas:"Printer paper width",salinan:"Copies: {n}",cetakJalan:"Printing…",cetakDingin:"Letting the printer cool down… {n}",cetakOk:"Printed. Tear gently sideways.",cetakQr:"Scan: save your photo & video",cetakSimpan:"Print receipt (printer app)",cetakBagikan:"Choose the thermal printer app (e.g. iPrint / Thermer) or Print.",cetakTanpaBt:"This browser has no Bluetooth. The receipt image was saved; print it from the printer app, or open the booth in Bluefy (iPad) / Chrome (Android).",acara:"Want a booth like this at your wedding or event? Atelier Dua Kenari, our sister studio. Details on the QR page.",gerak:"Motion Memory saved too",tanpaGerak:"Motion video isn't available on this device; your photo is saved",
    kameraGagal:"The camera couldn't start. Please call our crew.",kameraIzin:"Allow camera in iPad Settings → Safari → Camera.",
    gagal:"Something went wrong. Try again or call our crew.",cobaLagi:"Try again",rawat:"We'll be right back",
    batal:"Cancel",habis:"Time's up, back to start",ganti:"Switch camera",
    tiketJudul:"Enter your ticket code",tiketIsi:"The 6-letter code from the ticket page on your phone.",tiketKode:"Ticket code",tiketCek:"Use code",
    tiketBeli:"No ticket yet? Scan to buy with Kolam Koi points or QRIS.",
    qrisSini:"Pay with QRIS here",qrisAjak:"Want a photo here? Pay right on this screen",qrisAjakMulai:"from {rp}",qrisLangkah1:"Choose your photo",qrisLangkah2:"Scan QRIS & pay (any e-wallet / mobile banking)",qrisLangkah3:"Our cashier confirms, then start shooting",tiketAtau:"Already have a ticket code?",produkJudul:"What would you like?",produkKosong:"No booth products on sale yet. Please see our cashier.",qrisJudul:"{produk} · pay {rp} with QRIS",qrisIsi:"Scan this QRIS with your bank/e-wallet app. After paying, show the code below to our cashier.",qrisKode:"Code for the cashier",qrisTunggu:"Waiting for the cashier to confirm… This screen continues by itself.",qrisDitolak:"The cashier did not confirm this QRIS payment.",
    tiket_tidak_ada:"Code not found. Check the letters.",tiket_dipakai:"This code has already been used.",
    tiket_menunggu:"Your payment is still being checked by our cashier.",tiket_ditolak:"This code isn't valid. Please see our cashier.",
    kenangan:"SOUVENIR CARD · NO EXCHANGE VALUE",kenanganIsi:"Souvenir card: it can't be exchanged, sold or used in Kolam Koi.",
    tiketPilih:"Choose how to start",hargaMulaiKecil:"from",tiketPilihIsi:"Three ways, the same great photo. Pick whichever is easiest.",tiketKodeIsi:"The 6-letter code from our cashier or from the ticket page on your phone.",tiketMemberJudul:"Kolam Koi members: use points",tiketMemberIsi:"Scan with your phone and turn points into a ticket (or pay QRIS from your phone). Then type the code in the code box.",tiketMemberPoin:"{n} points per ticket",
    jejakLabel:"Step {i} of {n}",jejakSetuju:"Agree",jejakTiket:"Ticket",jejakGaya:"Format",jejakTema:"Theme",jejakFoto:"Photo",jejakQr:"QR",
    sambutSlogan:"A pair of koi, a cup of tea",sambutLangkah1:"Pick a format",sambutLangkah2:"Strike a pose",sambutLangkah3:"Scan the QR",sambutMulaiRp:"from {rp}",
    setujuLead:"Your privacy matters. Here's how your photos are kept:",setujuFakta1:"Safe for {hari} days",setujuFakta1b:"Photos & motion clip stored neatly",
    setujuFakta2:"Only via your own QR",setujuFakta2b:"You decide who to share it with",setujuFakta3:"Then deleted automatically",setujuFakta3b:"No need to ask our crew",
    produkIsi:"Pick one, then pay with QRIS on the next screen.",produkGaya:"{n} formats",produkLangkah:"Step 1 of 3",
    qrisLangkahIni:"Step 2 of 3",qrisTotal:"Amount to pay",qrisSisa:"Time left {w}",
    gayaIsi:"Each format has its own frame. Tap one to continue.",gayaTiket:"Included in your ticket",fotoN:"{n} photos",fotoN1:"1 photo",
    temaIsi:"The preview already uses your {gaya} format.",pilihStruk:"Pick your receipt",pilihStrukIsi:"Pick a category, then one receipt. Your photo sits on top; the rest is shuffled every photo.",kategoriStruk:"Receipt category",kat_musik:"Music",kat_momen:"Moments",kat_seru:"Just for fun",ketStruk_sahabat:"For photos with friends",ketStruk_ultah:"For the birthday person",ketStruk_kencan:"For the two of you",kat_tiket:"Tickets & Papers",ketStruk_bandara:"Fly from Samarinda to Happiness",ketStruk_bioskop:"Your seat, studio and film",ketStruk_kapal:"Cruise the Mahakam River",ketStruk_resep:"Laugh 3 times a day",ketStruk_saldo:"A memory balance that keeps growing",jejakStruk:"Receipt",strukDipilih:"Receipt type: {nama} · shuffled every photo",ketStruk_klasik:"Funny order: free laughter, a special moment",ketStruk_makanan:"Kopitiam-style menu & prices",ketStruk_ramalan:"Fortunes for love, luck, health",ketStruk_playlist:"5 Indonesian songs, like a music player",ketStruk_hindia:"Hindia song list",ketStruk_perunggu:"Perunggu song list",kameraPetunjuk:"Tap the gold button. 3-second countdown, then smile!",bidikMata:"Eyes on the line · frame = what prints",
    tinjauIsi:"Adjust it your way, then make it a memory.",grpJepretan:"Your shots",grpWarna:"Colour & light",grpTulisan:"Text on the frame",
    hasilLangkah1:"Open your phone camera",hasilLangkah2:"Scan this QR",hasilLangkah3:"Download & share",hasilKembali:"This screen returns to the start by itself",
    galatBantu:"No worries, try once more. If it still fails, please call our crew.",prosesIsi:"Hang on, we're adding your frame and text.",
    asli:"Original",hangat:"Warm",sejuk:"Cool",mono:"Mono",sepia:"Sepia",pudar:"Faded",cerah:"Vivid"}
};
function t(lang,kunci,isi){
  let s=(TEKS[lang]&&TEKS[lang][kunci])||TEKS.id[kunci]||kunci;
  if(isi)for(const k of Object.keys(isi))s=s.split("{"+k+"}").join(String(isi[k]));
  return s;
}

/* ---------- Util ---------- */
// Tanggal WITA (Samarinda), mis. "30 Nov 2026".
function tglWita(d,lang){
  try{return new Intl.DateTimeFormat(lang==="en"?"en-GB":"id-ID",{timeZone:"Asia/Makassar",day:"numeric",month:"short",year:"numeric"}).format(d)}
  catch(e){return d.toISOString().slice(0,10)}
}
// Jenis video yang bisa direkam (iPad Safari: mp4; Chrome: webm). null = tidak bisa (fallback foto saja).
function pilihMime(bisa){
  for(const m of ["video/mp4;codecs=avc1","video/mp4","video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"])
    if(bisa(m))return m;
  return null;
}
const mimeDasar=m=>String(m||"").split(";")[0].trim();
const ekstensi=m=>mimeDasar(m)==="video/mp4"?"mp4":"webm";
const jalur=(uid,sesi,nama)=>uid+"/"+sesi+"/"+nama;
// Ambil token tanda tangan dari URL bertanda tangan Supabase.
function tandaTangan(url){const m=/[?&]token=([A-Za-z0-9._~-]+)/.exec(String(url||""));return m?m[1]:null}
// URL berkas bertanda tangan untuk halaman QR. unduh = nama berkas (opsional).
function urlBerkas(supabaseUrl,path,sig,unduh){
  const p=String(path).split("/").map(encodeURIComponent).join("/");
  return supabaseUrl.replace(/\/+$/,"")+"/storage/v1/object/sign/booth/"+p+"?token="+encodeURIComponent(sig)
    +(unduh?"&download="+encodeURIComponent(unduh):"");
}
const tokenSah=s=>/^[0-9a-f]{32}$/.test(String(s||""));
// Halaman QR memakai fragmen (#token): token tidak terkirim ke server web/log/referer.
const urlMemori=(dasar,token)=>String(dasar).replace(/#.*$/,"")+"#"+token;

/* Ikon bentuk frame (SVG) dari tata letak: kertas, kotak foto, garis judul. Dipakai kiosk, halaman member, pemilik. */
function ikonLayout(l){const L=tataLetak(l);
  return `<svg viewBox="0 0 ${L.w} ${L.h}" class="ikon-layout" aria-hidden="true"><rect width="${L.w}" height="${L.h}" rx="24" class="kertas"/>
  ${L.slots.map(r=>`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="8" class="slot"/>`).join("")}
  <rect x="${L.w*0.3}" y="${L.footer.y+L.footer.h*0.35}" width="${L.w*0.4}" height="${L.footer.h*0.12}" rx="6" class="slot"/></svg>`.replace(/\s+/g," ")}
// Gaya yang mewakili satu produk (Strip Foto → strip 3).
const gayaWakil=ls=>{const a=Array.isArray(ls)&&ls.length?ls:["strip3"];return a.includes("strip3")?"strip3":a[0]};
const BoothInti={MEREK,ikonLayout,gayaWakil,LAYOUT,LAYOUT_URUT,LAYOUT_PENUH,tataLetak,potongCover,FILTER,FILTER_URUT,FILTER_GALERI,filterPiksel,efekKanvas,rapikan,TEMA_DASAR,temaCfg,FONT,
  STRUK,STRUK_URUT,STRUK_ACAK,STRUK_DATA,acak,ELEMEN,ELEMEN_URUT,RARITY_WARNA,
  TEKS,t,tglWita,pilihMime,mimeDasar,ekstensi,jalur,tandaTangan,urlBerkas,tokenSah,urlMemori};
if(typeof module!=="undefined"&&module.exports)module.exports=BoothInti;else g.BoothInti=BoothInti;
})(typeof window!=="undefined"?window:globalThis);
