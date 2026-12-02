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
  p.on('pageerror', e => errs.push(name + ': ' + String(e.message) + ' @ ' + String(e.stack || '').split('\n').slice(0, 4).join(' < ')));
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
const plBefore = await A.p.evaluate(() => plLoad().filter(e => e.k === 'metronome').length);
await A.p.tap('#mPlay'); await sleep(3200);
const seq = [s.bpm], marks = [];
const tapMark = async sel => { await A.p.tap(sel); const m = await A.p.evaluate(() => [LGClock.now(), LGMetronome.state.bpm]); marks.push(m); return m[1]; };
seq.push(await tapMark('#fmClean')); await sleep(2600);
seq.push(await tapMark('#fmNot')); await sleep(2400);
seq.push(await tapMark('#fmClean')); await sleep(2400);
while ((await st()).bpm < les.bpm && seq.length < 20) { seq.push(await tapMark('#fmClean')); await sleep(2300); }
await tapMark('#fmClean'); await sleep(1500);   // clean at the target
row(seq[1] === start + 5 && seq[2] === start + 5 && seq[3] === start + 10 && seq[seq.length - 1] === les.bpm, `Device A: the ladder runs ${start} to ${les.bpm} with Clean, Not yet and Clean`, seq.join(' -> '));
await A.p.screenshot({ path: shots + '/fm-ladder-a.png' });
await A.p.tap('#mPlay'); await sleep(500);
const plAfter = await A.p.evaluate(() => { const a = plLoad().filter(e => e.k === 'metronome'); return { n: a.length, s: a.length ? a[a.length - 1].s : 0 }; });
row(plAfter.n === plBefore + 1 && plAfter.s >= 10, 'Device A: Stop adds the run to the practice log (metronome minutes)', `${plAfter.n - plBefore} new entry, ${plAfter.s} s`);
// each gap must be one beat at the tempo of the step it falls in. The clock books 0.25 s ahead and fixes each gap when it
// books the click that starts it (js/clock.js): a gap takes the new tempo when its first click is more than 0.3 s after
// the tap; one whose first click is 0.15 to 0.3 s after a tap was booked around the tap and may be either tempo
const c = await A.p.evaluate(() => window.__c);
let worst = 0, bad = 0; const perStep = {};
for (let i = 1; i < c.length; i++) { let bpm = start, alt = null; for (const [t, b] of marks) { if (c[i - 1] > t + 0.3) { bpm = b; alt = null; } else if (c[i - 1] > t + 0.15) alt = b; } const off = Math.min(...[bpm, alt].filter(x => x).map(x => Math.abs(c[i] - c[i - 1] - 60 / x) * 1000)); worst = Math.max(worst, off); if (off >= 2) bad++; perStep[bpm] = (perStep[bpm] || 0) + 1; }
const wantSteps = []; for (let b = start; b < les.bpm; b += 5) wantSteps.push(b); wantSteps.push(les.bpm);
row(bad === 0 && wantSteps.every(b => perStep[b]), 'Device A: the click stays on time at every step (each gap one beat at that step\'s tempo, across every change)', `${c.length} clicks, gaps per tempo ${JSON.stringify(perStep)}, worst ${worst.toFixed(2)} ms off`);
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
// the tick from the ladder: tapped on A, seen on B with the best kept; un-ticked on B, the best still kept
const bestOf = async () => (await A.p.evaluate(async ([l, x]) => { const { data } = await sb.from('exercise_progress').select('best_bpm,done_at').eq('lesson_id', l).eq('exercise', x).maybeSingle(); return data; }, [les.id, exN])) || {};
if (!(before && before.done_at)) {
  await A.p.evaluate(id => flOpen(id), les.id); await sleep(800);
  await A.p.tap(`#fmBox .fm-go[data-x="${exN}"]`); await sleep(400);
  await A.p.evaluate(() => { const e = document.getElementById('mSlider'); e.value = 60; e.dispatchEvent(new Event('input')); }); await sleep(200);
  const t1 = await A.p.$('#fmTick'); if (t1) { await A.p.tap('#fmTick'); await sleep(1500); }
  await A.p.evaluate(() => closeMetronome());
  await B.p.evaluate(async id => { await LGExercises.load(true); await LGLadder.load(true); flOpen(id); }, les.id); await sleep(1200);
  const onB = await B.p.evaluate(x => { const b = document.querySelector(`#feBox .fe-ex[data-x="${x}"]`); return b && b.getAttribute('aria-checked') === 'true'; }, exN);
  let r = await bestOf();
  row(!!t1 && onB && r.best_bpm === les.bpm && !!r.done_at, `Device A taps "Tick exercise ${exN} as done": device B shows it ticked, best ${les.bpm} kept`, `ticked on B ${onB}, account ${JSON.stringify(r)}`);
  await B.p.tap(`#feBox .fe-ex[data-x="${exN}"]`); await sleep(1500);
  r = await bestOf();
  row(r.best_bpm === les.bpm && !r.done_at, `Device B un-ticks exercise ${exN}: the best tempo stays`, JSON.stringify(r));
}
// the metronome's + during a ladder (real account): the ladder follows the live tempo and Clean credits it
{ await A.p.evaluate(async ([l, x]) => { await sb.from('exercise_progress').update({ best_bpm: null, best_at: null }).eq('lesson_id', l).eq('exercise', x); localStorage.removeItem('lg_ladder:' + sbUser.id); await LGLadder.load(true); flOpen(l); }, [les.id, exN]); await sleep(1000);
  await A.p.tap(`#fmBox .fm-go[data-x="${exN}"]`); await sleep(400);
  await A.p.tap('#mPlus'); await sleep(150); await A.p.tap('#mPlus'); await sleep(300);
  const shownBpm = await A.p.evaluate(() => (document.getElementById('fmBpm') || {}).textContent);
  await A.p.tap('#fmClean'); await sleep(2000);
  const r = await bestOf(), now = await st();
  row(shownBpm === String(start + 2) && r.best_bpm === start + 2 && now.bpm === start + 7, `Device A: + twice on the metronome during a ladder: the strip shows ${start + 2}, Clean saves ${start + 2} and steps to ${start + 7}`, `strip ${shownBpm}, account best ${r.best_bpm}, now ${now.bpm}`);
  await A.p.evaluate(() => closeMetronome()); }
