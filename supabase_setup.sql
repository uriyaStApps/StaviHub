-- StaviHub: schema stavihub in the shared uriyaStApps Supabase project.
-- One schema for the whole hub; every sub-site (drumStudy, later Trips...) uses its own tables with a prefix (drum_, trips_...).
-- Google sign-in + allow-list (allowed_users). Safe to re-run.

create schema if not exists stavihub;
grant usage on schema stavihub to anon, authenticated;

-- ---------- usage log (insert-only from the browser) ----------
create table if not exists stavihub.usage_logs (
  id bigint generated always as identity primary key,
  visited_at timestamptz not null default now(),
  visitor_name text,
  action text not null default 'page_view'
);
alter table stavihub.usage_logs enable row level security;
drop policy if exists "anyone can insert logs" on stavihub.usage_logs;
create policy "anyone can insert logs" on stavihub.usage_logs for insert to anon, authenticated with check (true);
grant insert on stavihub.usage_logs to anon, authenticated;

-- ---------- allowed users (for now only Uriya; add family members here later) ----------
create table if not exists stavihub.allowed_users (
  email text primary key,
  full_name text,
  is_admin boolean not null default false,
  added_at timestamptz not null default now()
);
insert into stavihub.allowed_users (email, full_name, is_admin) values
  ('uriya19@gmail.com', 'אוריה', true)
  on conflict (email) do update set is_admin = true;

create or replace function stavihub.is_allowed() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (select 1 from stavihub.allowed_users
                 where lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
$$;
revoke all on function stavihub.is_allowed() from public;
grant execute on function stavihub.is_allowed() to authenticated;

alter table stavihub.allowed_users enable row level security;
drop policy if exists "see own row" on stavihub.allowed_users;
create policy "see own row" on stavihub.allowed_users for select to authenticated
  using (lower(email) = lower(auth.jwt() ->> 'email'));
grant select on stavihub.allowed_users to authenticated;

-- ---------- drumStudy: songs ----------
create table if not exists stavihub.drum_songs (
  id bigint generated always as identity primary key,
  title text not null,
  artist text,
  youtube_url text,
  bpm int,
  status text not null default 'learning' check (status in ('wishlist', 'learning', 'known')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- drumStudy: sheet-music files (in storage bucket "stavihub", folder drum/) ----------
create table if not exists stavihub.drum_files (
  id bigint generated always as identity primary key,
  song_id bigint references stavihub.drum_songs(id) on delete set null,  -- optional: a sheet can stand alone
  title text not null,
  path text not null unique,       -- path inside the bucket
  mime text,
  size_bytes bigint,
  created_at timestamptz not null default now()
);
create index if not exists drum_files_song_idx on stavihub.drum_files (song_id);

create or replace function stavihub.touch() returns trigger
  language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists drum_songs_touch on stavihub.drum_songs;
create trigger drum_songs_touch before update on stavihub.drum_songs for each row execute function stavihub.touch();

-- only signed-in allowed users see or change anything; anon gets nothing
do $$
declare t text;
begin
  foreach t in array array['drum_songs', 'drum_files'] loop
    execute format('alter table stavihub.%I enable row level security', t);
    execute format('drop policy if exists "allowed users read" on stavihub.%I', t);
    execute format('drop policy if exists "allowed users add" on stavihub.%I', t);
    execute format('drop policy if exists "allowed users edit" on stavihub.%I', t);
    execute format('drop policy if exists "allowed users remove" on stavihub.%I', t);
    execute format('create policy "allowed users read" on stavihub.%I for select to authenticated using (stavihub.is_allowed())', t);
    execute format('create policy "allowed users add" on stavihub.%I for insert to authenticated with check (stavihub.is_allowed())', t);
    execute format('create policy "allowed users edit" on stavihub.%I for update to authenticated using (stavihub.is_allowed()) with check (stavihub.is_allowed())', t);
    execute format('create policy "allowed users remove" on stavihub.%I for delete to authenticated using (stavihub.is_allowed())', t);
    execute format('grant select, insert, update, delete on stavihub.%I to authenticated', t);
  end loop;
end $$;

-- Explicit grants again, outside the DO block: with "Automatically expose new tables" OFF in Data API settings,
-- the DO-block grants did not stick (2026-11-27: authenticated got 42501 on drum_songs). Safe to re-run.
grant usage on schema stavihub to authenticated;
grant select, insert, update, delete on stavihub.drum_songs, stavihub.drum_files to authenticated;
grant usage, select on all sequences in schema stavihub to authenticated;

-- ---------- storage: private bucket for files (50 MB per file) ----------
insert into storage.buckets (id, name, public, file_size_limit)
  values ('stavihub', 'stavihub', false, 52428800)
  on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "stavihub allowed read" on storage.objects;
drop policy if exists "stavihub allowed add" on storage.objects;
drop policy if exists "stavihub allowed edit" on storage.objects;
drop policy if exists "stavihub allowed remove" on storage.objects;
create policy "stavihub allowed read" on storage.objects for select to authenticated
  using (bucket_id = 'stavihub' and stavihub.is_allowed());
create policy "stavihub allowed add" on storage.objects for insert to authenticated
  with check (bucket_id = 'stavihub' and stavihub.is_allowed());
create policy "stavihub allowed edit" on storage.objects for update to authenticated
  using (bucket_id = 'stavihub' and stavihub.is_allowed());
create policy "stavihub allowed remove" on storage.objects for delete to authenticated
  using (bucket_id = 'stavihub' and stavihub.is_allowed());
