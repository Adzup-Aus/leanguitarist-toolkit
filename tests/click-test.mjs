/* The app's click test (adzup-framework Framework/App_Build/Live_Test_Gate.md).
   Opens the app in a real browser (Chromium, phone size), fails on any script error
   from the app's own files, opens every screen and clicks every kind of control on
   it, then runs the main flows end to end (F6 routine and drill). Prints one row
   per control: control, what it did, pass or fail. Exit code 1 on any fail.

   Run:  node tests/click-test.mjs http://localhost:8000/        (local copy)
         node tests/click-test.mjs https://app.leanguitarist.com/ (live, read only)
   Needs the playwright package (npm i playwright; npx playwright install chromium).
   It never signs in, sends a code, or changes an account: it presses "Keep using it
   without signing in" and stays signed out. "Read only" on the live address means
   only this browser's own storage changes. */
const URL = process.argv[2] || "http://localhost:8000/";
const pw = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const chromium = pw.chromium || (pw.default && pw.default.chromium);

const rows = [], errors = [];
const row = (control, did, ok) => { rows.push({ control, did, ok }); };
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 375, height: 812 } })).newPage();
const own = u => !u || u.startsWith(URL) || u.startsWith(new globalThis.URL(URL).origin);
page.on("pageerror", e => errors.push("script error: " + e.message));
page.on("console", m => { if (m.type() === "error" && own((m.location() || {}).url)) errors.push("console: " + m.text()); });
page.on("dialog", d => d.dismiss());

async function settle(){ await page.waitForTimeout(250); }
/* Closes whatever a click opened: pop-ups, overlays, sheets, the sign-in screen. */
async function closeAll(){
  await page.keyboard.press("Escape").catch(() => {});
  await page.evaluate(() => {
    try { if (typeof closeMetronome === "function") closeMetronome(); } catch (e) {}
    try { if (typeof closeTuner === "function") closeTuner(); } catch (e) {}
    try { if (typeof paClose === "function") paClose(); } catch (e) {}
    try { if (typeof seqStop === "function") seqStop(); } catch (e) {}
    try { if (typeof closeSignin === "function") closeSignin(); } catch (e) {}
    try { if (typeof drCancel === "function" && typeof dr !== "undefined" && (dr.phase === "run" || dr.phase === "countin")) drCancel(true); } catch (e) {}
    document.querySelectorAll(".modal.show,.gate.show,#paOverlay.show,.sbpop.show").forEach(el => el.classList.remove("show"));
    const pa = document.getElementById("paOverlay"); if (pa) pa.style.display = "none";
  });
  await settle();
}

await page.goto(URL, { waitUntil: "load" }); await page.waitForTimeout(1500);
/* Netlify's review toolbar on preview addresses sits over the bottom bar; it is not part of the app */
await page.addStyleTag({ content: "[data-netlify-deploy-id],iframe[title='Netlify Drawer']{display:none!important}" });
const skip = page.getByText("Keep using it without signing in");
if (await skip.isVisible().catch(() => false)) { await skip.click(); row("Keep using it without signing in", "closed the sign-in screen", true); }
else row("Sign-in screen", "not shown (already seen on this browser)", true);
await settle();

