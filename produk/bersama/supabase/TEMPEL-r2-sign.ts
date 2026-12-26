// TEMPEL KE SUPABASE: Edge Functions > r2-sign > index.ts, ganti semua isinya, lalu Deploy (Verify JWT mati).
// File ini dibuat otomatis dari functions/r2-sign/inti.ts + index.ts. Jangan diedit di sini.
// Supabase Edge Function r2-sign (BERSAMA semua produk Dua Kenari).
// Membuat presigned URL Cloudflare R2 yang berlaku beberapa menit. Kunci R2 hanya ada di secrets fungsi ini.
// Deploy: supabase functions deploy r2-sign --no-verify-jwt   (perangkat acara tidak login; keamanan = kode perangkat/moderasi)
// Secrets: supabase secrets set R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=dua-kenari-media
//          R2_PUBLIC_BUCKET=dua-kenari-undangan R2_PUBLIC_URL=https://pub-....r2.dev   (isi undangan; tanpa ini dasbor tetap memakai Supabase Storage)
import { AwsClient } from 'npm:aws4fetch@1.0.20';

// Logika r2-sign tanpa ketergantungan Deno, supaya bisa dites dengan Node (lihat ../../tes/).
// PUT: perangkat acara (kode perangkat) minta URL unggah sementara. GET: pengantin (kode moderasi) minta URL lihat sementara.

const PRODUCTS = ['buku-tamu-digital', 'ipadbooth-acara', 'qr-digicam', 'telepon-pesan-suara', 'vinyl-player'] as const;
const TYPES: Record<string, { mime: string; max: number }> = {
  jpg: { mime: 'image/jpeg', max: 15e6 }, png: { mime: 'image/png', max: 15e6 }, webp: { mime: 'image/webp', max: 15e6 },
  webm: { mime: 'video/webm', max: 200e6 }, mp4: { mime: 'video/mp4', max: 200e6 }, mov: { mime: 'video/quicktime', max: 200e6 },
  m4a: { mime: 'audio/mp4', max: 30e6 }, mp3: { mime: 'audio/mpeg', max: 30e6 }, ogg: { mime: 'audio/ogg', max: 30e6 },
  weba: { mime: 'audio/webm', max: 30e6 },
};

// GET checkers per product (SQL functions, service_role only). `files: true` means the checker also receives the
// requested file list, so a guest's token can only open its own files, not other guests' files in the same event.
const VIEWERS: Record<string, { fn: string; files?: boolean }> = {
  'buku-tamu-digital': { fn: 'gb_event_by_key' },
  'telepon-pesan-suara': { fn: 'audio_boleh_lihat', files: true },
  'ipadbooth-acara': { fn: 'booth_boleh_lihat', files: true },
  'qr-digicam': { fn: 'digicam_boleh_lihat', files: true },
  'vinyl-player': { fn: 'vinyl_boleh_lihat', files: true },  // kunci dengar tamu atau kode perangkat pemutar
};
function viewerCall(r: GetReq): { fn: string; args: Record<string, unknown> } | null {
  const v = VIEWERS[r.product];
  if (!v) return null;
  return { fn: v.fn, args: v.files ? { p_slug: r.slug, p_key: r.key, p_files: r.files } : { p_slug: r.slug, p_key: r.key } };
}
const SLUG = /^[a-z0-9-]{3,60}$/;

// code = event device code; guest = invitation guest code (only for a remote voice message, Telepon 'pesan-jauh').
// hp = kunci HP usher (QR pos Buku Tamu): unggah foto hadiah hanya dari HP yang disetujui pemilik (SQL gb_hp_boleh).
type PutReq = { mode: 'put'; slug: string; code?: string; guest?: string; hp?: string; product: string; ext: string; size: number };
type GetReq = { mode: 'get'; slug: string; key: string; product: string; files: string[] };

