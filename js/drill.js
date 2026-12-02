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
  phase:"ready", /* ready, listen (by ear: waiting for the first strum), countin, run, done */
  count:0, startAt:0, endAt:0, h:null, cin:[], fromRoutine:false, result:null,
  cov:0, seen:0, pd:0,
  /* F12, counting by ear (beta): the player's choice (lg_drill_ear, on unless they chose
     tapping), this run's mode, the microphone, the counter and what it last heard */
  ear:LS.get("lg_drill_ear",true)!==false, byEar:false, lis:null, ctr:null, heard:-1, lastHeard:0, lvl:-90, listenAt:0};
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

/* F12: Start. By ear, the minute starts on the first strum the app hears (or after 4
   count-in clicks when the routine starts the drill by itself, opts.countIn), and the
   changes are counted by ear. By tap (the player's choice, or no microphone), 4 count-in
   clicks start the minute and the player taps once for each change. */
async function drStart(opts){
  opts=opts||{};
  if(dr.phase==="countin"||dr.phase==="run"||dr.phase==="listen") return;
  if(typeof seqStop==="function") seqStop();
  ensureAudio();
  if(dr.starting) return; /* a second press while the microphone starts */
  dr.byEar=false; dr.starting=true; dr.wantStop=false;
  try{
  if(dr.ear && typeof LGHear!=="undefined" && typeof LGMic!=="undefined"){
    const ok=opts.auto?LGMic.state()==="ready":await LGMic.ask({title:"Let the drill hear your changes",text:"The drill listens to your strums and counts each change between the two chords, so both hands stay on the guitar."});
    if(ok && await drListen()) dr.byEar=true;
    else {
      dr.starting=false;
      /* no microphone: nothing starts by itself. The player chooses: try again, or count by tapping */
      if(opts.auto){ if(dr.fromRoutine && typeof rtShow==="function") rtShow(); return; }
      dr.micFail=true; renderDrill(); return;
    }
  }
  } finally { dr.starting=false; }
  dr.micFail=false;
  if(dr.wantStop||(dr.phase!=="ready"&&dr.phase!=="done")||!document.getElementById("t-drill").classList.contains("active")){ drStopListening(); return; } /* left while the microphone was starting */
  if(typeof notePractised==="function") notePractised();
  dr.count=0; dr.result=null; LS.set(DR_PAIR_KEY,dr.pair);
  if(dr.byEar && !opts.countIn){ dr.phase="listen"; dr.listenAt=Date.now(); dr.lastStrum=null; dr.listenT=dr.lis&&dr.lis.ear?drNowT():0; renderDrill(); drListenTick(); return; }
  dr.phase="countin";
  /* 4 count-in clicks a second apart, on the audio clock, then the minute starts on the 5th */
  const t0=ctx.currentTime+0.12, beat=1;
  for(let i=0;i<4;i++){ try{ LGClock.click(t0+i*beat, i===0?"accent":"beat", master); }catch(_){} }
  dr.cin=[0,1,2,3].map(i=>setTimeout(()=>{ if(dr.phase!=="countin") return; const b=$dr("drBig"); if(b) b.textContent=String(4-i); },120+i*1000));
  dr.cin.push(setTimeout(drGo,120+4*1000));
  renderDrill();
  const b=$dr("drBig"); if(b) b.textContent="4";
}
function drGo(){
  if(dr.phase!=="countin"&&dr.phase!=="listen") return;
  dr.base=dr.ctr?dr.ctr.count:0;   /* by ear: changes before the minute (count-in) do not count */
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
  if(dr.phase!=="run"||dr.byEar) return;
  if(Date.now()>=dr.endAt){ drFinish(); return; } /* a tap after the minute is not counted */
  dr.count=Math.min(DR_MAX_CHANGES,dr.count+1);
  const n=$dr("drCount"); if(n) n.textContent=dr.count;
}
function drClearTimers(){ dr.cin.forEach(clearTimeout); dr.cin=[]; if(dr.h){ clearInterval(dr.h); dr.h=null; } if(dr.lh){ clearInterval(dr.lh); dr.lh=null; } }

