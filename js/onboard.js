/* OB: three engagement fixes from the daily engagement report (gaps 2, 3 and 8), approved by
   Cliff on 3 Dec 2026.
   1. Day 1 first. An account that has done nothing yet (no plan day, campfire skill, song,
      setlist entry, practice minute or lesson) opens on Home into Day 1 of the 21-day plan
      with one "Start Day 1" button. The button starts the 10-minute timer on Home; when the
      timer runs out with the day not ticked, a card asks to tick it.
   2. Reminders on at sign-up. A new account (made in the last OB_NEW_DAYS days) that has never
      saved a reminder gets the email practice reminder switched on with the usual defaults
      (7:30 pm in this device's time zone, Monday to Friday and Sunday, skipped on a day
      already practised). Email only. Home says so once, with a way to change it or turn it
      off; the reminders screen and the link in every email still turn it off.
   3. The Core Chord Formula course. For a buyer whose buyer-list row names the course, a
      "Start lesson 1 now" card on Home (until it is tapped) and a row on the Lessons tab open Module 1, lesson 1 in the members' portal directly,
      not the portal home. js/lessons.js asks for "Mark complete" when a lesson's video ends
      and the lesson is not ticked yet.
   Loaded after reminders.js, practice-log.js and lessons.js, before home.js. */

const OB_NEW_DAYS=3;   /* "at sign-up": accounts made in the last 3 days */
const OB_CCF_LESSON1="https://m.leanguitarist.com/courses/products/801176bd-ac86-438e-969c-1a84a584a2fd/modules/32b95a88-27ed-4832-86be-7a3d7e9d6525/lessons/f3615b5f-5890-4ee9-8d32-49da215c6ca9";

