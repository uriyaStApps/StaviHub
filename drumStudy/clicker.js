// Metronome synced to a YouTube player: beat times come from beats/<youtubeId>.json (tempo detected from the song's audio,
// or the exact bar times of a transcribed song). Clicks are scheduled with Web Audio a little ahead of the video clock.
// Also: metronome sound choice, song speed in 5% steps, a bigger video, and a metronome alone at the song's tempo.
// Settings are remembered per device.
const CLK = { ac: null, list: [], noise: null, solo: null, players: [] };
// Only one thing sounds at a time: a song that starts playing pauses every other song (their metronomes follow the
// song, so they stop too) and stops the metronome-alone; starting the metronome-alone pauses all songs.
function clkOnly(keep) {
  CLK.players = CLK.players.filter((p) => { try { return document.body.contains(p.getIframe()); } catch (e) { return false; } });
  for (const p of CLK.players) if (p !== keep) { try { const s = p.getPlayerState(); if (s === 1 || s === 3) p.pauseVideo(); } catch (e) {} }
  if (keep && CLK.solo && CLK.solo.playing) CLK.solo.stop();
}
// The click's attack peaks 2.6 ms after it starts (measured against the drum attacks in the recordings), so it starts that much earlier.
const CLK_ATTACK = 0.0026;
const clkPref = (() => { try { return JSON.parse(localStorage.getItem("drum_clicker") || "{}"); } catch (e) { return {}; } })();
const clkSave = () => { try { localStorage.setItem("drum_clicker", JSON.stringify(clkPref)); } catch (e) {} };
if (clkPref.vol == null) clkPref.vol = 70;
if (clkPref.yt == null) clkPref.yt = 80;
if (!clkPref.sound) clkPref.sound = "click";
const CLK_SOUNDS = { click: "קליק", wood: "בלוק עץ", stick: "מקל על החישוק", hat: "היי-האט", cow: "פעמון (קאובל)", beep: "צפצוף" };
const CLK_MIN = 0.5, CLK_MAX = 1.25;
const clkPct = (r) => `${Math.round(r * 100)}%`;

function clkSpeedHtml(r) {
  return `<span class="clk-sp" title="מהירות השיר">מהירות
    <button type="button" class="clk-pm" data-sp="-1" aria-label="האט ב-5%">−</button>
    <b class="clk-spv">${clkPct(r)}</b>
    <button type="button" class="clk-pm" data-sp="1" aria-label="האץ ב-5%">+</button></span>`;
}
const clkStep = (r, d) => Math.min(CLK_MAX, Math.max(CLK_MIN, Math.round((r + d * 0.05) * 20) / 20));

