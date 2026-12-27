/* Struk Hidup (24 Des 2026): video Story 9:16 dari cetakan tamu. Cetakan SELALU utuh, tidak pernah terpotong.
   Alur: foto tampil besar satu per satu -> terbang masuk ke tempatnya di cetakan -> cetakan utuh, elemennya bergerak -> berulang mulus.
   Digambar bingkai demi bingkai (gambar(x,t)) lalu disandikan WebCodecs: hasilnya mulus walau perangkat lambat.
   Tanpa WebCodecs: direkam langsung lewat MediaRecorder. Tanpa suara (tamu menambah musik di IG).
   Elemen bergerak: struk/hidup/* (dipanggang panggang_hidup.py). Dunia tiap tema: struk-dunia.js; kop, 4R, dan strip memakai dunia kolam di sini. */
"use strict";(function(g){
const W=1080,H=1920,FPS=30,TAU=Math.PI*2,ADA=["kop","kon","pes","kap","kor","kas","res","mus","kal","luk","kar"];
const jepit=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),lin=(a,b,p)=>a+(b-a)*p,ruas=(t,a,b)=>jepit((t-a)/(b-a));
const keluar=p=>1-Math.pow(1-p,3),masukKeluar=p=>p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2,pantul=p=>{const c=1.4;return 1+(c+1)*Math.pow(p-1,3)+c*Math.pow(p-1,2)};
const kanvas=(w,h)=>{const c=document.createElement("canvas");c.width=Math.round(w);c.height=Math.round(h);return c};
const cache={};const muat=u=>cache[u]||(cache[u]=new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>{delete cache[u];no(new Error("Gambar gagal: "+u))};i.src=u}));
const gerakJson={};
const kunci=(j,a)=>`${j}-${a==="h"?"h":"v"}`;

/* Dipanggil bersama paket struk, sebelum sesi foto. */
async function siapkan(j,arah,mm=80){
  const dunia=["aset/sambut-koi-atas.webp","aset/sambut-koi-bawah.webp","struk/hidup/kop-v-2.webp"];
  const P={},T=P.tema=(g.StrukDunia||{})[j.replace(/\d$/,"")]||null;
  if(T){P.aset={};await Promise.all(T.aset.map(n=>muat(`struk/dunia/${n}.webp`).then(i=>{P.aset[n]=i})))}else P.dunia=await Promise.all(dunia.map(muat));
  if(ADA.includes(j)){await g.StrukBingkai.pakai(j,arah,80);
    const G=gerakJson[j]||(gerakJson[j]=await fetch(`struk/hidup/gerak-${j}.json`).then(r=>{if(!r.ok)throw new Error("gerak "+r.status);return r.json()})),k=kunci(j,arah);
    P.gerak=G[k];[P.dasar,...P.sprit]=await Promise.all([muat(`struk/hidup/${k}-dasar.webp`),...G[k].s.map((_,i)=>muat(`struk/hidup/${k}-${i}.webp`))])}
  else if(g.StrukBingkai.ada(j)){P.dasar=(await g.StrukBingkai.pakai(j,arah,mm)).w;P.gerak={s:[]};P.sprit=[]} // konsep baru: dunianya yang bergerak, cetakannya diam utuh
  return P}

// ---------- koi: badan digambar per irisan dengan gelombang yang membesar ke ekor ----------
function koiMeliuk(x,im,w,h,fase,kepalaKanan,kuat){const N=26,sw=im.width/N,dw=w/N;
  for(let i=0;i<N;i++){const p=(i+.5)/N,e=kepalaKanan?1-p:p,dy=Math.sin(e*4.2-fase)*kuat*h*e*e;x.drawImage(im,i*sw,0,sw+1<=im.width-i*sw?sw+1:sw,im.height,i*dw-w/2,dy-h/2,dw+1,h)}}