/* ---------- F12: counting by ear ---------- */
function drChordsOfPair(){ return dr.pair.split("-"); }
async function drListen(){
  drStopListening();
  const names=drChordsOfPair(), shapes=names.map(n=>typeof chordShape==="function"?chordShape(n):null);
  if(shapes.some(s=>!s||!s.frets)) return false;
  dr.ctr=LGHear.changeCounter({templates:shapes.map(s=>LGHear.template(s.frets))});
  dr.heard=-1; dr.lastHeard=0; dr.lvl=-90;
  try{
    dr.lis=await LGHear.listen(drFrame,{onEnd:()=>{ dr.lis=null;
      if(dr.phase==="listen"||dr.phase==="run"||dr.phase==="countin"){ drCancel(); if(dr.fromRoutine && drInRoutine() && typeof rtShow==="function") rtShow(); } }});
    return true;
  }catch(e){ dr.lis=null; if(window.LGOps&&LGOps.logError) try{LGOps.logError("drill: microphone",e)}catch(_){} return false; }
}
function drNowT(){ try{ return ctx.currentTime; }catch(_){ return 0; } }
function drStopListening(){ if(dr.lis){ try{ dr.lis.stop(); }catch(_){} dr.lis=null; } }
function drFrame(f){
  dr.lvl=f.level;
  if(!dr.ctr) return;
  /* the counter keeps listening through the count-in, so it knows the first chord;
     changes count only while the minute runs */
  const ev=dr.ctr.feed(f);
  ev.forEach(e=>{
    if(e.type==="strum"){ dr.lastStrum=f.t; return; }
    if(e.type!=="chord") return;
    dr.heard=e.which; dr.lastHeard=Date.now();
  });
  /* 10: the chord still heard clearly keeps the "not hearing you" hint away */
  if(dr.ctr.lastClear===f.t) dr.lastHeard=Date.now();
  /* the minute starts on a strum heard after Start (not a chord still ringing from before),
     once the app knows which chord it is */
  if(dr.phase==="listen" && dr.ctr.current>=0 && dr.lastStrum!=null && dr.lastStrum>=dr.listenT
     && dr.ctr.lastClear>=dr.lastStrum+0.12 && dr.ctr.lastClear-dr.lastStrum<=0.8 && f.t===dr.ctr.lastClear){ drGo(); dr.heard=dr.ctr.current; }
  if(dr.phase==="run" && Date.now()<dr.endAt){
    const n=dr.ctr.count;
    const k=Math.max(0,Math.min(DR_MAX_CHANGES,n-(dr.base||0)));
    if(k!==dr.count){ dr.count=k; const c=$dr("drCount"); if(c) c.textContent=k; }
  }
  drShowHeard();
}
/* The listening display: the two chords, the one heard lit, and the sound level. */
function drShowHeard(){
  const names=drChordsOfPair();
  names.forEach((n,i)=>{ const el=$dr("drHeard"+i); if(el) el.classList.toggle("on",dr.heard===i); });
  const m=$dr("drLevel"); if(m) m.style.width=Math.max(0,Math.min(100,(dr.lvl+66)*2))+"%";
  const h=$dr("drHint"); if(!h) return;
  const quietFor=(Date.now()-(dr.lastHeard||dr.startAt||dr.listenAt))/1000;
  let t=dr.phase==="listen"?(quietFor>15?"I can't hear your guitar yet. Put the phone close to the guitar, or count by tapping instead.":"Listening. Strum "+names[0]+" or "+names[1]+" to start the minute.")
    : dr.heard>=0?"Heard "+names[dr.heard]+". Keep changing.":"Listening...";
  if(dr.phase==="run" && quietFor>8) t="Not hearing the chords clearly. Move the phone closer, or strum all the strings.";
  if(h.textContent!==t) h.textContent=t;
}
function drListenTick(){ if(dr.lh) clearInterval(dr.lh); dr.lh=setInterval(()=>{ if(dr.phase!=="listen"){ clearInterval(dr.lh); dr.lh=null; return; } drShowHeard(); },500); }
function drSetEar(on){
  if(dr.phase==="countin"||dr.phase==="run"||dr.phase==="listen") return;
  dr.ear=!!on; dr.micFail=false; LS.set("lg_drill_ear",dr.ear); renderDrill();
}
/* Stop before the minute is up: no score. The seconds played still count as practice. */
function drCancel(quiet){
  if(dr.starting){ dr.wantStop=true; }
  /* the minute is already up (Stop or leaving the tab just after it ended): it is a score */
  if(dr.phase==="run" && Date.now()>=dr.endAt){ drFinish(); return; }
  const wasRun=dr.phase==="run"; if(wasRun) drCover();
  const played=wasRun?Math.min(DR_SECONDS,Math.round((Date.now()-dr.startAt)/1000)):0;
  const wasListen=dr.phase==="listen";
  drClearTimers(); drStopListening(); dr.phase="ready"; dr.count=0;
  if(played>0) drLogPlayed(played);
  if(wasListen&&!quiet){ renderDrill(); if(typeof toast==="function") toast("Stopped"); return; }
  if(!quiet){ renderDrill(); if(typeof toast==="function") toast(wasRun?"Stopped. No score saved for a part minute":"Stopped"); }
}
function drFinish(){
  if(dr.phase!=="run") return;
  drCover(); drClearTimers();
  /* by ear: dr.count is the count at the end of the minute (changes heard after it are not added) */
  drStopListening();
  const n=dr.count, before=drScores(), verdict=drVerdict(before,dr.pair,n), prevBest=drBest(before,dr.pair);
  dr.phase="done";
  try{ ensureAudio(); if(typeof beep==="function") beep(); }catch(_){}
  /* a full minute is a score, 0 included */
  const saved=msAdd("drill",dr.pair,dr.byEar?{changes:n,seconds:DR_SECONDS,by_ear:true}:{changes:n,seconds:DR_SECONDS},null);
  drLogPlayed(DR_SECONDS);
  dr.result={n, verdict, prevBest, saved:!!saved, byEar:dr.byEar};
  renderDrill();
  /* F12: inside the routine, the result shows for 6 seconds and the routine comes back by itself */
  if(dr.fromRoutine && drInRoutine()) dr.cin.push(setTimeout(()=>{ const sec=document.getElementById("t-drill");
    if(dr.phase==="done" && sec && sec.classList.contains("active") && drInRoutine() && typeof rtShow==="function") rtShow(); },6000));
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
  const [a,b]=dr.pair.split("-"), busy=dr.phase==="countin"||dr.phase==="run"||dr.phase==="listen";
  const earOn=busy?dr.byEar:dr.ear;
  const dia=name=>typeof chordDiagram==="function"?`<div class="f6-dia">${chordDiagram(name)}<b>${name}</b></div>`:`<div class="f6-dia"><b>${name}</b></div>`;
  let main="";
  if(dr.phase==="done" && dr.result){
    const r=dr.result, line=!r.n&&r.verdict!=="best"?"No changes tapped this time. Saved as 0: slow, clean changes count."
      : r.verdict==="first"?"Your first score for this pair. Beat it next time."
      : r.verdict==="best"?`<b class="f6-good">New personal best</b>, up ${r.n-r.prevBest} on ${r.prevBest}.`
      : r.verdict==="same"?`Level with your best of ${r.prevBest}.`:`Your best is ${r.prevBest}. Slow, clean changes get quicker.`;
    main=`<div class="card f6-result" id="drResult"><div class="k">${drPairName(dr.pair)} &middot; today${r.byEar?" &middot; counted by ear":""}</div><div class="f6-big">${r.n}</div><p>changes in a minute &middot; ${line}</p>
      ${r.byEar?`<p class="f6-note">Counted by ear (beta). The next minute starts when you strum again after pressing Go again.</p>`:""}
      <div class="f6-row"><button class="btn" id="drAgain" onclick="drStart()">Go again</button>${dr.fromRoutine&&drInRoutine()?`<button class="btn ghost" id="drBack" onclick="rtShow()">Back to the routine</button>`:""}</div>
      ${dr.fromRoutine&&drInRoutine()?`<p class="f6-note">The routine carries on by itself in a few seconds.</p>`:""}</div>`;
  } else {
    main=`<div class="card f6-run">
      <div class="f6-big" id="drBig" aria-live="off">${dr.phase==="run"?drClockText(drLeft()):dr.phase==="countin"?"":"1:00"}</div>
      ${!busy&&dr.micFail&&dr.ear?`<p class="f6-hint" id="drMicFail">The microphone didn't start, so the app can't count by ear. Press Start to try again, or choose Count by tapping.</p>`:""}
      ${!busy?`<div class="f12-mode" role="group" aria-label="How to count"><button type="button" class="chip ${dr.ear?"on red":""}" id="drEar" aria-pressed="${dr.ear}" onclick="drSetEar(true)">Count by ear <small>beta</small></button><button type="button" class="chip ${dr.ear?"":"on red"}" id="drTapMode" aria-pressed="${!dr.ear}" onclick="drSetEar(false)">Count by tapping</button></div>`:""}
      <p class="f6-hint">${earOn
        ? (dr.phase==="run"?"Change between "+a+" and "+b+". The app counts each change it hears.":dr.phase==="listen"?"Hold "+a+" or "+b+" and strum: your first strum starts the minute.":dr.phase==="countin"?"Get your fingers on "+a+"...":"Press Start, put your hands on the guitar, then strum "+a+" or "+b+". Your first strum starts the minute; the app hears and counts every change.")
        : (dr.phase==="run"?"Change chords, and tap once for every change":dr.phase==="countin"?"Get your fingers on "+a+"...":"Press Start, listen for 4 clicks, then change between "+a+" and "+b+" for one minute.")}</p>
      ${earOn&&busy?`<div class="f12-ear" id="drEarBox"><div class="f12-chords"><span class="f12-ch" id="drHeard0">${a}</span><span class="f12-ch" id="drHeard1">${b}</span></div>
        <div class="f12-meter" aria-hidden="true"><i id="drLevel"></i></div><p class="f12-hint" id="drHint" aria-live="polite">Listening...</p>
        <div class="f12-count">changes heard <b id="drCount">${dr.count}</b></div></div>`
      :`<button class="f6-tap" id="drTap" type="button" ${dr.phase==="run"?"":"disabled"} aria-label="Tap once for each change">Tap each change<span id="drCount">${dr.count}</span></button>`}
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
    if(!on && (dr.phase==="countin"||dr.phase==="run"||dr.phase==="listen"||dr.starting)) drCancel(true);
    if(!on && was){ dr.fromRoutine=false; if(dr.phase==="done"){ dr.phase="ready"; dr.result=null; } renderDrill(); }
    was=on;
  }).observe(sec,{attributes:true,attributeFilter:["class"]});
})();
/* A minute that ran out while the page was hidden is finished when it comes back. */
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible") drTick(); });

renderDrill();
