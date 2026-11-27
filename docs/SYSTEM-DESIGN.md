# Airport Security — Full System Design

Design document for the next big version of the night-shift game. It covers the
eight systems agreed in discussion and how they connect to the code that already
exists (`src/config.js` → `SHIFT`, `src/shift/index.js`, `src/shift/passengers.js`,
`src/game/state.js`, `src/shift/security.js`).

Everything in this document is bought with **cash only** (never a premium
currency). Prices are suggestions; tune after playtests.

Where this doc says "existing", it means code that is already in the repo. Where it
says "new", it is work to do.

---

## 0. The core loop (one page)

```
 LOBBY ──► SHIFT n ──► queue of passengers ──► CHECK-IN (6 steps, existing)
                                                   │
                               something is off? ──┤── no ──► approve ──► next
                                                   │
                                                  yes
                                                   │
                                   FLAG ──► INTERROGATION ROOM (new)
                                             run 1–3 tests (each costs time + fear)
                                                   │
                                   DECIDE: Clear / Detain / Tase / Crucifix
                                                   │
                           right call ──► cash + case-file page + fear relief
                           wrong call ──► lost cash + fear + consequence later
                                                   │
                      every 5th / 10th shift ──► MAJOR INCIDENT (lockdown, landing, killer)
                                                   │
                           fear hits 100 ──► CRASH OUT ──► shift ends badly
```

The one resource that ties everything together is **fear** (the existing stress
meter, renamed "Crash Out" on the HUD). There is no health. The player loses when
they can no longer do the job.

---

## 1. Fear / Crash Out

> **Status: built (step 1).** `src/shift/fear.js` + `SHIFT.fear` in `src/config.js`.
> What shipped differs from the first draft below in four places:
> - The HUD label is **FEAR** with a stage chip (CALM / UNEASY / SHAKEN / PANIC), so the
>   game keeps its own wording.
> - **Crash out** gives one second wind per shift (`SHIFT.fear.blackouts`): you black out,
>   wake at the shift spawn with 40 % fear, everyone not yet checked in has left (anomalies
>   among them count as let through and one returns as the jumpscare) and the shift bonus is
>   lost. A second crash out on the same shift ends it. Waking "somewhere wrong" is not built.
> - Built sources: time, scares, mistakes (all existing), **eye contact** and **the watcher**
>   (a hallucinated figure in the hall from stage 2; looking at it breaks it and costs 4).
>   `dark`, `alone`, `bodyOnCam`, `nameSpoken`, `testFail`, `innocentDetained`, `ghostTouch`,
>   `lockdownStart`, `coworkerLost` wait for the systems that cause them.
> - Built relief: soda (existing) and a correct catch. Coffee, breathing, radio, coworkers and
>   the lucky charm are not built yet. Wrong test readouts at stage 3 wait for the tests (step 2).

### 1.1 What exists
- `st.stress` 0–100 in `src/shift/index.js`, `addStress(v)` at line ~392,
  crash check at ~1273, HUD bar via `hud.update(dt, { stress })`.
- Tuning in `SHIFT.stress` (`src/config.js`): `perSecond, scare, flicker,
  wrongTase, missedAnomaly, soda, caught, crash`.
- `setTension(stress / 100)` already drives audio.

### 1.2 Changes
Rename nothing in code (keep `stress`), but treat it as the game's only life bar.
Extend `SHIFT.stress` with the new sources below and add a **stage** system.

#### Fear sources (additions to `SHIFT.stress`)
| key | value | when |
|---|---|---|
| `eyeContact` | +0.6/s | an anomaly at the desk is looking straight at the player for >2 s |
| `dark` | +0.25/s | player is in a room with lights off |
| `alone` | +0.15/s | no coworker within 8 m (only when `coworkers` is unlocked) |
| `bodyOnCam` | 10 | first time a camera feed shows a victim |
| `nameSpoken` | 20 | the killer says the player's display name |
| `testFail` | 3 | a test result comes back "anomalous" |
| `innocentDetained` | 8 | guilt: an innocent was detained/tased |
| `ghostTouch` | 25 | a ghost reaches the player |
| `lockdownStart` | 12 | sirens |
| `coworkerLost` | 10 | a coworker quits or is replaced |

#### Fear relief
| source | value | cost / limit |
|---|---|---|
| Soda (existing) | −28 | one can at a time, free |
| Coffee machine (new, break room) | −35 | 20 s away from the desk; 2 per shift |
| Breathing minigame (new) | −20 | 6 s hold/release rhythm; player can't move; interrupted by any scare |
| Coworker nearby | −0.3/s | only while a *real* coworker is within 8 m |
| Radio (new) | −0.2/s | 10 % chance per shift it switches to static + a voice (+8 instead) |
| Correct call | −6 (existing `caught`) | — |
| Lucky charm (booth decoration, cash) | −5 at shift start, caps fear gain from `flicker` at 2 | one-time purchase |

#### Fear stages
Compute `stage = floor(stress / 25)` each frame; emit `fear:stage` when it changes.

| stage | range | visible effects | hidden effects |
|---|---|---|---|
| 0 | 0–24 | normal | — |
| 1 | 25–49 | heartbeat loop, light vignette | timing minigames: hit-zone shrinks 10 % |
| 2 | 50–74 | whispers, faces flicker on innocents for 1 frame | **false tells**: 15 % of innocents show one random visual tell (never `photo`/`idlook` — documents stay honest) |
| 3 | 75–99 | camera drift, screen tilt ±2°, desaturation | test readouts have 20 % chance of being **wrong**; the HUD shows a "?" on the result |
| 4 | 100 | **CRASH OUT** | see below |

