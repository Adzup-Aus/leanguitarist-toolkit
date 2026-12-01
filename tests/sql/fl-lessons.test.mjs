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
// the held cards made otherwise eligible (Hosted, with a video), so the holds alone must keep them out
for (const c of cards) if ([25, 27, 59, 60].includes(c.id)) { c.status = 'Hosted'; c.video_id = c.video_id || 'held-video-' + c.id; c.link = 'https://iframe.mediadelivery.net/embed/825510/' + c.video_id; }
// a card naming Knockin' on Heaven's Door is held by rule
const kn = cards.find(c => c.status === 'Hosted' && ![25, 27, 59, 60].includes(c.id) && c.id !== 67); kn.songs = "Knockin' on Heaven's Door - Bob Dylan";
const res = (await q(`select public.lessons_sync($1::jsonb) as r`, [JSON.stringify(cards)]))[0].r;
console.log('sync:', JSON.stringify(res));
const hosted = cards.filter(c => c.status === 'Hosted' && c.video_id && ![25,27,59,60].includes(c.id) && c !== kn).length;
ok(!(await q(`select published from public.lessons where id = $1`, [kn.id]))[0].published, 'a card naming Knockin\' on Heaven\'s Door is held');
ok(res.published === hosted, 'published = hosted cards not held', `${res.published} vs ${hosted}`);
ok(res.free === 67, 'free taster is the lowest Order: row 67, Guitar Basics', String(res.free));
let e; try { await q(`select public.lessons_sync('[]'::jsonb)`); } catch (x) { e = x; } ok(!!e, 'a copy with fewer than 10 cards changes nothing', e && e.message);
const lv = await q(`select position, level, title, skill from public.lessons where published order by position`);
ok(lv[0].level === 1 && lv[9].level === 1 && (lv[10] ? lv[10].level === 2 : true), 'levels of 10 in course order', lv.slice(0,12).map(x=>x.position+':'+x.level).join(' '));
ok((await q(`select count(*)::int n from public.lessons where id in (65,66,67) and exercises is not null`))[0].n === 0, 'file codes 1a to 1c not shown');
console.log('skills:', [...new Set(lv.map(x => x.skill))].join(', '));
// anon
const as = async (claims, s, p) => { await db.exec(`set role ${claims.role || 'anon'}`); await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]); try { return (await db.query(s, p)).rows; } finally { await db.exec('reset role'); } };
let err;
const anonRows = await as({ role: 'anon' }, `select id, title from public.lessons`);
try { err = null; await as({ role: 'anon' }, `select summary from public.lessons limit 1`); } catch (x) { err = x.message; } ok(!!err, 'signed out cannot read lesson summaries (titles only)', err);
try { err = null; await as({ role: 'anon' }, `select chords, exercises, seconds from public.lessons limit 1`); } catch (x) { err = x.message; } ok(!!err, 'signed out cannot read chords, exercises or length', err);
ok(anonRows.length === res.published, 'signed out reads the published titles only', String(anonRows.length));
ok(!anonRows.some(r => [25,27,59,60].includes(r.id)), 'held lessons not shown');
try { err = null; await as({ role: 'anon' }, `select * from private.lesson_videos`); } catch (x) { err = x.message; } ok(!!err, 'signed out cannot read video ids', err);
try { err = null; await as({ role: 'authenticated', sub: '00000000-0000-0000-0000-000000000001', email: 'a@x.com' }, `select video_id from private.lesson_videos`); } catch (x) { err = x.message; } ok(!!err, 'signed in cannot read video ids', err);
// people
const U = n => '00000000-0000-0000-0000-00000000000' + n;
await db.exec(`insert into auth.users values ('${U(1)}'),('${U(2)}'),('${U(3)}'),('${U(4)}');
 insert into public.access values ('member@x.com', now() + interval '7 days', 'trial'), ('buyer@x.com', null, null), ('lapsed@x.com', now() - interval '1 minute', 'cancelled');`);
