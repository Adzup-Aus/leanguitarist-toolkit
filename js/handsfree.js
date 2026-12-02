/* F12: hands-free practice. No drill or exercise asks for a tap while both hands are on
   the guitar (docs/001-app-next-version-prd.md, "The hands-free rule").

   Anything that loops with no end of its own (the metronome, a strum pattern's Play,
   play-along with the song map off) stops by itself after a set time, so the player
   never has to put the guitar down to press Stop. One setting for all of them, kept on
   this device ("lg_stopafter", seconds; 0 = never): 1, 3 (the default) or 5 minutes.

     LGHands.arm(key, stopFn, label)  a loop started: stopFn() runs when its time is up
     LGHands.disarm(key)              the loop stopped some other way
     LGHands.row(id)                  the "Stops by itself after" choice, as HTML
     LGHands.stopAfter()              the setting, in seconds
*/
(function(root){
  const KEY="lg_stopafter", CHOICES=[[60,"1 min"],[180,"3 min"],[300,"5 min"],[0,"Never"]];
  const timers={};
  function stopAfter(){
    let v=180; try{ const s=(typeof LS!=="undefined")?LS.get(KEY,null):JSON.parse(localStorage.getItem(KEY)); if(CHOICES.some(c=>c[0]===s)) v=s; }catch(_){}
    return v;
  }
  function set(v){
    v=Number(v); if(!CHOICES.some(c=>c[0]===v)) return;
    try{ if(typeof LS!=="undefined") LS.set(KEY,v); else localStorage.setItem(KEY,JSON.stringify(v)); }catch(_){}
    document.querySelectorAll(".hf-row button").forEach(b=>{ const on=Number(b.dataset.v)===v; b.classList.toggle("on",on); b.setAttribute("aria-pressed",String(on)); });
    document.querySelectorAll(".hf-chip").forEach(b=>{ b.textContent=chipText(v); });
    /* loops already running take the new time from now */
    Object.keys(timers).forEach(k=>{ const t=timers[k]; clearTimeout(t.h); delete timers[k]; arm(k,t.fn,t.label); });
  }
  function words(s){ return s>=60?(s/60)+" minute"+(s===60?"":"s"):s+" seconds"; }
  function arm(key,fn,label){
    disarm(key);
    const s=stopAfter(); if(!s){ timers[key]={h:null,fn,label}; return; }
    const h=setTimeout(()=>{ delete timers[key]; try{ fn(); }catch(e){ if(root.LGOps&&LGOps.logError) try{LGOps.logError("handsfree",e)}catch(_){} }
      try{ if(typeof beep==="function") beep(); }catch(_){}
      if(typeof toast==="function") toast((label||"Stopped")+" by itself after "+words(s));
    },s*1000);
    timers[key]={h,fn,label};
  }
  function disarm(key){ const t=timers[key]; if(t){ clearTimeout(t.h); delete timers[key]; } }
  /* the same choice as one chip that steps through the times (where a row would not fit) */
  function chipText(v){ const c=CHOICES.find(x=>x[0]===v); return "Stops by itself: "+(c?c[1]:"3 min"); }
  function chip(id){ return '<button type="button" class="chip on hf-chip"'+(id?' id="'+id+'"':'')+' onclick="LGHands.next()">'+chipText(stopAfter())+'</button>'; }
  function next(){ const v=stopAfter(), i=CHOICES.findIndex(c=>c[0]===v); set(CHOICES[(i+1)%CHOICES.length][0]); }
  function row(id){
    const v=stopAfter();
    return '<div class="hf-row" role="group" aria-label="Stops by itself after"'+(id?' id="'+id+'"':'')+'><span>Stops by itself after</span>'+
      CHOICES.map(c=>'<button type="button" class="chip '+(c[0]===v?'on':'')+'" aria-pressed="'+(c[0]===v)+'" data-v="'+c[0]+'" onclick="LGHands.set('+c[0]+')">'+c[1]+'</button>').join("")+'</div>';
  }
  root.LGHands={arm,disarm,row,chip,next,set,stopAfter,CHOICES};
})(window);