function validate(b: any): PutReq | GetReq {
  if (!b || typeof b !== 'object') throw new Error('BAD_REQUEST');
  if (!SLUG.test(b.slug || '')) throw new Error('BAD_SLUG');
  if (!PRODUCTS.includes(b.product)) throw new Error('BAD_PRODUCT');
  if (b.mode === 'put') {
    const t = TYPES[String(b.ext || '').toLowerCase()];
    if (!t) throw new Error('BAD_TYPE');
    if (!Number.isInteger(b.size) || b.size <= 0 || b.size > t.max) throw new Error('BAD_SIZE');
    const ext = b.ext.toLowerCase();
    if (b.guest !== undefined) { // remote voice message from the invitation: narrower than a device upload
      if (b.product !== 'telepon-pesan-suara' || !['weba', 'm4a'].includes(ext)) throw new Error('BAD_TYPE');
      if (b.size > 10e6) throw new Error('BAD_SIZE');
      if (typeof b.guest !== 'string' || !/^[a-z0-9]{3,16}$/.test(b.guest)) throw new Error('BAD_CODE');
      return { mode: 'put', slug: b.slug, guest: b.guest, product: b.product, ext, size: b.size };
    }
    if (typeof b.code !== 'string' || b.code.length < 6 || b.code.length > 40) throw new Error('BAD_CODE');
    if (b.hp !== undefined) { // HP usher dari QR pos: hanya foto hadiah buku tamu
      if (b.product !== 'buku-tamu-digital' || !['jpg', 'png', 'webp'].includes(ext)) throw new Error('BAD_TYPE');
      if (typeof b.hp !== 'string' || !/^[a-f0-9]{32}$/.test(b.hp)) throw new Error('BAD_CODE');
      return { mode: 'put', slug: b.slug, code: b.code, hp: b.hp, product: b.product, ext, size: b.size };
    }
    return { mode: 'put', slug: b.slug, code: b.code, product: b.product, ext, size: b.size };
  }
  if (b.mode === 'get') {
    const files = Array.isArray(b.files) ? b.files.slice(0, 200) : [];
    // Hanya file acara itu sendiri, di folder produk itu, tanpa "..".
    const prefix = `events/${b.slug}/${b.product}/`;
    if (!files.length || files.some((f: unknown) => typeof f !== 'string' || !f.startsWith(prefix) || f.includes('..') || !/^[a-z0-9/._-]+$/.test(f))) throw new Error('BAD_FILES');
    if (typeof b.key !== 'string' || b.key.length < 6 || b.key.length > 40) throw new Error('BAD_CODE');
    return { mode: 'get', slug: b.slug, key: b.key, product: b.product, files };
  }
  throw new Error('BAD_MODE');
}

// Owner dashboard: any file of one event (all products), checked against the logged-in owner in index.ts.
type OwnerReq = { mode: 'pemilik'; slug: string; files: string[] };
function validateOwner(b: any): OwnerReq {
  if (!b || !SLUG.test(b.slug || '')) throw new Error('BAD_SLUG');
  const files = Array.isArray(b.files) ? b.files.slice(0, 200) : [];
  const prefix = `events/${b.slug}/`;
  if (!files.length || files.some((f: unknown) => typeof f !== 'string' || !f.startsWith(prefix) || f.includes('..') || !/^[a-z0-9/._-]+$/.test(f))) throw new Error('BAD_FILES');
  return { mode: 'pemilik', slug: b.slug, files };
}

// Owner's personal music shelf (vinyl-player/pribadi): R2 folder pribadi/<owner user id>/, owner login only, never public.
// File name = base64url of the display name ("Artis - Judul") + extension, so the key stays URL-safe.
// rak.json = the shelf's own grouping (genre per song, named shelves), so phone and laptop show the same groups.
const PRIBADI_TYPES: Record<string, { mime: string; max: number }> = {
  mp3: TYPES.mp3, m4a: TYPES.m4a, jpg: TYPES.jpg, png: TYPES.png, webp: TYPES.webp, json: { mime: 'application/json', max: 5e5 },
};
const PRIBADI_EXT = Object.keys(PRIBADI_TYPES);
type PribadiReq = { op: 'list' } | { op: 'lama' } | { op: 'salin-lama'; dari: string } | { op: 'put'; name: string; ext: string; size: number } | { op: 'get' | 'hapus'; files: string[] };
function validatePribadi(b: any): PribadiReq {
  const op = b?.op;
  if (op === 'list') return { op };
  // Pindahan project (Des 2026) mengganti id akun: lagu lama tertinggal di pribadi/<id lama>/. 'lama' = cari, 'salin-lama' = salin ke folder sendiri.
  if (op === 'lama') return { op };
  if (op === 'salin-lama') {
    if (typeof b.dari !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(b.dari)) throw new Error('BAD_FILES');
    return { op, dari: b.dari };
  }
  if (op === 'put') {
    const ext = String(b.ext || '').toLowerCase(), t = PRIBADI_TYPES[ext];
    if (!t) throw new Error('BAD_TYPE');
    if (!Number.isInteger(b.size) || b.size <= 0 || b.size > t.max) throw new Error('BAD_SIZE');
    if (typeof b.name !== 'string' || !/^[A-Za-z0-9_-]{1,160}$/.test(b.name)) throw new Error('BAD_NAME');
    return { op, name: b.name, ext, size: b.size };
  }
  if (op === 'get' || op === 'hapus') {
    const files = Array.isArray(b.files) ? b.files.slice(0, 200) : [];
    if (!files.length || files.some((f: unknown) => typeof f !== 'string' || !/^[A-Za-z0-9_-]{1,160}\.(mp3|m4a|jpg|png|webp|json)$/.test(f))) throw new Error('BAD_FILES');
    return { op, files };
  }
  throw new Error('BAD_MODE');
}
// files are bare names; the folder always comes from the verified login, so one owner can never reach another's folder.
const kunciPribadi = (uid: string, file: string) => `pribadi/${uid}/${file}`;