Stage 2–3 are the design's teeth: fear makes the player worse at the game, which
makes mistakes, which makes fear. The counter is to manage it like health.

#### Crash Out
1. Screen whites out, scream SFX, controls locked 2.5 s.
2. Player wakes in the break room. The shift continues but:
   - all remaining passengers are auto-approved (anomalies let through → `missed` pay),
   - the completion bonus is lost,
   - `state.crashOuts++` (saved; shown as a stat).
3. From shift 8 upward, 25 % chance to wake up somewhere wrong (X-ray hall, dark;
   the lights come on one by one as the player walks back). Pure atmosphere, no
   mechanical penalty.

#### Carry-over (Endless mode only)
Fear at the end of a shift is carried into the next at 50 %. Story shifts start at 0.

---

## 2. Investigation: flag → test → decide

> **Status: step 2 built** (`src/shift/screening.js`, `screenroom.js`, `screentests.js`;
> `SHIFT.screening` in `src/config.js`). The flag intercom, the screening room, the
> **eye exam** and **fingerprint** tests and the Clear / Detain / Tase decisions work.
> Differences from the draft below:
> - The room is east of the check-in hall (not off the back wall): suspects enter from
>   the hall, the officer from a new door in the counter room's right wall. The lockdown
>   panel moved 0.6 m along that wall to make room.
> - The check-in queue is **not** paused while a suspect waits: the next passenger comes
>   to the desk and starts ringing the bell. That is the pressure not to test everyone.
> - Fingerprints are an alignment game (drag the live print onto the ID record), not
>   spot-the-difference: a matching print has no differences to find.
> - Readings are `pass` / `fail` / `unclear`; an unclear result can be re-run once.
> - Until the classes of step 3 exist, an anomaly simply fails at least one of the two
>   tests and innocents pass both (`screenProfile` in `passengers.js`). The innocent
>   classes that fail one test (nervous, prosthetic, elderly) arrive with step 3.
> - A cleared anomaly follows the existing "let through" path (the X-ray hall can still
>   catch it); one left in the chair too long vanishes and returns as the jumpscare.
> - **Step 4 built:** the **lie detector** ($300) and the **brain scan** ($600) are in the
>   room (a polygraph on a cart, a sensor halo that lowers from the ceiling), and a suspect
>   may have three of the four tests run on them. The lie detector is "pick a question,
>   then capture its response as it crosses the chart"; the first question is a control,
>   which is how a nervous innocent (stress on every answer) differs from a smuggler
>   (stress only on the questions that matter). The brain scan is four timed slices.
>   The body scanner's class images (clean / prosthetic / hollow / too many bones) were
>   added with step 3.
> - Not built yet: the body-scan "mark the part" step, the camera panel (§2.5), adaptive
>   anomalies (§2.7), test upgrades.

### 2.1 What exists
- Six-step check-in (`index.js`), with outcomes `approved | caught | lockdown |
  wrongTase | wrongLock` in `resolve()`.
- Anomaly tells in `passengers.js`: `photo, idlook, name, dob, stare, grin, voice`.
- X-ray hall for bags and body scans (`security.js`) with Pass/Deny.

### 2.2 New flow
Add a **Flag** button to the station (next to the lockdown button). Flagging:
- plays an intercom line ("Please step into room B"),
- walks the passenger to the **Interrogation Room** (new room off the booth's back
  wall, 6 × 5 m, one chair, five test stations around the walls),
- pauses the queue timer for that passenger (the others keep waiting; each waiting
  passenger after the 3rd adds `+0.1/s` fear — the pressure not to test everyone).

Inside the room the player can run up to **three tests**, then must decide.

| decision | if anomaly | if innocent |
|---|---|---|
| **Clear** | `missed` (existing: −15 cash, +35 fear) + a consequence (§2.6) | `checkIn` pay as normal |
| **Detain** (cuffs; needs ≥1 failed test) | `catch` pay ×1.0, "Detained" case page | −20 cash, +8 fear, queue mood drops |
| **Tase** | `catch` pay ×1.0 (existing) | `wrongTase` (existing) |
| **Crucifix** (ghost class only) | banish, `catch` ×1.2 | nothing happens; wasted 20 s cooldown |

**Evidence bonus**: a correct Detain/Tase backed by **two different failed tests**
pays `+15` ("Perfect read") and gives −10 fear. This is what trains players to
test instead of guess.

### 2.3 The five tests
Each test is a 5–10 s minigame and returns a **reading** (`pass | fail | unclear`).
`unclear` happens on a bad minigame performance or at fear stage 3.

| test | unlock | minigame | human reading | anomaly reading |
|---|---|---|---|---|
| **Eye exam** | shift 2 (free) | drag a penlight across both eyes within 6 s | pupils shrink + follow | no reaction / backwards / slit or star pupil / eyes keep tracking after the light leaves |
| **Fingerprint** | $150 | spot-the-difference: 3 points to click on a side-by-side print in 8 s | ridges match the ID | no ridges / six fingers / identical print on every finger / mirror image |
| **Lie detector** | $300 | pick 3 of 6 questions; needle line scrolls; player marks spikes | spikes on the stress questions only | flatline everywhere / spikes where the answer contradicts the passport / repeats your question |
| **Brain scan** | $600 | sweeping line, press when in the target; 4 hits = 4 slices; misses blur the image | normal | no brain / two / something curled / dark static |
| **Body scan** | free (the arch + skeleton kiosk already exist in the X-ray hall) | existing Scan Passenger flow; new: tap the wrong body part on the kiosk screen to mark it | normal skeleton | missing arm bone / extra ribs / no jaw / second skeleton / organs misplaced / nothing at all |

