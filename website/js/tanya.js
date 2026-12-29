/* Atelier Dua Kenari · formulir tanya di bagian Kontak. Isian disimpan ke daftar calon klien pemilik (fungsi tanya_kirim),
   lalu pengunjung tetap dibawa ke WhatsApp dengan pesan yang sudah terisi. Server mati / sinyal putus: tetap lanjut ke WhatsApp. */
(function(){
"use strict";
var f=document.getElementById("form-tanya");if(!f)return;
var WA="6285609299888",C=window.UNDANGAN_CONFIG||{},galat=f.querySelector(".tanya-galat");
var NAMA={"undangan-digital":"Undangan Digital","buku-tamu-digital":"Buku Tamu Digital","ipadbooth-acara":"iPadBooth","qr-digicam":"QR Digicam","telepon-pesan-suara":"Halo, Pengantin! (audio guestbook)"};
var hari=new Date(Date.now()+8*36e5).toISOString().slice(0,10);f.tanggal.min=hari;
// Tautan ajak teman (?kode=RINA-4821): kode langsung terisi dan sumber jadi "Teman / keluarga".
var kodeUrl=(new URLSearchParams(location.search).get("kode")||"").replace(/[^A-Za-z0-9-]/g,"").slice(0,20).toUpperCase();
if(kodeUrl&&f.kode){f.kode.value=kodeUrl;f.sumber.value="teman";var dt=f.querySelector(".tambah");if(dt)dt.open=true}
function simpan(isi){
  if(!C.SUPABASE_URL||!C.SUPABASE_ANON_KEY)return Promise.resolve();
  var ab=new AbortController();setTimeout(function(){ab.abort()},6000);
  return fetch(C.SUPABASE_URL+"/rest/v1/rpc/tanya_kirim",{method:"POST",signal:ab.signal,headers:Object.assign({},C.SKEMA||{},{apikey:C.SUPABASE_ANON_KEY,Authorization:"Bearer "+C.SUPABASE_ANON_KEY,"Content-Type":"application/json"}),body:JSON.stringify(isi)})
    .then(function(r){return r.ok?null:r.json().then(function(j){var m=j&&j.message||"";if(/WhatsApp|Nama|Tanggal/.test(m))throw new Error(m)})})
    .catch(function(e){if(e&&/WhatsApp|Nama|Tanggal/.test(e.message))throw e}); // server/sinyal bermasalah: tetap ke WhatsApp
}
f.addEventListener("submit",function(e){
  e.preventDefault();galat.textContent="";
  var nama=f.nama.value.trim(),wa=f.wa.value.replace(/\D/g,"");
  if(!nama){galat.textContent="Tulis nama kalian dulu.";f.nama.focus();return}
  if(wa.length<9){galat.textContent="Nomor WhatsApp belum lengkap. Contoh: 0812 3456 7890.";f.wa.focus();return}
  if(f.tanggal.value&&f.tanggal.value<hari){galat.textContent="Tanggal acara sudah lewat. Pilih tanggal yang akan datang.";f.tanggal.focus();return}
  var lay=[].slice.call(f.querySelectorAll("[name=layanan]:checked")).map(function(x){return x.value});
  var tgl=f.tanggal.value?new Date(f.tanggal.value+"T12:00:00").toLocaleDateString("id-ID",{day:"numeric",month:"long",year:"numeric"}):"belum pasti";
  var teks="Halo Dua Kenari, saya "+nama+".\nTanggal acara: "+tgl+"\nJenis acara: "+f.jenis.options[f.jenis.selectedIndex].text+
    (f.tamu.value?"\nPerkiraan tamu: "+f.tamu.value.replace(/\D/g,""):"")+(f.lokasi.value.trim()?"\nLokasi: "+f.lokasi.value.trim():"")+
    "\nLayanan yang diminati: "+(lay.length?lay.map(function(x){return NAMA[x]}).join(", "):"masih bingung, mohon dibantu");
  var kode=f.kode?f.kode.value.replace(/[^A-Za-z0-9-]/g,"").slice(0,20).toUpperCase():"";
  if(kode)teks+="\nKode dari teman: "+kode;
  var b=f.querySelector("button[type=submit]");b.disabled=true;
  // Buka tab WhatsApp lebih dulu (supaya tidak diblokir), alamatnya diisi setelah data tersimpan.
  var w=window.open("","_blank");
  simpan({p_nama:nama,p_wa:wa,p_tanggal:f.tanggal.value||null,p_jenis:f.jenis.value,p_tamu:parseInt(f.tamu.value.replace(/\D/g,""),10)||null,p_lokasi:f.lokasi.value.trim(),
    p_layanan:lay,p_pesan:"",p_sumber:f.sumber.value,p_madu:f.madu.value,p_kode:kode})
  .then(function(){
    var u="https://wa.me/"+(window.DK_SITUS?DK_SITUS.wa:WA)+"?text="+encodeURIComponent(teks);
    if(w){w.opener=null;w.location.href=u}else location.href=u;
    galat.textContent="";f.querySelector(".tanya-kabar").textContent="Terkirim. Lanjutkan obrolannya di WhatsApp ya.";
  },function(er){if(w)w.close();galat.textContent=er.message})
  .then(function(){b.disabled=false});
});
})();
