# drumStudy metronome: acceptance tests

Run every test against the **live site** https://uriyastapps.github.io/StaviHub/drumStudy/ (add `?nc=<timestamp>` to skip the cache).

## Rules for the tester
- **Headless and silent.** Launch the browser headless with `--mute-audio`. Never play sound out loud.
- **Never write live data.** Route `**/rest/v1/**` and abort every non-GET request.
- **Measure clicks.** Hook `clkClick(when, accent, sound)`; `when` is in AudioContext time. Also hook `mtCancel(m, after)` and drop any logged click it cancels (`when > max(after, currentTime + 0.004)`), because those are never heard.
- **Measure the song clock.** Read the YouTube player through `CLK.list[i].player` (`getCurrentTime`, `getPlayerState`). Find the song's beats at `beats/<youtubeId>.json`.
- **Expect odd YouTube states.** Headless YouTube often reports state -1 while it plays, and then updates its time only every ~0.25 s. To estimate the true song time, use the first read of each new time value.
- **Retry flaky runs.** Ads or stalls happen. If a run is spoiled by them, rerun it, and say so in the report.
- **Required song:** "גשם חזק" (YouTube 0gDOtz-V4PE). Add at least one more song with a YouTube video.

## 1. Metronome types (picker `#clk-meter` and the per-song `.mt-meter`)
Every type plays one click per beat, never subdivisions.

| Type | Clicks |
|---|---|
| ללא הדגשה | all clicks equal, no accent |
| **1/4** | **1 (accent)**, 2, 3, 4: the accent falls on the 1st quarter of every bar |
| 2/4 | **1 (accent)**, 2, **3 (accent)**, 4 |
| 3/4 | accent on 1 of every 3 |
| 4/4 | accent on 1 of every 4 |
| 5/4 | accent on 1 of every 5 |
| 6/8 | accent on 1 of every 6 |
| 7/8 | accent on 1 of every 7 |

- The type names are shown in exactly this order.
- A change of type in one place shows everywhere.
- The accent pattern keeps counting correctly through every YouTube start, pause, resume and seek.
- **Songs whose bars are known from the score** (`downbeats` in the beats file, e.g. גשם חזק): while the song plays, accents fall on the song's own bar beats.
  - 1/4: on beat 1 of the bar.
  - 2/4: on beats 1 and 3.
  - 4/4: on beat 1.
- **Other songs:** the "🎯 ה-1 כאן" button is shown.
  - Pressing it on a song beat makes that beat the 1, and 1/4 accents fall on it, every 4 beats.
  - The mark is saved per song.

## 2. Metronome alone
- It ticks at the song's BPM, with even intervals (±2 ms).
- A song without YouTube ticks at its typed BPM.

## 3. YouTube first, then the metronome
- The first click comes within one beat of switching on.
- Every click is within ±10 ms of a song beat (the beats file, mapped through the YouTube clock).

## 4. Metronome first, then the song started in the middle (his main case)
- When the song starts, the metronome is on the song's beats within 2 s of the video's time starting to move.
- After that, every click is within ±10 ms of a song beat.
- No double click: no interval under 55% of a beat.
- No stop: no interval over 160% of a beat.
- At most one irregular interval, at the moment it locks.
- In an intro without drums, it keeps the tempo and does not go silent.

## 5. Pause, resume, seek
- **Pause YouTube:** the metronome keeps going at the same tempo, without a stop or a double click.
- **Resume:** it is back on the beats within 2 s, with the same limits as test 4.
- **Seek into the middle of the song:** it is back on the beats within 2 s.

## 6. Speed
- One speed control changes the YouTube speed and the metronome together.
- At 95% speed, the clicks stay on the beats.

## 7. Volume
- Normal clicks are not turned down by the limiter. For gain ≤ 0.8, the WaveShaper curve is the identity.
- The default type ("ללא הדגשה") is not quieter than an accented type's normal click.

## 8. General
- No page errors. A console `ERR_FAILED` from the blocked POST is expected.
- The songs tab loads at 1280 and 390 px wide.
- The notation renders.
- Starting a second video pauses the first.

Report every test as PASS or FAIL, with the numbers (intervals, errors in ms).

## 9. The clicks against the real drums (added 2026-12-24)
Comparing clicks with beats/<id>.json is NOT enough: in 2026-12 that file itself was wrong for גשם חזק (half of the song was off by up to a beat) and every test still passed.
- For every song with a beat file: the drum hits measured in the song's audio must sit on the beats from the first drum bar to the last (draw one row per bar; the kick/snare lines must be straight, with no drift).
- Songs with a score: the written kick and snare pattern must match the audio best at a shift of 0 beats, so the 1 of the bar is the real 1.
- On the live site: map each click to the video's time and compare it with the drum hits in the audio, at the start, middle and end of the song.

