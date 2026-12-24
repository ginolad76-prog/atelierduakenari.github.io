-- Membatalkan catin.sql dan bagian Pantau/Kunci di pintu.sql (project bersama, schema kenari). Daftar tamu, RSVP, dan ucapan tetap ada.
-- Yang hilang: PIN pengantin, catatan HP, batas HP per tamu, tanda pengingat. undangan__kunci tetap ada (selalu "tidak") karena dipakai get_event.
create or replace function kenari.undangan__kunci(p_event uuid) returns boolean language sql stable security definer set search_path = kenari as $$ select false $$;
-- get_wishes kembali ke isi schema.sql (tanpa syarat HP)
create or replace function kenari.get_wishes(p_slug text, p_code text default null)
returns table("id" uuid, "name" text, "text" text, "at" timestamptz, "attend" text, "reply" text, "reply_at" timestamptz, "likes" int)
language sql stable security definer set search_path = kenari as $$
  select w.id, case when w.anon then null else w.name end, w.body, w.created_at,
         (select case when r.attend then 'yes' else 'no' end from rsvps r
           where r.event_id = w.event_id and ((w.guest_id is not null and r.guest_id = w.guest_id)
              or (w.guest_id is null and r.guest_id is null and lower(r.name) = lower(w.name))) limit 1),
         w.reply, w.reply_at, w.likes
  from wishes w join events e on e.id = w.event_id
  where e.slug = p_slug and e.status = 'live' and not w.hidden
    and (coalesce(e.config->'pintu'->>'aktif', 'false') <> 'true'
      or exists (select 1 from guests g where g.event_id = e.id and g.code = lower(p_code)))
  order by w.created_at desc limit 200;
$$;
drop trigger if exists hp_jaga on kenari.rsvps;
drop trigger if exists hp_jaga on kenari.wishes;
drop trigger if exists hp_jaga on kenari.gift_confirms;
drop function if exists kenari.hp_jaga(), kenari.undangan_buka(text,text,text,text), kenari.tamu_kirim(text,text,text,text,jsonb),
  kenari.tamu_ucapan(text,text,text), kenari.catin_ada(text), kenari.catin_data(text,text), kenari.catin_ubah(text,text,text,jsonb), kenari.catin_pin_buat(uuid,boolean), kenari.catin__cek(text,text), kenari.catin__isi(uuid), kenari.catin__tutup(uuid);
drop table if exists kenari.catin_akses, kenari.tamu_hp, kenari.tamu_atur, kenari.undangan_atur;