The body scan is the one test that happens **outside** the interrogation room: it
stays at the arch in the X-ray hall (`security.js`), so a flagged passenger can be
walked there, or the anomaly can be caught on its normal route as it is today. What
is new is the set of skeleton anomalies painted in `xpaint.js` and the "mark the
part" tap, which counts as a failed test for the evidence bonus.

Difficulty scales with shift number: narrower targets, faster lines, more questions.
Upgrades (cash): faster scan line, zoom lens for prints, extra polygraph question,
"second opinion" (re-run one test for free, once per shift).

### 2.4 Anomaly profiles

> **Status: step 3 built** (`src/shift/anomalies.js` is the table). Live now: **mimic,
> hollow, stretched** (anomalies), **smuggler** (the "liar": a human, so it is
> `data.smuggler`, not `data.anomaly`) and the innocents **nervous, prosthetic, elderly**.
> Differences from the draft below:
> - With only the eye exam and fingerprints built, the profiles were shifted so every
>   live class can be told apart today: the hollow fails the eye exam and has no
>   fingerprints (it has no hands); the mimic and the smuggler fail fingerprints; the
>   stretched fails the eye exam. The `lie`, `brain` and `cam` readings from the draft
>   are stored in the table for the tests still to build.
> - The hollow's visible tell is a head floating over an empty collar (hands are hidden
>   by the counter); the stretched grows while unwatched; the mimic's face slips.
> - Innocents: the nervous flyer passes every test that exists (its false positive is
>   the lie detector, step 4); the elderly's worn prints read ABNORMAL; the prosthetic arm
>   shows on the X-ray hall's body scanner and as a note on the booking record.
> - A reveal card names the class once a case is settled, right or wrong.
> - **Since step 8:** `spirit` is live (see §5). **Not built:** `infected` (in the table,
>   disabled: it needs the disinfectant), per-class miss consequences beyond the jumpscare (§2.6),
>   adaptive anomalies (§2.7).
Replace `p.anomaly = { tells }` with a **class** + tells + a test profile:

```js
p.anomaly = {
  cls: 'mimic',          // see table
  tells: ['photo', 'stare'],   // visual/document tells (existing system)
  tests: { eye: 'pass', print: 'fail', lie: 'pass', brain: 'fail', body: 'pass', cam: 'noReflection' },
  counter: 'taser',      // taser | crucifix | disinfectant | none
}
```

| class | tells drawn from | fails | counter | notes |
|---|---|---|---|---|
| `mimic` | photo, idlook, name | print, brain, cam | taser | copies a cleared passenger's face (§3) |
| `hollow` | stare, voice | lie (flatline), brain, body (no organs) | taser | sleeves don't bend |
| `stretched` | grin | eye, body (extra vertebrae), cam (too tall) | taser | |
| `liar` (smuggler) | name, dob | lie, print (wrong ID) | detain | human; tasing is allowed but pays less |
| `spirit` | dob (1900s ticket) | thermal shows nothing; all other tests `unclear` | crucifix | taser passes through |
| `infected` | voice, grin | body (dark veins), eye | disinfectant | spreads to the next 2 in queue if missed |
| `innocent-nervous` | stare *or* voice | **lie only** (false positive) | none | must be cleared; detaining costs |
| `innocent-prosthetic` | — | **body only** | none | medical card in wallet (new document) |
| `innocent-elderly` | — | **print only** (worn prints) | none | |

Rule: **25 % of flagged-looking passengers are innocent classes.** That is what
prevents "tase everything".

Generation: `makePassenger(seed, { anomaly, cls })`. Class weights by shift:

```
shift 1–3 : mimic, hollow, nervous
shift 4–6 : + liar, stretched, prosthetic
shift 7+  : + spirit, infected, elderly
shift 10+ : adaptive (§2.7)
```

### 2.5 Cameras ("what your eyes miss")

> **Status: step 5 built** (`src/shift/cameras.js`). The camera desk in the booth opens
> a panel with five live feeds (entrance, check-in hall, X-ray hall, screening room, gate
> lounge), and its wall screen cycles them live. Built: **reflections** in the entrance
> glass (the mimic has none), the stretched at **full height** on camera (nobody is
> looking at it while you watch a screen), **thermal** ($400: the hollow is cold, a
> smuggler carries a cold package, the nervous run hot), **rewind** ($250, ten seconds)
> and **static** when any anomaly is close to the active lens.
> Differences from the draft below: the fourth feed is the screening room (there is no
> break room yet) and a gate-lounge feed was added; static reacts to every anomaly, not
> only spirits; the fear system's watcher never shows on camera.
> **Not built:** the queue count check (it needs a case with an extra, unlisted figure).
Existing CCTV camera in the hall + the booth monitor. New: a **Camera Panel** on the
booth monitor with 4 feeds (queue, hall, X-ray hall, break room) and:
- **Reflection check**: glass doors in the hall are rendered with a second camera;
  `mimic` has no reflection, `spirit` is *only* in the reflection.
- **Count check**: the panel shows "QUEUE: 6"; the feed shows 7 → one is a mimic.
- **Rewind** ($250): a 10 s ring buffer of the feed (store positions, replay with
  the same figures; no video).
