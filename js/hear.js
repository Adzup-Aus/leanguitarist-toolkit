/* F12: the app hears chords. Used by the chord drill (counting changes by ear) and the
   chord check (string by string, finding a muted string). Sound is worked out on the
   device only, through js/mic.js; nothing is recorded, kept or sent.

   The engine is pure (no page, no microphone) so the tests run it on recordings:
     const ear = LGHear.ear(sampleRate)
     ear.frame(samples, t) -> frame   samples: the latest ear.size samples (Float32Array),
                                      t: when the last sample was heard (seconds)
     frame = {t, onset, level, quiet, spec (dB per bin), chroma (12, or null when quiet)}
   Polled about every 20 ms; each frame looks at the last 0.17 s for notes and the last
   0.02 s for the start of a strum or a pluck (the "onset").

     LGHear.template(frets)           a chord's expected sound, frets low E to high E
     LGHear.changeCounter(opts)       counts changes between two chords (drill)
     LGHear.stringCheck(opts)         checks a chord one string at a time (chord check)
     LGHear.listen(onFrame)           the live microphone: Promise<{stop()}>
*/
(function(root){
  const OPEN_MIDI=[40,45,50,55,59,64];
  let TEMPLATE_DECAY=0.75;
  const STRING_NAMES=["low E","A","D","G","B","high E"];
  const NOTE_NAMES=["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const hz=m=>440*Math.pow(2,(m-69)/12);
  const midiOf=f=>69+12*Math.log2(f/440);

  /* ---------- a plain radix-2 FFT, in place ---------- */
  function fft(re,im){
    const n=re.length;
    for(let i=1,j=0;i<n;i++){
      let bit=n>>1; for(;j&bit;bit>>=1) j^=bit; j^=bit;
      if(i<j){ let t=re[i]; re[i]=re[j]; re[j]=t; t=im[i]; im[i]=im[j]; im[j]=t; }
    }
    for(let len=2;len<=n;len<<=1){
      const ang=-2*Math.PI/len, wr=Math.cos(ang), wi=Math.sin(ang), half=len>>1;
      for(let i=0;i<n;i+=len){
        let cr=1, ci=0;
        for(let k=0;k<half;k++){
          const a=i+k, b=a+half, xr=re[b]*cr-im[b]*ci, xi=re[b]*ci+im[b]*cr;
          re[b]=re[a]-xr; im[b]=im[a]-xi; re[a]+=xr; im[a]+=xi;
          const t=cr*wr-ci*wi; ci=cr*wi+ci*wr; cr=t;
        }
      }
    }
  }
  const hannCache={};
  function hann(n){ if(!hannCache[n]){ const w=new Float32Array(n); for(let i=0;i<n;i++) w[i]=0.5-0.5*Math.cos(2*Math.PI*i/(n-1)); hannCache[n]=w; } return hannCache[n]; }

  /* ---------- the ear: one frame at a time ---------- */
  function ear(sampleRate,opts){
    const sr=sampleRate||48000;
    const N=sr>60000?16384:sr>30000?8192:4096;      /* about 0.17 s */
    const S=sr>60000?2048:sr>30000?1024:512;        /* about 0.02 s */
    const re=new Float64Array(N), im=new Float64Array(N), sre=new Float64Array(S), sim=new Float64Array(S);
    const binHz=sr/N, sbinHz=sr/S;
    let floorAll=null, lastT=null, lastOnset=-1;
    const REFRACT=0.2;               /* one strum is one onset: no new one within 0.2 s */
    const FLUX_MIN=opts&&opts.fluxMin!=null?opts.fluxMin:100, FLUX_K=opts&&opts.fluxK!=null?opts.fluxK:1.5;

    /* 20 bands from 100 Hz to 8 kHz, for the onset rule */
    const NB=20, bandK=[]; for(let b=0;b<=NB;b++) bandK.push(Math.max(1,Math.min(S/2-1,Math.round(100*Math.pow(80,b/NB)/sbinHz))));
    const bandHist=[];                /* recent {t, db[NB]} */
    const fluxHist=[];                /* recent {t, flux} */
    function frame(buf,t){
      const off=buf.length-N;
      /* the short window: is something new starting? Each band's level now against its
         lowest level over the last 0.15 s; the rises added up ("flux"). Steady noise
         (a fan, traffic, a hum) does not rise, so it does not count. */
      const ws=hann(S); let pAll=0;
      for(let i=0;i<S;i++){ const v=buf[buf.length-S+i]; sre[i]=v*ws[i]; sim[i]=0; pAll+=v*v; }
      fft(sre,sim);
      const db=new Float32Array(NB);
      for(let b=0;b<NB;b++){ let p=0; for(let k=bandK[b];k<Math.max(bandK[b]+1,bandK[b+1]);k++) p+=sre[k]*sre[k]+sim[k]*sim[k]; db[b]=10*Math.log10(p/Math.max(1,bandK[b+1]-bandK[b])+1e-14); }
      const allDb=10*Math.log10(pAll/S+1e-14);
      const dt=lastT==null?0.02:Math.max(0,Math.min(0.5,t-lastT)); lastT=t;
      if(floorAll==null||allDb<floorAll) floorAll=allDb; else floorAll+=3*dt;
      while(bandHist.length&&bandHist[0].t<t-0.2) bandHist.shift();
      let flux=0;
      if(bandHist.length){
        for(let b=0;b<NB;b++){ let lo=Infinity; for(const h of bandHist) if(h.t>=t-0.15&&h.t<=t-0.015&&h.db[b]<lo) lo=h.db[b]; if(lo!==Infinity&&db[b]>lo) flux+=Math.min(30,db[b]-lo); }
      }
      bandHist.push({t,db});
      while(fluxHist.length&&fluxHist[0].t<t-2) fluxHist.shift();
      const sorted=fluxHist.map(h=>h.flux).sort((a,b)=>a-b), med=sorted.length?sorted[sorted.length>>1]:0;
      fluxHist.push({t,flux});
      const level=allDb;            /* dB of full scale */
      const quiet=allDb<-62||allDb-floorAll<3;
      let onset=false;
      if(bandHist.length>3 && t-lastOnset>=REFRACT && allDb>-66 && flux>=Math.max(FLUX_MIN,med*FLUX_K)) onset=true;
      if(onset) lastOnset=t;
      const why=onset?{flux,med}:null;
      /* the long window: which notes are sounding */
      const wl=hann(N);
      for(let i=0;i<N;i++){ re[i]=buf[off+i]*wl[i]; im[i]=0; }
      fft(re,im);
      const spec=new Float32Array(N/2);
      for(let k=0;k<N/2;k++) spec[k]=10*Math.log10((re[k]*re[k]+im[k]*im[k])/(N*N)+1e-16);
      return {t,onset,level,quiet,spec,binHz,why,flux,chroma:quiet?null:chroma(spec,binHz)};
    }
    return {frame,size:N,sampleRate:sr,binHz};
  }

  /* Which of the 12 notes are sounding: the clear peaks between 75 and 2,000 Hz, each
     added to its note name, louder peaks counting more. */
  function chroma(spec,binHz){
    const k0=Math.max(2,Math.floor(75/binHz)), k1=Math.min(spec.length-3,Math.ceil(2000/binHz));
    let top=-200; for(let k=k0;k<=k1;k++) if(spec[k]>top) top=spec[k];
    const c=new Float64Array(12), R=Math.max(3,Math.round(30/binHz));
    for(let k=k0;k<=k1;k++){
      const v=spec[k];
      if(v<top-45||v<spec[k-1]||v<spec[k+1]) continue;
      let m=0,n=0; for(let j=k-R;j<=k+R;j++){ if(j<0||j>=spec.length||Math.abs(j-k)<2) continue; m+=spec[j]; n++; }
      if(v-m/n<8) continue;           /* not a clear peak above its neighbours */
      const a=spec[k-1], b=spec[k+1], d=(a-b)/(2*(a-2*v+b)||1);   /* the peak between two bins */
      const midi=midiOf((k+(isFinite(d)?Math.max(-0.5,Math.min(0.5,d)):0))*binHz);
      const near=Math.round(midi);
      if(Math.abs(midi-near)>0.35) continue;   /* between two notes: not a note */
      c[((near%12)+12)%12]+=Math.pow(10,(v-top)/40);   /* amplitude, gently squeezed */
    }
    let s=0; for(let i=0;i<12;i++) s+=c[i]*c[i]; s=Math.sqrt(s);
    if(!s) return null;
    for(let i=0;i<12;i++) c[i]/=s;
    return c;
  }

  /* A chord's expected sound: each string's note and its overtones (the 2nd, 3rd... up
     to the 6th), the overtones weaker. frets: low E to high E, null = not played. */
  function template(frets,decay){ const dk=decay||TEMPLATE_DECAY;
    const c=new Float64Array(12);
    (frets||[]).forEach((f,s)=>{ if(f==null) return; const m=OPEN_MIDI[s]+f;
      for(let h=1;h<=6;h++){ const pc=(m+Math.round(12*Math.log2(h)))%12; c[pc]+=Math.pow(dk,h-1); } });
    let n=0; for(let i=0;i<12;i++) n+=c[i]*c[i]; n=Math.sqrt(n)||1;
    for(let i=0;i<12;i++) c[i]/=n;
    return c;
  }
  function similar(a,b){ if(!a||!b) return 0; let s=0; for(let i=0;i<12;i++) s+=a[i]*b[i]; return s; }

  /* ---------- the drill: counting changes between two chords ----------
     Every look (about every 20 ms) the sound of the last 0.17 s is compared with the two
     chords. A look that is not clearly one of them (a muffled strum, the moment of the
     change, a voice, a noise) is left out rather than guessed. When the other chord is
     heard on 5 looks in a row (about a tenth of a second), that is one change; a word
     spoken over a ringing chord is too short to count. Tested on Joakim's own recorded
     strums: see the F12 notes in the requirements document.
       opts: {templates:[a,b], minScore, margin, hold}
       feed(frame) -> list of events: {type:"strum"}, {type:"chord", which, scores} (the
                      chord heard has changed or was first heard), {type:"change", count, which} */
  function changeCounter(opts){
    const T=opts.templates, MIN=opts.minScore!=null?opts.minScore:0.65, MARGIN=opts.margin!=null?opts.margin:0.08, HOLD=opts.hold||5;
    let current=-1, cand=-1, run=0, count=0, lastClear=-1;
    function feed(f){
      const out=[];
      if(f.onset) out.push({type:"strum",t:f.t});
      if(!f.chroma){ run=0; return out; }
      const scores=T.map(t=>similar(f.chroma,t)), b=scores[0]>=scores[1]?0:1;
      if(scores[b]<MIN||scores[b]-scores[1-b]<MARGIN){ run=0; return out; }
      if(b===current) lastClear=f.t;
      if(b===cand) run++; else { cand=b; run=1; }
      if(run>=HOLD && b!==current){
        out.push({type:"chord",which:b,scores,t:f.t});
        if(current>=0){ count++; out.push({type:"change",count,which:b,t:f.t}); }
        current=b; lastClear=f.t;
      }
      return out;
    }
    return {feed,get count(){return count;},get current(){return current;},get lastClear(){return lastClear;},reset(){ current=-1; cand=-1; run=0; count=0; lastClear=-1; }};
  }

  /* ---------- the chord check: one string at a time ----------
     The player holds the chord and picks each string, thickest first. For each pick
     it compares the sound just before with the sound after it, at the string's note and
     its overtones: a string that rings adds its note and keeps it; a muted string makes
     a short thud and adds little or nothing; a wrong note adds a different pitch.
       opts: {frets, sampleRate|binHz}
       feed(frame) -> events {type:"string", string, result:"rings"|"muted"|"wrong",
                              heard (note name or null), detail}, {type:"done"} */
  function stringCheck(opts){
    const frets=opts.frets, binHz=opts.binHz;
    const RING=opts.ring!=null?opts.ring:8, NEWNOTE=opts.newNote!=null?opts.newNote:9, THUD=opts.thud!=null?opts.thud:200;
    const strings=[]; frets.forEach((f,s)=>{ if(f!=null) strings.push({s,midi:OPEN_MIDI[s]+f}); });
    const hist=[]; let next=0, pending=null, done=false, faint=[], started=false, lastT=0, lastOn=0;
    const results={};
    function peakAt(spec,f,cents){
      const lo=Math.max(1,Math.floor(f*Math.pow(2,-cents/1200)/binHz)), hi=Math.min(spec.length-1,Math.ceil(f*Math.pow(2,cents/1200)/binHz));
      let m=-200; for(let k=lo;k<=hi;k++) if(spec[k]>m) m=spec[k]; return m;
    }
    /* a real peak within 40 cents of f (a local top standing 6 dB over the bins 3 to 6
       either side), or nothing: a loud note a semitone away leaks into f's bins, and that
       must not count as f */
    function realPeak(spec,f){
      const lo=Math.max(4,Math.floor(f*Math.pow(2,-40/1200)/binHz)), hi=Math.min(spec.length-7,Math.ceil(f*Math.pow(2,40/1200)/binHz));
      let m=-200; for(let k=lo;k<=hi;k++){ const v=spec[k]; if(v<spec[k-1]||v<spec[k+1]) continue; const side=Math.max(spec[k-3],spec[k+3],spec[k-6],spec[k+6]); if(v-side>=6&&v>m) m=v; }
      return m;
    }
    /* how much a note rose after the pick, at its first four partials (dB, the best two) */
    function rise(before,after,midi){
      const f0=hz(midi), r=[];
      for(let h=1;h<=4;h++){ const f=f0*h; if(f>3000) break; const a=realPeak(after,f); r.push(a<=-200?-30:a-Math.max(peakAt(before,f,45),-110)); }
      r.sort((a,b)=>b-a); return r.length>1?(r[0]+r[1])/2:r[0]||0;
    }
    /* the new pitch: the clear peak (standing 8 dB over the bins 3 to 6 either side, so
       not a ripple in the room's noise) that rose the most, between 70 and 1,400 Hz */
    function newPeak(before,after){
      const k0=Math.max(7,Math.floor(70/binHz)), k1=Math.ceil(1400/binHz); let best=null, bv=0;
      for(let k=k0;k<k1;k++){ const v=after[k]; if(v<after[k-1]||v<after[k+1]||v<-85) continue;
        if(v-Math.max(after[k-3],after[k+3],after[k-6],after[k+6])<8) continue;
        const d=v-Math.max(before[k-1],before[k],before[k+1]); if(d>bv){ bv=d; best=k; } }
      return best==null?null:{f:best*binHz,rise:bv};
    }
    const fits=(f,midi)=>[1,2,3,4].some(h=>Math.abs(midiOf(f/h)-midi)<0.5);
    function judge(out){
      const p=pending; pending=null; if(!p||!p.before||done) return;
      const A=p.after.length?p.after[Math.min(p.after.length-1,1)]:null, L=p.after.length>2?p.after[p.after.length-1]:null;
      const st0=strings[next];
      const r0=A?rise(p.before,A,st0.midi):0, np=A?newPeak(p.before,A):null;
      /* nothing new and no thud: not a pick (a breath, a knock, the room); kept in mind,
         so a string passed over after it was a quiet thud (muted), not a string not picked */
      if(r0<RING-2 && (!np||np.rise<NEWNOTE) && p.flux<THUD){ faint.push(p.t0); return; }
      /* the check starts on the first string that clearly rings: talk, a knock or a thud
         before it is not the first string */
      if(!started){
        let ok=r0>=RING;
        if(!ok && next+1<strings.length && A){ const r1=rise(p.before,A,strings[next+1].midi); ok=r1>=RING+4&&np&&fits(np.f,strings[next+1].midi); }
        if(!ok){ faint=faint.filter(t=>t>=p.t0-3); faint.push(p.t0); return; }
        started=true;
      }
      /* which string was picked: the next one, or the one after if its note is clearly what rose */
      let pick=next, r=r0;
      if(A && next+1<strings.length){ const r1=rise(p.before,A,strings[next+1].midi); if(r1>=RING+4 && r1>r0+8 && np && fits(np.f,strings[next+1].midi)){ pick=next+1; r=r1; } }
      const thud=faint.some(t=>t>=p.t0-1.6&&t<=p.t0-0.25);
      for(let j=next;j<pick;j++){ const res=thud?"muted":"skipped"; results[strings[j].s]={result:res}; out.push({type:"string",string:strings[j].s,result:res,detail:{faint:true}}); }
      faint=[];
      const st=strings[pick], f0=hz(st.midi);
      /* does the note keep ringing: its loudest partial from 0.3 to 0.5 s after the pick */
      let sustain=0;
      if(L&&A){ let best=-Infinity, bh=1; for(let h=1;h<=4;h++){ if(f0*h>3000) break; const v=peakAt(A,f0*h,45); if(v>best){ best=v; bh=h; } } sustain=peakAt(L,f0*bh,45)-best; }
      let result, heard=null;
      if(r>=RING && sustain>-12) result="rings";
      else if(np && np.rise>=NEWNOTE+6 && !fits(np.f,st.midi) && Math.abs(midiOf(np.f)-Math.round(midiOf(np.f)))<0.3 && (!L||peakAt(L,np.f,45)-peakAt(A,np.f,45)>-8)){
        /* a new pitch that keeps ringing, and is not this string's note: a wrong fret, or out of tune */
        result="wrong"; const m=midiOf(np.f); heard=NOTE_NAMES[((Math.round(m)%12)+12)%12]; }
      else result="muted";
      results[st.s]={result,heard,rise:Math.round(r),sustain:Math.round(sustain)};
      out.push({type:"string",string:st.s,result,heard,detail:{rise:Math.round(r),sustain:Math.round(sustain),flux:Math.round(p.flux)}});
      next=pick+1;
      if(next>=strings.length){ done=true; out.push({type:"done",results}); }
    }
    function feed(f){
      const out=[];
      if(done) return out;
      lastT=f.t; if(f.onset) lastOn=f.t;
      if(!pending && !f.onset){
        /* thuds and then 1.5 s with no pick: each thud was the next string, muted. Before any
           string has rung it takes 2 thuds, so one word or knock while getting ready is not a string */
        const th=faint.length?faint[faint.length-1]:null;
        if(th!=null && f.t-th>1.5 && (started||faint.length>=2)){
          const k=Math.min(faint.length,strings.length-next); faint=[]; started=true;
          for(let j=0;j<k;j++){ const st=strings[next]; results[st.s]={result:"muted"}; out.push({type:"string",string:st.s,result:"muted",detail:{thud:true}}); next++; }
          if(next>=strings.length){ done=true; out.push({type:"done",results}); return out; } }
        /* 6 s with nothing picked: the strings left were not heard, and the check ends */
        else if(started && f.t-lastOn>6){ for(let j=next;j<strings.length;j++){ results[strings[j].s]={result:"skipped"}; out.push({type:"string",string:strings[j].s,result:"skipped"}); } next=strings.length; done=true; out.push({type:"done",results}); return out; }
      }
      if(f.onset){
        /* a weaker onset soon after a pick is part of it */
        if(pending && f.t-pending.t0<0.3 && (f.flux||0)<=pending.flux){ /* keep */ }
        else {
          /* a stronger onset just after a weak one is the pick itself: the weak one was its start */
          if(pending && f.t-pending.t0<0.3) pending=null;
          if(pending) judge(out); if(done) return out;
          let before=null, nb=0;
          for(let i=hist.length-1;i>=0&&nb<3;i--) if(hist[i].t<=f.t-0.03){ const sp=hist[i].spec; if(!before) before=Float32Array.from(sp); else for(let k=0;k<sp.length;k++) if(sp[k]>before[k]) before[k]=sp[k]; nb++; }
          pending={t0:f.t,flux:f.flux||0,before,after:[],at:0};
        }
      } else if(pending){
        const age=f.t-pending.t0;
        if(age>=0.2&&age<=0.5&&(!pending.after.length||age-pending.at>=0.1)){ pending.after.push(f.spec); pending.at=age; }
        if(age>0.5) judge(out);
      }
      hist.push({t:f.t,spec:f.spec}); if(hist.length>8) hist.shift();
      return out;
    }
    /* frames heard before this check began (a restart after a result): they give the first
       pick its "before" */
    function prime(frames){ (frames||[]).forEach(f=>{ hist.push({t:f.t,spec:f.spec}); if(hist.length>8) hist.shift(); }); }
    return {feed,prime,strings,results,get next(){return done?null:strings[next].s;},get done(){return done;},get started(){return started;}};
  }

  /* ---------- the live microphone ---------- */
  function listen(onFrame,opts){
    opts=opts||{};
    if(typeof LGMic==="undefined") return Promise.reject(new Error("no microphone module"));
    let h=null, stopped=false;
    function stopTimer(){ if(h){ clearInterval(h); h=null; } }
    return LGMic.open({fftSize:16384,onEnd:r=>{ stopped=true; stopTimer(); if(opts.onEnd) opts.onEnd(r); }}).then(input=>{
      const e=ear(input.sampleRate), buf=new Float32Array(input.analyser.fftSize);
      h=setInterval(()=>{
        if(stopped||!input.read(buf)) return;
        let f; try{ f=e.frame(buf,input.ctx.currentTime); }catch(err){ if(window.LGOps&&LGOps.logError) try{LGOps.logError("hear",err)}catch(_){} return; }
        try{ onFrame(f); }catch(err){ if(window.LGOps&&LGOps.logError) try{LGOps.logError("hear: frame",err)}catch(_){} }
      },20);
      return {stop(){ stopped=true; stopTimer(); try{input.close();}catch(_){} },ear:e};
    });
  }

  const api={ear,chroma,template,similar,changeCounter,stringCheck,listen,fft,OPEN_MIDI,STRING_NAMES,NOTE_NAMES,hz,midiOf};
  if(typeof module!=="undefined"&&module.exports) module.exports=api;
  else root.LGHear=api;
})(typeof window!=="undefined"?window:this);
