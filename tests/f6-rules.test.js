/* F6 rules: the routine's steps and the clock, the day's chord pair and song, and
   the drill's scores. Run: node tests/f6-rules.test.js
   The app files need a page, so the browser parts are given empty stand-ins here. */
global.window={addEventListener(){}}; global.document={addEventListener(){},getElementById(){return null;}};
global.localStorage={getItem(){return null;},setItem(){},removeItem(){}};
global.LS={get:(k,d)=>d,set(){}};
const D=require("../js/drill.js"), R=require("../js/routine.js");
let fails=0;
function eq(name,got,want){
  const ok=JSON.stringify(got)===JSON.stringify(want);
  if(!ok) fails++;
  console.log((ok?"pass ":"FAIL ")+name+(ok?"":"  got "+JSON.stringify(got)+" want "+JSON.stringify(want)));
}

/* ---- the routine ---- */
eq("1. four steps, 10 minutes: 1 + 3 + 2 + 4", [R.RT_STEPS.map(s=>s.secs/60),R.RT_TOTAL],[[1,3,2,4],600]);
const run=(step,counted,startedSecsAgo)=>({step,counted,stepAt:startedSecsAgo==null?null:1000000-startedSecsAgo*1000});
const at=s=>{ const x=R.rtState(s,1000000); return [x.step,x.left,x.counted,x.done]; };
eq("2. 20 s into step 1: 40 s left", at(run(0,[0,0,0,0],20)), [0,40,[20,0,0,0],false]);
eq("3. 75 s after the start: step 1 done, 15 s into step 2", at(run(0,[0,0,0,0],75)), [1,165,[60,15,0,0],false]);
eq("4. paused (no start time): nothing moves", at(run(2,[60,180,30,0],null)), [2,90,[60,180,30,0],false]);
eq("5. a locked phone for 9 minutes from the start: on step 4 with 1 minute left", at(run(0,[0,0,0,0],540)), [3,60,[60,180,120,180],false]);
eq("6. 10 minutes or more: done, every step full, never more than 600 s", at(run(0,[0,0,0,0],5000)), [3,0,[60,180,120,240],true]);
eq("7. a step skipped early keeps what it counted (step 2 left at 50 s)", at(run(2,[60,50,0,0],10)), [2,110,[60,50,10,0],false]);

eq("8. chords taught by day: G D on day 1-2, C from day 3, Em from day 8", [R.rtKnown(1),R.rtKnown(3),R.rtKnown(8),R.rtKnown(0)],
  [["G","D"],["G","C","D"],["G","C","D","Em"],["G","C","D","Em"]]);
eq("9. the plan's own change on days 1, 3, 8, 13", [R.rtPair(1),R.rtPair(3),R.rtPair(8),R.rtPair(13)],["G-D","G-C","G-Em","D-Em"]);
eq("10. from day 14: the pair with the lowest best", R.rtPair(14,{"G-C":31,"G-D":28,"C-D":24,"G-Em":30,"C-Em":19,"D-Em":22}),"C-Em");
eq("11. a pair never tried counts as 0 (first in order wins a tie)", R.rtPair(20,{"G-C":31}),"G-D");
eq("12. after day 21 (day 0): the weakest pair too", R.rtPair(0,{"G-C":5,"G-D":9,"C-D":9,"G-Em":9,"C-Em":9,"D-Em":9}),"G-C");

const SONGS=[{title:"A",artist:"x",genre:"Rock",chords:["G","D"],strum:"Basic"},{title:"B",artist:"y",genre:"Pop",chords:["G","C","D"],strum:"Folk"},
  {title:"C",artist:"z",genre:"Pop",chords:["G","C","D","Em"],strum:"Ballad"},{title:"D",artist:"w",genre:"Pop",chords:["D","Em"],strum:"Basic"},
  {title:"C",artist:"z",genre:"Country",chords:["G","C","D","Em"],strum:"Ballad"}];
eq("13. day 1 song: only G and D", R.rtSong(1,"G-D",SONGS,[]).title,"A");
eq("14. day 3 song uses both G and C, nothing new", R.rtSong(3,"G-C",SONGS,[]).title,"B");
eq("15. day 8 song uses G and Em", R.rtSong(8,"G-Em",SONGS,[]).title,"C");
eq("15a. the plan's strum: Basic on days 1-4, Rock Drive on day 10, else the song's", [1,4,5,10,11].map(R.rtPlanStrum),["Basic","Basic",null,"Rock",null]);
eq("15b. day 1 prefers a song in the Basic strum", R.rtSong(1,"G-D",SONGS.concat([{title:"E",artist:"v",genre:"Rock",chords:["G","D"],strum:"Island"}]).reverse(),[]).title,"A");
eq("16. a starred setlist song comes first", R.rtSong(9,"G-D",SONGS,["C|z|Country"]).title,"C");
eq("17. a song listed in two genres counts once (day 9 and 10, D-Em: C then D)", [R.rtSong(9,"D-Em",SONGS,[]).title,R.rtSong(10,"D-Em",SONGS,[]).title],["C","D"]);

/* ---- the drill ---- */
eq("18. six pairs of the four chords", D.DR_PAIRS,["G-C","G-D","C-D","G-Em","C-Em","D-Em"]);
const sc=[{d:"2026-11-20",at:"2026-11-20T09:00:00Z",l:"G-C",n:{changes:14}},{d:"2026-11-22",at:"2026-11-22T09:00:00Z",l:"G-C",n:{changes:19}},
  {d:"2026-11-21",at:"2026-11-21T09:00:00Z",l:"G-C",n:{changes:17}},{d:"2026-11-22",at:"2026-11-22T10:00:00Z",l:"C-D",n:{changes:11}}];
eq("19. a pair's scores in time order", D.drSeries(sc,"G-C").map(e=>e.n.changes),[14,17,19]);
eq("20. best per pair; a pair never tried is 0", [D.drBest(sc,"G-C"),D.drBest(sc,"C-D"),D.drBest(sc,"D-Em")],[19,11,0]);
eq("21. first score, new best, level, below", [D.drVerdict(sc,"D-Em",9),D.drVerdict(sc,"G-C",22),D.drVerdict(sc,"G-C",19),D.drVerdict(sc,"G-C",15)],["first","best","same","below"]);
eq("22. pair names read G ↔ C", D.drPairName("G-Em"),"G ↔ Em");

console.log(fails?fails+" failed":"all 24 pass"); process.exit(fails?1:0);