/* Every screen: the 5 bottom buttons, and every tool on the Tools screen. */
const tabs = await page.evaluate(() => TABS.map(t => ({ id: t.id, label: t.label, nav: !!t.nav })));
for (const t of tabs) {
  if (t.nav) { await page.click("#nav-" + t.id); }
  else { await page.click("#nav-tools"); await settle(); await page.locator("#toolList .hm-tool").filter({ has: page.locator("b", { hasText: new RegExp("^" + t.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$") }) }).first().click(); }
  await settle();
  const ok = await page.evaluate(id => document.getElementById("t-" + id).classList.contains("active"), t.id);
  row((t.nav ? "Bottom bar: " : "Tools: ") + t.label, ok ? "opened its screen" : "did not open", ok);

  /* Every kind of control on the screen: one of each (same onclick function, same id
     pattern), so a list of 104 songs is tried once per kind of button, not 104 times.
     Each one is found again just before its click, because a click can redraw the screen. */
  const kindsJs = `(sec => { const seen = {}, out = [];
    sec.querySelectorAll("button, input[type=range], input[type=checkbox], select").forEach(el => {
      if (el.disabled || !el.offsetParent) return;
      const fn = (el.getAttribute("onclick") || "").split("(")[0].trim();
      const kind = fn ? fn + ":" + (el.innerText || "").trim().slice(0, 1).replace(/[0-9]/, "#") : (el.id ? "#" + el.id.replace(/[-_]?\\d+$/, "") : el.tagName + "." + el.className);
      if (seen[kind]) return; seen[kind] = 1; out.push({ kind, el, chip: el.classList.contains("chip") });
    }); return out.filter(x => !x.chip).concat(out.filter(x => x.chip)); })`;
  const kinds = await page.evaluate(([id, js]) => eval(js)(document.getElementById("t-" + id)).map(x => ({ kind: x.kind,
    name: (x.el.getAttribute("aria-label") || x.el.innerText || x.el.id || x.kind).trim().replace(/\s+/g, " ").slice(0, 50) })), [t.id, kindsJs]);
  for (const c of kinds) {
    /* never send anything: no sign-in, no reminder save, no code, no wiping the tracker */
    if (/openAcct|sendCode|saveRem|signOut|resetPractice/.test(c.kind)) { row(`${t.label}: ${c.name}`, "skipped: changes an account or wipes the tracker", true); continue; }
    const found = await page.evaluate(([id, js, kind]) => { const x = eval(js)(document.getElementById("t-" + id)).find(k => k.kind === kind);
      document.querySelectorAll("[data-ct]").forEach(e => e.removeAttribute("data-ct")); if (!x) return false; x.el.setAttribute("data-ct", "1"); return true; }, [t.id, kindsJs, c.kind]);
    if (!found) { row(`${t.label}: ${c.name}`, "not on the screen after the earlier clicks (screen changed state)", true); continue; }
    const before = errors.length;
    try {
      const el = page.locator('[data-ct="1"]');
      const tag = await el.evaluate(e => e.tagName + ":" + (e.type || ""));
      if (tag === "INPUT:range") await el.fill(String(await el.evaluate(e => Math.round((+e.min + +e.max) / 2))));
      else await el.click({ timeout: 3000 });
      await settle();
      const what = await page.evaluate(() => {
        const open = [...document.querySelectorAll(".modal.show,#paOverlay.show")].map(x => x.id || x.className);
        const g = document.getElementById("loginGate"); if (g && getComputedStyle(g).display !== "none") open.push("the account screen");
        return (document.querySelector(".tab.active") || {}).id + (open.length ? " + opened " + open.join(", ") : "");
      });
      row(`${t.label}: ${c.name}`, "clicked; now on " + what, errors.length === before);
    } catch (e) { row(`${t.label}: ${c.name}`, "could not click: " + e.message.split("\n")[0], false); }
    await closeAll();
    const back = await page.evaluate(id => document.getElementById("t-" + id).classList.contains("active"), t.id);
    if (!back) { await page.evaluate(id => switchTab(id), t.id); await settle(); }
  }
}

/* F6 flows: the routine runs step by step and logs its time; the drill saves a score and graphs it. */
await page.evaluate(() => { try { if (typeof rtClose === "function" && typeof rt !== "undefined" && rt) rtClose(); } catch (e) {} switchTab("home"); });
await settle();
const logged = () => page.evaluate(() => (JSON.parse(localStorage.getItem("lg_plog") || "[]")).filter(e => e.k === "routine").reduce((a, e) => a + e.s, 0));
const base = await logged();
try {
  await page.click("#rtHome"); await settle(); await page.click("#rtStart"); await settle();
  const steps = [];
  for (let i = 0; i < 4; i++) {
    steps.push(await page.locator(".f6-head h3").innerText());
    await page.evaluate(() => { rt.stepAt -= 30000; rtSave(); }); /* 30 seconds of practice on each step */
    await page.waitForTimeout(350);
    await page.click("#rtNext"); await settle();
  }
  const done = await page.locator("#rtDone").isVisible();
  const secs = (await logged()) - base;
  row("Routine: Start, 4 steps with Next step", `steps ${steps.join(", ")}; done screen ${done}; ${secs} s logged`, done && steps.join() === "Tune up,Chord changes,Strum,The song" && secs >= 120 && secs <= 130);
  await page.click("#rtClose"); await settle();
} catch (e) { row("Routine: full run", "failed: " + e.message.split("\n")[0], false); }
try {
  await page.evaluate(() => drillOpen("C-D", false)); await settle();
  const before = await page.locator(".f6-graph circle").count();
  await page.click("#drStart"); await page.waitForTimeout(4400);
  for (let i = 0; i < 5; i++) await page.locator("#drTap").dispatchEvent("pointerdown");
  await page.evaluate(() => { dr.endAt = Date.now() - 1; }); await page.waitForTimeout(400);
  const res = await page.locator("#drResult .f6-big").innerText();
  const after = await page.locator(".f6-graph circle").count();
  row("Drill: Start the minute, 5 taps, minute ends", `score ${res}; graph points ${before} -> ${after}`, res === "5" && after === before + 1);
} catch (e) { row("Drill: one minute", "failed: " + e.message.split("\n")[0], false); }

const fails = rows.filter(r => !r.ok).length + (errors.length ? 1 : 0);
console.log(`\nClick test on ${URL}\n\n| Control | What it did | Result |\n|---|---|---|`);
rows.forEach(r => console.log(`| ${r.control.replace(/\|/g, "/")} | ${r.did.replace(/\|/g, "/")} | ${r.ok ? "pass" : "FAIL"} |`));
console.log(`| Error log (app's own files) | ${errors.length ? errors.join("; ").replace(/\|/g, "/") : "no errors"} | ${errors.length ? "FAIL" : "pass"} |`);
console.log(`\n${rows.length} controls, ${fails ? fails + " failed" : "all passed"}`);
await browser.close();
process.exit(fails ? 1 : 0);
