/* F6: the 1-minute chord-change drill, its scores and their graph.
   Opened from Tools ("Chord drill", the t-drill tab) or from step 2 of the 10-minute
   routine (js/routine.js) with drillOpen(pair, fromRoutine).

   How the minute works: Start plays 4 count-in clicks on F5's clock (js/clock.js),
   then the player changes between the two chords for 60 seconds and taps the big
   button once per change. The minute is timed from the clock (Date.now), so a
   slow phone or a locked screen does not stretch it; taps after the minute are
   not counted. A full minute saves a score; a minute stopped early, or leaving the
   tab, saves no score. Minutes practised are logged with plAdd("drill", ...)
   (js/practice-log.js), except inside the routine, which logs its own time.

   Scores are "measurements" (PRD section 4): kept on this device first ("lg_meas"),
   then sent to the Supabase table public.measurements when the player is signed in
   and on the buyer list (docs/sql/004-f6-measurements.sql), and read back from every
   device. The same store is there for later features (F8 strum timing, F12 chord
   check): msAdd(kind, label, numbers, tempo). Loaded after practice-log.js. */

/* ============ THE DRILL'S RULES (pure: no page, no storage) ============ */
const DR_PAIRS=["G-C","G-D","C-D","G-Em","C-Em","D-Em"];
const DR_SECONDS=60, DR_MAX_CHANGES=400; /* 400 a minute is more than any hand can do: a sanity cap */
function drPairName(p){ return String(p||"").split("-").join(" ↔ "); }
/* scores: [{d, at, l (pair), n:{changes}}] -> the pair's results, oldest first */
function drSeries(scores,pair){
  return (scores||[]).filter(e=>e&&e.l===pair&&e.n&&isFinite(e.n.changes))
    .sort((a,b)=>String(a.at||a.d).localeCompare(String(b.at||b.d)));
}
function drBest(scores,pair){ return drSeries(scores,pair).reduce((m,e)=>Math.max(m,e.n.changes),0); }
/* How a new score compares: "first", "best" (a new personal best), "same" or "below". */
function drVerdict(scoresBefore,pair,n){
  const s=drSeries(scoresBefore,pair); if(!s.length) return "first";
  const best=drBest(scoresBefore,pair); return n>best?"best":n===best?"same":"below";
}
if(typeof module!=="undefined" && module.exports){ module.exports={DR_PAIRS,drSeries,drBest,drVerdict,drPairName}; }

/* ============ MEASUREMENTS: ON THIS DEVICE, THEN THE ACCOUNT ============ */
/* Each entry: {id, d (device's date), k (kind), l (label, e.g. "G-C"), n (numbers),
   t (tempo or null), at (ISO), u (account or null when signed out),
   st (0 waiting to send, 1 sent, 2 refused by the server and kept on this device only)}.
   As with the practice log, an entry made while signed out joins the account of
   the next player who signs in on this device. */
const MS_KEY="lg_meas", MS_KINDS=["drill","strum","tuning","chordcheck","take"];
function msLoad(){ const a=(typeof LS!=="undefined")?LS.get(MS_KEY,[]):[]; return Array.isArray(a)?a:[]; }
function msSave(a){ if(typeof LS!=="undefined") LS.set(MS_KEY,a); }
function msSrvKey(uid){ return "lg_meas_srv:"+uid; }
function msPrune(a){ const old=plAddDays(plToday(),-400); return a.filter(e=>e.d>=old || e.st===0); }
function msAdd(kind,label,numbers,tempo){
  if(MS_KINDS.indexOf(kind)<0 || !numbers || typeof numbers!=="object") return null;
  const t=(tempo>=20&&tempo<=300)?Math.round(tempo):null;
  const e={id:plUuid(), d:plToday(), k:kind, l:String(label||"").slice(0,40), n:numbers, t, at:new Date().toISOString(), u:plSignedIn()?sbUser.id:null, st:0};
  const a=msLoad(); a.push(e); msSave(msPrune(a)); msSync(); return e;
}
/* Signed in: this account's entries from this device and the server, plus entries
   made signed out on this device (they join the account on the next sync).
   Signed out: only entries made signed out, so the next person on a shared phone
   never sees a signed-out player's scores. */
