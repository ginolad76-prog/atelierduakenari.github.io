-- Batalkan "Kembalikan aman" (29 Des 2026): riwayat dan Kembalikan kembali ke bentuk 29 Des 2026 siang (Undangan, dengan ganti tema). Schema kenari di project bersama.
-- Tamu yang sedang tersembunyi kehilangan simpanan jawabannya, jadi berkas ini berhenti sendiri kalau masih ada. Munculkan dulu lewat Riwayat.
begin;
do $$ begin
  if exists (select 1 from kenari.tamu_arsip where milik <> '[]') then raise exception 'Masih ada tamu tersembunyi yang punya jawaban. Munculkan dulu lewat Riwayat.'; end if;
end $$;
drop trigger if exists tamu_arsipkan on kenari.guests;
drop function if exists kenari.riwayat_daftar(uuid), kenari.riwayat_kembalikan(bigint, jsonb), kenari.tamu__munculkan(uuid), kenari.tamu__arsipkan(),
  kenari.tamu__milik(regclass, uuid[]), kenari.riwayat__kini(kenari.riwayat), kenari.riwayat__sorot(kenari.riwayat, jsonb);
drop table if exists kenari.tamu_arsip;
create or replace function kenari.riwayat_daftar(p_event uuid) returns table (id bigint, oleh uuid, oleh_nama text, oleh_jenis text, bagian text, baris uuid,
  sebelum jsonb, sesudah jsonb, dikembalikan_dari bigint, dibuat timestamptz)
language plpgsql stable security definer set search_path = kenari as $$
begin
  if not kenari.boleh_acara(p_event) then raise exception 'Tidak boleh melihat acara ini' using errcode = '42501'; end if;
  return query select r.id, r.oleh, coalesce(nullif(s.nama, ''), case when kenari.is_pemilik() then u.email::text end, r.oleh_jenis) /* email hanya untuk pemilik */, r.oleh_jenis, r.bagian, r.baris, r.sebelum, r.sesudah, r.dikembalikan_dari, r.dibuat
    from kenari.riwayat r left join kenari.staf s on s.user_id = r.oleh left join auth.users u on u.id = r.oleh
    where r.event_id = p_event order by r.dibuat desc, r.id desc limit 500;
end $$;

-- Kembalikan satu baris riwayat ke isi "sebelum". Kembalikan sendiri ikut tercatat (dikembalikan_dari), jadi bisa dibatalkan.
create or replace function kenari.riwayat_kembalikan(p_id bigint) returns void
language plpgsql volatile security definer set search_path = kenari as $$
declare r kenari.riwayat; k text;
begin
  select * into r from kenari.riwayat where id = p_id;
  if r.id is null or not kenari.boleh_acara(r.event_id) then raise exception 'Tidak boleh mengubah acara ini' using errcode = '42501'; end if;
  perform set_config('kenari.kembali', r.id::text, true);
  if r.bagian like 'config.%' then
    k := substr(r.bagian, 8);
    update kenari.events set config = case when r.sebelum is null then config - k else jsonb_set(config, array[k], r.sebelum, true) end where id = r.event_id;
  elsif r.bagian = 'status' then
    update kenari.events set status = r.sebelum #>> '{}' where id = r.event_id;
  elsif r.bagian = 'style' then
    -- tema dan warnanya diganti dalam satu simpanan (waktu tercatat sama), jadi keduanya kembali bersama
    update kenari.events e set style = r.sebelum #>> '{}',
        config = case when w.id is null then e.config when w.sebelum is null then e.config - 'theme' else jsonb_set(e.config, '{theme}', w.sebelum, true) end
      from (select 1) x left join kenari.riwayat w on w.event_id = r.event_id and w.bagian = 'config.theme' and w.dibuat = r.dibuat
      where e.id = r.event_id;
  elsif r.bagian = 'tamu' then
    if r.sebelum is null then
      delete from kenari.guests where id = r.baris and event_id = r.event_id;
    elsif exists (select 1 from kenari.guests where id = r.baris) then
      update kenari.guests g set code = x.code, name = x.name, grp = x.grp, max_pax = x.max_pax, phone = x.phone, sent_at = x.sent_at
        from jsonb_populate_record(null::kenari.guests, r.sebelum) x where g.id = r.baris and g.event_id = r.event_id;
    else
      insert into kenari.guests select * from jsonb_populate_record(null::kenari.guests, r.sebelum) x where x.event_id = r.event_id;
    end if;
  else
    raise exception 'Bagian ini tidak bisa dikembalikan' using errcode = '22023';
  end if;
  perform set_config('kenari.kembali', '', true);
end $$;

create or replace function kenari.riwayat_bersihkan() returns integer
language plpgsql volatile security definer set search_path = kenari as $$
declare n integer;
begin
  if not kenari.is_pemilik() then raise exception 'Hanya pemilik' using errcode = '42501'; end if;
  delete from kenari.riwayat r using kenari.events e
    where e.id = r.event_id and (e.config ->> 'date') is not null
      and left(e.config ->> 'date', 10) ~ '^\d{4}-\d{2}-\d{2}$' and left(e.config ->> 'date', 10)::date < current_date - 60;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function kenari.riwayat_daftar(uuid), kenari.riwayat_kembalikan(bigint) from anon, public;
grant execute on function kenari.riwayat_daftar(uuid), kenari.riwayat_kembalikan(bigint) to authenticated;
commit;
