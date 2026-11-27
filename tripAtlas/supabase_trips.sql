-- TripAtlas (StaviHub): one row per trip, the whole trip (days, stops, map points, tips) as jsonb.
-- Needs the main ../supabase_setup.sql first (schema stavihub, is_allowed(), touch()). Safe to re-run.

create table if not exists stavihub.trip_trips (
  slug text primary key check (slug ~ '^[a-z0-9-]+$'),
  title text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trip_trips_touch on stavihub.trip_trips;
create trigger trip_trips_touch before update on stavihub.trip_trips for each row execute function stavihub.touch();

alter table stavihub.trip_trips enable row level security;
drop policy if exists "allowed users read" on stavihub.trip_trips;
drop policy if exists "allowed users add" on stavihub.trip_trips;
drop policy if exists "allowed users edit" on stavihub.trip_trips;
drop policy if exists "allowed users remove" on stavihub.trip_trips;
create policy "allowed users read" on stavihub.trip_trips for select to authenticated using (stavihub.is_allowed());
create policy "allowed users add" on stavihub.trip_trips for insert to authenticated with check (stavihub.is_allowed());
create policy "allowed users edit" on stavihub.trip_trips for update to authenticated using (stavihub.is_allowed()) with check (stavihub.is_allowed());
create policy "allowed users remove" on stavihub.trip_trips for delete to authenticated using (stavihub.is_allowed());

grant usage on schema stavihub to authenticated;
grant select, insert, update, delete on stavihub.trip_trips to authenticated;