## 10. The 1 of every song (added 2026-12-27)
Until 2026-12-27 only 2 songs knew where the bar's 1 is; in all others the 1/4 accent fell on a random beat.
- Every beat file must have `downbeats`. No song may be left without them.
- The 1 is checked against the audio in two independent ways: where the chords change, and where the kick/snare pattern of the bar repeats. Both must agree through the whole song, not only on average.
- When YouTube starts while the metronome is already running, at most one bar changes length, and from then on the accent is on the song's 1.
- "🎯 ה-1 כאן" (songs without a score) moves the 1 and is remembered for the song.
- Therefore I Am: a 2-beat bar sits in the quiet break (about 2:20), so the 1 moves there.
- Every beat file has `dur` (the song's length). If YouTube's `progressState.duration` message gives another length (an ad; `getDuration()` keeps giving the song's length then), the metronome must not follow that clock.
- A song may change tempo: compare the pulse of the audio with the file in every part (בורא קדושים goes from 120 to about 98 BPM at 5:46).
- "🎯 ה-1 כאן" without a playing video must say that it is not saved.
- Therefore I Am: where exactly the 1 moves is not proven between 2:21 and 2:51.
- No clear pulse or 1 to measure: I Will Survive 2:28-3:16 and from 3:32, אני חופשי from 6:20. בביתך: 1 or 3 not proven after 1:10. Sledgehammer: the 1 is likely, not proven.
- Songs added 2026-12-30 (score + recording): Could You Be Loved, Born in the U.S.A., Paradise.
  - Born in the U.S.A. 4:04-4:20 (bars 121-128, free drum solo): only the start and the end are anchored; the beats inside are not proven.
  - Paradise: no drums before 0:34, at about 3:08-3:23 and at the very end; the beats there are only extended from the tempo. The recording has 6 bars before printed bar 1 (0:20.6), and it slows down slightly between about 1:00 and 2:15.
- Songs added later on 2026-12-30 (score + recording): Clocks, Crazy Little Thing Called Love, Chasing Cars, Help!, Beautiful Day, Don't Speak, Use Somebody.
  - Crazy Little Thing: the third verse has one bar fewer in the recording than on the sheet; the play order follows the recording.
  - Chasing Cars: the sheet is of a live version. The album plays the verse before the last chorus once, not twice; small drum details may differ.
  - Beautiful Day: the verses marked N.C. are empty on the sheet, so there the bars rest on the beat only. Use Somebody: 1:00-1:15 is weaker.
  - Paint It Black: sheet and recording part after about 1:26, so there is no play-along. The metronome's 1 after that point is not proven.
- 25 songs (ids 70-94) have only YouTube and a link to the sheet: no PDF, no beats file yet.
- 65 songs added at the end of 2026-12-30 (ids 95-155 and rows 81, 83, 88, 89; files marked `batch:61`): beats and the 1 come from the recording only, no play-along yet.
  - Times Like These: the 1 follows the sheet, including the ten 7/4 bars; the sheet ends at 3:26 and after that (free cymbals) the beats are not proven.
  - The 1 is likely, not proven: You're My Best Friend, I Got You (I Feel Good), Everybody Praise The Lord, I Won't Back Down (1 or 3), Rockin' Robin.
  - Bars of unusual length now follow the sheet (every PDF scanned for time signatures, 2026-12-30): Easy, Giving You All Control, Livin' on a Prayer, Carry On Wayward Son, True, Everybody Praise The Lord, You're My Best Friend. Message In A Bottle and Be Yourself are 4/4 throughout on the sheet, so the short bars found in the audio are gone; their 1 is likely, not proven (the chord changes disagree in part of the song).
  - The Chocolate and Satellite sheets are of live versions; the recording differs from them.
- PDF sheets are drawn page by page with vendor/pdfjs (phones show no PDF inside an iframe). Check with ~/drum-wip/tests/pdfview.py: every page drawn, none blank.
- 21 more songs (files marked `batch:21`), beats and the 1 from the recording only. O Come to the Altar, I Surrender, Trust In God are 6/8 (clicks on the eighths). The 1 is likely, not proven: I Surrender, Goodness of God (1 or 3), Seven Nation Army, Jump, Smoke on the Water, Song 2.
- No song may be left without a tempo, and every metronome control (both volumes, speed, type, the 1) must be visible in every row without opening it (Uriya, 2026-12-30).
- Before a song with a sheet goes up: compare the time signatures in the PDF with the bar lengths in its beats file. Average agreement with the chords does not catch a 2/4 bar.

## 11. Independent gate (added 2026-12-31, replaces "average" checks)
Uriya heard that many songs were not in time, and he was right: beats files built by one tracker had been checked against themselves. All grids were rebuilt or re-checked with the Beat This model (final0) and judged by a second model that did not build them (final1), in every 10 seconds of all 129 songs. Procedure: skill `drum-song-gate`, script ~/drum-wip/gate.py.
- Songs whose 1 moved carry `one: 8`, so an old personal mark of the 1 (made against the wrong grid) is not applied.
- Bars of 5, 6 and 7 beats have one accent only, on the 1.
- Not proven, by song: בביתך 0:10-0:20 and from 5:50; I Will Survive 2:30-3:10; על כל הניסים 0:00-0:45 (in these three the tempo itself changes); the last seconds of Use Somebody. Oh You Bring was taken down.
- One steady tempo goes through a break (Uriya: a song does not change tempo): when the tempo before and after is the same, the clicks carry straight on; no half-beat or one-beat jumps.
- This section wins over older remarks above about Message In A Bottle, Be Yourself, Seven Nation Army, Smoke on the Water, Goodness of God and I Feel Good.
- Third listener (model final2, `gate2.py`) and a fine search in 4 s windows (`drift.py`) run on every song: windows of 10 s hide a drift of 0.1 s. A stiff grid can cause such a drift, so run `drift.py` after `applyst.py`. The model-free check `drums.py` accepted known bad files and is not evidence.