- **Thermal** ($400): figures rendered as heat blobs; humans warm, `spirit` absent,
  `infected` has a hot throat.
- **Static** near `spirit`/`infected` within 3 m of the camera.

### 2.6 Consequences of a miss
`missed` already pays −15. Add a delayed consequence (fires 20–60 s later):

| class | consequence |
|---|---|
| mimic | reappears in the queue as a copy of a *coworker* |
| hollow | jumpscare (existing) |
| stretched | stands behind the player in the next camera cut |
| liar | nothing — but the Supervisor fines you at shift end (−30) |
| spirit | lights flicker all shift (`flicker` fear ×3) |
| infected | the next two queue passengers become `infected` |

### 2.7 Adaptive anomalies (shift 10+)
Track `state.caughtBy[cls][test]` counts. When a class has been caught by the same
test ≥5 times, that test flips to `pass` for that class with 60 % probability and a
case-file note appears: *"They've learned to beat the eye exam."*

---

## 3. Coworkers (and tasing them)

> **Status: step 6 built** (`src/shift/coworkers.js`, `SHIFT.coworkers` in config).
> On the floor: **Mo** (fear relief when you stand with him, one true hint per shift),
> **Dez** (sits on the side table eating; talks too much; covers the bell for you once he
> likes you; a free soda at full trust) and **Priya** (in the hall; radio calls that are
> right about 60 % of the time). Trust -3..+3 is saved, with the stop-helping and walk-out
> thresholds; the **replaced** case works for all three (a copy comes back from the break
> missing a detail, never blinks, gives wrong advice, and comes for you if left alone);
> tasing a copy rescues the real one, tasing a real coworker costs cash and trust (Dez:
> the Workplace Incident badge).
> Differences from the draft below: there is no second booth, so Mo is in your booth and
> Priya is a hall officer whose "mistakes" are bad radio calls, not waved-through
> passengers; coworkers cannot be sent to the screening room (the taser is the only
> decision); the fear relief radius is 4.5 m, not 8, and there is no penalty for being
> alone.
> **Not built:** Ivo the janitor, Supervisor Hale, "It's me, open the door" (needs the
> lockdown step), the "never hired" extra coworker, and server sync of trust.

### 3.1 Cast (all original; rename freely)
| id | name | role | effect on player | trick |
|---|---|---|---|---|
| `vet` | Mo | 30-year veteran, next booth | −0.3/s fear when near | gives one true hint per shift |
| `slack` | Dez | sits on your desk, eats | +0.1/s fear while talking | comedy lines; can be tased for a badge |
| `rookie` | Priya | eager | — | 10 % chance per shift to approve an anomaly at her own booth; the player sees it on camera and can intercept at the guard door |
| `janitor` | Ivo | mop, no lines | — | appears on camera in rooms he couldn't have reached |
| `boss` | Supervisor Hale | strict | fines/bonuses | present on Inspector Visit shifts |

Coworkers are `buildFigure` officers (existing, `civilian: false`) with `makeLife`
for blinking, talking and radio calls. They extend `staff.js` (`createStaff` /
`guardLook`), which already runs the patrolling guards: a coworker is a guard with a
name, a schedule (booth → break room → booth), dialogue and a `trust` value. The
existing anonymous guards stay as background staff and can also be "replaced" from
shift 8 (a guard standing at the wrong post, facing the wall).

### 3.2 Coworker anomaly cases
| case | trigger | tell | resolution |
|---|---|---|---|
| **Replaced** | shift ≥5, 20 % | returns from break with the wrong name tag / wrong hand / doesn't know the player's name | flag → tests (same profile as `mimic`) |
| **"It's me, open the door"** | during lockdown | knocks on the booth door; camera shows the real one in the break room | don't open; tase through the window = catch |
| **Never hired** | shift ≥8, once | a sixth coworker nobody mentions; very helpful | lie detector: contradicts HR board on the wall |

### 3.3 Tasing a coworker
```
if (coworker.anomaly)      → catch pay ×1.5, real coworker found in the closet, +trust
else if (coworker.id==='slack' && !proof) → −15 cash, 'Workplace Incident' badge, funny line, trust −1
else                       → −40 cash, trust −2, fear +8
```
`trust` per coworker, −3..+3, saved. At −2 they stop helping for 2 shifts; at −3 they
quit (`coworkerLost` fear, booth stays empty for the rest of the run). At +3 they
give an extra hint per shift.

---

## 4. Lockdowns

> **Status: step 7 built** (`src/shift/lockdown.js`, `SHIFT.lockdown` in config).
> In the game: the **breach** lockdown (triggered by three anomalies let through, or by
> chance late in a shift from shift 6) and the **power failure** variant (from shift 8:
> dark terminal, dead cameras and doors until three breaker boxes are thrown). Sirens and
> beacons, desk shutters, three new fire shutters and the existing doors sealing; up to
> three intruders (the ones you let through tonight come back first) that path through
> the rooms, hammer on shut doors and force them; the **door panel** and **PA chime** on
> the camera desk; the taser; hiding in the **locker** (seen going in = found); the timer,
> the ALL CLEAR and the pay. Check-in is paused for the duration.
> Differences from the draft below: a lockdown is always "hold out for the timer" (there
> is no separate hunt-them-all objective, though stopping all of them ends it early);
> a forced door jams open for a while instead of breaking for good; a crash out during a
> lockdown ends it without the bonus.
> **Not built:** the infection and coworker ("It's me, open the door") variants, the
> flashlight, hiding places other than the booth locker, coworkers reacting to a lockdown
> (they carry on as normal) and passengers sheltering.