function msView(kind){
  const uid=plSignedIn()?sbUser.id:null, seen={}, out=[];
  msLoad().forEach(e=>{ if(e.u && e.u!==uid) return; if(kind && e.k!==kind) return; seen[e.id]=1; out.push(e); });
  if(uid){ const srv=LS.get(msSrvKey(uid),[]); (Array.isArray(srv)?srv:[]).forEach(e=>{ if(seen[e.id]) return; if(kind && e.k!==kind) return; seen[e.id]=1; out.push(e); }); }
  return out;
}

let msBusy=false, msAgain=false, msRetryTimer=null, msRetryWait=0, msLastPull=0;
function msRow(e){ return {id:e.id, user_id:e.u, day:e.d, kind:e.k, label:e.l, numbers:e.n, tempo:e.t, measured_at:e.at}; }
function msStill(uid){ return plSignedIn() && sbUser.id===uid; }
function msMark(ids,st){ const set={}; ids.forEach(i=>set[i]=1); const a=msLoad(); a.forEach(e=>{ if(set[e.id]) e.st=st; }); msSave(a); }
function msOps(kind,task,x){ try{ if(window.LGOps){ if(kind==="err") LGOps.logError(task,x); else LGOps.logCost(task,"supabase:call",1); } }catch(_){} }
async function msSync(){
  if(!plSignedIn()) return;
  if(msBusy){ msAgain=true; return; }
  msBusy=true; msAgain=false;
  const uid=sbUser.id;
  try{
    const a=msLoad(); let moved=false; a.forEach(e=>{ if(!e.u){ e.u=uid; moved=true; } }); if(moved) msSave(a);
    const waiting=msLoad().filter(e=>e.u===uid && e.st===0);
    for(let i=0;i<waiting.length;i+=50){
      if(!msStill(uid)) return;
      const batch=waiting.slice(i,i+50);
      msOps("cost","measurements: send");
      const {error}=await sb.from("measurements").upsert(batch.map(msRow),{onConflict:"id",ignoreDuplicates:true});
      if(!error){ msMark(batch.map(e=>e.id),1); continue; }
      if(PL_PERMANENT.indexOf(String(error.code))<0) throw error;
      for(const e of batch){ /* find the row the server refuses; keep it on this device only */
        if(!msStill(uid)) return;
        const r=await sb.from("measurements").upsert([msRow(e)],{onConflict:"id",ignoreDuplicates:true});
        if(!r.error) msMark([e.id],1);
        else if(PL_PERMANENT.indexOf(String(r.error.code))>=0){ msMark([e.id],2); msOps("err","measurements: refused",r.error); }
        else throw r.error;
      }
    }
    if(!msStill(uid)) return;
    const from=plAddDays(plToday(),-400), rows=[];
    for(let off=0; off<20000; off+=1000){
      if(!msStill(uid)) return;
      msOps("cost","measurements: read");
      const {data,error}=await sb.from("measurements").select("id,day,kind,label,numbers,tempo,measured_at").gte("day",from).order("day").order("id").range(off,off+999);
      if(error) throw error;
      (data||[]).forEach(x=>rows.push({id:x.id,d:x.day,k:x.kind,l:x.label,n:x.numbers,t:x.tempo,at:x.measured_at}));
      if(!data || data.length<1000) break;
    }
    if(!msStill(uid)) return;
    LS.set(msSrvKey(uid),rows); msLastPull=Date.now();
    msRetryWait=0; if(msRetryTimer){ clearTimeout(msRetryTimer); msRetryTimer=null; }
    renderDrill();
  }catch(e){
    msOps("err","measurements: sync",e);
    if(!msRetryTimer){ msRetryWait=Math.min(msRetryWait?msRetryWait*2:30000,600000); msRetryTimer=setTimeout(()=>{ msRetryTimer=null; msSync(); },msRetryWait); }
  }finally{
    msBusy=false;
    if(msAgain) msSync();
  }
}
window.addEventListener("online",()=>msSync());
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible" && Date.now()-msLastPull>20000) msSync(); });

/* ============ THE DRILL SCREEN ============ */
const DR_PAIR_KEY="lg_drill_pair";
const dr={pair:DR_PAIRS.indexOf(LS.get(DR_PAIR_KEY,""))>=0?LS.get(DR_PAIR_KEY,""):"G-C",
  phase:"ready", /* ready, countin, run, done */
  count:0, startAt:0, endAt:0, h:null, cin:[], fromRoutine:false, result:null,
  cov:0, seen:0, pd:0};
const $dr=id=>document.getElementById(id);

