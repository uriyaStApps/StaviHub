// Metronome synced to a YouTube player: beat times come from beats/<youtubeId>.json (tempo detected from the song's audio,
// or the exact bar times of a transcribed song). Clicks are scheduled with Web Audio a little ahead of the video clock.
// Separate volume for the metronome and for YouTube. Settings are remembered per device.
const CLK = { ac: null, list: [] };
// The click's attack peaks 2.6 ms after it starts (measured against the drum attacks in the recordings), so it starts that much earlier.
const CLK_ATTACK = 0.0026;
const clkPref = (() => { try { return JSON.parse(localStorage.getItem("drum_clicker") || "{}"); } catch (e) { return {}; } })();
const clkSave = () => { try { localStorage.setItem("drum_clicker", JSON.stringify(clkPref)); } catch (e) {} };
if (clkPref.vol == null) clkPref.vol = 70;
if (clkPref.yt == null) clkPref.yt = 80;

async function attachClicker(player, youtubeId, host) {
  let data = null;
  try { const r = await fetch(`beats/${youtubeId}.json?v=2`); if (r.ok) data = await r.json(); } catch (e) {}
  const st = { player, data, on: !!clkPref.on, next: 0, lastYt: -1, lastPerf: 0, host };
  host.innerHTML = data
    ? `<button class="clk-on" type="button">🥁 מטרונום</button>
       <span class="clk-bpm" title="${data.source === "score" ? "לפי התווים" : "זוהה מהשיר"}">♩ ${Math.round(data.bpm)}</span>
       <label class="clk-v">מטרונום <input type="range" min="0" max="100" value="${clkPref.vol}" data-clk="vol"></label>
       <label class="clk-v">יוטיוב <input type="range" min="0" max="100" value="${clkPref.yt}" data-clk="yt"></label>`
    : `<span class="clk-none">אין עדיין קצב מזוהה לשיר הזה</span>`;
  if (!data) return st;
  const btn = host.querySelector(".clk-on");
  const paint = () => { btn.classList.toggle("on", st.on); btn.textContent = st.on ? "🥁 מטרונום: פועל" : "🥁 מטרונום: כבוי"; };
  paint();
  btn.onclick = (e) => { e.stopPropagation(); st.on = !st.on; clkPref.on = st.on; clkSave(); st.next = 0; clkAudio(); paint(); };
  host.querySelectorAll("input[type=range]").forEach((el) => {
    el.onclick = (e) => e.stopPropagation();
    el.oninput = () => { clkPref[el.dataset.clk] = Number(el.value); clkSave(); if (el.dataset.clk === "yt") clkYtVolume(st); };
  });
  CLK.list.push(st);
  clkYtVolume(st);
  if (!CLK.timer) CLK.timer = setInterval(clkTick, 25);
  return st;
}
function clkYtVolume(st) { try { st.player.setVolume?.(clkPref.yt); } catch (e) {} }
function clkAudio() { if (!CLK.ac) CLK.ac = new (window.AudioContext || window.webkitAudioContext)(); if (CLK.ac.state !== "running") CLK.ac.resume(); return CLK.ac; }
function detachClicker(st) { CLK.list = CLK.list.filter((x) => x !== st); }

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
    const ts = ac.getOutputTimestamp ? ac.getOutputTimestamp() : null;
    const cal = (clkPref.cal || 0) / 1000 - CLK_ATTACK;
    if (!st.down && st.data.downbeats) st.down = new Set(st.data.downbeats.map((x) => x.toFixed(3)));
    while (st.next < beats.length && beats[st.next] <= pos + 0.15 * rate) {
      const b = beats[st.next++];
      const heardPerf = now + ((b - pos) / rate + cal) * 1000;                                // when the song reaches beat b
      let when = ts && ts.performanceTime > 0 ? ts.contextTime + (heardPerf - ts.performanceTime) / 1000
                                              : ac.currentTime + (heardPerf - now) / 1000 - (ac.outputLatency || ac.baseLatency || 0);
      if (when < ac.currentTime) continue;                                                     // too late to play it on time: skip
      clkClick(when, st.down ? st.down.has(b.toFixed(3)) : false);
    }
  }
}
function clkClick(when, accent) {
  const ac = CLK.ac, o = ac.createOscillator(), g = ac.createGain();
  o.type = "square"; o.frequency.value = accent ? 1600 : 1050;
  const v = (clkPref.vol / 100) * (accent ? 0.5 : 0.32);
  g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
  o.connect(g).connect(ac.destination); o.start(when); o.stop(when + 0.06);
}
