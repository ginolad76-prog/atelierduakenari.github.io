-- Tiruan minimal lingkungan Supabase untuk tes lokal (PGlite). TIDAK dijalankan di Supabase asli.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text unique, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
-- Login 2 langkah: isi token (aal) dan daftar authenticator. Uji lama menggambarkan akun yang sudah memasukkan kode, jadi
-- bawaannya aal2; uji yang memeriksa pintunya sendiri (supabase/uji-masuk.mjs) mengisi request.jwt.claim.aal.
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid not null, status text not null default 'verified');
create function auth.jwt() returns jsonb language sql stable as $$
  select case when auth.uid() is null then null
    else jsonb_build_object('sub', auth.uid(), 'aal', coalesce(nullif(current_setting('request.jwt.claim.aal', true), ''), 'aal2')) end
$$;
grant execute on function auth.jwt() to anon, authenticated, service_role;
