-- F6: measurements (Supabase project leanguitar, xoyatbnihfnbovnstewu).
-- Run once in the SQL editor. Safe to run again: it replaces the trigger,
-- function and policies and leaves the rows alone.
--
-- One row per measured exercise (PRD section 4). F6 writes the 1-minute
-- chord-change drill: kind 'drill', label the chord pair ('G-C'), numbers
-- {"changes": 31, "seconds": 60}. Later features add their own kinds (strum
-- timing F8, tuning, chord check F12, takes F10) with their own numbers. No sound
-- is ever stored. The app makes each row's id on the device, so a row sent twice
-- (a retry after a dropped connection) is stored once. Players on the buyer list
-- read and add only their own rows; rows are never changed after they are written.

create table if not exists public.measurements (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- the player's own calendar day (their device's date) it was measured on
  day date not null,
  kind text not null,
  -- what was measured, for example the chord pair 'G-C'
  label text not null default '',
  -- the numbers, for example {"changes": 31, "seconds": 60}
  numbers jsonb not null,
  -- beats a minute, when the exercise had a click
  tempo smallint,
  -- when the device measured it, and when the server received it
  measured_at timestamptz,
  created_at timestamptz not null default now(),
  constraint measurements_kind_ok check (kind in ('drill','strum','tuning','chordcheck','take')),
  constraint measurements_label_ok check (char_length(label) <= 40),
  constraint measurements_numbers_ok check (jsonb_typeof(numbers) = 'object' and pg_column_size(numbers) <= 2000),
  constraint measurements_tempo_ok check (tempo is null or tempo between 20 and 300),
  constraint measurements_drill_ok check (kind <> 'drill' or (
    label in ('G-C','G-D','C-D','G-Em','C-Em','D-Em')
    and jsonb_typeof(numbers -> 'changes') = 'number'
    and (numbers ->> 'changes')::numeric between 0 and 400
    and (numbers ->> 'changes')::numeric = trunc((numbers ->> 'changes')::numeric)))
);

create index if not exists measurements_user_day on public.measurements (user_id, day);

alter table public.measurements enable row level security;

revoke all on public.measurements from anon, authenticated;
grant select on public.measurements to authenticated;
grant insert (id, user_id, day, kind, label, numbers, tempo, measured_at) on public.measurements to authenticated;
grant all on public.measurements to service_role;

drop policy if exists "measurements: read own rows" on public.measurements;
drop policy if exists "measurements: insert own rows" on public.measurements;
create policy "measurements: read own rows" on public.measurements
  for select to authenticated using (user_id = (select auth.uid()) and exists (select 1 from public.access a where a.email = lower((select auth.jwt()) ->> 'email')));
create policy "measurements: insert own rows" on public.measurements
  for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.access a where a.email = lower((select auth.jwt()) ->> 'email')));

-- Keeps every row honest, as for the practice log: the player's own id, a day no
-- more than 60 days back or 1 day ahead of the server's date, and the device time
-- no later than the server's.
create or replace function public.measurements_before_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.role() = 'authenticated' and new.user_id is distinct from auth.uid() then
    raise exception 'measurements: row belongs to another account' using errcode = '42501';
  end if;
  if new.day < (now() at time zone 'utc')::date - 60 or new.day > (now() at time zone 'utc')::date + 1 then
    raise exception 'measurements: day % is out of range', new.day using errcode = '22008';
  end if;
  if new.measured_at is null or new.measured_at > now() then
    new.measured_at := now();
  end if;
  new.created_at := now();
  return new;
end;
$$;
revoke all on function public.measurements_before_insert() from public, anon, authenticated;

drop trigger if exists measurements_before_insert on public.measurements;
create trigger measurements_before_insert before insert on public.measurements
  for each row execute function public.measurements_before_insert();

-- Check: policies 2, triggers 1, rls true.
select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'measurements') as policies,
  (select count(*) from pg_trigger where tgrelid = 'public.measurements'::regclass and not tgisinternal) as triggers,
  (select relrowsecurity from pg_class where oid = 'public.measurements'::regclass) as rls;
