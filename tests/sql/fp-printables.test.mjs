// FP database test: runs 004-fl-lessons.sql and 005-fp-printables.sql in an in-memory Postgres (PGlite) with
// stand-ins for Supabase's auth and storage schemas, then checks the printable paths and who may read a printable.
//   cd tests/sql && npm i && node fp-printables.test.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url'; import { dirname, join } from 'node:path';
const HERE = dirname(fileURLToPath(import.meta.url)), SQL = join(HERE, '..', '..', 'docs', 'sql');
const db = new PGlite();
const q = async (s, p) => (await db.query(s, p)).rows;
let fails = 0; const ok = (c, m, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (extra ? '  ' + extra : '')); if (!c) fails++; };
await db.exec(`
create role anon; create role authenticated; create role service_role;
create schema auth; create table auth.users(id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true),''),'{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(auth.jwt()->>'sub','')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(auth.jwt()->>'role','anon') $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on all functions in schema auth to anon, authenticated, service_role;
create table public.access(email text primary key, club_until timestamptz, club_status text);
grant select on public.access to authenticated;
create function public.is_buyer() returns boolean language sql stable security definer as $$ select exists(select 1 from public.access a where a.email = lower(auth.jwt()->>'email')) $$;
grant execute on function public.is_buyer() to authenticated;
create schema private; create table private.app_secrets(name text primary key, value bytea not null);
create table public.practice_log(id uuid primary key, kind text, constraint practice_log_kind_ok check (kind in ('timer')));
grant usage on schema public to anon, authenticated, service_role;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id serial primary key, bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select on storage.objects to anon, authenticated;
`);
await db.exec(readFileSync(join(SQL, '004-fl-lessons.sql'), 'utf8'));
await db.exec(readFileSync(join(SQL, '005-fp-printables.sql'), 'utf8'));
await db.exec(readFileSync(join(SQL, '005-fp-printables.sql'), 'utf8')); // safe to run again

const path = async p => (await q(`select public.lesson_printable_path($1) as r`, [p]))[0].r;
ok(await path('S1 p17') === 'g4-s1/p17.pdf', 'S1 p17 -> g4-s1/p17.pdf');
ok(await path('S1 p5-6') === 'g4-s1/p5-6.pdf', 'S1 p5-6 -> g4-s1/p5-6.pdf');
ok(await path('s1 p 31') === 'g4-s1/p31.pdf', 'spacing and case tolerated');
ok(await path('S1 p11-11') === 'g4-s1/p11.pdf', 'one-page range collapses');
for (const bad of ['', null, 'p17', 'S2 p4', 'Harmonic Arpeggios: S1 p16', 'S1 p17; rm', '../x']) ok(await path(bad) === null, 'no path for ' + JSON.stringify(bad));
const b = (await q(`select public from storage.buckets where id = 'printables'`))[0];
ok(b && b.public === false, 'bucket printables exists and is private');

// lessons: a free taster with pages, a club lesson with pages, a lesson without
await q(`insert into public.lessons (id, shelf, position, title, published, free, book_pages) values
  (1,'course',1,'Guitar Basics',true,true,'S1 p5-6'), (2,'course',2,'Reading',true,false,'S1 p17'), (3,'course',3,'Tuning',true,false,null),
  (4,'course',4,'Held',false,true,'S1 p40')`);
const rows = await q(`select id, printable_path from public.lessons order by id`);
ok(rows[0].printable_path === 'g4-s1/p5-6.pdf' && rows[1].printable_path === 'g4-s1/p17.pdf' && rows[2].printable_path === null, 'trigger fills printable_path on insert', JSON.stringify(rows));
await q(`update public.lessons set book_pages = 'S1 p20' where id = 3`);
ok((await q(`select printable_path from public.lessons where id = 3`))[0].printable_path === 'g4-s1/p20.pdf', 'trigger follows a book pages change');
await q(`update public.lessons set book_pages = 'S1 p17' where id = 3`);
await q(`update public.lessons set printable_path = 'https://evil.example/x.pdf' where id = 2`);
ok((await q(`select printable_path from public.lessons where id = 2`))[0].printable_path === 'g4-s1/p17.pdf', 'printable_path cannot be set to anything but the storage path');

await q(`insert into storage.objects (bucket_id, name) values ('printables','g4-s1/p5-6.pdf'),('printables','g4-s1/p17.pdf'),('printables','g4-s1/p40.pdf'),('printables','stages/stage-1.pdf'),('other','g4-s1/p17.pdf')`);
await q(`insert into public.access values ('member@x.com', now() + interval '30 days', 'active'), ('buyer@x.com', null, null), ('lapsed@x.com', now() - interval '1 day', 'cancelled')`);
const as = async (claims, s, p) => { await db.exec(`set role ${claims.role || 'anon'}`); await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]); try { return (await db.query(s, p)).rows; } finally { await db.exec('reset role'); } };
const user = (email, n) => ({ role: 'authenticated', sub: '00000000-0000-0000-0000-00000000000' + n, email });
const sees = async c => (await as(c, `select bucket_id || ':' || name as k from storage.objects order by 1`)).map(r => r.k);
const m = await sees(user('Member@x.com', 1));
ok(m.join() === 'printables:g4-s1/p17.pdf,printables:g4-s1/p40.pdf,printables:g4-s1/p5-6.pdf,printables:stages/stage-1.pdf', 'a club member reads every printable (email case ignored)', m.join());
const bu = await sees(user('buyer@x.com', 2));
ok(bu.join() === 'printables:g4-s1/p5-6.pdf', 'a buyer outside the club reads only the free taster lesson\'s pages', bu.join());
const la = await sees(user('lapsed@x.com', 3));
ok(la.join() === 'printables:g4-s1/p5-6.pdf', 'a lapsed member is treated as a buyer outside the club', la.join());
ok((await sees(user('stranger@x.com', 4))).length === 0, 'an email not on the buyer list reads nothing');
ok((await sees(user('', 5))).length === 0, 'no email reads nothing');
let err, anonRows = []; try { err = null; anonRows = await sees({ role: 'anon' }); } catch (x) { err = x.message; }
ok(anonRows.length === 0, 'signed out reads nothing', err || 'no rows');
try { err = null; await as({ role: 'anon' }, `select public.printable_allowed('g4-s1/p17.pdf')`); } catch (x) { err = x.message; } ok(!!err, 'signed out cannot call printable_allowed', err);
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