function drScores(){ return msView("drill"); }
function drLeft(){ return dr.phase==="run" ? Math.max(0,Math.ceil((dr.endAt-Date.now())/1000)) : DR_SECONDS; }
function drClockText(s){ return Math.floor(s/60)+":"+String(s%60).padStart(2,"0"); }
function drInRoutine(){ return typeof rtRunning==="function" && rtRunning(); }
/* Seconds of the minute that the routine was also counting (and so already logs):
   sampled every tick, so a routine that ends or pauses part-way through the minute
   leaves the rest to the drill, and no second goes into the practice log twice. */
function drCover(){
  if(dr.phase!=="run") return; const now=Math.min(Date.now(),dr.endAt);
  if(now>dr.seen){ if(drInRoutine()) dr.cov+=now-dr.seen; dr.seen=now; }
}
/* Logs the drill's own practice time: the seconds played minus those the routine counted. */
function drLogPlayed(played){
  const own=Math.max(0,Math.round(played-dr.cov/1000));
  if(own>0 && typeof plAdd==="function") plAdd("drill",own,null);
}

/* Opens the drill. pair: one of DR_PAIRS (optional). fromRoutine: show the way back. */
function drillOpen(pair,fromRoutine){
  if(dr.phase==="countin"||dr.phase==="run") drCancel(true);
  if(DR_PAIRS.indexOf(pair)>=0) dr.pair=pair;
  dr.fromRoutine=!!fromRoutine; dr.phase="ready"; dr.result=null;
  switchTab("drill"); renderDrill();
}
function drPick(p){
  if(dr.phase==="countin"||dr.phase==="run"||DR_PAIRS.indexOf(p)<0) return;
  dr.pair=p; LS.set(DR_PAIR_KEY,p); dr.phase="ready"; dr.result=null; renderDrill();
}

function drStart(){
  if(dr.phase==="countin"||dr.phase==="run") return;
  if(typeof seqStop==="function") seqStop();
  if(typeof notePractised==="function") notePractised();
  ensureAudio();
  dr.phase="countin"; dr.count=0; dr.result=null; LS.set(DR_PAIR_KEY,dr.pair);
  /* 4 count-in clicks a second apart, on the audio clock, then the minute starts on the 5th */
  const t0=ctx.currentTime+0.12, beat=1;
  for(let i=0;i<4;i++){ try{ LGClock.click(t0+i*beat, i===0?"accent":"beat", master); }catch(_){} }
  dr.cin=[0,1,2,3].map(i=>setTimeout(()=>{ if(dr.phase!=="countin") return; const b=$dr("drBig"); if(b) b.textContent=String(4-i); },120+i*1000));
  dr.cin.push(setTimeout(drGo,120+4*1000));
  renderDrill();
  const b=$dr("drBig"); if(b) b.textContent="4";
}
function drGo(){
  if(dr.phase!=="countin") return;
  dr.phase="run"; dr.startAt=Date.now(); dr.endAt=dr.startAt+DR_SECONDS*1000; dr.cov=0; dr.seen=dr.startAt;
  try{ ensureAudio(); LGClock.click(ctx.currentTime+0.02,"accent",master); }catch(_){}
  renderDrill();
  dr.h=setInterval(drTick,200);
}
function drTick(){
  if(dr.phase!=="run") return; drCover();
  if(Date.now()>=dr.endAt){ drFinish(); return; }
  const c=$dr("drBig"); if(c) c.textContent=drClockText(drLeft());
}
/* A change is counted on the finger going down (no wait for it to lift), or on the
   button's click when no finger went down just before it: keyboard (Enter, Space),
   screen readers and switch controls activate the button with a click only. */
