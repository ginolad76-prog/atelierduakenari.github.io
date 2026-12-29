// Nama yang diketik tampil di benda kelima layanan. Tidak dikirim dan tidak disimpan; hanya ditulis lewat textContent.
(function(){
  var f=document.getElementById("nama-kalian"),svc=document.querySelector("#layanan .svc");if(!f||!svc)return;
  var a=f.querySelector("#n1"),b=f.querySelector("#n2"),jam,terisi="",dua="";
  function bersih(x){return x.value.replace(/\s+/g," ").trim()}
  function pas(){svc.querySelectorAll(".nm").forEach(function(n){
    var d=n.querySelector("[data-dua]"),ukur=function(){return Math.max.apply(null,[].map.call(n.children,function(i){return i.getBoundingClientRect().width}))};
    n.style.setProperty("--k",1);if(d){n.classList.remove("tumpuk");d.textContent=dua}
    var l=ukur();if(d&&dua.length>16){n.classList.add("tumpuk");d.textContent=dua.replace(" & "," &\n");l=ukur()} // dua nama panjang: dua baris, tetap terbaca
    if(l>n.clientWidth*.94)n.style.setProperty("--k",(n.clientWidth*.94/l).toFixed(3));
  })}
  function tulis(){
    var x=bersih(a),y=bersih(b);if(!x&&!y){x="Laras";y="Bima"}else if(!x){x=y;y=""}
    svc.querySelectorAll("[data-n1]").forEach(function(e){e.textContent=x});
    svc.querySelectorAll("[data-n2]").forEach(function(e){e.textContent=y;e.closest(".nm-buku")?e.closest(".nm-buku").hidden=!y:e.previousElementSibling.hidden=!y});
    dua=y?x+" & "+y:x;var t=document.querySelector("#form-tanya [name=nama]"); // formulir kontak ikut terisi, kecuali sudah ditulis sendiri
    if(t&&(!t.value||t.value===terisi)){terisi=bersih(a)||bersih(b)?dua:"";t.value=terisi}
    pas();
  }
  function ganti(){clearTimeout(jam);svc.classList.add("ganti");jam=setTimeout(function(){tulis();svc.classList.remove("ganti")},240)}
  f.addEventListener("input",ganti);
  f.addEventListener("submit",function(e){
    e.preventDefault();clearTimeout(jam);tulis();svc.classList.remove("ganti");document.activeElement.blur();
    svc.querySelectorAll(".lay").forEach(function(d){d.open=true});pas();
    document.getElementById("nk-kabar").textContent="Nama kalian sudah terpasang di semua layanan.";
    svc.scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"});
  });
  svc.querySelectorAll(".lay").forEach(function(d){d.addEventListener("toggle",pas)});
  addEventListener("resize",pas);tulis();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(pas);
})();