// opts.card: the song card, so the video can be made bigger on the page
async function attachClicker(player, youtubeId, host, opts = {}) {
  let data = null;
  try { const r = await fetch(`beats/${youtubeId}.json?v=3`); if (r.ok) data = await r.json(); } catch (e) {}
  const st = { player, data, on: !!clkPref.on, next: 0, host, speed: 1 };
  if (!CLK.players.includes(player)) {
    CLK.players.push(player);
    try { player.addEventListener("onStateChange", (ev) => { if (ev.data === 1) clkOnly(player); }); } catch (e) {}
    try { if (player.getPlayerState() === 1) clkOnly(player); } catch (e) {}
  }
  host.innerHTML = `${data
    ? `<button class="clk-on" type="button">🥁 מטרונום</button>
       <span class="clk-bpm" title="${data.source === "score" ? "לפי התווים" : "זוהה מהשיר"}">♩ ${Math.round(data.bpm)}</span>
       <label class="clk-v">מטרונום <input type="range" min="0" max="100" value="${clkPref.vol}" data-clk="vol"></label>`
    : `<span class="clk-none">אין עדיין קצב מזוהה לשיר הזה</span>`}
    <label class="clk-v">יוטיוב <input type="range" min="0" max="100" value="${clkPref.yt}" data-clk="yt"></label>
    ${clkSpeedHtml(1)}
    ${opts.card ? `<button type="button" class="clk-big">⛶ הגדל</button>` : ""}`;
  host.onclick = (e) => e.stopPropagation();
  host.querySelectorAll("input[type=range]").forEach((el) => {
    el.oninput = () => { clkPref[el.dataset.clk] = Number(el.value); clkSave(); if (el.dataset.clk === "yt") clkYtVolume(st); };
  });
  const bpmEl = host.querySelector(".clk-bpm");
  host.querySelectorAll("[data-sp]").forEach((b) => b.onclick = () => {
    st.speed = clkStep(st.speed, Number(b.dataset.sp));
    try { player.setPlaybackRate(st.speed); } catch (e) {}
    host.querySelector(".clk-spv").textContent = clkPct(st.speed);
    if (bpmEl) bpmEl.textContent = `♩ ${Math.round(data.bpm * st.speed)}`;
  });
  const big = host.querySelector(".clk-big");
  if (big) big.onclick = () => clkBig(opts.card, big);
  clkYtVolume(st);
  if (!data) return st;
  const btn = host.querySelector(".clk-on");
  const paint = () => { btn.classList.toggle("on", st.on); btn.textContent = st.on ? "🥁 מטרונום: פועל" : "🥁 מטרונום: כבוי"; };
  paint();
  btn.onclick = () => { st.on = !st.on; clkPref.on = st.on; clkSave(); st.next = 0; clkAudio(); paint(); };
  CLK.list.push(st);
  if (!CLK.timer) CLK.timer = setInterval(clkTick, 25);
  return st;
}
function clkYtVolume(st) { try { st.player.setVolume?.(clkPref.yt); } catch (e) {} }
function clkAudio() {
  if (!CLK.ac) {
    CLK.ac = new (window.AudioContext || window.webkitAudioContext)();
    // phones suspend/interrupt Web Audio when a video starts: bring it straight back while a metronome is running
    CLK.ac.onstatechange = () => { if (CLK.ac.state !== "running" && ((CLK.solo && CLK.solo.playing) || CLK.list.some((x) => x.on))) CLK.ac.resume().catch(() => {}); };
  }
  if (CLK.ac.state !== "running") CLK.ac.resume().catch(() => {});
  return CLK.ac;
}
function detachClicker(st) { CLK.list = CLK.list.filter((x) => x !== st); }

// Bigger video on the page (the card itself is lifted over the page, so the player keeps playing)
function clkBig(card, btn) {
  const on = !card.classList.contains("big");
  document.querySelectorAll(".song.big").forEach((c) => { c.classList.remove("big"); const b = c.querySelector(".clk-big"); if (b) b.textContent = "⛶ הגדל"; });
  document.body.classList.toggle("has-big", on);
  if (on) { card.classList.add("big"); btn.textContent = "✕ הקטן"; }
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && document.querySelector(".song.big")) { const b = document.querySelector(".song.big .clk-big"); if (b) clkBig(b.closest(".song"), b); } });
document.addEventListener("click", (e) => { if (e.target.classList?.contains("big-backdrop")) { const b = document.querySelector(".song.big .clk-big"); if (b) clkBig(b.closest(".song"), b); } });

