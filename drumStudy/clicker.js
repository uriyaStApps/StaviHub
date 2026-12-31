// One metronome per song. Off / on with one button.
//  - YouTube not playing: it ticks at the song's own tempo.
//  - YouTube playing: it locks onto the song's real beats (beats/<youtubeId>.json, measured to the drum attacks),
//    without stopping - it keeps ticking while the video starts and slides onto the song's beat.
//  - YouTube paused: it keeps going at the same tempo from the last beat.
// One speed control for both (YouTube plays at that speed too). Settings are remembered per device.
const CLK = { ac: null, list: [], noise: null };
// The click's attack peaks 2.6 ms after it starts (measured against the drum attacks in the recordings), so it starts that much earlier.
const CLK_ATTACK = 0.0026;
const clkPref = (() => { try { return JSON.parse(localStorage.getItem("drum_clicker") || "{}"); } catch (e) { return {}; } })();
const clkSave = () => { try { localStorage.setItem("drum_clicker", JSON.stringify(clkPref)); } catch (e) {} };
if (clkPref.vol == null) clkPref.vol = 70;
if (clkPref.yt == null) clkPref.yt = 80;
if (!clkPref.sound) clkPref.sound = "click";
if (clkPref.meter == null) clkPref.meter = 0;       // 0 = every beat the same (soft), 1 = every beat accented (1/4), 4 = accent 1 of 4, 3 = accent 1 of 3
const CLK_METERS = { 0: "ללא הדגשה", 1: "1/4", 2: "2/4", 3: "3/4", 4: "4/4", 5: "5/4", 6: "6/8", 7: "7/8" };
const clkMeterOptions = () => Object.entries(CLK_METERS).map(([k, v]) => `<option value="${k}"${Number(k) === clkPref.meter ? " selected" : ""}>${v}</option>`).join("");
// choose the type anywhere: every picker on the page follows
function clkSetMeter(v) { clkPref.meter = Number(v); clkSave(); document.querySelectorAll(".mt-meter, #clk-meter").forEach((el) => { el.value = String(clkPref.meter); }); }

// Only one YouTube video plays at a time. Note: while an ad plays, YouTube reports "unstarted" (-1) and sends no
// "playing" event, so we also watch which players are really advancing and keep only the one started last.
const YT_PLAYERS = new Set();
function ytRegister(player) { YT_PLAYERS.add(player); player.__start = performance.now(); if (!CLK.ytWatch) CLK.ytWatch = setInterval(ytWatch, 500); }
function ytAlive(p) { try { return !p.getIframe || document.body.contains(p.getIframe()); } catch (e) { return false; } }
function ytPauseOthers(keep) {
  for (const p of YT_PLAYERS) {
    if (p === keep) continue;
    if (!ytAlive(p)) { YT_PLAYERS.delete(p); continue; }
    try { const st = p.getPlayerState(); if (st !== 2 && st !== 0 && st !== 5) p.pauseVideo(); } catch (e) {}
    p.__adv = false;
  }
}
// the video the user chose last (clicked its picture, or pressed play inside it) is the one that may play
function ytWant(elId) { CLK.ytWanted = elId; CLK.ytWantedAt = performance.now(); CLK.ytCurrent = null; ytPauseOthers(null); }
const ytIsWanted = (p) => { try { return CLK.ytCurrent ? p === CLK.ytCurrent : !!CLK.ytWanted && p.getIframe().id === CLK.ytWanted; } catch (e) { return false; } };
// the player of the video the user just chose is ready: it is the chosen one (unless another was chosen meanwhile)
function ytReady(player, elId) { ytRegister(player); if (CLK.ytWanted === elId) { CLK.ytCurrent = player; CLK.ytWanted = null; } }
function ytOnState(ev) {
  if (ev.data !== 1 && ev.data !== 3) return;
  if (CLK.ytCurrent !== ev.target && !ytIsWanted(ev.target) && CLK.ytWanted && performance.now() - (CLK.ytWantedAt || 0) < 4000) { try { ev.target.pauseVideo(); } catch (e) {} return; }
  CLK.ytCurrent = ev.target; CLK.ytWanted = null; ytPauseOthers(ev.target);
}
// a click inside a video (YouTube's own play button) moves the focus into its iframe: that video is now the chosen one
window.addEventListener("blur", () => setTimeout(() => {
  const el = document.activeElement;
  if (!el || el.tagName !== "IFRAME") return;
  for (const p of YT_PLAYERS) { try { if (p.getIframe() === el) { CLK.ytCurrent = p; CLK.ytWanted = null; ytPauseOthers(p); return; } } catch (e) {} }
}, 0));
function ytWatch() {
  for (const p of YT_PLAYERS) {
    if (!ytAlive(p)) { YT_PLAYERS.delete(p); continue; }
    let t, st; try { t = p.getCurrentTime(); st = p.getPlayerState(); } catch (e) { continue; }
    const adv = st !== 2 && st !== 0 && p.__t != null && t !== p.__t;   // time moving (video or ad)
    p.__t = t;
    if (adv && (CLK.ytCurrent || CLK.ytWanted) && !ytIsWanted(p)) { try { p.pauseVideo(); } catch (e) {} }
  }
}
// accent of beat number n (counted since the metronome was switched on; the count carries on through YouTube start/pause)
const clkAccent = (n, down) => clkPref.meter === 1 ? n % 4 === 0 : clkPref.meter ? n % clkPref.meter === 0 : false;   // 1/4: accent on the 1st quarter of every bar (1 2 3 4)
delete clkPref.on;   // never starts by itself
const CLK_SOUNDS = { click: "קליק", wood: "בלוק עץ", stick: "מקל על החישוק", hat: "היי-האט", cow: "פעמון (קאובל)", beep: "צפצוף" };
const CLK_MIN = 0.5, CLK_MAX = 1.25, CLK_AHEAD = 0.5;
const clkPct = (r) => `${Math.round(r * 100)}%`;
const clkStep = (r, d) => Math.min(CLK_MAX, Math.max(CLK_MIN, Math.round((r + d * 0.05) * 20) / 20));

