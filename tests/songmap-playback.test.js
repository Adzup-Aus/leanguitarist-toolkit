// F7b playback trace: runs the real song-map scheduler (smTick in js/songmap.js) step by step on a
// fake clock for every library song and every Songbook tune, records every sound it asks for, and
// checks what a player would hear:
//   library songs: a count-in, a drum fill in the last two beats of every part but the last, a crash
//   at the start of each chorus and the outro, one strum and a crash on the ringing last bar, then
//   the automatic stop exactly one bar later; Song map off never stops;
//   tunes: every note of the plan starts on its beat and lasts its length, each tune bar's written
//   notes are where the source puts them (outside the beats a pickup takes), and every chord change
//   is strummed on the beat it lands.
// Run: node tests/songmap-playback.test.js   (exits 1 on any failure)
const fs = require("fs"), path = require("path");
const noop = () => {};
global.document = { getElementById: () => null, addEventListener: noop, querySelectorAll: () => [] };
global.window = { addEventListener: noop };
const load = f => (0, eval)(fs.readFileSync(path.join(__dirname, "..", f), "utf8").replace(/^const /gm, "var ").replace(/^let /gm, "var "));
load("js/data.js"); load("js/playalong.js"); load("js/tunes.js"); load("js/songmap.js");

const gain = () => ({ gain: { value: 0, setTargetAtTime: noop }, connect: noop });
global.ctx = { currentTime: 0, createGain: gain };
let rec;
const log = name => (...a) => rec.push({ name, a });
["paKick", "paSnare", "paRim", "paHat", "paShaker", "paCount", "paGuide", "smCrash", "smTom"].forEach(n => { global[n] = log(n); });
global.paBass = (t, chord) => rec.push({ name: "paBass", a: [t, chord] });
global.smStrum = (t, chord, dir) => rec.push({ name: "smStrum", a: [t, chord, dir] });
global.smLead = (t, midi, dur) => rec.push({ name: "smLead", a: [t, midi, dur] });
global.paUi = (t, info) => rec.push({ name: "paUi", a: [t, info] });

const bad = [];
const near = (a, b) => Math.abs(a - b) < 1e-6;

/* play a prepared plan to its end (or maxSteps) and return the recording */
function run(maxSteps) {
  rec = []; let step = 0;
  for (; step < maxSteps; step++) {
    const t = step * 60 / pa.bpm / 2;
    if (smPlan) smTick(t, step); else paTick(t, step);
    if (rec.some(r => r.name === "paUi" && r.a[1].end)) break;
  }
  return step;
}
function setup(o) {
  Object.assign(pa, { parts: { drums: true, bass: true, guide: true }, countIn: true, map: true, tune: null, sv: { mark: (t, s, sd, what) => rec && rec.push({ name: "mark", a: [t, s, what] }), setSteps: noop } }, o);
  global.paBus = {}; global.paRun = {};
  pa.runCount = 8; smPrepare();
}

// ---------- library songs ----------
SONGS.forEach(s => {
  const name = s.title;
  const chords = s.progression.split("-").map(x => x.trim()).filter(Boolean);
  setup({ chords, pat: PATTERNS.find(p => p.id === s.strum) || PATTERNS[0], groove: PA_GROOVES[s.strum] || PA_GROOVES.Basic, bpm: smBpmFor(s) });
  const P = smPlan, spb = 8, C = pa.runCount, sd = 60 / pa.bpm / 2;
  const endStep = run(5000);
  const at = (n, from, to) => rec.filter(r => r.name === n && r.a[0] >= (C + from) * sd - 1e-9 && r.a[0] < (C + to) * sd - 1e-9);
  if (rec.filter(r => r.name === "paCount").length !== 4) bad.push(name + ": count-in is not 4 clicks");
  P.parts.forEach((pt, k) => {
    const last = pt.start + pt.len - 1;
    if (k < P.parts.length - 1 && at("smTom", last * spb + 4, last * spb + 8).length !== 4) bad.push(name + ": no drum fill before " + P.parts[k + 1].name);
    if ((pt.kind === "chorus" || pt.kind === "outro") && at("smCrash", pt.start * spb, pt.start * spb + 1).length !== 1) bad.push(name + ": no crash at " + pt.name);
  });
  const lb = P.bars.length - 1;
  if (at("smStrum", lb * spb, lb * spb + 8).length !== 1 || at("smCrash", lb * spb, lb * spb + 1).length !== 1) bad.push(name + ": last bar does not ring with one strum and a crash");
  if (endStep !== C + P.bars.length * spb) bad.push(name + ": stops at step " + endStep + ", not straight after the last bar");
  // every bar's first strum is that bar's chord
  P.bars.forEach((b, i) => { const st = at("smStrum", i * spb, i * spb + 1)[0]; if (!st || st.a[1] !== b.beats[0]) bad.push(name + ": bar " + (i + 1) + " does not strum " + b.beats[0]); });
});
// Song map off keeps looping
{
  const s = SONGS.find(x => x.title === "Riptide");
  setup({ map: false, chords: ["G", "C", "D"], pat: PATTERNS[0], groove: PA_GROOVES.Basic, bpm: 100 });
  if (smPlan) bad.push("Song map off still built a plan");
  const steps = run(8 + 8 * 200);
  if (steps < 8 + 8 * 200) bad.push("Song map off stopped by itself");
}

