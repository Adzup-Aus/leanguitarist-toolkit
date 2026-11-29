// Click test for the Lean Guitarist app (app.leanguitarist.com).
// Method: adzup-framework Framework/App_Build/Live_Test_Gate.md (27 Nov 2026). It opens the app in a
// real browser at phone size, fails on any script error, and clicks every control on every screen it
// can reach, including the ones behind other controls (the metronome, the tuner, the play-along, the
// account and reminder screens, the Songbook songs).
// The app needs a signed-in buyer (the sign-in gate, PR #9). The click pass signs in as a pretend
// buyer inside the test browser only: a made-up Supabase session is put in the browser's storage and
// every Supabase request is answered by the test (the buyer check says yes, saves are accepted, nothing
// reaches Supabase). The app's code is not changed and has no test switch. A separate signed-out pass
// checks that the gate shows, cannot be closed, keeps everything behind it still, and that its own
// sign-in and code screens work.
//
//   node click-test.mjs local          every pull request: serves this repo on this machine
//   node click-test.mjs <address>      a Netlify preview, e.g. https://deploy-preview-19--leanguitar.netlify.app
//   node click-test.mjs live           app.leanguitarist.com, after every deploy and every morning
//
// Read only everywhere: the requests that would send a sign-in email or write to Supabase are
// answered by the test itself (every write to any address is held back in the browser), and outside
// links are checked, not opened.
// Each line printed is one control and what it did; that table is the evidence a pull request or
// report quotes (it is also written to the GitHub run summary). A control fails when clicking it
// raises a script error or when nothing at all happens (no screen, sound, text or state change).
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = process.argv[2] || 'local';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const MARK = 'click-test: code refused on purpose';
// the pretend buyer: exists only inside the test browser
const SB_KEY = 'sb-xoyatbnihfnbovnstewu-auth-token';
const BUYER = { id: '00000000-0000-4000-8000-00000000c7e5', email: 'click-test-buyer@example.com' };
const rows = [];
let failed = 0;
const row = (pass, control, what) => { rows.push([pass ? 'PASS' : 'FAIL', control, what]); if (!pass) failed++; };