function clkAudio() {
  if (!CLK.ac) {
    CLK.ac = new (window.AudioContext || window.webkitAudioContext)();
    CLK.ac.onstatechange = () => { if (CLK.ac.state !== "running" && CLK.list.some((m) => m.on)) CLK.ac.resume().catch(() => {}); };
    // soft limiter (sample by sample, no delay - a compressor would add look-ahead latency): loud clicks never clip
    const sh = CLK.ac.createWaveShaper(), n = 2049, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x); c[i] = Math.sign(x) * (a <= 0.8 ? a : 0.8 + 0.2 * Math.tanh((a - 0.8) / 0.2)); }   // untouched below 0.8, soft knee above
    sh.curve = c; sh.oversample = "none"; sh.connect(CLK.ac.destination); CLK.out = sh;
  }
  if (CLK.ac.state !== "running") CLK.ac.resume().catch(() => {});
  return CLK.ac;
}

// Create the metronome of one song inside `host`.  opts: { youtubeId, bpm, card }
function mtCreate(host, opts) {
  const m = { host, youtubeId: opts.youtubeId, bpm: opts.bpm || 0, card: opts.card, data: null, player: null,
              on: false, speed: 1, queue: [], mode: "free", nextFree: 0, n: 0, next: 0, offs: null };
  host.classList.add("clk", "mt");
  host.innerHTML = `<button type="button" class="clk-on">🥁 מטרונום: כבוי</button>
    <span class="clk-bpm">${m.bpm ? `♩ ${Math.round(m.bpm)}` : ""}</span>
    <label class="clk-v">סוג <select class="mt-meter" aria-label="סוג המטרונום">${clkMeterOptions()}</select></label>
    <span class="clk-sp" title="מהירות (גם של היוטיוב)">מהירות
      <button type="button" class="clk-pm" data-sp="-1" aria-label="האט ב-5%">−</button>
      <b class="clk-spv">100%</b>
      <button type="button" class="clk-pm" data-sp="1" aria-label="האץ ב-5%">+</button></span>
    <label class="clk-v">מטרונום <input type="range" min="0" max="100" value="${clkPref.vol}" data-clk="vol"></label>
    <label class="clk-v mt-yt"${opts.youtubeId ? "" : " hidden"}>יוטיוב <input type="range" min="0" max="100" value="${clkPref.yt}" data-clk="yt"></label>
    <button type="button" class="mt-one" hidden title="לחץ בדיוק כשאתה שומע את ה-1 של התיבה בשיר, וההדגשות יתיישרו לתיבות">🎯 ה-1 כאן</button>
    <button type="button" class="clk-big" hidden>⛶ הגדל</button>`;
  host.onclick = (e) => e.stopPropagation();
  m.btn = host.querySelector(".clk-on");
  m.btn.onclick = () => mtToggle(m);
  host.querySelector(".mt-meter").onchange = (e) => clkSetMeter(e.target.value);
  host.querySelectorAll("[data-sp]").forEach((b) => b.onclick = () => mtSpeed(m, clkStep(m.speed, Number(b.dataset.sp))));
  host.querySelectorAll("input[type=range]").forEach((el) => el.oninput = () => {
    clkPref[el.dataset.clk] = Number(el.value); clkSave();
    if (el.dataset.clk === "yt") try { m.player?.setVolume(clkPref.yt); } catch (e) {}
  });
  host.querySelector(".clk-big").onclick = (e) => clkBig(m.card, e.currentTarget);
  host.querySelector(".mt-one").onclick = () => mtMarkOne(m);
  if (!m.bpm && !m.youtubeId) { m.btn.disabled = true; m.btn.textContent = "🥁 אין קצב לשיר הזה"; }
  if (m.youtubeId) mtLoad(m);
  CLK.list.push(m);
  if (!CLK.timer) CLK.timer = setInterval(clkTick, 25);
  return m;
}
async function mtLoad(m) {
  try { const r = await fetch(`beats/${m.youtubeId}.json?v=19`); if (r.ok) m.data = await r.json(); } catch (e) {}
  if (!m.data && !m.bpm) { m.btn.disabled = true; m.btn.textContent = "🥁 אין קצב לשיר הזה"; m.btn.title = "אפשר לכתוב BPM בעריכת השיר (✏️)"; }
  if (m.data) {
    if (!m.bpm) m.bpm = m.data.bpm;
    if (m.data.downbeats) {
      m.down = new Set(m.data.downbeats.map((x) => x.toFixed(3)));
      // place of every song beat in its bar (0 = the bar's 1), so accents fall on the song's own 1 / 3 / 4
      const bt = m.data.beats, first = bt.findIndex((b) => m.down.has(b.toFixed(3)));
      if (first >= 0) { let k = 0; m.auto = bt.map((b, i) => (i < first ? (((i - first) % 4) + 4) % 4 : (k = m.down.has(b.toFixed(3)) ? 0 : k + 1))); }
    }
    if (m.data.beats.length) {      // his own mark of the 1 (kept per song as a shift) wins over the 1 found in the audio
      if (!m.auto) m.auto = m.data.beats.map((b, i) => i % 4);
      mtSetShift(m, Number(localStorage.getItem(`drum_one${m.data.one || 7}_` + m.youtubeId)) || 0);
      m.host.querySelector(".mt-one").hidden = m.data.source === "score";
    }
    mtPaint(m);
  }
}
// the song's YouTube player is ready: the metronome follows it from now on
function mtAttachPlayer(m, player) {
  m.player = player; ytRegister(player);
  m.host.querySelector(".mt-yt").hidden = false;
  if (m.card) m.host.querySelector(".clk-big").hidden = false;
  try { player.setVolume(clkPref.yt); if (m.speed !== 1) player.setPlaybackRate(m.speed); } catch (e) {}
}
function mtPaint(m) {
  m.btn.classList.toggle("on", m.on); m.btn.textContent = m.on ? "🥁 מטרונום: פועל" : "🥁 מטרונום: כבוי";
  m.host.querySelector(".clk-bpm").textContent = m.bpm ? `♩ ${Math.round(m.bpm * m.speed)}` : "";
  m.host.querySelector(".clk-spv").textContent = clkPct(m.speed);
}
function mtToggle(m) {
  const ac = clkAudio();
  if (m.on) { m.on = false; mtCancel(m, 0); mtPaint(m); return; }
  CLK.list.forEach((o) => { if (o !== m && o.on) { o.on = false; mtCancel(o, 0); mtPaint(o); } });   // one metronome at a time
  m.on = true; m.onAt = performance.now(); m.mode = "free"; m.n = 0; m.nextFree = ac.currentTime + 0.08; m.queue = []; m.next = 0;
  mtPaint(m);
}
function mtSpeed(m, r) {
  m.speed = r; m.spAt = performance.now(); m.rs = null; m.rateReal = null;   // measure the real speed again from scratch
  try { m.player?.setPlaybackRate(r); } catch (e) {}
  mtPaint(m);
  if (m.on && m.mode === "free") mtReplanFree(m);
}
function mtCancel(m, after) {
  const ac = CLK.ac, keep = [], t = Math.max(after || 0, ac ? ac.currentTime + 0.004 : 0);
  for (const q of m.queue) {
    if (q.when > t) (q.src || []).forEach((n) => { try { n.stop(); n.disconnect(); } catch (e) {} });
    else keep.push(q);
  }
  m.queue = keep;
}
const mtLast = (m) => { for (let i = m.queue.length - 1; i >= 0; i--) if (!m.queue[i].sub) return m.queue[i]; return null; };
const mtPeriod = (m) => 60 / ((m.bpm || 100) * m.speed);
// tempo changed while ticking freely: keep what is already sounding, continue from the next beat
function mtReplanFree(m) {
  const ac = CLK.ac; mtCancel(m, ac.currentTime + 0.004);
  const last = mtLast(m);
  m.nextFree = last ? Math.max(last.when + mtPeriod(m), ac.currentTime + 0.03) : ac.currentTime + 0.05;
}
function mtPlay(m, when, accent) { m.queue.push({ when, n: m.n, src: clkClick(when, accent, null, m.loud) }); }
function mtSetShift(m, s) { m.bar = s ? m.auto.map((a) => (((a - s) % 4) + 4) % 4) : m.auto.map((a) => (a > 3 && a % 4 === 0 ? 2 : a % 4)); }   // s = how many beats after the found 1 his own 1 is
// "the 1 is here": the song beat (or click) nearest to the tap becomes the bar's 1, so 1/4, 2/4 and 4/4 accent the song's own beats
function mtMarkOne(m) {
  const now = performance.now(), b = m.host.querySelector(".mt-one");
  if (m.on && m.mode === "sync" && m.data && m.off != null) {
    const pos = (m.rate || 1) * now / 1000 + m.off, bt = m.data.beats;
    let j = 0; for (let i = 1; i < bt.length; i++) if (Math.abs(bt[i] - pos) < Math.abs(bt[j] - pos)) j = i;
    const s = m.auto[j] % 4; localStorage.setItem(`drum_one${m.data.one || 7}_` + m.youtubeId, s); mtSetShift(m, s);
    const n0 = m.queue.length; mtCancel(m, CLK.ac.currentTime + 0.004);                       // re-plan the next clicks with the new bars
    if (m.queue.length < n0) { const last = mtLast(m), t = last ? (last.when - CLK.ac.currentTime) : 0; m.next = bt.findIndex((x) => x > pos + t + 0.01); if (m.next < 0) m.next = bt.length; }
  } else if (m.on && CLK.ac) {                                                                   // metronome alone: the click nearest to the tap is the 1
    const ts = CLK.ac.getOutputTimestamp(), at = ts.contextTime + (now - ts.performanceTime) / 1000;
    let q = null; for (const x of m.queue) if (!q || Math.abs(x.when - at) < Math.abs(q.when - at)) q = x;
    if (q) { mtCancel(m, q.when + 0.001); m.n = 1; m.nextFree = q.when + mtPeriod(m); }   // clicks after it are planned again, counting 2 3 4
    if (m.youtubeId) { b.textContent = "✓ נספר מכאן (לשמירה לשיר: הפעל את היוטיוב)"; setTimeout(() => (b.textContent = "🎯 ה-1 כאן"), 2500); return; }
  } else { b.textContent = "🎯 הדלק מטרונום ולחץ על ה-1"; setTimeout(() => (b.textContent = "🎯 ה-1 כאן"), 2500); return; }
  b.textContent = "✓ ה-1 נשמר"; setTimeout(() => (b.textContent = "🎯 ה-1 כאן"), 1500);
}