// Koi merek (garis emas) berenang bebas. sudut0 = arah renang pada gambar aslinya.
function koiRenang(x,im,cx,cy,arah,sudut0,lebar,fase,kepalaKanan){x.save();x.translate(cx,cy);x.rotate(arah-sudut0+Math.sin(fase)*.06);koiMeliuk(x,im,lebar,lebar*im.height/im.width,fase,kepalaKanan,.2);x.restore()}

// ---------- dunia di belakang cetakan ----------
function polaSisik(warna){const c=kanvas(144,72),x=c.getContext("2d");x.strokeStyle=warna;x.lineWidth=2.4;
  for(const [cx,cy] of [[72,72],[0,36],[144,36],[72,0],[0,108],[144,108],[72,144]])for(const r of [70,54,38,22]){x.beginPath();x.arc(cx,cy,r,Math.PI,TAU);x.stroke()}return c}
function cahaya(r,warna){const c=kanvas(r*2,r*2),x=c.getContext("2d"),d=x.createRadialGradient(r,r,0,r,r,r);d.addColorStop(0,warna);d.addColorStop(1,warna.replace(/[\d.]+\)$/,"0)"));x.fillStyle=d;x.fillRect(0,0,r*2,r*2);return c}
function lampion(w){const h=w*1.62,c=kanvas(w+20,h+20),x=c.getContext("2d");x.translate(w/2+10,10);const m=x.createLinearGradient(-w/2,0,w/2,0);m.addColorStop(0,"#8E1B16");m.addColorStop(.45,"#F0563A");m.addColorStop(1,"#A3201A");
  const y0=w*.2,b=w*.98;x.fillStyle=m;x.beginPath();x.ellipse(0,y0+b/2,w/2,b/2,0,0,TAU);x.fill();x.strokeStyle="rgba(255,214,140,.55)";x.lineWidth=w*.022;
  for(const k of [.33,.68]){x.beginPath();x.ellipse(0,y0+b/2,w/2*k,b/2,0,0,TAU);x.stroke()}x.beginPath();x.moveTo(0,y0);x.lineTo(0,y0+b);x.stroke();
  x.fillStyle="#E9B954";x.fillRect(-w*.2,y0-w*.07,w*.4,w*.12);x.fillRect(-w*.2,y0+b-w*.05,w*.4,w*.12);x.strokeStyle="#E9B954";x.lineWidth=w*.03;for(let i=-2;i<=2;i++){x.beginPath();x.moveTo(i*w*.07,y0+b+w*.06);x.lineTo(i*w*.085,h);x.stroke()}
  x.lineWidth=w*.04;x.beginPath();x.moveTo(0,0);x.lineTo(0,y0);x.stroke();return c}