### 4.1 Trigger
- 3+ anomalies let through in one shift
- emergency landing (§6) ends
- killer confrontation (§7)
- random: `0.05 * shift` chance at the 70 % mark of a shift, shift ≥6

### 4.2 Phases
1. **Alarm** (5 s): red lights, sirens, every door seals, `lockdownStart` fear.
2. **Objective** (60–120 s), one of:
   - *Survive* — stay alive until the timer ends.
   - *Hunt* — find and neutralise N threats shown as "UNKNOWN" on the camera panel.
   - *Restore* — reach the breaker room and flip 3 switches.
3. **Resolution**: doors open, pay `lockdown` × threats handled, fear −15.

### 4.3 Tools
- **Door panel** (booth): open/close 6 door sections; a closed door holds a
  physical threat for 15 s, holds a ghost 0 s.
- **PA**: play a chime in a room; threats path toward it for 10 s.
- **Hiding spots**: under the desk, locker, closet. Fear stops rising, but the
  cameras are off and a threat that saw you enter will find you.
- **Flashlight** (existing gear `tacflash`): the only light in Blackout lockdowns.

### 4.4 Variants
| variant | difference |
|---|---|
| Infection | spreads room to room every 20 s; seal doors ahead of it |
| Blackout | no power; cameras off; sound cues only |
| Coworker | locked in with one coworker; one of you is not real — he says the same about you |

---

## 5. Ghosts

> **Status: step 8 built** (`src/shift/ghosts.js`, `SHIFT.ghosts` in config).
> In the game: the **crucifix** ($200 cash, slot 3, 4 m, 20 s cooldown, bought in the lobby
> shop or from its mount on the booth wall), the **flier**, the **crier**, the **camera
> ghost** and the **lights ghost** with the **breaker box** reset (3 s hold), plus the
> `spirit` passenger class from §2.4 (taser passes through, crucifix moves it on).
> Differences from the table below: hauntings are more frequent than drafted
> (`0.5 + 0.1 x shift` per shift, capped at 3, instead of `0.1 + 0.03 x shift`); the
> crier has no toilets to sit in, so it kneels in the halls, costs fear only if you walk up
> to it or stare, and pays a little if you leave it alone; the lights ghost takes the
> building in four stages rather than room by room, and the crucifix makes it flinch but
> only the breaker ends it; the camera ghost is beaten by 5 s of screen time in total.
> **Not built:** the gate crowd, the copy-ghost, ghosts during lockdowns, the spirit being
> visible only as a reflection on camera (it shows cold on thermal instead), and a
> spirit can still be detained in the screening room like any other anomaly.

Ghosts never come to the desk. They haunt the building between passengers and
during lockdowns. The taser does nothing; the **crucifix** (new gear, $200, 20 s
cooldown) banishes within 4 m.

| ghost | behaviour | counter | fear if it reaches you |
|---|---|---|---|
| Flier | drifts through walls toward the booth, 0.8 m/s | crucifix | 25 |
| Lights | turns rooms dark one by one; when all are dark it is behind you | breaker box reset (3 s hold) | 25 |
| Crier | sobbing in the toilets; approaching = +fear; it follows you if you look | leave it | 10/visit |
| Camera | only on feeds; moves when not watched | keep its feed on screen | 25 |
| Gate crowd | 1950s passengers at a closed gate, once per 10 shifts | PA announcement of their flight → +50 cash, −20 fear | none |
| Copy-ghost | a passenger you already cleared | crucifix reveals; taser passes through | 15 |

Spawn: `0.1 + 0.03 * shift` ghosts per shift, from shift 4. Never more than one at a
time outside lockdowns.

---

## 6. Burning emergency landing

> **Status: step 9 built** (`src/shift/landing.js`, `SHIFT.landing` in config).
> In the game: the incident on every 10th shift (and by chance from shift 12); the tannoy
> and the burning aircraft over the roof and down across the road (wreck, sky glow, smoke,
> a burning engine outside the doors); 6-8 survivors through your desk with no papers,
> triaged by seat number against a **manifest**, and the **Send to the Medic** action;
> three things that came off the plane (**The Unburnt**, **Seat Zero**, **The Second
> One**); a triage corner with a medic and an ambulance outside; two **hall fires** and the
> **extinguisher** (free, slot 4); sprinklers if a fire is left; pay, the Hero badge and a
> doubled shift bonus.
> Differences from the draft below: the aircraft comes from behind the terminal and is
> seen passing over and hitting the ground through the entrance, not descending in the
> hall windows; there are 6-8 survivors (not 12-18) and no 4-minute timer, because each
> one is a decision at the window; fires always break out (26 s and 58 s in) rather than
> only if you fall behind, and they are put out by short bursts; the "49th" case became
> The Second One (a duplicate seat, one over the rescue count); it ends when the last
> survivor is dealt with, not in a Survive lockdown.
> **Not built:** The Pilot case, counting survivors on camera, the board in the lounge
> flipping to EMERGENCY LANDING, cameras blurred by smoke, and the closing lockdown.
> Survivors already with the medic cannot be tased.

A **Major Incident** every 10th shift (and 10 % random from shift 12).

1. **Approach** (20 s): board flips to `EMERGENCY LANDING — GW 7xx`; the hall windows
   show a plane descending with a fire trail (sprite + particle emitter, existing
   `createEmitter`).