// YouTube clock. getCurrentTime() is jittery (relayed from the iframe by messages), so we keep a smoothed
// "song position = rate * performance.now() + offset": the median offset of the last ~1 s of readings, reset on a seek.
// YouTube sends its time to the page by messages (every ~0.25 s in some states). Note the arrival moment of each new value,
// so the song clock does not depend on when our 25 ms tick happens to look (that delay was fixed per run: 0-25 ms late).
function clkHookYt() {
  if (CLK.ytHooked) return; CLK.ytHooked = true;   // added after YouTube's own listener, so the player has the new value when we read it
  window.addEventListener("message", (e) => {
    if (!/youtube/.test(e.origin)) return;
    const t = performance.now();
    // the length of what really plays now (during an ad getDuration() still gives the song's length)
    let len = 0; try { len = (typeof e.data === "string" ? JSON.parse(e.data) : e.data)?.info?.progressState?.duration || 0; } catch (err) {}
    if (len) for (const m of CLK.list) { try { if (m.player && m.player.getIframe().contentWindow === e.source) m.ytLen = len; } catch (err) {} }
    for (const m of CLK.list) if (m.player && m.player.getCurrentTime) { try { const y = m.player.getCurrentTime(); if (y !== m.ytSeen) { m.ytSeen = y; m.ytAt = t; } } catch (err) {} }
  });
}
function clkSongClock(m, yt, rate, now) {
  // Normally YouTube's time is fresh at every read. In some states it only updates every ~0.25 s: then a read that did not
  // change is stale (ignore it), and a fresh read is late by 0-25 ms (one tick), so the top of the range is the true clock.
  if (m.offs && m.offs.length && yt === m.lastYt) { m.nSame = (m.nSame || 0) * 0.98 + 1; return m.offEst; }
  m.nNew = (m.nNew || 0) * 0.98 + 1; m.lastYt = yt;
  const off = yt - rate * (m.ytSeen === yt && m.ytAt ? m.ytAt : now) / 1000;   // the moment YouTube delivered this time, not the moment we looked
  if (m.offs && m.offs.length && Math.abs(off - m.offEst) > 0.08) m.offs = null;   // seek / stall -> restart
  if (!m.offs) { m.since = now; m.nSame = 0; m.nNew = 1; }
  m.offs = m.offs || []; m.offs.push(off); if (m.offs.length > 40) m.offs.shift();
  const coarse = m.nSame > m.nNew;
  m.offEst = coarse ? clkQuantile(m.offs, 0.9) : clkMedian(m.offs);
  return m.offEst;
}
function clkQuantile(a, q) { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(q * b.length))]; }
function clkMedian(a) { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; }
function clkOutTime(ac, heardPerf, now) {
  const ts = ac.getOutputTimestamp ? ac.getOutputTimestamp() : null;
  return ts && ts.performanceTime > 0 ? ts.contextTime + (heardPerf - ts.performanceTime) / 1000
                                      : ac.currentTime + (heardPerf - now) / 1000 - (ac.outputLatency || ac.baseLatency || 0);
}

