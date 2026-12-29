// Tanda tamu saat check-in: satu dari enam bunga lukisan, dipilih dari namanya, jadi tamu yang sama selalu mendapat bunga yang sama.
// Dipakai halaman check-in dan pita sambutan di TV. Gambar: bersama/gambar/bunga-tamu.webp (6 petak 300x250).
window.BT_AVATAR = (() => {
  const gambar = new Image(); gambar.src = '../../bersama/gambar/bunga-tamu.webp';
  const nomor = (nama) => { let h = 2166136261; for (const c of String(nama).toLowerCase().trim()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h % 6; };
  return { gambar, bunga(g, nama, x, y, w) { if (gambar.naturalWidth) g.drawImage(gambar, nomor(nama) * 300, 0, 300, 250, x, y, w, w * 250 / 300); } };
})();
