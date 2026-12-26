// Supabase Edge Function r2-sign (BERSAMA semua produk Dua Kenari).
// Membuat presigned URL Cloudflare R2 yang berlaku beberapa menit. Kunci R2 hanya ada di secrets fungsi ini.
// Deploy: supabase functions deploy r2-sign --no-verify-jwt   (perangkat acara tidak login; keamanan = kode perangkat/moderasi)
// Secrets: supabase secrets set R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=dua-kenari-media
//          R2_PUBLIC_BUCKET=dua-kenari-undangan R2_PUBLIC_URL=https://pub-....r2.dev   (isi undangan; tanpa ini dasbor tetap memakai Supabase Storage)
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { CHANNEL_TYPES, KUNCI_HAPUS_BT, gantiAlamat, kunciChannel, validateChannel, kunciKoi, kunciPribadi, kunciUndangan, objectKey, presign, PRIBADI_TYPES, sudahKode, TYPES, validate, validateDaftar, validateKoi, validateOwner, validatePribadi, validateUndangan, viewerCall } from './inti.ts';

const env = (k: string) => Deno.env.get(k) ?? '';
const aws = new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' });
const cfg = { account: env('R2_ACCOUNT_ID'), bucket: env('R2_BUCKET') || 'dua-kenari-media' };
const pub = { account: env('R2_ACCOUNT_ID'), bucket: env('R2_PUBLIC_BUCKET'), url: env('R2_PUBLIC_URL').replace(/\/+$/, '') };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Fungsi SQL dipanggil dengan service role (device_event & gb_event_by_key tidak terbuka untuk tamu).
// New projects may only inject the new secret keys (SUPABASE_SECRET_KEYS, JSON); those go in apikey alone, not as a Bearer JWT.
const LEGACY = env('SUPABASE_SERVICE_ROLE_KEY');
const SECRET = (() => { try { return String(Object.values(JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}'))[0] ?? ''); } catch { return ''; } })();
const AUTH: Record<string, string> = LEGACY ? { apikey: LEGACY, Authorization: `Bearer ${LEGACY}` } : { apikey: SECRET };
// Sejak Des 2026 data Kenari ada di schema "kenari" project bersama "Usaha Koi & Kenari"; tanpa header ini PostgREST membaca schema Koi.
const SKEMA = { 'Accept-Profile': 'kenari', 'Content-Profile': 'kenari' };
async function rpc(fn: string, args: unknown) {
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { ...AUTH, ...SKEMA, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error('DB');
  return r.json();
}
const rest = (path: string, init: RequestInit = {}) => fetch(`${env('SUPABASE_URL')}${path}`, { ...init, headers: { ...AUTH, ...(path.startsWith('/rest/v1/') ? SKEMA : {}), 'Content-Type': 'application/json', ...(init.headers || {}) } });

// Hapus otomatis: foto hadiah buku tamu yang datanya sudah dihapus (batas simpan klien). Token login pemilik yang memutuskan:
// SQL gb_hapus_r2_ambil hanya mengembalikan antrean acara miliknya.
async function bersihkan(req: Request) {
  const h = { apikey: req.headers.get('apikey') || '', Authorization: req.headers.get('authorization') || '', ...SKEMA, 'Content-Type': 'application/json' };
  const ambil = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/gb_hapus_r2_ambil`, { method: 'POST', headers: h, body: '{}' });
  if (!ambil.ok) return json({ error: 'LOGIN' }, 401);
  const keys = ((await ambil.json()) || []).filter((k: unknown) => typeof k === 'string' && KUNCI_HAPUS_BT.test(k));
  const dasar = `https://${cfg.account}.r2.cloudflarestorage.com/${cfg.bucket}`, ok: string[] = [];
  for (const k of keys) { const r = await aws.fetch(`${dasar}/${k}`, { method: 'DELETE' }); if (r.ok || r.status === 404) ok.push(k); }
  if (ok.length) await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/gb_hapus_r2_selesai`, { method: 'POST', headers: h, body: JSON.stringify({ p_keys: ok }) });
  return json({ dihapus: ok.length });
}

// Akun yang memanggil, dari token loginnya: diperiksa Supabase Auth dulu, lalu wajib sudah memasukkan kode 6 angka (aal2)
// atau diakui database sebagai sesi pemilik (masuk lewat Google). Selain itu null.
async function akunMasuk(req: Request) {
  const izin = req.headers.get('authorization') || '';
  const who = await fetch(`${env('SUPABASE_URL')}/auth/v1/user`, { headers: { apikey: req.headers.get('apikey') || '', Authorization: izin } });
  if (!who.ok) return null;
  if (!sudahKode(izin)) {
    const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/is_pemilik`, { method: 'POST', headers: { apikey: req.headers.get('apikey') || '', Authorization: izin, ...SKEMA, 'Content-Type': 'application/json' }, body: '{}' });
    if (!r.ok || (await r.json()) !== true) return null;
  }
  const { id } = await who.json();
  return /^[0-9a-f-]{36}$/.test(id || '') ? id as string : null;
}

// Owner dashboard: the caller's login token decides; only files of an event that user owns are signed.
async function ownerFiles(req: Request, body: unknown) {
  const o = validateOwner(body);
  const id = await akunMasuk(req);
  if (!id) return json({ error: 'LOGIN' }, 401);
  const owned = await (await rest(`/rest/v1/events?slug=eq.${o.slug}&owner=eq.${id}&select=id`)).json();
  if (!Array.isArray(owned) || !owned.length) return json({ error: 'NOT_OWNER' }, 403);
  const urls: Record<string, string> = {};
  for (const f of o.files) urls[f] = await presign(aws, cfg, f, 'GET', 3600);
  return json({ urls });
}

// Owner's personal music shelf: logged-in user who is in the pemilik table, folder pribadi/<their id>/ only.
async function pribadi(req: Request, body: any) {
  const p = validatePribadi(body);
  const id = await akunMasuk(req);
  if (!id) return json({ error: 'LOGIN' }, 401);
  const pem = await (await rest(`/rest/v1/pemilik?user_id=eq.${id}&select=user_id`)).json();
  if (!Array.isArray(pem) || !pem.length) return json({ error: 'NOT_OWNER' }, 403);
  const dasar = `https://${cfg.account}.r2.cloudflarestorage.com/${cfg.bucket}`;
  if (p.op === 'list') {
    const r = await aws.fetch(`${dasar}?list-type=2&max-keys=1000&prefix=${encodeURIComponent(kunciPribadi(id, ''))}`);
    if (!r.ok) return json({ error: 'SERVER' }, 500);
    const xml = await r.text();
    const files = [...xml.matchAll(/<Contents>[\s\S]*?<Key>([^<]+)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>[\s\S]*?<\/Contents>/g)]
      .map((m) => ({ file: m[1].split('/').pop(), size: Number(m[2]) }));
    return json({ files });
  }
  // Folder pribadi lain yang pemiliknya sudah tidak ada sebagai akun (sisa pindahan project). Akun yang masih ada tidak pernah ditampilkan/disalin.
  const daftarKunci = async (prefix: string) => {
    const r = await aws.fetch(`${dasar}?list-type=2&max-keys=1000&prefix=${encodeURIComponent(prefix)}`);
    if (!r.ok) throw new Error('R2');
    return [...(await r.text()).matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
  };
  const akunAda = async (uid: string) => (await fetch(`${env('SUPABASE_URL')}/auth/v1/admin/users/${uid}`, { headers: AUTH })).status !== 404;
  if (p.op === 'lama') {
    const r = await aws.fetch(`${dasar}?list-type=2&max-keys=1000&delimiter=/&prefix=pribadi/`);
    if (!r.ok) return json({ error: 'SERVER' }, 500);
    const folder = [...(await r.text()).matchAll(/<Prefix>pribadi\/([0-9a-f-]{36})\/<\/Prefix>/g)].map((m) => m[1]).filter((u) => u !== id);
    const hasil = [];
    for (const u of folder) {
      if (await akunAda(u)) continue;
      const k = await daftarKunci(kunciPribadi(u, ''));
      hasil.push({ dari: u, lagu: k.filter((x) => /\.(mp3|m4a)$/i.test(x)).length, file: k.length });
    }
    return json({ folder: hasil });
  }
  if (p.op === 'salin-lama') {
    if (p.dari === id || await akunAda(p.dari)) return json({ error: 'NOT_OWNER' }, 403);
    const asal = await daftarKunci(kunciPribadi(p.dari, '')), punya = new Set((await daftarKunci(kunciPribadi(id, ''))).map((k) => k.split('/').pop()));
    const adaLagu = [...punya].some((f) => /\.(mp3|m4a)$/i.test(f as string));
    let disalin = 0;
    for (const k of asal) {
      const f = k.split('/').pop() as string;
      if (punya.has(f) && !(f === 'rak.json' && !adaLagu)) continue; // rak.json lama dipakai bila folder baru belum punya lagu
      const r = await aws.fetch(`${dasar}/${kunciPribadi(id, f)}`, { method: 'PUT', headers: { 'x-amz-copy-source': `/${cfg.bucket}/${k.split('/').map(encodeURIComponent).join('/')}` } });
      if (r.ok) disalin++;
    }
    return json({ disalin, total: asal.length });
  }
  if (p.op === 'put') {
    const file = `${p.name}.${p.ext}`, headers = { 'content-type': PRIBADI_TYPES[p.ext].mime, 'content-length': String(p.size) };
    return json({ file, url: await presign(aws, cfg, kunciPribadi(id, file), 'PUT', 600, headers), headers });
  }
  if (p.op === 'hapus') {
    for (const f of p.files) await aws.fetch(`${dasar}/${kunciPribadi(id, f)}`, { method: 'DELETE' });
    return json({ ok: true });
  }
  const urls: Record<string, string> = {};
  for (const f of p.files) urls[f] = await presign(aws, cfg, kunciPribadi(id, f), 'GET', 6 * 3600);
  return json({ urls });
}

// Invitation photos & music in the public R2 bucket: only the logged-in owner of that event (same rule as the old Storage policy).
async function undangan(req: Request, body: any) {
  const u = validateUndangan(body);
  if (!pub.bucket || !/^https:\/\/[^/]+$/.test(pub.url)) return json({ error: 'BELUM_SIAP' }, 503);
  const id = await akunMasuk(req);
  if (!id) return json({ error: 'LOGIN' }, 401);
  const ev = await (await rest(`/rest/v1/events?slug=eq.${u.slug}&owner=eq.${id}&select=id,config`)).json();
  if (!Array.isArray(ev) || !ev.length) return json({ error: 'NOT_OWNER' }, 403);
  if (u.op === 'put') {
    const key = kunciUndangan(u.slug, `${u.jenis}-${crypto.randomUUID().slice(0, 8)}.${u.ext}`);
    const headers = { 'content-type': TYPES[u.ext].mime, 'content-length': String(u.size) };
    return json({ url: await presign(aws, pub, key, 'PUT', 600, headers), headers, src: `${pub.url}/${key}` });
  }
  // pindah: copy every old file of this event, then point the config at the copies. Old files stay (the owner deletes them later).
  const lama = `${env('SUPABASE_URL')}/storage/v1/object/public/undangan/${u.slug}/`;
  const daftar = await (await rest('/storage/v1/object/list/undangan', { method: 'POST', body: JSON.stringify({ prefix: u.slug, limit: 1000 }) })).json();
  if (!Array.isArray(daftar)) return json({ error: 'SERVER' }, 500);
  let disalin = 0;
  for (const f of daftar.filter((x: any) => x?.id && /^[\w.-]+$/.test(x.name || ''))) {
    const asal = await fetch(lama + f.name);
    if (!asal.ok) return json({ error: 'SALIN', file: f.name, disalin }, 502);
    const isi = await asal.arrayBuffer();
    const r = await aws.fetch(`https://${pub.account}.r2.cloudflarestorage.com/${pub.bucket}/${kunciUndangan(u.slug, f.name)}`,
      { method: 'PUT', body: isi, headers: { 'content-type': asal.headers.get('content-type') || 'application/octet-stream' } });
    if (!r.ok) return json({ error: 'SALIN', file: f.name, disalin }, 502);
    disalin++;
  }
  const g = gantiAlamat(ev[0].config, lama, `${pub.url}/undangan/${u.slug}/`);
  if (g.jumlah) {
    const w = await rest(`/rest/v1/events?id=eq.${ev[0].id}`, { method: 'PATCH', body: JSON.stringify({ config: g.config }) });
    if (!w.ok) return json({ error: 'SERVER', disalin }, 500);
  }
  return json({ disalin, diganti: g.jumlah });
}

// Project bersama Usaha Koi & Kenari: member Kolam Koi juga punya akun di sini, jadi "pemilik pertama daftar sendiri" ditutup.
// Pemilik baru: buat akun di Supabase (Authentication > Add user), lalu tempel SQL dari halaman izin Dasbor Pemilik.
// Dasbor sudah menangani SUDAH_ADA ("Akun pemilik sudah ada... tekan Masuk").
async function firstOwner(_body: unknown) {
  return json({ error: 'SUDAH_ADA' }, 409);
}

// Booth toko Tjap Dua Koi (schema public). Izin diputuskan SQL Koi yang sama dengan aturan Storage lama:
// unggah/lihat dipanggil DENGAN token login kru (auth.uid() di SQL), kenangan/tv dengan kunci server (tamu & TV tidak login).
async function koiRpc(fn: string, args: unknown, req?: Request) {
  const h: Record<string, string> = req
    ? { apikey: req.headers.get('apikey') || '', Authorization: req.headers.get('authorization') || '' }
    : AUTH;
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  if (r.status === 401 || r.status === 403) return null;
  if (!r.ok) throw new Error('DB');
  return r.json();
}
const unduhan = (nama: string, ext: string) => ({ 'response-content-disposition': `attachment; filename="${nama}.${ext}"` });
async function presignGet(key: string, seconds: number, query: Record<string, string> = {}) {
  const url = new URL(`https://${cfg.account}.r2.cloudflarestorage.com/${cfg.bucket}/${key}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  url.searchParams.set('X-Amz-Expires', String(seconds));
  return (await aws.sign(new Request(url, { method: 'GET' }), { aws: { signQuery: true } })).url;
}
async function koi(req: Request, body: unknown) {
  const k = validateKoi(body);
  if (k.op === 'unggah') {
    if ((await koiRpc('booth__r2_unggah_ok', { p_path: k.path }, req)) !== true) return json({ error: 'DITOLAK' }, 403);
    const headers = { 'content-type': k.mime, 'content-length': String(k.size) };
    return json({ url: await presign(aws, cfg, kunciKoi(k.path), 'PUT', 300, headers), headers });
  }
  if (k.op === 'lihat') {
    if ((await koiRpc('booth__r2_lihat_ok', { p_path: k.path }, req)) !== true) return json({ error: 'DITOLAK' }, 403);
    return json({ url: await presignGet(kunciKoi(k.path), 300) });
  }
  if (k.op === 'kenangan') {
    const m = await koiRpc('booth__r2_kenangan', { p_token: k.token });
    if (!m?.photo_path) return json({ error: 'TIDAK_ADA' }, 404);
    const jam = 6 * 3600, out: Record<string, string> = {
      foto: await presignGet(kunciKoi(m.photo_path), jam),
      fotoUnduh: await presignGet(kunciKoi(m.photo_path), jam, unduhan(k.nama, 'jpg')),
    };
    if (m.motion_path) {
      const ext = String(m.motion_path).split('.').pop() as string;
      out.video = await presignGet(kunciKoi(m.motion_path), jam);
      out.videoUnduh = await presignGet(kunciKoi(m.motion_path), jam, unduhan(k.nama, ext));
    }
    return json(out);
  }
  // tv: hanya foto yang memang sedang boleh tampil di TV (izin tamu), diambil ulang dari booth_tv, bukan dari permintaan.
  const tv = await koiRpc('booth_tv', { p_since: null });
  const urls: Record<string, string> = {};
  for (const x of tv?.items ?? []) if (x.photo_sig === 'r2' && k.ids.includes(x.id)) urls[x.id] = await presignGet(kunciKoi(x.photo_path), 6 * 3600);
  return json({ urls });
}

// Channel Koi: unggah dengan token login pemilik Koi; putar dengan kunci server, file dicek satu per satu oleh SQL.
async function channel(req: Request, body: unknown) {
  const c = validateChannel(body);
  if (c.op === 'unggah') {
    if ((await koiRpc('channel_boleh_unggah', {}, req)) !== true) return json({ error: 'DITOLAK' }, 403);
    const key = kunciChannel(c.station, new Date(), crypto.randomUUID(), c.ext);
    const headers = { 'content-type': CHANNEL_TYPES[c.ext].mime, 'content-length': String(c.size) };
    return json({ key, url: await presign(aws, cfg, key, 'PUT', 600, headers), headers });
  }
  if ((await koiRpc('channel_boleh_lihat', { p_station: c.station, p_files: c.files })) !== true) return json({ error: 'DITOLAK' }, 403);
  const urls: Record<string, string> = {};
  for (const f of c.files) urls[f] = await presign(aws, cfg, f, 'GET', 3600);
  return json({ urls });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'METHOD' }, 405);
  let body: any, r;
  try { body = await req.json(); } catch { return json({ error: 'BAD_REQUEST' }, 400); }
  try {
    if (body?.mode === 'pemilik') return await ownerFiles(req, body);
    if (body?.mode === 'bersihkan') return await bersihkan(req);
    if (body?.mode === 'daftar-pemilik') return await firstOwner(body);
    if (body?.mode === 'pribadi') return await pribadi(req, body);
    if (body?.mode === 'undangan') return await undangan(req, body);
    if (body?.mode === 'koi') return await koi(req, body);
    if (body?.mode === 'channel') return await channel(req, body);
  } catch (e) {
    const m = (e as Error).message;
    return /^BAD_/.test(m) ? json({ error: m }, 400) : json({ error: 'SERVER' }, 500);
  }
  try { r = validate(body); } catch (e) { return json({ error: (e as Error).message }, 400); }
  try {
    if (r.mode === 'put') {
      const key = objectKey(r, new Date(), crypto.randomUUID());
      // A guest code gets a one-file "ticket" (Telepon SQL checks the add-on, the guest, and the limits); a device needs its code.
      const ok = r.guest
        ? await rpc('audio_jauh_tiket_baru', { p_slug: r.slug, p_guest_code: r.guest, p_r2_key: key })
        : r.hp ? await rpc('gb_hp_boleh', { p_slug: r.slug, p_kode: r.code, p_hp: r.hp })   // HP usher harus disetujui pemilik
        : await rpc('device_event', { p_slug: r.slug, p_code: r.code, p_produk: r.product });  // kode QR digicam hanya untuk digicam
      if (!ok) return json({ error: 'BAD_CODE' }, 403);
      const headers = { 'content-type': TYPES[r.ext].mime, 'content-length': String(r.size) };
      return json({ key, url: await presign(aws, cfg, key, 'PUT', 300, headers), headers });
    }
    const v = viewerCall(r);
    if (!v || !(await rpc(v.fn, v.args))) return json({ error: 'BAD_CODE' }, 403);
    const urls: Record<string, string> = {};
    for (const f of r.files) urls[f] = await presign(aws, cfg, f, 'GET', 3600);
    return json({ urls });
  } catch {
    return json({ error: 'SERVER' }, 500); // detail error tidak dibocorkan ke perangkat
  }
});