function duniaKolam(P,D){
  const pas=((.5-(D-2.6)/D)%1+1)%1; // koi tepat di tengah layar ketika cetakan sudah utuh
  const latar=kanvas(W,H),b=latar.getContext("2d"),gr=b.createRadialGradient(W/2,H*.42,120,W/2,H*.5,1150);gr.addColorStop(0,"#B32A22");gr.addColorStop(.55,"#7E1719");gr.addColorStop(1,"#3A080C");b.fillStyle=gr;b.fillRect(0,0,W,H);
  const pola=polaSisik("rgba(240,199,105,.24)"),lebih=kanvas(W,H+72),lx=lebih.getContext("2d");lx.fillStyle=lx.createPattern(pola,"repeat");lx.fillRect(0,0,W,H+72);
  const lantai=kanvas(W+216,170),f=lantai.getContext("2d");for(let r=0;r<3;r++)for(let k=0;k<24;k++){f.fillStyle=(r+k)%2?"#F6EFDF":"#0B3B27";f.fillRect(k*54,8+r*54,54,54)}f.fillStyle="#E9B954";f.fillRect(0,0,W+216,8);
  const L=[[92,250,150],[232,470,104],[988,300,150],[848,120,104]].map(([cx,tali,w],i)=>({cx,tali,im:lampion(w),w,i})),nyala=cahaya(210,"rgba(255,170,70,.55)"),[a,c,bunga]=P.dunia;
  const k3=n=>Math.max(1,Math.round(D/n)); // jumlah putaran bulat supaya ulangannya mulus
  return {belakang(x,t){const u=t/D;x.drawImage(latar,0,0);x.drawImage(lebih,0,-72*((u*k3(3))%1));
      x.lineWidth=4;for(const [cx,cy,z] of [[130,1290,0],[960,760,.5]])for(let i=0;i<3;i++){const p=(u*k3(3.4)+z+i/3)%1;x.strokeStyle=`rgba(246,239,223,${.34*(1-p)})`;x.beginPath();x.ellipse(cx,cy,40+p*250,(40+p*250)*.42,0,0,TAU);x.stroke()}
      const pA=(u+pas)%1,pB=(u+pas+.12)%1,f=u*TAU*k3(1.05); // dua koi berpapasan saat cetakan utuh: satu naik di kiri, satu turun di kanan
      koiRenang(x,a,140+Math.sin(pA*TAU*1.5)*40,lin(H+380,-380,pA),-Math.PI/2+Math.cos(pA*TAU*1.5)*.2,.8,520,f,true);
      koiRenang(x,c,940+Math.sin(pB*TAU*1.5+1)*40,lin(-380,H+380,pB),Math.PI/2-Math.cos(pB*TAU*1.5+1)*.2,.8+Math.PI,520,f+2,false);
      for(const l of L){const s=Math.sin(u*TAU*k3(2.8)+l.i*1.7)*.09;x.save();x.translate(l.cx,-20);x.rotate(s*.55);x.strokeStyle="#E9B954";x.lineWidth=4;x.beginPath();x.moveTo(0,0);x.lineTo(0,l.tali);x.stroke();x.translate(0,l.tali);x.rotate(s);
        const r=l.w*(1.5+.08*Math.sin(u*TAU*k3(1.3)+l.i));x.drawImage(nyala,-r,l.w*.7-r,r*2,r*2);x.drawImage(l.im,-l.im.width/2,-10);x.restore()}
      x.drawImage(lantai,-108*((u*k3(4))%1),H-150)},
    depan(x,t){const u=t/D;for(let i=0;i<9;i++){const p=(u*(1+i%2)+i*.137)%1,s=30+(i*17)%34,X=(i%2?W-150:20)+((i*67)%130)+Math.sin(p*TAU+i)*34;x.save();x.globalAlpha=jepit(Math.min(p,1-p)*9)*.95;x.translate(X,lin(-60,H+60,p));x.rotate(p*TAU*(i%3?1:-1)+i);x.drawImage(bunga,-s/2,-s/2,s,s);x.restore()}}}}

// ---------- elemen di dalam cetakan ----------
function elemen(x,m,im,s,u,D,pusat,nomor,nyala){const w=m.w*s,h=m.h*s,X=m.x*s,Y=m.y*s,put=n=>Math.max(1,Math.round(D/n));x.save();
  if(m.j==="ayun"){x.translate(X+w/2,Y);x.rotate(Math.sin(u*TAU*put(2.2)+nomor*2)*.2);const r=w*(1.5+.12*Math.sin(u*TAU*put(1.1)+nomor));x.drawImage(nyala,-r,h*.62-r,r*2,r*2);x.drawImage(im,-w/2,0,w,h)}
  else if(m.j==="putar"){x.translate(X+w/2,Y+h/2);x.rotate(u*TAU*put(4)*(nomor%2?1:-1));x.drawImage(im,-w/2,-h/2,w,h)}
  else if(m.j==="koi"){const a=Math.sin(u*TAU*put(3.6))*.2;x.translate(pusat.x*s,pusat.y*s);x.rotate(a);const cx=X+w/2-pusat.x*s,cy=Y+h/2-pusat.y*s;x.translate(cx*(1+.05*Math.sin(u*TAU*put(1.8))),cy);koiMeliuk(x,im,w,h,u*TAU*put(.95)+nomor,cx>0,.17)}
  else if(m.j==="goyang"){const f=u*TAU*put(1.2)+nomor*1.9;x.translate(X+w/2,Y+h/2-Math.abs(Math.sin(f))*h*.06);x.rotate(Math.sin(f)*.1);x.drawImage(im,-w/2,-h/2,w,h)}
  else if(m.j==="uap"){for(const z of [0,.5]){const p=(u*put(1.7)+z)%1;x.globalAlpha=Math.sin(p*Math.PI);x.drawImage(im,X+Math.sin(p*TAU)*3,Y+h*.45-p*h*.95,w,h)}}
  x.restore()}