// Invitation photos and music: a SEPARATE public R2 bucket (guests and WhatsApp previews open the files without a login),
// folder undangan/<slug>/. Only the logged-in owner of the event uploads (checked in index.ts).
// op 'pindah' copies that event's old files from the Supabase Storage bucket "undangan" and rewrites events.config.
const UNDANGAN_EXT = ['jpg', 'png', 'webp', 'mp3', 'm4a'];
type UndanganReq = { op: 'put'; slug: string; jenis: 'foto' | 'musik'; ext: string; size: number } | { op: 'pindah'; slug: string };
function validateUndangan(b: any): UndanganReq {
  if (!b || !SLUG.test(b.slug || '')) throw new Error('BAD_SLUG');
  if (b.op === 'pindah') return { op: 'pindah', slug: b.slug };
  if (b.op !== 'put') throw new Error('BAD_MODE');
  if (b.jenis !== 'foto' && b.jenis !== 'musik') throw new Error('BAD_TYPE');
  const ext = String(b.ext || '').toLowerCase();
  if (!UNDANGAN_EXT.includes(ext) || (b.jenis === 'foto') !== TYPES[ext].mime.startsWith('image/')) throw new Error('BAD_TYPE');
  if (!Number.isInteger(b.size) || b.size <= 0 || b.size > TYPES[ext].max) throw new Error('BAD_SIZE');
  return { op: 'put', slug: b.slug, jenis: b.jenis, ext, size: b.size };
}
const kunciUndangan = (slug: string, file: string) => `undangan/${slug}/${file}`;
// Booth toko Tjap Dua Koi: foto & video di folder koi-booth/<uid kru>/<sesi>/ (tabel booth_* schema public).
// Izin selalu diputuskan SQL Koi (booth__r2_unggah_ok / booth__r2_lihat_ok / booth__r2_kenangan / booth_tv), di sini hanya bentuk data.
const KOI_TYPES: Record<string, { mime: string; max: number; file: string }> = {
  jpg: { mime: 'image/jpeg', max: 10485760, file: 'photo.jpg' },
  mp4: { mime: 'video/mp4', max: 41943040, file: 'motion.mp4' },
  webm: { mime: 'video/webm', max: 41943040, file: 'motion.webm' },
};
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KOI_PATH = new RegExp(`^${UUID}/${UUID}/(photo\\.jpg|motion\\.mp4|motion\\.webm)$`);
type KoiReq = { op: 'unggah'; path: string; mime: string; size: number } | { op: 'lihat'; path: string }
  | { op: 'kenangan'; token: string; nama: string } | { op: 'tv'; ids: string[] };
function validateKoi(b: any): KoiReq {
  const op = b?.op;
  const jalur = () => { if (typeof b.path !== 'string' || !KOI_PATH.test(b.path)) throw new Error('BAD_PATH'); return b.path as string; };
  if (op === 'unggah') {
    const path = jalur(), t = KOI_TYPES[path.split('.').pop() as string];
    if (!Number.isInteger(b.size) || b.size <= 0 || b.size > t.max) throw new Error('BAD_SIZE');
    return { op, path, mime: t.mime, size: b.size };
  }
  if (op === 'lihat') return { op, path: jalur() };
  if (op === 'kenangan') {
    if (typeof b.token !== 'string' || !/^[0-9a-f]{32}$/.test(b.token)) throw new Error('BAD_TOKEN');
    const nama = b.nama === undefined ? 'tjap-dua-koi' : b.nama;
    if (typeof nama !== 'string' || !/^[A-Za-z0-9._-]{1,60}$/.test(nama)) throw new Error('BAD_NAME'); // masuk header unduhan
    return { op, token: b.token, nama };
  }
  if (op === 'tv') {
    const ids = Array.isArray(b.ids) ? b.ids.slice(0, 60) : [];
    if (!ids.length || ids.some((x: unknown) => typeof x !== 'string' || !new RegExp(`^${UUID}$`).test(x))) throw new Error('BAD_IDS');
    return { op, ids };
  }
  throw new Error('BAD_MODE');
}
const kunciKoi = (path: string) => `koi-booth/${path}`;

