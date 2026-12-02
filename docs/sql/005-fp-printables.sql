-- FP: the printables (Supabase project leanguitar, xoyatbnihfnbovnstewu).
-- docs/001-app-next-version-prd.md, section 5b ("Printables"). Run after 004-fl-lessons.sql.
-- Safe to run again: the bucket, functions, trigger and policy are replaced, files are left alone.
--
-- The files live in the private storage bucket "printables":
--   g4-s1/p<first>[-<last>].pdf  a lesson's pages cut from the G4 Senior Level 1 book (S1_210129.pdf),
--                                with "© G4 GUITAR METHOD" on every page (Cliff's yes, 1 Dec 2026)
--   stages/stage-<n>.pdf         the 8 Lean Guitarist Club stage practice sheets
-- They are uploaded by Adzup (dashboard or server key); players never write here.
-- A player opens one with a link signed for 10 minutes (supabase.storage createSignedUrl), which
-- storage gives only when the policy below lets that player read the file: a club member reads
-- every file; any buyer reads the book pages of a free taster lesson; nobody else reads anything.
-- lessons.printable_path holds only the storage path (every signed-in buyer can read it), never
-- a link.

insert into storage.buckets (id, name, public)
values ('printables', 'printables', false)
on conflict (id) do update set public = false;

-- "S1 p17" -> g4-s1/p17.pdf, "S1 p5-6" -> g4-s1/p5-6.pdf; anything else -> null.
create or replace function public.lesson_printable_path(p_pages text)
returns text
language sql
immutable
as $$
  select case
    when m is null then null
    when m[2] is null or m[2] = m[1] then 'g4-s1/p' || m[1] || '.pdf'
    else 'g4-s1/p' || m[1] || '-' || m[2] || '.pdf'
  end
  from (select regexp_match(coalesce(p_pages, ''), '^\s*S1\s*p\.?\s*(\d{1,3})(?:\s*(?:-|to)\s*p?(\d{1,3}))?\s*$', 'i') as m) x;
$$;

-- The path follows the book pages, so the lesson card copy (lessons_sync) needs no change.
create or replace function public.lessons_printable_path()
returns trigger
language plpgsql
as $$
begin
  new.printable_path := public.lesson_printable_path(new.book_pages);
  return new;
end;
$$;
drop trigger if exists lessons_printable_path on public.lessons;
create trigger lessons_printable_path before insert or update of book_pages, printable_path on public.lessons
  for each row execute function public.lessons_printable_path();
update public.lessons set printable_path = public.lesson_printable_path(book_pages)
  where printable_path is distinct from public.lesson_printable_path(book_pages);

-- May the signed-in player read this printable?
create or replace function public.printable_allowed(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_until timestamptz;
begin
  if auth.uid() is null or v_email = '' or p_name is null then return false; end if;
  select a.club_until into v_until from public.access a where a.email = v_email;
  if not found then return false; end if;
  if v_until is not null and v_until > now() then
    return p_name like 'g4-s1/%' or p_name like 'stages/%';
  end if;
  return exists (select 1 from public.lessons l
                 where l.published and l.free and l.printable_path = p_name);
end;
$$;
revoke all on function public.printable_allowed(text) from public, anon;
grant execute on function public.printable_allowed(text) to authenticated;

drop policy if exists "printables: members read" on storage.objects;
create policy "printables: members read" on storage.objects for select to authenticated
  using (bucket_id = 'printables' and public.printable_allowed(name));