const KOLAM={tepi:["#C9A24B","#F6EFDF"],percik:"#FFD98A",goyang:.008,masuk:p=>({x:0,y:H*(1-pantul(p))}),pergi:q=>({y:-H*1.06*q*q*q}),foto:(i,q)=>({x:(i===0?0:i%2?1:-1)*(1-q)*W*1.05,y:i===0?(1-q)*H*.9:0})};

/* LAMA 15 detik (pemilik 23 Des): foto datang satu per satu, sisanya cetakan utuh yang tetap bergerak supaya sempat dilihat.
   Dunia di belakang berputar dua kali (ULANG) supaya kecepatannya tidak ikut melambat. klip[i] = gerak foto ke-i. */
const LAMA=15,ULANG=LAMA/2;
/* o.kecil = pratinjau di layar Cek Hasil (kanvas boleh lebih kecil dari 1080x1920). */
/* o: {jenis, arah, opsi (opsi rangkai), klip:[[kanvas...]|kosong per foto], slot (tata letak), rangkai, gambarSlot} -> {lama, gambar(x,t), diam} */
async function susun(o){
  const berbingkai=g.StrukBingkai.ada(o.jenis),SB=g.StrukBingkai,mm=SB.FOTO.includes(o.opsi.struk&&o.opsi.struk.mm)?o.opsi.struk.mm:80,P=await siapkan(o.jenis,o.arah,mm),L=berbingkai?SB.tata(o.jenis,o.arah,mm):o.slot,N=L.shots,F=L.slots.map((q,k)=>q.i??k); // F = nomor foto tiap kotak; di kartu potong satu foto bisa punya dua kotak
  const tiba=k=>1.75+k*1.15,D=LAMA,s=Math.min(1800/L.h,1010/L.w),bw=L.w*s,bh=L.h*s;
  let tubuh;const opsi=Object.assign({},o.opsi);
  if(berbingkai)tubuh=SB.rangkai(Object.assign(opsi,{struk:Object.assign({},opsi.struk,{jenis:o.jenis,arah:o.arah,mm}),dasar:P.dasar,skala:s/2,cetak:false}),null,kanvas);
  else{const c=o.rangkai(opsi);tubuh=kanvas(bw,bh);const tx=tubuh.getContext("2d");tx.imageSmoothingQuality="high";tx.drawImage(c,0,0,bw,bh)}
  // foto disiapkan sekali dalam ukuran besar (filter, cermin, dan rapikan sama dengan cetakan)
  const besar=L.slots.map(q=>{const r=q.w/q.h,w=r>1?900:Math.min(700,900*r);return{w,h:w/r}}),filter={filter:(opsi.atur&&opsi.atur.filter)||"none"};
  const mini=L.mini||[],besarMini=mini.map(q=>({w:360,h:360*q.h/q.w}));
  const jadiFoto=(src,k,klip)=>{const i=berbingkai?SB.nomorKotak(L.slots[k],k):k,b=besar[k],z=klip?(o.kecil?.34:N>2?.5:.67):1,c=kanvas(b.w*z,b.h*z),sh=[],op=berbingkai?SB.opsiKotak(o.opsi,F[k],i):o.opsi,mirror=[...(op.mirror||[])];sh[i]=src;if(klip)mirror[i]=!!(o.cerminKlip||[])[F[k]];o.gambarSlot(c.getContext("2d"),Object.assign({},op,{shots:sh,mirror,ringan:klip}),filter,{x:0,y:0,w:c.width,h:c.height},i,1);if(berbingkai&&SB.adaLabel(L,k))SB.label(c.getContext("2d"),o.opsi,{x:0,y:0,w:c.width,h:c.height});return c};
  const foto=L.slots.map((_,i)=>jadiFoto(o.opsi.shots[F[i]],i,false)),klip=L.slots.map((_,i)=>((o.klip||[])[F[i]]||[]).map(k=>jadiFoto(k,i,true)));
  // isi 1 foto: kotak mini memakai foto yang sama (diam; hanya foto utamanya yang bergerak)
  const fotoMini=mini.map((_,k)=>{const b=besarMini[k],c=kanvas(b.w,b.h);o.gambarSlot(c.getContext("2d"),SB.opsiMini(o.opsi,k),filter,{x:0,y:0,w:c.width,h:c.height},SB.nomorMini(k),1);return c});
  const T=P.tema||KOLAM,Dn=P.tema?P.tema.buat(P.aset,ULANG):duniaKolam(P,ULANG),nyala=cahaya(80,"rgba(255,180,90,.6)"),bayang=kanvas(bw/8+20,bh/8+20),bx=bayang.getContext("2d");for(let i=10;i>0;i--){bx.fillStyle="rgba(0,0,0,.07)";bx.fillRect(i,i,bayang.width-2*i,bayang.height-2*i)}
  const isi=(i,t)=>{const K=klip[i];if(!K.length)return foto[i];const n=K.length,L2=2*n-2||1,p=Math.floor(t/D*L2*Math.max(1,Math.round(D*FPS/2/L2)))%L2;return K[p<n?p:2*n-2-p]}; // klip maju-mundur: tanpa sambungan
  const diSlot=(i,t)=>gantung.length?foto[i]:isi(i,t); // cetakan mendatar: hanya foto gantung yang besar yang hidup, supaya tidak ada dua gerakan kembar
  const pasang=(x,im,cx,cy,w,h,rot,tepi)=>{x.save();x.translate(cx,cy);x.rotate(rot);if(tepi>.5){x.fillStyle="rgba(0,0,0,.28)";x.fillRect(-w/2-tepi+8,-h/2-tepi+18,w+2*tepi,h+2*tepi);x.fillStyle=T.tepi[0];x.fillRect(-w/2-tepi,-h/2-tepi,w+2*tepi,h+2*tepi);x.fillStyle=T.tepi[1];x.fillRect(-w/2-tepi*.7,-h/2-tepi*.7,w+1.4*tepi,h+1.4*tepi)}x.drawImage(im,-w/2,-h/2,w,h);x.restore()};
  // cetakan mendatar hanya setinggi ±350 px di layar tegak: foto tamu digantung lagi di atas dan bawahnya
  const atas=Math.ceil(N/2)===1||N===3?1:2,ruang=(H-bh)/2,sempit=ruang<700,gantung=L.w>L.h*1.3?L.slots.slice(0,N).map((_,i)=>{const a=i<atas,n=a?atas:N-atas,k=a?i:i-atas,m=Math.min((n>1?455:800)/besar[i].w,(sempit?ruang-110:520)/besar[i].h),cy=sempit?ruang/2+20:455;return{cx:n>1?W*(.27+.46*k):W/2,cy:a?cy:sempit?H-cy:1445,w:besar[i].w*m,h:besar[i].h*m}}):[];
  const rotBesar=i=>(i%2?1:-1)*.035;
  // Nama akun tidak lagi ditulis di tepi video (pemilik 25 Des: "agakterganggu"); ia ada sekali di baris nota tiap desain (struk/hidup/*-dasar.webp).
  // Berkas dibuka dan ditutup pada cetakan utuh: diputar sekali pun akhirnya rapi, dan sambungan ulangnya jatuh saat gambar tenang.
  function gambar(x,waktu){const t=(waktu+D-1.1)%D,u=t/D;const kk=x.canvas.width/W;x.setTransform(kk,0,0,kk,0,0);x.globalAlpha=1;Dn.belakang(x,t%ULANG);Dn.depan(x,t%ULANG);// semua hiasan di BELAKANG cetakan: tidak pernah melewati wajah

    // cetakan: masuk dengan cara temanya, diam utuh di tengah, lalu keluar sambil foto pertama masuk lagi
    const pergi=ruas(t,D-.85,D-.1),M=pergi>0?T.pergi(pergi):T.masuk(ruas(t,.55,1.6)),cx=W/2+(M.x||0),cy=H/2+(M.y||0),sk=M.s===undefined?1:M.s,rot=Math.sin(u*TAU*Math.round(D/4))*T.goyang+(M.r||0),cos=Math.cos(rot),sin=Math.sin(rot);
    if(t>=.55&&pergi<1){x.save();x.translate(cx,cy);x.rotate(rot);x.scale(sk*(M.sx===undefined?1:M.sx),sk);if(T.tali){x.strokeStyle=T.tali;x.lineWidth=6;x.beginPath();for(const k of [-1,1]){x.moveTo(k*bw*.36,-bh/2+4);x.lineTo(k*bw*.3,-bh/2-2*H)}x.stroke()}x.drawImage(bayang,-bw/2-60,-bh/2-40,bw+120,bh+120);x.translate(-bw/2,-bh/2);
      if(berbingkai){L.slots.forEach((q,i)=>{const ada=t>=tiba(F[i])+.6;x.save();x.translate((q.x+q.w/2)*s,(q.y+q.h/2)*s);if(q.r)x.rotate(q.r);const w=q.w*s+2,h=q.h*s+2;if(ada)x.drawImage(diSlot(i,t),-w/2,-h/2,w,h);else{x.fillStyle="#0A3022";x.fillRect(-w/2,-h/2,w,h)}x.restore()});
        mini.forEach((q,k)=>{const X=(q.x-1)*s,Y=(q.y-1)*s,w=(q.w+2)*s,h=(q.h+2)*s;if(t>=tiba(0)+.6)x.drawImage(fotoMini[k],X,Y,w,h);else{x.fillStyle="#0A3022";x.fillRect(X,Y,w,h)}});
        x.drawImage(tubuh,0,0);P.gerak.s.forEach((m,i)=>elemen(x,m,P.sprit[i],s,t%ULANG/ULANG,ULANG,P.gerak.pusat,i,nyala))}
      else{x.drawImage(tubuh,0,0);L.slots.forEach((q,i)=>{const ada=t>=tiba(i)+.6;if(ada&&!(o.klipDiSlot&&klip[i].length))return;x.save();x.translate((q.x+q.w/2)*s,(q.y+q.h/2)*s);if(q.r)x.rotate(q.r);const w=q.w*s,h=q.h*s;if(ada)x.drawImage(diSlot(i,t),-w/2,-h/2,w,h);else{x.fillStyle="#0A3022";x.fillRect(-w/2,-h/2,w,h)}x.restore()})}
      L.slots.forEach((q,i)=>{const p=ruas(t,tiba(F[i])+.58,tiba(F[i])+.95);if(p>0&&p<1){x.save();x.globalAlpha=(1-p)*.8;x.fillStyle="#fff";x.fillRect(q.x*s,q.y*s,q.w*s,q.h*s);x.restore()}}); // kilat jepret saat foto tiba
      x.restore()}
    gantung.forEach((q,i)=>{const m=tiba(N-1)+.65+i*.16,p=pantul(ruas(t,m,m+.5));if(t<m||pergi>=1)return;const j=q.cy<H/2?-1:1;pasang(x,isi(i,t),q.cx,q.cy+j*(1-p)*900+pergi*pergi*pergi*j*1100,q.w,q.h,rotBesar(i)+Math.sin(u*TAU*Math.round(D/2.6)+i*2)*.022,18)});
    // foto besar
    for(let i=N-1;i>=0;i--){const b=besar[i],q=L.slots[i],mulai=i?tiba(i-1)+.12:-1,p=masukKeluar(ruas(t,tiba(i),tiba(i)+.6));
      let ke0=i?pantul(ruas(t,mulai,mulai+.5)):1,tt=t;if(i===0&&t>D-.6){ke0=pantul(ruas(t,D-.6,D));tt=0}else if(t<mulai||p>=1)continue;
      const pp=tt===0&&t>1?0:p,F=T.foto(i,ke0),fs=lin(F.s===undefined?1:F.s,1,pp),ax=W/2+F.x,ay=H*.47+F.y+Math.sin(u*TAU*Math.round(D/2.5)+i)*(1-pp)*8;
      const dx=(q.x+q.w/2)*s-bw/2,dy=(q.y+q.h/2)*s-bh/2,tx=cx+dx*cos-dy*sin,ty=cy+dx*sin+dy*cos;
      pasang(x,isi(i,t),lin(ax,tx,pp),lin(ay,ty,pp)-Math.sin(pp*Math.PI)*90,lin(b.w,q.w*s,pp)*fs,lin(b.h,q.h*s,pp)*fs,lin(rotBesar(i)*(2-ke0)+(F.r||0),rot+(q.r||0),pp),26*(1-pp))}
    // percikan emas saat foto mendarat
    L.slots.forEach((q,i)=>{const p=ruas(t,tiba(F[i])+.55,tiba(F[i])+1.25);if(p<=0||p>=1)return;x.fillStyle=T.percik;x.globalAlpha=1-p;for(let k=0;k<14;k++){const a=k/14*TAU+i,r=q.w*s*.35+keluar(p)*(170+(k*53)%130),z=9*(1-p)+3;x.beginPath();x.arc(W/2-bw/2+(q.x+q.w/2)*s+Math.cos(a)*r,H/2-bh/2+(q.y+q.h/2)*s+Math.sin(a)*r*.8,z,0,TAU);x.fill()}x.globalAlpha=1})}
  const lepas=()=>{for(const c of [...foto,...fotoMini,...klip.flat(),tubuh])c.width=c.height=0}; // memori kanvas iPad terbatas
  return {lama:D,gambar,lepas}}

