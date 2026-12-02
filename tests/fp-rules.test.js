/* FP rules: what "Practise this" opens for every lesson card, and which stage sheet a lesson
   belongs to. Run: node tests/fp-rules.test.js
   The cards are tests/fp-cards-fixture.json, copied from Baserow table 876 on 2 Dec 2026. */
global.window={addEventListener(){}}; global.document={addEventListener(){},getElementById(){return null;}};
global.localStorage={getItem(){return null;},setItem(){},removeItem(){}};
global.LS={get:(k,d)=>d,set(){}};
const D=require("../js/drill.js"), F=require("../js/fp.js");
const cards=require("./fp-cards-fixture.json");
let fails=0;
function eq(name,got,want){
  const ok=JSON.stringify(got)===JSON.stringify(want);
  if(!ok) fails++;
  console.log((ok?"pass ":"FAIL ")+name+(ok?"":"  got "+JSON.stringify(got)+" want "+JSON.stringify(want)));
}
const SHAPES=["G","C","D","Em","Am","E","A","Dm","F"];   /* open shapes the chord library draws; no power chords */
const env={pairs:D.DR_PAIRS||["G-C","G-D","C-D","G-Em","C-Em","D-Em"],
  patterns:[{id:"Basic",name:"The Basic"},{id:"Folk",name:"The Folk Roll"}],
  songs:[{title:"Knockin' on Heaven's Door"}],
  hasShape:n=>SHAPES.indexOf(n)>=0};
const act=(o)=>{ const a=F.fpAction(Object.assign({printable_path:null},o),env); return a?[a.kind,typeof a.arg==="object"?a.arg.title:a.arg]:null; };

/* ---- each tool ---- */
eq("1. tuner", act({practice_tool:"tuner"}), ["tuner",undefined]);
eq("2. metronome at the card's tempo", act({practice_tool:"metronome",practice_bpm:55}), ["metronome",55]);
eq("3. metronome with no tempo: 60", act({practice_tool:"metronome"}), ["metronome",60]);
eq("4. a tempo outside 40 to 200 is not trusted: 60", act({practice_tool:"metronome",practice_bpm:400}), ["metronome",60]);
eq("5. chords: the library at the first chord it can draw", act({practice_tool:"chords",practice_setting:"C, Am, Em"}), ["chord","C"]);
eq("6. power chords the library cannot draw: the metronome", act({practice_tool:"chords",practice_setting:"E5, A5, D5, B5"}), ["metronome",60]);
eq("7. drill: the first drill pair the lesson names", act({practice_tool:"drill",practice_setting:"D, Em, G, C, Am"}), ["drill","G-C"]);
eq("8. drill with no drill pair (Em, Am): the chord library", act({practice_tool:"drill",practice_setting:"Em, Am"}), ["chord","Em"]);
eq("9. drill on power chords: the metronome", act({practice_tool:"drill",practice_setting:"E5"}), ["metronome",60]);
eq("10. strums with a pattern id", act({practice_tool:"strums",practice_setting:"basic"}), ["strum","Basic"]);
eq("11. strums with no pattern: the Strum tab", act({practice_tool:"strums"}), ["strum",""]);
eq("12. play-along for a song in the app", act({practice_tool:"play-along",practice_setting:"knockin' on heaven's door"}), ["song","Knockin' on Heaven's Door"]);
eq("13. play-along for a song not in the app: the metronome", act({practice_tool:"play-along",practice_setting:"Pretty Woman",practice_bpm:50}), ["metronome",50]);
eq("14. printable with a path", act({practice_tool:"printable",printable_path:"g4-s1/p17.pdf"}), ["print","g4-s1/p17.pdf"]);
eq("15. printable with no path yet: no button", act({practice_tool:"printable"}), null);
eq("16. no tool: no button", act({}), null);
eq("17. an unknown tool: no button", act({practice_tool:"karaoke"}), null);

/* ---- every card in table 876 ---- */
const path=p=>{ const m=String(p||"").match(/^\s*S1\s*p\.?\s*(\d{1,3})(?:\s*(?:-|to)\s*p?(\d{1,3}))?\s*$/i); return m?"g4-s1/p"+m[1]+(m[2]&&m[2]!==m[1]?"-"+m[2]:"")+".pdf":null; };
const kinds={}; let noBtn=0;
cards.forEach(c=>{ const a=F.fpAction(Object.assign({},c,{printable_path:path(c.book_pages)}),env); if(!a) noBtn++; else kinds[a.kind]=(kinds[a.kind]||0)+1; });
console.log("cards:",cards.length,"buttons by kind:",JSON.stringify(kinds),"no button:",noBtn);
eq("18. 71 cards", cards.length, 71);
eq("19. no card is left without a button unless it has no tool", cards.filter(c=>c.practice_tool&&!F.fpAction(Object.assign({},c,{printable_path:path(c.book_pages)}),env)).map(c=>c.order), []);
eq("20. every printable card has book pages", cards.filter(c=>c.practice_tool==="printable"&&!path(c.book_pages)).map(c=>c.order), []);
eq("21. every book pages value makes a storage path", cards.filter(c=>c.book_pages&&!path(c.book_pages)).map(c=>c.order+" "+c.book_pages), []);
eq("22. the GuitarTuna lesson opens the tuner", act(cards.find(c=>c.title.indexOf("GuitarTuna")>=0)), ["tuner",undefined]);
eq("23. scale, arpeggio and Song Skill lessons open the metronome",
  cards.filter(c=>/scale|arpeggio|song skill|complete/i.test(c.title)).filter(c=>(F.fpAction(c,env)||{}).kind!=="metronome").map(c=>c.order+" "+c.title), []);

/* ---- stages ---- */
const st=e=>F.fpStageOf(e);
eq("24. stages by first exercise", ["1c","1","6 to 10","10a","11 to 15","45 to 48","113 to 116","154 to 157","194 to 197","210 to 213","235 to 237","257 to 259","tuning"].map(st), [1,1,1,2,2,3,4,5,6,7,8,8,null]);
eq("25. every card with exercises has a stage", cards.filter(c=>/\d/.test(c.exercises||"")&&!st(c.exercises)).map(c=>c.exercises), []);
eq("26. stage paths", [1,8].map(F.fpStagePath), ["stages/stage-1.pdf","stages/stage-8.pdf"]);

console.log(fails?"\n"+fails+" FAILED":"\nALL PASSED"); process.exit(fails?1:0);
