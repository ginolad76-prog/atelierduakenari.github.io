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
  var f=document.querySelector(".wa-float"),hero=document.querySelector(".hero"),t=[hero,document.querySelector(".kontak .btn")].filter(Boolean),lihat=new Set();
  if(f&&t.length){var io2=new IntersectionObserver(function(es){
    es.forEach(function(e){e.isIntersecting?lihat.add(e.target):lihat.delete(e.target)});
    var tutup=lihat.size>0;f.classList.toggle("sembunyi",tutup);tutup?f.setAttribute("tabindex","-1"):f.removeAttribute("tabindex");
  });t.forEach(function(el){io2.observe(el)})}
  if(hero)new IntersectionObserver(function(es){hero.classList.toggle("diam",!es[0].isIntersecting)}).observe(hero);
})();