// Timing. YouTube's getCurrentTime() is jittery (it is relayed from the iframe by messages), so we keep a smoothed
// "song position = rate * performance.now() + offset" clock: the median offset of the last ~1 s of readings, reset on a seek.
// Clicks are placed with AudioContext.getOutputTimestamp(), so Web Audio's own output latency is taken into account and
// the click is heard at the moment the song reaches the beat. clkPref.cal (ms) is a fine-tune for unusual devices.
function clkSongClock(st, yt, rate, now) {
  const off = yt - rate * now / 1000;
  if (st.offs && st.offs.length && Math.abs(off - clkMedian(st.offs)) > 0.08) st.offs = null;   // seek / stall -> restart
  if (!st.offs) st.since = now;
  (st.offs = st.offs || []).push(off); if (st.offs.length > 40) st.offs.shift();
  return clkMedian(st.offs);
}
function clkMedian(a) { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; }
function clkOutTime(ac, heardPerf, now) {
  const ts = ac.getOutputTimestamp ? ac.getOutputTimestamp() : null;
  return ts && ts.performanceTime > 0 ? ts.contextTime + (heardPerf - ts.performanceTime) / 1000
                                      : ac.currentTime + (heardPerf - now) / 1000 - (ac.outputLatency || ac.baseLatency || 0);
}
function clkTick() {
  for (const st of CLK.list) {
    if (!st.on || !st.data) continue;
    let state, yt, rate;
    try { state = st.player.getPlayerState(); yt = st.player.getCurrentTime(); rate = st.player.getPlaybackRate?.() || 1; } catch (e) { continue; }
    if (!document.body.contains(st.host)) { detachClicker(st); continue; }
    if (state !== 1 || rate !== st.rate) { st.next = 0; st.offs = null; st.rate = rate; if (state !== 1) continue; }
    const ac = clkAudio(), now = performance.now(), beats = st.data.beats;
    const off = clkSongClock(st, yt, rate, now), pos = rate * now / 1000 + off;          // smoothed song position now
    if (!st.next || st.off == null || Math.abs(off - st.off) > 0.08) { st.next = beats.findIndex((b) => b >= pos + 0.02); if (st.next < 0) st.next = beats.length; }
    st.off = off;
    if (now - st.since < 1000 || ac.currentTime < 0.5) continue;                              // 1 s after play/seek for the clock to settle
    const cal = (clkPref.cal || 0) / 1000 - CLK_ATTACK;
    if (!st.down && st.data.downbeats) st.down = new Set(st.data.downbeats.map((x) => x.toFixed(3)));
    while (st.next < beats.length && beats[st.next] <= pos + 0.15 * rate) {
      const b = beats[st.next++];
      const when = clkOutTime(ac, now + ((b - pos) / rate + cal) * 1000, now);             // heard when the song reaches beat b
      if (when < ac.currentTime) continue;                                                     // too late to play it on time: skip
      clkClick(when, st.down ? st.down.has(b.toFixed(3)) : false);
    }
  }
}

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
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.002 + decay);
  g.connect(ac.destination); return g;
}
let clkSrc = [];   // sources started by the current clkClick call
function clkTone(ac, when, type, freq, g, len) { const o = ac.createOscillator(); o.type = type; o.frequency.value = freq; o.connect(g); o.start(when); o.stop(when + len); clkSrc.push(o); return o; }
function clkNoiseHit(ac, when, f, len) { const n = ac.createBufferSource(); n.buffer = clkNoise(ac); n.connect(f); n.start(when); n.stop(when + len); clkSrc.push(n); }
function clkClick(when, accent, sound) {
  const ac = CLK.ac, v = clkPref.vol / 100, s = sound || clkPref.sound; clkSrc = [];
  if (s === "beep") { const g = clkEnv(ac, when, v * (accent ? 0.5 : 0.35), 0.09); clkTone(ac, when, "sine", accent ? 1320 : 880, g, 0.1); }
  else if (s === "wood") {
    const g = clkEnv(ac, when, v * (accent ? 0.8 : 0.55), 0.05);
    clkTone(ac, when, "sine", accent ? 1250 : 950, g, 0.06); clkTone(ac, when, "triangle", accent ? 2400 : 1850, g, 0.03);
  } else if (s === "stick") {
    const g = clkEnv(ac, when, v * (accent ? 0.9 : 0.6), 0.035), f = ac.createBiquadFilter();
    f.type = "bandpass"; f.frequency.value = accent ? 2600 : 2100; f.Q.value = 2.5; f.connect(g);
    clkNoiseHit(ac, when, f, 0.05); clkTone(ac, when, "sine", accent ? 1700 : 1400, g, 0.03);
  } else if (s === "hat") {
    const g = clkEnv(ac, when, v * (accent ? 0.7 : 0.45), accent ? 0.12 : 0.045), f = ac.createBiquadFilter();
    f.type = "highpass"; f.frequency.value = 7000; f.connect(g);
    clkNoiseHit(ac, when, f, 0.15);
  } else if (s === "cow") {
    const g = clkEnv(ac, when, v * (accent ? 0.32 : 0.22), accent ? 0.3 : 0.18), f = ac.createBiquadFilter();
    f.type = "bandpass"; f.frequency.value = 800; f.Q.value = 1.2; f.connect(g);
    clkTone(ac, when, "square", accent ? 587 : 540, f, 0.32); clkTone(ac, when, "square", accent ? 870 : 800, f, 0.32);
  } else { const g = clkEnv(ac, when, v * (accent ? 0.5 : 0.32), 0.043); clkTone(ac, when, "square", accent ? 1600 : 1050, g, 0.06); }
  return clkSrc;
}
// hear the chosen sound: one bar, accent first
function clkPreview(sound) {
  const ac = clkAudio(), t = ac.currentTime + 0.08;
  for (let i = 0; i < 4; i++) clkClick(t + i * 0.42, i === 0, sound);
}