function clkTick() {
  for (const m of CLK.list.slice()) {
    if (!document.body.contains(m.host)) { mtCancel(m, 0); CLK.list = CLK.list.filter((x) => x !== m); continue; }
    const now = performance.now();
    // follow the video clock whenever it plays (also while the metronome is off, so switching on is instant)
    let playing = false, pos = 0, rate = 1, ytPlaying = false;
    if (m.player) {
      clkHookYt();
      let state, yt;
      try { state = m.player.getPlayerState(); yt = m.player.getCurrentTime(); rate = m.player.getPlaybackRate?.() || 1; } catch (e) { state = -1; }
      // YouTube sometimes reports -1 / 3 while the video really plays: trust its clock when it moves at the playback rate
      // (its time then updates in steps of ~0.25 s: moving = it stepped forward by a plausible amount within the last 0.7 s)
      if (state === 2 || state === 0) { m.moving = false; m.mvY = null; }
      else if (yt !== m.mvY) { m.moving = m.mvY != null && yt > m.mvY && yt - m.mvY < 0.3 + 1.5 * rate * (now - m.mvP) / 1000; m.mvY = yt; m.mvP = now; }
      else if (now - m.mvP > 700) m.moving = false;
      if (state !== 1 && m.moving) state = 1;
      // an ad has its own clock and length: do not follow it, wait for the song itself
      if (state === 1 && m.data && m.data.dur) { let d = 0; try { d = m.ytLen || m.player.getDuration() || 0; } catch (e) {} if (d && Math.abs(d - m.data.dur) > 3) { state = 3; m.moving = false; } }
      // YouTube may report a speed it does not play (e.g. 0.95 where only 0.75 / 1 exist): measure the real speed from its clock
      if (state === 1 && yt !== m.rsLast) {
        const r = m.rs || (m.rs = []), p = r[r.length - 1];
        // seek / stall / long silence of the clock: start the measurement again
        if (p && (now - p[0] > 700 || Math.abs((yt - p[1]) - (m.rateUsed || rate) * (now - p[0]) / 1000) > 0.4)) { r.length = 0; m.rateReal = null; }
        r.push([now, yt]); m.rsLast = yt; while (r.length > 2 && now - r[0][0] > 5000) r.shift();
        if (r.length > 10 && now - r[0][0] > 3000) {
          let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const [a, b] of r) { const x = (a - r[0][0]) / 1000; sx += x; sy += b; sxx += x * x; sxy += x * b; }
          const k = r.length, slope = (k * sxy - sx * sy) / (k * sxx - sx * sx), c0 = (sy - slope * sx) / k;
          const fit = r.every(([a, b]) => Math.abs(b - (c0 + slope * (a - r[0][0]) / 1000)) < 0.05);   // a clean straight line only
          if (fit) m.rateReal = Math.abs(slope - rate) > 0.04 ? Math.round(slope * 20) / 20 : null;
        }
      } else if (state !== 1) { m.rs = null; m.rateReal = null; }
      if (m.rateReal) rate = m.rateReal;
      // YouTube may round the chosen speed (0.95 -> 0.9 / 1): show and keep the speed that really plays
      if (state === 1 && now - (m.spAt || 0) > 1500 && Math.abs(m.speed - rate) > 0.001) { m.speed = rate; mtPaint(m); }
      m.rateUsed = rate;
      ytPlaying = state === 1;
      if (state !== 1 || rate !== m.rate) { m.offs = null; m.rate = rate; }
      if (state === 1) { const off = clkSongClock(m, yt, rate, now); pos = rate * now / 1000 + off; playing = now - m.since > 600 && m.offs && m.offs.length >= 4; if (m.off != null && Math.abs(off - m.off) > 0.08) { m.next = 0; if (m.mode === "sync" && CLK.ac) { const n0 = m.queue.length; mtCancel(m, CLK.ac.currentTime + 0.004); m.n -= n0 - m.queue.length; } } m.off = off; }   // song clock corrected: re-plan the clicks not yet heard
    }
    m.loud = ytPlaying;   // over a playing song the click is louder, so it is heard above the music
    if (!m.on || !CLK.ac) continue;
    const ac = CLK.ac, cal = (clkPref.cal || 0) / 1000 - CLK_ATTACK;
    // a freshly started audio engine reports a wrong output time for its first moments: wait until it is really running
    const ots = ac.getOutputTimestamp ? ac.getOutputTimestamp() : null;
    if (ots && ots.performanceTime > 0 && ots.contextTime > 0 && CLK.ctx0 != null && ots.contextTime !== CLK.ctx0 && !CLK.audioOk) { CLK.audioOk = true; CLK.okAt = now; }   // output clock seen moving
    if (ots) CLK.ctx0 = ots.contextTime;
    if (ac.state === "running" && !CLK.audioOk) { if (!CLK.runAt) CLK.runAt = now; else if (now - CLK.runAt > 800) { CLK.audioOk = true; CLK.okAt = now - 300; } }   // never stay silent if a device does not report its output clock
    if (ac.state !== "running" || ac.currentTime < 0.05 || (ots && (!CLK.audioOk || now - CLK.okAt < 300))) continue;   // its output clock settles in the first ~0.3 s
    const canSync = playing && m.data && m.data.beats.length, beats = canSync ? m.data.beats : null;
    const whenNow = canSync ? clkOutTime(ac, now + cal * 1000, now) : 0;     // the moment the song is heard at `pos`
    if (m.mode === "sync" && (!canSync || m.next >= beats.length)) {        // video paused / sought / ended: keep going at the same tempo
      mtCancel(m, ac.currentTime + 0.004);
      const last = mtLast(m); m.nextFree = last ? last.when + mtPeriod(m) : ac.currentTime + 0.05; m.mode = "free";
    }
    if (m.mode === "free" && canSync) {                                   // the song's clock is known: jump straight onto its beats
      const t0 = pos + (ac.currentTime + 0.006 - whenNow) * rate;        // earliest song beat that can still be scheduled
      const j = beats.findIndex((b) => b >= t0);
      // (in an intro without beats keep the tempo until the song's beats are near)
      if (j >= 0 && (!mtLast(m) || beats[j] - t0 < 0.3 * rate)) {                      // jump when the next song beat is about to be planned (no hole before it)
        const n0 = m.queue.length; mtCancel(m, ac.currentTime + 0.004); m.n -= n0 - m.queue.length;   // accents keep counting from the last click heard
        m.next = j; m.mode = "sync";
      }
    }
    if (m.mode === "sync") {
      // slow output (Bluetooth): a click must leave earlier by the output delay, so plan further ahead - or every click would be too late and skipped
      const period = mtPeriod(m), late = Math.min(2, Math.max(0, ac.currentTime - whenNow));
      while (m.next < beats.length && beats[m.next] <= pos + (0.35 + late) * rate) {   // plan 0.35 s ahead: a busy computer does not drop a beat
        const b = beats[m.next++], when = whenNow + (b - pos) / rate;
        if (when < ac.currentTime) continue;
        const last = mtLast(m);
        if (last && when - last.when < 0.55 * period) continue;            // too close to the click just played (keeps the one jump onto the song within half a beat)
        const nb = m.next < beats.length ? beats[m.next] : b + period * rate;
        if (m.bar && [1, 2, 4].includes(clkPref.meter)) m.n = m.bar[m.next - 1];   // count with the song's bars
        mtPlay(m, when, clkAccent(m.n), (nb - b) / rate); m.n++;
      }
    } else {
      if (!m.bpm) continue;
      // switched on while the song plays but its clock is still settling (<1 s): wait, then start right on its beat
      if (ytPlaying && !canSync && !mtLast(m) && m.data && m.data.beats.length && now - (m.onAt || 0) < 1500) continue;
      const period = mtPeriod(m);
      if (!mtLast(m) && m.nextFree < ac.currentTime + 0.03) m.nextFree = ac.currentTime + 0.03;   // nothing heard yet: the first click is the 1
      while (m.nextFree < ac.currentTime) { m.nextFree += period; m.n++; }   // fell behind: stay on the grid
      // while a video plays, plan only a little ahead so the metronome can follow it
      const ahead = m.player ? 0.35 : CLK_AHEAD;
      while (m.nextFree < ac.currentTime + ahead) {
        mtPlay(m, m.nextFree, clkAccent(m.n), period); m.n++; m.nextFree += period;
      }
    }
    m.queue = m.queue.filter((q) => q.when > ac.currentTime - 2);
  }
}

