// Click test for the Lean Guitarist app (app.leanguitarist.com).
// Method: adzup-framework Framework/App_Build/Live_Test_Gate.md (27 Nov 2026). It opens the app in a
// real browser at phone size, signed out, fails on any script error, and clicks every control on
// every screen it can reach, including the ones behind other controls (the metronome, the tuner,
// the play-along, the sign-in and reminder screens, the Songbook songs).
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
// The click pass runs with service workers blocked, so every request goes through the guard below
// (a service worker's own requests can bypass it); the service worker is checked in its own tab.
async function makeWorker({ sw = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, permissions: ['microphone'], serviceWorkers: sw ? 'allow' : 'block' });
  // Count sounds, opened windows and media plays, so a Play button that makes no sound is seen
  await ctx.addInitScript(() => {
    // every load starts as a new player on a new phone, so one trial's saved choices never change the next
    try { localStorage.clear(); sessionStorage.clear(); } catch (_) {}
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
  });
  // Netlify's own preview toolbar (an iframe over the bottom bar on preview addresses) is not part of the app
  await ctx.route(/\/\.netlify\/scripts\/cdp|app\.netlify\.com\/cdp/, route => route.abort());
  // Fail closed: nothing but reads leaves the browser, to any address. Supabase's sign-in email and
  // code check get a made-up answer; every other write (saves, error rows, analytics) gets an empty one
  await ctx.route('**/*', route => {
    const req = route.request(); const u = req.url();
    // the test never has a real session: a played signed-in player's own progress reads get an empty
    // answer (the real database refuses them, which the app would log as an error)
    if (req.method() === 'GET' && /\/rest\/v1\/lesson_progress/.test(u)) return route.fulfill({ status: 200, contentType: 'application/json', body: /vnd\.pgrst\.object/.test(req.headers()['accept'] || '') ? 'null' : '[]' });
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
  page.__errs = errs; page.__ctx = ctx;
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
const allErrs = () => pages.flatMap(p => p.__errs);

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
      const label = (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.getAttribute('title') || e.id || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 48);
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
    const vals = all.filter(e => 'value' in e || 'checked' in e).map(e => (e.checked ? '1' : '0') + (e.value || '')).join('|');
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
  await page.waitForSelector('#nav button', { timeout: 20000 });
  await sleep(400);
  const keep = page.getByText('Keep using it without signing in');
  if (await keep.count() && await keep.first().isVisible()) { await keep.first().click(); await sleep(250); }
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
    await loc.fill(v); await loc.dispatchEvent('input');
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
const seen = new Set();
const queue = [{ path: [], name: null }];
const used = new Set();
const MAX_SCREENS = 60;
let screens = 0;
while (queue.length && screens < MAX_SCREENS) {
  const scr = queue.shift();
  let sname, list;
  try { await reach(page, scr.path); sname = await state(page); await fillBoxes(page); list = await controls(page); }
  catch (e) { row(false, 'Screen ' + (scr.name || 'start'), 'not reached: ' + String(e.message || e).split('\n')[0]); continue; }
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
    const name = `${where}: ${c.label || c.tag}${c.of > 1 ? ` (${c.n + 1} of ${c.of})` : ''}`;
    if (c.tag === 'a' && c.href && !c.href.startsWith(origin)) {
      jobs.push({ name, done: [/^(https:|mailto:)/.test(c.href), `goes to ${c.href.slice(0, 70)}${c.target === '_blank' ? ' in a new tab' : ''} (outside link, checked, not opened)`] });
    } else jobs.push({ name, c });
  }
  let next = 0;
  await Promise.all(pages.map(async p => {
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
// what the walk reached on 29 Nov 2026; fewer means a screen became unreachable (or something covers the app)
const MIN_SCREENS = 19;
row(screens >= MIN_SCREENS, 'Screens reached', `${screens} (at least ${MIN_SCREENS} expected: ${[...seen].join(', ')})`);
if (queue.length) row(false, 'Screens', `stopped at ${MAX_SCREENS} screens with ${queue.length} more waiting; raise MAX_SCREENS`);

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

// ---------- 4. the Lean Guitarist Club lock (FC) ----------
// The club states sit behind sign-in, so the walk above sees only the signed-out card. Here the test
// plays a signed-in player in the page (sbUser and accessOk set in the browser, no real session) and
// answers the app's read of its own access row itself, so no account is needed and nothing is written.
try {
  const p = page;
  await fresh(p);
  let clubDelay = 0; // ms the test holds the access read back, to play a slow connection
  let clubRow = null; // what the access row read answers: an object, 'nocolumn' (42703), or null (no club)
  await p.route(/\/rest\/v1\/access\?.*club_until/, async route => {
    if (clubDelay) await sleep(clubDelay);
    if (clubRow === 'nocolumn') return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: '42703', message: 'column access.club_until does not exist' }) });
    const r = { club_until: null, club_status: null, ...(clubRow || {}) };
    const one = /vnd\.pgrst\.object/.test(route.request().headers()['accept'] || '');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? r : [r]) });
  });
  // no real navigation to the club page from these checks: the link's own handler still runs
  await p.evaluate(() => document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#fcJoin')) e.preventDefault(); }, true));
  const home = () => p.evaluate(() => { const c = document.querySelector('#t-home .fc-card'); return c ? c.innerText.replace(/\s+/g, ' ').trim() : ''; });
  const PRICE = '$1 for 7 days, then $19 a month. Cancel any time. Included while your membership is active. Charged in US dollars.';
  const iso = ms => new Date(Date.now() + ms).toISOString();
  const back = () => p.evaluate(() => { lastPull = Date.now(); plLastPull = Date.now(); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
  const signIn = () => p.evaluate(async () => { sbUser = { id: 'click-test-user', email: 'click-test@example.com' }; accessOk = true; await LGClub.refresh(); renderHome(); });

  // The join link is one setting, LGClub.JOIN_URL. While it is null (no live club page yet) the card
  // shows the price and "Opening soon" with nothing that leads to the club page
  const noJoin = () => p.evaluate(() => [...document.querySelectorAll('#t-home .fc-card button, #t-home .fc-card a, #fcAcct button, #fcJoin')].filter(e => /Join/.test(e.innerText) || e.id === 'fcJoin').length);
  const url0 = await p.evaluate(() => LGClub.JOIN_URL);
  let h0 = await home();
  if (url0 === null) {
    row(h0.includes('Opening soon') && h0.includes(PRICE) && (await noJoin()) === 0, 'Club: join link not set yet, card says "Opening soon" with nothing to tap', h0.slice(0, 120));
    clubRow = null; await signIn(); await p.evaluate(() => showSignin('account')); await sleep(200);
    h0 = await home(); const n0 = await noJoin(); await p.evaluate(() => { closeSignin(); sbUser = null; accessOk = false; renderHome(); });
    row(h0.includes('Opening soon') && n0 === 0, 'Club: join link not set yet, signed in: Home and account screen offer no Join', h0.slice(0, 80));
  } else row(true, 'Club: join link set', url0);
  await p.evaluate(() => { LGClub.JOIN_URL = 'https://offers.leanguitarist.com/club/'; renderHome(); });
  let h = await home();
  row(h.includes('Join the Lean Guitarist Club') && h.includes(PRICE) && h.includes('Already a member? Sign in') && !/US\$/.test(h), 'Club: signed out, Home shows the club card', h.slice(0, 120));
  await p.tap('#t-home .fc-card .fc-btn'); await sleep(300);
  const sheet = await p.evaluate(() => { const a = document.getElementById('fcJoin'); return { shown: getComputedStyle(document.getElementById('loginGate')).display !== 'none', href: a && a.href, target: a && a.target, text: document.getElementById('siBody').innerText }; });
  row(sheet.shown && sheet.href === 'https://offers.leanguitarist.com/club/' && sheet.target === '_blank' && sheet.text.includes(PRICE), 'Club: card opens the club sheet', `sheet ${sheet.shown ? 'open' : 'closed'}, Join goes to ${sheet.href} (${sheet.target})`);
  await p.tap('#fcJoin'); await sleep(300);
  const went = await p.evaluate(() => ({ at: ((() => { try { return JSON.parse(localStorage.getItem('lg_club_checkout')); } catch (_) { return null; } })() || {}).at || 0, shown: getComputedStyle(document.getElementById('loginGate')).display !== 'none' }));
  row(went.at > 0 && !went.shown, 'Club: Join for $1 notes the trip to the club page and closes the sheet', `noted ${went.at ? 'yes' : 'no'}, sheet ${went.shown ? 'still open' : 'closed'}`);
  await p.evaluate(() => localStorage.removeItem('lg_club_checkout'));

  clubRow = null; await signIn(); h = await home();
  row(h.includes('Join the Lean Guitarist Club') && !h.includes('Already a member'), 'Club: signed in, not in the club (Core Chord Formula or founding buyer)', h.slice(0, 80));
  await p.evaluate(() => showSignin('account')); await sleep(200);
  let acct = await p.evaluate(() => (document.getElementById('fcAcct') || {}).innerText || '');
  row(/not in the Lean Guitarist Club/.test(acct) && /Join the Lean Guitarist Club/.test(acct), 'Club: account screen, not in the club', acct.replace(/\s+/g, ' ').slice(0, 90));
  await p.evaluate(() => closeSignin());

  clubRow = 'nocolumn'; await signIn(); h = await home();
  row(h.includes('Join the Lean Guitarist Club'), 'Club: club columns missing on access (42703) means not in the club', h.slice(0, 60));

  clubRow = { club_until: iso(5 * 864e5), club_status: 'trial' }; await signIn(); h = await home();
  const inClub = await p.evaluate(() => LGClub.isMember());
  row(inClub && h.includes("You're in the Lean Guitarist Club") && /7-day trial, open until \d+ \w+ 20\d\d/.test(h), 'Club: club member (trial) sees the club open', h.slice(0, 110));
  await p.evaluate(() => showSignin('account')); await sleep(200);
  acct = await p.evaluate(() => (document.getElementById('fcAcct') || {}).innerText || '');
  row(/open until \d+ \w+ 20\d\d/.test(acct) && !/Join/.test(acct), 'Club: account screen shows the club and its end date', acct.replace(/\s+/g, ' ').slice(0, 90));
  await p.evaluate(() => closeSignin());
  for (const [st, want] of [['active', /active, open until/], ['cancelled', /cancelled\. Your membership stays open until/], ['past_due', /didn't go through/]]) {
    clubRow = { club_until: iso(3 * 864e5), club_status: st }; await signIn(); h = await home();
    row(want.test(h), `Club: ${st} member wording`, h.replace(/^.*?Club /, '').slice(0, 100));
  }

  clubRow = { club_until: iso(5 * 864e5), club_status: 'active' }; await signIn();
  clubRow = { club_until: iso(-60000), club_status: 'cancelled' }; await back(); await sleep(800); h = await home();
  row(h.includes('Join the Lean Guitarist Club') && !(await p.evaluate(() => LGClub.isMember())), 'Club: club_until passed, locked again on return to the app', h.slice(0, 60));

  clubRow = { club_until: iso(2500), club_status: 'active' }; await signIn(); const was = await p.evaluate(() => LGClub.isMember());
  await sleep(3500); h = await home();
  row(was && h.includes('Join the Lean Guitarist Club'), 'Club: club_until passes while the app stays open, locks on the dot', `member ${was} -> card: ${h.slice(0, 40)}`);

  clubRow = null; await signIn();
  await p.evaluate(() => { LGClub.cfg.pollMs = 400; LGClub.cfg.pollForMs = 2500; localStorage.setItem('lg_club_checkout', JSON.stringify({ at: Date.now(), user: 'click-test-user' })); });
  await back(); await sleep(300); h = await home();
  const waitTxt = h;
  clubRow = { club_until: iso(7 * 864e5), club_status: 'trial' }; await sleep(1200); h = await home();
  row(/on its way/.test(waitTxt) && /checking every 20 seconds/i.test(waitTxt) && h.includes("You're in the Lean Guitarist Club"), 'Club: back from the club page, "on its way", then open when access arrives', `${waitTxt.slice(0, 60)} -> ${h.slice(0, 50)}`);
  clubRow = null; await signIn(); await p.evaluate(() => localStorage.setItem('lg_club_checkout', JSON.stringify({ at: Date.now(), user: 'click-test-user' }))); await back(); await sleep(3500); h = await home();
  row(/up to 30 minutes/.test(h), 'Club: still not there after the checks, "it can take up to 30 minutes"', h.slice(0, 110));
  await p.tap('#t-home .fc-wait .fc-btn'); await sleep(400);
  const t = await p.evaluate(() => document.getElementById('toast').textContent);
  row(/30 minutes|in the club/.test(t), 'Club: Check again', `says "${t}"`);

  // (outside check round 1) the waiting card never sticks: another player signing in on the phone, or a trip
  // older than 30 minutes, brings the Join card back
  await p.evaluate(async () => { sbUser = { id: 'click-test-user-2', email: 'click-test-2@example.com' }; accessOk = true; await LGClub.onReturn(); await new Promise(r => setTimeout(r, 300)); renderHome(); });
  h = await home();
  row(h.includes('Join the Lean Guitarist Club') && !/on its way/.test(h), 'Club: another player signs in on the phone: no waiting card, Join shows', h.slice(0, 70));
  clubRow = null; await signIn();
  await p.evaluate(() => localStorage.setItem('lg_club_checkout', JSON.stringify({ at: Date.now() - 31 * 60000, user: 'click-test-user' })));
  await back(); await sleep(600); h = await home();
  const tripGone = await p.evaluate(() => localStorage.getItem('lg_club_checkout'));
  row(h.includes('Join the Lean Guitarist Club') && !/on its way/.test(h) && !tripGone, 'Club: a trip to the club page over 30 minutes ago: Join shows, trip cleared', h.slice(0, 70));
  // (outside check round 3) the club sheet open while access arrives turns into "You're in the club"
  clubRow = null; await signIn(); await p.evaluate(() => openClub()); await sleep(200);
  const sh0 = await p.evaluate(() => !!document.getElementById('fcJoin'));
  clubRow = { club_until: iso(7 * 864e5), club_status: 'trial' }; await p.evaluate(() => LGClub.refresh()); await sleep(300);
  const sh1 = await p.evaluate(() => ({ join: !!document.getElementById('fcJoin'), text: document.getElementById('siBody').innerText.replace(/\s+/g, ' ') }));
  await p.evaluate(() => closeSignin());
  row(sh0 && !sh1.join && /You're in the club/.test(sh1.text), 'Club: the club sheet open when access arrives redraws to "You\'re in the club"', sh1.text.slice(0, 80));
  // (outside check round 2) the waiting card ends 30 minutes after the trip even while the app stays open
  clubRow = null; await signIn();
  await p.evaluate(() => localStorage.setItem('lg_club_checkout', JSON.stringify({ at: Date.now() - 30 * 60000 + 2000, user: 'click-test-user' })));
  await back(); await sleep(500); const hw = await home(); await sleep(2500); h = await home();
  row(/on its way/.test(hw) && h.includes('Join the Lean Guitarist Club') && !/on its way/.test(h), 'Club: the waiting card ends when its 30 minutes are up, app still open', `${hw.slice(20, 50)} -> ${h.slice(20, 50)}`);
  // (round 2) a slow read for player A that lands after player B signed in does not give B A's waiting card
  clubRow = null; await signIn();
  await p.evaluate(() => localStorage.setItem('lg_club_checkout', JSON.stringify({ at: Date.now(), user: 'click-test-user' })));
  clubDelay = 1500;
  await p.evaluate(() => { lastPull = Date.now(); plLastPull = Date.now(); LGClub.onReturn(); sbUser = { id: 'click-test-user-2', email: 'click-test-2@example.com' }; accessOk = true; });
  await sleep(2500); clubDelay = 0; await p.evaluate(() => renderHome()); h = await home();
  row(h.includes('Join the Lean Guitarist Club') && !/on its way/.test(h) && !(await p.evaluate(() => LGClub.waiting())), "Club: A's slow read lands after B signed in: B sees Join, not A's waiting card", h.slice(20, 60));
  clubRow = { club_until: iso(40 * 864e5), club_status: 'active' }; await signIn(); h = await home();
  row(h.includes("You're in the Lean Guitarist Club"), 'Club: membership 40 days ahead (past the browser timer limit) shows open', h.slice(0, 80));
  await p.evaluate(() => { sbUser = null; accessOk = false; renderHome(); }); h = await home();
  row(h.includes('Already a member? Sign in') && !(await p.evaluate(() => LGClub.isMember())), 'Club: signed out again, the card asks to sign in or join', h.slice(0, 60));
  await p.unroute(/\/rest\/v1\/access\?.*club_until/);
} catch (e) { row(false, 'Club checks', String(e.message || e).split('\n')[0]); }

// ---------- 5. the lesson library (FL) ----------
// The walk above reaches the Lessons tab signed out, with the real published list. Here the test plays a
// signed-in player in the page, answers the reads of the lessons, the player's progress and their access
// row itself (3 test lessons), and the player address request, so no account is needed and nothing is
// written. Bunny's player and player.js are stood in for, so the watched record is fed by hand.
try {
  const p = page;
  await fresh(p);
  const L = [
    { id: 9001, shelf: 'course', position: 1, level: 1, skill: 'picking', title: 'Click test lesson one', exercises: '1', seconds: 100, summary: 'A test lesson.', chords: 'Em', app_tools: ['metronome'], free: true },
    { id: 9002, shelf: 'course', position: 2, level: 1, skill: 'chord shapes', title: 'Click test lesson two', exercises: '2 to 3', seconds: 60, summary: 'A test lesson.', chords: null, app_tools: [], free: false },
    { id: 9003, shelf: 'course', position: 11, level: 2, skill: 'rhythm', title: 'Click test lesson three', exercises: '4', seconds: 60, summary: null, chords: null, app_tools: [], free: false },
  ];
  let member = false, srvProg = [], writes = [];
  const iso = ms => new Date(Date.now() + ms).toISOString();
  await p.route(/\/rest\/v1\/lessons\?/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(L) }));
  // the practice log the played player sends to and reads back (minutes watched go there)
  let plRows = [];
  await p.route(/\/rest\/v1\/practice_log/, r => { if (r.request().method() !== 'GET') { held++; try { plRows.push(...[].concat(JSON.parse(r.request().postData() || '[]'))); } catch (_) {} return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); } return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plRows.map(x => ({ id: x.id, day: x.day, kind: x.kind, seconds: x.seconds, routine_day: x.routine_day }))) }); });
  await p.route(/\/rest\/v1\/lesson_progress/, async r => {
    const m = r.request().method(), one = /vnd\.pgrst\.object/.test(r.request().headers()['accept'] || '');
    if (m === 'GET') { const id = Number((r.request().url().match(/lesson_id=eq\.(\d+)/) || [])[1]); const rows = id ? srvProg.filter(x => x.lesson_id === id) : srvProg; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? (rows[0] || null) : rows) }); }
    let body = {}; try { body = JSON.parse(r.request().postData() || '{}'); } catch (_) {}
    writes.push({ m, body }); held++;
    return r.fulfill({ status: m === 'POST' ? 201 : 200, contentType: 'application/json', body: JSON.stringify([{ lesson_id: body.lesson_id || 0 }]) });
  });
  // saves go through public.lesson_progress_save(): answered here the way the database merges them
  await p.route(/\/rest\/v1\/rpc\/lesson_progress_save/, r => {
    held++; let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (_) {}
    writes.push({ m: 'RPC', body: { lesson_id: b.p_lesson, mark: b.p_mark, seen: b.p_seen } });
    let row = srvProg.find(x => x.lesson_id === b.p_lesson); if (!row) { row = { lesson_id: b.p_lesson, position_s: 0, seen: '', watched_s: 0, done_at: null }; srvProg.push(row); }
    const or = (a, c) => { let o = ''; for (let i = 0; i < Math.max(a.length, c.length); i++) o += (parseInt(a[i] || '0', 16) | parseInt(c[i] || '0', 16)).toString(16); return o; };
    row.position_s = b.p_position || 0; row.seen = b.p_mark === 'undo' ? '' : or(row.seen || '', b.p_seen || '');
    if (b.p_mark === 'undo') row.done_at = null; else if (b.p_mark === 'done' || b.p_mark === 'auto') row.done_at = row.done_at || new Date().toISOString();
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(row) });
  });
  await p.route(/\/rest\/v1\/access\?.*club_until/, r => { const row = member ? { club_until: iso(7 * 864e5), club_status: 'trial' } : { club_until: null, club_status: null }; const one = /vnd\.pgrst\.object/.test(r.request().headers()['accept'] || ''); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? row : [row]) }); });
  await p.route(/\/rest\/v1\/rpc\/lesson_play/, r => { held++; let id = 0; try { id = JSON.parse(r.request().postData() || '{}').p_lesson; } catch (_) {} const l = L.find(x => x.id === id); const ok = !!l && (member || l.free); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ok ? { ok: true, signed: true, expires: Math.floor(Date.now() / 1000) + 21600, url: 'https://iframe.mediadelivery.net/embed/825533/click-test-video?token=x&expires=1' } : { ok: false, reason: 'club' }) }); });
  await p.route(/iframe\.mediadelivery\.net\//, r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>test player</title>' }));
  await p.route(/assets\.mediadelivery\.net\/playerjs\//, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.playerjs={Player:function(){var h={};return {on:function(e,f){h[e]=f;if(e==="ready")setTimeout(f,0);},off:function(){},setCurrentTime:function(t){window.__flSeek=t;}};}};' }));
  const signIn = () => p.evaluate(async () => { sbUser = { id: 'click-test-user', email: 'click-test@example.com' }; accessOk = true; await LGClub.refresh(); await LGLessons.load(true); await LGLessons.loadProg(true); renderHome(); });
  const txt = sel => p.evaluate(s => { const e = document.querySelector(s); return e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel);
  const tab = () => p.evaluate(() => (document.querySelector('.tab.active') || {}).id);

  // signed out
  await p.evaluate(() => LGLessons.load(true)); await p.tap('#nav-lessons'); await sleep(300);
  let t = await txt('#t-lessons');
  row(/3 lessons/.test(t) && /Level 1/.test(t) && /Level 2/.test(t) && /Already a member\? Sign in/.test(t), 'Lessons: signed out, titles by level with the club card', t.slice(0, 120));
  await p.tap('#t-lessons .fl-row >> nth=0'); await sleep(300);
  t = await txt('#t-lesson');
  row((await tab()) === 't-lesson' && !(await p.$('#flFrame')) && /Sign in or join to watch/.test(t) && !/What it teaches|A test lesson/.test(t), 'Lessons: signed out, a lesson shows its title and the sign-in card, no player and no lesson details', t.slice(0, 100));
  const nb = await p.evaluate(() => document.querySelector('#nav-lessons').classList.contains('on'));
  row(nb, 'Lessons: the bottom bar lights Lessons on the lesson screen', String(nb));
  await p.tap('#t-lesson .fl-back'); await sleep(200);
  row((await tab()) === 't-lessons', 'Lessons: All lessons goes back to the library', await tab());

  // filters
  await p.evaluate(() => flLevel(2)); t = await txt('#flList');
  row(/lesson three/.test(t) && !/lesson one/.test(t), 'Lessons: level filter', t.slice(0, 60));
  await p.evaluate(() => { flLevel(0); flSkill('chord shapes'); }); t = await txt('#flList');
  row(/lesson two/.test(t) && !/lesson one/.test(t), 'Lessons: skill filter', t.slice(0, 60));
  await p.evaluate(() => flShelf('replay')); t = await txt('#flList');
  row(/class replays land here/.test(t), 'Lessons: Class replays shelf (empty for now)', t.slice(0, 70));
  await p.evaluate(() => flShelf('training')); t = await txt('#flList');
  row(/New training made from the library/.test(t), 'Lessons: New training shelf (empty for now)', t.slice(0, 70));
  await p.evaluate(() => flShelf('course'));

  // signed in, not in the club: lesson 1 free, the rest locked
  member = false; await signIn();
  await p.evaluate(() => flOpen(9002)); await sleep(500);
  t = await txt('#t-lesson');
  row(!(await p.$('#flFrame')) && /Join the Lean Guitarist Club to watch this lesson/.test(t), 'Lessons: buyer not in the club, a club lesson is locked with the club card', t.slice(0, 110));
  await p.evaluate(() => flOpen(9001)); await sleep(800);
  row(!!(await p.$('#flFrame')), 'Lessons: buyer not in the club, lesson 1 (free taster) plays', String(!!(await p.$('#flFrame'))));
  t = await txt('#t-home .fl-today'); await p.evaluate(() => switchTab('home')); await sleep(200); t = await txt('#t-home .fl-today');
  row(/Today's lesson/i.test(t) && /lesson one/.test(t), "Home: Today's lesson card", t.slice(0, 90));

  // a member: plays to 90% and it ticks, the minutes go into the practice log
  member = true; await signIn(); writes = [];
  await p.evaluate(() => flOpen(9001)); await sleep(800);
  await p.evaluate(async () => { for (let s = 0; s <= 91; s++) LGLessons._onTime(s, 100); }); await sleep(300);
  await p.evaluate(() => flOpen(9002)); await sleep(800);
  const fr = await p.$('#flFrame');
  await p.evaluate(async () => { for (let s = 0; s <= 54; s++) LGLessons._onTime(s, 60); });
  await sleep(600);
  const st = await p.evaluate(() => ({ done: LGLessons.isDone(9002), share: LGLessons.share(9002, 60), btn: (document.getElementById('flDone') || {}).innerText || '', meter: (document.getElementById('flMeter') || {}).innerText || '' }));
  row(!!fr && st.done && st.share >= 0.9 && /Done/.test(st.btn), 'Lessons: a member watches 90% and the lesson ticks', `share ${Math.round(st.share * 100)}%, button "${st.btn.trim()}"`);
  const wrote = writes.find(w => w.body && w.body.lesson_id === 9002 && w.body.mark === 'auto');
  const kept = srvProg.find(x => x.lesson_id === 9002);
  row(!!wrote && kept && kept.done_at, 'Lessons: the tick is saved to the account', wrote ? `lesson_progress_save mark "auto", account done ${String(kept && kept.done_at).slice(0, 16)}` : 'no save');
  await p.evaluate(() => switchTab('home')); await sleep(300);
  await sleep(1500);
  const pl = plRows.filter(e => e.kind === 'lesson').reduce((a, e) => a + (e.seconds || 0), 0);
  row(pl >= 140, 'Lessons: minutes watched go into the practice log (kind lesson)', pl + ' seconds sent as kind lesson');
  t = await txt('#t-home .fl-today');
  row(/lesson three/.test(t), "Home: Today's lesson moves on to the next lesson not done (lessons one and two done)", t.slice(0, 80));
  // un-tick by hand, tick by hand
  await p.evaluate(() => flOpen(9002)); await sleep(500); await p.tap('#flDone'); await sleep(200);
  const un = await p.evaluate(() => LGLessons.isDone(9002)); await p.tap('#flDone'); await sleep(200);
  const re = await p.evaluate(() => LGLessons.isDone(9002));
  row(!un && re, 'Lessons: Mark as done and undo by hand', `after undo ${un}, after mark ${re}`);
  // a second device: the account says lesson 3 is done, and its resume point
  srvProg = srvProg.filter(x => x.lesson_id !== 9003).concat([{ lesson_id: 9003, position_s: 30, seen: '', watched_s: 0, done_at: iso(-60000), updated_at: iso(-60000) }]);
  await p.evaluate(async () => { await LGLessons.loadProg(true); switchTab('lessons'); }); await sleep(300);
  const d3 = await p.evaluate(() => LGLessons.isDone(9003)); t = await txt('#t-lessons .fl-sum');
  row(d3 && /done/.test(t), 'Lessons: a tick made on another device shows here', t.slice(0, 60));
  srvProg = srvProg.filter(x => x.lesson_id !== 9003).concat([{ lesson_id: 9003, position_s: 30, seen: '', watched_s: 0, done_at: null, updated_at: iso(0) }]);
  await p.evaluate(async () => { await LGLessons.loadProg(true); window.__flSeek = null; flOpen(9003); }); await sleep(900);
  const seek = await p.evaluate(() => window.__flSeek);
  row(seek === 30, 'Lessons: a lesson resumes where the player got to', 'player moved to ' + seek + ' s');
  // the membership ends while the lesson screen is open: the player goes, the card comes
  member = false; await p.evaluate(() => LGClub.refresh()); await sleep(400);
  row(!(await p.$('#flFrame')) && /Join the Lean Guitarist Club/.test(await txt('#t-lesson')), 'Lessons: membership ends while watching, the lesson locks', (await txt('#t-lesson')).slice(0, 70));
  await p.evaluate(() => { sbUser = null; accessOk = false; LGClub.refresh(); renderHome(); switchTab('home'); });
  for (const re of [/\/rest\/v1\/rpc\/lesson_progress_save/, /\/rest\/v1\/practice_log/, /\/rest\/v1\/lessons\?/, /\/rest\/v1\/lesson_progress/, /\/rest\/v1\/access\?.*club_until/, /\/rest\/v1\/rpc\/lesson_play/, /iframe\.mediadelivery\.net\//, /assets\.mediadelivery\.net\/playerjs\//]) await p.unroute(re);
} catch (e) { row(false, 'Lesson library checks', String(e.message || e).split('\n')[0]); }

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
console.log(failed ? `\n${failed} control(s) failed.` : '\nEvery control works.');
if (process.env.GITHUB_STEP_SUMMARY) {
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, `### Click test (${arg}): ${failed ? failed + ' failed' : 'every control works'}\n\n${base}, ${rows.length} rows, ${screens} screens, ${heldTxt}, ${secs} s\n\n| Result | Control | What it did |\n|---|---|---|\n` + rows.map(r => `| ${r[0]} | ${r[1].replace(/\|/g, '/')} | ${r[2].replace(/\|/g, '/')} |`).join('\n') + '\n', { flag: 'a' });
}
process.exit(failed ? 1 : 0);
