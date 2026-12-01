-- FL: the Lean Guitarist Club lesson library (Supabase project leanguitar, xoyatbnihfnbovnstewu).
-- docs/001-app-next-version-prd.md, sections 1 ("The Lean Guitarist Club library"), 4 and 5b.
-- Run once in the SQL editor. Safe to run again: tables are created only if missing, functions,
-- policies and the practice_log kind check are replaced, rows are left alone.
--
-- lessons          one row per library item, copied from the lesson cards in Baserow table 876
--                  by the n8n job "LEA112 | App - lesson library from Baserow (every 30 min)",
--                  through lessons_sync(). Anyone can read the published rows (titles show signed
--                  out). The Bunny video id is NOT here: it is in private.lesson_videos.
-- lesson_progress  one row per player and lesson: where they got to, which parts they watched,
--                  when it was ticked done. Written by the app.
-- lesson_play()    gives a club member (or anyone on the buyer list, for the free taster) the
--                  lesson's player address, signed for 6 hours with the Bunny embed token key.
--                  No n8n call per play.

create schema if not exists private;

-- ---------------------------------------------------------------- lessons
create table if not exists public.lessons (
  id integer primary key,                 -- the row id in Baserow table 876
  shelf text not null default 'course',   -- course, replay (weekly class replays), training (new training)
  course_order numeric not null default 0,-- Baserow "Order" (course order)
  position smallint,                      -- 1, 2, 3 ... among the published lessons of its shelf
  level smallint,                         -- course: 10 lessons a level, in course order
  skill text,                             -- getting started, picking, chord shapes, chord changes, rhythm, reading, scales, arpeggios, songs
  title text not null,
  exercises text,                         -- the book's exercise numbers, e.g. "11 to 15"
  seconds integer,
  summary text,                           -- "What it teaches"
  chords text,
  skill_level text,                       -- first lesson, beginner, early intermediate
  app_tools text[] not null default '{}',
  practice_tool text,                     -- FP reads these four (agreed with FP 30 Nov 2026)
  practice_setting text,
  practice_bpm integer,
  book_pages text,
  printable_path text,                    -- filled by FP; null until then
  published boolean not null default false,
  free boolean not null default false,    -- the free taster: open to every signed-in buyer
  hold_reason text,                       -- why a lesson is kept out of the library (private.lesson_holds)
  updated_at timestamptz not null default now(),
  constraint lessons_shelf_ok check (shelf in ('course','replay','training'))
);
create index if not exists lessons_shelf_order on public.lessons (shelf, course_order, id);

alter table public.lessons enable row level security;
revoke all on public.lessons from anon, authenticated;
-- Signed out: the titles and how they are arranged (shelf, level, skill) only (section 5b).
grant select (id, shelf, course_order, position, level, skill, title, published, free) on public.lessons to anon;
-- Signed-in buyers: the lesson details too.
grant select (id, shelf, course_order, position, level, skill, title, exercises, seconds, summary, chords,
  skill_level, app_tools, practice_tool, practice_setting, practice_bpm, book_pages, printable_path,
  published, free, updated_at) on public.lessons to authenticated;
grant all on public.lessons to service_role;
-- Signed out reads the titles; signed in, only an account on the buyer list reads the lessons
-- (with their details), so a signed-in account that is not a buyer reads none.
drop policy if exists "lessons: read published" on public.lessons;
drop policy if exists "lessons: read titles signed out" on public.lessons;
drop policy if exists "lessons: read published, buyers" on public.lessons;
create policy "lessons: read titles signed out" on public.lessons for select to anon using (published);
create policy "lessons: read published, buyers" on public.lessons for select to authenticated
  using (published and public.is_buyer());

-- The video ids, never readable by players.
create table if not exists private.lesson_videos (
  lesson_id integer primary key references public.lessons(id) on delete cascade,
  video_id text not null,
  updated_at timestamptz not null default now()
);
-- The Bunny Stream library the video is in, read from the card's "Bunny link" (the videos move
-- from library 825510 to 825533 while the intake re-hosts them).
alter table private.lesson_videos add column if not exists library_id text not null default '825533';
revoke all on private.lesson_videos from public, anon, authenticated;
alter table private.lesson_videos enable row level security;

