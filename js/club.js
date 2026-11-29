/* FC: the Lean Guitarist Club lock (docs/001-app-next-version-prd.md, section 5b).
   A signed-in buyer is in the club while their own row in public.access has
   club_until later than now. club_until and club_status are read on sign-in and
   each time the app comes back into view, and are never trusted past club_until.
   A missing column, a null, a failed read or being signed out all mean "not in
   the club". The same club card is used on every lock in the app:
   LGClub.card() returns it, openClub() opens the club sheet.
   Loaded after account.js (uses sb, sbUser, accessOk, showSignin, closeSignin). */

/* The club's join link. null until the club page or checkout is live (club sale
   session): the card then shows the price and "Opening soon" with nothing to tap.
   Turning it on is this one line, e.g. "https://offers.leanguitarist.com/club/". */
const CLUB_JOIN_URL=null;
const CLUB_PRICE="$1 for 7 days, then $19 a month. Cancel any time. Included while your membership is active. Charged in US dollars.";
const CLUB_CHECKOUT_KEY="lg_club_checkout"; /* when the player last left for the club page */

const LGClub=(()=>{
  /* until: ms since 1970 or null; forUser: the user id the read was for */
  let until=null, status=null, forUser="", reading=null, timer=null;
  let pollTimer=null, waiting=null; /* waiting: {since, slow} while access is on its way */
  const subs=[];
  const cfg={pollMs:20000, pollForMs:180000};

  function signedIn(){ return !!(typeof sb!=="undefined" && sb && sbUser && accessOk); }
  function mine(){ return signedIn() && forUser===sbUser.id; }
  function isMember(){ return mine() && until!=null && until>Date.now(); }
  function emit(){ subs.forEach(fn=>{ try{ fn(); }catch(e){ opsErr("club: redraw",e); } }); }
  function set(u,s,uid){
    const was=isMember(), wasUntil=until, wasStatus=status;
    until=u; status=s; forUser=uid||"";
    /* locks again on the dot when club_until passes while the app stays open */
    if(timer){ clearTimeout(timer); timer=null; }
    if(isMember()){ const ms=until-Date.now(); if(ms<2147000000) timer=setTimeout(()=>{ timer=null; emit(); },ms+500); }
    if(isMember()) stopWaiting(false);
    if(was!==isMember() || wasUntil!==until || wasStatus!==status) emit();
  }
  /* Reads club_until and club_status for the signed-in player. Resolves to isMember(). */
  function refresh(){
    if(!signedIn()){ if(until!=null||status!=null||forUser) set(null,null,""); return Promise.resolve(false); }
    if(reading) return reading;
    const uid=sbUser.id, email=String(sbUser.email||"").trim().toLowerCase();
    reading=(async()=>{
      opsCost("club: read access");
      let res;
      try{ res=await sb.from("access").select("club_until,club_status").eq("email",email).maybeSingle(); }catch(e){ res={error:e}; }
      if(!sbUser||sbUser.id!==uid) return false;
      if(res.error){
        /* 42703: the club columns are not on the table yet. That is "not in the club", not an error. */
        if(String(res.error.code||"")==="42703"){ set(null,null,uid); return false; }
        opsErr("club: read access",res.error);
        /* keep what we knew; isMember() still stops at club_until */
        if(forUser!==uid) set(null,null,uid);
        return isMember();
      }
      const row=res.data||{};
      const t=row.club_until?Date.parse(row.club_until):NaN;
      const st=["trial","active","cancelled","past_due"].includes(row.club_status)?row.club_status:null;
      set(isNaN(t)?null:t, st, uid);
      return isMember();
    })();
    const r=reading; r.finally(()=>{ if(reading===r) reading=null; });
    return r;
  }

  /* ---------- after the player went to the club page ---------- */
  function wentToCheckout(){ try{ localStorage.setItem(CLUB_CHECKOUT_KEY,String(Date.now())); }catch(_){} }
  function checkoutAt(){ let t=0; try{ t=Number(localStorage.getItem(CLUB_CHECKOUT_KEY))||0; }catch(_){} return t; }
  function clearCheckout(){ try{ localStorage.removeItem(CLUB_CHECKOUT_KEY); }catch(_){} }
  /* Back from the club page: "on its way", checking every 20 seconds for about
     3 minutes, then "it can take up to 30 minutes". */
  function startWaiting(){
    if(isMember()){ clearCheckout(); return; }
    if(!waiting) waiting={since:Date.now(), slow:false};
    if(!pollTimer) pollTimer=setInterval(tick,cfg.pollMs);
    emit();
  }
  function tick(){
    if(!waiting) return;
    if(Date.now()-waiting.since>=cfg.pollForMs){
      if(pollTimer){ clearInterval(pollTimer); pollTimer=null; }
      waiting.slow=true; emit(); return;
    }
    if(signedIn()) refresh();
  }
  function stopWaiting(redraw){
    if(pollTimer){ clearInterval(pollTimer); pollTimer=null; }
    const had=!!waiting; waiting=null; clearCheckout();
    if(had && redraw!==false) emit();
  }
  /* Coming back to the app: read the club again, and start waiting if the
     player left for the club page in the last 30 minutes. */
  function onReturn(){
    if(document.visibilityState==="hidden") return;
    const at=checkoutAt();
    const back=at && Date.now()-at<30*60000;
    if(at && !back) clearCheckout();
    refresh().then(m=>{ if(back && !m) startWaiting(); else if(m) stopWaiting(); });
  }
  document.addEventListener("visibilitychange",onReturn);
  window.addEventListener("pageshow",e=>{ if(e.persisted) onReturn(); });

  return {
    JOIN_URL:CLUB_JOIN_URL,
    isMember, refresh, onReturn, wentToCheckout, stopWaiting, cfg,
    until:()=>isMember()&&until!=null?new Date(until):null,
    /* the end date even after it passed, for the account screen */
    endDate:()=>mine()&&until!=null?new Date(until):null,
    status:()=>mine()?status:null,
    waiting:()=>waiting?{slow:waiting.slow}:null,
    onChange:fn=>{ subs.push(fn); }
  };
})();

