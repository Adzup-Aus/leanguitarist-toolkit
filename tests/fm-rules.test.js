/* FM rules: the tempo ladder's numbers (docs/001-app-next-version-prd.md, section 5b).
   Start at the target minus 20, never under 40; step 5 on Clean, never past the target unless the
   player chose to go on; the best never goes down. Run: node tests/fm-rules.test.js */
global.window={addEventListener(){}}; global.document={addEventListener(){},getElementById(){return null;}};
global.localStorage={getItem(){return null;},setItem(){},removeItem(){}};
const {LGLadder:L}=require("../js/tempoladder.js");
let fails=0;
function eq(name,got,want){ const ok=JSON.stringify(got)===JSON.stringify(want); if(!ok) fails++; console.log((ok?"pass ":"FAIL ")+name+(ok?"":"  got "+JSON.stringify(got)+" want "+JSON.stringify(want))); }

eq("1. target from the card", L.target({practice_bpm:60}), 60);
eq("2. a text tempo from the card", L.target({practice_bpm:"72"}), 72);
eq("3. no tempo: no ladder", L.target({practice_bpm:null}), null);
eq("4. blank tempo: no ladder", L.target({practice_bpm:""}), null);
eq("5. tempo under 40: no ladder", L.target({practice_bpm:30}), null);
eq("6. tempo over 200: no ladder", L.target({practice_bpm:250}), null);
eq("7. start at 60 is 40", L.startBpm(60), 40);
eq("8. start at 100 is 80", L.startBpm(100), 80);
eq("9. start never under 40 (target 50)", L.startBpm(50), 40);
eq("10. start for target 40 is 40", L.startBpm(40), 40);
/* the done-means ladder: 40 to 60 with Clean, Not yet and Clean */
let bpm=40, best=null; const seen=[bpm];
const clean=()=>{ best=L.better(best,bpm); bpm=L.nextBpm(bpm,60,false); seen.push(bpm); };
clean(); /* Not yet: stay */ seen.push(bpm); clean(); clean(); clean();
eq("11. ladder 40 to 60: Clean, Not yet, Clean, Clean, Clean", seen, [40,45,45,50,55,60]);
eq("12. best after that ladder", best, 55);
best=L.better(best,60);
eq("13. clean at the target: best 60", best, 60);
eq("14. never past the target unless chosen", L.nextBpm(60,60,false), 60);
eq("15. a step that would pass the target stops at it (58, target 60)", L.nextBpm(58,60,false), 60);
eq("16. going on past the target: up 5", L.nextBpm(60,60,true), 65);
eq("17. going on stops at 200", L.nextBpm(198,60,true), 200);
eq("18. the best never goes down", L.better(60,45), 60);
eq("19. a first best", L.better(null,40), 40);
process.exitCode=fails?1:0;
console.log(fails?fails+" failed":"all FM rules pass");
