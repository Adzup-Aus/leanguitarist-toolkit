// FE database and range test: runs docs/sql/004-fl-lessons.sql and 005-fe-exercise-progress.sql in an
// in-memory Postgres (PGlite) with stand-ins for Supabase's auth schema, then checks that every lesson
// card's range expands to the right exercise numbers (the database and the app give the same list for
// all 70 cards), and who may write a tick.  cd tests/sql && npm i && node fe-exercises.test.mjs

import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url'; import { dirname, join } from 'node:path';
const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const [flSql = join(ROOT, 'docs', 'sql', '004-fl-lessons.sql'), cardsFile = join(HERE, 'lesson-cards-fixture.json')] = process.argv.slice(2);
const feSql = join(ROOT, 'docs', 'sql', '005-fe-exercise-progress.sql');
let fails = 0; const ok = (c, m, extra = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (extra ? '  ' + extra : '')); if (!c) fails++; };

// the app's own parser, from js/exercises.js
globalThis.document = { addEventListener() {}, getElementById() { return null; } };
globalThis.localStorage = { getItem() { return null; }, setItem() {} };
const LGExercises = new Function('window', readFileSync(join(ROOT, 'js', 'exercises.js'), 'utf8') + '; return LGExercises;')({ addEventListener() {} });
const expand = LGExercises.expand;

// ---------- the range rules on their own ----------
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cases = [
  ['11 to 15', ['11', '12', '13', '14', '15']], ['206 to 209', ['206', '207', '208', '209']], ['234', ['234']],
  ['10a', ['10a']], ['127A', ['127A']], ['219.1', ['219.1']], ['1, 3 and 5', ['1', '3', '5']], ['6-8', ['6', '7', '8']],
  ['6 – 8', ['6', '7', '8']], ['1; 2 & 3', ['1', '2', '3']], ['11 TO 12', ['11', '12']], ['', []], [null, []], ['see the book', []],
  ['15 to 11', []], ['1 to 500', []], ['3, 3', ['3']], ['007', ['7']], ['86 to 112', Array.from({ length: 27 }, (_, i) => String(86 + i))]
];
for (const [inp, want] of cases) ok(same(expand(inp), want), `app: ${JSON.stringify(inp)} gives ${want.length > 6 ? want.length + ' exercises' : JSON.stringify(want)}`, same(expand(inp), want) ? '' : JSON.stringify(expand(inp)));

const db = new PGlite();
const q = async (s, p) => (await db.query(s, p)).rows;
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
await db.exec(readFileSync(flSql, 'utf8'));
await db.exec(readFileSync(feSql, 'utf8'));
const chk = (await q(`select public.exercise_list('11 to 15') as l`))[0].l;
ok(same(chk, ['11', '12', '13', '14', '15']), 'database: 11 to 15 gives 11, 12, 13, 14, 15', JSON.stringify(chk));
for (const [inp, want] of cases) {
  const got = (await q(`select public.exercise_list($1) as l`, [inp]))[0].l;
  ok(same(got, want), `database: ${JSON.stringify(inp)} the same as the app`, same(got, want) ? '' : JSON.stringify(got));
}

// ---------- all 70 cards ----------
const v = x => Array.isArray(x) ? x.map(i => i && typeof i === 'object' ? (i.value ?? i.name) : i) : (x && typeof x === 'object' ? (x.value ?? x.name ?? null) : x);
const raw = JSON.parse(readFileSync(cardsFile, 'utf8')).results.filter(r => v(r.Brand) === 'LEA112');
const cards = raw.map(r => ({
  id: r.id, order: r.Order, title: r['Lesson title'], exercises: r.Exercises, seconds: r['Length (seconds)'], summary: r['What it teaches'],
  chords: r.Chords, skill_level: v(r['Skill level']), app_tools: v(r['App tools']) || [], practice_tool: v(r['Practice tool']),
  practice_setting: r['Practice setting'], practice_bpm: r['Practice tempo (bpm)'], book_pages: r['Book pages'], status: v(r.Status), video_id: r['Bunny video id'], link: r['Bunny link'], songs: v(r['Songs named']) }));
ok(cards.length === 70, '70 course lesson cards in the fixture', String(cards.length));
// what each card should give, worked out a second way: "a to b" is b - a + 1 numbers, anything else one exercise
const want = s => { const m = String(s || '').match(/^\s*(\d+)\s+to\s+(\d+)\s*$/); if (m) { const out = []; for (let i = +m[1]; i <= +m[2]; i++) out.push(String(i)); return out; } return String(s || '').trim() ? [String(s).trim()] : []; };
let total = 0, mism = [];
for (const c of cards) {
  const app = expand(c.exercises), sql = (await q(`select public.exercise_list($1) as l`, [c.exercises]))[0].l, w = want(c.exercises);
  total += app.length;
  if (!same(app, w) || !same(sql, w)) mism.push(`${c.id} ${JSON.stringify(c.exercises)}: app ${JSON.stringify(app)} database ${JSON.stringify(sql)} want ${JSON.stringify(w)}`);
}
ok(mism.length === 0, 'every one of the 70 cards expands to the right numbers, the same in the app and the database', mism.join(' | '));
console.log(`      ${total} exercise boxes across the 70 cards`);

