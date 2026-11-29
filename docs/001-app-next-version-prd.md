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
- **The upgrade is the Lean Guitarist Club** (Cliff, 30 November 2026, replacing the Song-a-Week
  Club of 26 November): $1 for 7 days, then $19 a month until the player cancels, cancel any time
  (Baserow Offers row 450). Every lock in the app shows the same club card. It unlocks every app
  feature and the lesson library (section 1, "The Lean Guitarist Club library"). Later the app gets
  its own subscription as an add-on. Cliff: "it shouldn't affect n8n right now".
- **Founding members get every feature free** (Cliff, 29 November 2026), as the founding-member
  email promised: "the app stays free for you for as long as we run it". They are never shown
  the upgrade. Claim window closes 8 December 2026. Teacher reviews (F11) stay a separate paid
  extra for everyone.
- So the free version reaches buyers who do not claim founding membership by 8 December, and
  every new buyer. Until the free tier goes live, every buyer keeps every feature.
- The legal check runs on the upgrade screen, the delivery email line and the Start Here line
  before any of them goes live (a paid tier ends the "no legal checks while free" rule).

### The Lean Guitarist Club library (Cliff, 29 and 30 November 2026)

Plan and mock-up, approved by Cliff on 30 November 2026 ("Yes, all three picks"):
https://claude.ai/artifact/WLmUPnbE5pZCb7MhrxWCTa (version 1.1).

- **What it is:** Joakim Groesvik's video course as a library inside the app, with the weekly
  live class replays and new training made from the library on their own shelves. Each lesson
  has its video (Bunny Stream), a done tick, "Practise this" into the app tool it maps to, and
  its printables. Progress saves to the player's account.
- **Club only.** The library, replays and new training open only while the player's club
  membership is active. Founding members and Core Chord Formula buyers keep the app tools they
  have and see the library locked with the club card, "Join the Lean Guitarist Club, $1 for 7
  days, then $19 a month" (Cliff, 29 November 2026: "they still have to pay the $19 a month").
- **Cliff's decisions, 30 November 2026:** (1) the app is the library, and the members' portal
  (m.leanguitarist.com) links to it rather than holding a second copy of the videos; (2) lesson 1,
  "Tuning your guitar", is open to every signed-in buyer as a free taster; (3) one club card, the
  Lean Guitarist Club, on every lock in the app (it replaces the Song-a-Week Club upgrade in FT).
- **More lessons mapped to tools over time,** so the library "can become more and more
  interactive" (Cliff): a mapping is one field on the lesson card, never a code change.
- **Held from the library:** the six title pairs that look like duplicates (51 and 52, 53 and 54,
  55 and 56, 57 and 58, 59 and 61, 60 and 62) until the intake session compares the videos, and
  lessons 35 and 78 (commercial songs) until the legal check passes them. The 7 Zoom assessments
  stay in the Coaching Room, never in the club.
- **Running cost** (US$ a month, confirm at checkout): about 1.20 at 25 members, 3.90 at 100 and
  18.30 at 500, almost all Bunny Stream delivery; Supabase, Netlify and n8n add nothing.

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
| `access` | One row per buyer email, with what they own, and (free tier) their plan: free, club or founding. A row is the app key. Club: `club_until timestamptz null` (the club is open while it is later than now) and `club_status text null` ('trial', 'active', 'cancelled', 'past_due'; account screen wording only). Every club member has a row, club-only buyers included. Agreed with the club sale session 29 Nov 2026; the two columns are added on Cliff's yes in that session; until then the app reads a missing column or a null as "not in the club" | n8n `WvxWqs9KksQIG7fd`, from Baserow Buyers (table 857) and the GHL club subscription, every 30 minutes and on the club join workflow's "run now" webhook |
| `practice_log` | One row per exercise: date, kind, minutes, routine day | The app |
| `measurements` | One row per measured exercise: kind (strum, drill, tuning, chord check, take), the numbers (timing %, changes a minute, gaps, muted strings), tempo | The app |
| `reminders` | Time, days, time zone, skip-if-practised, on or off | The app; read by n8n |
| `coach_notes` | The note written after an exercise | n8n |
| `lessons` | One row per library item: shelf (course, replay, training), level, order, skill, title, exercise label, seconds, summary, practice tool and its setting, printables, published, free taster. The Bunny video id is in a column players cannot read | n8n, from the lesson cards in Baserow |
| `lesson_progress` | One row per player and lesson: last position, seconds watched, done date | The app |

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
| F7 | Play-along: the app's own drum and bass loop under a song's chords, with a speed slider | Plays any library song's chords in time; no recording, melody or lyrics used Fixed 29 Nov 2026 in the click test pull request ([#20](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/20)), found by its first full run: on the Songs tab, Play and Star did nothing and raised a script error for the 11 songs with an apostrophe in the title or artist (for example "Knockin' on Heaven's Door", "Free Fallin'", Guns N' Roses), because the song key went into a single-quoted inline `onclick` and `encodeURIComponent` leaves `'` as it is. Both buttons now read the key from `data-k` (`this.dataset.k`), as the Play along button already did |
| F8 | The live coach: strum timing on the beat line, cheers during play | Timing matches a click track within a few hundredths of a second |
| F9 | Coach notes after every exercise (numbers from the phone, words from an AI model through n8n and Kie), and "what your coach has seen improve" | A note appears within a few seconds; only numbers are sent |
| F10 | Record and listen back, takes kept on the device | Record, play back, keep, delete; nothing uploaded |
| F11 | Teacher review: "Send this take to a teacher" opens the GHL checkout; after payment and a yes, n8n sends the take to the teacher | Test purchase in GHL test mode; the take reaches the teacher; the purchase is logged for delivery. Waits on the price |
| F12 | String-by-string chord check, and the drill counting changes by ear (beta) | Finds a muted string on a real guitar |
| FT | Free and paid plans (section 1, "Free and paid plans"): the player's plan read on sign-in; the Chords and Songs tabs open for every buyer; every other tab, reminders and sync locked for free players, with the upgrade screen showing the Lean Guitarist Club card (FC's card, one card on every lock); founding and club players see everything and are never shown the upgrade; the account screen shows the plan and how to cancel. The song list made one source: the duplicate "Take Me Home, Country Roads" removed from `js/data.js` (104 songs, the same list and chords as the Bonus Vault catalogue), and the catalogue printed from it | On the preview, three test buyers: a free one sees Chords and Songs open and every other tab locked, and the upgrade opens the club checkout; a club member and a founding member see every tab and no upgrade; the Songs tab shows 104 songs; the legal check has passed the upgrade screen |
| FC | Club lock (section 5b): read `access.club_until` and `club_status` on sign-in and when the app comes back into view (`LGClub.isMember()`, `LGClub.until()`); the club card and its sheet, opening https://offers.leanguitarist.com/club/ until the club sale session gives the checkout link; after the player returns from checkout, "Your club access is on its way", checking again every 20 seconds for about 3 minutes, then "it can take up to 30 minutes"; the account screen shows the club and its end date. A missing column or a null is "not in the club". Adds its screens to the click test | On the preview, three test buyers: a club member sees the club open; a founding member and a Core Chord Formula buyer see the club card; a member whose `club_until` has passed is locked again on the next return to the app; the card opens the club page; signed out still works; the legal check has passed the card and the account wording |
| FL | Library, player and progress (section 5b): a Lessons button in the bottom bar (6 buttons); the library by level (8 levels of 10, course order) and by skill, with filters; the lesson screen with the Bunny Stream player; done at 90% watched or by hand; the Today's lesson card on Home; the shelves for class replays and new training; tables `lessons` and `lesson_progress`; the database function that returns a signed player address only to a club member (or for the free taster); the n8n copy of the lesson cards from Baserow; lesson 1 open to every signed-in buyer | A member plays a lesson to 90% and it ticks; the tick shows on a second device; a non-member's request for a video address is refused, except lesson 1; a copied player address stops working after 6 hours; duplicates and lessons 35 and 78 are not shown; the click test reaches the library signed out |
| FP | Practice links and printables (section 5b): "Practise this" on each mapped lesson, opening its tool already set (tempo, chord, song); printables per lesson from private storage with signed links | Every mapped lesson opens its tool in the right state; a member opens a printable, a non-member cannot; a lesson with no mapping shows no button |
| Later | Camera, as its own opt-in | After a privacy and legal check |

