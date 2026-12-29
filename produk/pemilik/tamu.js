// Tab "Tamu" di dasbor pemilik: daftar tamu (tambah, impor dari Excel, ubah, hapus), link undangan pribadi,
// kirim lewat WhatsApp dengan pesan personal, tanda "sudah dikirim", rekap RSVP, dan ekspor CSV.
// Data di tabel guests (RLS: hanya pemilik acara). Kode tamu dibuat di HP pemilik, 6 huruf/angka yang tidak membingungkan.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.filter((k) => k !== '' && k != null)); return e; };
  const D = () => window.DK_DASBOR;
  const HURUF = 'abcdefghjkmnpqrstuvwxyz23456789'; // no 0/o, 1/l/i: easy to read aloud and type
  const kodeBaru = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => HURUF[b % HURUF.length]).join('');
  const nomorWa = (v) => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('0')) d = `62${d.slice(1)}`; return /^[0-9]{8,15}$/.test(d) ? d : null; };
  const PESAN = 'Kepada Yth. {nama},\n\nDengan penuh rasa syukur, kami mengundang Anda ke acara {acara} {pengantin} pada {tanggal}.\n\nUndangan pribadi Anda:\n{link}\n\nMohon konfirmasi kehadiran melalui link tersebut. Terima kasih.';
  let a = null, tamu = [], rsvp = {}, datang = {}, cari = '';

  const linkTamu = (g) => new URL(`/u/${encodeURIComponent(a.style)}?e=${encodeURIComponent(a.slug)}&u=${g.code}`, location.href).href;
  function pesanUntuk(g) {
    const c = a.config || {};
    const j = window.DK_JADWAL(c, g.grp); // a guest who is not invited to the main event gets the date of the one they are invited to
    const hari = (v) => new Date(v).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Makassar' });
    const acara = Map.groupBy ? Map.groupBy(j.schedule.filter((s) => s?.start), (s) => hari(s.start)) : new Map(); // akad and resepsi on different days: name both
    const tgl = acara.size > 1 ? new Intl.ListFormat('id').format([...acara].map(([h, s]) => `${h} (${s.map((x) => x.title).filter(Boolean).join(', ')})`)) : j.date ? hari(j.date) : '';
    return (c.pesan_wa || PESAN).replaceAll('{nama}', g.name).replaceAll('{link}', linkTamu(g)).replaceAll('{acara}', (c.label || 'pernikahan').replace(/^undangan\s+/i, '').toLowerCase()) // "Undangan Pernikahan" -> "pernikahan"
      .replaceAll('{pengantin}', (c.names || []).join(' & ')).replaceAll('{tanggal}', tgl);
  }

  async function muatData() {
    const q = `event_id=eq.${a.id}`;
    [tamu] = await Promise.all([D().api(`/rest/v1/guests?${q}&select=*&order=name.asc&limit=2000`)]);
    const r = await D().api(`/rest/v1/rsvps?${q}&select=guest_id,attend,people,answers&limit=3000`).catch(() => D().api(`/rest/v1/rsvps?${q}&select=guest_id,attend,people&limit=3000`)).catch(() => []);
    rsvp = Object.fromEntries(r.filter((x) => x.guest_id).map((x) => [x.guest_id, x]));
    const k = await D().api(`/rest/v1/guestbook_checkins?${q}&select=guest_id,at&limit=3000`).catch(() => []);
    datang = Object.fromEntries(k.map((x) => [x.guest_id, x.at]));
  }

  async function simpanBaru(baris) {
    for (let coba = 0; coba < 3; coba++) {
      try {
        const data = baris.map((b) => ({ event_id: a.id, code: kodeBaru(), name: b.name, grp: b.grp || null, max_pax: b.max_pax || null, phone: b.phone || null }));
        return await D().api('/rest/v1/guests', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(data) });
      } catch (err) { if (!/duplicate|unique/i.test(err.message) || coba === 2) throw err; } // a code clash: draw new codes and try again
    }
  }
  function bacaBaris(teks) { // pasted from Excel (tab-separated) or CSV: Nama, Grup, Jumlah orang, No WA
    return teks.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => l.split(/\t|;|,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((x) => x.trim().replace(/^"|"$/g, '')))
      .filter(([n]) => n && !/^nama$/i.test(n))
      .map(([name, grp, jumlah, hp]) => ({ name: name.slice(0, 80), grp: grp || null, max_pax: Math.min(20, Math.max(1, parseInt(jumlah, 10) || 0)) || null, phone: nomorWa(hp) }));
  }

  function ringkas() {
    const hadir = tamu.filter((g) => rsvp[g.id]?.attend), tidak = tamu.filter((g) => rsvp[g.id] && !rsvp[g.id].attend);
    const kursi = hadir.reduce((s, g) => s + (rsvp[g.id].people || 1), 0);
    $('#tamu-ringkas').replaceChildren(...[`${tamu.length} tamu`, `${tamu.filter((g) => g.sent_at).length} sudah dikirim`, `${hadir.length} hadir (${kursi} orang)`, `${tidak.length} tidak hadir`, `${tamu.length - hadir.length - tidak.length} belum menjawab`]
      .map((t) => el('span', { textContent: t })));
  }
  function barisTamu(g) {
    const r = rsvp[g.id];
    const status = r ? (r.attend ? `hadir, ${r.people || 1} orang` : 'tidak hadir') : 'belum menjawab';
    const kirim = el('a', { className: 'tombol kecil utama', target: '_blank', rel: 'noopener', textContent: g.sent_at ? 'Kirim ulang WA' : 'Kirim WA',
      href: `https://wa.me/${g.phone || ''}?text=${encodeURIComponent(pesanUntuk(g))}` });
    kirim.onclick = async () => { // mark as sent (the owner sends it in WhatsApp; we only record the tap)
      try { await D().api(`/rest/v1/guests?id=eq.${g.id}`, { method: 'PATCH', body: JSON.stringify({ sent_at: new Date().toISOString() }) }); g.sent_at = new Date().toISOString(); setTimeout(gambar, 400); } catch {}
    };
    const salin = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Salin link' });
    salin.onclick = async () => { try { await navigator.clipboard.writeText(linkTamu(g)); salin.textContent = 'Tersalin'; } catch { prompt('Salin link ini:', linkTamu(g)); } };
    const ubah = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Ubah' });
    const hapus = el('button', { type: 'button', className: 'tombol kecil bahaya', textContent: 'Hapus' });
    hapus.onclick = async () => {
      if (!confirm(`Hapus ${g.name} dari daftar tamu? Link undangannya berhenti. RSVP, kehadiran, dan catatan hadiahnya ikut tersembunyi. Semuanya bisa dimunculkan lagi lewat Riwayat.`)) return;
      await D().api(`/rest/v1/guests?id=eq.${g.id}`, { method: 'DELETE' }); tamu = tamu.filter((x) => x.id !== g.id); gambar();
    };
    const li = el('li', { className: 'baris-tamu' },
      el('div', {}, el('b', { textContent: g.name }), el('span', { className: 'waktu', textContent: ` · ${[g.grp, g.max_pax ? `maks. ${g.max_pax} orang` : '', g.phone ? `+${g.phone}` : 'tanpa nomor WA'].filter(Boolean).join(' · ')}` })),
      el('div', { className: 'catatan' }, `RSVP: ${status}${g.sent_at ? ` · dikirim ${new Date(g.sent_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}` : ''} · kode ${g.code}`),
      el('div', { className: 'tombol-baris' }, kirim, salin, ubah, hapus));
    ubah.onclick = () => {
      const f = el('form', { className: 'balas-form' },
        el('label', {}, 'Nama', el('input', { name: 'nama', value: g.name, required: true, maxLength: 80 })),
        el('div', { className: 'dua' }, el('label', {}, 'Grup', el('input', { name: 'grp', value: g.grp || '', maxLength: 40 })), el('label', {}, 'Maks. orang', el('input', { name: 'max', type: 'number', min: 1, max: 20, value: g.max_pax || '' }))),
        el('label', {}, 'Nomor WhatsApp', el('input', { name: 'hp', type: 'tel', value: g.phone || '' })),
        el('div', { className: 'tombol-baris' }, el('button', { type: 'submit', className: 'tombol kecil utama', textContent: 'Simpan data tamu' }), el('button', { type: 'button', className: 'tombol kecil', textContent: 'Batal', onclick: () => gambar() })));
      f.onsubmit = async (e) => {
        e.preventDefault();
        const isi = { name: f.elements.nama.value.trim(), grp: f.elements.grp.value.trim() || null, max_pax: Math.min(20, Math.max(1, parseInt(f.elements.max.value, 10) || 0)) || null, phone: nomorWa(f.elements.hp.value) };
        if (f.elements.hp.value.trim() && !isi.phone) { alert('Nomor WhatsApp tidak valid. Contoh: 0812xxxxxxx'); return; }
        await D().api(`/rest/v1/guests?id=eq.${g.id}`, { method: 'PATCH', body: JSON.stringify(isi) }); Object.assign(g, isi); gambar();
      };
      li.replaceChildren(f); f.elements.nama.focus();
    };
    return li;
  }
  function gambar() {
    ringkas();
    const q = cari.toLowerCase();
    const rows = tamu.filter((g) => !q || [g.name, g.grp, g.code, g.phone].join(' ').toLowerCase().includes(q));
    $('#tamu-list').replaceChildren(...rows.map(barisTamu));
    $('#tamu-kosong').hidden = rows.length > 0;
  }
  function eksporCsv() {
    const tanya = a.config?.rsvp_tanya || [];
    const kol = ['Nama', 'Grup', 'Maks orang', 'No WA', 'Kode', 'Link undangan', 'RSVP', 'Jumlah hadir', 'Dikirim', 'Datang (hari H)', ...tanya.map((t) => t.label)];
    // Jawaban diisi tamu: awalan = + - @ diberi ' supaya Excel tidak menjalankannya sebagai rumus.
    const sel = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
    const isi = tamu.map((g) => { const r = rsvp[g.id]; return [g.name, g.grp, g.max_pax, g.phone ? `+${g.phone}` : '', g.code, linkTamu(g), r ? (r.attend ? 'hadir' : 'tidak hadir') : 'belum', r?.attend ? r.people : '', g.sent_at ? new Date(g.sent_at).toLocaleString('id-ID') : '', datang[g.id] ? new Date(datang[g.id]).toLocaleString('id-ID') : '', ...tanya.map((t) => r?.answers?.[t.id] ?? '')].map(sel).join(','); });
    const blob = new Blob(['﻿' + [kol.map(sel).join(','), ...isi].join('\n')], { type: 'text/csv;charset=utf-8' });
    const link = el('a', { href: URL.createObjectURL(blob), download: `tamu-${a.slug}.csv` }); document.body.append(link); link.click(); link.remove();
  }

  // Pintu Tamu (undangan-digital/supabase/pintu.sql): lock the invitation to the guests on this list, an optional shared code,
  // and the guests' requests for access, approved here (a personal code is made and sent by WhatsApp) or declined.
  // Shared code: always made here, never typed; same rule as pintu_kode in pintu.sql.
  function kodeBersama() {
    const H = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let k;
    do k = [...crypto.getRandomValues(new Uint32Array(10))].map((n) => H[n % H.length]).join(''); while (!/\d/.test(k) || !/[A-Z]/.test(k));
    return `${k.slice(0, 5)}-${k.slice(5)}`;
  }
  const kodeKuat = (k) => { const x = String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return x.length >= 10 && /\d/.test(x) && /[A-Z]/.test(x); };
  async function pintuBlok(status) {
    const p = { aktif: false, kode: '', wa: '', ...(a.config?.pintu || {}) };
    const aktif = el('input', { type: 'checkbox', checked: p.aktif === true });
    const kode = el('input', { name: 'pintu_kode', maxLength: 30, value: kodeKuat(p.kode) ? p.kode : '', placeholder: 'Belum ada kode', readOnly: true });
    const buatKode = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Buat kode baru', onclick: () => { kode.value = kodeBersama(); } });
    const tanpaKode = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Tanpa kode', onclick: () => { kode.value = ''; } });
    const wa = el('input', { name: 'pintu_wa', type: 'tel', value: p.wa || '', placeholder: '0812xxxxxxx' });
    const simpan = el('button', { type: 'submit', className: 'tombol utama', textContent: 'Simpan pengaturan pintu' });
    const form = el('form', {}, el('label', { className: 'centang' }, aktif, ' Kunci undangan: hanya tamu di daftar ini yang bisa membuka'),
      el('div', { className: 'pintu-dua' }, window.DK_KOSONG('jelas-santai', 'Terbuka', 'Siapa pun yang punya link bisa masuk.'), window.DK_KOSONG('jelas-jaga', 'Dikunci', 'Tamu di daftar langsung masuk. Orang lain hanya melihat sampulnya.')),
      window.DK_JELAS('Kalau link diteruskan ke orang lain', 'Link pribadi tiap tamu tetap langsung terbuka. Orang yang membuka link umum atau link yang diteruskan hanya melihat nama dan tanggal, lalu bisa memasukkan kode bersama atau minta izin ke kamu. Alamat, rekening, galeri, dan RSVP tidak tampil untuk mereka.'),
      el('label', {}, 'Kode bersama (opsional)', kode), el('div', { className: 'tombol-baris' }, buatKode, tanpaKode),
      window.DK_JELAS('Kode baru mematikan kode lama', 'Untuk grup yang dikirimi satu link umum. Tamu mengetik kode ini dan namanya, lalu otomatis masuk daftar tamu dengan grup "Kode bersama". Pilih "Tanpa kode" kalau semua tamu harus minta izin. Kode baru berlaku setelah disimpan.'),
      el('label', {}, 'WhatsApp pengantin untuk permintaan izin (opsional)', wa), simpan);
    form.onsubmit = async (e) => {
      e.preventDefault();
      const nomor = wa.value.trim() ? nomorWa(wa.value) : '';
      if (nomor === null) { status.textContent = 'Nomor WhatsApp tidak valid. Contoh: 0812xxxxxxx'; return; }
      simpan.disabled = true;
      try { a = await D().simpanIsi({ pintu: { aktif: aktif.checked, kode: kode.value.trim().slice(0, 30), wa: nomor || '' } }); status.textContent = aktif.checked ? 'Undangan dikunci untuk tamu terdaftar.' : 'Kunci undangan dimatikan.'; }
      catch (err) { status.textContent = `Gagal menyimpan: ${err.message}`; } finally { simpan.disabled = false; }
    };
    const daftar = el('ul', { className: 'daftar' }), catatan = el('p', { className: 'catatan' });
    const rpc = (fn, body) => D().api(`/rest/v1/rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) });
    async function muatMinta() {
      let m = [];
      try { m = await D().api(`/rest/v1/pintu_minta?event_id=eq.${a.id}&select=*&order=created_at.desc&limit=200`); }
      catch { catatan.textContent = 'Daftar permintaan belum tersedia: jalankan PERBARUI.sql di Supabase dulu.'; daftar.replaceChildren(); return; }
      const baru = m.filter((x) => x.status === 'baru');
      catatan.textContent = m.length ? `${baru.length} permintaan menunggu, ${m.length - baru.length} sudah dijawab.` : 'Belum ada permintaan izin.';
      daftar.replaceChildren(...m.slice(0, 60).map((x) => {
        const waktu = new Date(x.created_at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const li = el('li', {}, el('div', {}, el('b', { textContent: x.name })), el('div', { className: 'meta', textContent: `+${x.phone} · ${waktu}${x.status === 'baru' ? '' : x.status === 'disetujui' ? ' · disetujui' : ' · ditolak'}` }),
          x.note ? el('div', { className: 'meta', textContent: `"${x.note}"` }) : '');
        if (x.status !== 'baru') return li;
        const ya = el('button', { type: 'button', className: 'tombol utama kecil', textContent: 'Setujui & kirim link' });
        const tidak = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Tolak' });
        ya.onclick = async () => {
          ya.disabled = tidak.disabled = true;
          const jendela = window.open('', '_blank'); // opened inside the tap, so the phone does not block the WhatsApp tab
          try {
            const code = await rpc('pintu_setujui', { p_id: x.id });
            const g = { name: x.name, code };
            const link = `https://wa.me/${x.phone}?text=${encodeURIComponent(pesanUntuk(g))}`;
            if (jendela) { jendela.location.href = link; status.textContent = `${x.name} disetujui dan masuk daftar tamu.`; }
            else status.replaceChildren(`${x.name} disetujui, tapi WhatsApp belum terbuka. `, el('a', { href: link, target: '_blank', rel: 'noopener', textContent: 'Kirim link sekarang' })); // popup blocked: link still has to reach the guest
            await muatData(); gambar(); await muatMinta();
          } catch (err) { jendela?.close(); status.textContent = `Gagal menyetujui: ${err.message}`; ya.disabled = tidak.disabled = false; }
        };
        tidak.onclick = async () => {
          if (!confirm(`Tolak permintaan ${x.name}?`)) return;
          tidak.disabled = ya.disabled = true;
          try { await rpc('pintu_tolak', { p_id: x.id }); await muatMinta(); } catch (err) { status.textContent = `Gagal: ${err.message}`; tidak.disabled = ya.disabled = false; }
        };
        li.append(el('div', { className: 'tombol-baris' }, ya, tidak));
        return li;
      }));
    }
    await muatMinta();
    return el('details', { className: 'kartu pintu-tamu', open: p.aktif === true }, el('summary', { textContent: `Pintu tamu${p.aktif ? ' · terkunci' : ''}` }),
      form, el('h3', { textContent: 'Permintaan izin' }), catatan, daftar);
  }

  // Halaman pengantin (undangan-digital/tamu-catin): a new PIN, shown once, with the message that carries it to the couple.
  function catinBlok() {
    const hasil = el('div', { role: 'status' }), ganti = el('input', { type: 'checkbox' }), buat = el('button', { type: 'button', className: 'tombol utama', textContent: 'Buat PIN baru' });
    buat.onclick = async () => {
      buat.disabled = true;
      try {
        const [r, [p]] = [await D().api('/rest/v1/rpc/catin_pin_buat', { method: 'POST', body: JSON.stringify({ p_event: a.id, p_link_baru: ganti.checked }) }), await D().api(`/rest/v1/pesanan?event_id=eq.${a.id}&select=klien_wa`)];
        const link = new URL(`../undangan-digital/tamu-catin/#t=${r.token}`, location.href).href;
        const teks = `Halo ${(a.config?.names || []).join(' & ')}, ini halaman daftar tamu undangan kalian:\n${link}\n\nPIN: ${r.pin}\n\nDi sana kalian bisa menulis nama tamu, memilih akad atau resepsi, lalu mengirim undangannya lewat WhatsApp. Pesan ini jangan diteruskan ke orang lain, ya.`;
        const salin = el('button', { type: 'button', className: 'tombol', textContent: 'Salin pesan' });
        salin.onclick = async () => { try { await navigator.clipboard.writeText(teks); salin.textContent = 'Tersalin'; } catch { prompt('Salin pesan ini:', teks); } };
        hasil.replaceChildren(el('p', {}, 'PIN: ', el('b', { className: 'pin-catin', textContent: r.pin })), el('p', { className: 'catatan', textContent: `PIN hanya tampil sekarang. PIN lama sudah mati.${ganti.checked ? ' Link lama juga mati, kirim yang baru ini.' : ''}` }),
          el('div', { className: 'tombol-baris' }, el('a', { className: 'tombol utama', target: '_blank', rel: 'noopener', textContent: 'Kirim ke pengantin lewat WA', href: `https://wa.me/${nomorWa(p?.klien_wa) || ''}?text=${encodeURIComponent(teks)}` }), salin));
        ganti.checked = false;
      } catch (err) { hasil.replaceChildren(el('p', { className: 'catatan', textContent: /pesanan/i.test(err.message) ? 'Acara ini belum punya pesanan. Buat dulu di tab Uang, lalu kembali ke sini.' : `PIN belum jadi: ${err.message}` })); }
      finally { buat.disabled = false; }
    };
    const j = (g) => JSON.stringify(window.DK_JADWAL(a.config || {}, g).schedule);
    return el('details', { className: 'kartu', id: 'blok-catin' }, el('summary', { textContent: 'Pengantin mengurus tamunya sendiri' }),
      window.DK_JELAS('Dibuka pengantin dengan PIN', 'Mereka membuka link tagihannya, lalu menulis tamu dan mengirim undangan sendiri. Tagihan dan isi undangan tidak bisa mereka ubah dari sana.'),
      j('akad') === j('teman') ? window.DK_JELAS('Semua tamu melihat jadwal yang sama', 'Kalau mau ada tamu akad saja atau resepsi saja, atur di Isi undangan: Akad untuk kelompok akad dan keluarga, Resepsi untuk kelompok teman dan keluarga.') : '',
      el('label', { className: 'centang' }, ganti, ' Link tagihan bocor, buat link baru juga'), el('div', { className: 'tombol-baris' }, buat), hasil);
  }

  async function muat(acara) {
    a = acara;
    const wadah = $('#tamu-undangan');
    wadah.replaceChildren(el('p', { className: 'catatan', textContent: 'Memuat daftar tamu…' }));
    // suggest groups already used, so "keluarga" and "Kelurga" do not become two groups
    wadah.addEventListener('focusin', (e) => {
      if (e.target.name !== 'grp') return;
      let d = $('#daftar-grup'); if (!d) document.body.append(d = el('datalist', { id: 'daftar-grup' }));
      const c = a.config || {}; d.replaceChildren(...[...new Set([...tamu.map((g) => g.grp), ...[...(c.schedule || []), ...(c.rundown || [])].flatMap((x) => x?.groups || [])].filter(Boolean))].map((v) => new Option(v, v)));
      e.target.setAttribute('list', 'daftar-grup');
    });
    try { await muatData(); } catch (err) { wadah.replaceChildren(el('p', { className: 'catatan', textContent: `Gagal memuat daftar tamu: ${err.message}` })); return; }
    const status = el('p', { className: 'catatan', role: 'status' });
    const tambah = el('form', {},
      el('label', {}, 'Nama tamu (seperti di undangan)', el('input', { name: 'nama', required: true, maxLength: 80, placeholder: 'Bapak Rudi & Keluarga' })),
      el('div', { className: 'dua' }, el('label', {}, 'Grup (opsional)', el('input', { name: 'grp', maxLength: 40, placeholder: 'keluarga, kantor, vip' })), el('label', {}, 'Maks. orang', el('input', { name: 'max', type: 'number', min: 1, max: 20, placeholder: '2' }))),
      el('label', {}, 'Nomor WhatsApp (opsional)', el('input', { name: 'hp', type: 'tel', placeholder: '0812xxxxxxx' })),
      el('button', { type: 'submit', className: 'tombol utama', textContent: 'Tambah tamu' }));
    // Pekerjaan harian (tambah & daftar tamu) di atas; pengaturan yang jarang diubah dilipat di bawah.
    const tambahBlok = el('details', { className: 'kartu blok-tambah', open: !tamu.length }, el('summary', { className: 'tambah-tamu', textContent: 'Tambah tamu' }), tambah);
    tambah.onsubmit = async (e) => {
      e.preventDefault();
      const b = { name: tambah.elements.nama.value.trim(), grp: tambah.elements.grp.value.trim() || null, max_pax: Math.min(20, Math.max(1, parseInt(tambah.elements.max.value, 10) || 0)) || null, phone: nomorWa(tambah.elements.hp.value) };
      if (tambah.elements.hp.value.trim() && !b.phone) { status.textContent = 'Nomor WhatsApp tidak valid. Contoh: 0812xxxxxxx'; return; }
      try { tamu.push(...await simpanBaru([b])); tamu.sort((x, y) => x.name.localeCompare(y.name)); tambah.reset(); status.textContent = `${b.name} ditambahkan.`; gambar(); }
      catch (err) { status.textContent = `Gagal menambah: ${err.message}`; }
    };
    const tempel = el('textarea', { rows: 5, placeholder: 'Bapak Rudi & Keluarga\tkeluarga\t4\t0812xxxxxxx\nIbu Sari\tkantor\t2' });
    const fileCsv = el('input', { type: 'file', accept: '.csv,text/csv', className: 'sembunyi' });
    const impor = async (teks) => {
      const baris = bacaBaris(teks);
      if (!baris.length) { status.textContent = 'Tidak ada baris yang bisa dibaca.'; return; }
      if (!confirm(`Tambahkan ${baris.length} tamu?`)) return;
      status.textContent = 'Mengimpor…';
      try { for (let i = 0; i < baris.length; i += 200) tamu.push(...await simpanBaru(baris.slice(i, i + 200))); tamu.sort((x, y) => x.name.localeCompare(y.name)); tempel.value = ''; status.textContent = `${baris.length} tamu diimpor.`; gambar(); }
      catch (err) { status.textContent = `Gagal mengimpor: ${err.message}`; }
    };
    fileCsv.onchange = async () => { const f = fileCsv.files[0]; if (f) await impor(await f.text()); fileCsv.value = ''; };
    const imporBlok = el('details', { className: 'kartu' }, el('summary', { textContent: 'Impor banyak tamu dari Excel atau CSV' }),
      window.DK_JELAS('Urutan kolom: Nama, Grup, Jumlah, WA', 'Salin kolom dari Excel lalu tempel di sini. Hanya Nama yang wajib.'),
      tempel, el('div', { className: 'tombol-baris' }, el('button', { type: 'button', className: 'tombol utama', textContent: 'Impor dari tempelan', onclick: () => impor(tempel.value) }),
        el('button', { type: 'button', className: 'tombol', textContent: 'Pilih file CSV', onclick: () => fileCsv.click() })), fileCsv);
    const templat = el('textarea', { rows: 7, value: a.config?.pesan_wa || PESAN });
    const pesanBlok = el('details', { className: 'kartu' }, el('summary', { textContent: 'Atur pesan WhatsApp' }),
      window.DK_JELAS('{nama} dan {link} terisi otomatis', 'Yang diganti otomatis: {nama}, {link}, {acara}, {pengantin}, {tanggal}.'), templat,
      el('div', { className: 'tombol-baris' }, el('button', { type: 'button', className: 'tombol utama', textContent: 'Simpan pesan', onclick: async (e) => {
        e.target.disabled = true; try { a = await D().simpanIsi({ pesan_wa: templat.value.trim() || undefined }); status.textContent = 'Pesan WhatsApp disimpan.'; gambar(); } catch (err) { status.textContent = `Gagal: ${err.message}`; } finally { e.target.disabled = false; }
      } }), el('button', { type: 'button', className: 'tombol', textContent: 'Kembalikan pesan bawaan', onclick: () => { templat.value = PESAN; } })));
    const kolomCari = el('input', { type: 'search', placeholder: 'Cari nama, grup, kode, atau nomor', ariaLabel: 'Cari tamu', oninput: (e) => { cari = e.target.value; gambar(); } });
    wadah.replaceChildren(
      el('div', { className: 'baris-judul' }, el('h2', { textContent: 'Daftar tamu' }), el('button', { type: 'button', className: 'tombol kecil', textContent: 'Unduh CSV', onclick: eksporCsv })),
      el('div', { id: 'tamu-ringkas', className: 'ringkas' }), status, tambahBlok, catinBlok(),
      el('label', { className: 'cari' }, 'Cari tamu', kolomCari),
      el('ul', { id: 'tamu-list', className: 'daftar' }), el('p', { id: 'tamu-kosong', className: 'catatan', hidden: true, textContent: 'Belum ada tamu. Tambah satu per satu atau impor dari Excel.' }),
      el('h3', { className: 'sub-judul', textContent: 'Pengaturan tamu' }), await pintuBlok(status), imporBlok, pesanBlok);
    gambar();
  }
  window.DK_TAMU = { muat };
})();
