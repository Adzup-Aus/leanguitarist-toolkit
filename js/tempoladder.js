/* FM: the tempo ladder (docs/001-app-next-version-prd.md, sections 5 and 5b).
   On the lesson screen, a lesson with a target tempo (lessons.practice_bpm, the teacher's tempo from
   the lesson card) gets a "Tempo ladder" card with one row per exercise. "Tempo ladder" opens the
   metronome (F5) at the target minus 20 beats a minute, never under 40, with a ladder strip on top:
   after each run the player taps "Clean" (up 5, never past the target unless they choose to go on)
   or "Not yet" (stay). The best clean tempo per exercise is saved in public.exercise_progress
   (best_bpm, best_at; FE's table) and shows beside the exercise ("best 52 of 60"). It never goes
   down unless the player resets it. Reaching the target offers to tick the exercise (FE).
   Minutes count in the practice log through the metronome itself (plAdd on stop).
   Members only, like the lesson. Self-judged for now. Loaded after exercises.js and metronome.js. */

const LGLadder=(()=>{
  const STEP=5, BELOW=20, MIN=40, MAX=200;

  /* ---------- the rules (section 5b) ---------- */
  function target(l){ const b=Number(l&&l.practice_bpm); return Number.isFinite(b)&&b>=MIN&&b<=MAX?Math.round(b):null; }
  function startBpm(t){ return Math.max(MIN, t-BELOW); }
  /* the next tempo after a clean run: up 5, stopping at the target unless the player chose to go past it */
  function nextBpm(bpm,t,past){ return past?Math.min(MAX,bpm+STEP):Math.min(t,bpm+STEP); }
  /* the best never goes down: only a reset clears it */
  function better(best,bpm){ return best==null?bpm:Math.max(best,bpm); }

  /* ---------- the player's best tempos, per player (same pattern as js/exercises.js) ---------- */
  let rows={}, rowsFor="", loading=null, loadingFor="", lastLoad=0, lastLoadFor="";
  const saving={}, changed={}, readGen={}, failed={};
  function signedIn(){ return !!(typeof sb!=="undefined" && sb && typeof sbUser!=="undefined" && sbUser && typeof accessOk!=="undefined" && accessOk); }
  function uid(){ return signedIn()?sbUser.id:""; }
  function err(task,e){ try{ if(window.LGOps) LGOps.logError(task,e); }catch(_){} }
  function cost(task){ try{ if(window.LGOps) LGOps.logCost(task,"supabase:call",1); }catch(_){} }
  function missingTable(e){ const c=String((e&&e.code)||""); return c==="42P01"||c==="PGRST205"||c==="PGRST202"||/does not exist|schema cache/i.test(String((e&&e.message)||"")); }
  function offline(e){ return /Failed to fetch|NetworkError|Load failed/i.test(String((e&&e.message)||e)); }
  const key=(lesson,ex)=>Number(lesson)+":"+ex;
  function lessonOf(id){ return typeof LGLessons!=="undefined"?LGLessons.byId(Number(id)):null; }
  function exercisesOf(l){ return typeof LGExercises!=="undefined"&&l?LGExercises.expand(l.exercises):[]; }
  /* the ladder shows for a player who can open the lesson, on a lesson with a target and exercises */
  function open(l){ return !!l && signedIn() && typeof LGLessons!=="undefined" && LGLessons.canPlay(l) && target(l)!=null && exercisesOf(l).length>0; }

  function storeKey(u){ return "lg_ladder:"+u; }
  function readRows(){
    const u=uid(); if(rowsFor===u) return;
    rowsFor=u; rows={};
    if(u){ try{ const r=JSON.parse(localStorage.getItem(storeKey(u))); if(r&&typeof r==="object") rows=r; }catch(_){} }
  }
  function keep(){ const u=uid(); if(!u) return; try{ localStorage.setItem(storeKey(u),JSON.stringify(rows)); }catch(_){} }
  function best(lesson,ex){ readRows(); const r=rows[key(lesson,ex)]; return r&&r.best!=null?Number(r.best):null; }

  function load(force){
    readRows();
    if(!signedIn()) return Promise.resolve(rows);
    const u=uid();
    if(loading && loadingFor===u) return loading;
    if(!force && lastLoadFor===u && Date.now()-lastLoad<15000) return Promise.resolve(rows);
    const started=Date.now(), gen=(readGen[u]=(readGen[u]||0)+1);
    const run=(async()=>{
      cost("ladder: read best tempos");
      try{
        const {data,error}=await sb.from("exercise_progress").select("lesson_id,exercise,best_bpm");
        if(error) throw error;
        if(uid()!==u || readGen[u]!==gen) return rows;
        lastLoad=Date.now(); lastLoadFor=u;
        const got={};
        (data||[]).forEach(r=>{ if(r.best_bpm!=null) got[key(r.lesson_id,r.exercise)]={best:Number(r.best_bpm)}; });
        /* this device's own change wins when it is not saved yet, or was made after this read started */
        Object.keys(rows).forEach(k=>{ if(rows[k]&&(rows[k].dirty||(changed[u+"|"+k]||0)>=started)) got[k]=rows[k]; });
        rows=got; keep();
        flush();
      }catch(e){ if(!missingTable(e)) err("ladder: read best tempos",e); }
      return rows;
    })();
    loading=run; loadingFor=u;
    run.finally(()=>{ if(loading===run){ loading=null; loadingFor=""; } if(uid()===u) redraw(); });
    return run;
  }
  function flush(){ if(!signedIn()) return; readRows(); Object.keys(rows).forEach(k=>{ if(rows[k]&&rows[k].dirty){ const [l,...x]=k.split(":"); save(Number(l),x.join(":")); } }); }

  function save(lesson,ex){
    if(!signedIn()) return Promise.resolve(false);
    const u=uid(), q=u+"|"+key(lesson,ex);
    const run=(saving[q]||Promise.resolve()).then(()=>doSave(lesson,ex,u),()=>doSave(lesson,ex,u));
    saving[q]=run.catch(()=>false);
    return run;
  }
  async function doSave(lesson,ex,u){
    if(!signedIn() || uid()!==u) return false;
    const k=key(lesson,ex), mine=rows[k]; if(!mine||!mine.dirty) return true;
    const snap=Object.assign({},mine);
    const L=Number(lesson), X=String(ex), when=()=>new Date().toISOString();
    try{
      /* 1. a reset waiting to be sent goes first, so a clean run made after it (even offline) lands on top */
      if(snap.reset){
        cost("ladder: reset best tempo");
        const {error}=await sb.from("exercise_progress").update({best_bpm:null, best_at:null, updated_at:when()}).eq("user_id",u).eq("lesson_id",L).eq("exercise",X);
        if(error) throw error;
        if(uid()!==u) return false;
      }
      /* 2. the best, raised only: one conditional update in the database, so two devices saving at once
         can never lower it (the row is made first if missing, without touching an existing row).
         Only the ladder's own columns: the exercise tick (done_at) is left as it is. */
      let stored=null;
      if(snap.best!=null){
        const val=Number(snap.best), t=when();
        cost("ladder: save best tempo");
        let r=await sb.from("exercise_progress").upsert({user_id:u, lesson_id:L, exercise:X, best_bpm:val, best_at:t, updated_at:t},{onConflict:"user_id,lesson_id,exercise", ignoreDuplicates:true});
        if(r.error) throw r.error;
        r=await sb.from("exercise_progress").update({best_bpm:val, best_at:t, updated_at:t}).eq("user_id",u).eq("lesson_id",L).eq("exercise",X).or("best_bpm.is.null,best_bpm.lt."+val);
        if(r.error) throw r.error;
        r=await sb.from("exercise_progress").select("best_bpm").eq("lesson_id",L).eq("exercise",X).maybeSingle();
        if(r.error) throw r.error;
        stored=r.data&&r.data.best_bpm!=null?Number(r.data.best_bpm):val;
      }
      if(uid()!==u){ settleFor(u,k,snap,stored); return false; }
      changed[u+"|"+k]=Date.now();
      delete failed[u+"|"+k];
      const now=rows[k]||{};
      if(now.best===snap.best && now.reset===snap.reset){ if(stored==null) delete rows[k]; else rows[k]={best:stored}; }
      else{ if(snap.reset && now.reset===snap.reset) delete now.reset; /* that reset is sent: only the newer change is left */ setTimeout(()=>save(lesson,ex),0); }
      keep(); redraw();
      return true;
    }catch(e){
      if(uid()!==u) return false;
      if(String((e&&e.code)||"")==="42501"){ delete rows[k]; keep(); lastLoad=0; load(true); return false; }
      if(!missingTable(e)){ if(!offline(e)) err("ladder: save best tempo",e); failed[u+"|"+k]=true; redraw(); }
      return false;
    }
  }
  function settleFor(u,k,snap,stored){
    try{
      const all=JSON.parse(localStorage.getItem(storeKey(u))); if(!all||typeof all!=="object") return;
      const r=all[k]; if(!r||!r.dirty||r.best!==snap.best||r.reset!==snap.reset) return;
      if(stored==null) delete all[k]; else all[k]={best:stored};
      localStorage.setItem(storeKey(u),JSON.stringify(all));
    }catch(_){}
  }
  /* A reset not yet sent is kept with the change after it (a reset id), so it survives a reload and an
     offline Clean, and is sent before the new best. */
  function setBest(lesson,ex,val,reset){
    readRows();
    const k=key(lesson,ex), prev=rows[k];
    const pending=reset?Date.now():(prev&&prev.dirty&&prev.reset)||undefined;
    rows[k]={best:val, dirty:true}; if(pending) rows[k].reset=pending;
    changed[uid()+"|"+k]=Date.now();
    keep(); save(lesson,ex);
  }
  function anyFailed(){ const u=uid(); if(!u) return false; readRows(); return Object.keys(failed).some(q=>q.startsWith(u+"|") && rows[q.slice(u.length+1)] && rows[q.slice(u.length+1)].dirty); }

  /* ---------- the card on the lesson screen ---------- */
  function bestText(b,t){ return b==null?"not started":"best "+b+" of "+t; }
  function cardHtml(l){
    const t=target(l);
    return '<div class="fm-head"><b>Tempo ladder</b><span>Target '+t+' beats a minute</span></div>'+
      '<p class="fm-note">Start slow at '+startBpm(t)+' and climb 5 at a time to '+t+'. After each run, tap Clean or Not yet.</p>'+
      '<div class="fm-list">'+exercisesOf(l).map(x=>{
        const b=best(l.id,x);
        return '<div class="fm-row"><span class="fm-ex">Exercise '+esc(x)+'</span>'+
          '<span class="fm-best'+(b!=null&&b>=t?' fm-hit':'')+'" data-x="'+esc(x)+'">'+bestText(b,t)+'</span>'+
          '<button class="btn ghost fm-go" type="button" data-l="'+Number(l.id)+'" data-x="'+esc(x)+'" onclick="fmOpen(this.dataset.l,this.dataset.x)">Tempo ladder</button></div>';
      }).join("")+'</div>'+
      '<p class="fe-note fe-fail" id="fmFail"'+(anyFailed()?'':' style="display:none"')+'>Best tempo not saved to your account yet. It will save when you\'re back online.</p>';
  }
  function section(l){
    if(!open(l)) return "";
    load(true);
    return '<div class="card fm-card" id="fmBox" data-l="'+Number(l.id)+'">'+cardHtml(l)+'</div>';
  }
  function drawCard(){
    const b=document.getElementById("fmBox"); if(!b) return;
    const l=lessonOf(b.dataset.l);
    if(!open(l)){ b.remove(); return; }
    const f=document.activeElement, fx=f&&b.contains(f)&&f.dataset?f.dataset.x:null;
    b.innerHTML=cardHtml(l);
    if(fx!=null){ const n=[...b.querySelectorAll(".fm-go")].find(x=>x.dataset.x===fx); if(n) n.focus(); }
  }
  function redraw(){ drawCard(); drawStrip(); }

  /* ---------- the ladder strip inside the metronome ---------- */
  let cur=null;   /* {lesson, ex, t, bpm, past, msg, resetArm} while a ladder is open */
  const $=id=>document.getElementById(id);
  /* the metronome's own tempo: the ladder always follows it, so +, -, the slider and Tap tempo can never
     put the ladder and the click out of step, and Clean credits the tempo actually played */
  function live(){ const b=window.LGMetronome&&LGMetronome.state?Number(LGMetronome.state.bpm):NaN; return Number.isFinite(b)?b:(cur?cur.bpm:MIN); }
  function syncLive(){
    if(!cur) return;
    const b=live(); if(b===cur.bpm) return;
    cur.bpm=b; if(b>cur.t) cur.past=true;   /* set above the target by hand: the player chose to go on */
    cur.resetArm=false; cur.msg="Tempo set to "+b+" by hand. Play it through, then tap Clean or Not yet.";
    drawStrip();
  }
  let watching=false;
  function watchTempo(){
    if(watching) return; const el=$("mBpm"); if(!el || typeof MutationObserver==="undefined") return;
    watching=true; new MutationObserver(syncLive).observe(el,{childList:true,characterData:true,subtree:true});
  }
  function setTempo(n){
    const s=$("mSlider"); if(!s) return;
    s.value=n; s.dispatchEvent(new Event("input",{bubbles:true}));   /* the metronome's own tempo control: no jump in the click */
  }
  function stripHtml(){
    const l=lessonOf(cur.lesson), b=best(cur.lesson,cur.ex), t=cur.t;
    const atTop=!cur.past && cur.bpm>=t;
    const done=typeof LGExercises!=="undefined" && LGExercises.isDone(cur.lesson,cur.ex);
    const reached=b!=null && b>=t;
    return '<div class="fm-shead"><b>Tempo ladder &middot; Exercise '+esc(cur.ex)+'</b><span id="fmBest">'+bestText(b,t)+'</span></div>'+
      '<div class="fm-at">Now at <b id="fmBpm">'+cur.bpm+'</b>'+(cur.past?' &middot; past the target':' of '+t)+'</div>'+
      '<p class="fm-msg" id="fmMsg" aria-live="polite">'+esc(cur.msg||"Play the exercise through at this tempo, then tell the app how it went.")+'</p>'+
      '<div class="fm-btns"><button class="btn fm-clean" id="fmClean" type="button" onclick="fmClean()">Clean</button>'+
      '<button class="btn ghost fm-not" id="fmNot" type="button" onclick="fmNotYet()">Not yet</button></div>'+
      (reached&&!done&&l?'<button class="btn fm-tick" id="fmTick" type="button" onclick="fmTick()">Tick exercise '+esc(cur.ex)+' as done</button>':"")+
      (reached&&done?'<p class="fm-msg fm-done">Exercise '+esc(cur.ex)+' is ticked.</p>':"")+
      (atTop&&reached?'<button class="silink fm-past" id="fmPast" type="button" onclick="fmPast()">Keep going past '+t+'</button>':"")+
      (b!=null?'<button class="silink fm-reset" id="fmReset" type="button" onclick="fmReset()">'+(cur.resetArm?"Tap again to clear the best tempo":"Reset best tempo")+'</button>':"");
  }
  function drawStrip(){
    const s=$("fmStrip"); if(!s||!cur) return;
    const f=document.activeElement, fid=f&&s.contains(f)?f.id:null;
    s.innerHTML=stripHtml();
    if(fid&&$(fid)) $(fid).focus({preventScroll:true});
  }
  function openLadder(lesson,ex){
    const l=lessonOf(lesson); ex=String(ex);
    if(!open(l) || !exercisesOf(l).includes(ex) || typeof window.openMetronome!=="function") return;
    const t=target(l);
    cur={lesson:Number(l.id), ex, t, bpm:startBpm(t), past:false, msg:"", resetArm:false};
    window.openMetronome(cur.bpm);
    const sheet=document.querySelector("#metroModal .sheet"); if(!sheet) return;
    let s=$("fmStrip");
    if(!s){ s=document.createElement("div"); s.id="fmStrip"; s.className="fm-strip"; const head=sheet.querySelector(".f5-head"); head?head.after(s):sheet.prepend(s); }
    drawStrip(); watchTempo();
    load(true);   /* the account's best now, so a best saved on another device shows in the strip */
  }
  function clean(){
    if(!cur) return;
    cur.bpm=live();
    const b=best(cur.lesson,cur.ex), nb=better(b,cur.bpm);
    if(nb!==b) setBest(cur.lesson,cur.ex,nb,false);
    const was=cur.bpm;
    cur.resetArm=false;
    if(!cur.past && was>=cur.t){ cur.msg="Clean at "+cur.t+", the teacher's tempo. Well played."; }
    else{
      cur.bpm=nextBpm(was,cur.t,cur.past); setTempo(cur.bpm);
      cur.msg=cur.bpm===was?"Clean at "+was+". That's as fast as the metronome goes.":
        (!cur.past&&cur.bpm>=cur.t?"Clean at "+was+". Up to "+cur.bpm+", the target. Play it again.":"Clean at "+was+". Up 5 to "+cur.bpm+". Play it again.");
    }
    drawStrip(); drawCard();
  }
  function notYet(){ if(!cur) return; cur.bpm=live(); cur.resetArm=false; cur.msg="Stay at "+cur.bpm+" and play it again. Slow and clean beats fast and messy."; drawStrip(); }
  function goPast(){ if(!cur) return; cur.bpm=live(); cur.past=true; cur.resetArm=false; cur.bpm=nextBpm(cur.bpm,cur.t,true); setTempo(cur.bpm); cur.msg="Past the target: up 5 to "+cur.bpm+"."; drawStrip(); }
  function tick(){ if(!cur||typeof LGExercises==="undefined") return; if(!LGExercises.isDone(cur.lesson,cur.ex)) LGExercises.toggle(cur.lesson,cur.ex); cur.msg="Exercise "+cur.ex+" ticked as done."; drawStrip(); }
  function reset(){
    if(!cur) return;
    if(!cur.resetArm){ cur.resetArm=true; drawStrip(); return; }
    setBest(cur.lesson,cur.ex,null,true);
    cur.resetArm=false; cur.past=false; cur.bpm=startBpm(cur.t); setTempo(cur.bpm);
    cur.msg="Best tempo cleared. Back to "+cur.bpm+".";
    drawStrip(); drawCard();
  }
  /* closing the metronome closes the ladder; the metronome used on its own has no strip */
  function closeLadder(){ cur=null; const s=$("fmStrip"); if(s) s.remove(); }
  const closeM=window.closeMetronome;
  if(typeof closeM==="function"){
    window.closeMetronome=function(){ closeLadder(); return closeM.apply(this,arguments); };
    if(window.LGMetronome) window.LGMetronome.close=window.closeMetronome;
  }
  const openM=window.openMetronome;
  if(typeof openM==="function"){
    /* the metronome opened any other way (Chords tab, Practise this) has no ladder strip */
    window.openMetronome=function(){ if(!openingLadder) closeLadder(); return openM.apply(this,arguments); };
    if(window.LGMetronome) window.LGMetronome.open=window.openMetronome;
  }
  let openingLadder=false;
  const openLadderGuarded=(l,x)=>{ openingLadder=true; try{ openLadder(l,x); } finally{ openingLadder=false; } };

  document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="hidden") flush(); else if(signedIn() && $("fmBox")) load(true); });
  window.addEventListener("online",flush);
  if(typeof LGClub!=="undefined") LGClub.onChange(()=>{ readRows(); if(!signedIn()) closeLadder(); if(signedIn()) load(true); else redraw(); });

  return {target, startBpm, nextBpm, better, best, load, section, redraw, open:openLadderGuarded, clean, notYet, goPast, tick, reset, current:()=>cur, _rows:()=>rows};
})();

function fmOpen(lesson,ex){ LGLadder.open(Number(lesson),String(ex)); }
function fmClean(){ LGLadder.clean(); }
function fmNotYet(){ LGLadder.notYet(); }
function fmPast(){ LGLadder.goPast(); }
function fmTick(){ LGLadder.tick(); }
function fmReset(){ LGLadder.reset(); }
if(typeof module!=="undefined" && module.exports) module.exports={LGLadder};