function drTap(e){
  if(e && e.type==="pointerdown"){ e.preventDefault(); dr.pd=Date.now(); }
  else if(e && e.type==="click"){ e.preventDefault(); if(dr.pd && Date.now()-dr.pd<1000){ dr.pd=0; return; } }
  if(dr.phase!=="run") return;
  if(Date.now()>=dr.endAt){ drFinish(); return; } /* a tap after the minute is not counted */
  dr.count=Math.min(DR_MAX_CHANGES,dr.count+1);
  const n=$dr("drCount"); if(n) n.textContent=dr.count;
}
function drClearTimers(){ dr.cin.forEach(clearTimeout); dr.cin=[]; if(dr.h){ clearInterval(dr.h); dr.h=null; } }
/* Stop before the minute is up: no score. The seconds played still count as practice. */
function drCancel(quiet){
  /* the minute is already up (Stop or leaving the tab just after it ended): it is a score */
  if(dr.phase==="run" && Date.now()>=dr.endAt){ drFinish(); return; }
  const wasRun=dr.phase==="run"; if(wasRun) drCover();
  const played=wasRun?Math.min(DR_SECONDS,Math.round((Date.now()-dr.startAt)/1000)):0;
  drClearTimers(); dr.phase="ready"; dr.count=0;
  if(played>0) drLogPlayed(played);
  if(!quiet){ renderDrill(); if(typeof toast==="function") toast(wasRun?"Stopped. No score saved for a part minute":"Stopped"); }
}
function drFinish(){
  if(dr.phase!=="run") return;
  drCover(); drClearTimers();
  const n=dr.count, before=drScores(), verdict=drVerdict(before,dr.pair,n), prevBest=drBest(before,dr.pair);
  dr.phase="done";
  try{ ensureAudio(); if(typeof beep==="function") beep(); }catch(_){}
  /* a full minute is a score, 0 included */
  const saved=msAdd("drill",dr.pair,{changes:n,seconds:DR_SECONDS},null);
  drLogPlayed(DR_SECONDS);
  dr.result={n, verdict, prevBest, saved:!!saved};
  renderDrill();
}

