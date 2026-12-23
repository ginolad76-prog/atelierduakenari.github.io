// Rasa khas Buku Tamu (di atas produk/bersama/sentuh.js yang memberi riak, getar tekan, pemintal, dan goyang untuk semua tombol).
// - Sukses (layar "terima kasih", tamu tercatat, check-in): kartu ucapan kecil berlabel bergaris ganda terbang dari tombol,
//   tanda centang dicap seperti stempel (CSS), getar pendek 15 ms, dan di tablet acara bunyi "ding" lembut.
// - Gagal (pesan .err / role=alert muncul): di tablet acara bunyi rendah pendek; getar ganda datang dari sentuh.js.
// - iPhone/iPad (tanpa navigator.vibrate): sentuhan tombol memicu haptic lewat sakelar <input switch> tersembunyi (iOS 18).
// Bunyi hanya di tablet acara (alamat dengan kode perangkat ?d=), bukan di HP tamu; ada tombol bisu yang diingat tablet.
// Hanya transform/opacity. prefers-reduced-motion: tanpa kartu terbang; getar dan bunyi tetap.
(() => {
  const diam = matchMedia('(prefers-reduced-motion: reduce)');
  const SUKSES = '.done, .mj-ok, #s-done, .welcome, #done';
  const tablet = new URLSearchParams(location.search).has('d');
  let posisi = null, waktu = 0;   // tombol saat ditekan (biasanya sudah tersembunyi saat layar sukses tampil)

  // ---------- getar: Android lewat vibrate, iPhone lewat sakelar haptic iOS 18 (hanya di dalam sentuhan) ----------
  let sakelar = null;
  function hapticIos() {
    if (navigator.vibrate) return;
    if (!sakelar) {
      sakelar = document.createElement('label');
      sakelar.setAttribute('aria-hidden', 'true');
      sakelar.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;left:-9px;top:0';
      sakelar.innerHTML = '<input type="checkbox" switch tabindex="-1">';
      document.body.appendChild(sakelar);
    }
    sakelar.click();
  }
  const getar = (p) => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p); } catch {} };

  // ---------- bunyi (WebAudio, volume kecil); dibuka pada sentuhan pertama karena browser menahan audio sebelumnya ----------
  const KUNCI = 'bt-bisu';
  let bisu = (() => { try { return localStorage.getItem(KUNCI) === '1'; } catch { return false; } })();
  let ac = null;
  const bukaAudio = () => { if (!tablet || ac) return; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch {} };
  function nada(list) {
    if (!tablet || bisu || !ac) return;
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const t0 = ac.currentTime + 0.01;
    for (const [f, mulai, lama, jenis, keras] of list) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = jenis; o.frequency.setValueAtTime(f, t0 + mulai);
      g.gain.setValueAtTime(0.0001, t0 + mulai);
      g.gain.exponentialRampToValueAtTime(keras, t0 + mulai + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + mulai + lama);
      o.connect(g).connect(ac.destination); o.start(t0 + mulai); o.stop(t0 + mulai + lama + 0.02);
    }
  }
  const ding = () => nada([[880, 0, 0.32, 'sine', 0.07], [1318.5, 0.09, 0.5, 'sine', 0.06]]);   // A5 lalu E6: naik, cerah
  const tuk = () => nada([[233, 0, 0.16, 'triangle', 0.07], [174.6, 0.14, 0.24, 'triangle', 0.06]]);   // turun, rendah

  // Tombol bisu di tablet acara (pojok kiri bawah, 44 px, diingat perangkat).
  if (tablet) addEventListener('DOMContentLoaded', () => {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'bt-bisu' });
    const tampil = () => {
      b.setAttribute('aria-pressed', String(bisu));
      b.setAttribute('aria-label', bisu ? 'Bunyi mati. Ketuk untuk menyalakan bunyi' : 'Bunyi menyala. Ketuk untuk membisukan');
      b.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z"/>${bisu ? '<path d="M17 9l5 6M22 9l-5 6"/>' : '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'}</svg>`;
    };
    b.onclick = () => { bisu = !bisu; try { localStorage.setItem(KUNCI, bisu ? '1' : '0'); } catch {} tampil(); if (!bisu) { bukaAudio(); ding(); } };
    tampil(); document.body.appendChild(b); document.body.classList.add('ada-bisu');
  });

  const catat = (el) => { if (el) { posisi = el.getBoundingClientRect(); waktu = performance.now(); } };
  addEventListener('pointerdown', (e) => {
    bukaAudio();
    const el = e.target.closest?.('button, .btn, [role="radio"], label.mj-foto');
    // tautan tanpa haptic: klik lewat kode saat jari menyentuh membuat Safari iPhone batal pindah halaman
    if (el && !el.disabled) { catat(el); if (!el.matches('a[href]')) hapticIos(); }
  }, { passive: true });
  addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { bukaAudio(); catat(e.target.closest?.('button, .btn')); } });

  function terbang() {
    const r = posisi;
    if (diam.matches || !r?.width || performance.now() - waktu > 15000) return;
    const k = Object.assign(document.createElement('span'), { className: 'rasa-kartu' });
    k.setAttribute('aria-hidden', 'true');
    k.style.left = `${r.left + r.width / 2 - 22}px`; k.style.top = `${r.top}px`;
    document.body.appendChild(k);
    k.addEventListener('animationend', () => k.remove(), { once: true });
  }
  let akhir = 0;   // satu jawaban per kejadian (pesan salah sering berganti isi dan tampil sekaligus)
  const sekali = (fn) => () => { const t = performance.now(); if (t - akhir > 400) { akhir = t; fn(); } };
  const sukses = sekali(() => { terbang(); getar(15); ding(); });
  const gagal = sekali(tuk);

  new MutationObserver((list) => {
    for (const m of list) {
      const el = m.target;
      if (m.type === 'attributes') {
        if (el.hidden || !el.matches) continue;
        if (el.matches(SUKSES)) sukses();
        else if (el.matches('.err, [role="alert"]') && el.textContent.trim()) gagal();
      } else if (el.matches?.('.err, [role="alert"]') && !el.hidden && el.textContent.trim()) gagal();   // isi pesan salah berganti
    }
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['hidden'], childList: true });

  window.BT_RASA = { ding, tuk, getar };
})();