// Channel Koi (website Koi, schema public): folder channel/<station>/<tanggal>/<id>.<ext>, TERPISAH dari events/ (pagar Kenari).
// unggah = pemilik Koi yang login (SQL channel_boleh_unggah); putar = siapa saja, tapi hanya file lagu channel yang tampil (channel_boleh_lihat).
const CHANNEL_TYPES: Record<string, { mime: string; max: number }> = { mp3: TYPES.mp3, m4a: TYPES.m4a, webp: TYPES.webp, jpg: TYPES.jpg };
const STATION = /^[a-z0-9-]{2,30}$/;
type ChannelReq = { op: 'unggah'; station: string; ext: string; size: number } | { op: 'putar'; station: string; files: string[] };
function validateChannel(b: any): ChannelReq {
  const station = b?.station;
  if (typeof station !== 'string' || !STATION.test(station)) throw new Error('BAD_SLUG');
  if (b.op === 'unggah') {
    const ext = String(b.ext || '').toLowerCase(), t = CHANNEL_TYPES[ext];
    if (!t) throw new Error('BAD_TYPE');
    if (!Number.isInteger(b.size) || b.size <= 0 || b.size > t.max) throw new Error('BAD_SIZE');
    return { op: 'unggah', station, ext, size: b.size };
  }
  if (b.op === 'putar') {
    const pola = new RegExp(`^channel/${station}/[0-9]{4}-[0-9]{2}-[0-9]{2}/[0-9a-f-]{36}\\.(mp3|m4a|webp|jpg)$`);
    const files = Array.isArray(b.files) ? b.files.slice(0, 50) : [];
    if (!files.length || files.some((f: unknown) => typeof f !== 'string' || !pola.test(f))) throw new Error('BAD_FILES');
    return { op: 'putar', station, files };
  }
  throw new Error('BAD_MODE');
}
function kunciChannel(station: string, now: Date, id: string, ext: string): string {
  const day = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 10); // tanggal WITA
  return `channel/${station}/${day}/${id}.${ext}`;
}

// Rewrites every file address of one event inside its config (photos, gallery, music, theme pictures) to the new base.
function gantiAlamat(config: unknown, lama: string, baru: string): { config: unknown; jumlah: number } {
  const s = JSON.stringify(config ?? {}), jumlah = s.split(lama).length - 1;
  return { config: jumlah ? JSON.parse(s.split(lama).join(baru)) : config, jumlah };
}

// First owner sign-up without e-mail (only while no owner exists; checked in index.ts).
function validateDaftar(b: any): { email: string; password: string } {
  const email = String(b?.email || '').trim().toLowerCase();
  const password = String(b?.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw new Error('BAD_EMAIL');
  if (password.length < 8 || password.length > 72) throw new Error('BAD_PASSWORD');
  return { email, password };
}

// KONVENSI: events/<slug>/<produk>/<tahun-bulan-tanggal>/<id>.<ext>
// Foto hadiah buku tamu yang boleh dihapus mode "bersihkan" (antrean gb_hapus_r2 milik pemilik yang login).
const KUNCI_HAPUS_BT = /^events\/[a-z0-9-]+\/buku-tamu-digital\/[0-9-]+\/[a-z0-9-]+\.(jpg|png|webp)$/;
function objectKey(r: PutReq, now: Date, id: string): string {
  const day = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 10); // tanggal WITA
  return `events/${r.slug}/${r.product}/${day}/${id}.${r.ext}`;
}

type Signer = { sign: (req: Request, opts: any) => Promise<Request> };
async function presign(aws: Signer, cfg: { account: string; bucket: string }, key: string, method: 'PUT' | 'GET', seconds: number, headers: Record<string, string> = {}) {
  const url = new URL(`https://${cfg.account}.r2.cloudflarestorage.com/${cfg.bucket}/${key}`);
  url.searchParams.set('X-Amz-Expires', String(seconds));
  // allHeaders: content-type & content-length ikut ditandatangani, jadi ukuran/tipe tidak bisa dipalsukan saat PUT.
  const signed = await aws.sign(new Request(url, { method, headers }), { aws: { signQuery: true, allHeaders: true } });
  return signed.url;
}

// Token login pemilik yang sudah lewat kode 6 angka. Keasliannya diperiksa Supabase Auth lebih dulu; di sini hanya membaca isinya.
function sudahKode(authorization: string): boolean {
  try { return JSON.parse(atob(authorization.replace(/^Bearer\s+/i, '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal === 'aal2'; } catch { return false; }
}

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
