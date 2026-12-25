// Logika r2-sign tanpa ketergantungan Deno, supaya bisa dites dengan Node (lihat ../../tes/).
// PUT: perangkat acara (kode perangkat) minta URL unggah sementara. GET: pengantin (kode moderasi) minta URL lihat sementara.

export const PRODUCTS = ['buku-tamu-digital', 'ipadbooth-acara', 'qr-digicam', 'telepon-pesan-suara', 'vinyl-player'] as const;
export const TYPES: Record<string, { mime: string; max: number }> = {
  jpg: { mime: 'image/jpeg', max: 15e6 }, png: { mime: 'image/png', max: 15e6 }, webp: { mime: 'image/webp', max: 15e6 },
  webm: { mime: 'video/webm', max: 200e6 }, mp4: { mime: 'video/mp4', max: 200e6 }, mov: { mime: 'video/quicktime', max: 200e6 },
  m4a: { mime: 'audio/mp4', max: 30e6 }, mp3: { mime: 'audio/mpeg', max: 30e6 }, ogg: { mime: 'audio/ogg', max: 30e6 },
  weba: { mime: 'audio/webm', max: 30e6 },
};

// GET checkers per product (SQL functions, service_role only). `files: true` means the checker also receives the
// requested file list, so a guest's token can only open its own files, not other guests' files in the same event.
export const VIEWERS: Record<string, { fn: string; files?: boolean }> = {
  'buku-tamu-digital': { fn: 'gb_event_by_key' },
  'telepon-pesan-suara': { fn: 'audio_boleh_lihat', files: true },
  'ipadbooth-acara': { fn: 'booth_boleh_lihat', files: true },
  'qr-digicam': { fn: 'digicam_boleh_lihat', files: true },
  'vinyl-player': { fn: 'vinyl_boleh_lihat', files: true },  // kunci dengar tamu atau kode perangkat pemutar
};
export function viewerCall(r: GetReq): { fn: string; args: Record<string, unknown> } | null {
  const v = VIEWERS[r.product];
  if (!v) return null;
  return { fn: v.fn, args: v.files ? { p_slug: r.slug, p_key: r.key, p_files: r.files } : { p_slug: r.slug, p_key: r.key } };
}
const SLUG = /^[a-z0-9-]{3,60}$/;

// code = event device code; guest = invitation guest code (only for a remote voice message, Telepon 'pesan-jauh').
// hp = kunci HP usher (QR pos Buku Tamu): unggah foto hadiah hanya dari HP yang disetujui pemilik (SQL gb_hp_boleh).
export type PutReq = { mode: 'put'; slug: string; code?: string; guest?: string; hp?: string; product: string; ext: string; size: number };
export type GetReq = { mode: 'get'; slug: string; key: string; product: string; files: string[] };

