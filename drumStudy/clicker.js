// Metronome synced to a YouTube player: beat times come from beats/<youtubeId>.json (tempo detected from the song's audio,
// or the exact bar times of a transcribed song). Clicks are scheduled with Web Audio a little ahead of the video clock.
// Separate volume for the metronome and for YouTube. Settings are remembered per device.
const CLK = { ac: null, list: [] };
const clkPref = (() => { try { return JSON.parse(localStorage.getItem("drum_clicker") || "{}"); } catch (e) { return {}; } })();
const clkSave = () => { try { localStorage.setItem("drum_clicker", JSON.stringify(clkPref)); } catch (e) {} };
if (clkPref.vol == null) clkPref.vol = 70;
if (clkPref.yt == null) clkPref.yt = 80;

async function attachClicker(player, youtubeId, host) {
  let data = null;
  try { const r = await fetch(`beats/${youtubeId}.json?v=1`); if (r.ok) data = await r.json(); } catch (e) {}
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

function clkTick() {
  for (const st of CLK.list) {
    if (!st.on || !st.data) continue;
    let state, yt, rate;
    try { state = st.player.getPlayerState(); yt = st.player.getCurrentTime(); rate = st.player.getPlaybackRate?.() || 1; } catch (e) { continue; }
    if (!document.body.contains(st.host)) { detachClicker(st); continue; }
    if (state !== 1) { st.next = 0; continue; }
    const now = performance.now();
    if (yt === st.lastYt) yt = st.lastYt + (now - st.lastPerf) / 1000 * rate; else { st.lastYt = yt; st.lastPerf = now; }
    const beats = st.data.beats, ac = clkAudio();
    // (re)locate after a start or a seek
    if (!st.next || Math.abs(yt - (st.expect ?? yt)) > 0.35) { st.next = beats.findIndex((b) => b >= yt + 0.03); if (st.next < 0) st.next = beats.length; }
    st.expect = yt + 0.025 * rate;
    const down = st.data.downbeats ? new Set(st.data.downbeats.map((x) => x.toFixed(3))) : null;
    while (st.next < beats.length && beats[st.next] <= yt + 0.12 * rate) {
      const b = beats[st.next++], when = ac.currentTime + Math.max(0, (b - yt) / rate);
      clkClick(when, down ? down.has(b.toFixed(3)) : false);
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
