// FP real sign-in check on a preview (not part of CI): signs in the club test account through the app test link,
// then opens real printables and real tools from the published lessons. Key read from ~/.adzup_lea112_test_link_key.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';
const base = process.argv[2] || 'https://deploy-preview-36--leanguitar.netlify.app';
const shots = process.argv[3] || '.';
const as = process.argv[4] === 'buyer' ? 'buyer' : 'member';
const key = readFileSync(process.env.HOME + '/.adzup_lea112_test_link_key', 'utf8').trim();
const out = []; const row = (ok, what, d = '') => { out.push((ok ? 'PASS ' : 'FAIL ') + what + (d ? '  ' + d : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', e => errs.push(String(e.message)));
await p.goto('https://n8n.srv895579.hstgr.cloud/webhook/lea112-test-link?k=' + encodeURIComponent(key) + '&to=' + encodeURIComponent(base) + (as === 'buyer' ? '&as=buyer' : ''));
await p.waitForFunction(() => typeof sbUser !== 'undefined' && sbUser && typeof accessOk !== 'undefined' && accessOk, null, { timeout: 90000 });
await p.evaluate(async () => { await LGClub.refresh(); await LGLessons.load(true); });
await sleep(1500);
const me = await p.evaluate(() => ({ email: sbUser.email, member: LGClub.isMember(), n: LGLessons.list().length }));
// the new tab: a real popup, which must load a PDF
async function openAndGetPdf(tapSel) {
  const pop = ctx.waitForEvent('page', { timeout: 20000 });
  await p.tap(tapSel);
  const np = await pop;
  const resp = await np.waitForResponse(r => /\/storage\/v1\/object\/sign\/printables\//.test(r.url()), { timeout: 20000 }).catch(() => null);
  const info = resp ? { status: resp.status(), type: resp.headers()['content-type'] || '', bytes: Number(resp.headers()['content-length'] || 0) || (await resp.body().catch(() => Buffer.alloc(0))).length, path: decodeURIComponent(resp.url().split('/printables/')[1].split('?')[0]) } : { status: 0 };
  await np.close(); return info;
}
if (as === 'buyer') {
  row(!me.member && me.n > 0, 'Signed in on the preview through the test link as a buyer outside the club', `${me.email.replace(/^[^+]*\+/, '…+')}, member ${me.member}, ${me.n} lessons`);
  const L = await p.evaluate(() => LGLessons.list().map(l => ({ id: l.id, title: l.title, tool: l.practice_tool, pages: l.book_pages, path: l.printable_path, free: l.free })));
  await p.evaluate(() => switchTab('lessons')); await sleep(800);
  row(!(await p.$('#t-lessons .fp-stages')), 'Buyer outside the club: no stage sheets listed', 'none');
  const reading = L.find(l => l.tool === 'printable' && l.path === 'g4-s1/p17.pdf');
  await p.evaluate(id => flOpen(id), reading.id); await sleep(800);
  const box = await p.evaluate(() => (document.querySelector('#t-lesson .fp-box') || {}).innerText || '');
  row(!(await p.$('#fpGo')) && /opens in the Lean Guitarist Club/.test(box), `Buyer outside the club: "${reading.title}" (${reading.pages}) shows the club note and no button`, box.replace(/\s+/g, ' ').slice(0, 90));
  const signed = await p.evaluate(async () => { const o = {}; for (const path of ['g4-s1/p17.pdf', 'g4-s1/p7.pdf', 'stages/stage-1.pdf']) { const { data, error } = await sb.storage.from('printables').createSignedUrl(path, 60); o[path] = data && data.signedUrl ? 'LINK GIVEN' : 'refused: ' + (error && error.message); } return o; });
  row(Object.values(signed).every(v => /^refused/.test(v)), 'Buyer outside the club, signed in: live storage refuses links to a club reading sheet, club book pages and a stage sheet', JSON.stringify(signed));
  const free = L.find(l => l.free && l.path);
  if (free) {
    await p.evaluate(id => flOpen(id), free.id); await sleep(800);
    const r = await openAndGetPdf('#fpPages');
    row(r.status === 200 && /pdf/.test(r.type) && r.path === free.path, `Buyer outside the club: the free taster "${free.title}" opens its own pages (${free.pages})`, JSON.stringify(r));
  } else { const ft = L.filter(l => l.free).map(l => l.title + (l.pages ? ' (' + l.pages + ')' : ' (no book pages)')).join(', '); row(true, 'Buyer outside the club: free taster pages (does not apply today: the free taster has no book pages)', ft || 'no free taster'); }
} else {
row(me.member && me.n > 0, 'Signed in on the preview through the test link as a club member', `${me.email.replace(/^[^+]*\+/, '…+')}, member ${me.member}, ${me.n} lessons`);
const L = await p.evaluate(() => LGLessons.list().map(l => ({ id: l.id, title: l.title, ex: l.exercises, tool: l.practice_tool, set: l.practice_setting, bpm: l.practice_bpm, pages: l.book_pages, path: l.printable_path, free: l.free })));
row(L.some(l => l.tool) && L.some(l => l.path), 'The published lessons carry practice_tool, practice_setting, practice_bpm and printable_path', `${L.filter(l => l.tool).length} with a tool, ${L.filter(l => l.path).length} with a path`);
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
row(nst === 8 && r.status === 200 && /pdf/.test(r.type) && r.path === 'stages/stage-1.pdf', 'Member: 8 stage sheets listed, Stage 1 opens the real PDF', `${nst} stages; ${JSON.stringify(r)}`);
// every mapped lesson: tap and read the tool's state
const res = await p.evaluate(async (L) => {
  const DRAW = ['G','C','D','Em','Am','E','A','Dm','F','G7','C7','D7','E7','A7','B7','Am7','Em7','Dm7','Cmaj7','Amaj7','Fmaj7','Cadd9','Asus2','Asus4','Dsus2','Dsus4','Bm'];
  const PAIRS = ['G-C','G-D','C-D','G-Em','C-Em','D-Em'];
  const split = s => String(s || '').split(/[,;/]+| and /).map(x => x.trim()).filter(Boolean);
  /* the expected destination, worked out here from the card alone (section 5b), not from the app's code */
  const expect = l => { const bpm = l.bpm >= 40 && l.bpm <= 200 ? l.bpm : 60, cs = split(l.set), chord = () => { const c = cs.find(x => DRAW.includes(x)); return c ? { chord: c } : { metronome: 60 }; };
    switch (l.tool) { case 'tuner': return { tuner: true }; case 'metronome': return { metronome: bpm }; case 'chords': return chord();
      case 'drill': { const p = PAIRS.find(p => { const [a, b] = p.split('-'); return cs.includes(a) && cs.includes(b); }); return p ? { drill: p } : chord(); }
      case 'strums': return { strum: l.set ? 'pat-' + l.set : 'tab' }; case 'printable': return { sheet: l.path }; default: return null; } };
  const wait = ms => new Promise(r => setTimeout(r, ms)); const out = [];
  window.__href = ''; window.open = () => { const w = { closed: false, document: { write() {}, close() {} }, location: {}, close() {} }; window.__w = w; return w; }; // sheets were opened above for real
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
    for (let i = 0; i < 30 && window.__w && !window.__w.location.href; i++) await wait(200);
    if (window.__w && window.__w.location.href) got.sheet = decodeURIComponent(window.__w.location.href.split('/printables/')[1] || '').split('?')[0]; window.__w = null;
    const e = expect(l); const want = !!e && Object.keys(e).every(k => got[k] === e[k]) && (e.metronome || !got.metronome) ;
    got.expected = e;
    out.push({ t: l.title + ' (' + l.tool + (l.set ? ' ' + l.set : '') + (l.bpm ? ' ' + l.bpm : '') + ')', ok: !!want, got: JSON.stringify(got) });
    try { closeMetronome(); } catch (_) {} try { closeChordDetail(); } catch (_) {} try { LGTuner.close(); } catch (_) {}
    await wait(l.tool === 'strums' ? 1400 : 150); /* the strum highlight clears itself after 1.2 s: let it go before the next lesson */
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
}
await browser.close();
console.log(out.join('\n'));
process.exitCode = out.some(x => x.startsWith('FAIL')) ? 1 : 0;