const BATAS=75000; // antrean tidak boleh menunggu video: lewat ini klip biasa yang disimpan
const KODEK=["avc1.640028","avc1.4d0028","avc1.64002a","avc1.42e028"];
async function pilihKodek(){if(typeof VideoEncoder==="undefined"||typeof VideoFrame==="undefined"||!g.Mp4Kecil)return null;
  for(const codec of KODEK){const c={codec,width:W,height:H,bitrate:4000000,framerate:FPS,avc:{format:"avc"}};try{if((await VideoEncoder.isConfigSupported(c)).supported)return c}catch(e){}}return null}
/* v = hasil susun(). Kembali Blob video/mp4 (atau webm bila hanya MediaRecorder webm yang ada), null bila tidak bisa. */
async function rekam(v,maju){
  const c=kanvas(W,H),x=c.getContext("2d",{alpha:false}),kodek=await pilihKodek();
  if(kodek)try{return await sandikan(v,c,x,kodek,maju)}catch(e){if(e.lambat)throw e;console.warn("WebCodecs gagal, rekam langsung:",e)}
  return rekamLangsung(v,c,x,maju)}
async function sandikan(v,c,x,kodek,maju){
  const potongan=[],mulai=performance.now();let avcC=null,warna=null,galat=null,akhir=-1;
  const enc=new VideoEncoder({error:e=>{galat=e},output:(p,m)=>{const k=m&&m.decoderConfig;if(k&&k.description&&!avcC)avcC=k.description instanceof ArrayBuffer?new Uint8Array(k.description):new Uint8Array(k.description.buffer,k.description.byteOffset,k.description.byteLength);if(k&&k.colorSpace)warna=k.colorSpace;
    if(p.timestamp<=akhir)galat=galat||new Error("urutan bingkai");akhir=p.timestamp;const d=new Uint8Array(p.byteLength);p.copyTo(d);potongan.push({data:d,kunci:p.type==="key"})}});
  try{enc.configure(kodek);const n=Math.round(v.lama*FPS);
    for(let i=0;i<n;i++){if(galat)throw galat;if(performance.now()-mulai>BATAS)throw Object.assign(new Error("terlalu lama"),{lambat:true});v.gambar(x,i/FPS);const f=new VideoFrame(c,{timestamp:Math.round(i*1e6/FPS),duration:Math.round(1e6/FPS)});enc.encode(f,{keyFrame:i%60===0});f.close();
      while(enc.encodeQueueSize>3&&!galat)await new Promise(r=>setTimeout(r,4));if(i%5===0){if(maju)maju(i/n);await new Promise(r=>setTimeout(r))}}
    await enc.flush();if(galat)throw galat;if(!avcC||potongan.length!==n)throw new Error("hasil tidak lengkap");
    return g.Mp4Kecil.bungkus({lebar:W,tinggi:H,fps:FPS,avcC,potongan,warna})}
  finally{if(enc.state!=="closed")enc.close()}}
