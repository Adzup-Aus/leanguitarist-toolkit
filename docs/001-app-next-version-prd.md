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
- Free for everyone this year. No paywall in the app. *Changed 26 and 29 November 2026: see
  "Free and paid plans" below.*
- Supabase on its free plan, kept awake by a daily n8n job.
- Reminders by email only, sent through Resend from leanguitarist.com and logged on the
  buyer's GHL contact. No text messages.
- AI built into the experience, during and after every exercise and drill.
- Microphone now. The camera comes later, as its own opt-in, after a privacy and legal check.
- Added: guitar and bass tuner, metronome, chord library with finger numbers, play-along
  backing track, record and listen back, a paid teacher review bought inside the app.
- The campfire-ready score and the streak stay. No levels, no points, no leaderboards.

### Free and paid plans (Cliff, 25, 26 and 29 November 2026)

Plan and mock-up: https://claude.ai/artifact/Gn838Rek1PCA7W6Qg86zsM (version 2.1).

- **Free version, every Core Chord Formula buyer who signs in:** the chord chart (G, C, D, Em
  with finger shapes) and the song library (104 songs arranged for the four chords, with chord
  order and strum). Everything else shows locked, with the upgrade.
- **The upgrade, for now, is the Song-a-Week Club** (Cliff, 26 November 2026), the paid monthly
  community membership: $1 for 7 days, then $12 a month until the player cancels, cancel any
  time with one email (Baserow Offers row 450). It unlocks every app feature. Later the app gets
  its own subscription as an add-on. Cliff: "it shouldn't affect n8n right now".
- **Founding members get every feature free** (Cliff, 29 November 2026), as the founding-member
  email promised: "the app stays free for you for as long as we run it". They are never shown
  the upgrade. Claim window closes 8 December 2026. Teacher reviews (F11) stay a separate paid
  extra for everyone.
- So the free version reaches buyers who do not claim founding membership by 8 December, and
  every new buyer. Until the free tier goes live, every buyer keeps every feature.
- The legal check runs on the upgrade screen, the delivery email line and the Start Here line
  before any of them goes live (a paid tier ends the "no legal checks while free" rule).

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
| `access` | One row per buyer email, with what they own, and (free tier) their plan: free, club or founding | n8n, from Baserow Buyers (table 857) every 30 minutes |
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
| F3 | Practice log, streak (2 rest days a week allowed), campfire-ready score, the new home screen | Minutes add up from the timers; streak and score match the example rules |
| F4 | Microphone permission screen, privacy settings, guitar and bass tuner | Tunes each string on a real guitar; "Not now" leaves tap mode working |
| F5 | Metronome (with tap tempo) and the chord library with finger numbers | Click stays on time at 40 to 200 beats a minute; every diagram shows finger numbers |
| F6 | The 10-minute routine from the 21-day plan, and the 1-minute chord-change drill with its graph | A full routine runs step by step; drill scores save and graph |
| F7 | Play-along: the app's own drum and bass loop under a song's chords, with a speed slider | Plays any library song's chords in time; no recording, melody or lyrics used |
| F8 | The live coach: strum timing on the beat line, cheers during play | Timing matches a click track within a few hundredths of a second |
| F9 | Coach notes after every exercise (numbers from the phone, words from an AI model through n8n and Kie), and "what your coach has seen improve" | A note appears within a few seconds; only numbers are sent |
| F10 | Record and listen back, takes kept on the device | Record, play back, keep, delete; nothing uploaded |
| F11 | Teacher review: "Send this take to a teacher" opens the GHL checkout; after payment and a yes, n8n sends the take to the teacher | Test purchase in GHL test mode; the take reaches the teacher; the purchase is logged for delivery. Waits on the price |
| F12 | String-by-string chord check, and the drill counting changes by ear (beta) | Finds a muted string on a real guitar |
| FT | Free and paid plans (section 1, "Free and paid plans"): the player's plan read on sign-in; the Chords and Songs tabs open for every buyer; every other tab, reminders and sync locked for free players, with the upgrade screen opening the Song-a-Week Club checkout in GHL; founding and club players see everything and are never shown the upgrade; the account screen shows the plan and how to cancel. The song list made one source: the duplicate "Take Me Home, Country Roads" removed from `js/data.js` (104 songs, the same list and chords as the Bonus Vault catalogue), and the catalogue printed from it | On the preview, three test buyers: a free one sees Chords and Songs open and every other tab locked, and the upgrade opens the club checkout; a club member and a founding member see every tab and no upgrade; the Songs tab shows 104 songs; the legal check has passed the upgrade screen |
| Later | Camera, as its own opt-in | After a privacy and legal check |

### Waves