// two devices: A opens its ladder (it has read best 42), then B saves 58, then A plays clean at 45. A's save is the
// database's conditional update, so the account keeps 58 and A shows it
{ await A.p.evaluate(([l, x]) => fmOpen(l, x), [les.id, exN]); await sleep(1200);
  await B.p.evaluate(async ([l, x]) => { await sb.from('exercise_progress').update({ best_bpm: 58 }).eq('lesson_id', l).eq('exercise', x); }, [les.id, exN]);
  await A.p.evaluate(() => { const e = document.getElementById('mSlider'); e.value = 45; e.dispatchEvent(new Event('input')); }); await sleep(300);
  await A.p.tap('#fmClean'); await sleep(2000);
  const r = await bestOf(), strip = await A.p.evaluate(() => (document.getElementById('fmBest') || {}).textContent);
  row(r.best_bpm === 58 && /best 58/.test(strip), 'Two devices: A plays clean at 45 after B saved 58: the account keeps 58 and A shows "best 58"', `account ${r.best_bpm}, A's strip "${strip}"`);
  await A.p.evaluate(() => closeMetronome()); }
// an offline reset then a Clean at 40 on A; back online, B reads 40
{ await A.ctx.setOffline(true);
  await A.p.evaluate(([l, x]) => fmOpen(l, x), [les.id, exN]); await sleep(300);
  await A.p.tap('#fmReset'); await sleep(100); await A.p.tap('#fmReset'); await sleep(500);
  await A.p.tap('#fmClean'); await sleep(800);
  const off = await A.p.evaluate(() => (document.getElementById('fmBest') || {}).textContent);
  await A.p.evaluate(() => closeMetronome());
  await A.ctx.setOffline(false); await A.p.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(3000);
  await B.p.evaluate(async id => { localStorage.removeItem('lg_ladder:' + sbUser.id); await LGLadder.load(true); flOpen(id); }, les.id); await sleep(1200);
  const cardB2 = await B.p.evaluate(() => (document.getElementById('fmBox') || {}).innerText || '');
  const r = await bestOf();
  row(/best 40/.test(off) && r.best_bpm === start && new RegExp('Exercise ' + exN + '\\s*best ' + start).test(cardB2), `Device A offline: Reset then Clean at ${start}; back online the account holds ${start} and device B shows it`, `offline strip "${off}", account ${r.best_bpm}, B "${(cardB2.match(new RegExp('Exercise ' + exN + '[^E]*')) || [''])[0].trim()}"`); }
// Reset on device B (two taps): device A then shows "not started"
{ await B.p.evaluate(([l, x]) => fmOpen(l, x), [les.id, exN]); await sleep(300);
  await B.p.tap('#fmReset'); await sleep(100); await B.p.tap('#fmReset'); await sleep(1500);
  await B.p.evaluate(() => closeMetronome());
  await A.p.evaluate(async id => { await LGLadder.load(true); flOpen(id); }, les.id); await sleep(1200);
  const cA = await A.p.evaluate(() => (document.getElementById('fmBox') || {}).innerText || '');
  const r = await bestOf();
  row(r.best_bpm == null && new RegExp('Exercise ' + exN + '\\s*not started').test(cA), 'Device B: Reset best tempo (two taps) clears it; device A shows "not started"', `account ${r.best_bpm}, A "${(cA.match(new RegExp('Exercise ' + exN + '[^E]*')) || [''])[0].trim()}"`); }
