/* Pembungkus MP4 kecil: satu jalur video H.264 hasil WebCodecs -> Blob video/mp4 (moov di depan supaya cepat diputar).
   shortcut: hanya video tanpa suara dan tanpa bingkai-B; perlu suara = ganti dengan pustaka mediabunny. */
"use strict";(function(g){
const u8=(...a)=>a,u16=n=>[n>>8&255,n&255],u32=n=>[n>>>24&255,n>>>16&255,n>>>8&255,n&255],str=s=>[...s].map(c=>c.charCodeAt(0)),nol=n=>Array(n).fill(0);
const kotak=(nama,...isi)=>{const d=isi.flat();return [...u32(d.length+8),...str(nama),...d]},penuh=(nama,ver,...isi)=>kotak(nama,u32(ver),...isi);
const MATRIKS=[0x10000,0,0,0,0x10000,0,0,0,0x40000000].flatMap(u32);
// Penanda warna harus sama dengan cara penyandi mengubah RGB, kalau tidak merah dan hijau bergeser di HP.
const warna=c=>{c=c||{};const m={bt709:1,bt470bg:5,smpte170m:6,"iec61966-2-1":13};return kotak("colr",str("nclx"),u16(m[c.primaries]||1),u16(m[c.transfer]||1),u16(m[c.matrix]||1),u8(c.fullRange?128:0))};
/* o: {lebar,tinggi,fps,avcC:Uint8Array,potongan:[{data:Uint8Array,kunci:boolean}], warna:VideoColorSpace} */
function bungkus(o){
  const n=o.potongan.length,skala=o.fps*1000,langkah=1000,lama=n*langkah,ftyp=kotak("ftyp",str("isom"),u32(512),str("isomiso2avc1mp41"));
  const ukuran=o.potongan.flatMap(p=>u32(p.data.length)),kunci=o.potongan.flatMap((p,i)=>p.kunci?[i+1]:[]);
  const moov=awal=>kotak("moov",
    penuh("mvhd",0,nol(8),u32(skala),u32(lama),u32(0x10000),u16(0x100),nol(10),MATRIKS,nol(24),u32(2)),
    kotak("trak",penuh("tkhd",3,nol(8),u32(1),nol(4),u32(lama),nol(8),nol(4),nol(4),MATRIKS,u32(o.lebar*65536),u32(o.tinggi*65536)),
      kotak("mdia",penuh("mdhd",0,nol(8),u32(skala),u32(lama),u16(0x55c4),nol(2)),penuh("hdlr",0,nol(4),str("vide"),nol(12),str("Video"),u8(0)),
        kotak("minf",penuh("vmhd",1,nol(8)),kotak("dinf",penuh("dref",0,u32(1),penuh("url ",1))),
          kotak("stbl",
            penuh("stsd",0,u32(1),kotak("avc1",nol(6),u16(1),nol(16),u16(o.lebar),u16(o.tinggi),u32(0x480000),u32(0x480000),nol(4),u16(1),nol(32),u16(24),u16(0xffff),kotak("avcC",[...o.avcC]),warna(o.warna))),
            penuh("stts",0,u32(1),u32(n),u32(langkah)),penuh("stss",0,u32(kunci.length),kunci.flatMap(u32)),
            penuh("stsc",0,u32(1),u32(1),u32(n),u32(1)),penuh("stsz",0,u32(0),u32(n),ukuran),penuh("stco",0,u32(1),u32(awal)))))));
  const m=moov(ftyp.length+moov(0).length+8),isi=o.potongan.reduce((a,p)=>a+p.data.length,0);
  return new Blob([new Uint8Array(ftyp),new Uint8Array(m),new Uint8Array([...u32(isi+8),...str("mdat")]),...o.potongan.map(p=>p.data)],{type:"video/mp4"});
}
g.Mp4Kecil={bungkus};if(typeof module!=="undefined"&&module.exports)module.exports=g.Mp4Kecil;
})(typeof window!=="undefined"?window:globalThis);