export function validate(b: any): PutReq | GetReq {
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
export type OwnerReq = { mode: 'pemilik'; slug: string; files: string[] };
export function validateOwner(b: any): OwnerReq {
  if (!b || !SLUG.test(b.slug || '')) throw new Error('BAD_SLUG');
  const files = Array.isArray(b.files) ? b.files.slice(0, 200) : [];
  const prefix = `events/${b.slug}/`;
  if (!files.length || files.some((f: unknown) => typeof f !== 'string' || !f.startsWith(prefix) || f.includes('..') || !/^[a-z0-9/._-]+$/.test(f))) throw new Error('BAD_FILES');
  return { mode: 'pemilik', slug: b.slug, files };
}

// Owner's personal music shelf (vinyl-player/pribadi): R2 folder pribadi/<owner user id>/, owner login only, never public.
// File name = base64url of the display name ("Artis - Judul") + extension, so the key stays URL-safe.
// rak.json = the shelf's own grouping (genre per song, named shelves), so phone and laptop show the same groups.
export const PRIBADI_TYPES: Record<string, { mime: string; max: number }> = {
  mp3: TYPES.mp3, m4a: TYPES.m4a, jpg: TYPES.jpg, png: TYPES.png, webp: TYPES.webp, json: { mime: 'application/json', max: 5e5 },
};
export const PRIBADI_EXT = Object.keys(PRIBADI_TYPES);
export type PribadiReq = { op: 'list' } | { op: 'lama' } | { op: 'salin-lama'; dari: string } | { op: 'put'; name: string; ext: string; size: number } | { op: 'get' | 'hapus'; files: string[] };
export function validatePribadi(b: any): PribadiReq {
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
export const kunciPribadi = (uid: string, file: string) => `pribadi/${uid}/${file}`;

// Invitation photos and music: a SEPARATE public R2 bucket (guests and WhatsApp previews open the files without a login),
// folder undangan/<slug>/. Only the logged-in owner of the event uploads (checked in index.ts).
// op 'pindah' copies that event's old files from the Supabase Storage bucket "undangan" and rewrites events.config.
export const UNDANGAN_EXT = ['jpg', 'png', 'webp', 'mp3', 'm4a'];
export type UndanganReq = { op: 'put'; slug: string; jenis: 'foto' | 'musik'; ext: string; size: number } | { op: 'pindah'; slug: string };
export function validateUndangan(b: any): UndanganReq {
  if (!b || !SLUG.test(b.slug || '')) throw new Error('BAD_SLUG');
  if (b.op === 'pindah') return { op: 'pindah', slug: b.slug };
  if (b.op !== 'put') throw new Error('BAD_MODE');
  if (b.jenis !== 'foto' && b.jenis !== 'musik') throw new Error('BAD_TYPE');
  const ext = String(b.ext || '').toLowerCase();
  if (!UNDANGAN_EXT.includes(ext) || (b.jenis === 'foto') !== TYPES[ext].mime.startsWith('image/')) throw new Error('BAD_TYPE');
  if (!Number.isInteger(b.size) || b.size <= 0 || b.size > TYPES[ext].max) throw new Error('BAD_SIZE');
  return { op: 'put', slug: b.slug, jenis: b.jenis, ext, size: b.size };
}
export const kunciUndangan = (slug: string, file: string) => `undangan/${slug}/${file}`;
// Booth toko Tjap Dua Koi: foto & video di folder koi-booth/<uid kru>/<sesi>/ (tabel booth_* schema public).
// Izin selalu diputuskan SQL Koi (booth__r2_unggah_ok / booth__r2_lihat_ok / booth__r2_kenangan / booth_tv), di sini hanya bentuk data.
export const KOI_TYPES: Record<string, { mime: string; max: number; file: string }> = {
  jpg: { mime: 'image/jpeg', max: 10485760, file: 'photo.jpg' },
  mp4: { mime: 'video/mp4', max: 41943040, file: 'motion.mp4' },
  webm: { mime: 'video/webm', max: 41943040, file: 'motion.webm' },
};
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KOI_PATH = new RegExp(`^${UUID}/${UUID}/(photo\\.jpg|motion\\.mp4|motion\\.webm)$`);
export type KoiReq = { op: 'unggah'; path: string; mime: string; size: number } | { op: 'lihat'; path: string }
  | { op: 'kenangan'; token: string; nama: string } | { op: 'tv'; ids: string[] };
export function validateKoi(b: any): KoiReq {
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
export const kunciKoi = (path: string) => `koi-booth/${path}`;

// Channel Koi (website Koi, schema public): folder channel/<station>/<tanggal>/<id>.<ext>, TERPISAH dari events/ (pagar Kenari).
// unggah = pemilik Koi yang login (SQL channel_boleh_unggah); putar = siapa saja, tapi hanya file lagu channel yang tampil (channel_boleh_lihat).
export const CHANNEL_TYPES: Record<string, { mime: string; max: number }> = { mp3: TYPES.mp3, m4a: TYPES.m4a, webp: TYPES.webp, jpg: TYPES.jpg };
const STATION = /^[a-z0-9-]{2,30}$/;
export type ChannelReq = { op: 'unggah'; station: string; ext: string; size: number } | { op: 'putar'; station: string; files: string[] };
export function validateChannel(b: any): ChannelReq {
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
export function kunciChannel(station: string, now: Date, id: string, ext: string): string {
  const day = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 10); // tanggal WITA
  return `channel/${station}/${day}/${id}.${ext}`;
}

// Rewrites every file address of one event inside its config (photos, gallery, music, theme pictures) to the new base.
export function gantiAlamat(config: unknown, lama: string, baru: string): { config: unknown; jumlah: number } {
  const s = JSON.stringify(config ?? {}), jumlah = s.split(lama).length - 1;
  return { config: jumlah ? JSON.parse(s.split(lama).join(baru)) : config, jumlah };
}

// First owner sign-up without e-mail (only while no owner exists; checked in index.ts).
export function validateDaftar(b: any): { email: string; password: string } {
  const email = String(b?.email || '').trim().toLowerCase();
  const password = String(b?.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 120) throw new Error('BAD_EMAIL');
  if (password.length < 8 || password.length > 72) throw new Error('BAD_PASSWORD');
  return { email, password };
}

// KONVENSI: events/<slug>/<produk>/<tahun-bulan-tanggal>/<id>.<ext>
// Foto hadiah buku tamu yang boleh dihapus mode "bersihkan" (antrean gb_hapus_r2 milik pemilik yang login).
export const KUNCI_HAPUS_BT = /^events\/[a-z0-9-]+\/buku-tamu-digital\/[0-9-]+\/[a-z0-9-]+\.(jpg|png|webp)$/;
export function objectKey(r: PutReq, now: Date, id: string): string {
  const day = new Date(now.getTime() + 8 * 3600e3).toISOString().slice(0, 10); // tanggal WITA
  return `events/${r.slug}/${r.product}/${day}/${id}.${r.ext}`;
}

type Signer = { sign: (req: Request, opts: any) => Promise<Request> };
export async function presign(aws: Signer, cfg: { account: string; bucket: string }, key: string, method: 'PUT' | 'GET', seconds: number, headers: Record<string, string> = {}) {
  const url = new URL(`https://${cfg.account}.r2.cloudflarestorage.com/${cfg.bucket}/${key}`);
  url.searchParams.set('X-Amz-Expires', String(seconds));
  // allHeaders: content-type & content-length ikut ditandatangani, jadi ukuran/tipe tidak bisa dipalsukan saat PUT.
  const signed = await aws.sign(new Request(url, { method, headers }), { aws: { signQuery: true, allHeaders: true } });
  return signed.url;
}

// Token login pemilik yang sudah lewat kode 6 angka. Keasliannya diperiksa Supabase Auth lebih dulu; di sini hanya membaca isinya.
export function sudahKode(authorization: string): boolean {
  try { return JSON.parse(atob(authorization.replace(/^Bearer\s+/i, '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal === 'aal2'; } catch { return false; }
}
