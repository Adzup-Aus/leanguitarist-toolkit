// FP real sign-in check on a preview (not part of CI): signs in the club test account through the app test link,
// then opens real printables and real tools from the published lessons. Key read from ~/.adzup_lea112_test_link_key.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const base = process.argv[2] || 'https://deploy-preview-36--leanguitar.netlify.app';
const shots = process.argv[3] || '.';
const key = readFileSync(process.env.HOME + '/.adzup_lea112_test_link_key', 'utf8').trim();
const out = []; const row = (ok, what, d = '') => { out.push((ok ? 'PASS ' : 'FAIL ') + what + (d ? '  ' + d : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
await p.goto('https://n8n.srv895579.hstgr.cloud/webhook/lea112-test-link?k=' + encodeURIComponent(key) + '&to=' + encodeURIComponent(base));
await p.waitForFunction(() => typeof sbUser !== 'undefined' && sbUser && typeof accessOk !== 'undefined' && accessOk, null, { timeout: 30000 });
await p.evaluate(async () => { await LGClub.refresh(); await LGLessons.load(true); });
await sleep(1500);
const me = await p.evaluate(() => ({ email: sbUser.email, member: LGClub.isMember(), n: LGLessons.list().length }));
row(me.member && me.n > 0, 'Signed in on the preview through the test link as a club member', `${me.email.replace(/^[^+]*\+/, '…+')}, member ${me.member}, ${me.n} lessons`);
const L = await p.evaluate(() => LGLessons.list().map(l => ({ id: l.id, title: l.title, ex: l.exercises, tool: l.practice_tool, set: l.practice_setting, bpm: l.practice_bpm, pages: l.book_pages, path: l.printable_path, free: l.free })));
row(L.some(l => l.tool) && L.some(l => l.path), 'The published lessons carry practice_tool, practice_setting, practice_bpm and printable_path', `${L.filter(l => l.tool).length} with a tool, ${L.filter(l => l.path).length} with a path`);
// the new tab: a real popup, which must load a PDF
async function openAndGetPdf(tapSel) {
  const pop = ctx.waitForEvent('page', { timeout: 20000 });
  await p.tap(tapSel);
  const np = await pop;
  const resp = await np.waitForResponse(r => /\/storage\/v1\/object\/sign\/printables\//.test(r.url()), { timeout: 20000 }).catch(() => null);
  const info = resp ? { status: resp.status(), type: resp.headers()['content-type'] || '', bytes: Number(resp.headers()['content-length'] || 0) || (await resp.body().catch(() => Buffer.alloc(0))).length, path: decodeURIComponent(resp.url().split('/printables/')[1].split('?')[0]) } : { status: 0 };
  await np.close(); return info;
}
const reading = L.find(l => l.tool === 'printable' && l.path === 'g4-s1/p17.pdf') || L.find(l => l.tool === 'printable' && l.path);
await p.evaluate(id => flOpen(id), reading.id); await sleep(800);
let r = await openAndGetPdf('#fpGo');
row(r.status === 200 && /pdf/.test(r.type) && r.bytes > 50000, `Member: "Practise this" on "${reading.title}" (${reading.pages}) opens the real PDF`, JSON.stringify(r));
const withPages = L.find(l => l.path && l.tool && l.tool !== 'printable' && !l.free);
await p.evaluate(id => flOpen(id), withPages.id); await sleep(800);
r = await openAndGetPdf('#fpPages');
row(r.status === 200 && /pdf/.test(r.type), `Member: Book pages on "${withPages.title}" (${withPages.pages}) opens the real PDF`, JSON.stringify(r));
await p.evaluate(() => switchTab('lessons')); await sleep(800);
const nst = await p.$$eval('#t-lessons .fp-stage', e => e.length);
await p.evaluate(() => { document.querySelector('#t-lessons .fp-stages').open = true; });
r = await openAndGetPdf('#t-lessons .fp-stage');
row(nst === 7 && r.status === 200 && /pdf/.test(r.type) && r.path === 'stages/stage-1.pdf', 'Member: 7 stage sheets listed, Stage 1 opens the real PDF', `${nst} stages; ${JSON.stringify(r)}`);
// every mapped lesson: tap and read the tool's state
const res = await p.evaluate(async (L) => {
  const wait = ms => new Promise(r => setTimeout(r, ms)); const out = [];
  window.open = () => ({ closed: false, document: { write() {}, close() {} }, location: {}, close() {} }); // sheets were opened above for real
  for (const l of L) {
    flOpen(l.id); await wait(250);
    const btn = document.getElementById('fpGo'); const label = (document.querySelector('#t-lesson .fp-what') || {}).innerText || '';
    if (!l.tool) { out.push({ t: l.title, ok: !btn, got: btn ? 'button shown' : 'no button' }); continue; }
    try { openMetronome(150); closeMetronome(); } catch (_) {}
    if (!btn) { out.push({ t: l.title, ok: false, got: 'no button for ' + l.tool }); continue; }
    btn.click(); await wait(300);
    const tab = (document.querySelector('.tab.active') || {}).id, metro = document.getElementById('metroModal'), chord = document.getElementById('chordDetail');
    let got = { label };
    if (metro && metro.classList.contains('show')) got.metronome = LGMetronome.state.bpm;
    if (chord && chord.classList.contains('show')) got.chord = chord.dataset.chord;
    if (document.documentElement.classList.contains('tnlock')) got.tuner = true;
    if (tab === 't-drill') got.drill = dr.pair;
    if (tab === 't-strum') got.strum = (document.querySelector('[id^="pat-"][style*="2px"]') || {}).id || 'tab';
    const want = l.tool === 'metronome' ? got.metronome === (l.bpm >= 40 && l.bpm <= 200 ? l.bpm : 60)
      : l.tool === 'tuner' ? got.tuner : l.tool === 'chords' ? (!!got.chord || got.metronome === 60)
      : l.tool === 'drill' ? (!!got.drill || !!got.chord || got.metronome === 60) : l.tool === 'strums' ? !!got.strum
      : l.tool === 'printable' ? /practice sheet/.test(label) : false;
    out.push({ t: l.title + ' (' + l.tool + (l.set ? ' ' + l.set : '') + (l.bpm ? ' ' + l.bpm : '') + ')', ok: !!want, got: JSON.stringify(got) });
    try { closeMetronome(); } catch (_) {} try { closeChordDetail(); } catch (_) {} try { LGTuner.close(); } catch (_) {}
    await wait(150);
  }
  return out;
}, L);
const bad = res.filter(x => !x.ok);
row(bad.length === 0, `Every published lesson, tapped: its tool opens in the right state (${res.length} lessons)`, bad.length ? bad.map(b => b.t + ' -> ' + b.got).join(' | ').slice(0, 900) : 'all right');
writeFileSync(shots + '/fp-real-lessons.json', JSON.stringify(res, null, 1));
// signed out again: live storage refuses a link to every printable
await p.evaluate(async () => { try { await sb.auth.signOut(); } catch (_) {} });
const refused = await p.evaluate(async () => { const o = {}; for (const path of ['g4-s1/p17.pdf', 'stages/stage-1.pdf']) { const { data, error } = await sb.storage.from('printables').createSignedUrl(path, 60); o[path] = data && data.signedUrl ? 'LINK GIVEN' : 'refused: ' + (error && error.message); } return o; });
row(Object.values(refused).every(v => /^refused/.test(v)), 'After signing out, live storage refuses links to the same printables', JSON.stringify(refused));
row(errs.length === 0, 'No page errors', errs.slice(0, 3).join(' | '));
await browser.close();
console.log(out.join('\n'));
