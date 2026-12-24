-- Membatalkan catin.sql dan bagian Pantau/Kunci di pintu.sql (project bersama, schema kenari). Daftar tamu, RSVP, dan ucapan tetap ada.
-- Yang hilang: PIN pengantin, catatan HP, batas HP per tamu, tanda pengingat. undangan__kunci tetap ada (selalu "tidak") karena dipakai get_event.
create or replace function kenari.undangan__kunci(p_event uuid) returns boolean language sql stable security definer set search_path = kenari as $$ select false $$;
drop trigger if exists hp_jaga on kenari.rsvps;
drop trigger if exists hp_jaga on kenari.wishes;
drop trigger if exists hp_jaga on kenari.gift_confirms;
drop function if exists kenari.hp_jaga(), kenari.undangan_buka(text,text,text,text), kenari.tamu_kirim(text,text,text,text,jsonb),
  kenari.catin_data(text,text), kenari.catin_ubah(text,text,text,jsonb), kenari.catin_pin_buat(uuid,boolean), kenari.catin__cek(text,text), kenari.catin__isi(uuid), kenari.catin__tutup(uuid);
drop table if exists kenari.catin_akses, kenari.tamu_hp, kenari.tamu_atur, kenari.undangan_atur;