Set 25 November 2026 (Cliff: "build out the maximum number of parallel sessions… speed up the
process of launch"). A feature starts once every feature named after it is live.

- **Wave 1:** F3, F4, F5, F7, and the free-tier plan.
- **Wave 2:** F6 (after F3 and F5), F10 (after F4), F8 (after F4 and F5), F12 (after F4), and
  the free-tier build (after Cliff's yes to the plan and the sign-in gate going live).
- **Wave 3:** F9 (after F6 and F8), F11 (after F10, the paid tier and a legal check).

**Launch** is the sign-in gate, F3, F4, F5, F6, F7, F10 and the free tier. F8, F9, F11 and F12
follow as improvements after launch.

While the app is free, features go live without the legal check (Cliff, 20 November 2026: no
one is paying for it, keep building). The check runs before the app is charged for, and before
any paid feature (F11) goes live.

## 6. Build tracker

Each session updates its own row when it ends.

| # | Status | Session | Pull request | Preview tested | Notes |
|---|---|---|---|---|---|
| F0 | Done, merged 18 Nov 2026 and live | F0 build session, 18 Nov 2026 | [#2](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/2) | Yes: deploy-preview-2--leanguitar.netlify.app beside app.leanguitarist.com, signed out, at 375 px and 1280 px. Same scripted walk-through on both gave identical results on every tab, and every element on every tab had the same position, size, font and colour. Ticks, checklist and setlist kept after a reload. Live app checked after merge: loads, no errors, old v6 cache replaced by v7 | Files: `css/app.css`; `js/ops.js`, `data.js`, `core.js`, one file per tab, `main.js` (start-up), loaded in that order. `sw.js` now fetches same-origin `.js` and `.css` fresh when online (cached copy offline), so a later deploy reaches returning players without a cache bump; add every new js/css file to `ASSETS` in `sw.js`. `js/ops.js` keeps the error log and running-cost log in memory and the console only (`LGOps.errors`, `LGOps.costSummary()`, `LGOps.copyLog()`); Supabase calls in `core.js` already log to it; F1 sends them on. Found, not fixed (same on live): the Songbook has no button to open "Add your own song", and saved own songs are not listed in the Songbook (`openAddSong` and `openMy` in `js/songbook.js` are never reached from the screen); a later session should add both. The chord pop-up shows a "moveable/barre shape" note, not a diagram, for chords with no stored shape (for example G# after a capo or transpose); F5 (chord library) can cover these |
| F1 | Done, merged 20 Nov 2026 and live. No legal checks while the app is free (Cliff, 20 Nov 2026) | F1 build session, 20 Nov 2026 | [#4](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/4) | Yes, on commit a01fa7b: deploy-preview-4--leanguitar.netlify.app as device A and the deploy's own address as device B (separate storage), at 800 px and 375 px. Signed out works and keeps ticks after a reload. Test buyer f1-test@leanguitarist.com signed in on both: each showed "We saved what was on this phone" with its own counts, then both showed the same 6 of 21 days, 3 campfire skills and setlist song; a tick on B reached A when A's tab came back into view. Reload keeps the session; sign-out on A left B signed in. f1-nonbuyer@leanguitarist.com got the buyer-list note, was signed out and saved nothing. A brand-new player inserted their own `progress` row, so no new policy was needed. Round 2, commit dbfe968 (after round 1 of the outside check): a clean device shows the saved screen with zero counts; ticks saved at the same time on both devices both reach the account, including a forced write clash; an un-tick and a tick made just before sign-out reach the other device; a failed sign-out says so and stays signed in; the non-buyer note again. Round 3, commit 9600194: with sign-out failing, the non-buyer note and the purchase-check error screen still let the player carry on signed out, and the next start finishes the sign-out. After round 3, commit e17d336: two tabs on one address keep each other's ticks; a background session refresh after choosing to stay signed out does not turn syncing back on; two-device ticks, un-tick, sign-out and the non-buyer note all pass again. Commit 4f9c49c adds Cliff's wording (20 Nov 2026): the privacy line under the email box linking to leanguitarist.com/privacy-policy, and the recent-purchase and info@leanguitarist.com line on the non-buyer note; re-tested on the preview at 375 px and 800 px (two devices, un-tick, sign-out, non-buyer). Live app checked after merge (merge commit 9e14086): loads with no errors, every tab renders, service worker on cache v8 (old caches gone), the sign-in screen with the privacy line shows once, and a test buyer signed in on app.leanguitarist.com, saw "We saved what was on this phone", synced and signed out. Test users, rows and the temporary n8n workflow deleted | Files: `js/account.js` (all sign-in and sync, moved out of `core.js`), sign-in screens in the `#loginGate` overlay, `sw.js` cache v8. The sign-in screen shows by itself once (`lg_signin_seen`). Saving is a three-way merge with a compare-and-set on `updated_at`, so devices never overwrite each other and un-ticks carry across (the last agreed copy is kept per user in `lg_sync_base:<user id>`). Outside check round 1 (Adzup-Aus/leanguitarist-toolkit#4-F1-r1-246da10, US$0.38): Grok passed, GPT-6.2 blocking on 5 items; 4 fixed, 1 answered (test codes came from the admin endpoint, as the brief set). Round 2 (…-r2-b5f457a, US$0.12): Grok passed, GPT-6.2 blocking on 3; 2 fixed (failed sign-out handling), 1 answered (a deliberate un-tick carries to the other device, or no signed-in player could ever un-tick or Reset). Round 3 (…-r3-f1ba4a1, US$0.39): Grok passed, GPT-6.2 blocking on 2 (two open tabs could erase a tick; a session refresh could restart syncing after a failed sign-out); both fixed and tested after the round in e17d336, not yet re-checked because the 3 rounds are used. Round 4 (…-r4-b267f11, covering those fixes and Cliff's wording) was refused by the check job's 3-round cap, which hands the decision to Cliff; Cliff had already said to keep building and put F1 live without coming back to him (20 Nov 2026), so F1 was merged on the session's own tests. Total check cost US$0.89. Test evidence and answers: the shared notes folder, `F1-evidence.md`. Fixed after F1 went live (pull request #6, 20 Nov 2026): (1) `progress` insert and update now also need the player's email on the buyer list (`public.is_buyer()`); tested on the preview: a signed-in non-buyer calling the table directly is refused (42501), a buyer still saves. (2) The daily n8n job "LEA112 | App - remove non-buyer accounts (daily)" (`8ORmvGr3C0IJV5E0`, 3:20am Brisbane) deletes accounts older than a day with no buyer-list row and no saved progress (database function `public.non_buyer_accounts()`, service role only; returns nothing if the buyer list has under 500 rows; the job stops if more than 100 are listed) and deletes app errors older than 60 days. (3) The Practice tab now says "Your progress saves on this device, and on every device you sign in on." (4) Every logged error is also sent to the Supabase table `public.app_errors` (insert only; batched, at most 20 per page load, each once); tested on the preview. Costs stay in the browser because every call is on Supabase's free plan; send them on when a paid call (F9 coach notes) arrives. Still open: 4 accounts made in July and August are not on the buyer list but have saved progress (one is Joakim's test account; three may be buyers who used another email), so the app now tells them their email isn't on the buyer list; the cleanup job leaves accounts with saved progress alone |
| F2 | Done, merged and live on app.leanguitarist.com (20 Nov 2026, after Cliff's yes). Since 24 Nov 2026 the reminders send from Cliff's own Resend account (see the Resend move at the end of this row). No legal checks while the app is free (Cliff, 20 Nov 2026) | F2 build session, 20 Nov 2026 | [#7](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/7) | Yes, on deploy-preview-7--leanguitar.netlify.app at 375 px, Brisbane time, with the n8n job live on its 15-minute timer. Test buyers on Resend's test inbox (delivered@resend.dev, delivered+f2b@, delivered+f2c@) in `access` as "Sam", and a GHL test contact. First commit: a reminder saved for 6:28 am was sent by the 6:30 run ("10 minutes today, Sam?" from Lean Guitarist <practice@leanguitarist.com>, delivered in Resend, row "sent", note on the GHL contact); after ticking practice day 1, one for 6:36 am was skipped; with the switch off, one for 6:50 am was not sent. Fixed head after round 2 (ef68f36), all in the app and on the normal 7:45 run: a fresh buyer's reminder saved for 7:43 am was delivered; a buyer whose practice tick failed to save had it saved on the device, sent on the next start with its own time, and was skipped; a reminder switched off was not sent. Also tested: a late-night reminder (11:58 pm Moscow) sent after midnight for the right day; a reminder keeps its saved time zone and offers the device's; controls lock while saving; a player not on the buyer list cannot read or write a reminder; one email a day even when the day mark is cleared (Resend refuses the repeat). After round 3 (abf0782): a failed practice save is retried while the app is open; a late older practice is kept as the previous day's. Evidence: shared notes folder, `F2-evidence.md` | Files: `js/reminders.js` (screen in the `#loginGate` overlay, opened from the account screen and a new card on the Practice tab; `notePractised()` on a practice tick, a campfire tick and the practice timer start, saved on the device until the server has it), CSS at the end of `css/app.css`, `sw.js` cache v9, one line in `js/account.js` each for the account-screen button and sending a saved practice time on session start. Database: `docs/sql/002-f2-reminders.sql`, applied 20 Nov 2026: `reminders` (one row per player; row level security for players on the buyer list only; players write only the settings, `saved` and the practised time; a trigger keeps the practised time within the last 24 hours, keeps the previous day's in `prev_practised_at`, stamps the settings time and refuses unknown time zones), `claim_due_reminders()` (reminders due in each player's own zone in the last 45 minutes, today or a late-night one from yesterday, buyers only; marks the local day handled so none goes twice; a time saved after it has passed starts the next chosen day) and `finish_reminder()`, both server key only. n8n: `LEA112 | App - practice reminders (every 15 min)` (`bTwOmNM9O7cJr8ro`, tag LEA112), listed in adzup-framework's Workflow_Inventory.md ([adzup-framework#420](https://github.com/Adzup-Aus/adzup-framework/pull/420)). The subject says "tonight" from 4 pm and "today" before. Outside check: round 1 (Adzup-Aus/leanguitarist-toolkit#7-F2-r1-78cbbfc, US$0.45) Grok passed, GPT-6.2 blocking on 6: 5 fixed, 1 answered (the brief names Resend's test address for delivery proof). Round 2 (…-r2-36c3383, US$0.17) Grok passed, GPT-6.2 blocking on 5, all fixed. Round 3 (…-r3-ef68f36, US$0.18) Grok passed, GPT-6.2 blocking on 2, both fixed and tested after the round in abf0782, not re-checked because the 3 rounds are used. Total check cost US$0.80. Resend: n8n has no LEA112 Resend login (the LEA112 key in Resend is Supabase's sign-in mailer), so the job sends with `INS71 | Resend | send email`, the shared login the Buyers jobs already use for Lean Guitarist; a dedicated `LEA112 | Resend | app reminders` login needs Cliff to paste a new key. Resend move (24 Nov 2026, Cliff, 20 Nov 2026: "don't use the INS71 login"): the job's "Send with Resend" step now uses `LEA112 \| Resend \| practice reminders` (`SjSEsZBDHqsxsjRu`), a sending-only key on Cliff's Resend Pro account limited to leanguitarist.com (key made and pasted by Cliff; leanguitarist.com was already verified there). No other step changed; the job stays live on its 15-minute timer and LEA112 no longer uses `INS71 \| Resend \| send email`. Tested on the normal 2:45 pm Brisbane run (execution 1734100): a test buyer on delivered+resendmove@resend.dev got "10 minutes today, Sam?", delivered in Resend (id 01a20bdf-21c1-7d59-9f04-f7af75a09c81), row "sent"; test buyer, its rows and the temporary helper job removed (no GHL test contact was needed). Inventory: [adzup-framework#431](https://github.com/Adzup-Aus/adzup-framework/pull/431). Fixed after the stage in a linked fix session (20 Nov 2026, commits f006363 and ed35ada, database part applied in the Supabase SQL editor that day): (1) one-click turn-off: the email footer keeps the line on switching it off in the app and adds "Or turn off these reminders with one click", plus List-Unsubscribe / List-Unsubscribe-Post headers; the link carries a per-player token signed by the database (`reminders_off_token()`, secret made by the database in `private.app_secrets`, row level security on) and goes to the job's webhook `lea112-reminders-off`, which calls `turn_off_reminders()` and shows "Reminders are off" (a mail scanner that only opens the link turns nothing off; a forged token gets "This link didn't work"). (2) a failed send is claimed again by the next runs while its time is within the 45 minutes, at most 3 tries a day (`send_tries`), same idempotency key (if the first send had in fact gone, Resend replays its answer and sends nothing, and the job then writes no second GHL note). (3) GHL: `POST /contacts/{id}/notes` still works; GHL marks it deprecated until "v4" and names `/notes` as its successor, but `/notes` answers 404, so the job keeps the contact path. (4) the n8n job's description is set (255 characters), tag LEA112 kept. Tested on the preview with four fresh test buyers (delivered+f2fix1 to 4@resend.dev) on the normal timer (8:45 am to 9:45 am Brisbane runs): a reminder arrived with the link and headers and the link turned it off; a reminder whose first send failed was sent on the retry; a retry of an email that had already gone sent nothing new and wrote no second GHL note; after 3 tries the next run left it alone; a reminder was skipped after a practice tick; a reminder switched off was not sent; the mail app's one-click POST turned reminders off. Evidence: shared notes folder, `F2-fixes-evidence.md` |
| F3 | Not started | | | | |
| F4 | Done, merged 25 Nov 2026 and live (merge commit b7b97e3, cache v11), under Cliff's overnight rule of 25 Nov 2026 (merge on the session's own tests plus the outside check; Cliff reviews on the live app in the morning). Open items after 3 check rounds: only "no real guitar on a real phone yet", which is Cliff's review below; the round 3 items (choice lost when storage is blocked, a dismissed browser prompt counted as a yes, Listen starting sound inside the tap) were fixed and tested in 784351e but not re-checked by the models. **Cliff's steps on the live app (phone, guitar in hand):** 1. app.leanguitarist.com, Chords tab, Tuner card at the top. 2. Read the microphone screen, Allow microphone, then Allow in the browser's box. 3. Play the low E string and let it ring; turn the peg until it says In tune! and the E gets a tick; do all six. 4. Microphone button (top right), switch Use the microphone off, Done; tap any string and hear its note. 5. In a private tab: Tuner, Not now, tap the strings and listen | Tested on the preview; outside check 3 rounds used (round 3 items fixed and tested, not re-checked); waiting for Cliff's yes on the preview before merging (his brief for this session, 25 Nov 2026) | F4 build session, 25 Nov 2026 | [#14](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/14) | Yes, on deploy-preview-14--leanguitar.netlify.app, commit 784351e (main with F7 merged in), at 375 px and 1280 px, Chrome driven by Playwright. No real guitar here: the microphone was fed generated plucked-string recordings (14 partials, stretched overtones, weak fundamental, decay, noise, a little mains hum) through Chrome's fake microphone, so the app used its real `getUserMedia` path. Guitar: all six strings found by Auto and ticked in order, "All 6 strings in tune" (readings 0 to +3 cents). Bass: all four, "All 4 strings in tune". Every string (6 guitar, 4 bass) played 30 cents flat, then sharp, then in tune: "Too low. Tighten..." then "Too high. Loosen..." then "In tune!" and its tick. "Not now": the browser is never asked; tap mode plays each string's note (A = 110 Hz), bass too; reopening goes straight to tap mode. Also: privacy switch off stops the microphone at once and the tuner falls back to tap mode; leaving the app stops it ("Paused"); Back, Escape and the phone's back button close it; blocked microphone explains how to allow it; a late browser answer after "Not now" or Back changes nothing; one microphone however often Listen is pressed; short blips never tick; a chosen string stays chosen; ticks reset on each opening; iPhone-like "sound needs a tap" path; storage blocked; a dismissed browser prompt is not a yes. 54 flow checks a width, all pass. Pitch finder alone: 240 cases in Node, all pass. Not tested: a real guitar on a real phone, and hearing the tap-mode notes (Cliff's steps above). Live app checked after merge: cache v11 only, service worker in control, every tab opens, play-along (F7) and the tuner both load, the generated guitar recording ticked all six strings on app.leanguitarist.com, and the flow checks pass on the live address | Files: `js/mic.js` (shared microphone), `js/tuner.js`, `css/f4.css`; `index.html` +4 lines (stylesheet, the Tuner card at the top of the Chords tab, two scripts), `sw.js` +3 lines in `ASSETS` (cache version bumped only at merge). `js/main.js` unchanged. **Entry point:** `openTuner()` (also `LGTuner.open()` and the address `#tuner`); F3's home screen can call it with one line; the Chords-tab card is `<button class="rmcard tncard" onclick="openTuner()">`. **`js/mic.js` for F8, F10 and F12:** `LGMic.state()` ("ask", "notnow", "ready", "off", "blocked", "unsupported"); `LGMic.ask({title,text})` shows our permission screen then the browser's and resolves true once the microphone may be used (at once if it already may; "Not now", a background tap or Escape resolve false and are remembered); `LGMic.open({fftSize,onEnd})` gives `{ctx, analyser, sampleRate, read(Float32Array), close()}` on one shared raw stream (no echo cancelling, noise clean-up or auto gain; never connected to the speakers); `onEnd(reason)` fires with "hidden" (player left the app), "off" (switched off) or "ended"; it rejects with AbortError if the player left while it was starting; `LGMic.openPrivacy()`; `LGMic.cancel()` (a tool closing hides its screen); `LGMic.onChange(fn)`. Only the choice is kept (`localStorage` `lg_mic`, not synced, in memory too). The `measurements` table is not used (no tuning numbers are saved). Opening the tuner stops F7's play-along. Outside check: round 1 (Adzup-Aus/leanguitarist-toolkit#14-F4-r1-2e6b4c4, US$0.17) GPT-6.2 blocking on 6, Grok on 2: 7 fixed, 1 answered (a real guitar is Cliff's review). Round 2 (…-r2-23833c9, US$0.50) GPT-6.2 on 3, Grok on 1: late browser answers after backing out and the no-tap start fixed; real guitar answered. Round 3 (…-r3-7ac73d8, US$0.21) GPT-6.2 on 2, Grok on 2: storage-blocked choice, a dismissed browser prompt counted as yes, and the iPhone tap path for Listen fixed and tested in 784351e, not re-checked because the 3 rounds are used; real guitar answered. Total check cost US$0.88. Evidence, answers and screenshots: shared notes folder, `F4-evidence.md`, `F4-replies-round2/3/4.md`, `F4-shots/`. Found, not F4: the live page has a PostHog snippet inserted by Netlify (not in the repo) whose config request answers 404 on every load |
| F5 | Done, merged 25 Nov 2026 and live (merge commit af0449d, cache v12), checked on app.leanguitarist.com: service worker on cache v12 (old caches gone), all 7 tabs render, 26 chord diagrams on the Chords tab all with finger numbers, the Songbook G# pop-up has its barre diagram, and the metronome plays from the Metronome button and stops when closed (the only console errors are PostHog's own 404 and 401, not app files). Merged under Cliff's overnight rule of 25 Nov 2026 (merge on the session's own tests plus the outside check; Cliff reviews on the live app). Two small open items from the last check round go to a linked fix session (Notes) | F5 build session, 25 Nov 2026 (wave 1, in parallel with F3, F4, F7) | [#13](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/13) | Yes, on deploy-preview-13--leanguitar.netlify.app at 375 px, signed out. Final head before merge: commit 79be9e0 (after merging F4 and F7 from main), on top of the round 1 fixes in 566a061. **Click timing:** measured at the app's audio output with an AudioWorklet (the exact sample of each click, 48 kHz), with the page kept busy (40 ms of blocking work every 150 ms). On 566a061 there were also 200 ms stalls every 700 ms at 120 and 200. At 40, 60, 80, 100, 120, 140, 160, 180 and 200 beats a minute, every gap was within 0.033 ms of the target (1 to 2 samples), 8 gaps a tempo. Locally, 200 ms stalls every 700 ms at 60, 120 and 200 lost no beat (worst 0.021 ms). The same run on 79be9e0 (after merging F4 and F7): worst 0.033 ms at 140, 0.021 ms at every other tempo. **Metronome:** tap tempo (taps 500 ms apart set 120; slower than 40 or faster than 200 clamp to the limit with a note), beats in a bar (2, 3, 4, 6), louder first beat, strum along on the eighths (G, C, D, Em). A strum change while playing keeps the beat (all gaps 600.000 ms at 100). Stop silences sounds already booked (5 tries at 200: 0 sounds after Stop). Tempo changes while playing. Closing the sheet stops the click. **Diagrams:** all 26 on the Chords tab show finger numbers. 322 chord names were checked (every root with flats, 15 kinds, slash chords, every Songbook chord transposed -6 to +6): each gets a diagram with a finger number on every fretted string. All 84 pairs of 12 roots and 7 kinds use their own kind and play only that chord's notes. The Songbook pop-up for G# (G transposed +1) shows a 4th-fret barre diagram with numbers, not the old note. Every tab renders, and the new files are in the service worker's cache. **F7 on the shared clock:** play-along runs on LGClock through F7's adapter on 79be9e0: 9 eighth-note ticks in 3 s at 80, as expected. Evidence: shared notes folder, `F5-evidence.md` and `F5-shots/` | Files: `js/clock.js`, `js/metronome.js`, `js/chordlib.js`, `css/f5.css`; `js/chords.js` (Chords tab: fingered diagrams, tap for finger by finger, the chord library "The next chords", 22 chords). Shared files: `index.html` (f5.css link, 3 script tags before F7's and F4's, the hook, and the Chords intro now says "Tap a chord to see where each finger goes, or press Hear"), `js/songbook.js` (2 lines: the chord pop-up uses `chordPopBody()` and `hearChord()`), `sw.js` (4 files in `ASSETS`, cache v12 at merge). **Metronome entry point:** `openMetronome()` (also `LGMetronome.open()`). The one-line hook is the "Metronome" button in the Chords tab heading in `index.html` (`<div class="f5-openrow"><button class="btn ghost" onclick="openMetronome()">Metronome</button></div>`), just above F4's Tuner card; F3's home screen can move it. Settings stay on the device (`lg_metro`, not synced). **Shared clock (`window.LGClock`, `js/clock.js`) for F6, F7, F8:** `const c = LGClock.create({bpm, beatsPerBar, subdivision, onSchedule(tick), onTick(tick)})`. `onSchedule` is called up to 250 ms ahead: start sounds at `tick.time` (AudioContext seconds) and book them into `c.output`, or wrap core.js calls in `c.withOutput(() => { strum(...); pluck(...); chuck(...) })`, so `c.stop()` silences everything already booked within 10 ms. `onTick` is called on screen at about `tick.time`, for lights. `tick = {time, index, beat, bar, sub, downbeat, bpm}`. `c.start()` (first tick 60 ms later; returns its time), `c.stop()`, `c.setBpm(n)` (from the next tick, no jump; 20 to 300), `c.setBeatsPerBar(n)`, `c.setSubdivision(n)` (while running, from the next beat, so the beat grid never moves; count a pattern position as `(bar*beatsPerBar+beat)*subdivision+sub`), `c.running`, `c.bpm`, `c.beatsPerBar`, `c.subdivision`, `c.output`, `c.context`, `c.now()`, `c.secondsPerTick()`, `c.nearest(audioTime)` -> `{tick, offset}` (offset in seconds, negative = early; keeps the last 128 ticks, for F8's strum timing). `LGClock.click(time, "accent"|"beat"|"sub", dest)`; `LGClock.now()`. It uses the app's shared AudioContext and `master` from `core.js`, and a Web Worker timer every 25 ms (setInterval fallback). After a stall longer than the 250 ms look-ahead it skips the missed beats rather than bursting them late. **Chord library (`js/chordlib.js`):** `chordShape(name)`, `chordDiagram(name)`, `chordFingerLines(name)`, `chordPopBody(name)`, `hearChord(name)`, `openChordDetail(name)`. 27 stored open shapes with fingerings (`CHORD_LIB`), plus moveable E- and A-shape barre shapes for any root in major, m, 7, m7, maj7, sus2 and sus4. This covers the F0 note: G# and other chords after a capo or transpose now get a diagram. Other kinds (dim, 9, add9, 6) show the closest major or minor chord with a note; only an unreadable name keeps the old "moveable/barre shape" note. `core.js` `chordSVG()` is no longer used by any screen (left in place). **Outside check:** round 1 (#13-F5-r1-b8ae7bb, US$0.17): Grok passed; GPT-6.2 blocking on 5, of which 4 were real and fixed in 566a061 (longer look-ahead, Stop silences booked sound, strum change keeps the beat, open Amaj7) and 1 was done (tests on the new head). A duplicate round 1 (#13-F5-r1-d6395ba) was logged from a request whose answer timed out on the Mac, so the next round counted as round 3. Round 3 (#13-F5-r3-566a061, US$0.57): open items, none touching saved data, sign-in, privacy, security or cost limits, so merged under the rule. (1) GPT-6.2: a tick up to 50 ms late after a page stall of an exact length plays late instead of being skipped; fix: skip any tick already in the past. (2) GPT-6.2: holding −/+ with two fingers at once can leave the tempo changing after release; fix: track one pointer per button and clear on close. (3) Grok said the skip after a long stall can play late or jump a beat; checked: after a skip the next tick is set at or after now, with the same timing value, so only the overlap with (1) is real. (Grok withdrew its other item itself.) (1) and (2) go to a linked fix session. Total check cost US$0.74 (two round 1s and round 3). **Cliff's steps to try (live app):** 1) Open app.leanguitarist.com; the Chords tab shows G, C, D and Em with numbers 1 to 3 in the dots. 2) Tap the C diagram: "1 index on the B string, 1st fret" and so on, Hear it. 3) Scroll to "The next chords", tap F: a red bar for the barre, numbers 1 to 4. 4) Songbook > Amazing Grace > Transpose +1 > tap G#: a diagram at the 4th fret with numbers. 5) Chords tab > Metronome > Play: a steady click, the first beat higher. Try +/−, the slider, Tap tempo (tap 4 times), 3 beats in a bar, Strum along Folk Roll on C. Stop. Not tested: a real phone (the iPhone silent switch mutes the app's sound, as for the existing Hear buttons) |
| F6 | Not started | | | | |
| F7 | Done, merged 25 Nov 2026 (merge commit e59ecda) and live, checked on app.leanguitarist.com: service worker on cache v10 (old caches gone), all 7 tabs render, 105 Play along links, "Knockin' on Heaven's Door" played by real click with steps exactly 0.375 s at 80 bpm, chords G then D on the bar, Stop and close work, no errors. Merged under the overnight rule (Cliff, 25 Nov 2026) after 3 outside-check rounds; the open items from round 3 are fixed and tested but not re-checked by the models (listed in Notes) | F7 build session, 25 Nov 2026 (fixes for round 1 in linked session "F7 fix: outside-check round 1 items"; fixes for round 3 made in the stage session, because the app does not start sessions from automatic turns and Cliff was away) | [#11](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/11) | Yes. Final head 73b565b on deploy-preview-11--leanguitar.netlify.app, signed out. "Wake Me Up When September Ends" (Ballad) by real click: chords G, D, Em, C in order on beat 1. Moving from 50 to 140 bpm just after a bass note starts ends that note before the next downbeat. A 600 ms stall plays nothing late and stays on the beat grid. Pitch check over all 105 songs: 1,110 bass notes on the bar's root or fifth, 2,178 guide strums on the bar's chord shape, 0 mismatches. On 05d4305: "Knockin' on Heaven's Door" by real click, steps exactly 0.375 s at 80 bpm and 0.250 s at 120 bpm, chords G, D, C in order. All 105 Play along buttons open their own song and play their chords in order. Stop silences queued notes. Count-in toggled mid-play does not shift the bar. The adapter for F5's shared clock was tested locally with F5's js/clock.js (PR #13). Evidence: shared notes folder, `F7-evidence.md`, `-r2`, `-r3`, `-r4` | Files: `js/playalong.js`, `css/f7.css`; one line in `js/songs.js` (the "Play along" link, `data-k` so titles with apostrophes work), two lines each in `index.html` and `sw.js` ASSETS, `sw.js` cache v10. Sounds are made in the browser: drums, bass on the chord root and fifth, and a quiet guide strum in the song's strum pattern. One chord per bar of 4 beats. Only `progression` and `strum` are read from `js/data.js`: no recording, melody or lyrics. Timing: the built-in look-ahead scheduler `PAFallbackClock` (skips missed steps after a stall); `paClock()` switches to F5's `LGClock.create` through an adapter once `js/clock.js` is loaded. Each Play has its own output gain, so Stop silences notes already queued. Outside check: round 1 (…#11-F7-r1-b27a4d7) Grok passed, GPT-6.2 blocking on 4, all fixed (plus the apostrophe link). Round 2 (…-r2-0176b89) Grok passed, GPT blocking on 3; the client timed out, so its comment was not posted. Round 3 (…-r3-05d4305) Grok passed, GPT blocking on 3: bass ringing past a downbeat after a speed-up, the built-in scheduler playing missed steps late after a stall, and no check that bass and guide pitches match the chords. All three were fixed and tested in 73b565b; not re-checked, because the 3 rounds are used. None touches saved data, sign-in, privacy, security or cost limits, so F7 was merged under section 8. Check cost about US$0.25. Not checked: listening on a real phone; offline after the cache bump. Found, not F7: the older song play and star buttons on the Songs tab break for the 11 titles with an apostrophe (same inline quoting), live before F7. **Steps for Cliff on app.leanguitarist.com:** (1) Open the Songs tab. (2) On "Knockin' on Heaven's Door" tap "▶ Play along". (3) Tap Play along: 4 clicks, then drums, bass and a soft strum, with the chord box lighting on each bar. Strum along. (4) Move the speed slider while it plays. (5) Turn Guide chords off and play the chords yourself; try Drums or Bass off. (6) Tap Stop, then close with the ×. (7) Try a slow song (for example "Wake Me Up When September Ends") and an Island song (for example "What I Got") |
| F8 | Not started | | | | |
| F9 | Not started | | | | |
| F10 | Not started | | | | |
| F11 | Not started | | | | |
| F12 | Not started | | | | |
| FT | Planned 29 Nov 2026 (Cliff's yes to the plan: club upgrade 26 Nov, founding members free 29 Nov). Starts after the sign-in gate is live; the go-live time is Cliff's call | | | | Needs confirmation before the build: how the app learns each player's plan with no n8n change (Cliff, 26 Nov). The `access` copy job (n8n `WvxWqs9KksQIG7fd`) may already carry what each buyer owns from Baserow Buyers; the founding-member tag ("app founding member") and the club subscription live in GHL. If neither reaches `access` today, a change to that job goes to Cliff first |

## 7. Setup outside the code (each job in a session of its own, started by the main session)

1. Resume the `leanguitar` Supabase project. Supabase's free plan allows only 2 active
   projects per owner, so the Insight Emails project was moved into our own Postgres server
   on 18 November 2026 to free the slot.
2. Custom email (SMTP) through Resend from leanguitarist.com, the 6-digit code in the email
   template, the site address and the redirect list. Cliff pastes the Resend key.
3. The n8n jobs: `access` list from Baserow every 30 minutes, the daily keep-alive. Cliff
   pastes the Supabase server key into n8n as `LEA112 | Supabase | app accounts`.
4. Free tier, telling buyers (no third place to look): one line each in the Core Chord Formula
   delivery email and the Start Here lesson in the members' portal (m.leanguitarist.com) naming
   the app as the place for the chord chart and the songs, with its address and "sign in with
   the email you bought with". Written by `adzup-email-marketing` and `adzup-product-delivery`,
   checked by `adzup-legal`, sent or published only on Cliff's yes. Wording rules: "arranged
   for" the four chords, never "use only"; no lyrics; "$9", never "US$".

## 8. How each session works, so none runs long

- **One feature per session.** A session is started with a short brief: "Build F<n> from
  `docs/001-app-next-version-prd.md`". It reads this file, the files its feature touches and
  nothing else. It does not read old chats.
- **Its own branch and preview.** Branch `f<n>-<short-name>-impl` off `main`. Netlify builds a
  preview for the pull request; the session tests there, never on the live app.
- **Small steps, saved as it goes.** It commits after each working step, so nothing depends
  on a long conversation.
- **Tested, checked, then merged; Cliff reviews on the live app** (Cliff, 25 November 2026:
  "make this the standard process for all app builds moving forward so we make maximum
  progress in the shortest time without requiring my constant input"). It runs its "done
  means" test on the preview and records the result in the tracker, then the outside check by
  two other models (playbook section 7a). It merges once both pass; the outside check stands in
  for Cliff's review of the preview. Cliff reviews on the live app afterwards, and anything he
  wants changed goes to a linked fix session. Cliff can still ask for a review before merging
  on any feature; that feature then waits for him, and its session stays open, without the (F)
  title mark, until he has reviewed.
- **After 3 rounds of the outside check with open items,** the session merges only if its own
  tests pass and no open item touches saved data, sign-in, privacy, security or cost limits,
  and lists the open items in its tracker row. Otherwise it marks its row "Stopped:" with the
  reason and stops.
- **Every report ends with the live link and steps to try** (and the preview link while it is
  not merged yet), and goes up to the session above, then to the main session.
- **Issues go to a connected session** (Cliff, 20 November 2026). A new issue with the stage's
  feature, from its tests, the outside check's notes or Cliff's review on the live app, is
  fixed in a session the stage session starts as its own linked session, which reports back to
  the stage session. It is not fixed inside the stage session, and not parked in the tracker's
  Notes for a later stage.
- **It stops when the feature is done.** Anything unrelated it finds goes into the tracker's
  Notes for a later session. If a session gets long before its feature is done, it writes where
  it got to in the tracker and hands over to a fresh session.
- **In parallel, when the files don't overlap** (Cliff, 25 November 2026). Every feature whose
  prerequisite features are already live (the waves in section 5) builds at once; the others
  wait on their own (below). Each session works in its own worktree, on its own branch and its
  own Netlify preview.
- **The whole build is started up front** (Cliff, 25 November 2026). After Cliff approves the
  plan, the main session starts every remaining feature's session in one go, while Cliff is
  present, because sessions cannot be started from automatic turns later. The app runs at most
  5 sessions at once and starts about 10 per message from Cliff; whatever does not fit goes on
  cards for Cliff to click.
- **Waiting sessions.** A feature whose prerequisite features are not live yet runs a
  background wait (Bash `run_in_background`, never a foreground sleep). The wait reads the
  build tracker (section 6) on `main` every 10 minutes and exits when every prerequisite's row
  starts with "Done", or when any starts with "Stopped". Then the session builds. If a
  prerequisite stopped, it marks its own row "Stopped: waiting on F<n>" and stops.
- **Always held for Cliff's yes:** emails or messages to buyers, live payments or paid
  features, new paid services or logins, spending beyond the outside checks and a feature's
  stated cost cap, and keys or passwords.
- **Keeping it running unattended.** The main session asks the app to keep the Mac awake and
  schedules a report for when Cliff returns: what is live, with steps to try; the steps that
  need a real guitar or a real device; what stopped and why; the spend; and what waits on him.
  Cliff leaves the Mac plugged in with the lid open and the Claude app running.
- **New files, not shared ones.** Each feature puts its code in `js/<feature>.js` and its
  styles in `css/<feature>.css`. It changes the shared files (`index.html`, `css/app.css`,
  `sw.js`, `js/main.js`, `js/data.js`) by as few lines as possible.
- **The merge queue.** When a feature has passed its tests and the outside check, it brings its branch up to date with `main` and, if any shared file changed, runs its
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
- App Pro is out of the paid offer test (dropped 12 Nov 2026; its page is gone). Later the app
  gets its own subscription as an add-on, around US$5 a month (Cliff, 20 and 26 Nov 2026); for
  now its paid features come with the Song-a-Week Club (section 1, "Free and paid plans").
- Founding members get every feature free (Cliff, 29 Nov 2026).