2. **Flood**: 12–18 survivors enter at once — soot-stained, limping, coughing.
   Queue timer: 4 min for all of them.
3. **The thing that got off the plane**: 2–3 of them are anomalies drawn from the
   crash table below. The **manifest** on the monitor says `48 ON BOARD`; count the
   survivors on camera.
4. **Fire**: a timer; if under 50 % processed at 2 min, smoke fills the hall
   (cameras blurred, `dark` fear), and the player must use the extinguisher
   ($0, break-room wall) on two hallway fires to keep the route open.
5. Ends in a **Survive** lockdown (60 s) as the fire crews arrive.

| crash case | tell | test |
|---|---|---|
| The Unburnt | perfectly clean among soot-covered survivors | body: skeleton is charred black |
| Seat 0 | boarding pass seat `0A` | documents |
| The Pilot | "I flew it" — the camera shows the real pilot in the cockpit | cam |
| 49th | manifest count | cam count |
| Real survivor (innocent) | burned, scared | all pass; send to the medic (new button) → +20 cash, −10 fear |

Pay: `completeBonus × 2`; a "Hero" badge if no survivor was tased.

---

## 7. The killer who remembers

> **Status: step 10 built** (`src/shift/killer.js`, `SHIFT.killer` in config,
> `state.killer` in the save).
> In the game: his visits every 3-5 shifts from shift 3 in a new disguise; the constants
> (gold ring, scarred knuckles, the ring tapped on the counter, three phrases); a line each
> visit about how the last one went; three replies (kind / by the book / rude); the saved
> log and affinity; the **wanted notice** from his third visit and detaining him on the
> strength of it; the folded note on his second visit; a true warning note when he likes
> you; the **phone call** and finding him on a camera when he does not; and two endings
> (caught three times = a letter from prison and a reward; five kind visits = he leaves).
> Differences from the draft below: `ignored` is recorded whenever he is let through with
> the notice up; being caught does not make a test unreadable, he simply escapes until the
> third time; the endings are reached through ordinary visits rather than a confrontation
> lockdown; the phone call can come on any shift he is not visiting once he dislikes you.
> **Not built:** the bag on the X-ray belt (phase 2), the visit as a new coworker
> (phase 4), the Confrontation lockdown and the revenge hunt (phase 5), victims on the
> camera feeds, the Taken over and Hunted endings, and the janitor's case his goodbye
> note points to.

A single persistent human antagonist. Not supernatural; passes every anomaly test.
Internal id `killer`; give him a name the player never learns until the ending.

### 7.1 Appearance
Every 3–5 shifts from shift 3, he joins the queue as an ordinary passenger with a new
disguise (hat / glasses / beard / name). **Constants** the player can learn:
a ring on the right hand, a scar across the left knuckles, and he always says one
of three phrases (*"Nice booth."*, *"Quiet tonight."*, *"I'll remember this."*).
His documents are always valid. His tests always pass. The only honest tell is the
**wanted poster** that appears on the noticeboard from his 3rd visit.

### 7.2 Memory (saved in `state.killer`)
```js
killer: {
  met: 0,                  // visits
  log: [],                 // one entry per visit: 'kind' | 'rude' | 'hurt' | 'caught' | 'ignored'
  affinity: 0,             // −5..+5 derived from the log (kind +1, rude −1, hurt −2, caught −1, ignored −2)
  escaped: 0,              // times caught then escaped
  phase: 0,                // story phase 0..6
  seenName: false,
}
```
Dialogue at the desk offers 3 replies each visit (polite / neutral / rude).
`hurt` = tased without a failed test. `caught` = detained with the poster as evidence.
`ignored` = cleared while the poster was up.

### 7.3 Behaviour by affinity
| affinity | what he does between visits |
|---|---|
| ≥ +2 | leaves a true warning note on the desk about one anomaly this shift |
| −1..+1 | nothing; occasional camera stare |
| −2..−3 | phone calls to the booth describing what you're doing *right now* (he is on one feed — find it: +30 cash) |
| ≤ −4 | **revenge**: he appears in the next lockdown as a *Hunt* threat the cameras label by name; `nameSpoken` fear |
| any, `ignored ≥ 2` | victims appear on feeds (`bodyOnCam` fear each shift) until he is dealt with |

Each `caught` → he escapes before the next visit (`escaped++`) and one test that was
used on him becomes `unclear` for him forever.

### 7.4 Story phases
| phase | trigger | event |
|---|---|---|
| 0 | first visit | *"Nice booth. I'll remember it."* |
| 1 | 2nd visit | folded note at shift start: *"Shift N. Same time."* |
| 2 | 3rd visit | his bag on X-ray: tools… and a photo of the player's booth |
| 3 | 4th visit | the phone call (above) |
| 4 | 5th visit | he is the new coworker, `rookie`'s replacement. All tests pass. The player must decide with no proof |
| 5 | 6th visit | **Confrontation** lockdown (Hunt, 120 s). Outcome by affinity |
| 6 | after | ending |

### 7.5 Endings
| ending | condition | result |
|---|---|---|
| Caught | detained in phase 5 with poster + 1 failed test (the only time a test can fail: fingerprints vs the poster) | letter from prison 3 shifts later; `+500` cash; case page |
| Taken over | `ignored ≥ 3` by phase 5 | he's gone; endless shifts gain a permanent +1 anomaly per shift; red page |
| Spared | affinity ≥ +4 and never `hurt` | he leaves; last note: *"You were kind. Watch the janitor."* — unlocks the janitor's case |
| Hunted | affinity ≤ −4 and the player survives the lockdown | he vanishes; returns once per 10 endless shifts as a Hunt threat |

