// Umpan balik bersama: getar 10 ms + riak di setiap tekanan, dan pembantu untuk aksi yang menunggu jaringan.
const diam = matchMedia('(prefers-reduced-motion: reduce)');
// Getar: Android memakai navigator.vibrate. iPhone tidak punya vibrate; sejak iOS 18 menekan sakelar
// <input type=checkbox switch> lewat label memberi ketukan haptik, jadi sakelar tersembunyi itu yang "diketuk".
let saklar = null;
function ketukIOS() {
  if (!saklar) {
    saklar = document.createElement('label'); saklar.setAttribute('aria-hidden', 'true');
    saklar.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
    const i = document.createElement('input'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; i.className = 'haptik';
    saklar.append(i); document.body.append(saklar);
  }
  saklar.click();
}
export const getar = (pola = 10) => { // browser menolak getar sebelum ada sentuhan nyata
  try { if (navigator.userActivation?.hasBeenActive === false) return; if (navigator.vibrate) navigator.vibrate(pola); else ketukIOS(); } catch {}
};

document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('button, .btn, [role="button"], .seret, .opsi');
  if (!el || el.disabled || el.getAttribute('aria-busy') === 'true') return;
  // Tautan dilewati: menambah isi/klik lewat kode saat jari menyentuh tautan membuat Safari iPhone batal pindah halaman.
  if (el.closest('a[href]')) return;
  getar(10);
  if (diam.matches) return;
  const r = el.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2.2;
  const k = document.createElement('span');
  k.className = 'riak'; k.setAttribute('aria-hidden', 'true');
  k.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`;
  el.append(k);
  k.addEventListener('animationend', () => k.remove());
}, { passive: true });
document.addEventListener('change', (e) => { if (!e.target.matches('.haptik') && e.target.matches('input[type=checkbox], input[type=range], input[type=radio], select')) getar(10); });

// Ulang kelas animasi walau masih menempel dari ketukan sebelumnya.
export function tanda(el, kelas, ms = 800) {
  if (!el) return;
  el.classList.remove(kelas); void el.offsetWidth; el.classList.add(kelas);
  clearTimeout(el[`_t_${kelas}`]); el[`_t_${kelas}`] = setTimeout(() => el.classList.remove(kelas), ms);
}
// Teks berganti (judul lagu): isi baru masuk halus, hanya bila memang berubah.
export function ganti(el, teks) {
  if (el.textContent === teks) return;
  el.textContent = teks; el.classList.remove('masuk'); void el.offsetWidth; el.classList.add('masuk');
}
export const goyang = (el) => { tanda(el, 'goyang', 500); getar([20, 40, 20]); };

// Jalankan aksi async dengan kuncup melati (bersama/kuncup.css) di tombol; berhasil → cincin, gagal → goyang (galat diteruskan ke pemanggil).
// Kuncup baru muncul setelah 150 ms supaya aksi cepat tidak berkedip.
export async function proses(el, kerja) {
  if (!el) return kerja();
  if (el.getAttribute('aria-busy') === 'true') return;
  el.setAttribute('aria-busy', 'true');
  const k = Object.assign(document.createElement('span'), { className: 'dk-kuncup', innerHTML: '<i></i><i></i><i></i><i></i><i></i>' }); k.setAttribute('aria-hidden', 'true');
  const t = setTimeout(() => { el.classList.add('memuat'); el.append(k); }, 150);
  try { const hasil = await kerja(); tanda(el, 'berhasil'); return hasil; }
  catch (err) { tanda(el, 'gagal', 500); getar([20, 40, 20]); throw err; }
  finally { clearTimeout(t); el.classList.remove('memuat'); k.remove(); el.removeAttribute('aria-busy'); }
}