// Bigger video on the page (the card itself is lifted over the page, so the player keeps playing)
function clkBig(card, btn) {
  const on = !card.classList.contains("big");
  document.querySelectorAll(".song.big").forEach((c) => { c.classList.remove("big"); const b = c.querySelector(".clk-big"); if (b) b.textContent = "⛶ הגדל"; });
  document.body.classList.toggle("has-big", on);
  if (on) { card.classList.add("big"); btn.textContent = "✕ הקטן"; }
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector(".song.big")) { const b = document.querySelector(".song.big .clk-big"); if (b) clkBig(b.closest(".song"), b); } });
document.addEventListener("click", (e) => { if (e.target.classList?.contains("big-backdrop")) { const b = document.querySelector(".song.big .clk-big"); if (b) clkBig(b.closest(".song"), b); } });

// ---------- sounds (all start with the same 2 ms rise, so the timing compensation fits every one) ----------
function clkNoise(ac) {
  if (CLK.noise) return CLK.noise;
  const b = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (CLK.noise = b);
}
function clkEnv(ac, when, peak, decay) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + 0.002);
  if (clkHold) g.gain.setValueAtTime(Math.max(0.0002, peak), when + 0.002 + clkHold);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.002 + clkHold + decay);
  g.connect(CLK.out || ac.destination); return g;
}
let clkHold = 0;   // over a playing song the click stays at full level a little longer (its start, and so its timing, is the same)
let clkSrc = [];   // sources started by the current clkClick call
function clkTone(ac, when, type, freq, g, len) { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(g); o.start(when); o.stop(when + len + clkHold); clkSrc.push(o); return o; }
function clkNoiseHit(ac, when, f, len) { const n = ac.createBufferSource(); n.buffer = clkNoise(ac); n.connect(f); n.start(when); n.stop(when + len + clkHold); clkSrc.push(n); }
// measured against the 127 recordings: without this the click was quieter than the song in nearly all of them
const CLK_LOUD = 2.6;
function clkClick(when, accent, sound, loud) {
  const ac = CLK.ac, soft = accent === "soft", v = clkPref.vol / 100 * (soft ? 0.45 : 1) * (loud ? CLK_LOUD : 1), s = sound || clkPref.sound; clkSrc = []; accent = accent === true; clkHold = loud ? 0.035 : 0;
  if (s === "beep") { const g = clkEnv(ac, when, v * (accent ? 0.68 : 0.5), 0.09); clkTone(ac, when, "sine", accent ? 1320 : 880, g, 0.1); }
  else if (s === "wood") {
    const g = clkEnv(ac, when, v * (accent ? 1.08 : 0.8), 0.05);
    clkTone(ac, when, "sine", accent ? 1250 : 950, g, 0.06); clkTone(ac, when, "triangle", accent ? 2400 : 1850, g, 0.03);
  } else if (s === "stick") {
    const g = clkEnv(ac, when, v * (accent ? 1.22 : 0.9), 0.035), f = ac.createBiquadFilter();
    f.type = "bandpass"; f.frequency.value = accent ? 2600 : 2100; f.Q.value = 2.5; f.connect(g);
    clkNoiseHit(ac, when, f, 0.05); clkTone(ac, when, "sine", accent ? 1700 : 1400, g, 0.03);
  } else if (s === "hat") {
    const g = clkEnv(ac, when, v * (accent ? 0.94 : 0.7), accent ? 0.12 : 0.045), f = ac.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 7000; f.connect(g);
    clkNoiseHit(ac, when, f, 0.15);
  } else if (s === "cow") {
    const g = clkEnv(ac, when, v * (accent ? 0.43 : 0.32), accent ? 0.3 : 0.18), f = ac.createBiquadFilter();
    f.type = "bandpass"; f.frequency.value = 800; f.Q.value = 1.2; f.connect(g);
    clkTone(ac, when, "square", accent ? 587 : 540, f, 0.32); clkTone(ac, when, "square", accent ? 870 : 800, f, 0.32);
  } else { const g = clkEnv(ac, when, v * (accent ? 0.68 : 0.5), 0.043); clkTone(ac, when, "square", accent ? 1600 : 1050, g, 0.06); }
  if (loud) { const g = clkEnv(ac, when, v * (accent ? 0.42 : 0.3), 0.05); clkTone(ac, when, "square", accent ? 2500 : 1900, g, 0.06); }   // a bright edge where music leaves room
  return clkSrc;
}

// hear the chosen sound and type: two bars
function clkPreview(sound) {
  const ac = clkAudio(), t = ac.currentTime + 0.08, k = clkPref.meter > 1 ? clkPref.meter : 4;
  for (let i = 0; i < 2 * k; i++) {
    clkClick(t + i * 0.42, clkAccent(i, null), sound);
  }
}
