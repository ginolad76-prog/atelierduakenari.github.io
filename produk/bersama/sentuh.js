// Sentuh: one tap-feedback layer for every Dua Kenari page (guest invitation, owner dashboard, other services).
// Every button, tab, chip and nav link answers a tap at once:
//   press (shrinks a little), a ripple from the finger in the theme's own style, a 10 ms buzz where the phone supports it.
// Network actions: a button that turns disabled while working shows the jasmine loading mark (kuncup.css); so does a status line ending in "…".
// Results: an error line (role=alert) shakes with a short double buzz, a success line (.ok) pops in with a drawn check.
// Only transform and opacity animate (Web Animations); prefers-reduced-motion keeps the colour changes and drops the motion.
// Pages call nothing to get this; DK_SENTUH.sukses(el) / goyang(el) / muat(el, on) are there for explicit moments.
(() => {
  if (window.DK_SENTUH) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SASARAN = 'button, .btn, .tombol, .chip, [role="tab"], [role="button"], .nav-bawah a, .nav a, .tab a, .gal-open, .suka, a.kartu, label.choice';
  // buzz only after the person has touched the page (browsers block it before that and log a warning)
  const getar = (p) => { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(p); } catch {} };
  let terakhir = null, waktu = 0;
  // bunyi.js (sound + iPhone haptic) listens to this; nothing happens when it is not on the page
  const umpan = (j) => document.dispatchEvent(new CustomEvent('dk-umpan', { detail: j }));

  // Elemen <dk-riak>, bukan <span>: aturan halaman seperti ".menu span" tidak boleh ikut mengenai efek ini.
  function riak(el, x, y) {
    if (reduce) return;
    let w = el.querySelector(':scope > .sentuh-wadah');
    if (!w) {
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      w = Object.assign(document.createElement('dk-riak'), { className: 'sentuh-wadah' }); w.setAttribute('aria-hidden', 'true'); el.append(w);
    }
    const r = el.getBoundingClientRect(), d = Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y)) * 2;
    const s = Object.assign(document.createElement('dk-riak'), { className: 'sentuh-riak' });
    s.style.cssText = `width:${d}px;height:${d}px;left:${x - r.left - d / 2}px;top:${y - r.top - d / 2}px`;
    w.append(s);
    s.animate([{ transform: 'scale(0)', opacity: 0.45 }, { transform: 'scale(1)', opacity: 0 }], { duration: 600, easing: 'cubic-bezier(.2,.7,.3,1)' }).finished.then(() => s.remove(), () => s.remove());
  }
  const tekan = (el, turun) => { if (!reduce) el.animate([{ scale: turun ? 1 : 0.95 }, { scale: turun ? 0.95 : 1 }], { duration: turun ? 110 : 260, easing: turun ? 'ease-out' : 'cubic-bezier(.3,1.6,.5,1)', fill: 'forwards' }); };

  // TAUTAN (a[href]): Safari iPhone membatalkan pindah halaman bila halaman menambah isi atau mengklik lewat kode
  // selama jari menyentuh (bug Koi 23 Des). Jadi untuk tautan: riak dipasang saat klik, tanpa bunyi/getar.
  const tautan = (el) => el.matches('a[href]');
  document.addEventListener('click', (e) => {
    const el = e.target.closest?.(SASARAN);
    if (!el || !tautan(el) || el.getAttribute('aria-disabled') === 'true') return;
    if (e.detail === 0) { const r = el.getBoundingClientRect(); riak(el, r.left + r.width / 2, r.top + r.height / 2); } else riak(el, e.clientX, e.clientY);
  });
  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest(SASARAN);
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true' || tautan(el)) return;
    terakhir = el; waktu = Date.now();
    el.classList.add('sentuh-ditekan'); tekan(el, true); riak(el, e.clientX, e.clientY); getar(10); umpan('ketuk');
    const lepas = () => { el.classList.remove('sentuh-ditekan'); tekan(el, false); removeEventListener('pointerup', lepas); removeEventListener('pointercancel', lepas); };
    addEventListener('pointerup', lepas); addEventListener('pointercancel', lepas);
  }, { passive: true });
  // keyboard: Enter/Space on a control gets the same ripple from its centre
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest?.(SASARAN); if (!el || el.disabled || tautan(el)) return; // tautan: riak dari pengendali klik
    const r = el.getBoundingClientRect(); terakhir = el; waktu = Date.now(); riak(el, r.left + r.width / 2, r.top + r.height / 2);
  });

  const kuncup = (k) => { const s = document.createElement('dk-riak'); s.className = 'dk-kuncup ' + k; s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<i></i><i></i><i></i><i></i><i></i>'; return s; };
  function muat(el, on) {
    if (!el) return;
    el.classList.toggle('sentuh-muat', on);
    if (on) { el.setAttribute('aria-busy', 'true'); if (!el.querySelector(':scope > .sentuh-putar')) el.prepend(kuncup('sentuh-putar')); }
    else { el.removeAttribute('aria-busy'); el.querySelector(':scope > .sentuh-putar')?.remove(); }
  }
  function sukses(el) {
    if (!el) return;
    el.classList.add('sentuh-ok');
    umpan('sukses');
    if (!reduce) el.animate([{ transform: 'translateY(6px) scale(.96)', opacity: 0 }, { transform: 'translateY(-2px) scale(1.02)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'ease-out' });
  }
  function goyang(el) {
    if (!el) return;
    getar([20, 40, 20]);
    umpan('galat');
    if (!reduce) el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(0)' }], { duration: 380, easing: 'ease-out' });
  }

  // Automatic: watch the page for busy buttons, status lines, errors and successes.
  const tampak = (el) => !el.hidden && el.offsetParent !== null;
  const cekStatus = (el) => {
    const on = /…$|\.\.\.$/.test((el.textContent || '').trim()) && tampak(el), ada = el.querySelector(':scope > .sentuh-muat-ikon');
    el.classList.toggle('sentuh-muat-teks', on);
    // a page that already shows its own loading mark (e.g. a full-page loader) gets no second one
    if (on && !ada && !el.querySelector('.dk-kuncup')) el.prepend(kuncup('sentuh-muat-ikon')); else if (!on && ada) ada.remove();
  };
  new MutationObserver((list) => {
    // one reaction per element per batch (a message often changes its text and its hidden flag together)
    const tombol = new Set(), salah = new Set(), status = new Set();
    for (const m of list) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!el) continue;
      if (m.type === 'attributes' && m.attributeName === 'disabled' && el.matches('button,.btn,.tombol')) tombol.add(el);
      const peran = el.closest('[role="alert"],[role="status"]'); if (!peran) continue;
      (peran.getAttribute('role') === 'alert' ? salah : status).add(peran);
    }
    tombol.forEach((el) => {
      const sibuk = el.disabled && (/…|\.\.\.$/.test(el.textContent) || (el === terakhir && Date.now() - waktu < 2000));
      queueMicrotask(() => muat(el, sibuk && el.disabled));
    });
    salah.forEach((p) => { if (!tampak(p) || !p.textContent.trim()) return; goyang(p); const f = document.activeElement; if (f && f.matches('input,select,textarea') && f.closest('form') === p.closest('form')) goyang(f); });
    status.forEach((p) => { cekStatus(p); if (p.classList.contains('ok') && tampak(p) && p.textContent.trim()) sukses(p); });
  }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['hidden', 'disabled'], childList: true, characterData: true });
  // a field the browser rejects (required, type=email) shakes
  document.addEventListener('invalid', (e) => goyang(e.target), true);
  // status lines already on the page ("Memuat…") spin from the start
  const awal = () => { document.querySelectorAll('[role="status"]').forEach(cekStatus); skema(); draf(); };

  // ---------- tahan banting (the nine ways apps break), for every page that loads this file ----------
  // 5. sent twice: a tap on a busy button, or a second tap within 0.4 s on the same send button, does nothing.
  let ketukTerakhir = null, ketukWaktu = 0;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button,[role="button"],input[type=submit]'); if (!b || b.hasAttribute('data-ulang')) return;
    // only sending buttons count as a double tap (a keypad or a game pad may be tapped fast on purpose)
    const kirim = b.matches('[type=submit], form button:not([type=button]):not([type=reset])');
    const kembar = kirim && b === ketukTerakhir && e.timeStamp - ketukWaktu < 400;
    if (b.classList.contains('sentuh-muat') || b.getAttribute('aria-busy') === 'true' || kembar) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    ketukTerakhir = b; ketukWaktu = e.timeStamp;
  }, true);
  // 1. bad signal: calls to our server (Supabase REST, RPC, auth, functions) give up after 20 s instead of hanging,
  //    and fail at once when the phone says it is offline. Uploads to storage keep their own timing.
  if (window.fetch && !window.fetch.dkTahan) {
    const asli = window.fetch.bind(window);
    const tahan = (input, opt = {}) => {
      const url = typeof input === 'string' ? input : input?.url || '';
      if (!/\/(rest|auth|functions)\/v1\//.test(url)) return asli(input, opt);
      if (navigator.onLine === false) return Promise.reject(new TypeError('Tidak ada sinyal'));
      if (opt.signal) return asli(input, opt);
      const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
      return asli(input, { ...opt, signal: c.signal }).finally(() => clearTimeout(t));
    };
    tahan.dkTahan = true; window.fetch = tahan;
  }
  // 4. forced dark mode: the page's own colours decide (a light page is locked light so the browser never inverts it)
  function skema() {
    const html = document.documentElement; if (html.style.colorScheme || document.querySelector('meta[name="color-scheme"]')) return;
    const warna = [getComputedStyle(document.body).backgroundColor, getComputedStyle(html).backgroundColor].find((c) => c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) || 'rgb(255,255,255)';
    const [r, g, b] = (warna.match(/\d+(\.\d+)?/g) || [255, 255, 255]).map(Number);
    const gelap = 0.299 * r + 0.587 * g + 0.114 * b < 110;
    html.style.colorScheme = gelap ? 'dark' : 'only light';
    document.head.append(Object.assign(document.createElement('meta'), { name: 'color-scheme', content: gelap ? 'dark' : 'only light' }));
  }
  // 3. lost input: what a person types in a text field or text box is kept for this tab (survives a reload or a phone call)
  //    and removed once the page has sent it (the page empties the field after sending). Passwords and codes are never kept.
  function draf() {
    const alamat = location.pathname + location.search; // ?e= ikut: draf satu acara tidak muncul di acara lain
    const kunci = (el) => `dk-draf:${alamat}:${el.id || el.name}`;
    const boleh = (el) => (el.id || el.name) && el.matches('textarea, input:not([type]), input[type=text], input[type=search], input[type=email], input[type=tel], input[type=number]')
      && !el.closest('[data-tanpa-draf]') && el.autocomplete !== 'off' && el.type !== 'password';
    document.querySelectorAll('input, textarea').forEach((el) => {
      if (!boleh(el)) return;
      try { const v = sessionStorage.getItem(kunci(el)); if (v && !el.value) el.value = v; } catch {}
    });
    document.addEventListener('input', (e) => { const el = e.target; if (!boleh(el)) return; try { el.value ? sessionStorage.setItem(kunci(el), el.value.slice(0, 2000)) : sessionStorage.removeItem(kunci(el)); } catch {} });
    document.addEventListener('submit', (e) => {
      const isian = [...e.target.querySelectorAll('input, textarea')].filter(boleh);
      setTimeout(() => isian.forEach((el) => { if (!el.value) try { sessionStorage.removeItem(kunci(el)); } catch {} }), 4000);
    }, true);
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', awal) : awal();

  window.DK_SENTUH = { muat, sukses, goyang, riak, getar };
})();
