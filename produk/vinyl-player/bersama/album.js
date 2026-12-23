// Isi rak.json (murni, tanpa DOM, diuji di uji-album.mjs):
// { jenis: { <file>: "R&B" }, suka: [<file>], rak: [{ id, nama, catatan, sampul, lagu: [<file>] }] }. "rak" = album buatan pemilik.
// Rak lama tanpa id tetap terbaca: id-nya dibuat dari nama, jadi sama di semua perangkat.
const teks = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const files = (v) => (Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string'))] : []);

export function normal(m) {
  const jenis = m?.jenis && typeof m.jenis === 'object' && !Array.isArray(m.jenis) ? m.jenis : {};
  const rak = (Array.isArray(m?.rak) ? m.rak : []).filter((r) => teks(r?.nama, 60))
    .map((r) => ({ id: teks(r.id, 60) || `n:${teks(r.nama, 60)}`, nama: teks(r.nama, 60), catatan: teks(r.catatan, 160), sampul: teks(r.sampul, 200), lagu: files(r.lagu) }));
  return { jenis, suka: files(m?.suka), rak };
}
export const album = (m, id) => m.rak.find((r) => r.id === id);

// Setiap ubahan aman dijalankan dua kali: sekali di layar, sekali di atas data terbaru dari cloud.
export const buat = (id, nama, catatan = '', lagu = []) => (m) => { if (!album(m, id)) m.rak.push(...normal({ rak: [{ id, nama, catatan, lagu }] }).rak); };
export const ubah = (id, isi) => (m) => { const a = album(m, id); if (a) Object.assign(a, isi); };
export const buang = (id) => (m) => { m.rak = m.rak.filter((r) => r.id !== id); };
export const masukkan = (id, paths) => (m) => { const a = album(m, id); if (a) a.lagu = files([...a.lagu, ...paths]); };
export const keluarkan = (id, path) => (m) => { const a = album(m, id); if (a) a.lagu = a.lagu.filter((p) => p !== path); };
export const susun = (id, urutan) => (m) => { // lagu yang baru masuk dari perangkat lain tetap ada, di belakang
  const a = album(m, id); if (a) a.lagu = [...urutan.filter((p) => a.lagu.includes(p)), ...a.lagu.filter((p) => !urutan.includes(p))];
};
export const suka = (path, ya) => (m) => { m.suka = m.suka.filter((p) => p !== path); if (ya) m.suka.unshift(path); };
export const setJenis = (path, j) => (m) => { if (j) m.jenis[path] = j; else delete m.jenis[path]; };
export const lupakan = (path) => (m) => { delete m.jenis[path]; m.suka = m.suka.filter((p) => p !== path); for (const r of m.rak) r.lagu = r.lagu.filter((p) => p !== path); };

// Ubah di layar dulu, lalu ulangi di atas data terbaru dari cloud, supaya HP, laptop, dan TV tidak saling menimpa.
// baca() wajib melempar galat bila gagal: dianggap kosong = album terhapus di simpanan berikutnya.
export function penyimpan({ baca, tulis, dapat, pasang, galat }) {
  let antri = Promise.resolve(), menunggu = 0;
  return (fn) => {
    const m = dapat(); fn(m); pasang(m); menunggu++;
    return (antri = antri.then(async () => {
      try { const baru = await baca(); fn(baru); await tulis(baru); if (menunggu === 1) pasang(baru); return true; }
      catch (e) { galat(e); if (menunggu === 1) { const asli = await baca().catch(() => null); if (asli) pasang(asli); } return false; }
      finally { menunggu--; }
    }));
  };
}