// ---------- where the app is ----------
let base, server;
if (arg === 'local') {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
  server = createServer(async (req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const f = normalize(join(ROOT, p));
    if (!f.startsWith(ROOT) || /node_modules|\/\.git/.test(f)) { res.writeHead(404); return res.end(); }
    try { const body = await readFile(f); res.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body); }
    catch { res.writeHead(404); res.end('not found'); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
} else {
  base = arg === 'live' ? 'https://app.leanguitarist.com/' : new URL(arg).href;
}
const origin = new URL(base).origin;

// ---------- the browser ----------
const browser = await chromium.launch({
  ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), // PW_CHANNEL=chrome uses the Mac's own Chrome
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
let held = 0;
const heldHosts = new Set();
// Supabase's answers for the pretend buyer: the buyer check finds the email, the account has no saved
// progress yet, every save is accepted (and counted as held back). Nothing is sent to Supabase.
function buyerAnswer(req) {
  const u = new URL(req.url()), m = req.method(), path = u.pathname;
  const json = (status, body) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }, body: body === undefined ? '' : JSON.stringify(body) });
  if (m === 'OPTIONS') return json(200, {});
  if (!['GET', 'HEAD'].includes(m)) { held++; heldHosts.add(u.host); }
  const user = { id: BUYER.id, aud: 'authenticated', role: 'authenticated', email: BUYER.email, app_metadata: { provider: 'email' }, user_metadata: {} };
  if (path.endsWith('/auth/v1/user')) return json(200, user);
  if (path.endsWith('/auth/v1/logout')) return json(204);
  // signed out from the account screen and back in: the code is accepted for the pretend buyer
  if (path.endsWith('/auth/v1/token') || path.endsWith('/auth/v1/verify')) return json(200, { access_token: 'click-test', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'click-test-refresh', user });
  if (path.startsWith('/auth/')) return json(200, {});
  const table = path.split('/').pop();
  const one = /vnd\.pgrst\.object/.test(req.headers()['accept'] || '');
  const rows = m === 'GET' ? (table === 'access' ? [{ email: BUYER.email, first_name: 'Test' }] : []) : (table === 'progress' ? [{ user_id: BUYER.id }] : []);
  if (one) return rows.length ? json(200, rows[0]) : json(406, { code: 'PGRST116', details: 'The result contains 0 rows', hint: null, message: 'JSON object requested, multiple (or no) rows returned' });
  return json(m === 'GET' ? 200 : 201, rows);
}
// The click pass runs with service workers blocked, so every request goes through the guard below
// (a service worker's own requests can bypass it); the service worker is checked in its own tab.
async function makeWorker({ sw = false, signedIn = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, permissions: ['microphone'], serviceWorkers: sw ? 'allow' : 'block' });
  // Count sounds, opened windows and media plays, so a Play button that makes no sound is seen
  await ctx.addInitScript(({ signedIn, key, buyer }) => {
    // every load starts as a new player on a new phone, so one trial's saved choices never change the next
    try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
    // the pretend buyer's session, as supabase-js stores it after a real sign-in (the token is made up and
    // only ever shown to the test's own answers below)
    if (signedIn) try {
      const b64 = o => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
      const exp = Math.floor(Date.now() / 1000) + 30 * 86400;
      const user = { id: buyer.id, aud: 'authenticated', role: 'authenticated', email: buyer.email, app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-11-01T00:00:00Z' };
      localStorage.setItem(key, JSON.stringify({ access_token: b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: buyer.id, email: buyer.email, role: 'authenticated', aud: 'authenticated', exp }) + '.click-test', token_type: 'bearer', expires_in: 30 * 86400, expires_at: exp, refresh_token: 'click-test-refresh', user }));
    } catch (_) {}
    window.__ct = { sounds: 0, opened: [], media: 0 };
    // remove Netlify's preview toolbar (an iframe over the bottom bar on preview addresses)
    new MutationObserver(() => document.querySelectorAll('iframe[src*="netlify.com"]').forEach(f => { const box = f.closest('body > *') || f; box.remove(); })).observe(document, { childList: true, subtree: true });
    const s = AudioScheduledSourceNode.prototype.start; AudioScheduledSourceNode.prototype.start = function (...a) { window.__ct.sounds++; return s.apply(this, a); };
    const mp = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function (...a) { window.__ct.media++; return mp.apply(this, a); };
    window.open = (u) => { window.__ct.opened.push(String(u)); return null; };
    // every visible control the player can tap now, in page order
    window.__ctControls = () => {
    const vis = e => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !e.closest('[aria-hidden="true"]') && !e.disabled; };
    const els = [...document.querySelectorAll('button, a[href], input, select, textarea, [onclick], [role=button]')]
      .filter(e => !(e.closest('button,a,[onclick]') !== e && e.closest('button,a,[onclick]')))
      .filter(vis);
    // with a sheet open, only the sheet's own controls count
    const ovs = [...document.querySelectorAll('.show, .gate')].filter(e => e.id !== 'toast' && (e.classList.contains('show') || getComputedStyle(e).display !== 'none') && e.getBoundingClientRect().height > 0);
    const inOv = ovs.length ? els.filter(e => ovs.some(o => o.contains(e))) : els;
    // a control under something else cannot be tapped: keep only those on top
    const top = inOv.filter(e => { const r = e.getBoundingClientRect(); const x = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1), y = r.top + r.height / 2; if (y < 0 || y > innerHeight) return true; const h = document.elementFromPoint(x, y); return h && (h === e || e.contains(h) || h.contains(e) || (e.tagName === 'INPUT' && e.labels && [...e.labels].some(l => l.contains(h)))); });
      return top;
    };
  }, { signedIn, key: SB_KEY, buyer: BUYER });
  // Netlify's own preview toolbar (an iframe over the bottom bar on preview addresses) is not part of the app
  await ctx.route(/\/\.netlify\/scripts\/cdp|app\.netlify\.com\/cdp/, route => route.abort());
  // Fail closed: nothing but reads leaves the browser, to any address. Supabase's sign-in email and
  // code check get a made-up answer; every other write (saves, error rows, analytics) gets an empty one
  await ctx.route('**/*', route => {
    const req = route.request(); const u = req.url();
    // signed in, every Supabase request (reads too: the made-up token means nothing to Supabase) is answered here
    if (signedIn && /supabase\.co\/(auth|rest)\/v1\//.test(u)) return route.fulfill(buyerAnswer(req));
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method())) return route.continue();
    held++; heldHosts.add(new URL(u).host);
    if (/supabase\.co\/auth\/v1\/otp/.test(u)) return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    if (/supabase\.co\/auth\/v1\/verify/.test(u)) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 400, error_code: 'otp_expired', msg: MARK }) });
    return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('script error: ' + String(e.message || e).split('\n')[0]));
  page.on('console', m => {
    const t = m.text(); const u = (m.location() && m.location().url) || '';
    if (t.includes(MARK)) return;
    if (m.type() === 'error' && u.startsWith(origin) && !/^Failed to load resource/.test(t)) errs.push('console error: ' + t.slice(0, 200));
    if (m.type() === 'warning' && /^\[LG ops\] error/.test(t) && !/sign-in: (verify|check) code/.test(t)) errs.push('app error log: ' + t.slice(0, 200));
  });
  page.on('response', r => { const u = r.url(); if (u.startsWith(origin) && r.status() >= 400 && !/favicon\.ico$/.test(u) && !(r.request().resourceType() === 'document' && r.request().frame() === page.mainFrame())) errs.push(`HTTP ${r.status()} ${r.request().method()} ${r.request().resourceType()} ${u.replace(origin, '') || '/'}`); });
  page.on('dialog', d => { page.__dialog = d.message(); d.dismiss().catch(() => {}); });
  page.__errs = errs; page.__ctx = ctx; page.__signedIn = signedIn;
  return page;
}
// The local copy clicks every row of every list (105 songs, 21 days). A Netlify address is loaded once per
// control, and Netlify refuses a browser that loads it hundreds of times in a few minutes, so there each long
// list is tried at its first, middle and last row (the rows share one template, and the local run on every
// pull request has already clicked each one). CT_FULL=1 clicks every row anywhere; CT_SAMPLE=1 samples locally.
const SAMPLE = process.env.CT_FULL ? false : process.env.CT_SAMPLE ? true : arg !== 'local';
const WORKERS = Number(process.env.CT_WORKERS || (arg === 'local' ? 4 : 3));
const pages = [];
for (let i = 0; i < WORKERS; i++) pages.push(await makeWorker());
const page = pages[0], ctx = page.__ctx;
const allSigned = [];
const allErrs = () => [...pages, ...allSigned].flatMap(p => p.__errs);

