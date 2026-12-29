-- Membatalkan Cek Barang tahap 2 (Atelier Dua Kenari) TANPA menghapus data: isi cb_riwayat, cb_setelan, dan kolom satuan tetap tersimpan.
-- Kembalikan dulu tampilannya ke versi lama, baru jalankan ini. Hidupkan lagi: jalankan ulang berkas tahap 2.
drop trigger if exists cb_riwayat on public.cb_tas;
drop trigger if exists cb_riwayat on public.cb_barang;
drop trigger if exists cb_riwayat on public.cb_jadwal;
drop trigger if exists cb_riwayat on public.cb_setelan;
drop function if exists public.cb_setelan_simpan(boolean, text), public.cb__riwayat_nilai(text, jsonb), public.cb_riwayat_daftar(), public.cb_riwayat_kembalikan(bigint), public.cb_urutkan(text, uuid[]), public.cb__riwayat();
create or replace function public.cb_data(p_kode text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s record;
begin
  s := public.cb__siapa(p_kode);
  return jsonb_build_object(
    'nama', s.nama, 'sekarang', now(),
    'jadwal', (select coalesce(jsonb_agg(jsonb_build_object('id', j.id, 'nama', j.nama) order by j.urut, j.nama), '[]') from cb_jadwal j where j.aktif),
    'tas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nama', t.nama, 'tempat', t.tempat,
              'terakhir', (select max(c.waktu) from cb_cek c where c.tas_id = t.id),
              'barang', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'nama', b.nama, 'jumlah', b.jumlah, 'catatan', b.catatan) order by b.urut, b.nama), '[]')
                           from cb_barang b where b.tas_id = t.id and not b.arsip)) order by t.urut, t.nama), '[]')
            from cb_tas t where not t.arsip),
    'acara', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id,
                'nama', coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(case when jsonb_typeof(e.config->'names') = 'array' then e.config->'names' else '[]' end)), ' & '), ''), e.slug),
                'tanggal', e.config->>'date') order by e.config->>'date'), '[]')
              from events e
              where e.status <> 'archived' and e.config->>'date' ~ '^\d{4}-\d{2}-\d{2}'
                and (left(e.config->>'date', 10))::date between (now() at time zone 'Asia/Makassar')::date - 2 and (now() at time zone 'Asia/Makassar')::date + 7));
end $$;