/* Changes a minute over time for one pair: the last 12 scores, oldest on the left. */
function drGraph(series){
  const pts=series.slice(-12), W=300, H=150, x0=28, x1=W-12, yTop=16, yBase=116;
  if(!pts.length) return `<p class="f6-empty">No scores for this pair yet. Your first full minute starts the graph.</p>`;
  const best=Math.max(...series.map(p=>p.n.changes)), top=Math.max(10,Math.ceil(best/10)*10); /* the best of all scores, not only those shown */
  const X=i=>pts.length===1?(x0+x1)/2:x0+i*(x1-x0)/(pts.length-1), Y=v=>yBase-(v/top)*(yBase-yTop);
  const lbl=d=>{ const p=String(d).split("-"); return p.length===3?Number(p[2])+" "+["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][Number(p[1])-1]:""; };
  let s=`<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Changes a minute, your last ${pts.length} scores for ${drPairName(dr.pair)}">`;
  [0,top/2,top].forEach(v=>{ s+=`<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e3ddd6"/><text x="${x0-6}" y="${Y(v)+3}" font-size="9.5" text-anchor="end" fill="#6b6258">${v}</text>`; });
  s+=`<line x1="${x0}" x2="${x1}" y1="${Y(best)}" y2="${Y(best)}" stroke="#048c0d" stroke-dasharray="3 3" opacity=".6"/>`;
  if(pts.length>1) s+=`<polyline fill="none" stroke="#d30e0f" stroke-width="2.4" stroke-linejoin="round" points="${pts.map((p,i)=>X(i)+","+Y(p.n.changes)).join(" ")}"/>`;
  pts.forEach((p,i)=>{ const last=i===pts.length-1;
    s+=`<circle cx="${X(i)}" cy="${Y(p.n.changes)}" r="${last?5:3.6}" fill="${p.n.changes===best?"#048c0d":"#d30e0f"}"/>`+
       `<text x="${X(i)}" y="${Y(p.n.changes)-8}" font-size="10" font-weight="700" text-anchor="middle" fill="#141414">${p.n.changes}</text>`; });
  s+=`<text x="${X(0)}" y="${yBase+16}" font-size="10" text-anchor="${pts.length>1?"start":"middle"}" fill="#6b6258">${lbl(pts[0].d)}</text>`;
  if(pts.length>1) s+=`<text x="${X(pts.length-1)}" y="${yBase+16}" font-size="10" text-anchor="end" fill="#6b6258">${pts[pts.length-1].d===plToday()?"Today":lbl(pts[pts.length-1].d)}</text>`;
  return s+`</svg>`;
}

function renderDrill(){
  const box=$dr("drillBox"); if(!box) return;
  const scores=drScores(), series=drSeries(scores,dr.pair), best=drBest(scores,dr.pair);
  const [a,b]=dr.pair.split("-"), busy=dr.phase==="countin"||dr.phase==="run";
  const dia=name=>typeof chordDiagram==="function"?`<div class="f6-dia">${chordDiagram(name)}<b>${name}</b></div>`:`<div class="f6-dia"><b>${name}</b></div>`;
  let main="";
  if(dr.phase==="done" && dr.result){
    const r=dr.result, line=!r.n&&r.verdict!=="best"?"No changes tapped this time. Saved as 0: slow, clean changes count."
      : r.verdict==="first"?"Your first score for this pair. Beat it next time."
      : r.verdict==="best"?`<b class="f6-good">New personal best</b>, up ${r.n-r.prevBest} on ${r.prevBest}.`
      : r.verdict==="same"?`Level with your best of ${r.prevBest}.`:`Your best is ${r.prevBest}. Slow, clean changes get quicker.`;
    main=`<div class="card f6-result" id="drResult"><div class="k">${drPairName(dr.pair)} &middot; today</div><div class="f6-big">${r.n}</div><p>changes in a minute &middot; ${line}</p>
      <div class="f6-row"><button class="btn" id="drAgain" onclick="drStart()">Go again</button>${dr.fromRoutine&&drInRoutine()?`<button class="btn ghost" id="drBack" onclick="rtShow()">Back to the routine</button>`:""}</div></div>`;
  } else {
    main=`<div class="card f6-run">
      <div class="f6-big" id="drBig" aria-live="off">${dr.phase==="run"?drClockText(drLeft()):dr.phase==="countin"?"":"1:00"}</div>
      <p class="f6-hint">${dr.phase==="run"?"Change chords, and tap once for every change":dr.phase==="countin"?"Get your fingers on "+a+"...":"Press Start, listen for 4 clicks, then change between "+a+" and "+b+" for one minute."}</p>
      <button class="f6-tap" id="drTap" type="button" ${dr.phase==="run"?"":"disabled"} aria-label="Tap once for each change">Tap each change<span id="drCount">${dr.count}</span></button>
      <div class="f6-row">${busy?`<button class="btn ghost" id="drStop" onclick="drCancel()">Stop</button>`:`<button class="btn blue" id="drStart" onclick="drStart()">Start the minute</button>`}
        ${!busy&&dr.fromRoutine&&drInRoutine()?`<button class="btn ghost" id="drBack" onclick="rtShow()">Back to the routine</button>`:""}</div></div>`;
  }
  box.innerHTML=`
    <div class="f6-pairs" role="group" aria-label="Pick two chords">${DR_PAIRS.map(p=>`<button class="chip ${p===dr.pair?"on red":""}" ${busy?"disabled":""} onclick="drPick('${p}')">${drPairName(p)}</button>`).join("")}</div>
    <div class="f6-pairhead">${dia(a)}<span class="f6-arrow">&harr;</span>${dia(b)}<div class="f6-best"><b>${series.length?best:"&ndash;"}</b><span>your best</span></div></div>
    ${main}
    <div class="card f6-graph"><b>Changes a minute, ${drPairName(dr.pair)}</b>${drGraph(series)}
      ${series.length?`<p class="f6-note">${series.length} score${series.length===1?"":"s"} so far. The green dashed line is your best, ${best}.</p>`:""}</div>
    <div class="card f6-bests"><b>Your bests</b>${DR_PAIRS.map(p=>{ const s=drSeries(scores,p); return `<button class="f6-bestrow ${p===dr.pair?"on":""}" ${busy?"disabled":""} onclick="drPick('${p}')"><span>${drPairName(p)}</span><span>${s.length?`<b>${drBest(scores,p)}</b> &middot; ${s.length} tr${s.length===1?"y":"ies"}`:"not tried yet"}</span></button>`; }).join("")}
      <p class="f6-note">${plSignedIn()?"Your scores are saved to your account and show on every device you sign in on.":"Your scores are saved on this device. Sign in to keep them on every device."}</p></div>`;
  const tap=$dr("drTap");
  if(tap){ tap.addEventListener("pointerdown",drTap); tap.addEventListener("click",drTap); }
}

/* Leaving the drill's tab while the minute runs stops it (no score). Coming back to
   it after a result starts fresh (the score stays in the graph and the bests). */
(function(){
  const sec=document.getElementById("t-drill"); if(!sec || typeof MutationObserver==="undefined") return;
  let was=sec.classList.contains("active");
  new MutationObserver(()=>{
    const on=sec.classList.contains("active");
    if(!on && (dr.phase==="countin"||dr.phase==="run")) drCancel(true);
    if(!on && was){ dr.fromRoutine=false; if(dr.phase==="done"){ dr.phase="ready"; dr.result=null; } renderDrill(); }
    was=on;
  }).observe(sec,{attributes:true,attributeFilter:["class"]});
})();
/* A minute that ran out while the page was hidden is finished when it comes back. */
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible") drTick(); });

renderDrill();