// ---------- helpers that run in the page ----------
// Every visible control, in page order, with a group key that stays the same after a reload
async function controls(page) {
  return page.evaluate(() => {
    const top = window.__ctControls();
    const groups = {}; const out = [];
    for (const e of top) {
      const oc = (e.getAttribute('onclick') || '').replace(/\(.*$/s, '');
      const key = [e.tagName.toLowerCase(), e.type || '', e.id || '', oc, (typeof e.className === 'string' ? e.className : '').replace(/\b(on|playing|active|show|done|sel|red)\b/g, '').trim().replace(/\s+/g, '.'), e.dataset && Object.keys(e.dataset).filter(k => k !== 'ct' && k !== 'nb').join(',')].join('|');
      groups[key] = (groups[key] || 0) + 1;
      const lb = e.getAttribute('aria-labelledby'); const lbt = lb && document.getElementById(lb) ? document.getElementById(lb).textContent : '';
      const label = (e.getAttribute('aria-label') || lbt || e.innerText || e.value || e.placeholder || e.getAttribute('title') || e.id || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 48);
      out.push({ key, n: groups[key] - 1, label, on: /\b(on|sel|active)\b/.test(typeof e.className === 'string' ? e.className : '') || e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-selected') === 'true', tag: e.tagName.toLowerCase(), type: e.type || '', href: e.tagName === 'A' ? e.href : '', target: e.getAttribute('target') || '' });
    }
    return out.map(c => ({ ...c, of: groups[c.key] }));
  });
}
// What the screen is: the open tab and every open overlay or sheet
async function state(page) {
  return page.evaluate(() => {
    const tab = (document.querySelector('.tab.active') || {}).id || '';
    const ov = [...document.querySelectorAll('.show, .gate')].filter(e => e.id !== 'toast' && (e.classList.contains('show') || getComputedStyle(e).display !== 'none') && e.getBoundingClientRect().height > 0).map(e => e.id || e.className.split(' ')[0]).sort();
    const sb = document.getElementById('sbSheet'); if (sb && sb.style.display !== 'none') ov.push('sbSheet');
    const si = document.querySelector('#siBody [id^=si]'); if (si && ov.includes('loginGate')) ov.push('signin:' + [...document.querySelectorAll('#siBody input')].map(i => i.id || i.type).join(','));
    // an open sheet is the same screen whichever tab is under it
    return ov.length ? ov.join(' + ') : tab;
  });
}
// A fingerprint of everything the player can see or hear
async function snap(page) {
  return page.evaluate(() => {
    let el = null;
    const all = [...document.querySelectorAll('button, a[href], input, select, textarea, [onclick], [role=button]')];
    // the control itself, found the same way as in controls() (approximate: same key and order)
    const vis = [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
    const text = vis.filter(e => !e.children.length).map(e => e.textContent).join('|');
    let h = 0; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
    const cls = vis.map(e => (typeof e.className === 'string' ? e.className : '')).join(' ');
    let hc = 0; for (let i = 0; i < cls.length; i++) hc = (hc * 31 + cls.charCodeAt(i)) | 0;
    // a switch or toggle shows its state in aria-checked / aria-pressed
    const vals = all.filter(e => 'value' in e || 'checked' in e).map(e => (e.checked ? '1' : '0') + (e.value || '')).join('|') + '#' + all.map(e => (e.getAttribute('aria-checked') || '') + (e.getAttribute('aria-pressed') || '')).join('');
    const toast = document.getElementById('toast');
    const st = [...document.querySelectorAll('[style]')].map(e => e.getAttribute('style')).join(';');
    let hs = 0; for (let i = 0; i < st.length; i++) hs = (hs * 31 + st.charCodeAt(i)) | 0;
    return { text: h, cls: hc, style: hs, vals, toast: toast && toast.classList.contains('show') ? toast.textContent : '', sounds: window.__ct.sounds, media: window.__ct.media, opened: window.__ct.opened.length, scroll: Math.round(scrollY), focus: document.activeElement ? document.activeElement.id || document.activeElement.tagName : '', ls: Object.keys(localStorage).map(k => k + '=' + localStorage.getItem(k).length).join(',') };
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Netlify sometimes refuses a page load (HTTP 403) when the same address is loaded hundreds of times in a
// few minutes, as this test does on a preview. A refused load is tried again, up to 3 times, and counted;
// only a load refused every time fails, and it fails the control being tried
const refused = { loads: 0, retried: 0 };
async function fresh(page) {
  for (let t = 1; ; t++) {
    const r = await page.goto(base, { waitUntil: 'load' });
    if (r && r.ok()) break;
    refused.loads++;
    if (t >= 4) throw new Error(`the host refused the page ${t} times (HTTP ${r ? r.status() : 'no answer'})`);
    refused.retried++; await sleep(3000 * t);
  }
  // the bottom bar is in the page, though hidden behind the gate while signed out (the head's pre-paint gate)
  await page.waitForSelector('#nav button', { state: 'attached', timeout: 20000 });
  await sleep(400);
  // signed in: wait until the buyer check has passed and the account button says so; signed out: the gate
  if (page.__signedIn) await page.waitForSelector('[aria-label="Your account"]', { timeout: 15000 });
  else await page.waitForFunction(() => { const g = document.getElementById('loginGate'); return g && g.style.display === 'flex'; }, null, { timeout: 15000 });
  await sleep(150);
}
async function locate(page, step) {
  const list = await controls(page);
  const c = list.find(x => x.key === step.key && x.n === step.n);
  if (!c) return null;
  const idx = list.indexOf(c);
  // tag every control in the same order, then use the tag
  await page.evaluate(({ idx }) => {
    const top = window.__ctControls();
    document.querySelectorAll('[data-ct]').forEach(e => e.removeAttribute('data-ct'));
    if (top[idx]) top[idx].setAttribute('data-ct', '1');
  }, { idx });
  return { c, loc: page.locator('[data-ct="1"]') };
}
// Use one control the way a player would
async function use(c, loc) {
  if (c.tag === 'input' && c.type === 'range') {
    await loc.evaluate(e => { const v = Number(e.value), lo = Number(e.min || 0), hi = Number(e.max || 100); e.value = v + (v + 5 <= hi ? 5 : -5); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  } else if (c.tag === 'select') {
    await loc.evaluate(e => { e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); });
  } else if ((c.tag === 'input' && !['checkbox', 'radio', 'button', 'submit'].includes(c.type)) || c.tag === 'textarea') {
    // different from what fillBoxes() put there, so the change shows
    const v = c.type === 'email' ? 'click-test+2@example.com' : c.type === 'time' ? '07:30' : c.type === 'number' ? '3' : /code|digit/i.test(c.label + c.key) ? '123456' : 'love';
    // a box whose change redraws the screen (the reminder's own time) is gone once filled: that is fine
    await loc.fill(v); await loc.dispatchEvent('input', {}, { timeout: 2000 }).catch(() => {});
  } else {
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await loc.tap({ timeout: 4000 });
  }
}
// Fill the code and email boxes on a screen first, so its buttons do their real job
async function fillBoxes(page) {
  await page.evaluate(() => document.querySelectorAll('input[type=email], input[autocomplete=one-time-code], input[inputmode=numeric]').forEach(i => {
    if (!i.value && i.getBoundingClientRect().height) { i.value = i.type === 'email' ? 'click-test@example.com' : '000000'; i.dispatchEvent(new Event('input', { bubbles: true })); }
  }));
}
function effect(a, b, sa, sb, dlg) {
  const out = [];
  if (sa !== sb) out.push('opens ' + sb);
  if (b.sounds > a.sounds) out.push('sound plays');
  if (b.media > a.media) out.push('media plays');
  if (b.opened > a.opened) out.push('opens a new window');
  if (dlg) out.push('asks "' + dlg.slice(0, 40) + '"');
  if (b.toast && b.toast !== a.toast) out.push('says "' + b.toast.slice(0, 40) + '"');
  if (b.vals !== a.vals) out.push('value changes');
  if (b.ls !== a.ls) out.push('saves on the device');
  if (b.text !== a.text) out.push('text changes');
  else if (b.cls !== a.cls || b.style !== a.style) out.push('look changes');
  if (b.scroll !== a.scroll) out.push('scrolls');
  return out;
}

// ---------- 1. the app loads ----------
const t0 = Date.now();
try {
  await fresh(page);
  const e = page.__errs;
  row(e.length === 0, 'App loads at ' + base, e.length ? e.join(' | ') : 'no script errors, ' + (await page.$$eval('#nav button', b => b.map(x => x.textContent.trim()).join(', '))) + ' in the bar');
} catch (e) { row(false, 'App loads at ' + base, String(e.message || e).split('\n')[0]); }

try {
  const swp = await makeWorker({ sw: true }); await fresh(swp);
  const want = (await (await ctx.request.get(base + 'sw.js')).text()).match(/CACHE\s*=\s*"([^"]+)"/)?.[1];
  const got = await swp.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 8000))]); return r ? (await caches.keys()).join(',') : 'no service worker'; });
  row(!!want && got.split(',').includes(want) && got.split(',').filter(k => /^ccf-toolkit/.test(k)).length === 1 && swp.__errs.length === 0, 'Service worker', `sw.js says ${want}; caches: ${got}${swp.__errs.length ? '; ' + swp.__errs.join(' | ') : ''}`);
  await swp.__ctx.close();
} catch (e) { row(false, 'Service worker', String(e.message || e).split('\n')[0]); }

// ---------- 2. every control on every screen ----------
// A screen is the path of taps from a fresh start. Each control is used on a freshly loaded app, so
// one control's effect never hides another's; several tabs share the work. Controls repeated down a
// list (song rows, practice days) are used at the first, middle and last row; the count is shown.
async function reach(p, path) {
  await fresh(p);
  for (const s of path) { const f = await locate(p, s); if (!f) throw new Error('could not reach this screen again'); await fillBoxes(p); await use(f.c, f.loc); await sleep(600); }
}
async function tryControl(p, scr, sname, c) {
  await reach(p, scr.path);
  await fillBoxes(p);
  const f = await locate(p, { key: c.key, n: c.n });
  if (!f) throw new Error('control not found after a reload');
  await f.loc.scrollIntoViewIfNeeded().catch(() => {}); await sleep(100);
  const e0 = p.__errs.length; p.__dialog = '';
  const a = await snap(p); const sa = await state(p);
  // a screen that redraws itself (the tuner while it listens) can replace the control mid-tap: find it again once
  try { await use(f.c, f.loc); } catch (e) { if (!/Timeout|detached/.test(String(e))) throw e; const f2 = await locate(p, { key: c.key, n: c.n }); if (!f2) throw e; await use(f2.c, f2.loc); }
  await sleep(400);
  const b = await snap(p); const sb = await state(p);
  let what = effect(a, b, sa, sb, p.__dialog), primed = '';
  // a slider or a list the test moved itself proves nothing by its own new value: the app must react
  if (['range', 'select-one'].includes(c.type) || c.tag === 'select') what = what.filter(w => w !== 'value changes');
  if (!what.length && !p.__errs.slice(e0).length) {
    // nothing changed: the control may already be at its setting (a filter already selected, a timer
    // already on 15 min, the capo already at 0). Use a neighbour in the same row first, then the control again.
    await reach(p, scr.path); await fillBoxes(p);
    const g = await locate(p, { key: c.key, n: c.n });
    const nb = g && await g.loc.evaluate(e => {
      const list = window.__ctControls().filter(x => x !== e && x.tagName === e.tagName); const sib = list.find(x => x.parentElement === e.parentElement) || list.find(x => x.parentElement && x.parentElement.parentElement === e.parentElement.parentElement);
      if (!sib) return null; sib.setAttribute('data-nb', '1'); return (sib.getAttribute('aria-label') || sib.innerText || '').trim().slice(0, 30);
    });
    if (nb) {
      await p.locator('[data-nb="1"]').scrollIntoViewIfNeeded().catch(() => {}); await p.locator('[data-nb="1"]').tap({ timeout: 4000 }); await sleep(300);
      // the neighbour may have redrawn the row, so find the control again
      const g2 = await locate(p, { key: c.key, n: c.n }); if (!g2) throw new Error('control gone after using "' + nb + '"');
      const a2 = await snap(p); const s2 = await state(p);
      await g2.loc.scrollIntoViewIfNeeded().catch(() => {}); await sleep(100); await g2.loc.tap({ timeout: 4000 }); await sleep(400);
      what = effect(a2, await snap(p), s2, await state(p), p.__dialog);
      if (what.length) primed = ` (after "${nb}", since it was already at its setting)`;
    }
  }
  if (primed) what = [what.join(', ') + primed];
  return { what, newErrs: p.__errs.slice(e0), sb, sa };
}
async function crawl(ws, prefix, MIN_SCREENS) {
const seen = new Set();
const queue = [{ path: [], name: null }];
const used = new Set();
const MAX_SCREENS = 60;
let screens = 0;
while (queue.length && screens < MAX_SCREENS) {
  const scr = queue.shift();
  let sname, list;
  const page = ws[0];
  try { await reach(page, scr.path); sname = await state(page); await fillBoxes(page); list = await controls(page); }
  catch (e) { row(false, prefix + 'Screen ' + (scr.name || 'start'), 'not reached: ' + String(e.message || e).split('\n')[0]); continue; }
  if (seen.has(sname)) continue;
  seen.add(sname); screens++;
  if (process.env.CT_PROGRESS) console.error(`[${Math.round((Date.now() - t0) / 1000)} s] screen ${screens}: ${sname}, ${list.length} controls, ${queue.length} screens waiting`);
  const byKey = {};
  for (const c of list) (byKey[c.key] = byKey[c.key] || []).push(c);
  const picks = [];
  for (const cs of Object.values(byKey)) picks.push(...(!SAMPLE || cs.length <= 12 ? cs : [cs[0], cs[Math.floor(cs.length / 2)], cs[cs.length - 1]]));
  const where = sname.replace(/^t-/, '');
  const jobs = [];
  for (const c of picks) {
    // a control on every screen (the bottom bar, the account button) is used once, on the first
    // the bar's button for the tab already open is used from another tab
    const navTo = (c.key.match(/\|nav-(\w+)\|/) || [])[1];
    if (navTo && sname === 't-' + navTo) continue;
    const gid = c.key + '|' + c.n + '|' + (/nav-|acctBtn/.test(c.key) ? '' : sname);
    if (used.has(gid)) continue; used.add(gid);
    const name = `${prefix}${where}: ${c.label || c.tag}${c.of > 1 ? ` (${c.n + 1} of ${c.of})` : ''}`;
    if (c.tag === 'a' && c.href && !c.href.startsWith(origin)) {
      jobs.push({ name, done: [/^(https:|mailto:)/.test(c.href), `goes to ${c.href.slice(0, 70)}${c.target === '_blank' ? ' in a new tab' : ''} (outside link, checked, not opened)`] });
    } else jobs.push({ name, c });
  }
  let next = 0;
  await Promise.all(ws.map(async p => {
    while (next < jobs.length) {
      const j = jobs[next++];
      if (j.done) continue;
      try {
        const r = await tryControl(p, scr, sname, j.c);
        j.done = r.newErrs.length ? [false, r.newErrs.join(' | ')] : r.what.length ? [true, r.what.join(', ')] : [false, 'nothing happened'];
        if (r.sb !== r.sa) j.opens = r.sb;
      } catch (e) { j.done = [false, String(e.message || e).split('\n')[0]]; }
    }
  }));
  for (const j of jobs) {
    row(j.done[0], j.name, j.done[1]);
    if (j.opens && !seen.has(j.opens) && !queue.some(q => q.name === j.opens)) queue.push({ path: [...scr.path, { key: j.c.key, n: j.c.n }], name: j.opens });
  }
}
// fewer screens than the walk reached when this was written means a screen became unreachable (or something covers the app)
row(screens >= MIN_SCREENS, prefix + 'Screens reached', `${screens} (at least ${MIN_SCREENS} expected: ${[...seen].join(', ')})`);
if (queue.length) row(false, 'Screens', `stopped at ${MAX_SCREENS} screens with ${queue.length} more waiting; raise MAX_SCREENS`);
return screens;
}
// signed in as the pretend buyer: every tab, tool and sheet (counted on 30 Nov 2026 with the gate)
const screens = await crawl(pages, '', Number(process.env.CT_MIN_SCREENS || 19));

// ---------- 2b. signed out: the gate ----------
// The gate's own screens (email, code, not a buyer) are walked like the rest, and then: it shows on
// every start, nothing closes it, and nothing behind it answers a tap or a key.
const out = await makeWorker({ signedIn: false });
try {
  await crawl([out], 'signed out: ', 2);
  await fresh(out);
  const G = () => out.evaluate(() => { const g = document.getElementById('loginGate'); return { open: !!g && g.style.display === 'flex', screen: g && g.dataset.screen, tab: (document.querySelector('.tab.active') || {}).id || '', sounds: window.__ct.sounds, hidden: getComputedStyle(document.getElementById('nav')).visibility === 'hidden', inert: [...document.body.children].filter(e => e !== g && e.id !== 'toast' && e.tagName !== 'SCRIPT' && !e.hasAttribute('inert')).map(e => e.id || e.tagName) }; });
  let g = await G();
  row(g.open && g.screen === 'signin', 'signed out: the sign-in gate shows on start', `open ${g.open}, screen ${g.screen}`);
  row(g.open && !g.inert.length, 'signed out: everything behind the gate is inert', g.inert.length ? 'not inert: ' + g.inert.join(', ') : 'every part of the page behind it');
  row(g.open && g.hidden, 'signed out: the app behind the gate is hidden', g.hidden ? 'the bottom bar is hidden' : 'the bottom bar shows behind the gate');
  const t0g = g.tab;
  await out.keyboard.press('Escape'); await sleep(200);
  await out.touchscreen.tap(8, 8); await sleep(200);
  for (const id of ['songs', 'practice', 'tools']) { const bb = await out.evaluate(id => { const b = [...document.querySelectorAll('#nav button')].find(x => (x.getAttribute('onclick') || '').includes(id)) || document.querySelectorAll('#nav button')[1]; const r = b && b.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }, id); if (bb) { await out.touchscreen.tap(bb.x, bb.y); await sleep(200); } }
  for (let i = 0; i < 12; i++) await out.keyboard.press('Tab');
  const focusIn = await out.evaluate(() => { const a = document.activeElement; return !a || a === document.body || !!a.closest('#loginGate'); });
  g = await G();
  row(g.open && g.screen === 'signin' && g.tab === t0g && g.sounds === 0 && focusIn, 'signed out: Escape, a tap outside, the bottom bar and Tab do not get past the gate', `still open ${g.open}, tab ${t0g} -> ${g.tab}, sounds ${g.sounds}, focus stays in the gate ${focusIn}`);
  await out.goto(base + '#tuner', { waitUntil: 'load' }); await sleep(1500);
  const tun = await out.evaluate(() => { const t = document.querySelector('#tunerView.show'); return { tuner: !!t, gate: document.getElementById('loginGate').style.display === 'flex' }; });
  row(tun.gate && !tun.tuner, 'signed out: the #tuner address does not open the tuner behind the gate', `gate ${tun.gate}, tuner open ${tun.tuner}`);
} catch (e) { row(false, 'signed out: gate checks', String(e.message || e).split('\n')[0]); }
allSigned.push(out);

// ---------- 3. the metronome does what its buttons say ----------
// (from the F5 fix live test, 25 Nov 2026: tempo maths, two-finger hold, tap tempo, beats, strum)
try {
  await fresh(page);
  await page.evaluate(() => openMetronome()); await sleep(300);
  const S = () => page.evaluate(() => ({ bpm: LGMetronome.state.bpm, running: !!(LGMetronome.clock && LGMetronome.clock.running), shown: document.getElementById('metroModal').classList.contains('show'), sub: LGMetronome.clock ? LGMetronome.clock.subdivision : null, beats: LGMetronome.state.beats }));
  let s0 = await S(), s;
  await page.tap('#mPlus'); s = await S(); row(s.bpm === s0.bpm + 1, 'Metronome: + adds 1 bpm', s0.bpm + ' -> ' + s.bpm);
  s0 = s; await page.tap('#mMinus'); s = await S(); row(s.bpm === s0.bpm - 1, 'Metronome: - takes 1 bpm', s0.bpm + ' -> ' + s.bpm);
  const cdp = await ctx.newCDPSession(page);
  const bb = await page.locator('#mPlus').boundingBox(); const A = { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, id: 1 }, B = { x: A.x + 5, y: A.y + 3, id: 2 };
  s0 = await S(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [A] }); await sleep(60); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [A, B] }); await sleep(900);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [A] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [B] });
  const h1 = (await S()).bpm; await sleep(800); const h2 = (await S()).bpm;
  row(h1 > s0.bpm && h1 === h2, 'Metronome: + held with two fingers, both lifted', `${s0.bpm} -> ${h1}, still ${h2} 0.8 s later`);
  await page.evaluate(() => { const e = document.getElementById('mSlider'); e.value = 150; e.dispatchEvent(new Event('input')); }); s = await S(); row(s.bpm === 150, 'Metronome: slider', 'set to 150, shows ' + s.bpm);
  await page.tap('#mPlay'); await sleep(700); s = await S(); const lit = await page.evaluate(() => document.querySelectorAll('#mBeats i.on, #mBeats i.first').length);
  row(s.running && lit >= 1, 'Metronome: Play', `running ${s.running}, beat lights ${lit}`);
  await page.tap('#mPlay'); await sleep(200); s = await S(); row(!s.running, 'Metronome: Stop', 'running ' + s.running);
  const taps = []; for (let i = 0; i < 4; i++) { taps.push(Date.now()); await page.tap('#mTap'); await sleep(500); } s = await S();
  const gap = (taps[3] - taps[0]) / 3, want = Math.round(60000 / gap);
  row(Math.abs(s.bpm - want) <= 4, 'Metronome: tap tempo, 4 taps about 0.5 s apart', `${s.bpm} bpm for taps ${Math.round(gap)} ms apart (${want} bpm)`);
  for (const n of [2, 3, 4, 6]) { await page.tap(`#mBar button[data-n="${n}"]`); s = await S(); const dots = await page.$$eval('#mBeats i', x => x.length); row(s.beats === n && dots === n, `Metronome: ${n} beats in a bar`, `state ${s.beats}, dots ${dots}`); }
  const strums = await page.$$eval('#mStrum button', b => b.map(x => x.dataset.p));
  await page.tap(`#mStrum button[data-p="${strums[1]}"]`); await page.tap('#mPlay'); await sleep(800); s = await S();
  row(s.running && s.sub === 2, 'Metronome: Play with a strum', `running ${s.running}, subdivision ${s.sub}`);
  await page.tap('button[aria-label="Close the metronome"]'); await sleep(200); s = await S(); row(!s.shown && !s.running, 'Metronome: close while playing', `shown ${s.shown}, running ${s.running}`);
} catch (e) { row(false, 'Metronome checks', String(e.message || e).split('\n')[0]); }