-- The Bunny Stream libraries, and whether "Embed view token authentication" is on in each. A
-- player address is given only for a video in a library where it is on, so every address stops
-- working when its 6 hours are up. Set token_on to true in the same step as switching it on in Bunny.
create table if not exists private.bunny_libraries (
  library_id text primary key,
  token_on boolean not null default false,
  note text,
  updated_at timestamptz not null default now()
);
revoke all on private.bunny_libraries from public, anon, authenticated;
alter table private.bunny_libraries enable row level security;
insert into private.bunny_libraries (library_id, token_on, note) values
  ('825533', false, 'LEA112 Lean Guitarist Club - course library (one region): the club library'),
  ('825510', false, 'the first upload library, to be deleted after the re-hosting; never switched on')
on conflict (library_id) do nothing;

-- Lessons kept out of the library whatever the cards say (duplicates until the videos are
-- compared, commercial songs until the legal check passes them). One row each; delete the row
-- to let the lesson in on the next copy.
create table if not exists private.lesson_holds (
  lesson_id integer primary key,
  reason text not null,
  created_at timestamptz not null default now()
);
revoke all on private.lesson_holds from public, anon, authenticated;
alter table private.lesson_holds enable row level security;
-- 30 Nov 2026 defaults (FL session; the PRD's numbers 35 and 78 use the 24 Nov list): the four
-- cards that name a commercial song. Duplicates: none (each repeated title on the course website
-- list appears once in table 876; rows 47 and 48 are two lessons sharing exercises 206 to 209).
insert into private.lesson_holds (lesson_id, reason) values
  (25, 'names a commercial song (Smoke on the Water): legal check first'),
  (27, 'commercial song (Pretty Woman): legal check first'),
  (59, 'names a commercial song (Jimi Hendrix riff): legal check first'),
  (60, 'names a commercial song (Oh, Pretty Woman): legal check first')
on conflict (lesson_id) do nothing;

-- The free taster (Cliff, 30 Nov 2026: lesson 1 open to every signed-in buyer) is the published
-- course lesson with the lowest Order, worked out on every copy, so a reorder in Baserow moves it too.
drop table if exists private.lesson_free;

-- ---------------------------------------------------------------- the copy from Baserow
-- p_rows: a JSON array, one object per lesson card (built by the n8n job):
--   {id, order, title, exercises, seconds, summary, chords, skill_level, app_tools (array),
--    practice_tool, practice_setting, practice_bpm, book_pages, status, video_id, link, shelf, songs}
-- link ("Bunny link") gives the video's library; without one it is library 825533.
-- songs ("Songs named") is read only to hold a lesson that names Knockin' on Heaven's Door; it is not stored.
-- A card is published when it is Hosted, has a video id, has a title and is not held. A lesson
-- whose card is gone stays in the table, unpublished, so players' progress is kept.
create or replace function public.lessons_sync(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  r jsonb; v_id integer; v_title text; v_vid text; v_pub boolean; v_hold text;
  v_seen integer[] := '{}'; n_pub integer := 0; v_lib text;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'lessons_sync: p_rows must be an array'; end if;
  if jsonb_array_length(p_rows) < 10 then
    raise exception 'lessons_sync: only % lesson cards sent; expected 10 or more, so nothing was changed', jsonb_array_length(p_rows);
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_id := (r->>'id')::integer;
    if v_id is null then continue; end if;
    v_seen := v_seen || v_id;
    v_title := nullif(btrim(coalesce(r->>'title','')),'');
    v_vid := nullif(btrim(coalesce(r->>'video_id','')),'');
    v_hold := null;
    select h.reason into v_hold from private.lesson_holds h where h.lesson_id = v_id;
    if v_hold is null and lower(coalesce(r->>'songs','')) ~ 'knockin' then
      v_hold := 'names Knockin'' on Heaven''s Door: legal check first';
    end if;
    v_pub := v_title is not null and v_vid is not null and coalesce(r->>'status','') = 'Hosted' and v_hold is null;
    insert into public.lessons as l (id, shelf, course_order, skill, title, exercises, seconds, summary, chords,
        skill_level, app_tools, practice_tool, practice_setting, practice_bpm, book_pages, published, hold_reason, updated_at)
      values (v_id,
        case when r->>'shelf' in ('course','replay','training') then r->>'shelf' else 'course' end,
        coalesce((r->>'order')::numeric, 0),
        public.lesson_skill(coalesce(v_title,'')),
        coalesce(v_title, '(no title)'),
        case when coalesce(r->>'exercises','') ~* '^\s*1\s*[a-c]\s*$' then null else nullif(r->>'exercises','') end, -- Joakim's file codes 1a to 1c swap 1b and 1c, so they are left off
        nullif(r->>'seconds','')::numeric::integer,
        nullif(r->>'summary',''),
        nullif(r->>'chords',''),
        nullif(r->>'skill_level',''),
        coalesce((select array_agg(x) from jsonb_array_elements_text(case when jsonb_typeof(r->'app_tools')='array' then r->'app_tools' else '[]'::jsonb end) x), '{}'),
        nullif(r->>'practice_tool',''),
        nullif(r->>'practice_setting',''),
        nullif(r->>'practice_bpm','')::numeric::integer,
        nullif(r->>'book_pages',''),
        v_pub, v_hold, now())
    on conflict (id) do update set
      shelf = excluded.shelf, course_order = excluded.course_order, skill = excluded.skill, title = excluded.title,
      exercises = excluded.exercises, seconds = excluded.seconds, summary = excluded.summary, chords = excluded.chords,
      skill_level = excluded.skill_level, app_tools = excluded.app_tools, practice_tool = excluded.practice_tool,
      practice_setting = excluded.practice_setting, practice_bpm = excluded.practice_bpm, book_pages = excluded.book_pages,
      published = excluded.published, hold_reason = excluded.hold_reason,
      updated_at = case when (l.title, l.published, l.course_order, l.summary, l.seconds) is distinct from
        (excluded.title, excluded.published, excluded.course_order, excluded.summary, excluded.seconds) then now() else l.updated_at end;
    if v_vid is not null then
      v_lib := coalesce(substring(coalesce(r->>'link','') from '/embed/([0-9]+)/'), '825533');
      insert into private.lesson_videos (lesson_id, video_id, library_id, updated_at) values (v_id, v_vid, v_lib, now())
      on conflict (lesson_id) do update set video_id = excluded.video_id, library_id = excluded.library_id,
        updated_at = case when (private.lesson_videos.video_id, private.lesson_videos.library_id) is distinct from (excluded.video_id, excluded.library_id) then now() else private.lesson_videos.updated_at end;
    else
      delete from private.lesson_videos where lesson_id = v_id;
    end if;
    if v_pub then n_pub := n_pub + 1; end if;
  end loop;
  update public.lessons set published = false, updated_at = now() where published and not (id = any(v_seen));
  -- position and level in course order; the free taster is the first published course lesson
  with o as (
    select id, row_number() over (partition by shelf order by course_order, id) as p, shelf
      from public.lessons where published
  ), f as (
    select o.id, (o.shelf = 'course' and o.p = 1) as free from o
  )
  update public.lessons l set position = o.p, level = case when o.shelf = 'course' then ((o.p - 1) / 10) + 1 else null end,
         free = f.free
    from o join f on f.id = o.id where l.id = o.id and (l.position is distinct from o.p or l.free is distinct from f.free
      or l.level is distinct from case when o.shelf = 'course' then ((o.p - 1) / 10) + 1 else null end);
  update public.lessons set position = null, level = null, free = false where not published and (position is not null or free);
  return jsonb_build_object('cards', jsonb_array_length(p_rows), 'published', n_pub,
    'held', (select count(*) from private.lesson_holds), 'free', (select id from public.lessons where free limit 1));
end;
$$;

-- The skill a lesson belongs to, from its title (the filters in the library).
create or replace function public.lesson_skill(p_title text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when t ~ 'song|pretty woman' then 'songs'
    when t ~ 'pick' then 'picking'
    when t ~ 'arpeggio' then 'arpeggios'
    when t ~ 'scale|pentatonic' then 'scales'
    when t ~ 'reading|note' then 'reading'
    when t ~ 'rhythm|rest|palm mut|strum' then 'rhythm'
    when t ~ 'change' then 'chord changes'
    when t ~ 'chord' then 'chord shapes'
    else 'getting started' end
  from (select lower(coalesce(p_title,'')) as t) x;
$$;

revoke all on function public.lessons_sync(jsonb) from public, anon, authenticated;
grant execute on function public.lessons_sync(jsonb) to service_role;

-- ---------------------------------------------------------------- lesson_progress
create table if not exists public.lesson_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  lesson_id integer not null references public.lessons(id) on delete cascade,
  position_s integer not null default 0,  -- where the player got to, to resume
  seen text not null default '',          -- which seconds were watched: hex, one bit a second
  watched_s integer not null default 0,   -- seconds watched (bits set in seen)
  done_at timestamptz,                    -- ticked done (90% watched, or by hand); null = not done
  updated_at timestamptz not null default now(),
  rev integer not null default 0,          -- goes up by one on every undo; saves from before it are not merged
  primary key (user_id, lesson_id),
  constraint lesson_progress_pos_ok check (position_s between 0 and 21600),
  constraint lesson_progress_seen_ok check (length(seen) <= 5400 and seen ~ '^[0-9a-f]*$'),
  constraint lesson_progress_watched_ok check (watched_s between 0 and 21600)
);
alter table public.lesson_progress add column if not exists rev integer not null default 0;
alter table public.lesson_progress drop constraint if exists lesson_progress_seen_ok;
alter table public.lesson_progress add constraint lesson_progress_seen_ok check (length(seen) <= 5400 and seen ~ '^[0-9a-f]*$');
alter table public.lesson_progress enable row level security;
revoke all on public.lesson_progress from anon, authenticated;
grant select, delete on public.lesson_progress to authenticated;
grant insert (user_id, lesson_id, position_s, seen, watched_s, done_at, updated_at, rev) on public.lesson_progress to authenticated;
grant update (position_s, seen, watched_s, done_at, updated_at, rev) on public.lesson_progress to authenticated;
grant all on public.lesson_progress to service_role;
drop policy if exists "lesson_progress: read own" on public.lesson_progress;
drop policy if exists "lesson_progress: add own" on public.lesson_progress;
drop policy if exists "lesson_progress: change own" on public.lesson_progress;
drop policy if exists "lesson_progress: remove own" on public.lesson_progress;
create policy "lesson_progress: read own" on public.lesson_progress for select to authenticated
  using (user_id = (select auth.uid()) and public.is_buyer());
create policy "lesson_progress: add own" on public.lesson_progress for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_buyer());
create policy "lesson_progress: change own" on public.lesson_progress for update to authenticated
  using (user_id = (select auth.uid()) and public.is_buyer())
  with check (user_id = (select auth.uid()) and public.is_buyer());
create policy "lesson_progress: remove own" on public.lesson_progress for delete to authenticated
  using (user_id = (select auth.uid()));

-- Hex bit sets: the union of two, and how many bits are set.
create or replace function public.lesson_hex_or(a text, b text)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare n integer; o text := ''; i integer;
begin
  a := coalesce(a, ''); b := coalesce(b, ''); n := greatest(length(a), length(b));
  for i in 1..n loop
    o := o || to_hex(('x' || lpad(coalesce(nullif(substr(a, i, 1), ''), '0'), 8, '0'))::bit(32)::integer
                   | ('x' || lpad(coalesce(nullif(substr(b, i, 1), ''), '0'), 8, '0'))::bit(32)::integer);
  end loop;
  return o;
end;
$$;
create or replace function public.lesson_hex_bits(a text)
returns integer
language sql
immutable
set search_path = public
as $$
  select coalesce(sum(length(replace((('x' || lpad(c, 8, '0'))::bit(32)::integer)::bit(4)::text, '0', ''))), 0)::integer
    from regexp_split_to_table(coalesce(a, ''), '') c where c <> '';
$$;

-- Saves one lesson's progress for the signed-in player in one step, so two devices saving at the
-- same moment never undo each other: the seconds watched are joined to what the account has, and
-- the done date changes only on p_mark: 'done' (ticked by hand) or 'auto' (90% watched) keep an
-- earlier date or set now, 'undo' clears it and the seconds watched, null leaves it as it is,
-- except that when the joined seconds reach 90% of the lesson's length it is ticked here (so two
-- devices that each watched part of it tick it together).
-- Runs as the player, so the table's own rules (own rows, buyers only) apply.
-- p_rev is the revision the device's record was built on (from its last read or save). An undo
-- clears the seconds and the tick and raises the revision. A save from an older revision (a
-- device that still holds the seconds from before the undo) adds no seconds and no automatic
-- tick, so the undo sticks; a by-hand "done" or "undo" is still applied, as the player pressed it
-- then. The answer carries the stored record, its revision and stale:true, so that device refreshes.
drop function if exists public.lesson_progress_save(integer, text, integer, text);
create or replace function public.lesson_progress_save(p_lesson integer, p_seen text, p_position integer, p_mark text, p_rev integer default 0)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare r public.lesson_progress; v_need integer; v_rev integer; v_stale boolean := false; v_seen text; v_mark text := p_mark;
begin
  if p_mark is not null and p_mark not in ('done', 'auto', 'undo') then raise exception 'lesson_progress_save: unknown mark %', p_mark; end if;
  if coalesce(p_seen, '') !~ '^[0-9a-f]*$' or length(coalesce(p_seen, '')) > 5400 then raise exception 'lesson_progress_save: bad seen'; end if;
  select lp.rev into v_rev from public.lesson_progress lp where lp.user_id = auth.uid() and lp.lesson_id = p_lesson for update;
  v_seen := coalesce(p_seen, '');
  if v_rev is not null and coalesce(p_rev, 0) < v_rev then
    v_stale := true; v_seen := '';
    if v_mark = 'auto' then v_mark := null; end if;
  end if;
  insert into public.lesson_progress as lp (user_id, lesson_id, position_s, seen, watched_s, done_at, updated_at, rev)
  values (auth.uid(), p_lesson, greatest(0, least(21600, coalesce(p_position, 0))),
          case when v_mark = 'undo' then '' else v_seen end,
          least(21600, case when v_mark = 'undo' then 0 else public.lesson_hex_bits(v_seen) end),
          case when v_mark in ('done', 'auto') then now() end, now(), case when v_mark = 'undo' then 1 else 0 end)
  on conflict (user_id, lesson_id) do update set
    position_s = excluded.position_s,
    seen = case when v_mark = 'undo' then '' else public.lesson_hex_or(lp.seen, v_seen) end,
    watched_s = least(21600, case when v_mark = 'undo' then 0 else public.lesson_hex_bits(public.lesson_hex_or(lp.seen, v_seen)) end),
    done_at = case when v_mark = 'undo' then null when v_mark in ('done', 'auto') then coalesce(lp.done_at, now()) else lp.done_at end,
    rev = case when v_mark = 'undo' then lp.rev + 1 else lp.rev end,
    updated_at = now()
  returning * into r;
  -- 90% of the lesson's seconds watched, from every device together on this revision: ticked
  -- (never after an undo in this same save, never from a save of an older revision)
  if r.done_at is null and coalesce(v_mark, '') <> 'undo' and not v_stale then
    select ceil(0.9 * l.seconds)::integer into v_need from public.lessons l where l.id = p_lesson and l.seconds > 0;
    if v_need is not null and r.watched_s >= v_need then
      update public.lesson_progress set done_at = now() where user_id = r.user_id and lesson_id = r.lesson_id returning * into r;
    end if;
  end if;
  return jsonb_build_object('lesson_id', r.lesson_id, 'position_s', r.position_s, 'seen', r.seen, 'watched_s', r.watched_s,
    'done_at', r.done_at, 'rev', r.rev, 'stale', v_stale);
