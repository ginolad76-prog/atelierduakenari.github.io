/* Atelier Dua Kenari · website. Statis, tanpa backend. */
(function(){
"use strict";
// Nomor WA sementara dari pemilik (9 Des 2026), nanti diganti. Format 62..., tanpa 0 di depan.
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

// Muncul lembut saat terlihat. Tanpa IntersectionObserver atau "kurangi gerakan" = langsung tampil.
var rv=document.querySelectorAll(".rv");
if(!("IntersectionObserver" in window)||matchMedia("(prefers-reduced-motion: reduce)").matches){rv.forEach(function(el){el.classList.add("on")});return}
document.documentElement.classList.add("js-rv");
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("on");io.unobserve(e.target)}})},{rootMargin:"0px 0px -8% 0px"});
rv.forEach(function(el){io.observe(el)});
})();

// Tombol WA melayang disembunyikan selama tombol WA hero atau kontak terlihat (tidak dobel, tidak menutupi gambar hero).
// Animasi hero dihentikan saat hero di luar layar (hemat baterai HP).
(function(){
  if(!("IntersectionObserver" in window))return;
  var f=document.querySelector(".wa-float"),hero=document.querySelector(".hero"),t=[document.querySelector(".hero .cta"),document.querySelector(".kontak .btn")].filter(Boolean),lihat=new Set();
  if(f&&t.length){var io2=new IntersectionObserver(function(es){
    es.forEach(function(e){e.isIntersecting?lihat.add(e.target):lihat.delete(e.target)});
    var tutup=lihat.size>0;f.classList.toggle("sembunyi",tutup);tutup?f.setAttribute("tabindex","-1"):f.removeAttribute("tabindex");
  });t.forEach(function(el){io2.observe(el)})}
  if(hero)new IntersectionObserver(function(es){hero.classList.toggle("diam",!es[0].isIntersecting)}).observe(hero);
})();
