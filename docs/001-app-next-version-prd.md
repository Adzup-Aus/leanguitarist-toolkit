# Requirements: the next version of the Lean Guitarist app

Approved by Cliff on 18 November 2026. The approved user experience is the clickable mock-up at
https://claude.ai/artifact/CSHYpJRggKWt74wA7aaXMv (version 3). Built under the `adzup-app-build`
skill (`Adzup-Aus/adzup-framework`, `Framework/App_Build/Feature_Into_Existing_App.md`) and the
App Build Principles (`Apps/App_Build_Principles_and_Execution.md` in the same repo).

**This document is the memory of the build.** Every build session starts from this file, not
from any chat. Each session updates the build tracker (section 6) before it ends.

## 1. What the app becomes

A free web app for every Lean Guitarist buyer this year, on the phone or the computer (no
iPhone or Android app). It works like a guitar coach: it listens while the player plays, reacts
on the beat, and leaves a short coach note after every exercise. There is no AI page and no AI
switch. Progress is saved to the player's account and is the same on every device.

Cliff's decisions, 18 November 2026:
- Free for everyone this year. No paywall in the app.
- Supabase on its free plan, kept awake by a daily n8n job.
- Reminders by email only, sent through Resend from leanguitarist.com and logged on the
  buyer's GHL contact. No text messages.
- AI built into the experience, during and after every exercise and drill.
- Microphone now. The camera comes later, as its own opt-in, after a privacy and legal check.
- Added: guitar and bass tuner, metronome, chord library with finger numbers, play-along
  backing track, record and listen back, a paid teacher review bought inside the app.
- The campfire-ready score and the streak stay. No levels, no points, no leaderboards.

## 2. What is there now (main, commit dd24661)

- One static file, `index.html` (about 1,000 lines), plus `sw.js`, `manifest.webmanifest` and
  icons, published by Netlify from `main` on every push.
- Tabs: Chords, Songs (105), Songbook, Strum, Practice (21-day tracker), Fingers (sore-finger
  timer), Ready (campfire checklist).
- Progress in the device's local storage: `ccf_practice`, `ccf_campfire`, `ccf_setlist`,
  `ccf_mysongs`.
- Emailed 6-digit code sign-in (Supabase `signInWithOtp` and `verifyOtp`) and a `progress`
  table sync with a merge on sign-in are written but switched off (`GATE_ON = false`, since
  1 September 2026). Supabase project `leanguitar` (`xoyatbnihfnbovnstewu`).
- supabase-js pinned to 2.112.4 (the `sb_publishable_` key needs 2.111.0 or newer).

## 3. The stack stays as it is

A static web app with no build step: HTML, CSS and plain JavaScript files, Supabase for
accounts and data, n8n for every timed job and every call to GHL, Resend, Baserow or an AI
model (principle 9: engine in n8n, app as the shell). New code goes into separate files
(`js/<feature>.js`, `css/app.css`) loaded by `index.html`, so a session reads only the files
its feature touches.

## 4. Data

Tables in the `leanguitar` Supabase project, each with row level security so a player reads
and writes only their own rows:

| Table | Holds | Written by |
|---|---|---|
| `progress` (exists) | Tracker, checklist, setlist, own songs, as JSON per user | The app |
| `access` | One row per buyer email, with what they own | n8n, from Baserow Buyers (table 857) every 30 minutes |
| `practice_log` | One row per exercise: date, kind, minutes, routine day | The app |
| `measurements` | One row per measured exercise: kind (strum, drill, tuning, chord check, take), the numbers (timing %, changes a minute, gaps, muted strings), tempo | The app |
| `reminders` | Time, days, time zone, skip-if-practised, on or off | The app; read by n8n |
| `coach_notes` | The note written after an exercise | n8n |

No sound is stored in Supabase. Takes the player keeps stay on their device.

## 5. Features, one session each

Each row is one build session. Features run in parallel in waves (below): the main session
starts every feature whose prerequisite features are already live. A session builds only its row.