/* ---------- wording ---------- */
const CLUB_MONTHS=["January","February","March","April","May","June","July","August","September","October","November","December"];
function clubDate(d){ return d.getDate()+" "+CLUB_MONTHS[d.getMonth()]+" "+d.getFullYear(); }
/* One line on the player's club membership, for the account screen and Home. */
function clubLine(){
  const end=LGClub.endDate(), st=LGClub.status();
  if(!LGClub.isMember()){
    if(end && end<=new Date()) return "Your Lean Guitarist Club membership ended on "+clubDate(end)+".";
    return "You're not in the Lean Guitarist Club yet.";
  }
  const d=clubDate(end);
  if(st==="trial") return "You're on your 7-day trial, open until "+d+".";
  if(st==="active") return "Your membership is active, open until "+d+".";
  if(st==="cancelled") return "You've cancelled. Your membership stays open until "+d+".";
  if(st==="past_due") return "Your last payment didn't go through. Your membership stays open until "+d+".";
  return "Your membership is open until "+d+".";
}

/* ---------- the club card (one card on every lock) ----------
   opts.title: what the lock is on (default "Lean Guitarist Club"). */
function clubCard(opts){
  opts=opts||{};
  const signedIn=!!(typeof sb!=="undefined"&&sb&&sbUser&&accessOk);
  const w=signedIn?LGClub.waiting():null; /* signed out: the card asks to sign in or join */
  const title=esc(String(opts.title||"Join the Lean Guitarist Club"));
  if(w) return '<div class="card fc-card fc-wait" role="status"><div class="k">Lean Guitarist Club</div>'+
    '<h3>Your club access is on its way</h3>'+
    '<p>'+(w.slow?"It can take up to 30 minutes to reach the app. Come back a little later, signed in with the email you joined with.":"We're checking every 20 seconds. Stay signed in with the email you joined with.")+'</p>'+
    (w.slow?'<button class="btn ghost fc-btn" type="button" onclick="clubCheckNow()">Check again</button>':'')+
    '</div>';
  return '<div class="card fc-card"><div class="k">Lean Guitarist Club</div>'+
    '<h3>'+title+'</h3>'+
    '<p>Joakim\'s lesson library, the weekly live class replays and new training, with every app feature.</p>'+
    '<p class="fc-price">'+esc(CLUB_PRICE)+'</p>'+
    (LGClub.JOIN_URL?'<button class="btn fc-btn" type="button" onclick="openClub()">Join the Lean Guitarist Club</button>':'<p class="fc-soon">Opening soon</p>')+
    (signedIn?'':'<button class="btn ghost fc-btn" type="button" onclick="showSignin(\'signin\')">Already a member? Sign in</button>')+
    '</div>';
}
/* What a member sees where the card would be. */
function clubOpenCard(){
  return '<div class="card fc-card fc-in"><div class="k">Lean Guitarist Club</div>'+
    '<h3>You\'re in the Lean Guitarist Club</h3><p>'+esc(clubLine())+'</p></div>';
}
function clubHomeCard(){ return LGClub.isMember()?clubOpenCard():clubCard(); }

/* ---------- the club sheet ---------- */
function openClub(){
  const g=document.getElementById("loginGate"), b=document.getElementById("siBody"); if(!g||!b) return;
  if(LGClub.isMember()){
    b.innerHTML='<div class="k">Lean Guitarist Club</div>'+
      '<h2 class="gateh" id="siTitle">You\'re in the club</h2>'+
      '<p class="gatep">'+esc(clubLine())+'</p>'+
      siBtn("Back to the app","closeSignin()");
  } else {
    b.innerHTML='<div class="k">Lean Guitarist Club</div>'+
      '<h2 class="gateh" id="siTitle">Join the Lean Guitarist Club</h2>'+
      '<ul class="fc-list"><li>Joakim\'s lesson library, step by step</li><li>The weekly live class replays</li><li>New training made from the library</li><li>Every app feature</li></ul>'+
      '<p class="fc-price">'+esc(CLUB_PRICE)+'</p>'+
      (LGClub.JOIN_URL?'<a class="btn sibtn" id="fcJoin" href="'+esc(String(LGClub.JOIN_URL))+'" target="_blank" rel="noopener" onclick="clubGo()">Join for $1</a>'+
      '<p class="sismall">Join with the email you use in this app, so your membership finds you here.</p>':'<p class="fc-soon">Opening soon</p>')+
      siBtn("Not now","closeSignin()","ghost");
  }
  g.style.display="flex";
  const first=b.querySelector("a,button"); if(first){ try{ first.focus({preventScroll:true}); }catch(_){} }
}
function clubGo(){ LGClub.wentToCheckout(); setTimeout(closeSignin,0); }
function clubCheckNow(){
  if(!(typeof sb!=="undefined"&&sb&&sbUser&&accessOk)){ showSignin("signin"); return; }
  toast("Checking...");
  LGClub.refresh().then(m=>{ if(m){ LGClub.stopWaiting(); toast("You're in the club"); } else toast("Not there yet. It can take up to 30 minutes"); });
}

/* Redraw what shows the club when it changes. */
LGClub.onChange(()=>{
  if(typeof renderHome==="function") renderHome();
  const b=document.getElementById("siBody"), g=document.getElementById("loginGate");
  if(b && g && g.style.display!=="none" && b.querySelector("#fcAcct")) showSignin("account");
});