async function rekamLangsung(v,c,x,maju){
  const mime=typeof MediaRecorder!=="undefined"&&c.captureStream&&["video/mp4;codecs=avc1","video/mp4","video/webm;codecs=vp9","video/webm"].find(m=>MediaRecorder.isTypeSupported(m));if(!mime)return null;
  v.gambar(x,0);const al=c.captureStream(FPS),rec=new MediaRecorder(al,{mimeType:mime,videoBitsPerSecond:4000000}),b=[];rec.ondataavailable=e=>{if(e.data&&e.data.size)b.push(e.data)};const usai=new Promise(ok=>{rec.onstop=ok});rec.start(500);const m=performance.now();
  await new Promise(ok=>{(function l(){const t=(performance.now()-m)/1000;if(t>=v.lama)return ok();v.gambar(x,t);if(maju)maju(t/v.lama);setTimeout(l,1000/FPS)})()});
  rec.stop();await usai;al.getTracks().forEach(t=>t.stop());return new Blob(b,{type:mime.split(";")[0]})}

/* Klip kamera -> daftar kanvas kecil (`maks` bingkai TERAKHIR, ~15 per detik: yang paling dekat dengan jepretan).
   Beberapa foto = jatah per foto dikurangi (jatah), supaya memori iPad kira-kira tetap. Dipanggil langsung dari ketukan supaya iOS mengizinkan putar. */
