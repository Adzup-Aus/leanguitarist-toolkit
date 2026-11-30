// FL database test: runs docs/sql/004-fl-lessons.sql in an in-memory Postgres (PGlite) with stand-ins for
// Supabase's auth schema, then checks the copy, the holds, the free taster, who gets a player address,
// the 6-hour signature and the progress rules.  cd tests/sql && npm i && node fl-lessons.test.mjs

import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url'; import { dirname, join } from 'node:path';
const HERE = dirname(fileURLToPath(import.meta.url));
const [sqlFile = join(HERE, '..', '..', 'docs', 'sql', '004-fl-lessons.sql'), cardsFile = join(HERE, 'lesson-cards-fixture.json')] = process.argv.slice(2);
const db = new PGlite();
const q = async (s, p) => (await db.query(s, p)).rows;
let fails = 0; const ok = (c, m, extra='') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (extra ? '  ' + extra : '')); if (!c) fails++; };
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
`);
await db.exec(readFileSync(sqlFile, 'utf8'));
// cards as the n8n job will send them
const v = x => Array.isArray(x) ? x.map(i => i && typeof i === 'object' ? (i.value ?? i.name) : i) : (x && typeof x === 'object' ? (x.value ?? x.name ?? null) : x);
const cards = JSON.parse(readFileSync(cardsFile, 'utf8')).results.filter(r => v(r.Brand) === 'LEA112').map(r => ({
  id: r.id, order: r.Order, title: r['Lesson title'], exercises: r.Exercises, seconds: r['Length (seconds)'], summary: r['What it teaches'],
  chords: r.Chords, skill_level: v(r['Skill level']), app_tools: v(r['App tools']) || [], practice_tool: v(r['Practice tool']),
  practice_setting: r['Practice setting'], practice_bpm: r['Practice tempo (bpm)'], book_pages: r['Book pages'], status: v(r.Status), video_id: r['Bunny video id'], link: r['Bunny link'], songs: v(r['Songs named']) }));
const res = (await q(`select public.lessons_sync($1::jsonb) as r`, [JSON.stringify(cards)]))[0].r;
console.log('sync:', JSON.stringify(res));
const hosted = cards.filter(c => c.status === 'Hosted' && c.video_id && ![25,27,59,60].includes(c.id)).length;
ok(res.published === hosted, 'published = hosted cards not held', `${res.published} vs ${hosted}`);
ok(res.free === 67, 'free taster is the lowest Order: row 67, Guitar Basics', String(res.free));
let e; try { await q(`select public.lessons_sync('[]'::jsonb)`); } catch (x) { e = x; } ok(!!e, 'a copy with fewer than 10 cards changes nothing', e && e.message);
const lv = await q(`select position, level, title, skill from public.lessons where published order by position`);
ok(lv[0].level === 1 && lv[9].level === 1 && (lv[10] ? lv[10].level === 2 : true), 'levels of 10 in course order', lv.slice(0,12).map(x=>x.position+':'+x.level).join(' '));
ok((await q(`select count(*)::int n from public.lessons where id in (65,66,67) and exercises is not null`))[0].n === 0, 'file codes 1a to 1c not shown');
console.log('skills:', [...new Set(lv.map(x => x.skill))].join(', '));
// anon
const as = async (claims, s, p) => { await db.exec(`set role ${claims.role || 'anon'}`); await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]); try { return (await db.query(s, p)).rows; } finally { await db.exec('reset role'); } };
const anonRows = await as({ role: 'anon' }, `select id, title from public.lessons`);
ok(anonRows.length === res.published, 'signed out reads the published titles only', String(anonRows.length));
ok(!anonRows.some(r => [25,27,59,60].includes(r.id)), 'held lessons not shown');
let err; try { await as({ role: 'anon' }, `select * from private.lesson_videos`); } catch (x) { err = x.message; } ok(!!err, 'signed out cannot read video ids', err);
try { err = null; await as({ role: 'authenticated', sub: '00000000-0000-0000-0000-000000000001', email: 'a@x.com' }, `select video_id from private.lesson_videos`); } catch (x) { err = x.message; } ok(!!err, 'signed in cannot read video ids', err);
// people
const U = n => '00000000-0000-0000-0000-00000000000' + n;
await db.exec(`insert into auth.users values ('${U(1)}'),('${U(2)}'),('${U(3)}'),('${U(4)}');
 insert into public.access values ('member@x.com', now() + interval '7 days', 'trial'), ('buyer@x.com', null, null), ('lapsed@x.com', now() - interval '1 minute', 'cancelled');`);
const member = { role: 'authenticated', sub: U(1), email: 'member@x.com' }, buyer = { role: 'authenticated', sub: U(2), email: 'buyer@x.com' }, lapsed = { role: 'authenticated', sub: U(3), email: 'lapsed@x.com' }, stranger = { role: 'authenticated', sub: U(4), email: 'nobody@x.com' };
const other = lv.find(x => x.position === 5);
const otherId = (await q(`select id from public.lessons where position = 5 and shelf='course'`))[0].id;
const play = async (who, id) => (await as(who, `select public.lesson_play($1) as r`, [id]))[0].r;
let p = await play(member, otherId); ok(p.ok && /iframe\.mediadelivery\.net\/embed\/825510\//.test(p.url) && p.signed === false, 'member gets the address in the library its Bunny link names (unsigned until the key is in)', p.url);
const noLink = (await q(`select count(*)::int n from private.lesson_videos where library_id = '825533'`))[0].n;
ok(noLink === 0, 'every video in the fixture is in the library its link names (825510 today)', String(noLink));
p = await play(buyer, otherId); ok(!p.ok && p.reason === 'club', 'non-member buyer refused a club lesson', JSON.stringify(p));
p = await play(buyer, 67); ok(p.ok, 'non-member buyer gets lesson 1 (free taster)');
p = await play(lapsed, otherId); ok(!p.ok && p.reason === 'club', 'club_until passed: refused');
p = await play(stranger, 67); ok(!p.ok && p.reason === 'notbuyer', 'not on the buyer list: refused even lesson 1');
try { err = null; await as({ role: 'anon' }, `select public.lesson_play(64)`); } catch (x) { err = x.message; } ok(!!err, 'signed out cannot call it', err);
p = await play(member, 25); ok(!p.ok && p.reason === 'missing', 'held lesson refused');
// signed
await db.exec(`insert into private.app_secrets values ('bunny_embed_token_key', convert_to('test-key-123','UTF8'))`);
p = await play(member, otherId);
const vid = (await q(`select video_id from private.lesson_videos where lesson_id = $1`, [otherId]))[0].video_id;
const want = createHash('sha256').update('test-key-123' + vid + p.expires).digest('hex');
ok(p.signed && p.url.includes('token=' + want) && p.url.endsWith('&expires=' + p.expires), 'signed address matches SHA-256(key + video id + expires)');
const hrs = (p.expires - Date.now() / 1000) / 3600; ok(hrs > 5.98 && hrs <= 6.01, 'expires in 6 hours', hrs.toFixed(3));
// progress
await as(member, `insert into public.lesson_progress (user_id, lesson_id, position_s, seen, watched_s, done_at) values ($1, $2, 10, 'ff', 40, now())`, [U(1), otherId]);
ok((await as(member, `select * from public.lesson_progress`)).length === 1, 'member saves and reads own progress');
ok((await as(buyer, `select * from public.lesson_progress`)).length === 0, 'another player cannot read it');
try { err = null; await as(buyer, `insert into public.lesson_progress (user_id, lesson_id) values ($1, $2)`, [U(1), otherId]); } catch (x) { err = x.message; } ok(!!err, 'cannot write a row for another account', err);
try { err = null; await as(stranger, `insert into public.lesson_progress (user_id, lesson_id) values ($1, $2)`, [U(4), otherId]); } catch (x) { err = x.message; } ok(!!err, 'not on the buyer list: cannot save', err);
const up = await as(buyer, `update public.lesson_progress set done_at = null where user_id = $1 returning 1`, [U(1)]); ok(up.length === 0, 'cannot change another player\'s row');
// a card going away keeps the row, unpublished; a hold removed lets it in
await q(`delete from private.lesson_holds where lesson_id = 27`);
const res2 = (await q(`select public.lessons_sync($1::jsonb) as r`, [JSON.stringify(cards.filter(c => c.id !== otherId))]))[0].r;
const gone = (await q(`select published, position from public.lessons where id = $1`, [otherId]))[0];
ok(gone && gone.published === false && gone.position === null, 'a lesson whose card is gone is unpublished, kept', JSON.stringify(gone));
ok((await q(`select count(*)::int n from public.lesson_progress`))[0].n === 1, 'its progress is kept');
// practice_log kind
ok((await q(`select pg_get_constraintdef(oid) d from pg_constraint where conname='practice_log_kind_ok'`))[0].d.includes('lesson'), 'practice_log takes kind lesson');
// run the file again
await db.exec(readFileSync(sqlFile, 'utf8')); ok(true, 'the file runs again without error');
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