// A still shows a best, B resets, A plays clean at 40 without reading again: A's run is still sent and recorded
{ await A.p.evaluate(async ([l, x]) => { await sb.from('exercise_progress').update({ best_bpm: 55, best_at: new Date().toISOString() }).eq('lesson_id', l).eq('exercise', x); await LGLadder.load(true); }, [les.id, exN]); await sleep(500);
  await B.p.evaluate(async ([l, x]) => { await LGLadder.load(true); fmOpen(l, x); }, [les.id, exN]); await sleep(800);
  await B.p.tap('#fmReset'); await sleep(100); await B.p.tap('#fmReset'); await sleep(1500); await B.p.evaluate(() => closeMetronome());
  await A.p.evaluate(([l, x]) => fmOpen(l, x), [les.id, exN]); await A.p.tap('#fmClean'); await sleep(2000);
  const r = await bestOf();
  row(r.best_bpm === start, `Device A plays clean at ${start} after device B reset the exercise: the account records ${start}`, `account ${r.best_bpm}`);
  await A.p.evaluate(() => closeMetronome()); }
// a reset tapped offline on A, then B records 60, then A comes back online: the late reset does not clear B's 60
{ await A.ctx.setOffline(true);
  await A.p.evaluate(([l, x]) => fmOpen(l, x), [les.id, exN]); await sleep(300);
  await A.p.tap('#fmReset'); await sleep(100); await A.p.tap('#fmReset'); await sleep(500); await A.p.evaluate(() => closeMetronome());
  await sleep(1500);
  await B.p.evaluate(async ([l, x]) => { await LGLadder.load(true); fmOpen(l, x); const e = document.getElementById('mSlider'); e.value = 60; e.dispatchEvent(new Event('input')); }, [les.id, exN]); await sleep(300);
  await B.p.tap('#fmClean'); await sleep(2000); await B.p.evaluate(() => closeMetronome());
  await A.ctx.setOffline(false); await A.p.evaluate(() => window.dispatchEvent(new Event('online'))); await sleep(3000);
  const r = await bestOf();
  row(r.best_bpm === 60, "Device A's reset, tapped offline before device B played clean at 60, arrives late and leaves B's 60", `account ${r.best_bpm}`); }
// above the target by hand, then back to it: the cap is back
{ await A.p.evaluate(([l, x]) => fmOpen(l, x), [les.id, exN]); await sleep(300);
  await A.p.evaluate(t => { const e = document.getElementById('mSlider'); e.value = t + 1; e.dispatchEvent(new Event('input')); }, les.bpm); await sleep(200);
  await A.p.evaluate(t => { const e = document.getElementById('mSlider'); e.value = t; e.dispatchEvent(new Event('input')); }, les.bpm); await sleep(200);
  await A.p.tap('#fmClean'); await sleep(800);
  const b = (await st()).bpm; await A.p.evaluate(() => closeMetronome());
  row(b === les.bpm, `Device A: tempo set to ${les.bpm + 1} by hand and back to ${les.bpm}; Clean stays at ${les.bpm}`, `${b} bpm`); }
// a lesson whose target is not 60
{ const o = withT.find(l => l.bpm !== 60);
  if (o) { await A.p.evaluate(id => flOpen(id), o.id); await sleep(900); await A.p.tap(`#fmBox .fm-go[data-x="${o.ex[0]}"]`); await sleep(400);
    const b0 = (await st()).bpm; await A.p.evaluate(() => closeMetronome());
    row(b0 === Math.max(40, o.bpm - 20), `Device A: "${o.title}" (target ${o.bpm}) opens its ladder at ${Math.max(40, o.bpm - 20)}`, `${b0} bpm`); } }
// put the account's row back as it was
await A.p.evaluate(async ([l, x, b]) => {
  if (!b) await sb.from('exercise_progress').delete().eq('lesson_id', l).eq('exercise', x);
  else await sb.from('exercise_progress').update({ done_at: b.done_at, best_bpm: b.best_bpm, best_at: b.best_at }).eq('lesson_id', l).eq('exercise', x);
  localStorage.removeItem('lg_ladder:' + sbUser.id);
}, [les.id, exN, before]);
const after = await A.p.evaluate(async ([l, x]) => { const { data } = await sb.from('exercise_progress').select('lesson_id,exercise,done_at,best_bpm,best_at').eq('lesson_id', l).eq('exercise', x).maybeSingle(); return data; }, [les.id, exN]);
row(JSON.stringify(after) === JSON.stringify(before), "Clean-up: the account's row for that exercise is back as it was", JSON.stringify(after));
// Bunny's player beacon (assets.mediadelivery.net/rum.js) cannot send while this test takes the browser offline on purpose:
// that error is the video host's, listed, not counted. Every other script error fails.
const bunny = errs.filter(e => /mediadelivery\.net\/rum\.js/.test(e)), own = errs.filter(e => !/mediadelivery\.net\/rum\.js/.test(e));
row(own.length === 0, 'No script errors on either device (apart from the video host\'s beacon while offline)', (own.slice(0, 3).join(' | ') || 'none') + (bunny.length ? `; Bunny's rum.js beacon failed ${bunny.length}x while offline` : ''));
await browser.close();
const txt = `FM real sign-in check, ${base}, ${new Date().toISOString()}\n` + out.join('\n');
console.log(txt); writeFileSync(shots + '/fm-real.txt', txt);
process.exitCode = fails ? 1 : 0;
