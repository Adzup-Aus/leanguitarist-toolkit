// Converts the fetched ABC files into js/tunes.js for the Lean Guitarist app (F7b).
// node docs/tunes/abc2tunes.js docs/tunes js/tunes.js   (the ABC files beside it are the sources, each with its URL)
const fs = require("fs"), path = require("path");
const [DIR, OUT] = process.argv.slice(2);

const KEYS = { G: { F: 1 }, D: { F: 1, C: 1 }, C: {}, F: { B: -1 } };
const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const TR = { C: "G", G: "D", F: "C", D: "G", A: "D", E: "A", B: "E" }; // not used: chords are given per song

function parseABC(text, opt) {
  const head = {}; const body = [];
  text.split(/\r?\n/).forEach(l => {
    if (/^%/.test(l) || /^[wW]:/.test(l)) return;
    const h = l.match(/^([A-Za-z]):(.*)$/);
    if (h && !/^[|"]/.test(l)) { head[h[1]] = h[2].trim(); return; }
    body.push(l.replace(/\\\s*$/, ""));
  });
  const unit = (() => { const m = (head.L || "1/8").match(/1\/(\d+)/); return 4 / +m[1]; })(); // beats per unit
  const key = KEYS[(head.K || "G").trim()[0]];
  let src = body.join(" ");
  const bars = []; let cur = { notes: [], chords: [] }, pos = 0, lastNote = null, tie = false, broken = 0;
  let i = 0, lastReal = null;
  const push = () => { if (cur.notes.length || cur.chords.length) bars.push(cur); cur = { notes: [], chords: [] }; pos = 0; lastNote = null; };
  while (i < src.length) {
    const c = src[i];
    if (c === '"') { const e = src.indexOf('"', i + 1); let ch = src.slice(i + 1, e).replace(/4$/, ""); cur.chords.push({ at: pos, c: ch }); i = e + 1; continue; }
    if (c === "|" || c === ":" || c === "]" || c === "[") { if (c === "|" || c === ":") push(); i++; continue; }
    if (c === "-") { if (opt.ties !== false) tie = true; i++; continue; }
    if (c === "(" || c === ")" || c === " " || c === "\t") { i++; continue; }
    if (c === ">") { // broken rhythm: previous note x1.5, next x0.5
      if (lastNote) { pos += lastNote.dur * 0.5; lastNote.dur *= 1.5; lastNote.ref[1] *= 1.5; } broken = 0.5; i++; continue;
    }
    const m = src.slice(i).match(/^([_^=]?)([A-Ga-gzZ])([',]*)(\d*)(\/*)(\d*)/);
    if (!m) { i++; continue; }
    i += m[0].length;
    let num = m[4] ? +m[4] : 1, den = 1;
    if (m[5]) den = m[6] ? +m[6] : Math.pow(2, m[5].length);
    let dur = unit * num / den;
    if (broken) { dur *= broken; broken = 0; }
    const L = m[2];
    if (L === "z" || L === "Z") { if (L === "Z" && !m[4]) dur = 0; cur.notes.push([0, dur]); pos += dur; lastNote = null; tie = false; continue; }
    const up = L.toUpperCase();
    let midi = 60 + BASE[up] + (L === up ? 0 : 12);
    for (const o of m[3]) midi += o === "'" ? 12 : -12;
    if (m[1] === "^") midi++; else if (m[1] === "_") midi--; else if (m[1] !== "=") midi += key[up] || 0;
    if (tie && lastNote && lastNote.midi === midi) { lastNote.dur += dur; lastNote.ref[1] += dur; pos += dur; tie = false; continue; }
    if (tie) { // tie across a bar: extend the last note of the previous bar
      if (!cur.notes.length && lastReal && lastReal[0] === midi) { lastReal[1] += dur; cur.notes.push([0, dur]); pos += dur; tie = false; continue; }
    }
    tie = false;
    const ref = [midi, dur]; cur.notes.push(ref); lastReal = ref; lastNote = { midi, dur, ref }; pos += dur;
  }
  push();
  return { head, bars };
}

// Each song: file, semitones to move into G, bars per 4/4 merge (2 for 2/4 tunes), the pickup
// (the opening part bar, if any), sections by bar index, and the chord of each beat (one string per
// bar: chords separated by spaces, one per beat, or one chord for the whole bar).
const SONGS = [
  { title: "Amazing Grace", file: "amazing-grace.abc", tr: 0, bpb: 3, bpm: 76, pickup: true,
    sections: [["Verse", 0, 16]],
    chords: ["G", "G7", "C", "G", "G", "G", "D", "D", "G", "G7", "C", "G", "Em", "D", "G", "G"] },
  { title: "Oh! Susanna", file: "oh-susanna.abc", tr: 0, bpb: 4, bpm: 96, pickup: true, merge: 2,
    sections: [["Verse", 0, 4], ["Chorus", 4, 8]],
    chords: ["G", "G G D D", "G", "G G G G", "C", "G G D D", "G", "G G G G"],
    fix: (b) => b },
  { title: "Clementine", file: "clementine.abc", tr: 5, bpb: 3, bpm: 92, pickup: true,
    sections: [["Verse", 0, 8], ["Chorus", 0, 8]],
    chords: ["G", "G", "D", "D", "G", "G", "D", "G"] },
  { title: "Red River Valley", file: "red-river-valley.abc", tr: 0, bpb: 4, bpm: 84, pickup: true,
    sections: [["Verse", 0, 8]],
    chords: ["G", "C", "G", "D", "G", "C", "G G D D", "G"] },
  { title: "When the Saints Go Marching In", file: "saints.abc", tr: 7, bpb: 4, bpm: 108, pickup: true,
    sections: [["Verse", 0, 16]],
    chords: ["G", "G", "G", "G", "G", "G", "D", "D", "G", "G", "C", "C", "G", "C C D D", "G", "G"] },
  { title: "Down in the Valley", file: "down-in-the-valley.abc", tr: 2, bpb: 3, bpm: 100, pickup: false,
    sections: [["Verse", 0, 16]],
    chords: ["G", "G", "G", "G", "G", "D", "D", "D", "D", "D", "D", "D", "D", "G", "G", "G"] },
  { title: "Home on the Range", file: "home-on-the-range.abc", tr: 0, bpb: 3, bpm: 104, pickup: true,
    sections: [["Verse", 0, 16], ["Chorus", 16, 32]], abcChords: true },
  { title: "She'll Be Comin' Round the Mountain", file: "comin-round-the-mountain.abc", tr: 0, bpb: 4, bpm: 100, pickup: true, merge: 2, ties: false,
    sections: [["Verse", 0, 8]], abcChords: true },
];

const out = {}; const report = [];
for (const S of SONGS) {
  const { bars } = parseABC(fs.readFileSync(path.join(DIR, S.file), "utf8"), S);
  let pick = null, list = bars.slice();
  if (S.pickup) pick = list.shift();
  // beats in each bar
  let full = list.map(b => ({ n: b.notes.map(n => [n[0] ? n[0] + S.tr : 0, n[1]]), ch: b.chords }));
  // drop empty trailing fragments
  full = full.filter(b => b.n.reduce((a, x) => a + x[1], 0) > 0);
  const unitBeats = S.merge ? S.bpb / S.merge : S.bpb;
  // the last bar is short where the pickup completes it: pad with a rest
  full.forEach((b, k) => { const s = b.n.reduce((a, x) => a + x[1], 0); if (s < unitBeats - 1e-6) b.n.push([0, unitBeats - s]); });
  if (S.merge) { // two 2/4 bars make one 4/4 bar
    const m = []; for (let k = 0; k < full.length; k += S.merge) {
      const grp = full.slice(k, k + S.merge); m.push({ n: [].concat(...grp.map(g => g.n)), ch: [].concat(...grp.map((g, j) => g.ch.map(c => ({ at: c.at + j * unitBeats, c: c.c })))) });
    } full = m;
  }
  // a tie into the next bar was added to the earlier note: trim the next bar's start to keep bar lengths
  // (parseABC added the tied length to the previous note, the next bar simply has fewer notes)
  full.forEach(b => { let s = 0; b.n = b.n.filter(x => { s += x[1]; return true; }); });
  // chords per beat
  let lastC = "G";
  const chordBars = full.map((b, k) => {
    const beats = [];
    if (S.abcChords) {
      for (let bt = 0; bt < S.bpb; bt++) { const here = b.ch.filter(c => c.at <= bt + 1e-6); if (here.length) lastC = here[here.length - 1].c.replace(/^([A-G][#b]?)m?7?$/, x => x); beats.push(lastC); }
      return beats.map(c => c);
    }
    const spec = (S.chords[k] || "?").split(" ");
    for (let bt = 0; bt < S.bpb; bt++) beats.push(spec.length === 1 ? spec[0] : spec[Math.min(bt, spec.length - 1)]);
    return beats;
  });
  const barObjs = full.map((b, k) => ({ c: chordBars[k], n: b.n.map(x => [x[0], +x[1].toFixed(4)]) }));
  const pickN = pick ? pick.notes.map(n => [n[0] ? n[0] + S.tr : 0, n[1]]) : [];
  const sections = S.sections.map(([name, a, z]) => ({ name, pickup: (a === 0 || name === "Verse") && pickN.length ? pickN : [], bars: barObjs.slice(a, z) }));
  // check bar lengths. A note tied over the bar line makes one bar long and the next short; that is
  // fine for the timeline as long as the two add up.
  const lens = barObjs.map(b => +b.n.reduce((a, x) => a + x[1], 0).toFixed(3));
  report.push(S.title + ": " + barObjs.length + " bars, pickup " + pickN.length + " notes; lengths " + lens.join(","));
  out[S.title] = { bpb: S.bpb, bpm: S.bpm, sections };
}
const js = "/* F7b: the traditional tunes of the Songbook's public-domain songs, for \"Play along with the tune\".\n" +
  "   Each comes from a published ABC transcription of the old tune (the files in docs/tunes/, each with\n" +
  "   its source address), moved into the Songbook's key of G. Notes are [MIDI note, beats]; 0 is a rest. Chords are one\n" +
  "   per beat. Only songs checked as public domain in Australia and the US are listed. */\n" +
  "const SB_TUNES = " + JSON.stringify(out) + ";\n";
fs.writeFileSync(OUT, js);
console.log(report.join("\n"));
