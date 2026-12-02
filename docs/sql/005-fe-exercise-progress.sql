-- FE: exercise ticks on the lesson screen (Supabase project leanguitar, xoyatbnihfnbovnstewu).
-- docs/001-app-next-version-prd.md, sections 4, 5 (row FE) and 5b ("Exercise ticks").
-- Run once in the SQL editor, after 004-fl-lessons.sql. Safe to run again: the table is created
-- only if missing, the functions and policies are replaced, rows are left alone.
--
-- exercise_progress   one row per player, lesson and exercise number: when it was ticked done
--                     (null = not done, so an un-tick reaches every device), and the best clean
--                     tempo and when it was reached (filled later by FM, the tempo ladder).
-- exercise_list()     the exercise numbers a lesson card's range holds: "11 to 15" gives 11, 12,
--                     13, 14 and 15; "234" gives 234; a list ("1, 3 and 5") gives each; a code
--                     with a letter or a point ("10a", "127A", "219.1") is one exercise. The app's
--                     copy of the same rules is LGExercises.expand in js/exercises.js; the test in
--                     tests/sql/fe-exercises.test.mjs checks both give the same numbers for all 70 cards.
-- lesson_open()       true when the signed-in player may use a lesson: published, and the player
--                     is a club member or the lesson is the free taster (the same rule as
--                     lesson_play() in 004). A non-member cannot write a row.

-- ---------------------------------------------------------------- the range
create or replace function public.exercise_list(p_range text)
returns text[]
language plpgsql
immutable
set search_path = public
as $$
declare
  v_out text[] := '{}';
  v_part text; m text[]; a integer; b integer;
begin
  if p_range is null or btrim(p_range) = '' then return v_out; end if;
  foreach v_part in array regexp_split_to_array(btrim(p_range), '\s*(,|;|&|\mand\M)\s*', 'i') loop
    v_part := btrim(v_part);
    if v_part = '' then continue; end if;
    m := regexp_match(v_part, '^0*([0-9]{1,4})\s*(to|-|–|—)\s*0*([0-9]{1,4})$', 'i');
    if m is not null then
      a := m[1]::integer; b := m[3]::integer;
      if b >= a and b - a < 200 then
        for i in a..b loop
          if not (i::text = any(v_out)) then v_out := v_out || i::text; end if;
        end loop;
      end if;
      continue;
    end if;
    -- one exercise: digits, with an optional letter ("10a", "127A") or point part ("219.1")
    if v_part ~ '^[0-9]{1,4}([a-zA-Z]|\.[0-9]{1,2})?$' then
      v_part := regexp_replace(v_part, '^0+([0-9])', '\1');
      if not (v_part = any(v_out)) then v_out := v_out || v_part; end if;
    end if;
  end loop;
  return v_out;
end;
$$;
grant execute on function public.exercise_list(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------- who may tick
create or replace function public.lesson_open(p_lesson integer)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.lessons l
     where l.id = p_lesson and l.published
       and (l.free or exists (
         select 1 from public.access a
          where a.email = lower(coalesce(auth.jwt() ->> 'email', ''))
            and a.club_until > now())))
    and exists (select 1 from public.access a where a.email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.lesson_open(integer) from public, anon;
grant execute on function public.lesson_open(integer) to authenticated;

-- true when the exercise is one of the lesson card's range
create or replace function public.lesson_has_exercise(p_lesson integer, p_exercise text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.lessons l where l.id = p_lesson and p_exercise = any(public.exercise_list(l.exercises)));
$$;
revoke all on function public.lesson_has_exercise(integer, text) from public, anon;
grant execute on function public.lesson_has_exercise(integer, text) to authenticated;

-- ---------------------------------------------------------------- exercise_progress
create table if not exists public.exercise_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lesson_id integer not null references public.lessons(id) on delete cascade,
  exercise text not null,                 -- "11", "10a", "219.1": one of exercise_list(lessons.exercises)
  done_at timestamptz,                    -- ticked done; null = not done
  best_bpm integer,                       -- FM: best clean tempo, beats a minute
  best_at timestamptz,                    -- FM: when the best clean tempo was reached
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id, exercise),
  constraint exercise_progress_ex_ok check (exercise ~ '^[0-9]{1,4}([a-zA-Z]|\.[0-9]{1,2})?$'),
  constraint exercise_progress_bpm_ok check (best_bpm is null or best_bpm between 20 and 300)
);
alter table public.exercise_progress enable row level security;
revoke all on public.exercise_progress from anon, authenticated;
grant select, delete on public.exercise_progress to authenticated;
grant insert (user_id, lesson_id, exercise, done_at, best_bpm, best_at, updated_at) on public.exercise_progress to authenticated;
-- The app saves with an upsert (insert ... on conflict do update), which sets every column it sends,
-- so the key columns are granted too; the policies keep each row the player's own and in its range.
grant update (user_id, lesson_id, exercise, done_at, best_bpm, best_at, updated_at) on public.exercise_progress to authenticated;
grant all on public.exercise_progress to service_role;
drop policy if exists "exercise_progress: read own" on public.exercise_progress;
drop policy if exists "exercise_progress: add own" on public.exercise_progress;
drop policy if exists "exercise_progress: change own" on public.exercise_progress;
drop policy if exists "exercise_progress: remove own" on public.exercise_progress;
create policy "exercise_progress: read own" on public.exercise_progress for select to authenticated
  using (user_id = (select auth.uid()) and public.is_buyer());
create policy "exercise_progress: add own" on public.exercise_progress for insert to authenticated
  with check (user_id = (select auth.uid()) and public.lesson_open(lesson_id) and public.lesson_has_exercise(lesson_id, exercise));
create policy "exercise_progress: change own" on public.exercise_progress for update to authenticated
  using (user_id = (select auth.uid()) and public.lesson_open(lesson_id))
  with check (user_id = (select auth.uid()) and public.lesson_open(lesson_id) and public.lesson_has_exercise(lesson_id, exercise));
create policy "exercise_progress: remove own" on public.exercise_progress for delete to authenticated
  using (user_id = (select auth.uid()));

-- Check (the last line should show 1 table, 3 functions, 4 policies, and 5 for '11 to 15'):
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'exercise_progress') as tables,
  (select count(*) from pg_proc where proname in ('exercise_list','lesson_open','lesson_has_exercise')) as functions,
  (select count(*) from pg_policies where tablename = 'exercise_progress') as policies,
  cardinality(public.exercise_list('11 to 15')) as range_11_to_15;
