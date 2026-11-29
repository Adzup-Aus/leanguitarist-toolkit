/* The strum picture: six strings seen from above and a pick that keeps swinging like a
   strumming hand: down through the strings on a down strum, up on an up strum, and lifted
   over them when the hand comes back without strumming. It brushes the strings (and they
   shake) only when the pattern strums; on a missed strum it passes over them, faded,
   with "Miss: keep moving"; a muted strum ("x") gives a short "chk". A row of the 8
   steps with "1 & 2 & 3 & 4 &" lights the current one. Cliff chose this picture on
   30 Nov 2026 (idea 3 with Slow and Step, https://claude.ai/artifact/51iP2P71rjzAiuE65vjNLY).

   It draws only; the caller makes the sound. The picture follows the same clock as the
   sound: for every step the caller books, it calls view.mark(time, step, secondsPerStep)
   with the step's AudioContext time, so the pick crosses the strings when the strum is heard.

   const v = LGStrumVis.create(canvas, { steps: PATTERNS[i].steps, compact: false });
   v.mark(time, step, spt)   a step booked at `time` (step counts eighths from the start;
                             the pattern step is step % 8)
   v.start() / v.stop()      start drawing in time / stop and draw the resting picture
   v.once(time, step, spt)   Step mode: one strum swung through, then the pick rests
   v.setSteps(steps), v.redraw(), v.destroy()
   LGStrumVis.settings()     {view:"me"|"mirror", hand:"R"|"L"} (this device only, lg_strumvis)
   LGStrumVis.set(key, val)  changes a setting and redraws every picture */