| # | Feature | Done means (tested on the Netlify preview of its pull request) |
|---|---|---|
| F0 | Groundwork: move the CSS and each tab's script out of `index.html` into files, with no change in behaviour. Add the error log on the internal side and the running-cost log (principles 5 and 7) | Every tab works exactly as on the live app, on a phone and a computer, signed out |
| F1 | Sign-in switched on: buyer check against `access`, the "we saved what was on this phone" screen, progress synced. Needs the Supabase setup done first (section 7) | A test buyer signs in on two devices and sees the same ticks; a non-buyer email gets the friendly note; signed out still works |
| F2 | Email reminders: the settings screen, the `reminders` table, the n8n job (every 15 minutes, skips anyone who practised that day), sent through Resend, logged on the GHL contact | A test reminder arrives at the chosen time; one is skipped after practice; off switch works |
| F3 | Built and tested, signed out and signed in. The `practice_log` table was created 29 Nov 2026 (policies 2, trigger 1, row level security on). Outside check: 3 rounds used; waiting on Cliff's yes to merge (round 3: Grok passed, GPT-6.2 had 3 items: 2 fixed and tested after the round, 1 answered) | F3 build session, 25 Nov 2026 (wave 1, in parallel with F4, F5, F7) | [#12](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/12) | Signed out, yes: deploy-preview-12--leanguitar.netlify.app at 375 px on commits a78a5a2, 6517fea and cfac0b5. Home timer 71 s + Fingers timer 40 s = "2 minutes this week", streak 1; reload mid-run keeps the counted seconds; a 2-minute screen lock is counted (clock-based timer); a second tab does not cut a run; countdown to zero logs once; plan tick from Home gives streak 1 and 0 minutes, un-tick keeps that day, re-tick adds no duplicate; pause reads the clock; a run logged early by another tab gets only its rest on finish; a closed page's run is logged later, once; Resume after Pause. `node tests/f3-rules.test.js`: 24 of 24 (the examples in section 5a). Signed in, yes (29 Nov 2026, test buyer on deploy-preview-12 and the deploy's own address as two devices): a signed-out run joins the account and uploads; the second device shows it; its timer run and plan tick reach the first; F1 sync still saves within seconds while the timer runs; another account's row, a day over 60 days back, updates and deletes are refused; a non-buyer reads 0 rows and cannot add; a send that failed offline went through once when back online. Test user, rows and the temporary n8n workflow deleted. After round 3 (commit 03647f3): a page closed after a locked phone logs every second; recovery overlapping Pause loses nothing. Evidence: shared notes folder, `F3-evidence.md` | **Outside check:** round 1 (Adzup-Aus/leanguitarist-toolkit#12-F3-r1-a78a5a2, US$0.57) GPT-6.2 blocking on 6, Grok on 2: 6 fixed, 1 answered (Grok: `LS.set` only syncs `ccf_` keys), 1 open (signed-in sync untested). Round 2 (…-r2-6517fea, US$0.43) GPT-6.2 blocking on 4, Grok on 1: 3 fixed and tested in cfac0b5, 1 open (the same). Round 3 (…-r3-73e9bf2, US$0.41): Grok passed; GPT-6.2 blocking on 3: the page-close checkpoint and the recovery/Pause overlap fixed and tested in 03647f3 (not re-checked: 3 rounds used); a streak over 400 days stops growing (the app reads 400 days of history) answered, not changed: it cannot happen before 2028. Total check cost US$1.41. The fixes were made in this session, not a linked fix session: the app refuses to start a session on an automated turn while Cliff is away. **To finish:** (1) Cliff opens the Supabase SQL editor tab "Untitled query" (leanguitar) in the Chrome signed in as cliffcoelho@gmail.com, which holds `docs/sql/003-f3-practice-log.sql` (latest version), and presses Run; the last line should show policies 2, triggers 1, rls true. (2) Signed-in test with a test buyer on two devices (upload, read-back, a non-buyer refused, another account's row refused). (3) Round 3 of the outside check. (4) Merge queue (section 8) and live check. **Cliff's steps to try (preview, or the live app once merged):** 1. Press "Keep using it without signing in". 2. On Home press "Start 10 minutes", wait a minute, Pause: the clock shows the time left with Resume; "minutes this week" and the week chart go up and the streak shows 1. 3. Tools > Fingers, run its timer a little: Home adds those minutes. 4. Press "Tick day N done" on Home: the plan moves to the next day. 5. Progress: the score with its three parts (they add up to the total) and the 5-week calendar. No real-guitar steps for F3. **Where a new tool adds its entry (F4, F5, F7 and later):** the bottom bar is now 5 buttons, Home, Practice, Songs, Tools, Progress (Progress opens the existing Campfire Ready tab, `t-ready`). A tool adds (1) its `<section id="t-<id>" class="tab">` inside `<main>` in `index.html`, and (2) ONE entry in the `TABS` array in `js/core.js`: `{id:"<id>", label:"<Label>", parent:"tools", desc:"<one short line>", icon:`<svg path>`}`. It then shows as a card on the Tools screen, `switchTab("<id>")` opens it, and the bottom bar lights "Tools". No new bottom-bar button (entries with `nav:<n>` are the 5 buttons). A tool that runs a practice session logs its minutes with `plAdd(kind, seconds, routineDay)` from `js/practice-log.js` (kinds: timer, routine, drill, metronome, playalong, tuner, song), guarded with `typeof plAdd==="function"`. Chords, Strum, Songbook and Fingers are on the Tools screen. Files: `js/practice-log.js` (log, rules, sync), `js/home.js` (Home, Tools, progress card), `css/f3.css`, `tests/f3-rules.test.js`; small hooks in `index.html`, `js/core.js` (TABS, nav), `js/main.js`, `js/practice.js`, `js/ready.js`, `js/fingers.js` (timer now counts from the clock), `js/account.js`, `sw.js` ASSETS. Database: `docs/sql/003-f3-practice-log.sql` (`practice_log`). Rules: section 5a |
| F4 | Not started | | | | |
| F5 | Not started | | | | |
| F6 | Not started | | | | |
| F7 | Not started | | | | |
| F8 | Not started | | | | |
| F9 | Not started | | | | |
| F10 | Not started | | | | |
| F11 | Not started | | | | |
| F12 | Not started | | | | |

## 7. Setup outside the code (each job in a session of its own, started by the main session)

1. Resume the `leanguitar` Supabase project. Supabase's free plan allows only 2 active
   projects per owner, so the Insight Emails project was moved into our own Postgres server
   on 18 November 2026 to free the slot.
2. Custom email (SMTP) through Resend from leanguitarist.com, the 6-digit code in the email
   template, the site address and the redirect list. Cliff pastes the Resend key.
3. The n8n jobs: `access` list from Baserow every 30 minutes, the daily keep-alive. Cliff
   pastes the Supabase server key into n8n as `LEA112 | Supabase | app accounts`.

## 8. How each session works, so none runs long

- **One feature per session.** A session is started with a short brief: "Build F<n> from
  `docs/001-app-next-version-prd.md`". It reads this file, the files its feature touches and
  nothing else. It does not read old chats.
- **Its own branch and preview.** Branch `f<n>-<short-name>-impl` off `main`. Netlify builds a
  preview for the pull request; the session tests there, never on the live app.
- **Small steps, saved as it goes.** It commits after each working step, so nothing depends
  on a long conversation.
- **Tested, checked, reviewed, then merged.** It runs its "done means" test on the preview and
  records the result in the tracker, then the outside check by two other models (playbook
  section 7a), then Cliff's review on the preview. It merges only after all three.
- **Every report ends with a preview link and Cliff's review** (Cliff, 20 November 2026). Each
  stage session (F0, F1, ...) ends every report with the preview link for its change (the pull
  request's deploy preview), the live link once merged, and a short list of steps to try. Cliff
  reviews the user experience on the preview before the stage is merged and goes live, and his
  feedback is acted on before the merge. The session stays open, without the (F) title mark,
  until he has reviewed.
- **Issues found at the end of a stage go to a connected session** (Cliff, 20 November 2026).
  A new issue with the stage's feature, from its tests, the outside check's notes or Cliff's
  review, is fixed in a session the stage session starts as its own linked session, which
  reports back to the stage session. It is not fixed inside the stage session, and not parked
  in the tracker's Notes for a later stage.
- **It stops when the feature is done.** Anything unrelated it finds goes into the tracker's
  Notes for a later session. If a session gets long before its feature is done, it writes where
  it got to in the tracker and hands over to a fresh session.
- **In parallel, when the files don't overlap** (Cliff, 25 November 2026). The main session
  starts every feature whose prerequisite features are already live (the waves in section 5).
  Each session works in its own worktree, on its own branch and its own Netlify preview.
- **New files, not shared ones.** Each feature puts its code in `js/<feature>.js` and its
  styles in `css/<feature>.css`. It changes the shared files (`index.html`, `css/app.css`,
  `sw.js`, `js/main.js`, `js/data.js`) by as few lines as possible.
- **The merge queue.** When a feature has passed its tests, the outside check and Cliff's
  review, it brings its branch up to date with `main` and, if any shared file changed, runs its
  "done means" test again on the new preview. Then it sets the `sw.js` cache version to one
  more than the one on `main` at that moment (never earlier, and never set on the branch
  beforehand), merges, and checks the live app. If two are ready together, the first to finish
  its re-test merges first; the other brings its branch up to date again.
- **Own row only.** Each session edits only its own row of the build tracker (section 6).
- **Every session reports up the chain** (Cliff, 20 November 2026). Each session reports to
  the session that started it, and that session reports to the main session: a fix session to
  its stage session, each stage session to the build's main session. Cliff watches only the
  main session.
- **The main session only orchestrates** (Cliff, 20 November 2026). It starts sessions, checks
  what they report (pull request, preview, live app), brings Cliff decisions and keeps the plan
  page current. It does no build or setup work itself: Supabase, n8n, GHL, Resend and legal
  checks each go to a session of their own.

## Settled questions

Nothing needs confirmation. Settled:
- The teacher review price is US$47 a review (Cliff set it on 12 Nov 2026; row 451 in the
  Baserow Offers list; the US$19 and US$39-a-month prices were dropped that day). F11 uses the
  offer's checkout as it stands.
- App Pro is out of the paid offer test (dropped 12 Nov 2026; its page is gone). The app is free
  this year. Later it may be charged as an add-on, around US$5 a month (Cliff, 20 Nov 2026);
  that decision comes after launch.
