/* iPadBooth Acara · tema per acara. Logika murni (tanpa DOM kecuali cekBingkai), dipakai kiosk, editor pemilik, dan uji Node.
   Sumber: events.config (milik Undangan Digital): names, date, timezone, theme{bg,fg,accent,card,font_display,font_body,motif}
   + kunci milik produk ini: events.config.booth = {template, colors{paper,ink,accent}, font, title, subtitle,
     layouts[], frames{<layout>: url PNG}, filter, hide_brand}. */
(function(g){
"use strict";

// Templat bingkai tanpa coding. Nilai = nama pola di komposisi.js.
const TEMPLAT={garis:"Garis Ganda",sudut:"Sudut Deco",titik:"Titik",gelombang:"Gelombang",polos:"Polos"};
const POLA={garis:"garis",sudut:"sudut",titik:"dots",gelombang:"wave",polos:"none"};
// "card" tidak ikut: butuh undian kartu Koi milik toko teh.
const GAYA_ACARA=["single","strip2","strip3","strip4","grid4","receipt","poster","tiket"];

const hex=v=>/^#[0-9a-fA-F]{6}$/.test(v||"")?v:null;
const namaFont=f=>/^[A-Za-z0-9 ]{2,40}$/.test(f||"")?f.trim():null; // aman dimasukkan ke CSS & URL Google Fonts
// Bingkai hanya dari https atau data PNG (pratinjau editor). Tolak javascript:, http:, dll.
const urlBingkai=u=>typeof u==="string"&&(/^https:\/\/[^\s"'<>]+$/.test(u)||/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(u))?u:null;

function tglAcara(iso,tz){const d=new Date(iso);if(isNaN(d))return "";
  return d.toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric",timeZone:tz||"Asia/Makassar"})}

// Motif acara (= gaya undangan klien, KONVENSI) → pola bingkai booth. Motif belum dikenal = polos.
const MOTIF_POLA={jawa:"sudut",banjar:"sudut",bugis:"sudut","kutai-dayak":"sudut",peranakan:"sudut",
  pixel:"titik",pesta:"titik","ulang-tahun-anak":"titik",scrapbook:"titik",
  minimal:"garis",islami:"garis",vinyl:"garis","cat-air":"gelombang"};

function temaDariAcara(cfg){
  cfg=cfg||{};const th=(g.DK_TEMA?g.DK_TEMA.bersihkan(cfg.theme):cfg.theme)||{},b=cfg.booth||{},w=b.colors||{};
  const pasangan=Array.isArray(cfg.names)?cfg.names.map(s=>String(s||"").trim()).filter(Boolean).join(" & "):"";
  const templat=TEMPLAT[b.template]?b.template:(MOTIF_POLA[th.motif]||"polos");
  const fJudul=namaFont(b.font)||namaFont(th.font_display),fIsi=namaFont(th.font_body);
  const paper=hex(w.paper)||hex(th.card)||hex(th.bg)||"#FBF6EC",tinta=hex(w.ink)||hex(th.fg)||"#2E2A26",K=g.DK_TEMA&&g.DK_TEMA.kontras,
    ink=K&&K(tinta,paper)<4.5?(K("#1F1F1C",paper)>K("#FBFAF6",paper)?"#1F1F1C":"#FBFAF6"):tinta, // warna yang mirip kertas: tulisan tetap terbaca
    accent=hex(w.accent)||hex(th.accent)||"#D2A955";
  const layouts=(Array.isArray(b.layouts)?b.layouts:[]).filter(l=>GAYA_ACARA.includes(l));
  // Pola monogram inisial pengantin, sama persis dengan undangan (bersama/tema.js). booth.monogram === false = tanpa.
  const T=g.DK_TEMA,mono=b.monogram!==false&&T&&T.pola&&T.inisial(cfg.names).length
    ?T.pola({huruf:T.inisial(cfg.names),bingkai:th.bingkai,warna:ink,alpha:0.12}).replace(/^url\("|"\)$/g,""):null;
  const frames={};for(const l of GAYA_ACARA){const u=urlBingkai(b.frames&&b.frames[l]);if(u)frames[l]=u}
  return {
    templat,
    config:{paper,ink,accent,pattern:POLA[templat],font:"serif",
      fontDisplay:fJudul?`"${fJudul}",Georgia,serif`:null,fontBody:fIsi?`"${fIsi}",system-ui,sans-serif`:null,
      title:String(b.title!=null?b.title:pasangan).slice(0,120),
      subtitle:String(b.subtitle!=null?b.subtitle:(cfg.date?tglAcara(cfg.date,cfg.timezone):"")).slice(0,60),
      showLogo:false,filter:b.filter||"galeri",merek:b.hide_brand!==true,monogram:mono},
    layouts:layouts.length?layouts:GAYA_ACARA.slice(),
    frames,
    ui:{bg:hex(th.bg)||"#2E2A26",fg:hex(th.fg)||"#FBF6EC",accent,fontDisplay:fJudul,fontBody:fIsi}
  };
}

// Satu URL Google Fonts untuk huruf acara (null bila tidak ada).
function urlFont(t){const f=[t.ui.fontDisplay,t.ui.fontBody].filter(Boolean);if(!f.length)return null;
  return "https://fonts.googleapis.com/css2?"+[...new Set(f)].map(n=>"family="+n.replace(/ /g,"+")+":ital,wght@0,400;0,600;1,400").join("&")+"&display=swap"}

/* Cek PNG bingkai unggahan untuk satu gaya: ukuran harus sama rasio dengan kertas, dan bagian foto harus transparan.
   Hasil: {ok, pesan[]} — pesan dalam bahasa pemilik. */
function cekBingkai(img,layout){
  const L=g.BoothInti.tataLetak(layout),pesan=[];
  const W=img.naturalWidth||img.width,H=img.naturalHeight||img.height;
  if(Math.abs(W/H-L.w/L.h)>0.01)pesan.push(`Ukuran ${W}×${H} tidak pas. Untuk gaya ini pakai ${L.w}×${L.h} piksel.`);
  else if(W<L.w*0.5)pesan.push(`Gambar terlalu kecil (${W}×${H}). Cetakan akan buram; pakai ${L.w}×${L.h} piksel.`);
  const c=document.createElement("canvas");c.width=L.w/4;c.height=L.h/4;const x=c.getContext("2d");
  x.drawImage(img,0,0,c.width,c.height);let tutup=0;
  for(const s of L.slots){const a=x.getImageData((s.x+s.w/2)/4,(s.y+s.h/2)/4,1,1).data[3];if(a>200)tutup++}
  if(tutup)pesan.push(tutup===L.slots.length?"Bagian foto tertutup. Bingkai harus PNG dengan bagian foto yang transparan (bolong).":
    `${tutup} dari ${L.slots.length} kotak foto tertutup bingkai.`);
  return {ok:!pesan.length,pesan};
}

g.BoothAcara={TEMPLAT,POLA,MOTIF_POLA,GAYA_ACARA,temaDariAcara,urlFont,cekBingkai,tglAcara,urlBingkai};
})(typeof window!=="undefined"?window:globalThis);
