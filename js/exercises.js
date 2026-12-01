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

  let rows={}, rowsFor="", loading=null, lastLoad=0;
  const saving={};   /* "lesson:exercise" -> promise chain, one save at a time per box */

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
    if(loading) return loading;
    if(!force && Date.now()-lastLoad<15000) return Promise.resolve(rows);
    const u=uid();
    loading=(async()=>{
      cost("exercises: read ticks");
      try{
        const {data,error}=await sb.from("exercise_progress").select("lesson_id,exercise,done_at");
        if(error) throw error;
        if(uid()!==u) return rows;
        lastLoad=Date.now();
        const got={};
        (data||[]).forEach(r=>{ got[key(r.lesson_id,r.exercise)]={done_at:r.done_at||null}; });
        Object.keys(rows).forEach(k=>{ if(rows[k]&&rows[k].dirty) got[k]=rows[k]; });
        rows=got; keep();
        Object.keys(rows).forEach(k=>{ if(rows[k].dirty){ const [l,...x]=k.split(":"); save(Number(l),x.join(":")); } });
      }catch(e){ if(!missingTable(e)) err("exercises: read ticks",e); }
      return rows;
    })();
    loading.finally(()=>{ loading=null; redraw(); });
    return loading;
  }

  function save(lesson,ex){
    if(!signedIn()) return Promise.resolve(false);
    const k=key(lesson,ex);
    const run=(saving[k]||Promise.resolve()).then(()=>doSave(lesson,ex),()=>doSave(lesson,ex));
    saving[k]=run.catch(()=>false);
    return run;
  }
  async function doSave(lesson,ex){
    if(!signedIn()) return false;
    const u=uid(), k=key(lesson,ex), mine=rows[k]; if(!mine||!mine.dirty) return true;
    const snap=Object.assign({},mine);
    cost("exercises: save tick");
    try{
      const rec={user_id:u, lesson_id:Number(lesson), exercise:String(ex), done_at:snap.done_at||null, updated_at:new Date().toISOString()};
      const {error}=await sb.from("exercise_progress").upsert(rec,{onConflict:"user_id,lesson_id,exercise"});
      if(error) throw error;
      if(uid()!==u) return false;
      const now=rows[k]||{};
      if(now.done_at===snap.done_at){ rows[k]={done_at:snap.done_at||null}; keep(); }
      else setTimeout(()=>save(lesson,ex),0);
      return true;
    }catch(e){
      /* refused by the database (not a member any more): show the account's own state again */
      if(String((e&&e.code)||"")==="42501"){ delete rows[k]; keep(); lastLoad=0; load(true); return false; }
      if(!missingTable(e)) err("exercises: save tick",e);
      return false;
    }
  }

  function toggle(lesson,ex){
    const l=lessonOf(lesson); if(!open(l) || !expand(l.exercises).includes(String(ex))) return;
    readRows();
    const k=key(lesson,ex), on=!isDone(lesson,ex);
    rows[k]={done_at:on?new Date().toISOString():null, dirty:true};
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
  function boxHtml(l){
    const xs=expand(l.exercises), c=count(l);
    return '<div class="fe-head"><b>Exercises</b><span id="feCount">'+c.done+' of '+c.all+' done</span></div>'+
      '<div class="fe-list">'+xs.map(x=>{
        const on=isDone(l.id,x);
        return '<button class="fe-ex'+(on?" on":"")+'" type="button" role="checkbox" aria-checked="'+on+'" data-l="'+Number(l.id)+'" data-x="'+esc(x)+'" onclick="feToggle(this.dataset.l,this.dataset.x)">'+
          '<span class="fe-box" aria-hidden="true">'+(on?"&#10003;":"")+'</span>Exercise '+esc(x)+'</button>';
      }).join("")+'</div>'+
      '<p class="fe-note">Tick each exercise once you can play it. The lesson itself ticks at 90% watched, or with Mark as done.</p>';
  }
  /* The lesson screen: one tick box for each exercise in the range. */
  function section(l){
    if(!open(l) || !expand(l.exercises).length) return "";
    load();
    return '<div class="card fe-card" id="feBox" data-l="'+Number(l.id)+'">'+boxHtml(l)+'</div>';
  }
  function drawBox(l){
    const b=document.getElementById("feBox"); if(!b) return;
    l=l||lessonOf(b.dataset.l);
    if(!l || Number(b.dataset.l)!==Number(l.id)) return;
    if(!open(l)){ b.remove(); return; }
    b.innerHTML=boxHtml(l);
  }
  function redraw(){
    const b=document.getElementById("feBox"); if(b) drawBox();
    if(typeof LGLessons!=="undefined" && LGLessons.redrawRows) LGLessons.redrawRows();
  }

  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="hidden"){ Object.keys(rows).forEach(k=>{ if(rows[k].dirty){ const [l,...x]=k.split(":"); save(Number(l),x.join(":")); } }); return; }
    if(signedIn() && document.getElementById("feBox")) load();
  });

  /* signed in or out, or the club changed: this player's ticks */
  if(typeof LGClub!=="undefined") LGClub.onChange(()=>{ readRows(); if(signedIn()) load(true); else redraw(); });

  return {expand, load, toggle, isDone, count, rowNote, section, redraw, _rows:()=>rows};
})();

function feToggle(lesson,ex){ LGExercises.toggle(Number(lesson),String(ex)); }