const ee = allErrs();
row(true, 'Page loads refused by the host', refused.loads ? `${refused.loads} refused and loaded again on a later try (Netlify limiting repeated loads)` : 'none');
row(ee.length === 0, 'Error log over the whole run', ee.length ? ee.length + ' errors; different ones: ' + [...new Set(ee)].slice(0, 5).join(' | ') : 'empty');
await browser.close();
if (server) server.close();

// ---------- the table ----------
const w = Math.min(70, Math.max(...rows.map(r => r[1].length)));
const secs = Math.round((Date.now() - t0) / 1000);
const heldTxt = `${held} writes held back in the browser${heldHosts.size ? ' (' + [...heldHosts].join(', ') + ')' : ''}`;
console.log(`\nClick test (${arg}, ${base}), ${SAMPLE ? 'long lists sampled' : 'every row'}, ${rows.length} rows, ${screens} screens, ${heldTxt}, ${secs} s\n`);
for (const [s, c, what] of rows) console.log(`${s}  ${c.padEnd(w)}  ${what}`);
// the failures again at the end, so they show even when a long log is cut
if (failed) { console.log(`\n${failed} control(s) failed:`); for (const [s, c, what] of rows) if (s === 'FAIL') console.log(`FAIL  ${c}  ${what}`); }
else console.log('\nEvery control works.');
if (process.env.GITHUB_STEP_SUMMARY) {
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### Click test (${arg}): ${failed ? failed + ' failed' : 'every control works'}\n\n${base}, ${rows.length} rows, ${screens} screens, ${heldTxt}, ${secs} s\n\n| Result | Control | What it did |\n|---|---|---|\n` + rows.map(r => `| ${r[0]} | ${r[1].replace(/\|/g, '/')} | ${r[2].replace(/\|/g, '/')} |`).join('\n') + '\n', { flag: 'a' });
}
// exit only once the table has been written out: a plain process.exit drops the end of a long table on a pipe (CI)
process.exitCode = failed ? 1 : 0;
process.stdout.write('', () => process.exit(process.exitCode));
