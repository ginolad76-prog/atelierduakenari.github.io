// Masuk dasbor lewat Google (OpenID Connect langsung, tanpa Client Secret). Tombol hanya muncul kalau GOOGLE_CLIENT_ID terisi di config.js.
// Yang kembali hanya bukti nama + email. Supabase memeriksa tanda tangan, tujuan, dan nonce; server memutuskan apakah sesi ini sesi pemilik.
(() => {
  const KUNCI = 'dk-google', UMUR = 10 * 60 * 1000;
  const heks = (b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join('');
  const acak = () => heks(crypto.getRandomValues(new Uint8Array(32)));
  // Google menolak masuk dari browser di dalam aplikasi (Instagram, TikTok, dan sejenisnya)
  const dalamAplikasi = () => /Instagram|FBAN|FBAV|FB_IAB|musical_ly|Bytedance|TikTok|trill|Line\/|MicroMessenger|; wv\)/i.test(navigator.userAgent)
    || (/iPhone|iPad|iPod/.test(navigator.userAgent) && !/Safari\//.test(navigator.userAgent) && !navigator.standalone);
  async function mulai(clientId) {
    const s = { state: acak(), nonce: acak(), t: Date.now() };
    const nonce = heks(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s.nonce)));
    sessionStorage.setItem(KUNCI, JSON.stringify(s));
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: clientId, redirect_uri: location.origin + '/produk/pemilik/', // harus persis sama dengan yang didaftarkan di Google Cloud
      response_type: 'id_token', scope: 'openid email profile', state: s.state, nonce, prompt: 'select_account', hl: 'id' }));
  }
  // Jawaban Google di #hash: dibaca sekali lalu langsung dibersihkan dari alamat. state wajib cocok dengan yang dibuat tab ini.
  function ambil() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.has('state') || !(h.has('id_token') || h.has('error'))) return null;
    let s = null; try { s = JSON.parse(sessionStorage.getItem(KUNCI)); sessionStorage.removeItem(KUNCI); } catch {}
    history.replaceState(null, '', location.pathname + '#beranda');
    if (!s || s.state !== h.get('state') || Date.now() - s.t > UMUR) return { galat: 'Masuk dengan Google belum berhasil. Coba lagi, atau pakai password.' };
    if (h.has('error')) return { galat: h.get('error') === 'access_denied' ? 'Masuk dengan Google dibatalkan.' : 'Google sedang tidak bisa dipakai. Pakai password dulu.' };
    return { token: h.get('id_token'), nonce: s.nonce };
  }
  // Halaman kerja lain (HP kru, Cek Barang, Telepon, ...): tombol Google di samping tautan dasbor. Google hanya boleh pulang ke dasbor,
  // jadi halaman asalnya diingat di tab ini, lalu dasbor mengantar kembali sesudah akunnya diterima.
  const TUJU = 'dk-tuju';
  function tuju() {
    let s = null; try { s = JSON.parse(sessionStorage.getItem(TUJU)); sessionStorage.removeItem(TUJU); } catch {}
    if (!s || !(Date.now() - s.t < UMUR)) return null;
    let a; try { a = new URL(s.a, location.origin); } catch { return null; }
    return a.origin === location.origin && a.pathname.startsWith('/produk/') && !a.pathname.startsWith('/produk/pemilik/') ? a.href : null;
  }
  function pasang(tautan) {
    const id = window.UNDANGAN_CONFIG?.GOOGLE_CLIENT_ID, ingat = () => { try { sessionStorage.setItem(TUJU, JSON.stringify({ a: location.pathname + location.search + location.hash, t: Date.now() })); } catch {} };
    if (!tautan || tautan.dataset.dkMasuk) return;
    tautan.dataset.dkMasuk = '1'; tautan.addEventListener('click', ingat);
    if (!id || dalamAplikasi()) return;
    const b = document.createElement('button'), gaya = document.createElement('style');
    b.type = 'button'; b.className = 'dk-google-tombol'; b.innerHTML = `${window.DK_GOOGLE.LOGO}<span>Lanjutkan dengan Google</span>`;
    gaya.textContent = 'button.dk-google-tombol.dk-google-tombol.dk-google-tombol{box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:50px;padding:10px 20px;border:1.5px solid #5E1C26;border-radius:999px;background:#fff;color:#2A1A1C;font:600 16px/1.3 Jost,system-ui,sans-serif;cursor:pointer}.dk-google-tombol svg{flex:none}.dk-google-tombol:focus-visible{outline:3px solid #B8893B;outline-offset:3px}.dk-google-tombol:disabled{opacity:.6}';
    document.head.append(gaya); tautan.textContent = 'Pakai kata sandi'; tautan.classList.remove('utama'); tautan.before(b);
    b.onclick = async () => { b.disabled = true; ingat(); try { await mulai(id); } catch { b.disabled = false; tautan.click(); } };
    addEventListener('pageshow', () => { b.disabled = false; });
  }
  window.DK_GOOGLE = { mulai, dalamAplikasi, tuju, pasang, hasil: ambil(), LOGO: `<svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>` };
})();