end;
$$;
revoke all on function public.lesson_progress_save(integer, text, integer, text, integer) from public, anon;
grant execute on function public.lesson_progress_save(integer, text, integer, text, integer) to authenticated;
grant execute on function public.lesson_hex_or(text, text), public.lesson_hex_bits(text) to authenticated;

-- ---------------------------------------------------------------- the player address
-- Returns {ok:true, url, expires, signed} or {ok:false, reason}:
--   signin (not signed in), notbuyer (email not on the buyer list), club (not in the club and the
--   lesson is not the free taster), missing (no such published lesson or no video yet),
--   unavailable (the video's library does not enforce the token yet, or the key is not in).
-- The address is signed for 6 hours: token = SHA-256 hex of (token key, video id, expiry), Bunny's
-- embed view token authentication. The key is private.app_secrets 'bunny_embed_token_key', entered
-- by Cliff. No address is given without it, or for a library where Bunny does not check the token.
create or replace function public.lesson_play(p_lesson integer)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_acc jsonb; v_free boolean; v_pub boolean; v_vid text; v_key bytea; v_exp bigint; v_member boolean;
  v_lib text;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'reason', 'signin'); end if;
  select to_jsonb(a) into v_acc from public.access a where a.email = v_email;
  if v_acc is null then return jsonb_build_object('ok', false, 'reason', 'notbuyer'); end if;
  select l.free, l.published into v_free, v_pub from public.lessons l where l.id = p_lesson;
  if not found or not v_pub then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  v_member := coalesce(nullif(v_acc ->> 'club_until', '')::timestamptz > now(), false);
  if not (v_member or v_free) then return jsonb_build_object('ok', false, 'reason', 'club'); end if;
  select v.video_id, v.library_id into v_vid, v_lib from private.lesson_videos v where v.lesson_id = p_lesson;
  if v_vid is null then return jsonb_build_object('ok', false, 'reason', 'missing'); end if;
  -- only a library where Bunny enforces the token, and only with the key: never an address that keeps working
  if not exists (select 1 from private.bunny_libraries b where b.library_id = v_lib and b.token_on) then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  select s.value into v_key from private.app_secrets s where s.name = 'bunny_embed_token_key';
  if v_key is null then return jsonb_build_object('ok', false, 'reason', 'unavailable'); end if;
  v_exp := extract(epoch from now() + interval '6 hours')::bigint;
  return jsonb_build_object('ok', true, 'signed', true, 'expires', v_exp,
    'url', 'https://iframe.mediadelivery.net/embed/' || v_lib || '/' || v_vid
      || '?token=' || encode(sha256(v_key || convert_to(v_vid || v_exp::text, 'UTF8')), 'hex')
      || '&expires=' || v_exp::text);
end;
$$;
revoke all on function public.lesson_play(integer) from public, anon;
grant execute on function public.lesson_play(integer) to authenticated;

-- ---------------------------------------------------------------- practice minutes
-- Minutes watched count towards the streak (section 5b): the practice log takes kind 'lesson'.
alter table public.practice_log drop constraint if exists practice_log_kind_ok;
alter table public.practice_log add constraint practice_log_kind_ok
  check (kind in ('timer','tick','routine','drill','metronome','playalong','tuner','song','lesson'));

-- Check (the last line should show 2 tables, 6 functions, 5 policies, 4 holds):
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('lessons','lesson_progress')) as tables,
  (select count(*) from pg_proc where proname in ('lessons_sync','lesson_play','lesson_skill','lesson_progress_save','lesson_hex_or','lesson_hex_bits')) as functions,
  (select count(*) from pg_policies where tablename in ('lessons','lesson_progress')) as policies,
  (select count(*) from private.lesson_holds) as holds;
