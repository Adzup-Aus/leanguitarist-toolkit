// FM real sign-in check on a preview (not part of CI): the done-means test in docs/001-app-next-version-prd.md
// (row FM). Signs in the club test account through the app test link on two separate browsers (two devices),
// runs a ladder from 40 to 60 with Clean, Not yet and Clean on a real lesson whose target is 60, times every
// booked click, checks the best tempo saves and shows on the second device, that reaching 60 offers the tick,
// and that a lesson with no target shows no ladder. The account's row for that exercise is put back as it was.
// Key read from ~/.adzup_lea112_test_link_key.   node fm-real.mjs <preview address> [screenshot folder]
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const base = process.argv[2];
const shots = process.argv[3] || '.';
const key = readFileSync(process.env.HOME + '/.adzup_lea112_test_link_key', 'utf8').trim();
const out = []; let fails = 0;
const row = (ok, what, d = '') => { out.push((ok ? 'PASS ' : 'FAIL ') + what + (d ? '  ' + d : '')); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const errs = [];
async function device(name) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(name + ': ' + String(e.message)));
  await p.goto('https://n8n.srv895579.hstgr.cloud/webhook/lea112-test-link?k=' + encodeURIComponent(key) + '&to=' + encodeURIComponent(base));
  await p.waitForFunction(() => typeof sbUser !== 'undefined' && sbUser && typeof accessOk !== 'undefined' && accessOk, null, { timeout: 90000 });
  await p.evaluate(async () => { await LGClub.refresh(); await LGLessons.load(true); await LGExercises.load(true); await LGLadder.load(true); });
  await sleep(1000);
  return { ctx, p };
}
const A = await device('device A');
const me = await A.p.evaluate(() => ({ email: sbUser.email, member: LGClub.isMember(), n: LGLessons.list().length }));
row(me.member && me.n > 0, 'Device A: signed in on the preview through the test link as a club member', `${me.email.replace(/^[^+]*\+/, '…+')}, ${me.n} lessons`);
const L = await A.p.evaluate(() => LGLessons.list().map(l => ({ id: l.id, title: l.title, ex: LGExercises.expand(l.exercises), bpm: LGLadder.target(l) })));
const withT = L.filter(l => l.bpm && l.ex.length);
row(withT.length > 0, 'Lessons with a target tempo and exercises', withT.map(l => `${l.title} (${l.bpm})`).join('; '));
const les = withT.find(l => l.bpm === 60) || withT[0];
const exN = les.ex[0];
const before = await A.p.evaluate(async ([l, x]) => { const { data } = await sb.from('exercise_progress').select('lesson_id,exercise,done_at,best_bpm,best_at').eq('lesson_id', l).eq('exercise', x).maybeSingle(); return data; }, [les.id, exN]);
// start from no best on this exercise, so the climb is the whole ladder
if (before && before.best_bpm != null) await A.p.evaluate(async ([l, x]) => { await sb.from('exercise_progress').update({ best_bpm: null, best_at: null }).eq('lesson_id', l).eq('exercise', x); localStorage.removeItem('lg_ladder:' + sbUser.id); await LGLadder.load(true); }, [les.id, exN]);
await A.p.evaluate(id => flOpen(id), les.id); await sleep(1200);
const card = await A.p.evaluate(() => (document.getElementById('fmBox') || {}).innerText || '');
row(/Tempo ladder/.test(card) && new RegExp('Target ' + les.bpm).test(card), `Device A: "${les.title}" shows the ladder card, target ${les.bpm}`, card.replace(/\s+/g, ' ').slice(0, 100));
await A.p.screenshot({ path: shots + '/fm-card-a.png' });
await A.p.tap(`#fmBox .fm-go[data-x="${exN}"]`); await sleep(500);
const st = () => A.p.evaluate(() => ({ bpm: LGMetronome.state.bpm, running: !!(LGMetronome.clock && LGMetronome.clock.running), strip: !!document.getElementById('fmStrip') }));
let s = await st();
const start = Math.max(40, les.bpm - 20);
row(s.strip && s.bpm === start, `Device A: "Tempo ladder" on exercise ${exN} opens the metronome at ${start}`, `${s.bpm} bpm, strip ${s.strip}`);
await A.p.evaluate(() => { window.__c = []; const c = LGClock.click; LGClock.click = function (t) { window.__c.push(t); return c.apply(this, arguments); }; const b = document.querySelector('#mStrum button[data-p=""]'); if (b) b.click(); });
await A.p.tap('#mPlay'); await sleep(3200);
const seq = [s.bpm];
await A.p.tap('#fmClean'); await sleep(2600); seq.push((await st()).bpm);
await A.p.tap('#fmNot'); await sleep(2400); seq.push((await st()).bpm);
await A.p.tap('#fmClean'); await sleep(2400); seq.push((await st()).bpm);
while ((await st()).bpm < les.bpm && seq.length < 20) { await A.p.tap('#fmClean'); await sleep(2300); seq.push((await st()).bpm); }
await A.p.tap('#fmClean'); await sleep(1500);   // clean at the target
row(seq[1] === start + 5 && seq[2] === start + 5 && seq[3] === start + 10 && seq[seq.length - 1] === les.bpm, `Device A: the ladder runs ${start} to ${les.bpm} with Clean, Not yet and Clean`, seq.join(' -> '));
await A.p.screenshot({ path: shots + '/fm-ladder-a.png' });
await A.p.tap('#mPlay'); await sleep(300);
const c = await A.p.evaluate(() => window.__c);
const tempos = []; for (let b = start; b <= les.bpm; b += 5) tempos.push(b); if (!tempos.includes(les.bpm)) tempos.push(les.bpm);
const beats = tempos.map(b => 60 / b); const gaps = []; for (let i = 1; i < c.length; i++) gaps.push(c[i] - c[i - 1]);
const worst = Math.max(...gaps.map(g => Math.min(...beats.map(b => Math.abs(g - b))))) * 1000;
const heard = tempos.filter((b, i) => gaps.some(g => Math.abs(g - beats[i]) < 0.002));
row(heard.length === tempos.length && worst < 2, 'Device A: the click stays on time at every step (every gap one beat at a ladder tempo)', `${c.length} clicks, tempos heard ${heard.join(', ')}, worst ${worst.toFixed(2)} ms off a beat`);
const tick = await A.p.$('#fmTick');
row(!!tick, `Device A: reaching ${les.bpm} offers the tick`, tick ? (await tick.innerText()) : 'no tick offer' + (before && before.done_at ? ' (exercise was already ticked: the strip says so instead)' : ''));
await sleep(1500);
const saved = await A.p.evaluate(async ([l, x]) => { const { data } = await sb.from('exercise_progress').select('best_bpm,done_at').eq('lesson_id', l).eq('exercise', x).maybeSingle(); return data; }, [les.id, exN]);
row(saved && saved.best_bpm === les.bpm, `Account: the best clean tempo saved is ${les.bpm}, the tick left as it was`, JSON.stringify(saved));
await A.p.evaluate(() => closeMetronome());
// device B: a second browser, same member
const B = await device('device B');
await B.p.evaluate(id => flOpen(id), les.id); await sleep(1500);
const cardB = await B.p.evaluate(() => (document.getElementById('fmBox') || {}).innerText || '');
row(new RegExp('Exercise ' + exN + '\\s*best ' + les.bpm + ' of ' + les.bpm).test(cardB), `Device B: the card shows "best ${les.bpm} of ${les.bpm}" on exercise ${exN}`, cardB.replace(/\s+/g, ' ').slice(0, 140));
await B.p.screenshot({ path: shots + '/fm-card-b.png' });
const noT = L.find(l => !l.bpm && l.ex.length);
if (noT) { await B.p.evaluate(id => flOpen(id), noT.id); await sleep(900); row(!(await B.p.$('#fmBox')), `Device B: "${noT.title}" has no target tempo and shows no ladder`, `ladder ${!!(await B.p.$('#fmBox'))}, exercise boxes ${!!(await B.p.$('#feBox'))}`); }
// put the account's row back as it was
await A.p.evaluate(async ([l, x, b]) => {
  if (!b) await sb.from('exercise_progress').delete().eq('lesson_id', l).eq('exercise', x);
  else await sb.from('exercise_progress').update({ done_at: b.done_at, best_bpm: b.best_bpm, best_at: b.best_at }).eq('lesson_id', l).eq('exercise', x);
  localStorage.removeItem('lg_ladder:' + sbUser.id);
}, [les.id, exN, before]);
const after = await A.p.evaluate(async ([l, x]) => { const { data } = await sb.from('exercise_progress').select('lesson_id,exercise,done_at,best_bpm,best_at').eq('lesson_id', l).eq('exercise', x).maybeSingle(); return data; }, [les.id, exN]);
row(JSON.stringify(after) === JSON.stringify(before), "Clean-up: the account's row for that exercise is back as it was", JSON.stringify(after));
row(errs.length === 0, 'No script errors on either device', errs.slice(0, 3).join(' | ') || 'none');
await browser.close();
const txt = `FM real sign-in check, ${base}, ${new Date().toISOString()}\n` + out.join('\n');
console.log(txt); writeFileSync(shots + '/fm-real.txt', txt);
process.exitCode = fails ? 1 : 0;