---

## 8. Endless mode

> **Status: step 11 built** (`src/shift/endless.js`, `SHIFT.endless` in config).
> In the game: an **Endless zone** in the lobby (unlocks after shift 20); a run that starts
> at shift 21 and goes shift after shift from the summary screen (Next / Cash Out) with
> half your fear carried over and pay x `1 + 0.1 x (n - 20)`; five **modifiers**
> (Blackout, Storm, Costume Night, Silent, Inspector Visit), one per shift and more as the
> numbers climb; the three endless-only cases (**doubled**, **backwards**, **extra
> door**); and local records for the furthest shift and the best accuracy. Major incidents
> (the landing every 10th shift) and the man who remembers carry over by shift number.
> Differences from the draft below: a run always starts at 21 rather than continuing a
> saved counter; the passenger cap is 12, not 14; modifiers stack by shift number
> (21-25 one, 26-30 two, 31+ three) and are capped at three; Storm makes the line 35 %
> longer, not double; Costume Night hides faces with masks but the other tells still work;
> `doubled` puts the copy a couple of places behind the original rather than directly
> after it.
> **Not built:** the Rewind, VIP and Holiday modifiers, leaderboards on the lobby boards
> (the two records are saved and shown on the summary only), and a third kind of Major
> Incident.

Unlocked after story shift 20 (or `bestShift ≥ 20`).

- Shift counter continues from 21. `passengers(n)` cap raised to 14.
- **Modifiers**: one random per shift, +1 stacked every 5 shifts, drawn from:
  Blackout, Storm (queue ×2, mood down), Costume Night (faces hidden; tests only),
  Silent (no voice lines), Inspector Visit (pay ×2, mistakes ×3), Rewind (same
  shift again with one passenger changed), VIP (bodyguards; one is the anomaly),
  Holiday skins.
- **Major Incident** every 10 shifts: landing / killer return / infection lockdown.
- Fear carry-over 50 %.
- Pay multiplier `1 + 0.1 * (n − 20)`.
- **Endless-only classes**: `doubled` (two identical passengers in a row, one real),
  `backwards` (the clock runs backwards; anyone cleared during it was an anomaly),
  `extraDoor` (a door appears in the booth; something knocks; never open it — opening
  = instant crash out).
- Leaderboards (local for now): furthest shift, best accuracy (correct calls / calls).

---

## 9. Case files (collection)

A book in the lobby (`state.cases`): one page per class/case id.

- Unlock on a **correct** identification → sketch, notes, which tests it fails, a
  3-line story.
- **Red pages** unlock on a **miss** → what it did after it got past you.
- Pages show `???` until found. Progress rewards (cash-free, milestone-based):
  25 % booth decoration, 50 % uniform, 75 % title "Anomaly Hunter", 100 % the
  secret final shift ("Shift 0").
- Daily quest pool (existing `QUEST_POOL`) gains: *Flag 3 passengers*, *Get a
  Perfect read*, *Banish a ghost*, *Finish a shift under 50 % fear*.

---

## 10. Economy (cash only)

| item | price | where |
|---|---|---|
| Eye exam | free (shift 2) | — |
| Fingerprint station | 150 | lobby shop |
| Lie detector | 300 | lobby shop |
| Brain scan | 600 | lobby shop |
| Body scan (existing arch) | free | — |
| Body scan "deep mode" (organs + thermal overlay on the kiosk) | 800 | lobby shop |
| Crucifix | 200 | gear |
| Disinfectant | 120 | gear (3 charges, refilled free each shift) |
| Camera rewind | 250 | upgrades |
| Thermal camera | 400 | upgrades |
| Second opinion | 350 | upgrades |
| Lucky charm | 180 | booth decorations |
| Radio | 90 | booth decorations |
| Coffee machine | 220 | break room |

Pay additions to `SHIFT.pay`: `detain: 30, perfectRead: 15, medic: 20, hero: 100,
innocentDetained: -20, coworkerWrong: -40, coworkerRight: 45, killerFound: 30`.

---

## 11. Save data (additions to `state` in `src/game/state.js`)

```js
{
  crashOuts: 0,
  tests: { eye: true, print: false, lie: false, brain: false, body: true, bodyDeep: false },
  upgrades: [],                 // 'rewind' | 'thermal' | 'second' | ...
  decor: [],                    // 'charm' | 'radio' | 'coffee'
  trust: { vet: 0, slack: 0, rookie: 0, janitor: 0 },
  caughtBy: {},                 // cls -> { test -> count }  (adaptive anomalies)
  cases: {},                    // id -> { found: bool, red: bool, at: shiftNo }
  killer: { met: 0, log: [], affinity: 0, escaped: 0, phase: 0, seenName: false },
  endless: { unlocked: false, best: 0, bestAccuracy: 0 },
  badges: [],                   // 'incident' | 'hero' | 'sharpEye' | ...
}
```
Bump `SAVE_KEY` to `-v2` and migrate by `Object.assign(fresh(), old)` (already how
loading works).

---

## 12. Module map (new files)

