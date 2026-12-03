-- drumStudy without login (Uriya, 2026-12-03): anyone with the link can view and edit songs, sheets and exercise saves.
-- Scope is drumStudy only: tables drum_* and storage folder drum/. TripAtlas (trip_* tables, storage trip/) stays private.
-- Plain statements only (no DO blocks). Safe to re-run.

grant usage on schema stavihub to anon, authenticated;

-- songs + sheet files
grant select, insert, update, delete on stavihub.drum_songs to anon, authenticated;
grant select, insert, update, delete on stavihub.drum_files to anon, authenticated;
grant usage, select on all sequences in schema stavihub to anon, authenticated;

drop policy if exists "allowed users read" on stavihub.drum_songs;
drop policy if exists "allowed users add" on stavihub.drum_songs;
drop policy if exists "allowed users edit" on stavihub.drum_songs;
drop policy if exists "allowed users remove" on stavihub.drum_songs;
drop policy if exists "public all" on stavihub.drum_songs;
create policy "public all" on stavihub.drum_songs for all to anon, authenticated using (true) with check (true);

drop policy if exists "allowed users read" on stavihub.drum_files;
drop policy if exists "allowed users add" on stavihub.drum_files;
drop policy if exists "allowed users edit" on stavihub.drum_files;
drop policy if exists "allowed users remove" on stavihub.drum_files;
drop policy if exists "public all" on stavihub.drum_files;
create policy "public all" on stavihub.drum_files for all to anon, authenticated using (true) with check (true);

-- saved tempos of the home-screen exercises (one row per exercise)
create table if not exists stavihub.drum_practice (
  id text primary key,
  bpm int not null,
  best int,
  count int not null default 1,
  saved_at timestamptz not null default now()
);
alter table stavihub.drum_practice enable row level security;
grant select, insert, update, delete on stavihub.drum_practice to anon, authenticated;
drop policy if exists "public all" on stavihub.drum_practice;
create policy "public all" on stavihub.drum_practice for all to anon, authenticated using (true) with check (true);

-- storage: only the drum/ folder of the bucket is open (trip/ photos stay private)
drop policy if exists "drum folder public read" on storage.objects;
drop policy if exists "drum folder public add" on storage.objects;
drop policy if exists "drum folder public edit" on storage.objects;
drop policy if exists "drum folder public remove" on storage.objects;
create policy "drum folder public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'stavihub' and (storage.foldername(name))[1] = 'drum');
create policy "drum folder public add" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'stavihub' and (storage.foldername(name))[1] = 'drum');
create policy "drum folder public edit" on storage.objects for update to anon, authenticated
  using (bucket_id = 'stavihub' and (storage.foldername(name))[1] = 'drum');
create policy "drum folder public remove" on storage.objects for delete to anon, authenticated
  using (bucket_id = 'stavihub' and (storage.foldername(name))[1] = 'drum');

notify pgrst, 'reload schema';

-- check: anon must have 4 privileges on each of the 3 tables
select table_name, string_agg(privilege_type, ', ' order by privilege_type) as anon_privileges
from information_schema.role_table_grants
where table_schema = 'stavihub' and grantee = 'anon' and table_name like 'drum_%'
group by table_name order by table_name;