### Waves

Set 25 November 2026 (Cliff: "build out the maximum number of parallel sessions… speed up the
process of launch"). A feature starts once every feature named after it is live.

- **Wave 1:** F3, F4, F5, F7, and the free-tier plan.
- **Wave 2:** F6 (after F3 and F5), F10 (after F4), F8 (after F4 and F5), F12 (after F4), and
  the free-tier build (after Cliff's yes to the plan and the sign-in gate going live).
- **Wave 3:** F9 (after F6 and F8), F11 (after F10, the paid tier and a legal check).
- **Club library:** FC (after the two club columns are on `access`, on Cliff's yes in the club
  sale session), FL (after FC, and the first lesson cards in Baserow and videos on Bunny Stream
  from the intake session), FP (after FL, and the printables from the intake session).

**Launch** is the sign-in gate, F3, F4, F5, F6, F7, F10 and the free tier. F8, F9, F11 and F12
follow as improvements after launch.

While the app is free, features go live without the legal check (Cliff, 20 November 2026: no
one is paying for it, keep building). The check runs before the app is charged for, and before
any paid feature (F11) goes live.

## 5a. F3 example rules: practice log, streak and campfire-ready score

Written by the F3 session (25 November 2026) from the mock-up (home: "day streak, 2 rest days
left", "campfire-ready score"; progress: "streak (2 rest days a week allowed)"). The code is
`js/practice-log.js`; `node tests/f3-rules.test.js` checks every example below.

- **Minutes.** Every run of the practice timer (on Home and on the Fingers screen; one timer)
  is logged with the seconds it counted, from Start to Pause, the end of the countdown, or the
  page closing. Several runs on one day add up. Minutes are shown rounded to the nearest minute.
  Other tools add their own sessions later with `plAdd(kind, seconds, routineDay)`.
- **A practised day** has at least 1 minute on the timer, or a day of the 21-day plan ticked
  done that day. An un-tick does not take back that day's practice. Days are the device's own
  calendar days.
- **The streak** counts practised days going back from today. In each Monday-to-Sunday week, up
  to 2 days without practice inside the streak are rest days and keep it going; a third day off
  in the same week ends it. Today never counts against it, because the day is not over. "Rest
  days left this week" is 2 minus the rest days already used this week.
- **The campfire-ready score**, 0 to 100: the campfire checklist 60 points (ticked of 19), the
  21-day plan 20 points (days done of 21), and the last 7 days' practice 20 points (70 minutes,
  10 a day, is full marks). Each part is rounded to a whole number and the score is their sum. When the live coach (F8) measures strum timing, it can take a share
  of these points; that change is F8's.

Examples (25 November 2026 is a Wednesday; its week is Monday 23 to Sunday 29 November):

| # | What happened | Streak | Rest days left this week |
|---|---|---|---|
| 1 | Nothing logged yet | 0 | 2 |
| 2 | 10 minutes Mon 23 and 12 minutes Tue 24, nothing yet on Wed 25 | 2 | 2 |
| 3 | The same, plus 10 minutes on Wed 25 | 3 | 2 |
| 4 | A plan day ticked Mon 23, 30 seconds on Tue 24 (under a minute) | 1 (Tue is a rest day) | 1 |
| 5 | Last week Mon 16 to Fri 20, nothing Sat 21 and Sun 22, then Mon 23 and Tue 24 | 7 | 2 |
| 6 | Mon 23 only | 1 | 1 |
| 7 | Thu 19 only, seen on Mon 23 (Fri, Sat, Sun off: 3 in one week) | 0 | 2 |
| 8 | Thu 19 and Sun 22, seen on Mon 23 (Fri and Sat are rest days) | 2 | 2 |
| 9 | Sun 22 only, seen on Wed 25 (Mon and Tue are rest days) | 1 | 0 |
| 10 | Sun 22 only, seen on Thu 26 (Mon, Tue, Wed off) | 0 | 2 |
| 11 | The same, plus practice on Thu 26: a new streak | 1 | 2 |
| 12 | Thu 12 to Sat 14, Mon 16 to Wed 18, Fri 20, Sun 22, Mon 23, Tue 24, seen on Tue 24 (Sun 15, Thu 19, Sat 21 are rest days) | 10 | 2 |

| # | Campfire skills ticked | Plan days done | Minutes in the last 7 days | Score |
|---|---|---|---|---|
| 13 | 0 | 0 | 0 | 0 |
| 14 | 14 | 9 | 45 | 66 (44 + 9 + 13) |
| 15 | 19 | 21 | 70 or more | 100 |
| 16 | 19 | 21 | 0 | 80 |

| 17 | 5 | 3 | 58 | 36 (16 + 3 + 17: each part is rounded, and the score is their sum) |

Minutes: 12 minutes 30 seconds Monday, 10 minutes Tuesday and 5 minutes Wednesday show as 13,
10 and 5 on this week's chart; a 5-minute and a 7-minute run on one day show as 12. The week's
total adds the seconds first and rounds once: two 30-second runs on two days show 1 on each
day's bar and 1 minute for the week. The timer counts from the clock, so a locked phone keeps
counting.

## 5b. Club library rules (FC, FL, FP)

- **The lock.** `LGClub.isMember()` is true while the signed-in player's own `access` row has
  `club_until` later than now. It is read on sign-in and each time the app comes back into view,
  never cached past `club_until`. Lesson 1 is open to every signed-in buyer (`lessons.free`).
  Signed out: titles and the "Sign in or join" card only.
- **Who sees what.** Club member (trial or paying): everything. Cancelled: open until
  `club_until`. Founding member, Core Chord Formula buyer without the club: app tools as FT sets,
  library locked with the club card. Club-only buyer: every app tool and the library. Signed out:
  as today, library titles only.
- **The card** always shows the ongoing price beside the button: "$1 for 7 days, then $19 a
  month. Cancel any time. Included while your membership is active. Charged in US dollars." Never
  "US$" on the card.
- **The video.** Bunny Stream with token authentication on. The app calls a security-definer
  database function with the lesson id; it checks the club (or `lessons.free`) and returns the
  embed address signed for 6 hours (SHA-256 of the token key, video id and expiry, the key kept in
  `private.app_secrets`, entered by Cliff). No n8n call per play.
- **Done.** At 90% watched from the Bunny player's events, or by hand; un-tick allowed.
  `lesson_progress` keeps the last position so a lesson resumes. Minutes watched are logged with
  `plAdd("lesson", seconds)` so they count towards the streak.
- **Today's lesson.** The first published course lesson, in order, that is not done.
- **Practise this (FP).** From `lessons.practice_tool` and its setting. Today's mapping
  (24 Nov 2026 titles): getting started 1, 2, 3, 4, 11 to the tuner, tap mode, metronome and
  practice timer; picking 5 to 9, 79, 80 to the metronome; chord shapes 10, 14, 36, 44, 48, 59, 61
  to the chord library set to that chord; chord changes 15, 37, 45, 46, 49, 50, 60, 62 to 66 to
  the change drill (F6), and until F6 is live to the chord library; rhythm 12, 23, 30, 53 to 58,
  67 to strum patterns (the strum coach F8 once live); reading 13, 16, 21, 22, 28, 29, 43 to their
  printable sheet; scales 24 to 27, 68 to 73 and arpeggios 17 to 20, 38 to 42, 47, 51, 52, 74 to 77
  to play-along at a slow speed; songs 31 to 35 and 78 to Songs and play-along (78 opens
  "Knockin' on Heaven's Door").
- **Printables.** A private Supabase storage folder, opened with a signed link for members only.

## 6. Build tracker

Each session updates its own row when it ends.

| # | Status | Session | Pull request | Preview tested | Notes |
|---|---|---|---|---|---|
| F0 | Done, merged 18 Nov 2026 and live | F0 build session, 18 Nov 2026 | [#2](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/2) | Yes: deploy-preview-2--leanguitar.netlify.app beside app.leanguitarist.com, signed out, at 375 px and 1280 px. Same scripted walk-through on both gave identical results on every tab, and every element on every tab had the same position, size, font and colour. Ticks, checklist and setlist kept after a reload. Live app checked after merge: loads, no errors, old v6 cache replaced by v7 | Files: `css/app.css`; `js/ops.js`, `data.js`, `core.js`, one file per tab, `main.js` (start-up), loaded in that order. `sw.js` now fetches same-origin `.js` and `.css` fresh when online (cached copy offline), so a later deploy reaches returning players without a cache bump; add every new js/css file to `ASSETS` in `sw.js`. `js/ops.js` keeps the error log and running-cost log in memory and the console only (`LGOps.errors`, `LGOps.costSummary()`, `LGOps.copyLog()`); Supabase calls in `core.js` already log to it; F1 sends them on. Found, not fixed (same on live): the Songbook has no button to open "Add your own song", and saved own songs are not listed in the Songbook (`openAddSong` and `openMy` in `js/songbook.js` are never reached from the screen); a later session should add both. The chord pop-up shows a "moveable/barre shape" note, not a diagram, for chords with no stored shape (for example G# after a capo or transpose); F5 (chord library) can cover these |
| F1 | Done, merged 20 Nov 2026 and live. No legal checks while the app is free (Cliff, 20 Nov 2026) | F1 build session, 20 Nov 2026 | [#4](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/4) | Yes, on commit a01fa7b: deploy-preview-4--leanguitar.netlify.app as device A and the deploy's own address as device B (separate storage), at 800 px and 375 px. Signed out works and keeps ticks after a reload. Test buyer f1-test@leanguitarist.com signed in on both: each showed "We saved what was on this phone" with its own counts, then both showed the same 6 of 21 days, 3 campfire skills and setlist song; a tick on B reached A when A's tab came back into view. Reload keeps the session; sign-out on A left B signed in. f1-nonbuyer@leanguitarist.com got the buyer-list note, was signed out and saved nothing. A brand-new player inserted their own `progress` row, so no new policy was needed. Round 2, commit dbfe968 (after round 1 of the outside check): a clean device shows the saved screen with zero counts; ticks saved at the same time on both devices both reach the account, including a forced write clash; an un-tick and a tick made just before sign-out reach the other device; a failed sign-out says so and stays signed in; the non-buyer note again. Round 3, commit 9600194: with sign-out failing, the non-buyer note and the purchase-check error screen still let the player carry on signed out, and the next start finishes the sign-out. After round 3, commit e17d336: two tabs on one address keep each other's ticks; a background session refresh after choosing to stay signed out does not turn syncing back on; two-device ticks, un-tick, sign-out and the non-buyer note all pass again. Commit 4f9c49c adds Cliff's wording (20 Nov 2026): the privacy line under the email box linking to leanguitarist.com/privacy-policy, and the recent-purchase and info@leanguitarist.com line on the non-buyer note; re-tested on the preview at 375 px and 800 px (two devices, un-tick, sign-out, non-buyer). Live app checked after merge (merge commit 9e14086): loads with no errors, every tab renders, service worker on cache v8 (old caches gone), the sign-in screen with the privacy line shows once, and a test buyer signed in on app.leanguitarist.com, saw "We saved what was on this phone", synced and signed out. Test users, rows and the temporary n8n workflow deleted | Files: `js/account.js` (all sign-in and sync, moved out of `core.js`), sign-in screens in the `#loginGate` overlay, `sw.js` cache v8. The sign-in screen shows by itself once (`lg_signin_seen`). Saving is a three-way merge with a compare-and-set on `updated_at`, so devices never overwrite each other and un-ticks carry across (the last agreed copy is kept per user in `lg_sync_base:<user id>`). Outside check round 1 (Adzup-Aus/leanguitarist-toolkit#4-F1-r1-246da10, US$0.38): Grok passed, GPT-6.2 blocking on 5 items; 4 fixed, 1 answered (test codes came from the admin endpoint, as the brief set). Round 2 (…-r2-b5f457a, US$0.12): Grok passed, GPT-6.2 blocking on 3; 2 fixed (failed sign-out handling), 1 answered (a deliberate un-tick carries to the other device, or no signed-in player could ever un-tick or Reset). Round 3 (…-r3-f1ba4a1, US$0.39): Grok passed, GPT-6.2 blocking on 2 (two open tabs could erase a tick; a session refresh could restart syncing after a failed sign-out); both fixed and tested after the round in e17d336, not yet re-checked because the 3 rounds are used. Round 4 (…-r4-b267f11, covering those fixes and Cliff's wording) was refused by the check job's 3-round cap, which hands the decision to Cliff; Cliff had already said to keep building and put F1 live without coming back to him (20 Nov 2026), so F1 was merged on the session's own tests. Total check cost US$0.89. Test evidence and answers: the shared notes folder, `F1-evidence.md`. Fixed after F1 went live (pull request #6, 20 Nov 2026): (1) `progress` insert and update now also need the player's email on the buyer list (`public.is_buyer()`); tested on the preview: a signed-in non-buyer calling the table directly is refused (42501), a buyer still saves. (2) The daily n8n job "LEA112 | App - remove non-buyer accounts (daily)" (`8ORmvGr3C0IJV5E0`, 3:20am Brisbane) deletes accounts older than a day with no buyer-list row and no saved progress (database function `public.non_buyer_accounts()`, service role only; returns nothing if the buyer list has under 500 rows; the job stops if more than 100 are listed) and deletes app errors older than 60 days. (3) The Practice tab now says "Your progress saves on this device, and on every device you sign in on." (4) Every logged error is also sent to the Supabase table `public.app_errors` (insert only; batched, at most 20 per page load, each once); tested on the preview. Costs stay in the browser because every call is on Supabase's free plan; send them on when a paid call (F9 coach notes) arrives. Still open: 4 accounts made in July and August are not on the buyer list but have saved progress (one is Joakim's test account; three may be buyers who used another email), so the app now tells them their email isn't on the buyer list; the cleanup job leaves accounts with saved progress alone |
| F2 | Done, merged and live on app.leanguitarist.com (20 Nov 2026, after Cliff's yes). Since 24 Nov 2026 the reminders send from Cliff's own Resend account (see the Resend move at the end of this row). No legal checks while the app is free (Cliff, 20 Nov 2026) | F2 build session, 20 Nov 2026 | [#7](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/7) | Yes, on deploy-preview-7--leanguitar.netlify.app at 375 px, Brisbane time, with the n8n job live on its 15-minute timer. Test buyers on Resend's test inbox (delivered@resend.dev, delivered+f2b@, delivered+f2c@) in `access` as "Sam", and a GHL test contact. First commit: a reminder saved for 6:28 am was sent by the 6:30 run ("10 minutes today, Sam?" from Lean Guitarist <practice@leanguitarist.com>, delivered in Resend, row "sent", note on the GHL contact); after ticking practice day 1, one for 6:36 am was skipped; with the switch off, one for 6:50 am was not sent. Fixed head after round 2 (ef68f36), all in the app and on the normal 7:45 run: a fresh buyer's reminder saved for 7:43 am was delivered; a buyer whose practice tick failed to save had it saved on the device, sent on the next start with its own time, and was skipped; a reminder switched off was not sent. Also tested: a late-night reminder (11:58 pm Moscow) sent after midnight for the right day; a reminder keeps its saved time zone and offers the device's; controls lock while saving; a player not on the buyer list cannot read or write a reminder; one email a day even when the day mark is cleared (Resend refuses the repeat). After round 3 (abf0782): a failed practice save is retried while the app is open; a late older practice is kept as the previous day's. Evidence: shared notes folder, `F2-evidence.md` | Files: `js/reminders.js` (screen in the `#loginGate` overlay, opened from the account screen and a new card on the Practice tab; `notePractised()` on a practice tick, a campfire tick and the practice timer start, saved on the device until the server has it), CSS at the end of `css/app.css`, `sw.js` cache v9, one line in `js/account.js` each for the account-screen button and sending a saved practice time on session start. Database: `docs/sql/002-f2-reminders.sql`, applied 20 Nov 2026: `reminders` (one row per player; row level security for players on the buyer list only; players write only the settings, `saved` and the practised time; a trigger keeps the practised time within the last 24 hours, keeps the previous day's in `prev_practised_at`, stamps the settings time and refuses unknown time zones), `claim_due_reminders()` (reminders due in each player's own zone in the last 45 minutes, today or a late-night one from yesterday, buyers only; marks the local day handled so none goes twice; a time saved after it has passed starts the next chosen day) and `finish_reminder()`, both server key only. n8n: `LEA112 | App - practice reminders (every 15 min)` (`bTwOmNM9O7cJr8ro`, tag LEA112), listed in adzup-framework's Workflow_Inventory.md ([adzup-framework#420](https://github.com/Adzup-Aus/adzup-framework/pull/420)). The subject says "tonight" from 4 pm and "today" before. Outside check: round 1 (Adzup-Aus/leanguitarist-toolkit#7-F2-r1-78cbbfc, US$0.45) Grok passed, GPT-6.2 blocking on 6: 5 fixed, 1 answered (the brief names Resend's test address for delivery proof). Round 2 (…-r2-36c3383, US$0.17) Grok passed, GPT-6.2 blocking on 5, all fixed. Round 3 (…-r3-ef68f36, US$0.18) Grok passed, GPT-6.2 blocking on 2, both fixed and tested after the round in abf0782, not re-checked because the 3 rounds are used. Total check cost US$0.80. Resend: n8n has no LEA112 Resend login (the LEA112 key in Resend is Supabase's sign-in mailer), so the job sends with `INS71 | Resend | send email`, the shared login the Buyers jobs already use for Lean Guitarist; a dedicated `LEA112 | Resend | app reminders` login needs Cliff to paste a new key. Resend move (24 Nov 2026, Cliff, 20 Nov 2026: "don't use the INS71 login"): the job's "Send with Resend" step now uses `LEA112 \| Resend \| practice reminders` (`SjSEsZBDHqsxsjRu`), a sending-only key on Cliff's Resend Pro account limited to leanguitarist.com (key made and pasted by Cliff; leanguitarist.com was already verified there). No other step changed; the job stays live on its 15-minute timer and LEA112 no longer uses `INS71 \| Resend \| send email`. Tested on the normal 2:45 pm Brisbane run (execution 1734100): a test buyer on delivered+resendmove@resend.dev got "10 minutes today, Sam?", delivered in Resend (id 01a20bdf-21c1-7d59-9f04-f7af75a09c81), row "sent"; test buyer, its rows and the temporary helper job removed (no GHL test contact was needed). Inventory: [adzup-framework#431](https://github.com/Adzup-Aus/adzup-framework/pull/431). Fixed after the stage in a linked fix session (20 Nov 2026, commits f006363 and ed35ada, database part applied in the Supabase SQL editor that day): (1) one-click turn-off: the email footer keeps the line on switching it off in the app and adds "Or turn off these reminders with one click", plus List-Unsubscribe / List-Unsubscribe-Post headers; the link carries a per-player token signed by the database (`reminders_off_token()`, secret made by the database in `private.app_secrets`, row level security on) and goes to the job's webhook `lea112-reminders-off`, which calls `turn_off_reminders()` and shows "Reminders are off" (a mail scanner that only opens the link turns nothing off; a forged token gets "This link didn't work"). (2) a failed send is claimed again by the next runs while its time is within the 45 minutes, at most 3 tries a day (`send_tries`), same idempotency key (if the first send had in fact gone, Resend replays its answer and sends nothing, and the job then writes no second GHL note). (3) GHL: `POST /contacts/{id}/notes` still works; GHL marks it deprecated until "v4" and names `/notes` as its successor, but `/notes` answers 404, so the job keeps the contact path. (4) the n8n job's description is set (255 characters), tag LEA112 kept. Tested on the preview with four fresh test buyers (delivered+f2fix1 to 4@resend.dev) on the normal timer (8:45 am to 9:45 am Brisbane runs): a reminder arrived with the link and headers and the link turned it off; a reminder whose first send failed was sent on the retry; a retry of an email that had already gone sent nothing new and wrote no second GHL note; after 3 tries the next run left it alone; a reminder was skipped after a practice tick; a reminder switched off was not sent; the mail app's one-click POST turned reminders off. Evidence: shared notes folder, `F2-fixes-evidence.md` |
| F3 | Done, merged 29 Nov 2026 and live (merge commit 2da8eb3, cache v14), after Cliff's yes. Checked on app.leanguitarist.com: service worker on cache v14 (old caches gone), Home opens first, the bar shows Home, Practice, Songs, Tools, Progress, the new code is loaded, no errors. Before the merge the branch took main (F4, F5, F7): the Tools screen now also lists the Tuner, Metronome and Play-along, and the done-means test passed again on the merged preview (75 s + 50 s = 2 minutes, streak 1; every tab opens; the Tuner and Metronome open from Tools). The `practice_log` table was created 29 Nov 2026 (policies 2, trigger 1, row level security on). Outside check: 3 rounds; round 3 Grok passed, GPT-6.2 had 3 items: 2 fixed and tested after the round, 1 answered | F3 build session, 25 Nov 2026 (wave 1, in parallel with F4, F5, F7) | [#12](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/12) | Signed out, yes: deploy-preview-12--leanguitar.netlify.app at 375 px on commits a78a5a2, 6517fea and cfac0b5. Home timer 71 s + Fingers timer 40 s = "2 minutes this week", streak 1; reload mid-run keeps the counted seconds; a 2-minute screen lock is counted (clock-based timer); a second tab does not cut a run; countdown to zero logs once; plan tick from Home gives streak 1 and 0 minutes, un-tick keeps that day, re-tick adds no duplicate; pause reads the clock; a run logged early by another tab gets only its rest on finish; a closed page's run is logged later, once; Resume after Pause. `node tests/f3-rules.test.js`: 24 of 24 (the examples in section 5a). Signed in, yes (29 Nov 2026, test buyer on deploy-preview-12 and the deploy's own address as two devices): a signed-out run joins the account and uploads; the second device shows it; its timer run and plan tick reach the first; F1 sync still saves within seconds while the timer runs; another account's row, a day over 60 days back, updates and deletes are refused; a non-buyer reads 0 rows and cannot add; a send that failed offline went through once when back online. Test user, rows and the temporary n8n workflow deleted. After round 3 (commit 03647f3): a page closed after a locked phone logs every second; recovery overlapping Pause loses nothing. Evidence: shared notes folder, `F3-evidence.md` | **Outside check:** round 1 (Adzup-Aus/leanguitarist-toolkit#12-F3-r1-a78a5a2, US$0.57) GPT-6.2 blocking on 6, Grok on 2: 6 fixed, 1 answered (Grok: `LS.set` only syncs `ccf_` keys), 1 open (signed-in sync untested). Round 2 (…-r2-6517fea, US$0.43) GPT-6.2 blocking on 4, Grok on 1: 3 fixed and tested in cfac0b5, 1 open (the same). Round 3 (…-r3-73e9bf2, US$0.41): Grok passed; GPT-6.2 blocking on 3: the page-close checkpoint and the recovery/Pause overlap fixed and tested in 03647f3 (not re-checked: 3 rounds used); a streak over 400 days stops growing (the app reads 400 days of history) answered, not changed: it cannot happen before 2028. Total check cost US$1.41. The fixes were made in this session, not a linked fix session: the app refuses to start a session on an automated turn while Cliff is away. **To finish:** (1) Cliff opens the Supabase SQL editor tab "Untitled query" (leanguitar) in the Chrome signed in as cliffcoelho@gmail.com, which holds `docs/sql/003-f3-practice-log.sql` (latest version), and presses Run; the last line should show policies 2, triggers 1, rls true. (2) Signed-in test with a test buyer on two devices (upload, read-back, a non-buyer refused, another account's row refused). (3) Round 3 of the outside check. (4) Merge queue (section 8) and live check. **Cliff's steps to try (preview, or the live app once merged):** 1. Press "Keep using it without signing in". 2. On Home press "Start 10 minutes", wait a minute, Pause: the clock shows the time left with Resume; "minutes this week" and the week chart go up and the streak shows 1. 3. Tools > Fingers, run its timer a little: Home adds those minutes. 4. Press "Tick day N done" on Home: the plan moves to the next day. 5. Progress: the score with its three parts (they add up to the total) and the 5-week calendar. No real-guitar steps for F3. **Where a new tool adds its entry (F4, F5, F7 and later):** the bottom bar is now 5 buttons, Home, Practice, Songs, Tools, Progress (Progress opens the existing Campfire Ready tab, `t-ready`). A tool adds (1) its `<section id="t-<id>" class="tab">` inside `<main>` in `index.html`, and (2) ONE entry in the `TABS` array in `js/core.js`: `{id:"<id>", label:"<Label>", parent:"tools", desc:"<one short line>", icon:`<svg path>`}`. It then shows as a card on the Tools screen, `switchTab("<id>")` opens it, and the bottom bar lights "Tools". No new bottom-bar button (entries with `nav:<n>` are the 5 buttons). A tool that opens as a pop-up (like F4's tuner, F5's metronome, F7's play-along) instead adds one entry to `HM_TOOL_ACTIONS` in `js/home.js` (`{fn:"<its global open function>", label, desc, icon}`, or `tab:"<id>"` to open a tab instead); the card shows when that function is loaded. A tool that runs a practice session logs its minutes with `plAdd(kind, seconds, routineDay)` from `js/practice-log.js` (kinds: timer, routine, drill, metronome, playalong, tuner, song), guarded with `typeof plAdd==="function"`. Chords, Strum, Songbook and Fingers are on the Tools screen. Files: `js/practice-log.js` (log, rules, sync), `js/home.js` (Home, Tools, progress card), `css/f3.css`, `tests/f3-rules.test.js`; small hooks in `index.html`, `js/core.js` (TABS, nav), `js/main.js`, `js/practice.js`, `js/ready.js`, `js/fingers.js` (timer now counts from the clock), `js/account.js`, `sw.js` ASSETS. Database: `docs/sql/003-f3-practice-log.sql` (`practice_log`). Rules: section 5a |
| F4 | Done, merged 25 Nov 2026 and live (merge commit b7b97e3, cache v11), under Cliff's overnight rule of 25 Nov 2026 (merge on the session's own tests plus the outside check; Cliff reviews on the live app in the morning). Open items after 3 check rounds: only "no real guitar on a real phone yet", which is Cliff's review below; the round 3 items (choice lost when storage is blocked, a dismissed browser prompt counted as a yes, Listen starting sound inside the tap) were fixed and tested in 784351e but not re-checked by the models. **Cliff's steps on the live app (phone, guitar in hand):** 1. app.leanguitarist.com, Tools (bottom bar), Tuner (the Chords screen also has a Tuner card at the top). 2. Read the microphone screen, Allow microphone, then Allow in the browser's box. 3. Play the low E string and let it ring; turn the peg until it says In tune! and the E gets a tick; do all six. 4. Microphone button (top right), switch Use the microphone off, Done; tap any string and hear its note. 5. In a private tab: Tuner, Not now, tap the strings and listen | Tested on the preview; outside check 3 rounds used (round 3 items fixed and tested, not re-checked); waiting for Cliff's yes on the preview before merging (his brief for this session, 25 Nov 2026) | F4 build session, 25 Nov 2026 | [#14](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/14) | Yes, on deploy-preview-14--leanguitar.netlify.app, commit 784351e (main with F7 merged in), at 375 px and 1280 px, Chrome driven by Playwright. No real guitar here: the microphone was fed generated plucked-string recordings (14 partials, stretched overtones, weak fundamental, decay, noise, a little mains hum) through Chrome's fake microphone, so the app used its real `getUserMedia` path. Guitar: all six strings found by Auto and ticked in order, "All 6 strings in tune" (readings 0 to +3 cents). Bass: all four, "All 4 strings in tune". Every string (6 guitar, 4 bass) played 30 cents flat, then sharp, then in tune: "Too low. Tighten..." then "Too high. Loosen..." then "In tune!" and its tick. "Not now": the browser is never asked; tap mode plays each string's note (A = 110 Hz), bass too; reopening goes straight to tap mode. Also: privacy switch off stops the microphone at once and the tuner falls back to tap mode; leaving the app stops it ("Paused"); Back, Escape and the phone's back button close it; blocked microphone explains how to allow it; a late browser answer after "Not now" or Back changes nothing; one microphone however often Listen is pressed; short blips never tick; a chosen string stays chosen; ticks reset on each opening; iPhone-like "sound needs a tap" path; storage blocked; a dismissed browser prompt is not a yes. 54 flow checks a width, all pass. Pitch finder alone: 240 cases in Node, all pass. Not tested: a real guitar on a real phone, and hearing the tap-mode notes (Cliff's steps above). Re-checked on the live app on 29 Nov 2026 after F3 and F5 went live (cache v13): opened from Tools > Tuner (F3's Tools screen calls `openTuner()`), the generated guitar recording ticked all six strings ("All 6 strings in tune") and the bass recording all four ("All 4 strings in tune"); ticks clear on reopening. Cliff chose on 29 Nov 2026 to keep F4 live without a real-guitar test for now ("I don't have a guitar to test this right now ... let's just merge it and go live"). Live app checked after merge: cache v11 only, service worker in control, every tab opens, play-along (F7) and the tuner both load, the generated guitar recording ticked all six strings on app.leanguitarist.com, and the flow checks pass on the live address | Files: `js/mic.js` (shared microphone), `js/tuner.js`, `css/f4.css`; `index.html` +4 lines (stylesheet, the Tuner card at the top of the Chords tab, two scripts), `sw.js` +3 lines in `ASSETS` (cache version bumped only at merge). `js/main.js` unchanged. **Entry point:** `openTuner()` (also `LGTuner.open()` and the address `#tuner`); F3's home screen can call it with one line; the Chords-tab card is `<button class="rmcard tncard" onclick="openTuner()">`. **`js/mic.js` for F8, F10 and F12:** `LGMic.state()` ("ask", "notnow", "ready", "off", "blocked", "unsupported"); `LGMic.ask({title,text})` shows our permission screen then the browser's and resolves true once the microphone may be used (at once if it already may; "Not now", a background tap or Escape resolve false and are remembered); `LGMic.open({fftSize,onEnd})` gives `{ctx, analyser, sampleRate, read(Float32Array), close()}` on one shared raw stream (no echo cancelling, noise clean-up or auto gain; never connected to the speakers); `onEnd(reason)` fires with "hidden" (player left the app), "off" (switched off) or "ended"; it rejects with AbortError if the player left while it was starting; `LGMic.openPrivacy()`; `LGMic.cancel()` (a tool closing hides its screen); `LGMic.onChange(fn)`. Only the choice is kept (`localStorage` `lg_mic`, not synced, in memory too). The `measurements` table is not used (no tuning numbers are saved). Opening the tuner stops F7's play-along. Outside check: round 1 (Adzup-Aus/leanguitarist-toolkit#14-F4-r1-2e6b4c4, US$0.17) GPT-6.2 blocking on 6, Grok on 2: 7 fixed, 1 answered (a real guitar is Cliff's review). Round 2 (…-r2-23833c9, US$0.50) GPT-6.2 on 3, Grok on 1: late browser answers after backing out and the no-tap start fixed; real guitar answered. Round 3 (…-r3-7ac73d8, US$0.21) GPT-6.2 on 2, Grok on 2: storage-blocked choice, a dismissed browser prompt counted as yes, and the iPhone tap path for Listen fixed and tested in 784351e, not re-checked because the 3 rounds are used; real guitar answered. Total check cost US$0.88. Evidence, answers and screenshots: shared notes folder, `F4-evidence.md`, `F4-replies-round2/3/4.md`, `F4-shots/`. Found, not F4: the live page has a PostHog snippet inserted by Netlify (not in the repo) whose config request answers 404 on every load |
| F5 | Done, merged 25 Nov 2026 and live (merge commit af0449d, cache v12), checked on app.leanguitarist.com: service worker on cache v12 (old caches gone), all 7 tabs render, 26 chord diagrams on the Chords tab all with finger numbers, the Songbook G# pop-up has its barre diagram, and the metronome plays from the Metronome button and stops when closed (the only console errors are PostHog's own 404 and 401, not app files). Merged under Cliff's overnight rule of 25 Nov 2026 (merge on the session's own tests plus the outside check; Cliff reviews on the live app). Two small open items from the last check round were fixed in [#18](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/18) (29 Nov 2026, F5 fix session; Notes), merged 29 Nov 2026 with cache v13 after the outside check passed (#18-F5-fix-r2-162382b) | F5 build session, 25 Nov 2026 (wave 1, in parallel with F3, F4, F7) | [#13](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/13) | Yes, on deploy-preview-13--leanguitar.netlify.app at 375 px, signed out. Final head before merge: commit 79be9e0 (after merging F4 and F7 from main), on top of the round 1 fixes in 566a061. **Click timing:** measured at the app's audio output with an AudioWorklet (the exact sample of each click, 48 kHz), with the page kept busy (40 ms of blocking work every 150 ms). On 566a061 there were also 200 ms stalls every 700 ms at 120 and 200. At 40, 60, 80, 100, 120, 140, 160, 180 and 200 beats a minute, every gap was within 0.033 ms of the target (1 to 2 samples), 8 gaps a tempo. Locally, 200 ms stalls every 700 ms at 60, 120 and 200 lost no beat (worst 0.021 ms). The same run on 79be9e0 (after merging F4 and F7): worst 0.033 ms at 140, 0.021 ms at every other tempo. **Metronome:** tap tempo (taps 500 ms apart set 120; slower than 40 or faster than 200 clamp to the limit with a note), beats in a bar (2, 3, 4, 6), louder first beat, strum along on the eighths (G, C, D, Em). A strum change while playing keeps the beat (all gaps 600.000 ms at 100). Stop silences sounds already booked (5 tries at 200: 0 sounds after Stop). Tempo changes while playing. Closing the sheet stops the click. **Diagrams:** all 26 on the Chords tab show finger numbers. 322 chord names were checked (every root with flats, 15 kinds, slash chords, every Songbook chord transposed -6 to +6): each gets a diagram with a finger number on every fretted string. All 84 pairs of 12 roots and 7 kinds use their own kind and play only that chord's notes. The Songbook pop-up for G# (G transposed +1) shows a 4th-fret barre diagram with numbers, not the old note. Every tab renders, and the new files are in the service worker's cache. **F7 on the shared clock:** play-along runs on LGClock through F7's adapter on 79be9e0: 9 eighth-note ticks in 3 s at 80, as expected. Evidence: shared notes folder, `F5-evidence.md` and `F5-shots/`. **Fix #18 (late tick, two-finger hold), on deploy-preview-18 in Chrome, signed out:** at 200 bpm, clicks only, the main thread was stalled so it resumed 6, 10, 20, 30 (three times), 40, 49, 60 and 150 ms after an unbooked beat was due: every time that beat was skipped cleanly (one 600 ms gap, every other gap 300 ms within 0.021 ms), nothing played late; resuming 1.3 ms after the due time booked it 1.3 ms late, inside the 5 ms allowance. 40 to 200 bpm with the page kept busy (40 ms every 150 ms): worst gap error 0.021 ms, 0.033 ms at 140 (1 to 2 samples). Two pointers (different pointerIds) held on Faster then released: the tempo stopped at once and stayed (109); releasing only the first finger stops it (the second is ignored); closing the sheet mid-hold with no release stops it, and it stays after reopening; a single-finger hold and pointercancel still work. Round 2 tests, after check round 1, in real Chrome at phone size with real two-point touch input: stalls across an unbooked beat at 40 and 120 bpm (5 phases each) skipped the beat cleanly (one 3000 or 1000 ms gap, every other gap on the grid within 0.021 ms); on both Faster and Slower, lifting the ignored second finger leaves the first finger's hold running and lifting the holding finger stops it, closing the sheet mid-hold stops it, a slide-off stops on lift, lostpointercapture (touch and mouse) and pointerleave (mouse) stop it, and a fresh hold still repeats. Evidence: `F5-fix-evidence.md` and `F5-fix-r2/` | Files: `js/clock.js`, `js/metronome.js`, `js/chordlib.js`, `css/f5.css`; `js/chords.js` (Chords tab: fingered diagrams, tap for finger by finger, the chord library "The next chords", 22 chords). Shared files: `index.html` (f5.css link, 3 script tags before F7's and F4's, the hook, and the Chords intro now says "Tap a chord to see where each finger goes, or press Hear"), `js/songbook.js` (2 lines: the chord pop-up uses `chordPopBody()` and `hearChord()`), `sw.js` (4 files in `ASSETS`, cache v12 at merge). **Metronome entry point:** `openMetronome()` (also `LGMetronome.open()`). The one-line hook is the "Metronome" button in the Chords tab heading in `index.html` (`<div class="f5-openrow"><button class="btn ghost" onclick="openMetronome()">Metronome</button></div>`), just above F4's Tuner card; F3's home screen can move it. Settings stay on the device (`lg_metro`, not synced). **Shared clock (`window.LGClock`, `js/clock.js`) for F6, F7, F8:** `const c = LGClock.create({bpm, beatsPerBar, subdivision, onSchedule(tick), onTick(tick)})`. `onSchedule` is called up to 250 ms ahead: start sounds at `tick.time` (AudioContext seconds) and book them into `c.output`, or wrap core.js calls in `c.withOutput(() => { strum(...); pluck(...); chuck(...) })`, so `c.stop()` silences everything already booked within 10 ms. `onTick` is called on screen at about `tick.time`, for lights. `tick = {time, index, beat, bar, sub, downbeat, bpm}`. `c.start()` (first tick 60 ms later; returns its time), `c.stop()`, `c.setBpm(n)` (from the next tick, no jump; 20 to 300), `c.setBeatsPerBar(n)`, `c.setSubdivision(n)` (while running, from the next beat, so the beat grid never moves; count a pattern position as `(bar*beatsPerBar+beat)*subdivision+sub`), `c.running`, `c.bpm`, `c.beatsPerBar`, `c.subdivision`, `c.output`, `c.context`, `c.now()`, `c.secondsPerTick()`, `c.nearest(audioTime)` -> `{tick, offset}` (offset in seconds, negative = early; keeps the last 128 ticks, for F8's strum timing). `LGClock.click(time, "accent"|"beat"|"sub", dest)`; `LGClock.now()`. It uses the app's shared AudioContext and `master` from `core.js`, and a Web Worker timer every 25 ms (setInterval fallback). After a stall longer than the 250 ms look-ahead it skips the missed beats rather than bursting them late. **Chord library (`js/chordlib.js`):** `chordShape(name)`, `chordDiagram(name)`, `chordFingerLines(name)`, `chordPopBody(name)`, `hearChord(name)`, `openChordDetail(name)`. 27 stored open shapes with fingerings (`CHORD_LIB`), plus moveable E- and A-shape barre shapes for any root in major, m, 7, m7, maj7, sus2 and sus4. This covers the F0 note: G# and other chords after a capo or transpose now get a diagram. Other kinds (dim, 9, add9, 6) show the closest major or minor chord with a note; only an unreadable name keeps the old "moveable/barre shape" note. `core.js` `chordSVG()` is no longer used by any screen (left in place). **Outside check:** round 1 (#13-F5-r1-b8ae7bb, US$0.17): Grok passed; GPT-6.2 blocking on 5, of which 4 were real and fixed in 566a061 (longer look-ahead, Stop silences booked sound, strum change keeps the beat, open Amaj7) and 1 was done (tests on the new head). A duplicate round 1 (#13-F5-r1-d6395ba) was logged from a request whose answer timed out on the Mac, so the next round counted as round 3. Round 3 (#13-F5-r3-566a061, US$0.57): open items, none touching saved data, sign-in, privacy, security or cost limits, so merged under the rule. (1) GPT-6.2: a tick up to 50 ms late after a page stall of an exact length plays late instead of being skipped; fix: skip any tick already in the past. (2) GPT-6.2: holding −/+ with two fingers at once can leave the tempo changing after release; fix: track one pointer per button and clear on close. (3) Grok said the skip after a long stall can play late or jump a beat; checked: after a skip the next tick is set at or after now, with the same timing value, so only the overlap with (1) is real. (Grok withdrew its other item itself.) (1) and (2) fixed in [#18](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/18): `book()` never books a tick more than 5 ms in the past (`LATE_OK`), it skips it on the beat grid like the long-stall skip, counting and stepping with one `spt()`; `holdRepeat()` tracks one pointer per −/+ button, ignores further pointerdowns, clears on pointerup, pointercancel, lostpointercapture and pointerleave of that pointer, and `closeMetronome()` clears every hold. Public clock interface unchanged. Outside check for #18: round 1 (#18-F5-fix-r1-5f62853, US$0.11): GPT-6.2 blocking on 2 real test gaps (a stall below 200 bpm; real touch on both buttons with the pointerleave and lostpointercapture paths), both filled with the round 2 tests; Grok blocking on 1 (no explicit setPointerCapture), answered on the pull request: each listener checks the pointer id and touch pointers are captured implicitly, so the holding finger's release always reaches the button (measured), and explicit capture would stop pointerleave from ending a mouse hold; Grok's minor (a missing space in `closeMetronome`) fixed. Round 2 (#18-F5-fix-r2-162382b, US$0.19): both models passed. Not tested: a physical phone (none on the Mac; Chrome's real touch input at phone size was used). Total check cost US$0.74 (two round 1s and round 3). **Cliff's steps to try (live app):** 1) Open app.leanguitarist.com; the Chords tab shows G, C, D and Em with numbers 1 to 3 in the dots. 2) Tap the C diagram: "1 index on the B string, 1st fret" and so on, Hear it. 3) Scroll to "The next chords", tap F: a red bar for the barre, numbers 1 to 4. 4) Songbook > Amazing Grace > Transpose +1 > tap G#: a diagram at the 4th fret with numbers. 5) Chords tab > Metronome > Play: a steady click, the first beat higher. Try +/−, the slider, Tap tempo (tap 4 times), 3 beats in a bar, Strum along Folk Roll on C. Stop. Not tested: a real phone (the iPhone silent switch mutes the app's sound, as for the existing Hear buttons) |
| F6 | Not started | | | | |
| F7 | Done, merged 25 Nov 2026 (merge commit e59ecda) and live, checked on app.leanguitarist.com: service worker on cache v10 (old caches gone), all 7 tabs render, 105 Play along links, "Knockin' on Heaven's Door" played by real click with steps exactly 0.375 s at 80 bpm, chords G then D on the bar, Stop and close work, no errors. Merged under the overnight rule (Cliff, 25 Nov 2026) after 3 outside-check rounds; the open items from round 3 are fixed and tested but not re-checked by the models (listed in Notes) | F7 build session, 25 Nov 2026 (fixes for round 1 in linked session "F7 fix: outside-check round 1 items"; fixes for round 3 made in the stage session, because the app does not start sessions from automatic turns and Cliff was away) | [#11](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/11) | Yes. Final head 73b565b on deploy-preview-11--leanguitar.netlify.app, signed out. "Wake Me Up When September Ends" (Ballad) by real click: chords G, D, Em, C in order on beat 1. Moving from 50 to 140 bpm just after a bass note starts ends that note before the next downbeat. A 600 ms stall plays nothing late and stays on the beat grid. Pitch check over all 105 songs: 1,110 bass notes on the bar's root or fifth, 2,178 guide strums on the bar's chord shape, 0 mismatches. On 05d4305: "Knockin' on Heaven's Door" by real click, steps exactly 0.375 s at 80 bpm and 0.250 s at 120 bpm, chords G, D, C in order. All 105 Play along buttons open their own song and play their chords in order. Stop silences queued notes. Count-in toggled mid-play does not shift the bar. The adapter for F5's shared clock was tested locally with F5's js/clock.js (PR #13). Evidence: shared notes folder, `F7-evidence.md`, `-r2`, `-r3`, `-r4` | Files: `js/playalong.js`, `css/f7.css`; one line in `js/songs.js` (the "Play along" link, `data-k` so titles with apostrophes work), two lines each in `index.html` and `sw.js` ASSETS, `sw.js` cache v10. Sounds are made in the browser: drums, bass on the chord root and fifth, and a quiet guide strum in the song's strum pattern. One chord per bar of 4 beats. Only `progression` and `strum` are read from `js/data.js`: no recording, melody or lyrics. Timing: the built-in look-ahead scheduler `PAFallbackClock` (skips missed steps after a stall); `paClock()` switches to F5's `LGClock.create` through an adapter once `js/clock.js` is loaded. Each Play has its own output gain, so Stop silences notes already queued. Outside check: round 1 (…#11-F7-r1-b27a4d7) Grok passed, GPT-6.2 blocking on 4, all fixed (plus the apostrophe link). Round 2 (…-r2-0176b89) Grok passed, GPT blocking on 3; the client timed out, so its comment was not posted. Round 3 (…-r3-05d4305) Grok passed, GPT blocking on 3: bass ringing past a downbeat after a speed-up, the built-in scheduler playing missed steps late after a stall, and no check that bass and guide pitches match the chords. All three were fixed and tested in 73b565b; not re-checked, because the 3 rounds are used. None touches saved data, sign-in, privacy, security or cost limits, so F7 was merged under section 8. Check cost about US$0.25. Not checked: listening on a real phone; offline after the cache bump. Found, not F7: the older song play and star buttons on the Songs tab break for the 11 titles with an apostrophe (same inline quoting), live before F7. **Steps for Cliff on app.leanguitarist.com (no code needed):** (1) If the sign-in screen shows, tap "Keep using it without signing in", then tap Songs in the bottom bar. (2) On "Knockin' on Heaven's Door" tap "▶ Play along". (3) Tap Play along: 4 clicks, then drums, bass and a soft strum, with the chord box lighting on each bar. Strum along. (4) Move the speed slider while it plays. (5) Turn Guide chords off and play the chords yourself; try Drums or Bass off. (6) Tap Stop, then close with the ×. (7) Try a slow song (for example "Wake Me Up When September Ends") and an Island song (for example "What I Got") |
| F8 | Not started | | | | |
| F9 | Not started | | | | |
| F10 | Not started | | | | |
| F11 | Not started | | | | |
| F12 | Not started | | | | |
| CT | Done, merged 29 Nov 2026 and live (merge commit 1218c08, cache v15) on Cliff's yes (29 Nov 2026: "Merge now (B)") after 2 of 3 outside check rounds; round 3 runs on the merged code after midnight because the US$5 daily cap was reached. Follow-up [#21](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/21) (merge commit 07191a8): the after-deploy wait compares index.html up to </body>, since Netlify adds its PostHog snippet there. A failed "Click test (local copy)" now blocks a merge on `main` (Cliff, 29 Nov 2026: branch protection, required check, admins not enforced so tracker pushes still work) | Click test session, 29 Nov 2026 | [#20](https://github.com/Adzup-Aus/leanguitarist-toolkit/pull/20) | Run by hand from the Mac (the automatic runs start once this is on `main`, and are recorded here after the merge). Its first full run, every row clicked (757 rows, 19 screens), found a live bug: Play and Star broke on the 11 songs with an apostrophe; fixed in the same pull request (see F7). On the branch with the fix: local copy 757 rows all pass (342 s); Netlify preview of #20 757 rows all pass, error log empty (352 s). app.leanguitarist.com before the merge: 757 rows, fails on exactly the 22 apostrophe rows, everything else passes. Fails when a control is broken: a dead Star button, a Metronome button that throws, a dead play-along Speed slider each failed on exactly their rows. Automatic runs: first preview run on #21 passed and posted "Every control works on the preview" ([run 46216364362](https://github.com/Adzup-Aus/leanguitarist-toolkit/actions/runs/46216364362)); first after-deploy run on app.leanguitarist.com after #21: 184 rows, 19 screens, every control works ([run 46216994750](https://github.com/Adzup-Aus/leanguitarist-toolkit/actions/runs/46216994750)); the after-deploy run for #20 itself failed only on the index.html wait, fixed by #21. Checked by hand on the live app: "Knockin' on Heaven's Door" plays and stars, no errors. Pending: the first 6am run (30 Nov 2026) and round 3 of the outside check | The automatic click test the live test gate asks for (adzup-framework `Framework/App_Build/Live_Test_Gate.md`, 27 Nov 2026). `tests/click/click-test.mjs`, run by the GitHub workflow "App click test" (`.github/workflows/click-test.yml`): a local copy on every pull request; the Netlify preview once Netlify reports it ready ("Click test (Netlify preview)" on the pull request; starts working once this is on `main`); app.leanguitarist.com straight after every deploy of `main` (it first waits until the live app serves the merged files, up to 15 minutes); every morning at 6am Brisbane, read by the Adzup desk. Signed out at phone size, it walks every screen reachable from the bottom bar, the Tools list and the sheets, uses each control on a freshly loaded app, and fails on a script error, an error in the app's own error log, a broken file, or a control that does nothing. On the local copy (every pull request) every row of every list is clicked (757 rows: 105 songs, 21 days); on the Netlify preview and the live app each long list is tried at its first, middle and last row (about 190 rows), because the test loads the address once per control and Netlify refuses a browser that loads it hundreds of times in a few minutes (seen on 29 Nov 2026 as HTTP 403 after several full runs); a refused load is retried up to 3 times and counted. A run also fails if fewer than 19 screens are reached. Read only: every write to any address is held back inside the browser (the sign-in email and code check get a made-up answer), service workers are blocked during the clicks, outside links are checked, not opened. Not covered: the signed-in screens (codes and syncing), a real microphone, real sound on a phone |
| FC | Not started. Waits on the two club columns on `access` (Cliff's yes in the club sale session) | | | | |
| FL | Not started. Waits on FC, and the first lesson cards and Bunny videos from the intake session | | | | |
| FP | Not started. Waits on FL | | | | |
| FT | Planned 29 Nov 2026 (Cliff's yes to the plan: club upgrade 26 Nov, founding members free 29 Nov; the upgrade became the Lean Guitarist Club card on 30 Nov). Starts after the sign-in gate is live; the go-live time is Cliff's call | | | | Needs confirmation before the build: how the app learns each player's plan with no n8n change (Cliff, 26 Nov). The `access` copy job (n8n `WvxWqs9KksQIG7fd`) may already carry what each buyer owns from Baserow Buyers; the founding-member tag ("app founding member") and the club subscription live in GHL. If neither reaches `access` today, a change to that job goes to Cliff first |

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

5. Club library, outside the code: the two club columns on `access` and the feed (the club sale
   session, on Cliff's yes); a Bunny Stream library with token authentication, the videos and the
   lesson cards in Baserow (the intake session); Cliff pastes the Bunny token key into Supabase
   (`private.app_secrets`) with the page open beside the box; the members' portal gets an "Open
   the lesson library" link to the app (`adzup-product-delivery`, published on Cliff's yes).

## 8. How each session works, so none runs long

- **One feature per session.** A session is started with a short brief: "Build F<n> from
  `docs/001-app-next-version-prd.md`". It reads this file, the files its feature touches and
  nothing else. It does not read old chats.
- **Its own branch and preview.** Branch `f<n>-<short-name>-impl` off `main`. Netlify builds a
  preview for the pull request; the session tests there, never on the live app.
- **Small steps, saved as it goes.** It commits after each working step, so nothing depends
  on a long conversation.
- **The click test is green before a merge and after it** (live test gate, 27 Nov 2026). A
  pull request is merged only while "Click test (local copy)" and "Click test (Netlify
  preview)" pass, and the report quotes the table from the live run after the deploy (the
  "App click test" run on `main`, summary tab). A feature that adds a screen or a control the
  walk cannot reach (behind sign-in, for example) adds a check for it to
  `tests/click/click-test.mjs` in its own pull request. A failure of the 6am run is fixed in a
  linked session the same day.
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
