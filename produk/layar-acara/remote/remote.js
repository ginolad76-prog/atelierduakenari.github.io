// Remote Layar Acara (HP kru/MC). Mengirim perintah lewat layar_perintah (kode kru + versi + nomor perintah),
// membaca keadaan tiap 2 detik. Teks dari server hanya ditulis lewat textContent. Kode kru disimpan di HP ini saja.
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const C = window.UNDANGAN_CONFIG || {};
  const slug = (new URLSearchParams(location.search).get('e') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 60);
  const KUNCI = `layar-remote:${slug}`;
  const PERAN = { utama: 'Utama', depan: 'Depan', booth: 'Photobooth', band: 'Belakang band', besar: 'Layar besar' };
  const MODE = { diam: 'Sambutan', susunan: 'Susunan acara', digicam: 'Slideshow foto', bukutamu: 'Dinding ucapan', kuis: 'Kuis', undian: 'Undian', angka: 'Angka acara', penutup: 'Penutup' };
  let kode = '', peran = 'utama', keadaan = [], undian = null, paket = {}, adaSusunan = false;
  try { kode = localStorage.getItem(KUNCI) || ''; } catch {}

  async function rpc(fn, body) {
    const r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST',
      headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.message || 'Gagal tersambung');
    return j;
  }
  const kabar = (t) => { $('#kabar').textContent = t; };
  const kabarUndi = (t, gagal) => { $('#undi-kabar').textContent = t; $('#undi-kabar').classList.toggle('gagal', !!gagal); if (t) $('#undi-kabar').scrollIntoView({ block: 'nearest' }); }; // tepat di bawah tombol Tarik pemenang
  const tersedia = (m) => m === 'diam' || m === 'undian' || m === 'penutup' || m === 'angka' || (m === 'susunan' && adaSusunan) || (m === 'digicam' && paket['qr-digicam']) || (m === 'bukutamu' && paket['buku-tamu-digital']) || (m === 'kuis' && paket['kuis-pengantin']);
  const kini = (p) => keadaan.find((k) => k.peran === p);

  function gambar() {
    const daftarPeran = ['utama', ...keadaan.map((k) => k.peran).filter((p) => p !== 'utama')];
    $('#peran').replaceChildren(...daftarPeran.map((p) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(p === peran));
      b.textContent = PERAN[p]; b.onclick = () => { peran = p; gambar(); }; return b;
    }));
    const aktif = kini(peran)?.mode || 'diam';
    $('#mode').replaceChildren(...Object.keys(MODE).filter(tersedia).map((m) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'tombol'; b.textContent = MODE[m];
      b.setAttribute('aria-pressed', String(m === aktif)); b.onclick = () => kirim(peran, m, b); return b;
    }));
    $('#pemenang').hidden = !undian;
    if (undian) { $('#p-nama').textContent = undian.nama; $('#p-hadiah').textContent = undian.hadiah; }
  }
  function terima(d) { if (!d) return; keadaan = d.keadaan || []; undian = d.undian || null; gambar(); }

  async function kirim(p, mode, tombol) {
    tombol?.classList.add('sibuk');
    try {
      let d = await rpc('layar_perintah', { p_slug: slug, p_code: kode, p_peran: p, p_mode: mode, p_versi: kini(p)?.versi ?? null, p_cmd: crypto.randomUUID() });
      if (d?.konflik) { terima(d); d = await rpc('layar_perintah', { p_slug: slug, p_code: kode, p_peran: p, p_mode: mode, p_versi: kini(p)?.versi ?? null, p_cmd: crypto.randomUUID() }); }
      terima(d); kabar(`${p === 'semua' ? 'Semua layar' : PERAN[p]}: ${MODE[mode]}`);
    } catch (e) { kabar(navigator.onLine ? e.message : 'Tidak ada internet. Coba lagi setelah sinyal kembali.'); }
    finally { tombol?.classList.remove('sibuk'); }
  }

  async function baca() {
    try { terima(await rpc('layar_baca', { p_slug: slug })); } catch {}
    setTimeout(baca, document.hidden ? 10000 : 2000);
  }

  $('#masuk').onsubmit = async (ev) => {
    ev.preventDefault();
    const k = $('#kode').value.trim().toLowerCase(), b = ev.submitter;
    b?.classList.add('sibuk'); $('#salah').hidden = true;
    try {
      // uji kode tanpa mengubah layar: perintah ke mode yang sedang tampil di layar utama
      terima(await rpc('layar_perintah', { p_slug: slug, p_code: k, p_peran: 'utama', p_mode: kini('utama')?.mode || 'diam', p_versi: kini('utama')?.versi ?? null, p_cmd: crypto.randomUUID() }));
      kode = k; try { localStorage.setItem(KUNCI, k); } catch {}
      mulai();
    } catch (e) { $('#salah').textContent = /kode kru/i.test(e.message) ? 'Kode kru salah. Minta kode perangkat acara ke pemilik.' : e.message; $('#salah').hidden = false; }
    finally { b?.classList.remove('sibuk'); }
  };
  $('#tenang').onclick = (ev) => kirim('semua', 'diam', ev.currentTarget); // kirim() menyimpan tombol sebelum await
  $('#undi').onsubmit = async (ev) => {
    ev.preventDefault();
    const b = ev.submitter; b?.classList.add('sibuk'); kabarUndi('');
    try {
      const w = await rpc('undian_tarik', { p_slug: slug, p_code: kode, p_hadiah: $('#hadiah').value.trim() });
      kabarUndi(`Pemenang ${w.hadiah}: ${w.nama}. Sisa tamu yang bisa diundi: ${w.sisa}.`);
      $('#hadiah').value = '';
      await kirim('semua', 'undian');
    } catch (e) { kabarUndi(e.message, true); } finally { b?.classList.remove('sibuk'); }
  };
  $('#batal').onclick = async (ev) => {
    const b = ev.currentTarget; // currentTarget kosong setelah await: simpan dulu
    if (!undian || !confirm(`Batalkan pemenang ${undian.nama}? Orang ini tidak akan diundi lagi.`)) return;
    b.classList.add('sibuk');
    try { await rpc('undian_batal', { p_slug: slug, p_code: kode, p_id: undian.id }); kabarUndi('Pemenang dibatalkan. Tarik lagi untuk hadiah yang sama.'); terima(await rpc('layar_baca', { p_slug: slug })); }
    catch (e) { kabarUndi(e.message, true); } finally { b.classList.remove('sibuk'); }
  };
  $('#keluar').onclick = () => { try { localStorage.removeItem(KUNCI); } catch {} location.reload(); };

  function mulai() { $('#masuk').hidden = true; $('#kendali').hidden = false; gambar(); baca(); }

  (async () => {
    if (!slug || !C.SUPABASE_URL) { $('#acara').textContent = 'Belum tersambung ke acara'; return window.DK_GAGAL($('#isi'), { taman: true, judul: 'Remotenya belum tahu acaranya', ket: 'Minta tautan remote ke pemilik. Tiap acara punya tautannya sendiri.' }); }
    try {
      const a = await rpc('get_event', { p_slug: slug });
      if (!a) throw new Error('x');
      paket = a.paket || {};
      adaSusunan = (a.rundown || []).some((r) => r?.title) || (a.schedule || []).some((x) => x?.title);
      $('#acara').textContent = (a.names || []).filter(Boolean).join(' & ') || a.label || slug;
    } catch { $('#acara').textContent = 'Acara belum bisa dimuat. Periksa internet.'; }
    try { terima(await rpc('layar_baca', { p_slug: slug })); } catch {}
    if (kode) mulai(); else { $('#masuk').hidden = false; $('#kode').focus(); }
  })();
})();