// ---------- tunes ----------
Object.entries(SB_TUNES).forEach(([title, tune]) => {
  const seen = []; tune.sections.forEach(x => x.bars.forEach(b => b.c.forEach(c => { if (seen.indexOf(c) < 0) seen.push(c); })));
  setup({ tune, chords: seen, bpm: tune.bpm });
  const P = smPlan, bpb = tune.bpb, spb = bpb * 2, C = pa.runCount, sb = 60 / pa.bpm; // seconds a beat
  const endStep = run(20000);
  if (endStep !== C + P.bars.length * spb) bad.push(title + ": does not stop straight after its last bar");
  // 1. the scheduler plays the plan's notes exactly
  const leads = rec.filter(r => r.name === "smLead");
  if (leads.length !== P.melody.length) bad.push(title + ": " + leads.length + " notes played, plan has " + P.melody.length);
  P.melody.forEach((e, i) => { const l = leads[i]; if (!l || !near(l.a[0], (C / 2 + e.beat) * sb) || l.a[1] !== e.midi || !near(l.a[2], e.dur * sb)) bad.push(title + ": note " + (i + 1) + " is off its beat or length"); });
  // 2. the plan holds the source bars: each written note starts on its own beat with its pitch, and keeps
  //    its length unless a pickup into the next section takes the beats after it
  let bar = 2; const order = tune.sections.concat(tune.sections);
  order.forEach((sec, si) => {
    const next = order[si + 1];
    const pickLen = next && next.pickup ? next.pickup.reduce((a, p) => a + p[1], 0) : 0;
    const secEnd = (bar + sec.bars.length) * bpb;
    sec.bars.forEach((b, bi) => {
      let x = (bar + bi) * bpb;
      b.n.forEach(n => {
        if (n[0] && x < secEnd - pickLen - 1e-9) {
          const e = P.melody.find(m => near(m.beat, x));
          const want = Math.min(n[1], secEnd - pickLen - x);
          if (!e || e.midi !== n[0] || !near(e.dur, want)) bad.push(title + ": " + sec.name + " bar " + (bi + 1) + " note at beat " + (x - (bar + bi) * bpb) + " does not match the source");
        }
        x += n[1];
      });
    });
    bar += sec.bars.length;
  });
  // 3. every chord change is strummed on its beat
  P.bars.forEach((b, i) => b.beats.forEach((c, k) => {
    const prev = k > 0 ? b.beats[k - 1] : (i > 0 ? P.bars[i - 1].beats[bpb - 1] : null);
    if (c !== prev && !b.ring) {
      const t = (C / 2 + i * bpb + k) * sb;
      if (!rec.some(r => r.name === "smStrum" && near(r.a[0], t) && r.a[1] === c)) bad.push(title + ": the change to " + c + " in bar " + (i + 1) + " beat " + (k + 1) + " is not strummed");
      // the strum picture shows that same strum: a step the pattern leaves silent is marked "D"
      const mk = rec.find(r => r.name === "mark" && near(r.a[0], t));
      const patStep = P.pat.steps[(i * bpb + k) * 2 % P.pat.steps.length];
      if (!mk || (patStep !== "D" && patStep !== "U" && mk.a[2] !== "D")) bad.push(title + ": the picture does not show the strum on the change to " + c + " in bar " + (i + 1) + " beat " + (k + 1));
    }
  }));
});
// the one place a pickup shortens a held note, written down so a change to it is seen:
// Oh! Susanna's chorus ends on G for 2 beats; on the way back to the verse its last quarter beat
// becomes... the half beat of pickup (G A), so the G sounds for 1.5 beats, as a singer does it.
{
  const t = SB_TUNES["Oh! Susanna"], seen = ["G", "D", "C"];
  setup({ tune: t, chords: seen, bpm: t.bpm });
  const P = smPlan, endChorus1 = (2 + 8) * 4; // intro 2 bars, verse 4, chorus 4
  const g = P.melody.find(m => near(m.beat, endChorus1 - 2));
  const pick = P.melody.filter(m => m.beat >= endChorus1 - 0.5 - 1e-9 && m.beat < endChorus1);
  if (!g || g.midi !== 67 || !near(g.dur, 1.5) || pick.length !== 2) bad.push("Oh! Susanna: the chorus's closing G and the verse pickup are not as written down here");
}

console.log(SONGS.length + " library songs and " + Object.keys(SB_TUNES).length + " tunes played through the scheduler");
if (bad.length) { console.log(bad.slice(0, 40).join("\n") + (bad.length > 40 ? "\n... " + (bad.length - 40) + " more" : "")); process.exit(1); }
console.log("all pass");