const jatah=n=>n>1?{maks:Math.max(24,Math.round(80/n)),sisi:480}:{maks:60,sisi:640};
async function ambilKlip(blob,{maks,sisi}=jatah(1)){const v=document.createElement("video"),url=URL.createObjectURL(blob),K=[];v.muted=true;v.playsInline=true;v.setAttribute("playsinline","");v.src=url;v.style.cssText="position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none";document.body.appendChild(v);
  try{await v.play();await new Promise(ok=>{let akhir=-1;const batas=setTimeout(ok,6000);v.onended=()=>{clearTimeout(batas);ok()};(function l(){if(v.ended){clearTimeout(batas);return ok()}if(v.videoWidth&&v.currentTime!==akhir){akhir=v.currentTime;const k=Math.min(1,sisi/Math.max(v.videoWidth,v.videoHeight)),c=K.length>=maks?K.shift():kanvas(v.videoWidth*k,v.videoHeight*k);c.getContext("2d").drawImage(v,0,0,c.width,c.height);K.push(c)}setTimeout(l,66)})()});return K}
  catch(e){console.warn("Klip tidak terbaca:",e);return K}finally{v.remove();URL.revokeObjectURL(url)}}
g.StrukHidup={W,H,FPS,ADA,LAMA,jatah,siapkan,susun,rekam,ambilKlip,pilihKodek};
})(window);
