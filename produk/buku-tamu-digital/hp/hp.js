// HP kru Buku Tamu (pemilik): setujui / tolak / cabut HP usher yang mendaftar lewat QR pos, satu ketuk, bisa dari jauh.
// Alamat: hp/?e=<slug>. Memakai sesi login dasbor pemilik (dk-owner-sesi / dk-owner); data dijaga fungsi SQL (pemilik acara saja).
// Saat dibuka juga menjalankan hapus otomatis (gb_bersihkan + foto hadiah di R2 lewat r2-sign "bersihkan").
(() => {
  const $ = (s) => document.querySelector(s);
  const C = window.UNDANGAN_CONFIG || {};
  const slug = (new URLSearchParams(location.search).get('e') || '').replace(/[^a-z0-9-]/gi, '').toLowerCase();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const jam = (t) => t ? new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Makassar' }) : '–';
  const AKSI = { daftar: 'mendaftar', setujui: 'disetujui', cabut: 'dicabut', cari: 'mencari nama', catat: 'mencatat tamu', hadiah: 'mencatat hadiah', hapus: 'hapus data' };

  let sesi = null;
  try { sesi = JSON.parse(localStorage.getItem('dk-owner-sesi')); } catch {}
  if (!sesi) { try { const t = sessionStorage.getItem('dk-owner'); if (t) sesi = { access_token: t, exp: Date.now() + 3e6 }; } catch {} }
  async function token() {
    if (sesi?.refresh_token && sesi.exp - Date.now() < 60000) {
      const r = await fetch(`${C.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: sesi.refresh_token }) });
      if (r.ok) { const j = await r.json(); sesi = { ...sesi, access_token: j.access_token, refresh_token: j.refresh_token || sesi.refresh_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 }; try { localStorage.setItem('dk-owner-sesi', JSON.stringify(sesi)); } catch {} }
    }
    return sesi?.access_token;
  }
  async function rpc(fn, args = {}) {
    const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', cache: 'no-store',
      headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
    return r.status === 204 ? null : r.json();
  }
  const status = (m) => { $('#status').textContent = m; };
  // tampilan ikut tema acara (huruf & warna klien), sama dengan meja dan rekap; gagal memuat tema tidak menghentikan halaman
  if (window.BT) BT.event().then(() => BT.look(true)).then(() => { $('#names').textContent = BT.names(); }).catch(() => {});
  // mode CONTOH (?demo=1 atau tanpa Supabase): data contoh di browser ini saja, untuk pratinjau
  const demo = !!window.BT && !BT.live;
  const lalu = (m) => new Date(Date.now() - m * 60000).toISOString();
  const D = { hp: [{ id: 'c1', nama: 'Rina', pos: 'A', status: 'menunggu', dibuat: lalu(2) },
    { id: 'c2', nama: 'Dimas Pratama', pos: 'B', status: 'disetujui', dibuat: lalu(40), terakhir: lalu(1) }],
    log: [{ at: lalu(1), nama: 'Dimas Pratama', aksi: 'catat' }, { at: lalu(38), nama: null, aksi: 'setujui' }, { at: lalu(40), nama: 'Dimas Pratama', aksi: 'daftar' }] };
  const contoh = async (fn, a) => {
    if (fn === 'gb_hp_list') return D;
    if (fn === 'gb_hp_atur') { D.hp.find((h) => h.id === a.p_id).status = a.p_status; D.log.unshift({ at: new Date().toISOString(), nama: null, aksi: a.p_status === 'disetujui' ? 'setujui' : 'cabut' }); }
    return null;
  };

  if (!slug) return status('Alamat kurang lengkap. Buka halaman ini dari dasbor pemilik.');
  if (!sesi && !demo) { $('#status').innerHTML = 'Masuk dulu di <a href="../../pemilik/">dasbor pemilik</a>, lalu buka lagi halaman ini.'; return; }

  function kartu(h) {
    const el = document.createElement('div'); el.className = `hp-kartu ${h.status}`;
    el.innerHTML = `<div class="hp-baris">${h.pos ? `<span class="hp-pos">Pos ${esc(h.pos)}</span>` : ''}<span class="hp-nama">${esc(h.nama)}</span></div>
      <p class="hp-waktu">Daftar ${jam(h.dibuat)}${h.terakhir ? ` · terakhir aktif ${jam(h.terakhir)}` : ''}</p>
      <div class="hp-aksi">${h.status === 'menunggu' ? '<button type="button" class="btn btn-primary" data-s="disetujui">Setujui</button><button type="button" class="btn" data-s="dicabut">Tolak</button>'
        : h.status === 'disetujui' ? '<button type="button" class="btn" data-s="dicabut">Cabut akses</button>' : '<button type="button" class="btn" data-s="disetujui">Izinkan lagi</button>'}</div>`;
    el.querySelectorAll('[data-s]').forEach((b) => { b.onclick = async () => {
      b.disabled = true;
      try { await (demo ? contoh : rpc)('gb_hp_atur', { p_id: h.id, p_status: b.dataset.s }); await muat(); }
      catch { status('Belum tersimpan. Coba lagi.'); b.disabled = false; }
    }; });
    return el;
  }
  async function muat() {
    try {
      const d = await (demo ? contoh : rpc)('gb_hp_list', { p_slug: slug });
      const grup = { menunggu: $('#tunggu'), disetujui: $('#aktif'), dicabut: $('#cabut') };
      Object.values(grup).forEach((g) => { g.innerHTML = ''; });
      for (const h of d.hp) grup[h.status].append(kartu(h));
      for (const [s, g] of Object.entries(grup)) if (!g.children.length) g.innerHTML = `<p class="hp-kosong">${s === 'menunggu' ? 'Tidak ada HP yang menunggu.' : 'Belum ada.'}</p>`;
      $('#log').innerHTML = d.log.slice(0, 60).map((l) => `<li>${jam(l.at)} · <b>${esc(l.nama || 'Pemilik')}</b> ${esc(AKSI[l.aksi] || l.aksi)}</li>`).join('') || '<li class="hp-kosong">Belum ada.</li>';
      const n = d.hp.filter((h) => h.status === 'menunggu').length;
      status(n ? `${n} HP menunggu persetujuan.` : 'Semua HP sudah diatur. Halaman ini diperbarui sendiri.');
      document.title = `${n ? `(${n}) ` : ''}HP kru · Buku Tamu`;
    } catch (x) { status(/tidak ditemukan/.test(x.message) ? 'Acara ini bukan milik akun yang sedang masuk.' : 'Belum bisa memuat. Periksa sinyal.'); }
  }
  muat(); setInterval(muat, 5000);
  // hapus otomatis: data meja yang lewat batas simpan, lalu foto hadiahnya di R2
  if (!demo) rpc('gb_bersihkan').then(async () => fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST',
    headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'bersihkan' }) })).catch(() => {});
})();
