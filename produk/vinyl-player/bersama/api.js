// Lagu Acara: panggilan ke Supabase (RPC) dan r2-sign, tanpa pustaka tambahan. Konfigurasi dari ../undangan-digital/config.js.
import * as Contoh from './contoh.js';
const C = window.UNDANGAN_CONFIG || {};
export const qs = new URLSearchParams(location.search);
export const contoh = qs.get('contoh') === '1';   // data CONTOH tanpa Supabase (lihat contoh.js)
// ?e= sama dengan produk Dua Kenari lain (lihat produk/EKOSISTEM.md); ?acara= tetap diterima supaya link & QR lama tidak putus.
export const slug = contoh ? 'contoh' : (qs.get('acara') || qs.get('e') || '').toLowerCase();
export const siap = contoh || !!C.SUPABASE_URL;

export class GalatApi extends Error { constructor(pesan, status = 0) { super(pesan); this.status = status; } }

async function kirim(url, body, token) {
  let r;
  try {
    r = await fetch(url, { method: 'POST', headers: { ...(url.includes('/rest/v1/') ? C.SKEMA : null), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${token || C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.timeout?.(/vinyl_(state|host|command)$/.test(url) ? 4000 : 20000) }); // sinyal menggantung dianggap putus, supaya pemutar pindah ke lagu tersimpan
  } catch { throw new GalatApi('Tidak ada koneksi. Periksa internet lalu coba lagi.'); }
  const j = await r.json().catch(() => null);
  if (r.status === 404 && j?.code === 'PGRST202') throw new GalatApi('Lagu Acara belum dipasang di server. Hubungi Dua Kenari.', 404);
  if (!r.ok) throw new GalatApi(j?.message || j?.error || `Galat ${r.status}`, r.status);
  return j;
}
export const rpc = (fn, args = {}, token) => contoh ? Contoh.rpc(fn, args) : kirim(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, args, token);
export const r2 = (body) => contoh ? Contoh.r2(body) : kirim(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { product: 'vinyl-player', slug, ...body });

// Signed GET URLs (1 jam) untuk banyak file sekaligus; key = kunci dengar tamu atau kode perangkat.
const cache = new Map();
export async function urlFile(key, files) {
  const perlu = [...new Set(files.filter(Boolean))].filter((f) => !(cache.get(f)?.exp > Date.now()));
  for (let i = 0; i < perlu.length; i += 200) {
    const { urls } = await r2({ mode: 'get', key, files: perlu.slice(i, i + 200) });
    for (const [f, u] of Object.entries(urls)) cache.set(f, { u, exp: Date.now() + 50 * 60e3 });
  }
  return Object.fromEntries(files.filter(Boolean).map((f) => [f, cache.get(f)?.u]));
}

// Login pemilik dipakai bersama dasbor pemilik (localStorage 'dk-owner-sesi'); diperpanjang otomatis.
const SESI = 'dk-owner-sesi';
const kuat = (t) => { try { const k = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return k.aal === 'aal2' || (k.amr || []).some((a) => a.method === 'oauth'); } catch { return false; } }; // sudah memasukkan kode 6 angka di dasbor
export async function tokenPemilik() {
  if (contoh) return 'contoh';
  let s; try { s = JSON.parse(localStorage.getItem(SESI)); } catch {}
  if (!s?.access_token || !kuat(s.access_token)) return null;
  if (s.exp > Date.now() + 60e3) return s.access_token;
  const r = await fetch(`${C.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: s.refresh_token }) }).catch(() => null);
  if (!r?.ok) return null;
  const j = await r.json();
  s = { ...s, access_token: j.access_token, refresh_token: j.refresh_token || s.refresh_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  try { localStorage.setItem(SESI, JSON.stringify(s)); } catch {}
  return s.access_token;
}
export async function rest(path, { method = 'GET', body, token, prefer } = {}) {
  if (contoh) return Contoh.rest(path, { method, body });
  const r = await fetch(`${C.SUPABASE_URL}/rest/v1/${path}`, { method, headers: { ...C.SKEMA, apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(prefer ? { Prefer: prefer } : {}) }, body: body ? JSON.stringify(body) : undefined })
    .catch(() => { throw new GalatApi('Tidak ada koneksi.'); });
  const j = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw new GalatApi(j?.message || `Galat ${r.status}`, r.status);
  return j;
}

// Kode perangkat disimpan di perangkat itu (KONVENSI: perangkat acara masuk dengan kode, bukan akun).
export const kodeKunci = (peran) => `vinyl-kode-${peran}-${slug}`;
export const bacaKode = (peran) => { try { return localStorage.getItem(kodeKunci(peran)) || ''; } catch { return ''; } };
export const simpanKode = (peran, k) => { try { k ? localStorage.setItem(kodeKunci(peran), k) : localStorage.removeItem(kodeKunci(peran)); } catch {} };

// Selisih jam server: dihitung dari server_now setiap balasan vinyl_state, pakai perjalanan pulang-pergi terpendek.
let rttTerbaik = Infinity; export let selisih = 0;
export async function keadaan(kode, host = false) {
  const t0 = Date.now(); const s = await rpc('vinyl_state', { p_slug: slug, p_code: kode, p_host: host }); const t1 = Date.now();
  if (t1 - t0 <= rttTerbaik + 30) { rttTerbaik = Math.min(rttTerbaik, t1 - t0); selisih = s.server_now - (t0 + t1) / 2; }
  return s;
}
export const posisiRuang = (st) => (st.status === 'playing' && st.started_at ? st.offset_ms + (Date.now() + selisih - st.started_at) : st.offset_ms);
export const uuid = () => crypto.randomUUID();
export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtWaktu = (ms) => { const s = Math.max(0, Math.round((ms || 0) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let tKabar;
export function kabar(pesan, jenis = 'info') {
  let el = document.getElementById('kabar');
  if (!el) { el = Object.assign(document.createElement('div'), { id: 'kabar', role: 'status' }); document.body.append(el); }
  el.textContent = pesan; el.dataset.jenis = jenis; el.classList.add('on');
  clearTimeout(tKabar); tKabar = setTimeout(() => el.classList.remove('on'), jenis === 'galat' ? 5200 : 2800);
}
export async function jagaLayar() {
  try { await navigator.wakeLock?.request('screen'); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').catch(() => {}); }); } catch {}
}