```
src/shift/
  fear.js          stage logic, false tells, readout corruption, crash out
  flag.js          Flag button, walk to room, decision UI
  interrogate/
    room.js        the room geometry
    eye.js  print.js  lie.js  brain.js  body.js   (one minigame each, same interface)
  cameras.js       4-feed panel, reflection/thermal/rewind
  coworkers.js     cast, schedules, trust, replacement cases
  lockdown.js      phases, door panel, PA, hiding
  ghosts.js        six ghost behaviours, crucifix
  landing.js       emergency landing event
  killer.js        memory, visits, phases, endings
  endless.js       modifiers, carry-over, leaderboards
  cases.js         case-file registry (data) + unlock hooks
```

Two **new rooms** are needed, both off the counter room and built with the same
kit as `room.js`: the **interrogation room** (§2.2) and a small **break room**
(coffee machine, radio, lockers to hide in, extinguisher, breaker box). Until the
break room exists, Crash Out wakes the player at the shift spawn and the existing
staff cooler stays the only fear relief.

Minigame interface:
```js
export function createTest(ctx) {
  return { start(passenger, onResult /* 'pass'|'fail'|'unclear' */), update(dt), stop() }
}
```

Anomaly data lives in **one table** (`src/shift/anomalies.js`) so that cases,
profiles, consequences and case-file text are defined once.

---

## 13. Build order (and what each step unblocks)

| # | step | unblocks | size |
|---|---|---|---|
| 1 | Fear stages + false tells + crash-out rework — **done** (`src/shift/fear.js`) | everything | S |
| 2 | Flag → interrogation room → decide; Eye exam + Fingerprint — **done** (`src/shift/screening.js`) | the investigation loop | M |
| 3 | Anomaly classes + profiles + innocent classes; `anomalies.js` table — **done** (spirit / infected wait for their counter-tools) | 4, 5, 9 | M |
| 4 | Skeleton anomalies on the existing arch kiosk (`security.js` + `xpaint.js`), Brain scan, Lie detector — **done** (the "mark the part" tap on the body scan is not built) | full test set | M |
| 5 | Camera panel (reflection, count, rewind, thermal) — **done** (`src/shift/cameras.js`; the count check is not built) | mimic, spirit, killer phone call | M |
| 6 | Coworkers + trust + replacement cases — **done** (`src/shift/coworkers.js`; janitor, supervisor and the lockdown case are not built) | 7, 8 | M |
| 7 | Lockdown framework + door panel + hiding — **done** (`src/shift/lockdown.js`; breach + power failure; infection / coworker variants and the flashlight are not built) | 8, 9, 10 | L |
| 8 | Ghosts + crucifix + breaker box — **done** (`src/shift/ghosts.js`; gate crowd and copy-ghost are not built) | — | M |
| 9 | Emergency landing — **done** (`src/shift/landing.js`; The Pilot case and the closing lockdown are not built) | — | M |
| 10 | Killer memory + phases + endings — **done** (`src/shift/killer.js`; the coworker visit, the confrontation lockdown and two of the four endings are not built) | — | L |
| 11 | Endless mode + modifiers + leaderboards — **done** (`src/shift/endless.js`; the Rewind, VIP and Holiday modifiers and lobby leaderboards are not built) | — | M |
| 12 | Case files book + lobby shop entries | — | S |

Steps 1–3 are the playable core; everything after is content on top of it.

---

## 14. Touch, small screens and performance (required for every system)

The project rule is that a feature is unfinished until it works on a phone in
portrait and landscape. Each system above therefore needs:

| system | touch path | layout note |
|---|---|---|
| Flag / Clear / Detain | on-screen buttons in the existing prompt + hotbar (taser = slot 1, soda = slot 2, crucifix = slot 3, disinfectant = slot 4) | tap targets ≥ 44 px |
| Eye exam | drag a finger = penlight | full-screen overlay, like View Screen |
| Fingerprint | tap the three differences | prints stack vertically in portrait |
| Lie detector | tap a question card; tap the needle strip to mark a spike | cards wrap to two rows at 360 px |
| Brain scan | one big tap button for the timing hit | bar spans the width; `clamp()` sizes |
| Body scan mark | tap the body part on the kiosk overlay | — |
| Camera panel | swipe between feeds, tap for rewind / thermal | one feed at a time on phones, 2 × 2 grid on desktop |
| Door panel / PA | tap a room on a floor-plan map | — |
| Breathing | hold and release anywhere on screen | — |
| Hiding | the interact prompt (E / tap) | — |

All minigames are DOM/canvas overlays in `shift/hud.js` + `shift.css` (same pattern
as View Screen), use Pointer Events, and never depend on pointer lock or hover.
Keep the HUD out of the platform's reserved areas (`bloxity.onReservedAreas`). Do
not bind **P**. Suggested keys: G flag, 3 crucifix, 4 disinfectant, C cameras,
H breathe.

Performance: camera feeds reuse the existing render-target approach (`feedRT`) at
low resolution and update one feed per frame, round-robin; on the Medium preset and
below, only the selected feed renders. Thermal and reflection are material swaps on
the same pass, not extra passes. Ghosts are one unlit sprite/figure each with no
shadow. The landing's survivors reuse passenger figures (cap 18, and walk them in
over 20 s so they are never all animating at the door at once).

---

## 15. Open questions for playtesting
- Is 25 % innocent-among-flagged too punishing early? Consider 15 % for shifts 1–3.
- Does fear carry-over make endless runs end too fast? Try 30 %.
- Should the killer be able to appear during an emergency landing? (Suggest no —
  too much at once.)
- Multiplayer (`@colyseus/sdk` is in deps): coworkers could be real players later;
  the trust system should then key by player id, not by cast id.