// ---------- metronome alone, at the song's tempo (no YouTube) ----------
function clkSolo(host, bpm) {
  if (CLK.solo && CLK.solo.host === host) { clkSoloStop(); host.innerHTML = ""; host.hidden = true; return; }
  clkSoloStop();
  document.querySelectorAll(".solo").forEach((h) => { h.innerHTML = ""; h.hidden = true; });
  const so = { host, bpm, speed: 1, playing: false, n: 0, next: 0, beatsPerBar: 4 };
  CLK.solo = so; host.hidden = false;
  host.innerHTML = `<button type="button" class="solo-go">▶ התחל</button>
    <span class="clk-bpm solo-bpm">♩ ${Math.round(bpm)}</span>
    ${clkSpeedHtml(1)}
    <label class="clk-v">משקל <select class="solo-bar"><option value="4">4/4</option><option value="3">3/4</option><option value="6">6/8</option><option value="2">2/4</option></select></label>
    <label class="clk-v">עוצמה <input type="range" min="0" max="100" value="${clkPref.vol}" data-clk="vol"></label>`;
  host.onclick = (e) => e.stopPropagation();
  const go = host.querySelector(".solo-go");
  const paintBpm = () => { host.querySelector(".solo-bpm").textContent = `♩ ${Math.round(bpm * so.speed)}`; host.querySelector(".clk-spv").textContent = clkPct(so.speed); };
  so.stop = () => { so.playing = false; go.textContent = "▶ התחל"; go.classList.remove("on"); };
  go.onclick = () => {
    if (so.playing) { so.playing = false; clkSoloCancel(so, 0); go.textContent = "▶ התחל"; go.classList.remove("on"); return; }
    const ac = clkAudio(); so.playing = true; so.n = 0; so.next = ac.currentTime + 0.1; so.queue = []; go.textContent = "⏹ עצור"; go.classList.add("on");
  };
  host.querySelectorAll("[data-sp]").forEach((b) => b.onclick = () => { so.speed = clkStep(so.speed, Number(b.dataset.sp)); paintBpm(); clkSoloReplan(so); });
  host.querySelector(".solo-bar").onchange = (e) => { so.beatsPerBar = Number(e.target.value); clkSoloReplan(so, true); };
  host.querySelector("input[type=range]").oninput = (e) => { clkPref.vol = Number(e.target.value); clkSave(); };
  if (!CLK.soloTimer) CLK.soloTimer = setInterval(clkSoloTick, 25);
}
const CLK_SOLO_AHEAD = 1.0;   // seconds planned ahead: a busy page (e.g. a YouTube video loading) can't make it stutter
const clkSoloPeriod = (so) => 60 / (so.bpm * so.speed) * (so.beatsPerBar === 6 ? 0.5 : 1);   // 6/8: eighth-note clicks
// cancel the clicks planned after time t (0 = all that have not started)
function clkSoloCancel(so, t) {
  const ac = CLK.ac, keep = [];
  for (const q of so.queue || []) {
    if (q.when > Math.max(t, ac ? ac.currentTime + 0.005 : 0)) (q.src || []).forEach((n) => { try { n.stop(); n.disconnect(); } catch (e) {} });
    else keep.push(q);
  }
  so.queue = keep;
}
// tempo or metre changed: drop the planned clicks and continue from the next beat with the new values
function clkSoloReplan(so, restartBar) {
  if (!so.playing || !CLK.ac) return;
  const ac = CLK.ac, kept = (so.queue || []).filter((q) => q.when <= ac.currentTime + 0.005);
  clkSoloCancel(so, ac.currentTime + 0.005);
  const last = kept.length ? kept[kept.length - 1] : null;
  so.next = last ? Math.max(last.when + clkSoloPeriod(so), ac.currentTime + 0.03) : ac.currentTime + 0.05;
  so.n = restartBar ? 0 : (last ? last.n + 1 : 0);
}
function clkSoloStop() { if (CLK.solo) CLK.solo.stop?.(); CLK.solo = null; }
function clkSoloTick() {
  const so = CLK.solo;
  if (!so || !so.playing || !CLK.ac) return;
  if (!document.body.contains(so.host)) { clkSoloCancel(so, 0); clkSoloStop(); return; }
  const ac = CLK.ac, period = clkSoloPeriod(so);
  while (so.next < ac.currentTime) { so.next += period; so.n++; }      // fell behind: skip, but stay on the beat grid
  while (so.next < ac.currentTime + CLK_SOLO_AHEAD) {
    so.queue.push({ when: so.next, n: so.n, src: clkClick(so.next, so.n % so.beatsPerBar === 0) });
    so.n++; so.next += period;
  }
  so.queue = so.queue.filter((q) => q.when > ac.currentTime - 1);
}