const member = { role: 'authenticated', sub: U(1), email: 'member@x.com' }, buyer = { role: 'authenticated', sub: U(2), email: 'buyer@x.com' }, lapsed = { role: 'authenticated', sub: U(3), email: 'lapsed@x.com' }, stranger = { role: 'authenticated', sub: U(4), email: 'nobody@x.com' };
ok((await as(buyer, `select summary, chords from public.lessons where published`)).length > 0, 'a signed-in buyer reads the lesson details');
ok((await as(stranger, `select title, summary from public.lessons`)).length === 0, 'signed in but not on the buyer list: reads no lessons, no details');
const other = lv.find(x => x.position === 5);
const otherId = (await q(`select id from public.lessons where position = 5 and shelf='course'`))[0].id;
const play = async (who, id) => (await as(who, `select public.lesson_play($1) as r`, [id]))[0].r;
let p = await play(member, otherId); ok(!p.ok && p.reason === 'unavailable', 'no address while the video\'s library does not enforce the token', JSON.stringify(p));
await db.exec(`update private.bunny_libraries set token_on = true where library_id = '825510'`);
p = await play(member, otherId); ok(!p.ok && p.reason === 'unavailable', 'no address while the token key is not in (never an unsigned one)', JSON.stringify(p));
await db.exec(`insert into private.app_secrets values ('bunny_embed_token_key', convert_to('test-key-123','UTF8'))`);
p = await play(member, otherId); ok(p.ok && /iframe\.mediadelivery\.net\/embed\/825510\//.test(p.url) && p.signed === true, 'member gets a signed address in the library its Bunny link names', p.url.replace(/token=[0-9a-f]+/, 'token=…'));
const noLink = (await q(`select count(*)::int n from private.lesson_videos where library_id = '825533'`))[0].n;
ok(noLink === 0, 'every video in the fixture is in the library its link names (825510 today)', String(noLink));
p = await play(buyer, otherId); ok(!p.ok && p.reason === 'club', 'non-member buyer refused a club lesson', JSON.stringify(p));
p = await play(buyer, 67); ok(p.ok, 'non-member buyer gets lesson 1 (free taster)');
p = await play(lapsed, otherId); ok(!p.ok && p.reason === 'club', 'club_until passed: refused');
p = await play(stranger, 67); ok(!p.ok && p.reason === 'notbuyer', 'not on the buyer list: refused even lesson 1');
try { err = null; await as({ role: 'anon' }, `select public.lesson_play(64)`); } catch (x) { err = x.message; } ok(!!err, 'signed out cannot call it', err);
p = await play(member, 25); ok(!p.ok && p.reason === 'missing', 'held lesson refused');
// signed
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
// saving through lesson_progress_save: seconds are joined, the done date changes only on a mark
const sv = async (who, id, seen, pos, mark, rev = 0) => (await as(who, `select public.lesson_progress_save($1, $2, $3, $4, $5) as r`, [id, seen, pos, mark, rev]))[0].r;
const L2 = (await q(`select id from public.lessons where position = 6 and shelf='course'`))[0].id;
let r = await sv(member, L2, 'f0', 8, null); ok(r.seen === 'f0' && r.watched_s === 4 && r.done_at === null, 'save: first device saves seconds 4 to 7', JSON.stringify(r));
r = await sv(member, L2, '0f', 4, null); ok(r.seen === 'ff' && r.watched_s === 8, 'save: a second device saving seconds 0 to 3 at the same time keeps both', JSON.stringify(r));
r = await sv(member, L2, '', 4, 'auto'); const d1 = r.done_at; ok(!!d1, 'save: 90% watched ticks it', String(d1));
r = await sv(member, L2, 'ff', 9, null); ok(r.done_at === d1, 'save: a plain save from a device that missed the tick keeps the tick', String(r.done_at));
r = await sv(member, L2, 'ff', 9, 'undo'); ok(r.done_at === null && r.seen === '' && r.watched_s === 0, 'save: undo clears the tick and the seconds watched', JSON.stringify(r));
r = await sv(member, L2, '0f', 9, null); ok(r.done_at === null && r.rev === 1 && r.stale === true && r.watched_s === 0, 'save: a stale plain save after an undo does not bring the tick back, nor its seconds', JSON.stringify(r));
// two devices that each watched part of a lesson: the joined seconds reach 90% and the database ticks it
const L3 = (await q(`select id, seconds from public.lessons where position = 7 and shelf='course'`))[0];
const half = n => { let h = ''; for (let i = 0; i < Math.ceil(L3.seconds / 4); i++) h += 'f'; return h; };
const bitsTo = (from, to) => { const a = new Array(Math.ceil(L3.seconds / 4)).fill(0); for (let i = from; i < to; i++) a[i >> 2] |= 1 << (i & 3); return a.map(x => x.toString(16)).join(''); };
r = await sv(member, L3.id, bitsTo(0, Math.floor(L3.seconds * 0.5)), 10, null); ok(r.done_at === null, 'save: device A watched the first half, not done yet', r.watched_s + ' of ' + L3.seconds + ' s');
r = await sv(member, L3.id, bitsTo(Math.floor(L3.seconds * 0.5), L3.seconds), 10, null); ok(!!r.done_at && r.watched_s >= Math.ceil(0.9 * L3.seconds), 'save: device B watched the second half, the joined seconds tick it with no mark', r.watched_s + ' of ' + L3.seconds + ' s, done ' + String(r.done_at).slice(0, 16));
r = await sv(member, L3.id, '', 10, 'undo'); ok(r.done_at === null && r.watched_s === 0 && r.rev === 1, 'save: undo still clears it and raises the revision', JSON.stringify(r));
r = await sv(member, L3.id, bitsTo(0, L3.seconds), 10, null, 0); ok(r.done_at === null && r.watched_s === 0 && r.stale === true, 'save: another device still holding the whole lesson from before the undo does not tick it again', JSON.stringify(r));
r = await sv(member, L3.id, bitsTo(0, L3.seconds), 10, 'auto', 0); ok(r.done_at === null && r.watched_s === 0, 'save: nor does its automatic tick', JSON.stringify(r));
r = await sv(member, L3.id, bitsTo(0, L3.seconds), 10, null, 1); ok(!!r.done_at && r.stale === false, 'save: seconds watched again after the undo (this revision) tick it again', r.watched_s + ' of ' + L3.seconds + ' s');
r = await sv(member, L3.id, '', 10, 'undo', 1); r = await sv(member, L3.id, '', 10, 'done', 0); ok(!!r.done_at && r.rev === 2, 'save: Mark as done pressed on a device behind the undo is still applied', JSON.stringify(r));
await sv(buyer, L2, 'ff', 1, 'done'); const mine = (await q(`select done_at from public.lesson_progress where user_id = $1 and lesson_id = $2`, [U(1), L2]))[0];
ok(mine.done_at === null, 'save: another player\'s save goes to their own row only', 'member row still not done');
try { err = null; await sv(stranger, L2, 'ff', 1, 'done'); } catch (x) { err = x.message; } ok(!!err, 'save: not on the buyer list cannot save', err);
try { err = null; await sv(member, L2, 'zz', 1, null); } catch (x) { err = x.message; } ok(!!err, 'save: a bad watched record is refused', err);
ok((await q(`select public.lesson_hex_bits('f0a') as n`))[0].n === 6 && (await q(`select public.lesson_hex_or('1', 'f8') as o`))[0].o === 'f8', 'hex helpers count and join bits');
// a card going away keeps the row, unpublished; a hold removed lets it in
await q(`delete from private.lesson_holds where lesson_id = 27`);
const res2 = (await q(`select public.lessons_sync($1::jsonb) as r`, [JSON.stringify(cards.filter(c => c.id !== otherId))]))[0].r;
const gone = (await q(`select published, position from public.lessons where id = $1`, [otherId]))[0];
ok(gone && gone.published === false && gone.position === null, 'a lesson whose card is gone is unpublished, kept', JSON.stringify(gone));
ok((await q(`select count(*)::int n from public.lesson_progress where lesson_id = $1`, [otherId]))[0].n === 1, 'its progress is kept');
// practice_log kind
ok((await q(`select pg_get_constraintdef(oid) d from pg_constraint where conname='practice_log_kind_ok'`))[0].d.includes('lesson'), 'practice_log takes kind lesson');
// run the file again
await db.exec(readFileSync(sqlFile, 'utf8')); ok(true, 'the file runs again without error');
console.log(fails ? fails + ' failed' : 'all passed'); process.exit(fails ? 1 : 0);