const LGOnboard=(()=>{
  let readyFor="";          /* the account whose progress has fully arrived on this page */
  let rmAutoBusy=false;
  let ccfFor="", ccf=false;  /* whether this account's buyer row lists Core Chord Formula */

  function uid(){ return (typeof plSignedIn==="function" && plSignedIn()) ? sbUser.id : ""; }
  function key(name,u){ return "lg_ob_"+name+":"+(u||uid()); }
  function flag(name){ const u=uid(); if(!u) return null; try{ return localStorage.getItem(key(name,u)); }catch(_){ return null; } }
  function setFlag(name,v){ const u=uid(); if(!u) return; try{ localStorage.setItem(key(name,u),String(v)); }catch(_){} }

  /* ---------- 1. Day 1 first ---------- */
  function anyOn(o){ return Object.keys(o||{}).some(k=>o[k]); }
  function usedNothing(){
    if(typeof practiceDone!=="undefined" && anyOn(practiceDone)) return false;
    if(typeof campfireDone!=="undefined" && anyOn(campfireDone)) return false;
    if(typeof setlist!=="undefined" && setlist && setlist.length) return false;
    if(typeof mySongs!=="undefined" && mySongs && mySongs.length) return false;
    if(typeof plViewEntries==="function" && plViewEntries().length) return false;
    if(typeof LGLessons!=="undefined" && LGLessons.list().some(l=>LGLessons.isDone(l.id))) return false;
    if(typeof timerOn!=="undefined" && timerOn) return false;
    return true;
  }
  /* Shown only once this account's progress has arrived (never from a half-loaded device),
     and only until the player presses Start Day 1. */
  function showWelcome(){
    const u=uid();
    return !!u && readyFor===u && !flag("started") && usedNothing();
  }
  function welcomeHtml(){
    const t=PRACTICE[0];
    return `
    <div class="tabhead"><div class="k">Welcome to your 21-day plan</div>
      <h2>Day 1: ${esc(t[0])}</h2></div>
    <div class="card ob-day1">
      <div class="k">Today &middot; 10 minutes</div>
      <p>${esc(t[1])}</p>
      <ol class="ob-steps">
        <li>Press Start Day 1. A 10-minute timer starts.</li>
        <li>Follow today's steps with your guitar.</li>
        <li>Tick Day 1 done. Day 2 is ready tomorrow.</li>
      </ol>
      <button class="btn ob-start" type="button" onclick="obStartDay1()">Start Day 1</button>
    </div>`;
  }
  function startDay1(){
    setFlag("started",new Date().toISOString());
    if(typeof hmTimer==="function") hmTimer(); /* starts the 10-minute timer and redraws Home */
    else if(typeof renderHome==="function") renderHome();
    try{ window.scrollTo(0,0); }catch(_){}
  }
  /* js/fingers.js calls this when a timer run ends at 0:00. Today's plan day not ticked yet:
     ask once. */
  function timerDone(){
    if(!uid() || typeof hmPlanDay!=="function") return;
    const d=hmPlanDay(); if(!d) return;
    if(typeof gateOpen==="function" && gateOpen()) return; /* another screen is up */
    const g=document.getElementById("loginGate"), b=document.getElementById("siBody"); if(!g||!b) return;
    g.dataset.screen="obtick";
    b.innerHTML='<div class="k">10 minutes done</div>'+
      '<h2 class="gateh" id="siTitle">Tick Day '+d+' done?</h2>'+
      '<p class="gatep">'+esc(PRACTICE[d-1][0])+'. Ticking it keeps your streak and opens the next day.</p>'+
      siBtn("&#10003; Tick Day "+d+" done","obTickFromTimer("+d+")")+
      siBtn("Not yet","closeSignin()","ghost");
    g.style.display="flex";
    if(typeof syncGate==="function") syncGate();
  }
  function tickFromTimer(d){
    if(typeof closeSignin==="function") closeSignin();
    if(typeof hmTickToday==="function") hmTickToday(d);
  }

  /* ---------- 2. Reminders on at sign-up ---------- */
  function isNewAccount(user){
    const made=Date.parse(user && user.created_at);
    return !!made && Date.now()-made < OB_NEW_DAYS*86400000;
  }
  /* Switches the reminder on with the defaults, only when this account has never saved one.
     A row made only by the "practised" signal (saved false) counts as never saved. */
  async function rmAutoOn(user){
    if(rmAutoBusy || !user || !isNewAccount(user) || typeof RM_DEFAULT==="undefined") return;
    const u=user.id; if(flag("rm_auto")) return;
    rmAutoBusy=true;
    try{
      if(typeof opsCost==="function") opsCost("reminders: on at sign-up");
      const {data,error}=await sb.from("reminders").select("saved").eq("user_id",u).maybeSingle();
      if(error) throw error;
      if(uid()!==u) return;
      if(data && data.saved){ setFlag("rm_auto","had"); return; }
      const row={enabled:true, remind_at:RM_DEFAULT.remind_at, days:[...RM_DEFAULT.days],
                 time_zone:rmZone(), skip_if_practised:RM_DEFAULT.skip_if_practised, saved:true};
      let res;
      if(!data){
        /* insert, or nothing if a row appeared meanwhile */
        res=await sb.from("reminders").upsert(Object.assign({user_id:u},row),{onConflict:"user_id",ignoreDuplicates:true}).select("user_id");
        if(!res.error && !(res.data&&res.data.length))
          res=await sb.from("reminders").update(row).eq("user_id",u).eq("saved",false).select("user_id");
      } else {
        res=await sb.from("reminders").update(row).eq("user_id",u).eq("saved",false).select("user_id");
      }
      if(res.error) throw res.error;
      if(uid()!==u) return;
      /* "on": switched on here. "had": saved meanwhile on another device, left as it is. */
      setFlag("rm_auto",(res.data&&res.data.length)?"on":"had");
      if(typeof renderHome==="function") renderHome();
    }catch(e){ if(typeof opsErr==="function") opsErr("reminders: on at sign-up",e); }
    finally{ rmAutoBusy=false; }
  }
  function rmNoticeHtml(){
    if(flag("rm_auto")!=="on" || flag("rm_seen")) return "";
    const days="Monday to Friday and Sunday";
    return '<div class="card ob-rm"><div class="ob-rmtxt"><b>Your practice reminder is on</b>'+
      '<small>One short email at '+esc(rmLabel(RM_DEFAULT.remind_at))+', '+days+'. No email on a day you have already practised. Email only.</small></div>'+
      '<div class="ob-rmbtns"><button class="btn ghost" type="button" onclick="obReminderChange()">Change or turn off</button>'+
      '<button class="btn ghost ob-rmok" type="button" onclick="obReminderOk()">Got it</button></div></div>';
  }
  function reminderChange(){ setFlag("rm_seen",1); if(typeof openReminders==="function") openReminders(); }
  function reminderOk(){ setFlag("rm_seen",1); if(typeof renderHome==="function") renderHome(); }

  /* ---------- 3. The course: Start lesson 1 now ---------- */
  async function readProducts(u,email){
    try{
      if(typeof opsCost==="function") opsCost("course: products");
      const {data,error}=await sb.from("access").select("products").eq("email",email).maybeSingle();
      if(error) throw error;
      if(uid()!==u) return;
      ccfFor=u; ccf=/core chord formula/i.test(String((data&&data.products)||""));
      if(typeof renderHome==="function") renderHome();
      if(typeof LGLessons!=="undefined") LGLessons.redrawRows();
    }catch(e){ if(typeof opsErr==="function") opsErr("course: products",e); }
  }
  function lesson1Html(where){
    if(!uid() || ccfFor!==uid() || !ccf) return "";
    if(where==="home" && flag("l1_opened")) return "";
    return '<a class="card ob-l1" href="'+OB_CCF_LESSON1+'" target="_blank" rel="noopener" onclick="obLesson1Opened()">'+
      '<span class="k">The Core Chord Formula course</span>'+
      '<b>Lesson 1: Getting started with your pick</b>'+
      '<small>Module 1: Your First Song. Opens in the members\' area; sign in there with the email you bought with. At the end of each lesson, press Mark As Complete so your progress shows.</small>'+
      '<span class="btn ob-l1btn">Start lesson 1 now</span></a>';
  }
  function lesson1Opened(){ setFlag("l1_opened",new Date().toISOString()); setTimeout(()=>{ if(typeof renderHome==="function") renderHome(); },300); }

  /* ---------- the session ---------- */
  /* js/account.js calls this when the buyer check and the progress merge have passed. The
     practice log's first read is waited for (at most 8 s), so Day 1 never shows to a player
     whose minutes are still on their way. */
  function sessionReady(user){
    if(!user) return;
    const u=user.id, since=Date.now();
    rmAutoOn(user);
    readProducts(u,String(user.email||"").trim().toLowerCase());
    const done=()=>{ if(uid()!==u) return; readyFor=u; if(typeof renderHome==="function") renderHome(); };
    (function wait(){
      if(uid()!==u) return;
      if((typeof plLastPull!=="undefined" && plLastPull>=since) || Date.now()-since>8000) return done();
      setTimeout(wait,300);
    })();
  }

  return {showWelcome, welcomeHtml, startDay1, timerDone, tickFromTimer, rmNoticeHtml, reminderChange, reminderOk,
          lesson1Html, lesson1Opened, sessionReady, _usedNothing:usedNothing, _isNewAccount:isNewAccount};
})();

function obStartDay1(){ LGOnboard.startDay1(); }
function obTickFromTimer(d){ LGOnboard.tickFromTimer(d); }
function obReminderChange(){ LGOnboard.reminderChange(); }
function obReminderOk(){ LGOnboard.reminderOk(); }
function obLesson1Opened(){ LGOnboard.lesson1Opened(); }
