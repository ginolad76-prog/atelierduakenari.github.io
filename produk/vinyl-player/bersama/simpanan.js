// Lagu yang disimpan di perangkat ini (Cache API), supaya pemutar jalan tanpa internet dan tetap ada setelah halaman dimuat ulang.
// Kunci = alamat file di R2. Alamat itu tidak pernah dipakai ulang, jadi file yang diganti pemilik otomatis diunduh lagi.
import { slug } from './api.js';
const NAMA = `lagu-acara-file-${slug}`, KEADAAN = `vinyl-simpanan-${slug}`;
const alamat = (k) => `/__lagu/${encodeURIComponent(k)}`;
const buka = () => ('caches' in globalThis ? caches.open(NAMA) : Promise.reject(new Error('Perangkat ini tidak bisa menyimpan lagu.')));

export const blob = async (k) => { try { return await (await (await buka()).match(alamat(k)))?.blob() ?? null; } catch { return null; } };
export const daftar = async () => { try { return new Set((await (await buka()).keys()).map((r) => decodeURIComponent(new URL(r.url).pathname.slice(8)))); } catch { return new Set(); } };
export async function simpan(k, ambilUrl) {
  const c = await buka(), a = alamat(k);
  if (await c.match(a)) return;
  const r = await fetch(await ambilUrl(), { signal: AbortSignal.timeout?.(180e3) });
  if (!r.ok) throw new Error(`Galat ${r.status}`);
  const b = await r.blob(); // ditunggu utuh dulu: unduhan yang terputus tidak pernah tercatat sebagai siap
  await c.put(a, new Response(b, { headers: { 'Content-Type': b.type || 'application/octet-stream' } }));
}
export async function rapikan(dipakai) { try { const c = await buka(), s = new Set(dipakai); for (const k of await daftar()) if (!s.has(k)) await c.delete(alamat(k)); } catch {} }
export const simpanKeadaan = (p) => { try { localStorage.setItem(KEADAAN, JSON.stringify({ ...bacaKeadaan(), ...p })); } catch {} };
export const bacaKeadaan = () => { try { return JSON.parse(localStorage.getItem(KEADAAN)) || {}; } catch { return {}; } };
export async function hapusSemua() { try { localStorage.removeItem(KEADAAN); await caches.delete(NAMA); } catch {} }
