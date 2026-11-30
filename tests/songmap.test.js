// F7b check over the whole catalogue: every library song has its own speed and a complete song map
// (all six parts, a fill before each new part, a ringing last bar, only chords the app can draw), and
// every Songbook tune belongs to a Songbook song and has one chord per beat in every bar.
// Run: node tests/songmap.test.js   (exits 1 on any failure)
const fs = require("fs"), path = require("path");
global.pa = {}; global.document = { getElementById: () => null };
const load = f => (0, eval)(fs.readFileSync(path.join(__dirname, "..", f), "utf8").replace(/^const /gm, "var ").replace(/^let /gm, "var "));
load("js/data.js"); load("js/tunes.js"); load("js/songmap.js");
const bad = [];
SONGS.forEach(s => {
  const k = s.title + "|" + s.artist;
  if (!SM_TEMPO[k]) bad.push("no speed for " + k);
  const b = smBpmFor(s); if (b < 50 || b > 140) bad.push("speed out of the slider's range: " + k + " " + b);
  const p = smLibraryPlan(s.progression.split("-").map(x => x.trim()).filter(Boolean));
  if (p.parts.map(x => x.name).join(",") !== "Intro,Verse 1,Chorus,Verse 2,Chorus,Outro") bad.push("parts: " + k);
  if (!p.bars[p.bars.length - 1].ring) bad.push("no ringing last bar: " + k);
  if (p.bars.some(x => x.beats.some(c => !CHORDS[c]))) bad.push("a chord the app has no shape for: " + k);
  p.parts.slice(0, -1).forEach(pt => { if (!p.bars[pt.start + pt.len - 1].fill) bad.push("no fill before the next part: " + k + " " + pt.name); });
});
Object.entries(SB_TUNES).forEach(([t, v]) => {
  if (!SB_SONGS.find(s => s.title === t)) bad.push("tune with no Songbook song: " + t);
  v.sections.forEach(sec => sec.bars.forEach((b, i) => { if (b.c.length !== v.bpb) bad.push(t + ": bar " + (i + 1) + " needs one chord per beat"); }));
  const p = smTunePlan(v, []); if (!p.melody.length) bad.push(t + ": no notes");
});
console.log(SONGS.length + " library songs and " + Object.keys(SB_TUNES).length + " tunes checked");
if (bad.length) { console.log(bad.join("\n")); process.exit(1); }
console.log("all pass");
