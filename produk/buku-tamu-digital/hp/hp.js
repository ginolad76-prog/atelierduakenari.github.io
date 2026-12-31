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
  const kuat = (t) => { try { const k = JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); return k.aal === 'aal2' || (k.amr || []).some((a) => a.method === 'oauth'); } catch { return false; } }; // sudah memasukkan kode 6 angka di dasbor
  if (sesi && !kuat(sesi.access_token)) sesi = null;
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
    // pratinjau: HP kedua datang di muat ulang kedua, supaya nyala kartu baru terlihat
    if (fn === 'gb_hp_list') { if (++contoh.n === 2) D.hp.unshift({ id: 'c3', nama: 'Sari Kusuma', pos: 'A', status: 'menunggu', dibuat: new Date().toISOString() }); return D; }
    if (fn === 'gb_hp_atur') { D.hp.find((h) => h.id === a.p_id).status = a.p_status; D.log.unshift({ at: new Date().toISOString(), nama: null, aksi: a.p_status === 'disetujui' ? 'setujui' : 'cabut' }); }
    return null;
  };
  contoh.n = 0;

  // belum bisa dipakai: layar gagal bersama, bukan halaman kosong tanpa gaya (tema acara belum tentu termuat)
  const tutup = (judul, ket) => { $('.hp-wrap').hidden = true; $('#failed').hidden = false; window.DK_GAGAL($('#failed'), { taman: true, judul, ket, ke: [['Buka dasbor pemilik', '../../pemilik/']] }); };
  if (!slug) return tutup('Halaman kru belum lengkap', 'Buka lagi halaman ini dari acaranya di dasbor pemilik.');
  if (!sesi && !demo) { tutup('Masuk dulu', 'Sesudah masuk, halaman HP kru ini terbuka lagi sendiri.'); return window.DK_GOOGLE?.pasang($('#failed a')); }

  // waktu ramah: "baru saja", "5 menit lalu"; lebih dari 6 jam pakai tanggal & jam
  const lalu2 = (t) => { if (!t) return '–'; const m = Math.round((Date.now() - new Date(t)) / 60000);
    return m < 1 ? 'baru saja' : m < 60 ? `${m} menit lalu` : m < 360 ? `${Math.floor(m / 60)} jam lalu` : jam(t); };
  const awal = (n) => esc((String(n || '?').trim()[0] || '?').toUpperCase());
  const dilihat = new Set(); let pertama = true;   // kartu menunggu yang baru datang menyala sekali, bukan tiap muat ulang
  function kartu(h) {
    const el = document.createElement('div'); el.className = `hp-kartu ${h.status}`;
    const aktif = h.status === 'disetujui' && h.terakhir && Date.now() - new Date(h.terakhir) < 10 * 60000;
    const ket = h.status === 'menunggu' ? `Minta izin ${lalu2(h.dibuat)}`
      : h.status === 'disetujui' ? (h.terakhir ? `${aktif ? '<span class="hp-titik" aria-hidden="true"></span>' : ''}Terakhir mencatat ${lalu2(h.terakhir)}` : `Disetujui · daftar ${lalu2(h.dibuat)}`)
      : `Daftar ${jam(h.dibuat)}`;
    el.innerHTML = `<span class="hp-inisial" aria-hidden="true">${awal(h.nama)}</span>
      <div class="hp-isi"><div class="hp-baris"><span class="hp-nama">${esc(h.nama)}</span>${h.pos ? `<span class="hp-pos">Pos ${esc(h.pos)}</span>` : ''}</div>
      <p class="hp-waktu">${ket}</p></div>
      <div class="hp-aksi">${h.status === 'menunggu' ? '<button type="button" class="btn btn-primary" data-s="disetujui">Setujui</button><button type="button" class="btn" data-s="dicabut">Tolak</button>'
        : h.status === 'disetujui' ? '<button type="button" class="btn" data-s="dicabut">Cabut akses</button>' : '<button type="button" class="btn" data-s="disetujui">Izinkan lagi</button>'}</div>`;
    if (h.status === 'menunggu' && !dilihat.has(h.id)) { dilihat.add(h.id); if (!pertama) el.classList.add('baru'); }
    el.querySelectorAll('[data-s]').forEach((b) => { b.onclick = async () => {
      b.disabled = true;
      try { await (demo ? contoh : rpc)('gb_hp_atur', { p_id: h.id, p_status: b.dataset.s }); await muat(); }
      catch { status('Belum tersimpan. Coba lagi.'); b.disabled = false; }
    }; });
    return el;
  }
  const cerita = document.querySelector('#j-hp .bt-cerita').cloneNode(true);   // satu simpul dipindah-pindah: gambar tidak berkedip tiap 5 detik
  const KOSONG = { menunggu: 'Belum ada yang minta izin.',
    disetujui: 'Belum ada.', dicabut: 'Belum ada.' };
  async function muat() {
    try {
      const d = await (demo ? contoh : rpc)('gb_hp_list', { p_slug: slug });
      const grup = { menunggu: $('#tunggu'), disetujui: $('#aktif'), dicabut: $('#cabut') };
      Object.values(grup).forEach((g) => { g.innerHTML = ''; });
      for (const h of d.hp) grup[h.status].append(kartu(h));
      pertama = false;
      for (const [s, g] of Object.entries(grup)) if (!g.children.length) g.innerHTML = `<p class="hp-kosong">${KOSONG[s]}</p>`; if (!grup.menunggu.querySelector('.hp-kartu')) grup.menunggu.append(cerita);
      const hit = (s) => d.hp.filter((h) => h.status === s).length;
      $('#n-tunggu').textContent = hit('menunggu'); $('#n-aktif').textContent = hit('disetujui'); $('#n-cabut').textContent = hit('dicabut');
      $('#ringkas').classList.toggle('ada-tunggu', hit('menunggu') > 0);
      $('#log').innerHTML = d.log.slice(0, 60).map((l) => `<li><time>${lalu2(l.at)}</time><span><b>${esc(l.nama || 'Pemilik')}</b> ${esc(AKSI[l.aksi] || l.aksi)}</span></li>`).join('') || '<li class="hp-kosong">Belum ada.</li>';
      const n = hit('menunggu');
      status(n ? `${n} HP menunggu persetujuan kalian.` : 'Semua HP sudah diatur. Halaman ini diperbarui sendiri.');
      document.title = `${n ? `(${n}) ` : ''}HP kru · Buku Tamu`;
    } catch (x) { status(/tidak ditemukan/.test(x.message) ? 'Acara ini bukan milik akun yang sedang masuk.' : 'Belum bisa memuat. Periksa sinyal.'); }
  }
  muat(); setInterval(muat, 5000);
  // hapus otomatis: data meja yang lewat batas simpan, lalu foto hadiahnya di R2
  if (!demo) rpc('gb_bersihkan').then(async () => fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST',
    headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'bersihkan' }) })).catch(() => {});
})();
