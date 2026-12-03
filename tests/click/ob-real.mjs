// OB real sign-in check on a preview (not part of CI). Signs in brand-new test accounts through a
// temporary n8n job (key in the file named by OB_KEY_FILE), then walks the three engagement fixes:
// Day 1 first, reminders on at sign-up, the Core Chord Formula lesson 1 card, the timer's tick card.
// Also signs in the old club test account (app test link) to check nothing changes for an existing account.
// Usage: node ob-real.mjs <preview> <shots folder> <run tag>
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const base = process.argv[2];
const shots = process.argv[3] || '.';
const tag = (process.argv[4] || 'a').replace(/[^a-z0-9]/g, '').slice(0, 8);
const obKey = readFileSync(process.env.OB_KEY_FILE, 'utf8').trim();
const tlKey = readFileSync(process.env.HOME + '/.adzup_lea112_test_link_key', 'utf8').trim();
const out = []; const row = (ok, what, d = '') => { out.push((ok ? 'PASS ' : 'FAIL ') + what + (d ? '  ' + d : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();

async function signIn(url) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
  await p.goto(url);
  await p.waitForFunction(() => typeof sbUser !== 'undefined' && sbUser && accessOk, null, { timeout: 90000 });
  return { ctx, p, errs };
}
const obUrl = (n, ccf = true) => 'https://n8n.srv895579.hstgr.cloud/webhook/lea112-ob-test?k=' + encodeURIComponent(obKey) + '&n=' + n + '&to=' + encodeURIComponent(base) + (ccf ? '' : '&ccf=no');
const homeText = p => p.evaluate(() => document.getElementById('t-home').innerText);
const reminderRow = p => p.evaluate(async () => { const { data, error } = await sb.from('reminders').select('enabled,remind_at,days,time_zone,skip_if_practised,saved').eq('user_id', sbUser.id).maybeSingle(); return error ? { error: error.message } : data; });

// 1. A brand-new Core Chord Formula buyer
{
  const { ctx, p, errs } = await signIn(obUrl(tag + 'n1'));
  await p.waitForSelector('.ob-start', { timeout: 20000 }).catch(() => null);
  let t = await homeText(p);
  const buttons = await p.$$eval('#t-home button, #t-home a', b => b.map(x => x.innerText.trim()).filter(Boolean));
  row(/Day 1: First chord \+ first song/.test(t) && buttons.length === 1 && buttons[0] === 'Start Day 1', 'New account opens on Home into Day 1 with one button', JSON.stringify(buttons));
  row(!/campfire-ready score|Today's lesson|Start lesson 1 now/.test(t), 'Nothing else on Home while Day 1 waits');
  await p.screenshot({ path: shots + '/ob-1-day1.png' });
  await sleep(2500);
  const r = await reminderRow(p);
  row(r && r.enabled === true && r.saved === true && String(r.remind_at).startsWith('19:30') && JSON.stringify(r.days) === '[1,2,3,4,5,7]' && r.skip_if_practised === true, 'Reminder switched on at sign-up with the defaults', JSON.stringify(r));
  await p.tap('.ob-start');
  await sleep(800);
  t = await homeText(p);
  const running = await p.evaluate(() => timerOn && timerTotal === 600);
  row(running && /Pause/.test(t) && /Tick day 1 done/.test(t), 'Start Day 1 starts the 10-minute timer and shows Tick day 1 done', 'timer on ' + running);
  row(/Your practice reminder is on/.test(t) && /7:30 pm/.test(t), 'Home tells the player the reminder is on, with Change or turn off');
  row(/Start lesson 1 now/.test(t), 'Core Chord Formula buyer sees Start lesson 1 now on Home');
  const href = await p.$eval('.ob-l1', a => a.href + ' ' + a.target).catch(() => '');
  row(/m\.leanguitarist\.com\/courses\/products\/801176bd.*\/lessons\/f3615b5f-5890-4ee9-8d32-49da215c6ca9 _blank/.test(href), 'The card opens Module 1, lesson 1 in a new tab', href.slice(0, 60) + '…');
  await p.screenshot({ path: shots + '/ob-2-started.png', fullPage: true });
  // the timer reaches 0:00 without the day ticked
  await p.evaluate(() => { timerStartAt -= 601000; });
  await p.waitForFunction(() => document.getElementById('loginGate').dataset.screen === 'obtick' && document.getElementById('loginGate').style.display === 'flex', null, { timeout: 5000 }).catch(() => null);
  const g = await p.evaluate(() => ({ s: document.getElementById('loginGate').dataset.screen, txt: document.getElementById('siBody').innerText }));
  row(g.s === 'obtick' && /Tick Day 1 done\?/.test(g.txt), 'When the 10 minutes end, a card asks to tick Day 1', g.txt.replace(/\s+/g, ' ').slice(0, 80));
  await p.screenshot({ path: shots + '/ob-3-tick.png' });
  await p.tap('#siBody .btn:not(.ghost)');
  await sleep(1000);
  const ticked = await p.evaluate(() => !!practiceDone[1]);
  t = await homeText(p);
  row(ticked && /Day 2: Second song/.test(t), 'Tick from the card ticks Day 1 and Home moves to Day 2');
  // OK on the reminder notice hides it
  await p.tap('.ob-rm .ob-rmok'); await sleep(300);
  row(!/Your practice reminder is on/.test(await homeText(p)), 'OK hides the reminder notice');
  // the Change or turn off path: the reminders screen opens with it on
  await p.evaluate(() => { localStorage.removeItem('lg_ob_rm_seen:' + sbUser.id); renderHome(); });
  await p.tap('.ob-rm .btn:not(.ob-rmok)'); await sleep(2500);
  const rs = await p.evaluate(() => ({ s: document.getElementById('loginGate').dataset.screen, on: (document.querySelector('#siBody .rmsw') || {}).getAttribute && document.querySelector('#siBody .rmsw').getAttribute('aria-checked') }));
  row(rs.s === 'reminders' && rs.on === 'true', 'Change or turn off opens the reminders screen with the switch on', JSON.stringify(rs));
  // turn it off and save: stays off after a reload (no switch back on)
  await p.tap('#siBody .rmsw'); await p.tap('#rmSaveBtn'); await sleep(2000);
  await p.reload(); await p.waitForFunction(() => typeof sbUser !== 'undefined' && sbUser && accessOk, null, { timeout: 60000 }); await sleep(4000);
  const r2 = await reminderRow(p);
  row(r2 && r2.enabled === false && r2.saved === true, 'Turned off by the player stays off after a reload', JSON.stringify(r2));
  t = await homeText(p);
  row(!/Start Day 1/.test(t) && /Day 2/.test(t), 'After a reload Home is the normal Home on Day 2');
  // Lessons tab row
  await p.evaluate(() => switchTab('lessons')); await sleep(2000);
  const lt = await p.evaluate(() => document.getElementById('t-lessons').innerText);
  row(/Start lesson 1 now/.test(lt), 'Lessons tab shows the Core Chord Formula lesson 1 card');
  await p.screenshot({ path: shots + '/ob-4-lessons.png' });
  row(errs.length === 0, 'No script errors (new account)', errs.join(' | ').slice(0, 200));
  await ctx.close();
}

// 2. A brand-new buyer without Core Chord Formula on their row: no course card
{
  const { ctx, p, errs } = await signIn(obUrl(tag + 'n2', false));
  await p.waitForSelector('.ob-start', { timeout: 20000 }).catch(() => null);
  await p.tap('.ob-start'); await sleep(2500);
  const t = await homeText(p);
  row(!/Start lesson 1 now/.test(t), 'Buyer whose row does not name Core Chord Formula sees no course card');
  row(errs.length === 0, 'No script errors (non-course buyer)', errs.join(' | ').slice(0, 200));
  await ctx.close();
}

// 3. A second device for account 1 (fresh browser, same account): progress arrives, no Day 1 screen
{
  const { ctx, p, errs } = await signIn(obUrl(tag + 'n1'));
  await sleep(6000);
  const t = await homeText(p);
  row(!/Start Day 1/.test(t) && /Day 2/.test(t), 'Same account on a fresh device: no Day 1 screen, Home on Day 2');
  row(errs.length === 0, 'No script errors (second device)', errs.join(' | ').slice(0, 200));
  await ctx.close();
}

// 4. The old club test account: no Day 1 screen when it has progress, reminder left as it was
{
  const { ctx, p, errs } = await signIn('https://n8n.srv895579.hstgr.cloud/webhook/lea112-test-link?k=' + encodeURIComponent(tlKey) + '&to=' + encodeURIComponent(base));
  const before = await reminderRow(p);
  await sleep(6000);
  const after = await reminderRow(p);
  const made = await p.evaluate(() => sbUser.created_at);
  if (LGOnboardIsNew(made)) row(after && after.saved === true, 'Club test account (made ' + String(made).slice(0, 10) + ', inside the 3 days): has a saved reminder row, never switched on twice', JSON.stringify(after));
  else row(JSON.stringify(before) === JSON.stringify(after), 'Old account (made ' + String(made).slice(0, 10) + '): reminder row untouched', JSON.stringify(after));
  const used = await p.evaluate(() => LGOnboard._usedNothing());
  const t = await homeText(p);
  row(used ? /Start Day 1/.test(t) : !/Start Day 1/.test(t), 'Old account: Day 1 screen only if it has done nothing', 'used nothing: ' + used);
  await p.screenshot({ path: shots + '/ob-5-old.png', fullPage: true });
  row(errs.length === 0, 'No script errors (old account)', errs.join(' | ').slice(0, 200));
  await ctx.close();
}
function LGOnboardIsNew(made) { return Date.now() - Date.parse(made) < 3 * 86400000; }

await browser.close();
writeFileSync(shots + '/ob-results.txt', out.join('\n') + '\n');
console.log(out.join('\n'));
