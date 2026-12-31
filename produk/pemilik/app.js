// Dasbor pemilik Atelier Dua Kenari: beranda, semua acara (cari, saring), uji coba satu ketukan, pantau hasil, atur acara, kode & link.
// Login email + password; sesi disimpan dan diperpanjang otomatis. Data dijaga RLS: pemilik hanya melihat acaranya.
// Navigasi lewat alamat (#beranda, #acara, #acara/<slug>/pantau ...), jadi tombol kembali HP dan link langsung bekerja.
// Links to other owner pages open in a new tab WITHOUT noopener on purpose: same origin, so sessionStorage 'dk-owner' carries over.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const C = window.UNDANGAN_CONFIG || {};
  const PEMAKAIAN = [['rsvps', 'RSVP'], ['wishes', 'Ucapan'], ['guestbook_entries', 'Buku tamu'], ['booth_photos', 'Foto booth'], ['digicam_photos', 'Foto digicam'], ['audio_messages', 'Pesan suara']];
  // A test event switches every service on at its fullest, so the owner can try everything in one go.
  const PAKET_UJI = {
    'undangan-digital': { pilihan: 'personal' },
    'buku-tamu-digital': { pilihan: 'meja-tamu', tambahan: ['kapsul', 'cetak-buku', 'checkin'] },
    'telepon-pesan-suara': { pilihan: 'gagang', tambahan: ['film-suara', 'foto-penelepon', 'pesan-jauh'] },
    'ipadbooth-acara': { pilihan: 'keliling-stand', jam: 3, tambahan: ['video', 'cetak'] },
    'qr-digicam': { pilihan: 'album-tv' },
    'serah-terima': { pilihan: 'standar' },
  };
  // peran = peran asli akun (dari server); tampilan = menu yang dipakai (pemilik boleh 'lihat sebagai' manajer/admin, satu arah).
  let peran = 'pemilik', tampilan = 'pemilik';
  const STAF_TAB = ['tamu', 'riwayat'];
  const modeStaf = () => tampilan !== 'pemilik';
  let sesi = null, acara = [], preset = {}, paket = {}, sedang = null, ulang = 0, saringStatus = '', saringAsal = '';
  const hitungan = {}; // event id -> usage counts, filled lazily

  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.filter((k) => k !== '' && k != null)); return e; };
  const u = (p) => new URL(`../${p}`, location.href).href;
  const nama = (a) => (a.config?.names || []).filter(Boolean).join(' & ') || a.slug;
  const WITA = 'Asia/Makassar';
  // config.jenis: jenis acara (lihat .claude/skills/atelier-invitation-architect/SKILL.md). Judul bawaan ikut berganti selama belum diubah klien.
  const JUDUL_JENIS = { wedding: 'Undangan Pernikahan', birthday: 'Undangan Ulang Tahun', religious_family: 'Undangan Syukuran', milestone: 'Undangan Perayaan', corporate_community: 'Undangan Acara' };
  const jam = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: WITA });
  const tglWita = (d) => new Date(d).toLocaleDateString('sv-SE', { timeZone: WITA }); // YYYY-MM-DD in WITA
  const hariLagi = (iso) => Math.round((new Date(tglWita(iso)) - new Date(tglWita(Date.now()))) / 86400000);
  const hLabel = (iso) => { if (!iso) return 'tanggal belum diisi'; const h = hariLagi(iso); return h === 0 ? 'Hari ini' : h > 0 ? `H-${h}` : `Lewat ${-h} hari`; };
  const simpanLokal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const bacaLokal = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

  // ---------- session: kept across visits and refreshed before it expires ----------
  const SESI = 'dk-owner-sesi';
  function simpanSesi(j) {
    sesi = { access_token: j.access_token, refresh_token: j.refresh_token || sesi?.refresh_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, email: j.user?.email || sesi?.email || '' };
    simpanLokal(SESI, sesi);
    try { sessionStorage.setItem('dk-owner', sesi.access_token); } catch {} // the Telepon & Serah Terima owner pages read this
  }
  function hapusSesi() { sesi = null; try { localStorage.removeItem(SESI); sessionStorage.removeItem('dk-owner'); } catch {} }
  async function segarkan() {
    if (!sesi?.refresh_token) return false;
    const r = await fetch(`${C.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: sesi.refresh_token }) }).catch(() => null);
    if (!r?.ok) return false;
    simpanSesi(await r.json());
    return true;
  }
  async function token() { if (sesi && sesi.exp - Date.now() < 60000) await segarkan(); return sesi?.access_token; }
  function keluarPaksa() { hapusSesi(); location.hash = ''; location.reload(); }
  async function api(path, opt = {}, coba = true) {
    const r = await fetch(`${C.SUPABASE_URL}${path}`, { ...opt, headers: { ...(path.startsWith('/rest/v1/') ? C.SKEMA : null), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...(opt.headers || {}) } })
      .catch(() => { throw Object.assign(new Error('sinyal putus. Periksa internet, lalu coba lagi.'), { putus: true }); });
    if (r.status >= 500) throw Object.assign(new Error('server sedang sibuk. Coba lagi sebentar lagi.'), { putus: true });
    if (r.status === 401 && coba && await segarkan()) return api(path, opt, false);
    if (r.status === 401) { keluarPaksa(); throw new Error('Sesi habis'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
    return r.status === 204 ? null : r.json();
  }
  async function hitung(tabel, id) {
    const r = await fetch(`${C.SUPABASE_URL}/rest/v1/${tabel}?event_id=eq.${id}&select=event_id`, { method: 'HEAD', headers: { ...C.SKEMA, apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, Prefer: 'count=exact' } });
    return r.ok ? Number((r.headers.get('content-range') || '').split('/')[1]) || 0 : null; // null = table not installed yet
  }
  async function pakai(a) { return (hitungan[a.id] ??= Promise.all(PEMAKAIAN.map(([t]) => hitung(t, a.id)))); }

  // ---------- start ----------
  async function mulai() {
    if (!C.SUPABASE_URL) { $('#status').textContent = 'Supabase belum disambungkan (undangan-digital/config.js kosong).'; return; }
    const h = new URLSearchParams(location.hash.slice(1)); // older e-mail login links put the session in the address
    if (h.get('access_token')) { simpanSesi({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: h.get('expires_in') }); history.replaceState(null, '', location.pathname + '#beranda'); }
    if (window.DK_GOOGLE?.hasil) await dariGoogle(DK_GOOGLE.hasil);
    sesi = bacaLokal(SESI, null);
    if (!sesi) { try { const t = sessionStorage.getItem('dk-owner'); if (t) sesi = { access_token: t, exp: Date.now() + 3600e3 }; } catch {} }
    if (!sesi) return tampil('#v-masuk');
    const faktor = await perluKode();
    if (faktor) return halamanKode(faktor);
    // Not the owner yet? While nobody holds the owner role, the first account to log in takes it (klaim_pemilik_pertama).
    // Peran diperiksa server (peran_saya): pemilik, manajer, admin, atau tidak ada. Staf tidak pernah ikut klaim pemilik.
    // Server tidak menjawab = belum tahu perannya: tampilkan layar putus, JANGAN menyebut akun ini bukan pemilik.
    const tanya = (f, kalauGagal) => api(`/rest/v1/rpc/${f}`, { method: 'POST', body: '{}' }).catch((e) => { if (e.putus) throw e; return kalauGagal; });
    let p = await tanya('peran_saya', undefined);
    if (p !== undefined && p !== null && !['pemilik', 'manajer', 'admin'].includes(p)) p = undefined; // jawaban aneh: pakai jalur lama
    if (p === undefined) p = (await tanya('is_pemilik', false)) ? 'pemilik' : null; // fungsi peran belum terpasang
    if (!p && await tanya('klaim_pemilik_pertama', false)) p = 'pemilik';
    if (!p) return halamanIzin();
    const tuju = window.DK_GOOGLE?.tuju(), t = sesi.access_token; // datang dari halaman kerja lain: antar kembali ke sana
    if (tuju && (kuat(t) || lewatGoogle(t))) return location.replace(tuju);
    peran = p;
    let lihat = null; try { lihat = sessionStorage.getItem('dk-lihat-sebagai'); } catch {}
    aturTampilan(peran === 'pemilik' && ['manajer', 'admin'].includes(lihat) ? lihat : peran);
    if (peran === 'pemilik') await api('/rest/v1/rpc/klaim_acara_contoh', { method: 'POST', body: '{}' }).catch(() => {}); // samples become this owner's
    [preset, paket] = await Promise.all(['../bersama/tema-preset.json', '../bersama/paket.json'].map((x) => fetch(x).then((r) => r.json())));
    const situs = await api('/rest/v1/rpc/sakelar_baca', { method: 'POST', body: '{}' }).catch(() => null); // nama dan harga paket yang diubah di Akun > Website
    for (const p of paket.paket_gabungan) { const i = situs?.isi?.isian || {}, h = i[`${p.id}.harga`]; if (h) [p.harga_min, p.harga_maks] = h; p.nama = i[`${p.id}.nama`] || p.nama; }
    isiPilihan();
    $('#nav').hidden = false;
    await muatAcara();
    if (peran === 'pemilik') api('/rest/v1/rpc/riwayat_bersihkan', { method: 'POST', body: '{}' }).catch(() => {}); // riwayat lewat masa simpan dihapus (tidak menghalangi dasbor)
    addEventListener('hashchange', rute);
    rute();
  }

  // ---------- Kode 6 angka (login 2 langkah). Database memeriksa hal yang sama (uid_masuk), jadi layar ini hanya jalan masuknya. ----------
  const kuat = (t) => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal === 'aal2'; } catch { return false; } };
  async function gotrue(path, method = 'GET', body) {
    const r = await fetch(`${C.SUPABASE_URL}/auth/v1/${path}`, { method, headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
      .catch(() => { throw new Error('belum tersambung. Cek internet, lalu coba lagi.'); });
    const j = await r.json().catch(() => ({}));
    if (r.status === 401 || (r.status === 403 && /session|jwt/i.test(j.error_code || ''))) { keluarPaksa(); throw new Error('Sesi habis'); }
    if (!r.ok) throw Object.assign(new Error(j.msg || `HTTP ${r.status}`), { status: r.status, kode: j.error_code });
    return j;
  }
  // ---------- Google. Sesinya tetap tertulis aal1, jadi server (kk_sesi_catat / kk_peran_saya, schema public) yang memutuskan kuat atau tidak. ----------
  const lewatGoogle = (t) => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).amr.some((a) => (a.method || a) === 'oauth'); } catch { return false; } };
  const umum = (fn) => api(`/rest/v1/rpc/${fn}`, { method: 'POST', body: '{}', headers: { 'Accept-Profile': 'public', 'Content-Profile': 'public' } });
  async function dariGoogle(h) {
    DK_GOOGLE.hasil = null;
    const pesan = $('#pesan-masuk');
    if (h.galat) { pesan.textContent = h.galat; return; }
    const r = await fetch(`${C.SUPABASE_URL}/auth/v1/token?grant_type=id_token`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ provider: 'google', id_token: h.token, nonce: h.nonce }) }).catch(() => null);
    const j = r?.ok ? await r.json().catch(() => ({})) : {};
    if (!j.access_token) { pesan.textContent = 'Masuk dengan Google belum berhasil. Coba lagi, atau pakai password.'; return; }
    simpanSesi(j);
    await umum('kk_sesi_catat').catch(() => {}); // gagal atau belum dikenal = sesi tetap biasa, jadi kode 6 angka diminta
  }
  // null = boleh lanjut; daftar authenticator (kosong = harus memasang dulu) = minta kode
  async function perluKode() {
    const t = await token();
    if (kuat(t)) return null;
    if (lewatGoogle(t) && await umum('kk_peran_saya').then((r) => [].concat(r)[0]?.mfa === true, () => false)) return null;
    const semua = ((await gotrue('user')).factors || []).filter((f) => f.factor_type === 'totp');
    const siap = semua.filter((f) => f.status === 'verified');
    if (siap.length) return siap;
    if (!(await api('/rest/v1/pemilik?select=user_id')).length) return null; // staf tanpa authenticator
    for (const f of semua) await gotrue(`factors/${f.id}`, 'DELETE').catch(() => {}); // pendaftaran lama yang tidak selesai
    return [];
  }
  async function halamanKode(faktor) {
    if (!faktor.length) {
      const f = await gotrue('factors', 'POST', { factor_type: 'totp', friendly_name: `Dasbor Kenari ${new Date().toISOString().slice(0, 16)}` });
      faktor = [f];
      $('#h-kode').textContent = 'Pasang authenticator';
      $('#kode-ket').textContent = 'Akun pemilik dijaga dengan kode dari HP. Dipasang sekali saja.';
      $('#kode-qr').innerHTML = window.DK_QR.svg(f.totp.uri, { dark: '#2A1A1C', light: '#ffffff', label: 'QR untuk aplikasi authenticator' });
      $('#kode-rahasia').textContent = f.totp.secret.replace(/(.{4})(?=.)/g, '$1 ');
      $('#kode-pasang').hidden = false;
    }
    tampil('#v-kode');
    const isian = $('#kode6'), pesan = $('#pesan-kode'), tombol = $('#form-kode button[type=submit]');
    isian.focus();
    $('#form-kode').onsubmit = async (e) => {
      e.preventDefault();
      const code = isian.value.replace(/\D/g, '');
      if (code.length !== 6) { pesan.textContent = 'Kodenya harus 6 angka.'; return; }
      tombol.disabled = true; pesan.textContent = '';
      try {
        let j, galat;
        for (const f of faktor) { // lebih dari satu authenticator: kode dari yang mana pun diterima
          try { j = await gotrue(`factors/${f.id}/verify`, 'POST', { challenge_id: (await gotrue(`factors/${f.id}/challenge`, 'POST', {})).id, code }); break; }
          catch (err) { galat = err; if (err.status !== 422 && err.status !== 400) throw err; }
        }
        if (!j) throw galat;
        simpanSesi(j);
        if (lewatGoogle(j.access_token)) await umum('kk_sesi_catat').catch(() => {}); // sekali kode, akun Google ini terkunci untuk berikutnya
        location.reload(); // sama seperti sesudah password: dasbor dimulai bersih dengan sesi baru
      } catch (err) {
        pesan.textContent = err.status === 429 ? 'Terlalu sering mencoba. Tunggu 1 menit, lalu coba lagi.'
          : err.status === 422 || err.status === 400 ? 'Kode salah atau sudah lewat. Ketik kode terbaru di aplikasi.'
          : `Kode belum terkirim: ${err.message}`;
        isian.value = ''; isian.focus();
      } finally { tombol.disabled = false; }
    };
  }
  $('#kode-keluar').onclick = async () => { await gotrue('logout?scope=local', 'POST').catch(() => {}); keluarPaksa(); };
  async function muatAcara() {
    acara = await api('/rest/v1/events?select=id,slug,style,config,status,created_at&order=created_at.desc');
    // Buku Tamu: hapus otomatis data meja yang lewat batas simpan klien, lalu foto hadiahnya di R2 (tidak menghalangi dasbor)
    api('/rest/v1/rpc/gb_bersihkan', { method: 'POST', body: '{}' }).then(async () => fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'bersihkan' }) })).catch(() => {});
    for (const k of Object.keys(hitungan)) delete hitungan[k];
  }
  const jenis = (a) => a.config?.uji ? 'uji' : a.config?.is_sample ? 'contoh' : 'klien';

  // ---------- views & routing ----------
  const VIEW = ['#v-masuk', '#v-kode', '#v-izin', '#v-beranda', '#v-acara', '#v-uji', '#v-akun', '#v-detail', '#v-calon', '#v-kalender', '#v-produk', '#v-website', '#v-panduan'];
  function tampil(id) {
    for (const v of VIEW) $(v).hidden = v !== id;
    $('#status').hidden = true;
    const menu = { '#v-detail': 'acara', '#v-uji': 'akun', '#v-produk': 'akun', '#v-website': 'akun', '#v-panduan': 'akun' }[id] || id.slice(3); // Uji coba & Produk dibuka dari Akun
    for (const a of $$('#nav a')) a.setAttribute('aria-current', a.dataset.v === menu ? 'page' : 'false');
  }
  async function rute() {
    clearInterval(ulang);
    const [hal, slug, tab] = decodeURIComponent(location.hash.slice(1)).split('/');
    if (!sesi) return tampil('#v-masuk');
    if (hal === 'acara' && slug) {
      const a = acara.find((x) => x.slug === slug);
      if (!a) { location.hash = '#acara'; return; }
      if (modeStaf()) return buka(a, STAF_TAB.includes(tab) ? tab : 'tamu'); // staf: hanya tab yang boleh dibaca
      if (['pantau', 'tamu', 'buku', 'isi', 'atur', 'tema', 'kru', 'uang', 'kuis', 'alat', 'riwayat'].includes(tab)) return buka(a, tab);
      const t = await tabAwal(a);
      if (decodeURIComponent(location.hash.slice(1)) !== `acara/${slug}`) return; // sudah pindah halaman saat menunggu
      history.replaceState(null, '', `#acara/${slug}/${t}`);
      return buka(a, t);
    }
    if (modeStaf() && ['baru', 'uji', 'produk', 'website', 'panduan', 'calon', 'kalender'].includes(hal)) return beranda();
    if (hal === 'baru') return buka(null, 'atur', slug && acara.find((x) => x.slug === slug));
    if (hal === 'acara') return daftarAcara();
    if (hal === 'uji') return halamanUji();
    if (hal === 'akun') return halamanAkun();
    if (hal === 'produk') return halamanProduk();
    if (hal === 'panduan') { tampil('#v-panduan'); return window.DK_PANDUAN?.muat(); }
    if (hal === 'website') { tampil('#v-website'); return window.DK_WEBSITE?.muat(); }
    if (hal === 'calon') { tampil('#v-calon'); return window.DK_CALON?.muat(); }
    if (hal === 'kalender') { tampil('#v-kalender'); return window.DK_AGENDA?.kalender(); }
    return beranda();
  }

  // Tab pertama saat acara dibuka tanpa tab: hari H & sesudahnya Pantau; sebelumnya Uang bila belum lunas, kalau sudah lunas Tamu.
  async function tabAwal(a) {
    if (jenis(a) !== 'klien') return 'pantau';
    if (a.config?.date && hariLagi(a.config.date) <= 0) return 'pantau';
    try {
      const [p] = await api(`/rest/v1/pesanan?event_id=eq.${a.id}&select=status`);
      return !p || ['ditahan', 'terkunci'].includes(p.status) ? 'uang' : 'tamu';
    } catch { return 'tamu'; } // fitur uang belum terpasang
  }

  // ---------- Produk: satu pintu ke semua layanan & alat (sumber: ../bersama/produk.js) ----------
  function halamanProduk() {
    tampil('#v-produk');
    const kini = Date.now() - 864e5;
    const pakai = (id) => acara.filter((a) => jenis(a) === 'klien' && a.config?.paket?.[id] && new Date(a.config?.date || 0).getTime() >= kini);
    const ikon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
    const kelompok = (judul, isi, link) => isi.length ? el('div', { className: 'produk-layar' }, el('h3', { textContent: judul }),
      el('ul', {}, ...isi.map((l) => el('li', {}, link ? el('a', { href: `../${l.path}`, textContent: l.label }) : el('span', { textContent: l.label }))))) : '';
    for (const [wadah, alat] of [['#produk-layanan', false], ['#produk-alat', true]]) {
      $(wadah).replaceChildren(...window.DK_PRODUK.daftar.filter((p) => !!p.alat === alat).map((p) => {
        const dipakai = alat ? [] : pakai(p.id);
        const ket = alat ? '' : dipakai.length ? `Dipakai di ${dipakai.length} acara mendatang` : 'Belum ada acara mendatang';
        return el('li', { className: 'produk', id: `produk-${p.id}` },
          el('div', { className: 'produk-kepala' }, ikon(p.ikon), el('div', {}, el('h2', { textContent: p.nama }), el('p', { className: 'catatan', textContent: p.ringkas }), ket ? el('p', { className: 'produk-pakai', textContent: ket }) : '')),
          kelompok('Pengaturan', p.pemilik, true), p.kru?.length || p.pengantin?.length ? el('details', { className: 'jelas' }, el('summary', { textContent: 'Layar di hari acara' }), kelompok('Layar kru', p.kru, false), kelompok('Layar pengantin', p.pengantin, false)) : '',
          dipakai.length ? el('div', { className: 'produk-layar' }, el('h3', { textContent: 'Acara mendatang' }), el('ul', {}, ...dipakai.slice(0, 3).map((a) => el('li', {}, el('a', { href: `#acara/${a.slug}/alat`, textContent: nama(a) }))))) : '');
      }));
    }
  }

  // ---------- Beranda: today first, then the week, then what needs attention ----------
  function barisAcara(a, ket, tab = '') {
    const li = el('li', {}, el('a', { href: `#acara/${a.slug}${tab ? `/${tab}` : ''}` }, el('b', { textContent: nama(a) }), el('span', { className: 'meta', textContent: ket })));
    li.style.setProperty('--aksen', a.config?.theme?.accent || '#5E1C26');
    return li;
  }
  function isiList(id, items) { $(`#${id}`).replaceChildren(...items); $(`#${id}-kosong`).hidden = items.length > 0; }
  async function beranda() {
    tampil('#v-beranda');
    if (!modeStaf()) { window.DK_UANG?.beranda(); window.DK_CALON?.beranda(); window.DK_AGENDA?.beranda(); }
    window.DK_STAF?.beranda();
    const klien = acara.filter((a) => jenis(a) === 'klien' && a.status !== 'archived');
    const waktu = (a) => a.config?.date ? new Date(a.config.date).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: WITA }) : '';
    $('#sapa').textContent = new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: WITA });
    isiList('hari-ini', klien.filter((a) => a.config?.date && hariLagi(a.config.date) === 0).map((a) => barisAcara(a, `${waktu(a)} WITA · ${a.status === 'live' ? 'live' : 'BELUM LIVE'}`)));
    $('#v-beranda .sorot').hidden = !$('#hari-ini').children.length; // kotak besar hanya saat ada acara hari ini
    isiList('minggu-ini', klien.filter((a) => a.config?.date && hariLagi(a.config.date) > 0 && hariLagi(a.config.date) <= 7)
      .sort((x, y) => new Date(x.config.date) - new Date(y.config.date)).map((a) => barisAcara(a, `${hLabel(a.config.date)} · ${new Date(a.config.date).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: WITA })}`)));
    const tindak = [];
    for (const a of klien) {
      if (!a.config?.date) tindak.push(barisAcara(a, 'Tanggal acara belum diisi', 'atur'));
      else if (a.status === 'draft' && hariLagi(a.config.date) >= 0 && hariLagi(a.config.date) <= 14) tindak.push(barisAcara(a, `${hLabel(a.config.date)} tapi masih draf: belum bisa dibuka tamu`, 'atur'));
      else if (a.status === 'live' && hariLagi(a.config.date) < -1) tindak.push(barisAcara(a, `Acara sudah lewat ${-hariLagi(a.config.date)} hari: arsipkan setelah serah terima`, 'atur'));
    }
    isiList('tindakan', tindak);
    const total = Object.fromEntries(PEMAKAIAN.map(([, n]) => [n, 0]));
    const live = klien.filter((a) => a.status === 'live').length;
    $('#ringkas').replaceChildren(el('span', { textContent: `${klien.length} acara aktif · ${live} live` }));
    const angka = await Promise.all(klien.map(pakai));
    angka.forEach((arr) => PEMAKAIAN.forEach(([, n], j) => { total[n] += arr[j] || 0; }));
    $('#ringkas').append(...Object.entries(total).map(([n, v]) => el('span', { textContent: `${v} ${n.toLowerCase()}` })));
  }

  // ---------- Acara: search, status filter, nearest date first ----------
  function kartuAcara(a) {
    const c = a.config || {};
    const tgl = c.date ? new Date(c.date).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: WITA }) : 'tanggal belum diisi';
    const k = el('a', { className: 'kartu acara', href: `#acara/${a.slug}` },
      el('span', { className: 'baris-lencana' }, el('span', { className: `lencana ${a.status}`, textContent: { draft: 'DRAF', live: 'LIVE', archived: 'ARSIP' }[a.status] || a.status }), el('span', { className: 'lencana h', textContent: hLabel(c.date) })),
      el('h2', { textContent: nama(a) }),
      el('p', { className: 'meta', textContent: `${c.label || ''} · ${tgl} · ${preset[a.style]?.nama || a.style}` }),
      el('div', { className: 'pakai' }, el('span', { textContent: 'Menghitung…' })));
    k.style.setProperty('--aksen', c.theme?.accent || '#5E1C26');
    pakai(a).then((arr) => k.querySelector('.pakai').replaceChildren(...PEMAKAIAN.map(([, n], j) => el('span', {}, el('b', { textContent: arr[j] ?? '–' }), n))));
    return k;
  }
  function daftarAcara() {
    tampil('#v-acara');
    const q = $('#cari').value.trim().toLowerCase();
    const cocok = (a) => !q || [nama(a), a.slug, a.config?.date ? new Date(a.config.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: WITA }) : ''].join(' ').toLowerCase().includes(q);
    const status = (a) => saringStatus ? a.status === saringStatus : a.status !== 'archived';
    const urut = (x, y) => { // upcoming first (nearest), then past (most recent), undated last
      const dx = x.config?.date ? hariLagi(x.config.date) : 1e9, dy = y.config?.date ? hariLagi(y.config.date) : 1e9;
      return (dx < 0) - (dy < 0) || (dx < 0 ? dy - dx : dx - dy);
    };
    const klien = acara.filter((a) => jenis(a) === 'klien' && status(a) && cocok(a)).sort(urut);
    const contoh = acara.filter((a) => jenis(a) === 'contoh' && cocok(a));
    $('#acara').replaceChildren(...klien.map(kartuAcara));
    $('#kosong').hidden = klien.length > 0;
    $('#grup-contoh').hidden = !contoh.length || !!saringStatus;
    $('#contoh-acara').replaceChildren(...(saringStatus ? [] : contoh.map(kartuAcara)));
  }
  $('#cari').addEventListener('input', daftarAcara);
  for (const b of $$('[data-status]')) b.onclick = () => { saringStatus = b.dataset.status; for (const x of $$('[data-status]')) x.setAttribute('aria-pressed', String(x === b)); daftarAcara(); };

  // ---------- Links (fixed + with codes), each with a QR and one WhatsApp message for all ----------
  // Daftar link acara dibuat di ../bersama/produk.js (satu sumber untuk dasbor & menu Produk). Hasil: [label, url, peran].
  const tautan = (a, kode = {}) => window.DK_PRODUK.tautanAcara(a, kode, location.href);
  function daftarTautan(L) {
    return L.map(([n, h]) => {
      const qr = el('button', { type: 'button', className: 'tombol kecil', textContent: 'QR' });
      const kotak = el('div', { className: 'qr', hidden: true });
      qr.onclick = () => {
        if (!kotak.firstChild) kotak.innerHTML = window.DK_QR ? window.QR_HIAS.dari(h, 'Kode QR') : '';
        kotak.hidden = !kotak.hidden; qr.setAttribute('aria-expanded', String(!kotak.hidden));
      };
      qr.setAttribute('aria-expanded', 'false');
      return el('li', {}, el('span', { className: 'nama-link', textContent: n }), el('a', { href: h, textContent: h, target: '_blank' }), qr, kotak);
    });
  }
  const pesanWa = (a, L) => `https://wa.me/?text=${encodeURIComponent(`Link acara ${nama(a)}:\n\n${L.map(([n, h]) => `${n}\n${h}`).join('\n\n')}`)}`;

  // ---------- Uji coba: one tap makes a full test event ----------
  function halamanUji() {
    tampil('#v-uji');
    const uji = acara.filter((a) => jenis(a) === 'uji' && a.status !== 'archived');
    $('#uji-kosong').hidden = uji.length > 0;
    $('#arsip-uji').hidden = !uji.length;
    $('#uji-daftar').replaceChildren(...uji.map((a) => {
      const L = tautan(a, bacaLokal(`dk-uji:${a.slug}`, {}));
      return el('section', { className: 'kartu uji' },
        el('div', { className: 'baris-judul' }, el('h2', { textContent: `Uji ${new Date(a.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: WITA })}` }),
          el('a', { className: 'tombol kecil', href: `#acara/${a.slug}/pantau`, textContent: 'Lihat hasil' })),
        el('a', { className: 'tombol kecil', href: pesanWa(a, L), target: '_blank', rel: 'noopener', textContent: 'Kirim semua link lewat WA' }),
        el('ul', { className: 'link' }, ...daftarTautan(L)));
    }));
  }
  $('#buat-uji').onclick = async () => {
    const b = $('#buat-uji'), st = $('#uji-status'); b.disabled = true; st.textContent = 'Membuat acara uji…';
    try {
      const d = new Date(Date.now() + 7 * 86400e3), hari = tglWita(Date.now()).replaceAll('-', '').slice(2);
      const slug = `uji-${hari}-${Math.random().toString(36).slice(2, 6)}`;
      const t = preset['gebyok-asri'] || {};
      const config = { uji: true, label: 'Acara Uji', names: ['Uji', 'Coba'], date: `${tglWita(d)}T10:00:00+08:00`, timezone: WITA, tz_label: 'WITA', city: 'Samarinda',
        schedule: [{ title: 'Acara uji', start: `${tglWita(d)}T10:00:00+08:00`, place: 'Samarinda' }],
        theme: { bg: t.bg, fg: t.fg, accent: t.accent, card: t.card, font_display: t.font_display, font_body: t.font_body, motif: 'gebyok-asri' }, paket: PAKET_UJI, kredit: true };
      const [a] = await api('/rest/v1/events', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ slug, style: 'gebyok-asri', config, status: 'live' }) });
      st.textContent = 'Membuat kode…';
      const rpc = (fn, args) => api(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) }).catch(() => null);
      const [dev, digidev, digi, gb, suara] = await Promise.all([rpc('device_new', { p_slug: slug, p_label: 'Perangkat uji' }), rpc('device_new', { p_slug: slug, p_label: 'QR meja digicam (uji)', p_produk: 'qr-digicam' }), rpc('digicam_new_key', { p_slug: slug }), rpc('guestbook_new_key', { p_slug: slug }), rpc('audio_new_listen_key', { p_slug: slug })]);
      // One test guest, so personal-link features (RSVP name, QR check-in, remote voice message) can be tried too.
      const tamu = Math.random().toString(36).slice(2, 8);
      await api('/rest/v1/guests', { method: 'POST', body: JSON.stringify({ event_id: a.id, code: tamu, name: 'Tamu Uji' }) }).catch(() => null);
      simpanLokal(`dk-uji:${slug}`, { dev, digidev, digi, gb, suara, tamu });
      if (suara) try { localStorage.setItem(`telepon-kunci:${slug}`, suara); } catch {}
      acara.unshift(a);
      st.textContent = 'Acara uji siap. Buka link di bawah dari HP atau tablet, lalu lihat hasilnya di Pantau.';
      halamanUji();
    } catch (err) { st.textContent = `Gagal membuat acara uji: ${err.message}`; }
    finally { b.disabled = false; }
  };
  $('#arsip-uji').onclick = async () => {
    const uji = acara.filter((a) => jenis(a) === 'uji' && a.status !== 'archived');
    if (!confirm(`Arsipkan ${uji.length} acara uji? Hasilnya tetap tersimpan, hanya disembunyikan dari daftar.`)) return;
    await Promise.all(uji.map((a) => api(`/rest/v1/events?id=eq.${a.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'archived' }) })));
    uji.forEach((a) => { a.status = 'archived'; });
    halamanUji();
  };

  // ---------- Akun ----------
  const NAMA_PERAN = { pemilik: 'Pemilik', manajer: 'Manajer', admin: 'Admin' };
  function halamanAkun() {
    tampil('#v-akun');
    $('#akun-email').textContent = `${sesi?.email || 'akun ini'} (${NAMA_PERAN[peran]})`;
    $('#lihat-sebagai').value = tampilan;
    if (peran === 'pemilik') window.DK_STAF?.akun();
  }
  function aturTampilan(t) {
    tampilan = t; document.body.dataset.peran = t;
    const pratinjau = peran === 'pemilik' && t !== 'pemilik';
    $('#pita-lihat').hidden = !pratinjau;
    if (pratinjau) $('#pita-lihat span').textContent = `Tampilan ${NAMA_PERAN[t].toLowerCase()}: menu disamakan, data tetap milikmu.`;
    try { pratinjau ? sessionStorage.setItem('dk-lihat-sebagai', t) : sessionStorage.removeItem('dk-lihat-sebagai'); } catch {}
  }
  $('#lihat-sebagai').onchange = (e) => { if (peran === 'pemilik') { aturTampilan(e.target.value); rute(); } };
  $('#pita-lihat button').onclick = () => { aturTampilan('pemilik'); rute(); };
  $('#keluar').onclick = () => keluarPaksa();

  // ---------- Not the owner yet: show who is signed in, plus the one SQL paste that makes this account the owner ----------
  // Pasted into the Supabase SQL Editor, so the e-mail (only in the comment) is cut to safe characters and a bad id gets no SQL.
  const sqlPemilik = (id, email) => `-- Dua Kenari: jadikan ${email} satu-satunya pemilik, semua acara pindah ke akun ini.
delete from kenari.pemilik where user_id <> '${id}';
insert into kenari.pemilik(user_id) values ('${id}') on conflict do nothing;
update kenari.events set owner = '${id}' where owner is distinct from '${id}';
select email || ' sekarang pemilik' as hasil from auth.users where id = '${id}';`;
  function halamanIzin() {
    let t = {};
    try { t = JSON.parse(atob(sesi.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch {}
    const email = String(t.email || sesi.email || '').replace(/[^\w.@+-]/g, '');
    $('#izin-email').textContent = email || 'akun tanpa email';
    $('#izin-kode').value = /^[0-9a-f-]{36}$/.test(t.sub || '') ? sqlPemilik(t.sub, email) : 'Sesi tidak terbaca. Tekan Keluar, lalu masuk lagi.';
    tampil('#v-izin');
  }
  $('#izin-salin').onclick = async (e) => {
    const k = $('#izin-kode');
    try { await navigator.clipboard.writeText(k.value); } catch { k.select(); document.execCommand('copy'); }
    e.currentTarget.textContent = 'Tersalin';
  };
  $('#izin-muat').onclick = () => location.reload();
  $('#izin-keluar').onclick = () => keluarPaksa();
  $('#keluar-semua').onclick = async () => {
    if (!confirm('Keluar dari semua HP dan laptop yang memakai akun ini?')) return;
    await fetch(`${C.SUPABASE_URL}/auth/v1/logout?scope=global`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}` } }).catch(() => {});
    keluarPaksa();
  };

  // ---------- Pantau: everything the event's guests made, refreshed every 20 s while open ----------
  let fotoTampil = [];
  const ambil = (path) => api(path).catch(() => null); // null = that product's table is not installed yet
  async function tandatangan(slug, files) {
    const urls = {};
    for (let i = 0; i < files.length; i += 200) {
      const r = await fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'pemilik', slug, files: files.slice(i, i + 200) }) }).catch(() => null);
      if (!r?.ok) throw new Error(r?.status === 403 ? 'Acara ini bukan milik akun Anda.' : 'Foto dan suara belum bisa dibuka: fungsi r2-sign perlu diperbarui.');
      Object.assign(urls, (await r.json()).urls);
    }
    return urls;
  }
  function isiDaftar(id, rows, baris) { $(`#${id}-kosong`).hidden = !!rows?.length; $(`#${id}`).replaceChildren(...(rows || []).map(baris)); }
  // Judul yang isinya masih kosong disembunyikan; satu baris di bawah menggantikan semua "Belum ada ...".
  function lipatKosong(jumlahFoto) {
    let berisi = 0;
    for (const id of ['foto', 'perangkat', 'wawancara', 'suara', 'tamu', 'konfirmasi', 'hadiah', 'rsvp', 'ucapan']) {
      const p = $(`#${id}-kosong`), kosong = id === 'foto' ? !jumlahFoto : id === 'wawancara' ? !klipTampil.length : !p.hidden;
      (id === 'foto' ? $('#foto-saring') : p).previousElementSibling.hidden = kosong;
      if (id === 'foto') $('#foto-saring').hidden = kosong;
      if (kosong) p.hidden = true; else berisi++;
    }
    $('#pantau-belum').hidden = !berisi || berisi === 9;
    $('#pantau-contoh').hidden = !!berisi;
  }
  async function pantau(a) {
    $('#pantau-status').textContent = 'Memuat…';
    const q = `event_id=eq.${a.id}`;
    const [booth, digicam, buku, suara, tamu, rsvp, ucapan, hadiah, klip, konfirmasi] = await Promise.all([
      ambil(`/rest/v1/booth_photos?${q}&select=r2_key,kind,status,delete_requested_at,taken_at&order=taken_at.desc&limit=80`),
      ambil(`/rest/v1/digicam_photos?${q}&select=*&order=created_at.desc&limit=80`), // * so newer columns (table_label, mission) appear when present
      ambil(`/rest/v1/guestbook_entries?${q}&select=r2_key,guest,kind,hidden,created_at&order=created_at.desc&limit=80`),
      ambil(`/rest/v1/audio_messages?${q}&r2_key=not.is.null&select=*&order=recorded_at.desc&limit=80`),
      ambil(`/rest/v1/guestbook_checkins?${q}&select=*,guests(name)&order=at.desc&limit=300`),
      ambil(`/rest/v1/rsvps?${q}&select=name,attend,people,updated_at&order=updated_at.desc&limit=300`),
      ambil(`/rest/v1/wishes?${q}&select=*&order=created_at.desc&limit=100`),
      ambil(`/rest/v1/guestbook_gifts?${q}&select=*&order=created_at.desc&limit=300`),
      ambil(`/rest/v1/booth_interviews?${q}&select=*&order=created_at.desc&limit=120`),
      ambil(`/rest/v1/gift_confirms?${q}&select=*&order=created_at.desc&limit=300`),
    ]);
    // Detak iPad kru (podcast.sql): merah bila ada klip belum terkirim > 10 menit atau iPad lama tidak melapor saat antrean berisi.
    const perangkat = await ambil(`/rest/v1/booth_device_status?${q}&select=*,event_devices(label)&order=seen_at.desc`);
    $('#perangkat-blok').hidden = perangkat === null;
    isiDaftar('perangkat', perangkat, (d) => {
      const menit = (t) => (Date.now() - new Date(t)) / 60000, tertahan = d.menunggu > 0 && d.tertua_at && menit(d.tertua_at) > 10;
      const diam = menit(d.seen_at) > 10;
      return el('li', { className: tertahan || (diam && d.menunggu > 0) ? 'bahaya' : '' }, el('b', { textContent: d.event_devices?.label || 'iPad kru' }),
        ` · ${d.menunggu ? `${d.menunggu} menunggu dikirim${d.gagal ? `, ${d.gagal} sempat gagal` : ''}` : 'semua terkirim'}`,
        tertahan ? el('strong', { textContent: ' · tertahan lebih dari 10 menit' }) : '',
        d.galat && d.menunggu ? el('span', { className: 'galat-kecil', textContent: ` (${d.galat})` }) : '',
        el('span', { className: 'waktu', textContent: ` terakhir online ${jam(d.seen_at)}` }));
    });
    const lihatLalu = bacaLokal(`dk-lihat:${a.id}`, 0);
    simpanLokal(`dk-lihat:${a.id}`, Date.now());
    const namaTamu = Object.fromEntries((tamu || []).map((x) => [x.id, x.guests?.name || x.nama || 'Tamu']));
    const meja = (x) => x.table_label && (/^meja/i.test(x.table_label) ? x.table_label : `Meja ${x.table_label}`);
    const foto = [
      ...(booth || []).map((x) => ({ k: x.r2_key, grup: 'Booth', asal: x.kind === 'video' ? 'Booth video' : 'Booth', t: x.taken_at, redup: x.status !== 'tampil' || !!x.delete_requested_at, video: x.kind === 'video', ket: x.delete_requested_at ? 'Tamu minta hapus' : x.status !== 'tampil' ? 'Disembunyikan' : '' })),
      ...(digicam || []).map((x) => ({ k: x.r2_key, grup: 'Digicam', asal: ['Digicam', meja(x)].filter(Boolean).join(' · '), nama: x.mission, t: x.created_at, redup: x.hidden || x.approved === false || !!x.delete_requested_at, ket: x.delete_requested_at ? 'Tamu minta hapus' : x.hidden ? 'Disembunyikan' : x.approved === false ? 'Menunggu setuju' : '' })),
      ...(buku || []).map((x) => ({ k: x.r2_key, grup: 'Buku tamu', asal: x.kind === 'gambar' ? 'Gambar' : 'Polaroid', t: x.created_at, redup: x.hidden, ket: x.hidden ? 'Disembunyikan' : '', nama: x.guest })),
    ].sort((p, r) => new Date(r.t) - new Date(p.t)).slice(0, 160).map((f) => ({ ...f, baru: new Date(f.t).getTime() > lihatLalu && lihatLalu > 0 }));
    const orang = (tamu || []).reduce((s, x) => s + (x.pax || 1), 0);
    $('#pantau-angka').replaceChildren(...[[foto.length, 'foto & video'], [(suara || []).length, 'pesan suara'], [(tamu || []).length, `tamu hadir (${orang} orang)`], [(hadiah || []).length, 'hadiah'], [(rsvp || []).filter((r) => r.attend).length, 'RSVP hadir'], [(ucapan || []).length, 'ucapan']]
      .map(([v, n]) => el('span', {}, el('b', { textContent: v }), ` ${n}`)));
    isiDaftar('tamu', tamu, (x) => el('li', {}, el('b', { textContent: x.guests?.name || x.nama || 'Tamu' }),
      ` · ${x.pax || 1} orang${x.guest_id === null ? ' · tanpa undangan' : ''}${x.asal ? ` · ${x.asal}` : ''} `, el('span', { className: 'waktu', textContent: jam(x.at) })));
    isiDaftar('rsvp', rsvp, (x) => el('li', {}, el('b', { textContent: x.name }), ` · ${x.attend ? `hadir, ${x.people} orang` : 'tidak hadir'} `, el('span', { className: 'waktu', textContent: jam(x.updated_at) })));
    if (!$('#ucapan .balas-form')) isiDaftar('ucapan', ucapan, barisUcapan); // never wipe a reply being typed by the 20 s refresh
    let urls = {}, pesan = `Diperbarui ${jam(new Date())}. Otomatis setiap 20 detik.`;
    const kunci = [...foto.map((f) => f.k), ...(suara || []).flatMap((s) => [s.r2_key, s.photo_r2_key].filter(Boolean)), ...(hadiah || []).map((h) => h.r2_key).filter(Boolean), ...(klip || []).map((k) => k.r2_key)];
    if (kunci.length) try { urls = await tandatangan(a.slug, kunci); } catch (err) { pesan = err.message; }
    fotoTampil = foto.map((f) => ({ ...f, url: urls[f.k] || '', sejak: Date.now() }));
    galeri();
    $('#wawancara-blok').hidden = klip === null; // interview table not installed yet
    klipTampil = (klip || []).map((k) => ({ url: urls[k.r2_key] || '', sejak: Date.now(), video: true, t: k.taken_at || k.created_at, asal: 'Wawancara', nama: [k.nama_tamu, k.hubungan].filter(Boolean).join(', '),
      pertanyaan: k.pertanyaan, ig: k.izin_promosi === true, redup: k.status !== 'tampil' || !!k.delete_requested_at,
      ket: [k.izin_promosi ? 'boleh untuk IG' : 'hanya untuk pengantin', k.delete_requested_at ? 'tamu minta hapus' : k.status !== 'tampil' ? 'disembunyikan' : ''].filter(Boolean).join(' · ') }));
    galeriKlip();
    isiDaftar('suara', suara, (s) => el('li', { className: s.photo_r2_key ? 'berfoto' : '' },
      s.photo_r2_key && urls[s.photo_r2_key] ? el('img', { className: 'wajah', src: urls[s.photo_r2_key], alt: `Foto ${s.guest_name || 'penelepon'}`, width: 56, height: 56, loading: 'lazy' }) : '',
      el('b', { textContent: s.guest_name || 'Tanpa nama' }), ` · ${Math.round(s.duration)} detik${s.sumber === 'jauh' ? ' · dari jauh' : ''}${s.untuk === 'orangtua' ? ' · untuk orang tua' : ''}${s.status === 'hidden' ? ' · disembunyikan' : ''} `,
      el('span', { className: 'waktu', textContent: jam(s.recorded_at) }),
      urls[s.r2_key] ? el(/^video\//.test(s.mime || '') ? 'video' : 'audio', { controls: true, preload: 'none', src: urls[s.r2_key], width: 240 }) : ''));
    $('#konfirmasi-blok').hidden = konfirmasi === null;
    isiDaftar('konfirmasi', konfirmasi, (k) => el('li', {}, el('b', { textContent: k.name }), ` · ${{ transfer: 'transfer', qris: 'QRIS', kado: 'kirim kado' }[k.via] || k.via} `,
      el('span', { className: 'waktu', textContent: jam(k.created_at) }), k.note ? el('div', { textContent: k.note }) : ''));
    $('#hadiah-blok').hidden = hadiah === null;
    isiDaftar('hadiah', hadiah, (h) => el('li', { className: h.r2_key ? 'berfoto' : '' },
      h.r2_key && urls[h.r2_key] ? el('a', { href: urls[h.r2_key], target: '_blank' }, el('img', { className: 'wajah kotak', src: urls[h.r2_key], alt: `Foto hadiah dari ${namaTamu[h.checkin_id] || 'tamu'}`, width: 56, height: 56, loading: 'lazy' })) : '',
      el('b', { textContent: namaTamu[h.checkin_id] || 'Tamu' }), ` · ${h.jenis}${h.nominal != null ? ` · Rp${Number(h.nominal).toLocaleString('id-ID')}` : ''} `,
      el('span', { className: 'waktu', textContent: jam(h.created_at) }), h.catatan ? el('div', { textContent: h.catatan }) : ''));
    lipatKosong(foto.length);
    $('#pantau-status').textContent = pesan;
  }
  // A wish with its likes and the couple's reply; the owner replies here (reply_wish checks the event is theirs).
  function barisUcapan(x) {
    const tanda = el('span', { className: 'ucapan-tanda', textContent: ' · tidak terlihat tamu' }), kabar = el('p', { className: 'catatan', role: 'status', hidden: true });
    const sembunyi = el('button', { type: 'button', className: 'tombol kecil' });
    const segar = () => { li.classList.toggle('ucapan-redup', !!x.hidden); tanda.hidden = !x.hidden; sembunyi.textContent = x.hidden ? 'Tampilkan lagi' : 'Sembunyikan'; sembunyi.setAttribute('aria-label', `${sembunyi.textContent} ucapan ${x.name}`); };
    sembunyi.onclick = async () => {
      const hidden = !x.hidden; sembunyi.disabled = true; kabar.hidden = true;
      try {
        // An empty answer means the row rules refused the change: never show it as done.
        const r = await api(`/rest/v1/wishes?id=eq.${x.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ hidden }) });
        if (!r?.length) throw new Error('akun ini tidak boleh mengubah ucapan.');
        x.hidden = hidden; kabar.textContent = hidden ? 'Disembunyikan dari undangan.' : 'Tampil lagi di undangan.';
      } catch (err) { kabar.textContent = `Belum berubah: ${err.message}`; }
      kabar.hidden = false; sembunyi.disabled = false; segar();
    };
    const li = el('li', {}, el('b', { textContent: x.name }), x.anon ? ' (tampil tanpa nama untuk tamu lain)' : '', tanda,
      x.likes ? el('span', { className: 'waktu', textContent: ` · ${x.likes} suka` }) : '', el('div', { textContent: x.body }));
    const balasan = el('div', { className: 'balasan', hidden: !x.reply }, el('b', { textContent: 'Balasan pengantin: ' }), x.reply || '');
    const tombol = el('button', { type: 'button', className: 'tombol kecil', textContent: x.reply ? 'Ubah balasan' : 'Balas' });
    tombol.onclick = () => {
      const teks = el('textarea', { value: x.reply || '', maxLength: 280, rows: 3, ariaLabel: `Balasan untuk ${x.name}` });
      const st = el('p', { className: 'catatan', role: 'status' });
      const simpanB = el('button', { type: 'submit', className: 'tombol kecil utama', textContent: 'Kirim balasan' });
      const batal = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Batal', onclick: () => { form.remove(); tombol.hidden = false; } });
      const form = el('form', { className: 'balas-form' }, teks, el('div', { className: 'tombol-baris' }, simpanB, batal), st);
      form.onsubmit = async (e) => {
        e.preventDefault(); simpanB.disabled = true;
        try {
          await api('/rest/v1/rpc/reply_wish', { method: 'POST', body: JSON.stringify({ p_wish: x.id, p_text: teks.value }) });
          x.reply = teks.value.trim() || null;
          balasan.replaceChildren(el('b', { textContent: 'Balasan pengantin: ' }), x.reply || ''); balasan.hidden = !x.reply;
          tombol.textContent = x.reply ? 'Ubah balasan' : 'Balas'; tombol.hidden = false; form.remove();
        } catch (err) { st.textContent = /reply_wish|function/i.test(err.message) ? 'Fitur balasan belum aktif: jalankan PERBARUI.sql dulu.' : `Gagal: ${err.message}`; simpanB.disabled = false; }
      };
      tombol.hidden = true; li.append(form); teks.focus();
    };
    li.append(balasan, el('div', { className: 'tombol-baris ucapan-tombol' }, tombol, sembunyi), kabar); segar();
    return li;
  }
  // Berkas yang gagal tampil diganti tulisan, bukan ikon gambar rusak. Galat R2 tidak bisa dibaca halaman (tanpa CORS), berkas yang ada bisa. Jadi:
  // terbaca = ada (mis. format video tak didukung HP); dijawab tapi tak terbaca = tidak ada; tak dijawab = sinyal. shortcut: R2 yang sedang gangguan ikut terbaca "tidak tersimpan" sampai dimuat ulang.
  const hilang = new Set();
  function jaga(media, f) {
    const benda = f.video ? 'Video' : 'Foto';
    const kotak = () => el('span', { className: 'foto-hilang', textContent: hilang.has(f.url.split('?')[0]) ? `${benda} ini sudah tidak tersimpan` : `${benda} belum bisa dibuka` });
    if (f.url && hilang.has(f.url.split('?')[0])) return kotak();
    media.onerror = async () => {
      const segar = f.url && Date.now() - f.sejak < 50 * 60e3; // alamat berlaku 1 jam; yang basi ditolak walau berkasnya ada
      const jawab = (mode) => fetch(f.url, { mode, cache: 'no-store' }).then((r) => { r.body?.cancel(); return mode === 'no-cors' || r.ok; }, () => false);
      if (segar && !await jawab('cors') && await jawab('no-cors')) hilang.add(f.url.split('?')[0]);
      const tombol = media.closest('button'), k = kotak();
      if (tombol) tombol.ariaLabel += `. ${k.textContent}`;
      media.replaceWith(k);
    };
    return media;
  }
  function galeri() {
    const rows = fotoTampil.filter((f) => !saringAsal || f.grup === saringAsal);
    isiDaftar('foto', rows, (f) => {
      const ket = f.ket || (f.redup ? 'Disembunyikan' : '');
      const media = jaga(f.video ? el('video', { src: f.url, muted: true, playsInline: true, preload: 'metadata' }) : el('img', { src: f.url, alt: `${f.asal}${f.nama ? `, ${f.nama}` : ''}, ${jam(f.t)}`, loading: 'lazy', width: 300, height: 400 }), f);
      const b = el('button', { type: 'button', className: `${f.redup ? 'redup' : ''}${f.baru ? ' baru' : ''}`, title: ket, ariaLabel: `Buka ${f.asal}${ket ? `, ${ket}` : ''}, ${jam(f.t)}${media.className === 'foto-hilang' ? `. ${media.textContent}` : ''}` }, media,
        el('span', { className: 'asal', textContent: ket ? `${f.asal} · ${ket}` : f.asal }), f.baru ? el('span', { className: 'tanda-baru', textContent: 'Baru' }) : '');
      b.onclick = () => bukaLayar(rows.indexOf(f), rows);
      return b;
    });
  }
  let klipTampil = [];
  function galeriKlip() {
    const rows = klipTampil.filter((k) => !$('#hanya-ig').checked || (k.ig && !k.redup));
    isiDaftar('wawancara', rows, (k) => {
      const b = el('button', { type: 'button', className: k.redup ? 'redup' : '', ariaLabel: `Putar wawancara: ${k.pertanyaan}${k.nama ? `, ${k.nama}` : ''}` },
        jaga(el('video', { src: k.url, muted: true, playsInline: true, preload: 'metadata' }), k),
        el('span', { className: 'asal', textContent: `${k.pertanyaan} · ${k.ket}` }));
      b.onclick = () => bukaLayar(rows.indexOf(k), rows.map((x) => ({ ...x, nama: [x.pertanyaan, x.nama].filter(Boolean).join(' · ') })));
      return b;
    });
  }
  $('#hanya-ig').onchange = galeriKlip;
  for (const b of $$('[data-asal]')) b.onclick = () => { saringAsal = b.dataset.asal; for (const x of $$('[data-asal]')) x.setAttribute('aria-pressed', String(x === b)); galeri(); };
  $('#muat-ulang').onclick = () => { hilang.clear(); pantau(sedang); };

  // Full-screen viewer: swipe or arrow keys move, Escape closes (native <dialog>).
  let layarRows = [], layarI = 0;
  function tampilLayar() {
    const f = layarRows[layarI]; if (!f) return;
    $('#layar-isi').replaceChildren(jaga(f.video ? el('video', { src: f.url, controls: true, autoplay: true, playsInline: true }) : el('img', { src: f.url, alt: `${f.asal}${f.nama ? `, ${f.nama}` : ''}` }), f));
    $('#layar-ket').textContent = `${f.asal}${f.nama ? ` · ${f.nama}` : ''} · ${jam(f.t)} · ${layarI + 1}/${layarRows.length}${f.ket ? ` · ${f.ket}` : ''}`;
  }
  function bukaLayar(i, rows) { layarRows = rows; layarI = i; tampilLayar(); $('#layar').showModal(); }
  const geser = (d) => { layarI = (layarI + d + layarRows.length) % layarRows.length; tampilLayar(); };
  $('#layar-kiri').onclick = () => geser(-1);
  $('#layar-kanan').onclick = () => geser(1);
  $('#layar-tutup').onclick = () => $('#layar').close();
  $('#layar').addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') geser(-1); if (e.key === 'ArrowRight') geser(1); });
  $('#layar').addEventListener('close', () => $('#layar-isi').replaceChildren());
  let sentuhX = null;
  $('#layar').addEventListener('touchstart', (e) => { sentuhX = e.touches[0].clientX; }, { passive: true });
  $('#layar').addEventListener('touchend', (e) => { if (sentuhX === null) return; const d = e.changedTouches[0].clientX - sentuhX; if (Math.abs(d) > 50) geser(d < 0 ? 1 : -1); sentuhX = null; });

  // ---------- Detail acara: tabs are addresses (#acara/<slug>/pantau|atur|alat) ----------
  function pilihTab(id) {
    for (const [t, p] of [['pantau', '#pantau'], ['tamu', '#tamu-undangan'], ['buku', '#buku-tamu-acara'], ['isi', '#isi-undangan'], ['atur', '#form-acara'], ['tema', '#tema-acara'], ['kru', '#kru-acara'], ['uang', '#uang-acara'], ['kuis', '#kuis-acara'], ['alat', '#alat'], ['riwayat', '#riwayat-acara']]) {
      const on = t === id;
      $(`#t-${t}`).setAttribute('aria-selected', String(on));
      $(p).hidden = !on;
      if (on) $(`#t-${t}`).scrollIntoView({ block: 'nearest', inline: 'center' }); // small phones: the chosen tab never hides off the edge
    }
    $('#remah-nama').textContent = sedang ? { pantau: 'Pantau', tamu: 'Tamu', buku: 'Buku Tamu', isi: 'Isi undangan', atur: 'Atur acara', tema: 'Tema', kru: 'Kru', uang: 'Uang', kuis: 'Kuis', alat: 'Kode & link', riwayat: 'Riwayat' }[id] : 'Acara baru' /* nama acara sudah jadi judul di bawahnya */;
    clearInterval(ulang);
    if (id === 'isi' && sedang) window.DK_ISI?.muat(sedang);
    if (id === 'tamu' && sedang) window.DK_TAMU?.muat(sedang);
    if (id === 'buku' && sedang) window.DK_BUKU?.muat(sedang);
    if (id === 'kru' && sedang) window.DK_KRU?.muat(sedang);
    if (id === 'uang' && sedang) window.DK_UANG?.muat(sedang);
    if (id === 'tema' && sedang) window.DK_TEMA_ACARA?.muat(sedang);
    if (id === 'kuis' && sedang) window.DK_KUIS?.muat(sedang);
    if (id === 'riwayat' && sedang) window.DK_STAF?.riwayat(sedang);
    if (id === 'pantau' && sedang) { pantau(sedang); ulang = setInterval(() => { if (!document.hidden) pantau(sedang); }, 20000); }
  }

  // Tema lama tidak ditawarkan untuk acara baru; acara yang sudah memakainya tetap melihat temanya sendiri di daftar.
  const pilihanGaya = (dipakai) => $('#gaya').replaceChildren(...Object.entries(preset).filter(([id, t]) => !t.lama || id === dipakai).map(([id, t]) => new Option(t.lama ? `${t.nama} (tema lama)` : t.nama, id)));

  function isiPilihan() {
    pilihanGaya();
    const jt = (v) => (v / 1e6).toLocaleString('id-ID');
    $('#gabungan').append(...paket.paket_gabungan.map((p) => new Option(`${p.nama} (${p.harga_min ? `Rp${jt(p.harga_min)}–${jt(p.harga_maks)} jt` : 'harga belum ditentukan'})`, p.id)));
    // Per service: its option, its add-ons (config.paket[id].tambahan) and, for the booth, rental hours.
    $('#layanan').replaceChildren(...Object.entries(paket.layanan).map(([id, l]) => {
      const s = el('select', { name: `paket:${id}` }, new Option('Tidak dipakai', ''), ...l.pilihan.map((p) => new Option(p.nama, p.id)));
      const ext = (l.tambahan || []).map((t) => el('label', { className: 'centang' }, el('input', { type: 'checkbox', name: `tambahan:${id}`, value: t.id }), t.nama));
      const jamSewa = l.satuan === 'jam' ? [el('label', {}, 'Jumlah jam', el('input', { type: 'number', name: `jam:${id}`, min: 1, max: 12, value: 3 }))] : [];
      const gif = id === 'ipadbooth-acara' ? [el('label', { className: 'centang' }, el('input', { type: 'checkbox', name: `gif:${id}`, checked: true }), 'GIF di halaman hasil tamu')] : [];
      return el('div', { className: 'satu-layanan' }, el('label', {}, l.nama, s), ...jamSewa, ...ext, ...gif);
    }));
    $('#gabungan').onchange = () => {
      const p = paket.paket_gabungan.find((x) => x.id === $('#gabungan').value);
      if (!p) return;
      for (const id of Object.keys(paket.layanan)) $(`[name="paket:${id}"]`).value = p.isi_usulan[id] || '';
    };
  }

  const f = () => $('#form-acara').elements;
  // Styles with their own colour choices (preset.warna) show those instead of free colour pickers, which would clash with the painting.
  function palet(dipilih = '') {
    const w = preset[f().gaya.value].warna;
    $('#palet').hidden = !w; $('#warna-bebas').hidden = !!w; $('#reset-warna').hidden = !!w;
    $('#palet-isi').replaceChildren(...(w || []).map((x) => {
      const i = el('input', { type: 'radio', name: 'warna', value: x.id, checked: x.id === dipilih });
      i.onchange = () => { f().accent.value = x.accent; pratinjau(); };
      const c = el('i'); c.style.background = x.accent;
      return el('label', {}, i, c, x.nama);
    }));
    const kena = w?.find((x) => x.id === dipilih); if (kena) f().accent.value = kena.accent;
  }
  function warnaGaya() {
    const t = preset[f().gaya.value];
    for (const k of ['bg', 'fg', 'accent', 'card']) f()[k].value = t[k].length === 4 ? '#' + [...t[k].slice(1)].map((x) => x + x).join('') : t[k];
    palet();
    pratinjau();
  }
  $('#gambar-tema').onerror = () => { $('#gambar-tema').hidden = true; };
  function pratinjau() {
    const gb = $('#gambar-tema'), alamat = `../undangan-digital/og/og-${f().gaya.value}.jpg`;
    if (gb.getAttribute('src') !== alamat) { gb.hidden = false; gb.src = alamat; }
    const p = $('#pratinjau'), t = preset[f().gaya.value];
    p.style.background = f().bg.value; p.style.color = f().fg.value;
    p.querySelector('.pj-label').style.color = f().accent.value;
    const n = p.querySelector('.pj-nama');
    n.textContent = [f().nama1.value, f().nama2.value].filter(Boolean).join(' & ') || 'Nama & Nama';
    n.style.fontFamily = `'${t.font_display}', serif`;
    const tb = p.querySelector('.pj-tombol'); tb.style.background = f().accent.value; tb.style.color = f().bg.value;
    if (!document.querySelector(`link[data-font="${t.font_display}"]`)) document.head.append(el('link', { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?family=${encodeURIComponent(t.font_display)}&display=swap`, dataset: { font: t.font_display } }));
  }

  // a = event to open (null = new); dari = event to copy theme and package from (duplicate)
  function buka(a, tab = 'pantau', dari = null) {
    tampil('#v-detail');
    if (sedang?.id !== a?.id || !a) {
      sedang = a || null;
      const c = (a || dari)?.config || {}, form = $('#form-acara');
      form.reset();
      $('#judul-ubah').textContent = a ? nama(a) : dari ? `Salinan dari ${nama(dari)}` : 'Acara baru';
      f().nama1.value = a ? c.names?.[0] || '' : ''; f().nama2.value = a ? c.names?.[1] || '' : '';
      if (a || dari) { f().label.value = c.label || 'Undangan Pernikahan'; f().kota.value = c.city || 'Samarinda'; }
      f().jenis.value = (a || dari) && JUDUL_JENIS[c.jenis] ? c.jenis : 'wedding';
      f().jenis.onchange = () => { if (Object.values(JUDUL_JENIS).includes(f().label.value)) f().label.value = JUDUL_JENIS[f().jenis.value]; };
      f().tanggal.value = a && c.date ? new Date(new Date(c.date).getTime() + 8 * 3600e3).toISOString().slice(0, 16) : '';
      f().slug.value = a?.slug || ''; f().slug.readOnly = !!a;
      const gaya = preset[a?.style] ? a.style : dari && preset[dari.style] && !preset[dari.style].lama ? dari.style : 'gebyok-asri'; // tema yang sudah dihapus dibuka sebagai Gebyok Asri
      pilihanGaya(a?.style); f().gaya.value = gaya;
      warnaGaya();
      if (preset[gaya].warna) palet(preset[gaya].warna.some((x) => x.id === c.theme?.warna) ? c.theme.warna : '');
      else if (c.theme) for (const k of ['bg', 'fg', 'accent', 'card']) if (/^#[0-9a-f]{6}$/i.test(c.theme[k] || '')) f()[k].value = c.theme[k];
      for (const id of Object.keys(paket.layanan)) {
        $(`[name="paket:${id}"]`).value = c.paket?.[id]?.pilihan || '';
        for (const cb of $$(`[name="tambahan:${id}"]`)) cb.checked = (c.paket?.[id]?.tambahan || []).includes(cb.value);
        const j = $(`[name="jam:${id}"]`); if (j) j.value = c.paket?.[id]?.jam || 3;
        const g = $(`[name="gif:${id}"]`); if (g) g.checked = c.paket?.[id]?.gif !== false;
      }
      f().kredit.checked = c.kredit !== false;
      f().status.value = a?.status || 'draft';
      $('#pesan-simpan').textContent = ''; $('#pesan-tindakan').textContent = '';
      pratinjau();
      if (a) muatAlat(a);
      // Acara yang sudah ada: Paket paling atas (paling sering diubah). Acara baru: Nama & waktu dulu.
      const pk = $('#form-acara fieldset.paket');
      if (a) form.prepend(pk); else form.querySelector(':scope > fieldset:nth-of-type(2)').after(pk);
      $('#form-acara .paket-info').textContent = a ? 'Perubahan paket tersimpan sendiri.' : '';
    }
    $('#tab').hidden = !a;
    $('#tindakan-acara').hidden = !a;
    if (a) {
      for (const t of ['pantau', 'tamu', 'buku', 'isi', 'atur', 'tema', 'kru', 'uang', 'kuis', 'alat', 'riwayat']) $(`#t-${t}`).href = `#acara/${a.slug}/${t}`;
      $('#duplikat').href = `#baru/${a.slug}`;
      $('#arsipkan').textContent = a.status === 'archived' ? 'Aktifkan lagi' : 'Arsipkan';
      pilihTab(tab);
    } else {
      $('#pantau').hidden = true; $('#alat').hidden = true; $('#isi-undangan').hidden = true; $('#tamu-undangan').hidden = true; $('#form-acara').hidden = false;
      $('#remah-nama').textContent = 'Acara baru';
    }
    $('#isi').focus({ preventScroll: true });
    scrollTo(0, 0);
  }

  function bacaPaket(lama) {
    const pk = {};
    for (const id of Object.keys(paket.layanan)) {
      const v = $(`[name="paket:${id}"]`).value;
      if (!v) continue;
      pk[id] = { ...(lama.paket?.[id] || {}), pilihan: v, tambahan: $$(`[name="tambahan:${id}"]:checked`).map((cb) => cb.value) };
      const j = $(`[name="jam:${id}"]`); if (j) pk[id].jam = Math.min(12, Math.max(1, Number(j.value) || 3));
      const g = $(`[name="gif:${id}"]`); if (g) pk[id].gif = g.checked;
    }
    return pk;
  }
  // Paket acara yang sudah ada tersimpan begitu diganti. Hanya paket & kredit yang dikirim; isian lain menunggu tombol Simpan.
  let antreanPaket = Promise.resolve();
  function simpanPaket() {
    if (!sedang) return;
    const info = $('#form-acara .paket-info'), a = sedang;
    info.textContent = 'Menyimpan paket…';
    antreanPaket = antreanPaket.then(async () => {
      try {
        const config = { ...await terbaru(a), paket: bacaPaket(a.config || {}), kredit: f().kredit.checked };
        const [hasil] = await api(`/rest/v1/events?id=eq.${a.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ config }) });
        a.config = hasil.config; delete hitungan[a.id];
        if (sedang === a) info.textContent = 'Paket tersimpan.';
      } catch (err) { info.textContent = `Paket belum tersimpan: ${err.message}. Ganti lagi atau tekan Simpan pengaturan acara.`; }
    });
  }
  $('#form-acara fieldset.paket').addEventListener('change', () => simpanPaket());

  // The stored content of an event at this moment (another phone may have changed it since this page was opened).
  async function terbaru(a) {
    const [x] = await api(`/rest/v1/events?id=eq.${a.id}&select=config`);
    if (!x) throw new Error('acara ini tidak ditemukan. Muat ulang halaman.');
    return x.config || {};
  }

  // "Lihat dulu": the invitation with content that is not published yet. It travels through this phone's own storage only (engine.js, ?draf=1).
  function lihatDulu({ slug, style, config }, terbit) {
    const d = $('#lihat-dulu'), id = slug || 'acara-baru';
    try { localStorage.setItem(`dk-draf:${id}`, JSON.stringify({ style, config })); } catch { alert('Penyimpanan HP penuh, jadi belum bisa ditampilkan.'); return; }
    const bingkai = el('iframe', { title: 'Undangan yang belum terbit', src: new URL(`../undangan-digital/u/?e=${encodeURIComponent(id)}&draf=1`, location.href).href, allow: 'autoplay' });
    const tutup = el('button', { type: 'button', className: 'tombol', textContent: 'Kembali mengisi', onclick: () => d.close() });
    const naik = terbit ? el('button', { type: 'button', className: 'tombol utama', textContent: terbit.tulisan, onclick: () => { d.close(); terbit.jalan(); } }) : '';
    d.onclose = () => { d.replaceChildren(); localStorage.removeItem(`dk-draf:${id}`); };
    d.replaceChildren(bingkai, el('div', { className: 'lihat-tombol' }, tutup, naik)); d.showModal();
  }

  function susunAcara(lama) {
      const t = preset[f().gaya.value];
      const pk = bacaPaket(lama);
      // Merge into the existing config so fields edited elsewhere (schedule, gallery, gift, ...) are kept.
      const config = {
        ...lama,
        jenis: f().jenis.value, label: f().label.value.trim(), names: [f().nama1.value.trim(), f().nama2.value.trim()].filter(Boolean),
        date: `${f().tanggal.value}:00+08:00`, timezone: WITA, tz_label: 'WITA', city: f().kota.value.trim() || 'Samarinda',
        theme: { ...(lama.theme || {}), bg: f().bg.value, fg: f().fg.value, accent: f().accent.value, card: f().card.value, font_display: t.font_display, font_body: t.font_body, motif: f().gaya.value, warna: (t.warna && $('#palet-isi input:checked')?.value) || undefined },
        paket: pk, kredit: f().kredit.checked,
        suka_ucapan: true, konfirmasi_hadiah: true, // the database supports likes/replies and gift confirmations (schema.sql)
      };
      if (!config.schedule) config.schedule = [{ title: config.label || 'Acara', start: config.date, place: config.city }];
      return { style: f().gaya.value, config, status: f().status.value };
  }

  async function simpan(e) {
    e.preventDefault();
    const tombol = e.submitter; tombol.disabled = true;
    try {
      const isi = susunAcara(sedang ? await terbaru(sedang) : {});
      const [hasil] = sedang
        ? await api(`/rest/v1/events?id=eq.${sedang.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(isi) })
        : await api('/rest/v1/events', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...isi, slug: f().slug.value.trim() }) });
      const i = acara.findIndex((x) => x.id === hasil.id);
      if (i >= 0) acara[i] = hasil; else acara.unshift(hasil);
      delete hitungan[hasil.id];
      $('#pesan-simpan').textContent = 'Tersimpan.';
      if (!sedang) { sedang = hasil; muatAlat(hasil); location.hash = `#acara/${hasil.slug}/isi`; } else { sedang = hasil; $('#judul-ubah').textContent = nama(hasil); }
    } catch (err) {
      $('#pesan-simpan').textContent = /duplicate|unique/i.test(err.message) ? 'Alamat link itu sudah dipakai acara lain. Ganti yang lain.' : `Gagal menyimpan: ${err.message}`;
    } finally { tombol.disabled = false; }
  }

  // Archive keeps everything; delete is only allowed while nothing has been collected (no guest data would be lost).
  $('#arsipkan').onclick = async () => {
    const baru = sedang.status === 'archived' ? 'live' : 'archived';
    const [hasil] = await api(`/rest/v1/events?id=eq.${sedang.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status: baru }) });
    Object.assign(sedang, hasil); f().status.value = baru;
    $('#arsipkan').textContent = baru === 'archived' ? 'Aktifkan lagi' : 'Arsipkan';
    $('#pesan-tindakan').textContent = baru === 'archived' ? 'Acara diarsipkan. Semua data tetap tersimpan.' : 'Acara aktif lagi.';
  };
  $('#hapus-acara').onclick = async () => {
    const isi = await Promise.all([...PEMAKAIAN.map(([t]) => hitung(t, sedang.id)), hitung('guests', sedang.id), hitung('guestbook_checkins', sedang.id)]);
    if (isi.some((n) => n > 0)) { $('#pesan-tindakan').textContent = 'Acara ini sudah berisi data tamu, jadi tidak bisa dihapus. Arsipkan saja; datanya tetap aman.'; return; }
    if (!confirm(`Hapus acara "${nama(sedang)}" untuk selamanya? Tindakan ini tidak bisa dibatalkan.`)) return;
    await api(`/rest/v1/events?id=eq.${sedang.id}`, { method: 'DELETE' });
    acara = acara.filter((x) => x.id !== sedang.id); sedang = null;
    location.hash = '#acara';
  };

  async function muatAlat(a) {
    $('#hasil-kode').replaceChildren();
    const L = tautan(a);
    $('#link-tetap').replaceChildren(...daftarTautan(L));
    $('#kirim-semua').href = pesanWa(a, L);
    const alat = await api(`/rest/v1/event_devices?event_id=eq.${a.id}&revoked=eq.false&select=id,label,created_at&order=created_at.desc`).catch(() => []);
    $('#perangkat').replaceChildren(...(alat.length ? alat.map((d) => {
      const cabut = el('button', { className: 'tombol kecil', type: 'button', textContent: 'Cabut' });
      cabut.onclick = async () => { if (!confirm(`Cabut "${d.label}"? Perangkat itu tidak bisa mengirim lagi.`)) return; await api(`/rest/v1/event_devices?id=eq.${d.id}`, { method: 'PATCH', body: JSON.stringify({ revoked: true }) }); muatAlat(a); };
      return el('li', {}, `${d.label} · ${new Date(d.created_at).toLocaleDateString('id-ID')} `, cabut);
    }) : [el('li', { textContent: 'Belum ada.' })]));
  }

  async function buatKode(fn) {
    const a = sedang, args = { p_slug: a.slug };
    if (fn === 'device_new') { const l = prompt('Nama perangkat. Untuk penerima tamu tulis Pos A, Pos B, Pos C, atau Pos D (dua HP di satu pos: Pos A1, Pos A2). Lainnya misalnya iPad booth 1.', 'Pos A'); if (l === null) return; args.p_label = l; if (/^\s*pos\s+[a-d][1-9]?\b/i.test(l)) args.p_produk = 'buku-tamu-pos'; } // QR pos: hanya untuk mendaftarkan HP kru, disetujui di halaman HP kru
    try {
      const kode = await api(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });
      const kunci = { device_new: 'dev', digicam_new_key: 'digi', guestbook_new_key: 'gb', audio_new_listen_key: 'suara' }[fn];
      // Paket digicam: buat juga kode khusus digicam untuk QR meja tamu (kode umum tidak boleh tercetak di meja).
      const digidev = fn === 'device_new' && a.config?.paket?.['qr-digicam']
        ? await api('/rest/v1/rpc/device_new', { method: 'POST', body: JSON.stringify({ ...args, p_label: `${args.p_label} (QR digicam)`, p_produk: 'qr-digicam' }) }).catch(() => null) : null;
      const semua = tautan(a, { [kunci]: kode, digidev }), dasar = new Set(tautan(a).map(([, h]) => h));
      if (fn === 'audio_new_listen_key') try { localStorage.setItem(`telepon-kunci:${a.slug}`, kode); } catch {}
      $('#hasil-kode').prepend(el('div', { className: 'kode' }, el('code', { textContent: kode }),
        el('ul', { className: 'link' }, ...daftarTautan(semua.filter(([, h]) => !dasar.has(h))))));
      if (fn === 'device_new') muatAlat(a);
    } catch (err) { alert(`Gagal membuat kode: ${err.message}`); }
  }

  // ---------- Masuk / daftar ----------
  // "Daftar" first asks r2-sign to create the FIRST owner without a confirmation e-mail (Supabase's free mailer only
  // reaches team addresses); with an older r2-sign, or for later accounts, it falls back to normal sign-up.
  if (window.DK_GOOGLE && C.GOOGLE_CLIENT_ID) {
    const tombol = $('#google-masuk');
    $('#google').hidden = false; $('#masuk-ket').textContent = 'Pilih cara masuk.'; tombol.insertAdjacentHTML('afterbegin', DK_GOOGLE.LOGO);
    if (DK_GOOGLE.dalamAplikasi()) { tombol.hidden = true; $('#google-ket').textContent = 'Untuk masuk dengan Google, buka menu ⋯ lalu pilih Buka di browser.'; }
    tombol.onclick = async () => {
      tombol.disabled = true; $('#pesan-masuk').textContent = 'Membuka Google…';
      try { await DK_GOOGLE.mulai(C.GOOGLE_CLIENT_ID); } catch { $('#pesan-masuk').textContent = 'Google belum bisa dibuka. Coba lagi, atau pakai password.'; tombol.disabled = false; }
    };
    addEventListener('pageshow', () => { tombol.disabled = false; }); // kembali dari Google dengan tombol Back
  }
  $('#form-masuk').onsubmit = async (e) => {
    e.preventDefault();
    const daftar = e.submitter?.value === 'daftar', pesan = $('#pesan-masuk');
    const kirim = (url, body) => fetch(url, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const isi = { email: $('#email').value.trim(), password: $('#sandi').value };
    e.submitter.disabled = true; pesan.textContent = 'Sebentar…';
    let r, j = {}, lanjutMasuk = !daftar;
    if (daftar) {
      r = await kirim(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { mode: 'daftar-pemilik', ...isi });
      j = r ? await r.json().catch(() => ({})) : {};
      if (j.ok) lanjutMasuk = true;
      else if (j.error === 'SUDAH_ADA') { e.submitter.disabled = false; pesan.textContent = 'Akun pemilik sudah ada. Isi email dan password-nya, lalu tekan Masuk.'; return; }
      else if (j.error === 'BAD_PASSWORD') { e.submitter.disabled = false; pesan.textContent = 'Kata sandi minimal 8 karakter.'; return; }
      else if (j.error === 'DAFTAR') { e.submitter.disabled = false; pesan.textContent = /already|exists|registered/i.test(j.detail) ? 'Email ini sudah terdaftar. Tekan Masuk.' : `Gagal mendaftar: ${j.detail || 'coba lagi'}`; return; }
    }
    if (!lanjutMasuk) r = await kirim(`${C.SUPABASE_URL}/auth/v1/signup?redirect_to=${encodeURIComponent(location.href.split('#')[0])}`, isi);
    else r = await kirim(`${C.SUPABASE_URL}/auth/v1/token?grant_type=password`, isi);
    e.submitter.disabled = false;
    j = r ? await r.json().catch(() => ({})) : {};
    if (j.access_token) { simpanSesi(j); location.hash = '#beranda'; location.reload(); return; }
    if (daftar && !lanjutMasuk && r?.ok) { pesan.textContent = 'Akun dibuat. Buka email Anda dan ketuk link konfirmasi (kalau halaman sesudahnya error, abaikan saja), lalu kembali ke sini dan tekan Masuk.'; return; }
    const m = `${j.msg || j.error_description || j.message || ''}`;
    pesan.textContent = /not confirmed/i.test(m) ? 'Email belum dikonfirmasi. Ketuk link di email Anda dulu, lalu Masuk.'
      : /invalid/i.test(m) ? 'Email atau password salah.'
      : /registered|exists/i.test(m) ? 'Email ini sudah terdaftar. Tekan Masuk.'
      : `Gagal: ${m || 'tidak bisa menghubungi server'}`;
  };

  $('#form-acara').onsubmit = simpan;
  $('#gaya').onchange = warnaGaya;
  $('#lihat-tema').onclick = () => { if ($('#form-acara').reportValidity()) lihatDulu({ slug: f().slug.value.trim(), ...susunAcara(sedang?.config || {}) }); };
  $('#reset-warna').onclick = warnaGaya;
  $('#form-acara').oninput = (e) => {
    if (!sedang && (e.target.name === 'nama1' || e.target.name === 'nama2')) f().slug.value = [f().nama1.value, f().nama2.value].filter(Boolean).join('-').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    pratinjau();
  };
  for (const b of $$('[data-buat]')) b.onclick = () => buatKode(b.dataset.buat);
  // isi.js (tab "Isi undangan") saves through here, so the same merge rules and the list refresh apply.
  // Satu baris yang bisa diketuk ("?") untuk membuka penjelasan lengkapnya. Dipakai semua tab.
  // Layar yang masih kosong: gambar kecil, judul, satu kalimat (+ tombol bila ada).
  window.DK_KOSONG = (gambar, judul, kalimat, ...lain) => el('div', { className: 'kosong-gambar' }, el('img', { src: `../bersama/gambar/${gambar}.webp`, width: 330, height: 390, alt: '' }), el('div', {}, el('h3', { textContent: judul }), el('p', { textContent: kalimat }), ...lain));
  window.DK_JELAS = (pendek, lengkap) => el('details', { className: 'jelas' }, el('summary', { textContent: pendek }), el('p', { textContent: lengkap }));
  window.DK_DASBOR = {
    C, api, token, nama: (a) => nama(a), jenis: (a) => jenis(a), daftarAcara: () => acara,
    segarkanAcara: () => { window.DK_AGENDA?.segarkan(); return muatAcara(); },
    lihatDulu,
    // Changes only its own keys, on top of what is stored right now. If another phone changed one of those keys meanwhile, nothing is overwritten.
    async simpanIsi(isiBaru) {
      const kini = await terbaru(sedang), sama = (x, y) => JSON.stringify(x) === JSON.stringify(y);
      const bentrok = Object.keys(isiBaru).some((k) => !sama(kini[k], sedang.config?.[k]) && !sama(kini[k], isiBaru[k]));
      if (bentrok) throw new Error('bagian ini baru diubah dari HP lain. Muat ulang halaman, lalu periksa lagi.');
      const config = { ...kini, ...isiBaru };
      const [hasil] = await api(`/rest/v1/events?id=eq.${sedang.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ config }) });
      if (!hasil) throw new Error('akun ini tidak boleh mengubah undangan ini.');
      const i = acara.findIndex((x) => x.id === hasil.id); if (i >= 0) acara[i] = hasil;
      sedang = hasil;
      return hasil;
    },
    async simpanStatus(status) {
      const [hasil] = await api(`/rest/v1/events?id=eq.${sedang.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status }) });
      if (!hasil) throw new Error('akun ini tidak boleh mengubah undangan ini.');
      const i = acara.findIndex((x) => x.id === hasil.id); if (i >= 0) acara[i] = hasil;
      sedang = hasil; f().status.value = status;
      return hasil;
    },
  };
  mulai().catch((err) => {
    for (const v of VIEW) $(v).hidden = true;
    $('#status').hidden = true; $('#putus').hidden = false;
    window.DK_GAGAL($('#putus'), { taman: true, judul: 'Dasbornya belum terbuka', ket: `${err.message[0].toUpperCase()}${err.message.slice(1)}${/[.!]$/.test(err.message) ? '' : '.'} Data acara tetap aman.`, ulang: true });
  });
})();
