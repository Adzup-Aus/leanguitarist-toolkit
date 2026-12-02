/* FE: exercise ticks on the lesson screen (docs/001-app-next-version-prd.md, sections 4, 5 and 5b).
   One tick box for each exercise in the lesson's range ("11 to 15" gives 11, 12, 13, 14 and 15),
   saved per player in public.exercise_progress, so a tick or an un-tick shows on every device.
   The lesson row says "3 of 5 exercises". Ticking every exercise does not tick the lesson (the
   lesson tick stays 90% watched or by hand). Members only, like the lesson: the boxes show only
   where the lesson plays (LGLessons.canPlay), and the database refuses a row from anyone else
   (docs/sql/005-fe-exercise-progress.sql). Loaded after lessons.js. */

const LGExercises=(()=>{
  /* ---------- the range: the same rules as public.exercise_list() in the SQL ---------- */
  function expand(range){
    const out=[];
    const add=x=>{ if(!out.includes(x)) out.push(x); };
    String(range==null?"":range).trim().split(/\s*(?:,|;|&|\band\b)\s*/i).forEach(part=>{
      part=part.trim(); if(!part) return;
      const m=part.match(/^0*(\d{1,4})\s*(?:to|-|–|—)\s*0*(\d{1,4})$/i);
      if(m){
        const a=Number(m[1]), b=Number(m[2]);
        if(b>=a && b-a<200) for(let i=a;i<=b;i++) add(String(i));
        return;
      }
      if(/^\d{1,4}(?:[a-zA-Z]|\.\d{1,2})?$/.test(part)) add(part.replace(/^0+(\d)/,"$1"));
    });
    return out;
  }

  let rows={}, rowsFor="", loading=null, loadingFor="", lastLoad=0, lastLoadFor="";
  const saving={};   /* "user|lesson:exercise" -> promise chain, one save at a time per box and player */
  const changed={};  /* "user|lesson:exercise" -> when this device last changed the box, or its save was
                        confirmed (not stored): a read that started before then does not overwrite it */
  const readGen={};  /* user -> number of the latest read started for that player */
  const failed={};   /* "user|lesson:exercise" -> a save that did not reach the account */

  function signedIn(){ return !!(typeof sb!=="undefined" && sb && typeof sbUser!=="undefined" && sbUser && typeof accessOk!=="undefined" && accessOk); }
  function uid(){ return signedIn()?sbUser.id:""; }
  function err(task,e){ try{ if(window.LGOps) LGOps.logError(task,e); }catch(_){} }
  function cost(task){ try{ if(window.LGOps) LGOps.logCost(task,"supabase:call",1); }catch(_){} }
  function missingTable(e){ const c=String((e&&e.code)||""); return c==="42P01"||c==="PGRST205"||c==="PGRST202"||/does not exist|schema cache/i.test(String((e&&e.message)||"")); }
  const key=(lesson,ex)=>Number(lesson)+":"+ex;
  function lessonOf(id){ return typeof LGLessons!=="undefined"?LGLessons.byId(Number(id)):null; }
  function open(l){ return !!l && typeof LGLessons!=="undefined" && LGLessons.canPlay(l); }

  /* ---------- this device's copy, per player ---------- */
  function storeKey(u){ return "lg_ex_prog:"+u; }
  function readRows(){
    const u=uid(); if(rowsFor===u) return;
    rowsFor=u; rows={};
    if(u){ try{ const r=JSON.parse(localStorage.getItem(storeKey(u))); if(r&&typeof r==="object") rows=r; }catch(_){} }
  }
  function keep(){ const u=uid(); if(!u) return; try{ localStorage.setItem(storeKey(u),JSON.stringify(rows)); }catch(_){} }
  const isDone=(lesson,ex)=>{ readRows(); const r=rows[key(lesson,ex)]; return !!(r&&r.done_at); };

  /* The account's ticks. A box changed on this device and not saved yet keeps this device's value. */
  function load(force){
    readRows();
    if(!signedIn()) return Promise.resolve(rows);
    const u=uid();
    /* one read at a time per player: a read still running for another player is not reused */
    if(loading && loadingFor===u) return loading;
    if(!force && lastLoadFor===u && Date.now()-lastLoad<15000) return Promise.resolve(rows);
    const started=Date.now(), gen=(readGen[u]=(readGen[u]||0)+1);
    const run=(async()=>{
      cost("exercises: read ticks");
      try{
        const {data,error}=await sb.from("exercise_progress").select("lesson_id,exercise,done_at");
        if(error) throw error;
        /* only the latest read for the signed-in player counts (A to B and back to A: A's first read is old) */
        if(uid()!==u || readGen[u]!==gen) return rows;
        lastLoad=Date.now(); lastLoadFor=u;
        const got={};
        (data||[]).forEach(r=>{ got[key(r.lesson_id,r.exercise)]={done_at:r.done_at||null}; });
        /* this device's own change wins when it is not saved yet, or was made after this read started
           (a read that began before a tap must not undo the tap when it lands after the save) */
        Object.keys(rows).forEach(k=>{ if(rows[k]&&(rows[k].dirty||(changed[u+"|"+k]||0)>=started)) got[k]=rows[k]; });
        rows=got; keep();
        Object.keys(rows).forEach(k=>{ if(rows[k].dirty){ const [l,...x]=k.split(":"); save(Number(l),x.join(":")); } });
      }catch(e){ if(!missingTable(e)) err("exercises: read ticks",e); }
      return rows;
    })();
    loading=run; loadingFor=u;
    run.finally(()=>{ if(loading===run){ loading=null; loadingFor=""; } if(uid()===u) redraw(); });
    return run;
  }

  function save(lesson,ex){
    if(!signedIn()) return Promise.resolve(false);
    const u=uid(), q=u+"|"+key(lesson,ex);
    const run=(saving[q]||Promise.resolve()).then(()=>doSave(lesson,ex,u),()=>doSave(lesson,ex,u));
    saving[q]=run.catch(()=>false);
    return run;
  }
  async function doSave(lesson,ex,u){
    /* the save belongs to the player who made the change: if another player is signed in now, it is dropped */
    if(!signedIn() || uid()!==u) return false;
    const k=key(lesson,ex), mine=rows[k]; if(!mine||!mine.dirty) return true;
    const snap=Object.assign({},mine);
    cost("exercises: save tick");
    try{
      const rec={user_id:u, lesson_id:Number(lesson), exercise:String(ex), done_at:snap.done_at||null, updated_at:new Date().toISOString()};
      const {error}=await sb.from("exercise_progress").upsert(rec,{onConflict:"user_id,lesson_id,exercise"});
      if(error) throw error;
      if(uid()!==u){ settleFor(u,k,snap); return false; }
      changed[u+"|"+k]=Date.now(); /* confirmed now: a read that began before this keeps this value */
      delete failed[u+"|"+k]; failNote();
      const now=rows[k]||{};
      if(now.done_at===snap.done_at){ rows[k]={done_at:snap.done_at||null}; keep(); }
      else setTimeout(()=>save(lesson,ex),0);
      return true;
    }catch(e){
      /* refused by the database (not a member any more): show the account's own state again */
      if(uid()!==u) return false; /* a reply for a player who has since signed out changes nothing here */
      if(String((e&&e.code)||"")==="42501"){ delete rows[k]; keep(); lastLoad=0; load(true); return false; }
      if(!missingTable(e)){
        /* no connection is not a fault: the note says so and the save goes when back online */
        if(!/Failed to fetch|NetworkError|Load failed/i.test(String((e&&e.message)||e))) err("exercises: save tick",e);
        failed[u+"|"+k]=true; failNote();
      }
      return false;
    }
  }

  /* a save confirmed after its player signed out: mark it saved in that player's stored copy, if the copy
     still holds exactly that change, so it is not sent again over a newer change made on another device */
  function settleFor(u,k,snap){
    try{
      const all=JSON.parse(localStorage.getItem(storeKey(u))); if(!all||typeof all!=="object") return;
      const r=all[k]; if(!r||!r.dirty||r.done_at!==snap.done_at) return;
      all[k]={done_at:snap.done_at||null}; localStorage.setItem(storeKey(u),JSON.stringify(all));
    }catch(_){}
  }

  function toggle(lesson,ex){
    const l=lessonOf(lesson); if(!open(l) || !expand(l.exercises).includes(String(ex))) return;
    readRows();
    const k=key(lesson,ex), on=!isDone(lesson,ex);
    rows[k]={done_at:on?new Date().toISOString():null, dirty:true};
    changed[uid()+"|"+k]=Date.now();
    keep(); drawBox(l); save(lesson,ex);
    if(typeof LGLessons!=="undefined" && LGLessons.redrawRows) LGLessons.redrawRows();
  }

  /* ---------- what the screens show ---------- */
  function count(l){ const xs=expand(l&&l.exercises); return {done:xs.filter(x=>isDone(l.id,x)).length, all:xs.length}; }
  /* The lesson row: "3 of 5 exercises" once at least one is ticked, for a player who can open it. */
  function rowNote(l){
    if(!open(l)) return "";
    const c=count(l); if(!c.all||!c.done) return "";
    return c.done+" of "+c.all+" exercise"+(c.all===1?"":"s");
  }
  /* a save that did not reach the account (no connection): say so; it is sent again on return */
  /* shown while any of this player's boxes has a save that did not reach the account and is still unsaved */
  function anyFailed(){ const u=uid(); if(!u) return false; readRows(); return Object.keys(failed).some(q=>q.startsWith(u+"|") && rows[q.slice(u.length+1)] && rows[q.slice(u.length+1)].dirty); }
  function failNote(){ const n=document.getElementById("feFail"); if(n) n.style.display=anyFailed()?"":"none"; }
  function boxHtml(l){
    const xs=expand(l.exercises), c=count(l);
    return '<div class="fe-head"><b>Exercises</b><span id="feCount">'+c.done+' of '+c.all+' done</span></div>'+
      '<div class="fe-list">'+xs.map(x=>{
        const on=isDone(l.id,x);
        return '<button class="fe-ex'+(on?" on":"")+'" type="button" role="checkbox" aria-checked="'+on+'" data-l="'+Number(l.id)+'" data-x="'+esc(x)+'" onclick="feToggle(this.dataset.l,this.dataset.x)">'+
          '<span class="fe-box" aria-hidden="true">'+(on?"&#10003;":"")+'</span>Exercise '+esc(x)+'</button>';
      }).join("")+'</div>'+
      '<p class="fe-note fe-fail" id="feFail"'+(anyFailed()?'':' style="display:none"')+'>Not saved to your account yet. It will save when you\'re back online.</p>'+
      '<p class="fe-note">Tick each exercise once you can play it. The lesson itself ticks at 90% watched, or with Mark as done.</p>';
  }
  /* The lesson screen: one tick box for each exercise in the range. */
  function section(l){
    if(!open(l) || !expand(l.exercises).length) return "";
    load(true); /* opening a lesson reads the ticks again (a read already running is shared) */
    return '<div class="card fe-card" id="feBox" data-l="'+Number(l.id)+'">'+boxHtml(l)+'</div>';
  }
  function drawBox(l){
    const b=document.getElementById("feBox"); if(!b) return;
    l=l||lessonOf(b.dataset.l);
    if(!l || Number(b.dataset.l)!==Number(l.id)) return;
    if(!open(l)){ b.remove(); return; }
    /* keep the keyboard focus on the same box after a redraw */
    const f=document.activeElement, fx=f&&b.contains(f)&&f.dataset?f.dataset.x:null;
    b.innerHTML=boxHtml(l);
    if(fx!=null){ const n=[...b.querySelectorAll(".fe-ex")].find(x=>x.dataset.x===fx); if(n) n.focus(); }
  }
  function redraw(){
    const b=document.getElementById("feBox"); if(b) drawBox();
    if(typeof LGLessons!=="undefined" && LGLessons.redrawRows) LGLessons.redrawRows();
  }

  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="hidden"){ Object.keys(rows).forEach(k=>{ if(rows[k].dirty){ const [l,...x]=k.split(":"); save(Number(l),x.join(":")); } }); return; }
    /* back in the app: read the account's ticks again now, so a change made on another device shows */
    const tab=(document.querySelector(".tab.active")||{}).id;
    if(signedIn() && (tab==="t-lesson"||tab==="t-lessons")) load(true);
  });
  window.addEventListener("online",()=>{ if(!signedIn()) return; Object.keys(rows).forEach(k=>{ if(rows[k].dirty){ const [l,...x]=k.split(":"); save(Number(l),x.join(":")); } }); });

  /* signed in or out, or the club changed: this player's ticks */
  if(typeof LGClub!=="undefined") LGClub.onChange(()=>{ readRows(); if(signedIn()) load(true); else redraw(); });

  return {expand, load, toggle, isDone, count, rowNote, section, redraw, _rows:()=>rows};
})();

function feToggle(lesson,ex){ LGExercises.toggle(Number(lesson),String(ex)); }