(function(){
  const KEY = "lg_strumvis";
  const COUNT = ["1","&","2","&","3","&","4","&"];
  const C = { red:"#d30e0f", blue:"#003c98", ink:"#141414", muted:"#6b6258", line:"#e3ddd6", soft:"#fbf9f6",
              ghost:"#b9ada0", wood:"#e9d3ad", hole:"#3a2a1c", neck:"#8a5a35", fret:"#cdb38a", string:"#9b8f80", mute:"#7d746a" };
  const views = new Set();
  let cfg = read();
  function read(){
    let s = {};
    try { s = (typeof LS !== "undefined" ? LS.get(KEY, {}) : JSON.parse(localStorage.getItem(KEY) || "{}")) || {}; } catch (e) { s = {}; }
    return { view: s.view === "mirror" ? "mirror" : "me", hand: s.hand === "L" ? "L" : "R" };
  }
  function save(){ try { if (typeof LS !== "undefined") LS.set(KEY, cfg); else localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }
  const still = () => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };

  /* the time the listener hears now, on the app's audio clock */
  function heardNow(){
    const c = (typeof ctx !== "undefined" && ctx) ? ctx : null;
    if (!c) return null;
    return c.currentTime - (c.outputLatency || c.baseLatency || 0);
  }

  function rr(g,x,y,w,h,r){ g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath(); }
  function arrow(g,x,y,s,dir,col,alpha,outline){
    g.save(); g.globalAlpha = alpha; g.translate(x,y); if (dir === "U") g.rotate(Math.PI);
    g.beginPath(); g.moveTo(-s*0.22,-s*0.5); g.lineTo(s*0.22,-s*0.5); g.lineTo(s*0.22,s*0.05); g.lineTo(s*0.45,s*0.05);
    g.lineTo(0,s*0.5); g.lineTo(-s*0.45,s*0.05); g.lineTo(-s*0.22,s*0.05); g.closePath();
    if (outline) { g.setLineDash([4,3]); g.lineWidth = 2; g.strokeStyle = col; g.stroke(); } else { g.fillStyle = col; g.fill(); }
    g.restore();
  }
  function cross(g,x,y,s,col,alpha){
    g.save(); g.globalAlpha = alpha; g.strokeStyle = col; g.lineWidth = Math.max(3, s*0.14); g.lineCap = "round";
    g.beginPath(); g.moveTo(x-s*.32,y-s*.32); g.lineTo(x+s*.32,y+s*.32); g.moveTo(x+s*.32,y-s*.32); g.lineTo(x-s*.32,y+s*.32); g.stroke(); g.restore();
  }
  const handDir = i => i % 2 === 0 ? "D" : "U";   // down on the beat, up on the "and"
  /* the way the pick crosses the strings on step n: the strum's own direction (some patterns
     strum down on an "and" or up on a beat), else the hand's natural one (a miss, a muted chk) */
  const dirOf = (steps, n) => { const d = steps[mod8(n)]; return d === "D" || d === "U" ? d : handDir(mod8(n)); };
  const hits = d => d === "D" || d === "U" || d === "x";
  const label = d => d === "D" ? "Down" : d === "U" ? "Up" : d === "x" ? "Chk (muted)" : "Miss: keep moving";
  const mod8 = n => ((Math.floor(n) % 8) + 8) % 8;

  function glyph(g,d,i,x,y,s,lit){
    if (d === "x") { cross(g,x,y,s,lit ? "#fff" : C.red, 1); return; }
    if (d !== "D" && d !== "U") { arrow(g,x,y,s,handDir(i),lit ? "#fff" : C.ghost,lit ? 0.95 : 0.8,true); return; }
    arrow(g,x,y,s,d,lit ? "#fff" : (d === "U" ? C.blue : C.ink),1,false);
  }

  /* where the pick is at step position pp: y from -1 (above the low E) to 1 (below the high e),
     0 on the middle string; down: moving down; touch: brushing the strings; i: nearest step */
  function motion(steps, pp){
    const k0 = Math.floor(pp), f = pp - k0, d0 = dirOf(steps, k0), d1 = dirOf(steps, k0 + 1), s0 = d0 === "D" ? 1 : -1;
    const same = d0 === d1, w = (same ? 2 : 1) * Math.PI;
    const i = mod8(pp + 0.5);
    return { y: s0 * Math.sin(w * f), down: s0 * Math.cos(w * f) >= 0, i, touch: hits(steps[i]) && !(same && f > 0.3 && f < 0.7) };
  }
  function draw(v){
    const cv = v.canvas, r = window.devicePixelRatio || 1, w = cv.clientWidth;
    if (!w) return;
    const compact = v.compact, hS = compact ? 104 : 176;
    const cw = (w - 16) / 8, h = hS + 10 + (cw - 4) + 16;
    if (cv._w !== w || cv._r !== r || cv._h !== h) { cv.width = Math.round(w*r); cv.height = Math.round(h*r); cv.style.height = h + "px"; cv._w = w; cv._r = r; cv._h = h; }
    const g = cv.getContext("2d"); g.setTransform(r,0,0,r,0,0); g.clearRect(0,0,w,h);
    const steps = v.steps, p = v.pos(), live = p !== null, pp = live ? p : (v.rest != null ? v.rest : 0.22);
    // my view, right-handed: the neck points to my left; the mirror (a teacher facing me) and left-handed each flip it
    const neckLeft = (cfg.view === "me") === (cfg.hand === "R");

    /* the guitar: body, soundhole, the end of the neck, six strings, low E on top */
    const cy = hS/2, sp = Math.min(20, hS/8.5);
    g.fillStyle = C.wood; rr(g,0,0,w,hS,10); g.fill();
    const hx = neckLeft ? w*0.40 : w*0.60;
    g.fillStyle = C.hole; g.beginPath(); g.arc(hx, cy, hS*0.27, 0, Math.PI*2); g.fill();
    g.fillStyle = C.neck; g.fillRect(neckLeft ? 0 : w*0.86, cy - sp*3.3, w*0.14, sp*6.6);
    g.fillStyle = C.fret; g.fillRect(neckLeft ? w*0.14 : w*0.86 - 3, cy - sp*3.3, 3, sp*6.6);
    let amp = 0, mute = false;
    if (live && !still()) {
      for (let b = Math.floor(pp); b >= Math.floor(pp) - 6; b--) {
        const d = steps[mod8(b)];
        if (d === "D" || d === "U") { amp = Math.exp(-(pp - b) * 1.6) * (compact ? 3 : 4.5); break; }
        if (d === "x") { if (pp - b < 0.6) { amp = Math.max(0, 1.2 - (pp - b) * 2); mute = true; } break; }
      }
    }
    const names = ["E","A","D","G","B","e"];
    for (let j = 0; j < 6; j++) {
      const y = cy + (j - 2.5) * sp;
      g.strokeStyle = mute && amp > 0 ? C.mute : C.string; g.lineWidth = 2.4 - j*0.28; g.beginPath();
      for (let x = 0; x <= w; x += 4) { const a = amp * Math.sin((x/w)*Math.PI) * Math.sin(x*0.22 + pp*9 + j); if (x === 0) g.moveTo(x, y + a); else g.lineTo(x, y + a); }
      g.stroke();
      if (!compact) { g.fillStyle = C.muted; g.font = "700 9px 'Open Sans', sans-serif"; g.textAlign = neckLeft ? "right" : "left";
        g.fillText(names[j], neckLeft ? w - 4 : 4, y + 3); }
    }

    /* the pick crosses the middle string exactly on each step's time, in that step's direction
       (dirOf). From one step to the next it swings half a cycle when the direction changes
       (down, then up), and a whole cycle when it does not (down, then down): then it crosses
       the strings once more half way, lifted, the way the hand comes back up without strumming. */
    const A = sp * 4.1, mo = motion(steps, pp), y = cy + A * mo.y;
    const x = neckLeft ? hx + w*0.2 : hx - w*0.2;
    const i = mo.i, d = steps[i], touch = mo.touch;
    g.save(); g.strokeStyle = "rgba(20,20,20,.18)"; g.setLineDash([3,5]); g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(x, cy - A); g.lineTo(x, cy + A); g.stroke(); g.restore();
    const goingDown = mo.down;
    arrow(g, x + (neckLeft ? 28 : -28), y, compact ? 16 : 22, goingDown ? "D" : "U", touch ? (goingDown ? C.ink : C.blue) : C.ghost, touch ? 0.85 : 0.8, !touch);
    g.save(); g.translate(x, y); g.globalAlpha = touch ? 1 : 0.42; g.fillStyle = touch ? C.red : "#8d8378";
    const k = compact ? 0.8 : 1;
    g.beginPath(); g.moveTo(-11*k,-9*k); g.quadraticCurveTo(0,-16*k,11*k,-9*k); g.quadraticCurveTo(9*k,6*k,0,13*k); g.quadraticCurveTo(-9*k,6*k,-11*k,-9*k); g.fill();
    if (!touch) { g.setLineDash([3,3]); g.strokeStyle = "#5d554c"; g.lineWidth = 1.2; g.stroke(); }
    g.restore();

    /* what was just heard, in words: the same step the count row lights (the pick's look
       above is set by the step it is nearest, so it fades as it swings into a miss) */
    const hn = live ? mod8(pp) : i, hd = steps[hn];
    const txt = COUNT[hn] + "  " + label(hd);
    g.font = (compact ? "700 11px" : "700 13px") + " 'Open Sans', sans-serif";
    const tw = g.measureText(txt).width + 16, bx = neckLeft ? w*0.17 : w*0.83 - tw;
    g.fillStyle = "rgba(255,255,255,.88)"; rr(g, bx, 6, tw, compact ? 19 : 22, 8); g.fill();
    g.fillStyle = hits(hd) ? C.ink : C.muted; g.textAlign = "left"; g.fillText(txt, bx + 8, compact ? 20 : 22);

    /* the count row */
    const top = hS + 10, cur = live ? mod8(pp) : -1;
    for (let n = 0; n < 8; n++) {
      const cx = 8 + cw*n + cw/2, lit = n === cur, s = steps[n];
      g.fillStyle = lit ? C.red : C.soft; g.strokeStyle = lit ? C.red : C.line; g.lineWidth = 1;
      rr(g, cx - cw/2 + 2, top, cw - 4, cw - 4, 7); g.fill(); g.stroke();
      glyph(g, s, n, cx, top + (cw - 4)/2, cw*0.55, lit);
      g.fillStyle = lit ? C.red : C.muted; g.font = "600 11px 'Open Sans', sans-serif"; g.textAlign = "center";
      g.fillText(COUNT[n], cx, top + cw + 9);
    }
  }

  function create(canvas, o){
    o = o || {};
    const v = {
      canvas, compact: !!o.compact, steps: (o.steps || ["D","-","D","U","U","D","U","-"]).slice(0, 8),
      marks: [], playing: false, oneShot: false, rest: null, raf: 0,
      /* where the pick is now, in eighth steps; null when nothing is playing */
      pos(){
        if (!v.playing || !v.marks.length) return null;
        const t = heardNow(); if (t === null) return null;
        let m = null;
        for (let k = v.marks.length - 1; k >= 0; k--) if (v.marks[k].time <= t) { m = v.marks[k]; break; }
        if (!m) return null;   // the first booked step has not been heard yet (count-in, start delay)
        const p = m.step + (t - m.time) / m.spt;
        if (v.oneShot && p >= m.step + 0.5) { v.rest = m.step + 0.5; v.playing = false; v.oneShot = false; return null; }
        return Math.min(p, m.step + 1.5);   // after a stall the pick waits for the next booked step
      },
      mark(time, step, spt){
        if (!(spt > 0)) return;
        v.marks.push({ time, step, spt }); if (v.marks.length > 48) v.marks.shift();
      },
      start(){ v.playing = true; v.oneShot = false; v.rest = null; loop(); },
      stop(){ v.playing = false; v.oneShot = false; v.marks = []; v.rest = null; if (v.raf) cancelAnimationFrame(v.raf); v.raf = 0; draw(v); },
      once(time, step, spt){ v.marks = []; v.mark(time - spt * 0.5, step - 0.5, spt); v.playing = true; v.oneShot = true; v.rest = null; loop(); },
      setSteps(steps){ v.steps = (steps || v.steps).slice(0, 8); draw(v); },
      redraw(){ draw(v); },
      destroy(){ v.stop(); views.delete(v); }
    };
    function loop(){
      if (v.raf) return;
      const f = () => {
        v.raf = 0;
        if (!v.canvas.isConnected) { views.delete(v); return; }
        try { draw(v); } catch (e) { if (window.LGOps && LGOps.logError) LGOps.logError("strum picture", e); return; }
        if (v.playing) v.raf = requestAnimationFrame(f);
      };
      v.raf = requestAnimationFrame(f);
    }
    views.add(v);
    draw(v);
    return v;
  }

  function redrawAll(){ views.forEach(v => { if (!v.canvas.isConnected) views.delete(v); else { v.canvas._w = 0; draw(v); } }); }
  window.addEventListener("resize", redrawAll);
  window.LGStrumVis = {
    create, COUNT, motion,
    settings(){ return Object.assign({}, cfg); },
    set(key, val){ if (key === "view") cfg.view = val === "mirror" ? "mirror" : "me"; if (key === "hand") cfg.hand = val === "L" ? "L" : "R"; save(); redrawAll(); }
  };
})();
