/* Atelier Dua Kenari · website. Statis, tanpa backend. */
(function(){
"use strict";
// Nomor WA usaha (sejak 17 Des 2026). Format 62..., tanpa 0 di depan.
var WA="6285609299888";
var umum="Halo Dua Kenari, saya ingin konsultasi untuk acara saya.\nTanggal acara:\nLokasi:\nLayanan yang diminati:";
function pesanPaket(p){return "Halo Dua Kenari, saya tertarik dengan paket "+p+". Boleh minta penjelasannya?\nTanggal acara:\nLokasi:"}
document.querySelectorAll("[data-wa]").forEach(function(a){
  var t=a.getAttribute("data-wa");
  a.href="https://wa.me/"+WA+"?text="+encodeURIComponent(t?pesanPaket(t):umum);
  a.target="_blank";a.rel="noopener";
});
document.querySelectorAll("[data-wa-layanan]").forEach(function(a){
  a.href="https://wa.me/"+WA+"?text="+encodeURIComponent("Halo Dua Kenari, saya ingin tahu lebih banyak tentang "+a.getAttribute("data-wa-layanan")+".\nTanggal acara:\nLokasi:");
  a.target="_blank";a.rel="noopener";
});

// Menu HP
var btn=document.getElementById("menu"),nav=document.getElementById("nav");
function tutup(){document.body.classList.remove("buka");btn.setAttribute("aria-expanded","false")}
btn.addEventListener("click",function(){var b=document.body.classList.toggle("buka");btn.setAttribute("aria-expanded",String(b))});
nav.addEventListener("click",function(e){if(e.target.closest("a"))tutup()});
document.addEventListener("keydown",function(e){if(e.key==="Escape")tutup()});

// Header berbayang setelah menggulir
var top=document.getElementById("top");
var onScroll=function(){top.classList.toggle("lekat",scrollY>12)};onScroll();
addEventListener("scroll",onScroll,{passive:true});

// Satu momen gerak: kalimat serah terima menyala kata demi kata mengikuti guliran.
// Tanpa JS, tanpa IntersectionObserver, atau "kurangi gerakan" = kalimat tampil penuh.
var p=document.querySelector("[data-nyala]");
if(!p||!("IntersectionObserver" in window)||matchMedia("(prefers-reduced-motion: reduce)").matches)return;
var utuh=p.textContent.trim(),kata=utuh.split(/\s+/);
// pembaca layar membaca kalimat utuh; kata-kata yang menyala hanya tampilan
p.innerHTML='<span class="sr">'+utuh+'</span>'+kata.map(function(k){return '<span class="k" aria-hidden="true">'+k+'</span>'}).join(" ");
var sp=p.querySelectorAll(".k"),aktif=false,antre=false;
p.classList.add("siap");
function hitung(){
  antre=false;
  var r=p.getBoundingClientRect(),h=innerHeight;
  // mulai menyala saat kalimat masuk 85% tinggi layar, penuh saat sampai 35%
  var t=Math.min(1,Math.max(0,(h*.85-r.top)/(h*.5+r.height*.5)));
  var n=Math.round(t*sp.length);
  for(var i=0;i<sp.length;i++)sp[i].classList.toggle("on",i<n);
}
function gulir(){if(aktif&&!antre){antre=true;requestAnimationFrame(hitung)}}
new IntersectionObserver(function(es){aktif=es[0].isIntersecting;if(aktif)gulir()}).observe(p);
addEventListener("scroll",gulir,{passive:true});
})();

// Tombol WA melayang disembunyikan selama beranda atau tombol kontak terlihat (tidak dobel, tidak menutupi teks beranda saat huruf diperbesar).
// Animasi hero dihentikan saat hero di luar layar (hemat baterai HP).
(function(){
  if(!("IntersectionObserver" in window))return;
  var f=document.querySelector(".wa-float"),hero=document.querySelector(".hero"),t=[hero,document.querySelector(".kontak .btn"),document.querySelector("#undangan .inv"),document.querySelector("#form-tanya")].filter(Boolean),lihat=new Set();
  if(f&&t.length){var io2=new IntersectionObserver(function(es){
    es.forEach(function(e){e.isIntersecting?lihat.add(e.target):lihat.delete(e.target)});
    var tutup=lihat.size>0;f.classList.toggle("sembunyi",tutup);tutup?f.setAttribute("tabindex","-1"):f.removeAttribute("tabindex");
  });t.forEach(function(el){io2.observe(el)})}
  if(hero)new IntersectionObserver(function(es){hero.classList.toggle("diam",!es[0].isIntersecting)}).observe(hero);
})();