const res = (await q(`select public.lessons_sync($1::jsonb) as r`, [JSON.stringify(cards)]))[0].r;
const stored = await q(`select id, exercises from public.lessons where published order by position`);
const noBoxes = stored.filter(l => !expand(l.exercises).length).map(l => l.id);
ok(noBoxes.every(id => [65, 66, 67].includes(id)), 'only the lessons with no range (file codes 1a to 1c, left off by FL) show no boxes', JSON.stringify(noBoxes));
ok(!stored.some(l => l.id === 25), 'Smoke on the Water (exercises 121 to 123) is held out of the library', '');

// ---------- who may write ----------
const as = async (claims, s, p) => { await db.exec(`set role ${claims.role || 'anon'}`); await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]); try { return (await db.query(s, p)).rows; } finally { await db.exec('reset role'); } };
const tryAs = async (claims, s, p) => { try { await as(claims, s, p); return null; } catch (x) { return x.message; } };
const U = n => '00000000-0000-0000-0000-00000000000' + n;
await db.exec(`insert into auth.users values ('${U(1)}'),('${U(2)}'),('${U(3)}'),('${U(4)}'),('${U(5)}');
 insert into public.access values ('member@x.com', now() + interval '7 days', 'trial'), ('buyer@x.com', null, null), ('lapsed@x.com', now() - interval '1 minute', 'cancelled'), ('member2@x.com', now() + interval '30 days', 'active');`);
const member = { role: 'authenticated', sub: U(1), email: 'member@x.com' }, buyer = { role: 'authenticated', sub: U(2), email: 'buyer@x.com' },
  lapsed = { role: 'authenticated', sub: U(3), email: 'lapsed@x.com' }, stranger = { role: 'authenticated', sub: U(4), email: 'nobody@x.com' },
  member2 = { role: 'authenticated', sub: U(5), email: 'member2@x.com' };
const L = 4; // Rhythm Part 1, exercises 11 to 15
// the app's save: PostgREST's upsert, which sets every column it sends
const upsert = (who, lesson, ex, done) => tryAs(who, `insert into public.exercise_progress (user_id, lesson_id, exercise, done_at, updated_at) values ($1, $2, $3, $4, now())
  on conflict (user_id, lesson_id, exercise) do update set user_id = excluded.user_id, lesson_id = excluded.lesson_id, exercise = excluded.exercise, done_at = excluded.done_at, updated_at = excluded.updated_at`,
  [who.sub, lesson, ex, done ? new Date().toISOString() : null]);
const mine = async (who, lesson) => (await as(who, `select exercise, done_at from public.exercise_progress where lesson_id = $1 order by exercise`, [lesson]));
const doneOf = rows => rows.filter(r => r.done_at).map(r => r.exercise).sort();

for (const ex of ['11', '12', '14']) ok(!(await upsert(member, L, ex, true)), `a member ticks exercise ${ex}`);
ok(same(doneOf(await mine(member, L)), ['11', '12', '14']), 'the ticks read back on a second device: 3 of 5', JSON.stringify(doneOf(await mine(member, L))));
ok(!(await upsert(member, L, '12', false)), 'a member un-ticks exercise 12');
ok(same(doneOf(await mine(member, L)), ['11', '14']), 'the un-tick carries across: 2 of 5', JSON.stringify(doneOf(await mine(member, L))));
ok(!(await upsert(member, L, '12', true)), 'and ticks it again');
ok(same(doneOf(await mine(member, L)), ['11', '12', '14']), 'back to 3 of 5');
ok(!!(await upsert(member, L, '16', true)), 'an exercise outside the lesson range is refused');
ok(!!(await upsert(member, L, 'abc', true)), 'a made-up exercise code is refused');
ok(!!(await upsert(buyer, L, '11', true)), 'a buyer who is not in the club cannot write a row');
ok(!!(await upsert(lapsed, L, '11', true)), 'a member whose club_until has passed cannot write a row');
ok(!!(await upsert(stranger, L, '11', true)), 'an email not on the buyer list cannot write a row');
ok(!!(await tryAs(member, `insert into public.exercise_progress (user_id, lesson_id, exercise, done_at) values ($1, $2, '11', now())`, [U(5), L])), 'a member cannot write a row for another player');
ok((await mine(member2, L)).length === 0, 'another member does not see the first member\'s ticks');
ok(!!(await tryAs(member, `update public.exercise_progress set exercise = '99' where lesson_id = $1 and exercise = '11'`, [L])) || (await mine(member, L)).every(r => r.exercise !== '99'), 'a tick cannot be moved outside the range');
await db.exec(`update public.access set club_until = now() - interval '1 second' where email = 'member@x.com'`);
ok(!!(await upsert(member, L, '13', true)), 'once the membership ends, a new tick is refused');
ok(doneOf(await mine(member, L)).length === 3, 'and the earlier ticks are kept for when they come back');
ok((await tryAs({ role: 'anon' }, `select * from public.exercise_progress`)) !== null || (await as({ role: 'anon' }, `select * from public.exercise_progress`)).length === 0, 'signed out reads no ticks');

console.log(fails ? `\n${fails} FAILED` : '\nAll passed');
process.exit(fails ? 1 : 0);