// Kuntum mawar gugur pelan di beranda (lukisan Redouté). Tidak dipasang saat "kurangi gerakan"
// atau di HP ringan (RAM <=3 GB / <=4 inti), dan berhenti saat bagiannya di luar layar.
(function(){
  var ringan=(navigator.deviceMemory&&navigator.deviceMemory<=3)||(navigator.hardwareConcurrency&&navigator.hardwareConcurrency<=4);
  if(ringan)document.documentElement.classList.add("ringan");
  if(ringan||matchMedia("(prefers-reduced-motion: reduce)").matches||!("IntersectionObserver" in window))return;
  var warna=["jambon","merah","putih"];
  document.querySelectorAll(".hero").forEach(function(hero){var sec=hero.querySelector(".panggung");
    var g=document.createElement("div");g.className="gugur";g.setAttribute("aria-hidden","true");
    for(var i=0;i<7;i++){
      var s=document.createElement("span"),im=document.createElement("img");
      im.src="assets/img/kuntum-"+warna[i%3]+".webp";im.alt="";im.width=36;im.height=26;im.decoding="async";
      s.style.left=(6+i*13+(i%2)*5)+"%";
      s.style.animationDuration=(15+(i*7)%9)+"s";
      s.style.animationDelay=(-i*2.7)+"s";
      s.style.setProperty("--x",((i%2?1:-1)*(30+i*9))+"px");
      s.style.setProperty("--s",(.7+(i%3)*.18).toFixed(2));
      s.appendChild(im);g.appendChild(s);
    }
    sec.insertBefore(g,sec.querySelector(".hero-txt"));
    new IntersectionObserver(function(es){sec.classList.toggle("diam",!es[0].isIntersecting)}).observe(sec);
  });
})();

// Tombol jeda: semua gerak hiasan (mawar, kuntum, burung, HP mengapung) berhenti; pilihan diingat.
(function(){
  var b=document.getElementById("jeda");if(!b)return;
  function atur(d){document.documentElement.classList.toggle("jeda-gerak",d);b.setAttribute("aria-pressed",String(d));b.setAttribute("aria-label",d?"Jalankan lagi gerak hiasan":"Hentikan gerak hiasan")}
  var simpan=null;try{simpan=localStorage.getItem("dk-jeda")}catch(e){}
  atur(simpan==="1");
  b.addEventListener("click",function(){var d=b.getAttribute("aria-pressed")!=="true";atur(d);dispatchEvent(new Event("scroll"));try{localStorage.setItem("dk-jeda",d?"1":"0")}catch(e){}});
  if(matchMedia("(prefers-reduced-motion: reduce)").matches||document.documentElement.classList.contains("ringan"))b.hidden=true;
})();

// Isi paket: terlipat di HP, selalu terbuka di layar lebar (di sana judulnya bukan tombol).
(function(){
  var lebar=matchMedia("(min-width:700px)"),semua=document.querySelectorAll(".lipat,.lay");
  function buka(d){return lebar.matches||d.classList.contains("lay")} // kartu layanan selalu terbuka
  function atur(){semua.forEach(function(d){d.open=buka(d);var s=d.querySelector("summary");buka(d)?s.setAttribute("tabindex","-1"):s.removeAttribute("tabindex")})}
  semua.forEach(function(d){d.querySelector("summary").addEventListener("click",function(e){if(buka(d))e.preventDefault()})});
  atur();lebar.addEventListener("change",atur);
})();

// Latar ruang yang jauh di bawah baru diambil saat hampir sampai
(function(){
  var r=document.querySelectorAll(".damas,.taman,.pustaka");
  if(!("IntersectionObserver" in window)){r.forEach(function(e){e.classList.add("dekat")});return}
  var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("dekat");io.unobserve(e.target)}})},{rootMargin:"1400px 0px"});
  r.forEach(function(e){io.observe(e)});
})();

// Nyala lilin berhenti saat mejanya di luar layar
if("IntersectionObserver" in window){
  var lilin=new IntersectionObserver(function(es){es.forEach(function(e){e.target.classList.toggle("diam",!e.isIntersecting)})});
  document.querySelectorAll(".meja").forEach(function(e){lilin.observe(e)});
}

// Berkunjung ke rumah: menggulir di pembuka = berjalan ke pintu (--p 0..1), dan kenari terbang menyusuri jalan taman.
// Tidak dipasang saat "kurangi gerakan" atau di HP ringan: pembuka jadi satu gambar diam.
(function(){
  var akar=document.documentElement;
  if(akar.classList.contains("ringan")||matchMedia("(prefers-reduced-motion: reduce)").matches||!("IntersectionObserver" in window))return;
  akar.classList.add("jalan-masuk");
  var hero=document.querySelector(".hero"),st=document.querySelector(".steps"),k=st.querySelector(".terbang"),henti=[].slice.call(st.children,1),lebar=matchMedia("(min-width:1000px)"),antre=false,arah=1,xl=0;
  // sumbu jalan pada gambar, tiap 1/40 panjangnya: hp-jalan.webp (x per y), lebar-jalan.webp (y per x)
  var HP=[.5,.5,.49,.424,.332,.274,.247,.233,.26,.341,.444,.538,.641,.734,.766,.755,.728,.661,.556,.454,.362,.275,.234,.243,.27,.33,.442,.555,.644,.725,.765,.756,.725,.679,.6,.532,.514,.508,.504,.502,.5],
      LB=[.302,.306,.312,.321,.33,.351,.39,.44,.495,.549,.595,.628,.64,.627,.592,.542,.485,.428,.378,.343,.33,.343,.378,.428,.485,.542,.592,.627,.64,.628,.595,.549,.495,.44,.39,.351,.33,.321,.312,.306,.302];
  function baca(a,t){t=Math.max(0,Math.min(.9999,t))*40;var i=t|0;return a[i]+(a[i+1]-a[i])*(t-i)}
  // mendekat ke pintu rumah (0..,46), pintu kecil di gambar rumah = pintu besar yang sama -> daun membuka (..,72) -> masuk ke ruang hijau (..1)
  var pg=hero.querySelector(".panggung"),ad=pg.querySelector(".adegan"),lp=[].slice.call(ad.children),pt=pg.querySelector(".pintu"),rg=pg.querySelector(".ruang"),kr=pt.querySelector(".kiri"),kn=pt.querySelector(".kanan"),tx=pg.querySelector(".hero-txt"),pl=hero.querySelector(".pilih"),dk=ad.querySelector(".dekat-rumah"),tg=ad.querySelector(".tangga");
  function halus(p,a,b){p=Math.max(0,Math.min(1,(p-a)/(b-a)));return p*p*(3-2*p)}
  function masuk(p){
    var W=pg.clientWidth,H=pg.clientHeight,S=pt.offsetHeight,aw=ad.offsetWidth,ah=ad.offsetHeight,luas=aw>ah,
        awal=(luas?.01667:.0556)*aw/(.52*S),l=Math.min(1,p/.46),e=.25*l+.75*l*l*(3-2*l),Z=Math.pow(1/awal,e),geser=halus(p,0,.3),d=halus(p,.48,.74),z=halus(p,.66,1),
        dx=W/2-ad.offsetLeft,dy=H*.52-(H-ah+ah*(luas?.395:.454)),akhir=Math.max(W/(.26*S),1.04*H/(.52*S))*1.08,sk=p<.46?awal*Z:1+(akhir-1)*z*z,muncul=halus(sk,.17,.3);
    ad.style.transform="translate("+(dx*geser).toFixed(1)+"px,"+(dy*geser).toFixed(1)+"px) translateX(-50%)";ad.style.visibility=p<.46?"":"hidden";
    // langit, rumah, pagar, air mancur, bunga: makin dekat makin cepat lewat; dua yang terdepan juga turun keluar layar
    [.8,1,1.12,1.1,1.25].forEach(function(k,i){var turun=i>2?(i>3?.5:.62)*H*(1-Math.pow(Z,-.9)):0;lp[i].style.transform="translateY("+turun.toFixed(1)+"px) scale("+Math.pow(Z,k).toFixed(4)+")"});
    pt.style.visibility=muncul>0&&p<.998?"visible":"hidden";pt.style.opacity=muncul;pt.style.transform="translate("+(dx*(geser-1)).toFixed(1)+"px,"+(dy*(geser-1)).toFixed(1)+"px) scale("+sk.toFixed(4)+")";
    var lb=halus(sk,.17,.95),t=p<.46&&muncul>0?"radial-gradient("+(26+60*lb).toFixed(1)+"% "+(48+75*lb).toFixed(1)+"%,#000 62%,transparent)":"none";pt.style.webkitMaskImage=pt.style.maskImage=t;
    kr.style.transform="rotateY("+(d*104).toFixed(2)+"deg)";kn.style.transform="rotateY("+(-d*104).toFixed(2)+"deg)";
    rg.style.visibility=p>=.46?"visible":"hidden";rg.style.transform="scale("+(.74+.26*halus(p,.48,1)).toFixed(4)+")";rg.style.setProperty("--akhir",halus(p,.88,1));
    tx.style.opacity=Math.max(0,1-p*7);tx.style.translate="0 "+(-p*260).toFixed(1)+"px";hero.style.setProperty("--teduh",Math.max(0,1-p*5));hero.classList.toggle("lewat",p>.15);dk.style.opacity=halus(Z,1.9,2.7);tg.style.opacity=halus(Z,2.2,3.2);hero.classList.toggle("mendekat",Z>1.9);document.body.classList.toggle("siang",p<.42);
  }
  function hitung(){
    antre=false;var h=innerHeight,r=hero.getBoundingClientRect(),q=st.getBoundingClientRect(),diam=akar.classList.contains("jeda-gerak");
    if(r.bottom>-50){
      // satu usapan = sampai di dalam; sisa jaraknya memberi waktu memilih. Gerak dijeda: langsung berganti gambar
      var p=Math.max(0,Math.min(1,-r.top/Math.max(1,(r.height-pg.offsetHeight)/1.2)));if(diam)p=p>.5?1:0;
      masuk(p);var m=halus(p,.76,.96);pl.style.opacity=m;pl.style.visibility=m>.05?"visible":"hidden";
    }else document.body.classList.remove("siang");
    if(q.top<h&&q.bottom>0){
      var L=lebar.matches,x,y,t;
      if(L){t=(h*.92-q.top)/(h*.75+q.height*.5);t=Math.max(0,Math.min(1,t));x=t*q.width;y=q.height/2+(baca(LB,t)-.5)*q.width/2.4}
      else{y=Math.max(0,Math.min(q.height*.97,h*.52-q.top));x=baca(HP,y/(q.width*3560/1080))*q.width}
      if(Math.abs(x-xl)>1.5){arah=x>xl?1:-1;xl=x}
      var w=k.offsetWidth;k.style.transform="translate("+(x-w/2).toFixed(1)+"px,"+(y-w).toFixed(1)+"px) scaleX("+arah+")";
      henti.forEach(function(li){var b=li.getBoundingClientRect();li.classList.toggle("sampai",L?x>=b.left-q.left+b.width/2-20:y>=b.top-q.top-10)});
    }
  }
  function gulir(){if(!antre){antre=true;requestAnimationFrame(hitung)}}
  addEventListener("scroll",gulir,{passive:true});addEventListener("resize",gulir);hitung();
  // bingkai undangan berayun sekali saat pertama terlihat
  var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("gantung");io.unobserve(e.target)}})},{threshold:.35});
  document.querySelectorAll(".ic").forEach(function(e){io.observe(e)});
  // kunang-kunang di taman malam
  var a=document.querySelector(".akhir");
  for(var i=0;i<9;i++){var s=document.createElement("i");s.className="kunang";s.setAttribute("aria-hidden","true");s.style.cssText="left:"+(8+i*10.4)+"%;top:"+(56+(i*17)%30)+"%;animation-delay:"+(-i*1.3)+"s;animation-duration:"+(6+i%4)+"s;--kx:"+((i%2?1:-1)*(18+i*5))+"px";a.appendChild(s)}
  new IntersectionObserver(function(es){a.classList.toggle("diam",!es[0].isIntersecting)}).observe(a);
})();
