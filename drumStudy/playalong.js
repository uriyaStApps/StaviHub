// Play-along: YouTube video + printed score, current bar lit and a cursor moving through it, page follows the song.
// Needs data.sync = { youtube: "<id>", barTimes: [seconds of each bar start in that video] } and renderNotation's el._geom.
const PLAYALONG_FILES = new Set(["notation/geshem-hazak.json", "notation/virtual-insanity.json", "notation/its-my-life.json", "notation/sister-golden-hair.json", "notation/could-you-be-loved.json", "notation/born-in-the-usa.json", "notation/paradise.json", "notation/clocks.json", "notation/crazy-little-thing.json", "notation/chasing-cars.json", "notation/help.json", "notation/beautiful-day.json", "notation/dont-speak.json", "notation/use-somebody.json"]);
// Display timing: the score is drawn LEAD seconds ahead of the YouTube clock (frame + perception), lines scroll SCROLL_AHEAD early.
const PA_LEAD = 0.06, PA_SCROLL_AHEAD = 0.6;
const DRUM_NAMES = { K: "בס", S: "סנר", H: "היי-הט", O: "היי-הט פתוח", W: "היי-הט פתוח", P: "רגל", C: "קראש", R: "רייד", B: "פעמון", T: "טום", M: "טום 2", F: "פלור", Q: "רים", D: "קראש", E: "רייד", N: "טמבורין", G: "רים", Y: "מחיאת כף", J: "היי-הט", V: "רייד" };
const pa = { names: false, clock: { yt: -1, perf: 0, shown: 0 }, lastBar: -1, loop: null, pick: null, isReady: false, player: null, raf: 0, data: null, geom: null, nudge: 0, follow: true, lastRow: -1, ready: null };

function loadYouTubeApi() {
  if (pa.ready) return pa.ready;
  pa.ready = new Promise((res) => {
    if (window.YT?.Player) return res();
    window.onYouTubeIframeAPIReady = () => res();
    const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; document.head.appendChild(s);
  });
  return pa.ready;
}
const paKey = (d) => "drum_pa_nudge_" + (d.sync.youtube || d.title);

function barAt(t) {
  const bt = pa.data.sync.barTimes;
  if (t < bt[0]) return { i: -1, frac: 0 };
  let lo = 0, hi = bt.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (bt[mid] <= t) lo = mid; else hi = mid - 1; }
  const next = bt[lo + 1] ?? bt[lo] + (bt[lo] - bt[lo - 1] || 1.9);
  return { i: lo, frac: Math.min(1, (t - bt[lo]) / (next - bt[lo])) };
}

async function startPlayAlong(page, data) {
  stopPlayAlong();
  pa.data = data; pa.geom = page._geom; pa.lastRow = -1;
  try { pa.nudge = parseFloat(localStorage.getItem(paKey(data)) || "0") || 0; } catch (e) { pa.nudge = 0; }
  const body = page.parentElement;
  const n = pa.geom.order ? Math.max(...pa.geom.order) + 1 : data.sync.barTimes.length;
  const panel = document.createElement("div");
  panel.id = "pa"; panel.className = "pa";
  panel.innerHTML = `
    <div class="pa-video"><div id="pa-yt"></div></div>
    <div class="pa-side">
      <div class="pa-now"><span class="pa-sec" id="pa-sec">מוכן</span><span class="pa-barno"><b id="pa-bar">–</b> / ${pa.geom.total || (data.firstBar || 1) + n - 1}</span></div>
      <div class="pa-btns">
        <button class="pa-b" data-pa="prev" title="תיבה אחורה">⏮</button>
        <button class="pa-b pa-main" data-pa="toggle" title="נגן / עצור">▶</button>
        <button class="pa-b" data-pa="next" title="תיבה קדימה">⏭</button>
      </div>
      <div class="pa-row">
        <label class="pa-chk"><input type="checkbox" id="pa-follow" checked> גלילה אוטומטית</label>

      </div>
      <div class="pa-row pa-sync">סנכרון
        <button class="pa-s" data-pa="early">− 0.05</button><b id="pa-nudge">${pa.nudge.toFixed(2)}</b><button class="pa-s" data-pa="late">+ 0.05</button>
      </div>
      <div class="pa-row pa-looprow">
        <button class="pa-lp pa-nmbtn" data-pa="names" id="pa-names">🏷 שמות התווים</button>
        <button class="pa-lp" data-pa="loop" id="pa-loopbtn">🔁 סימון לופ</button>
        <button class="pa-lp" data-pa="loopsec" title="לופ על החלק שמתנגן עכשיו">🔁 לופ על החלק הזה</button>
      </div>
      <div class="pa-row clk" id="pa-clk"></div>
      <div class="pa-hint" id="pa-hint">לחיצה על תיבה בתווים קופצת אליה בשיר</div>
    </div>`;
  body.insertBefore(panel, page);
  const box = pa.geom.box;
  box.classList.add("pa-host");
  box.insertAdjacentHTML("beforeend", `<div class="pa-hl" id="pa-hl" hidden></div><div class="pa-cur" id="pa-cur" hidden></div><div class="pa-names" id="pa-names-box"></div>`);
  box.onclick = (e) => {
    const svg = box.querySelector("svg"), r = svg.getBoundingClientRect(), s = r.width / pa.geom.width;
    const x = (e.clientX - r.left) / s, y = (e.clientY - r.top) / s;
    const found = []; pa.geom.bars.forEach((b, k) => { if (x >= b.x && x <= b.x + b.w && y >= b.top - 45 && y <= b.bottom + 40) found.push(k); });
    if (!found.length || !pa.isReady) return;
    // a bar inside printed repeats is played more than once: take the pass closest to where the song is (a loop ends after it starts)
    const now = barAt(pa.player.getCurrentTime() + pa.nudge).i, from = pa.pick?.a;
    const i = from !== undefined ? found.find((k) => k >= from) ?? found[0] : found.reduce((p, q) => (Math.abs(q - now) < Math.abs(p - now) ? q : p));
    if (pa.pick === "start") { pa.pick = { a: i }; drawLoop(i, i); paHint(`עכשיו לחצו על תיבת הסוף (התחלה: ${barNo(i)})`); return; }
    if (pa.pick?.a !== undefined) { setLoop(pa.pick.a, i); return; }
    pa.player.seekTo(Math.max(0, data.sync.barTimes[i] - pa.nudge - 0.05), true); pa.player.playVideo();
  };
  panel.onclick = (e) => {
    const b = e.target.closest("[data-pa]"); if (!b || !pa.isReady) return;
    const t = pa.player.getCurrentTime() + pa.nudge, { i } = barAt(t + 0.1), bt = data.sync.barTimes; // +0.1: a jump lands just before the bar
    const act = b.dataset.pa;
    if (act === "loop") {
      if (pa.loop || pa.pick) return clearLoop();
      pa.pick = "start"; b.textContent = "✕ ביטול"; b.classList.add("on");
      return paHint("לחצו בתווים על תיבת ההתחלה של הלופ");
    }
    if (act === "loopsec") { const [a, z] = sectionRange(Math.max(0, i)); return setLoop(a, z); }
    if (act === "toggle") return pa.player.getPlayerState() === 1 ? pa.player.pauseVideo() : pa.player.playVideo();
    if (act === "prev") pa.player.seekTo(Math.max(0, bt[Math.max(0, i - 1)] - pa.nudge), true);
    if (act === "next") pa.player.seekTo(bt[Math.min(bt.length - 1, i + 1)] - pa.nudge, true);
    if (act === "early" || act === "late") {
      pa.nudge = Math.round((pa.nudge + (act === "late" ? 0.05 : -0.05)) * 100) / 100;
      $("pa-nudge").textContent = pa.nudge.toFixed(2);
      try { localStorage.setItem(paKey(data), String(pa.nudge)); } catch (err) {}
    }
  };
  $("pa-follow").onchange = (e) => { pa.follow = e.target.checked; };
  pa.names = true;  // on by default; turned off only if the user switched it off
  try { if (localStorage.getItem("drum_pa_names") === "0") pa.names = false; } catch (e) {}
  const nmBtn = $("pa-names"), paintNm = () => { nmBtn.classList.toggle("on", pa.names); nmBtn.textContent = pa.names ? "🏷 שמות התווים: מוצג" : "🏷 שמות התווים: מוסתר"; };
  paintNm();
  nmBtn.onclick = (e) => { e.stopPropagation(); pa.names = !pa.names; pa.lastBar = -1; paintNm(); try { localStorage.setItem("drum_pa_names", pa.names ? "1" : "0"); } catch (err) {} if (pa.isReady) paFrame(true); };
  await loadYouTubeApi();
  ytWant("pa-yt");
  pa.player = new YT.Player("pa-yt", {
    videoId: data.sync.youtube, width: "100%", height: "100%",
    playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
    events: { onReady: (ev) => { pa.isReady = true; ytReady(ev.target, "pa-yt"); mtAttachPlayer(mtCreate($("pa-clk"), { youtubeId: data.sync.youtube }), ev.target); }, onStateChange: (ev) => { ytOnState(ev); const m = panel.querySelector(".pa-main"); if (m) m.textContent = ev.data === 1 ? "⏸" : "▶"; } },
  });
  const tick = () => { pa.raf = requestAnimationFrame(tick); try { paFrame(); } catch (e) { /* player not ready yet */ } };
  pa.raf = requestAnimationFrame(tick);
}

function paClock() {
  const yt = pa.player.getCurrentTime(), now = performance.now(), c = pa.clock;
  if (yt !== c.yt) { c.yt = yt; c.perf = now; }
  if (pa.player.getPlayerState() !== 1) { c.shown = yt; return yt; }
  const rate = pa.player.getPlaybackRate ? pa.player.getPlaybackRate() : 1;
  let est = c.yt + Math.min(0.5, (now - c.perf) / 1000) * rate;
  if (est < c.shown && c.shown - est < 0.15) est = c.shown;  // never step backwards on a late update
  c.shown = est;
  return est;
}
function paFrame() {
  if (!pa.isReady || !pa.player?.getCurrentTime || !pa.geom) return;
  const t = paClock() + pa.nudge + PA_LEAD;
  const { i, frac } = barAt(t);
  if (pa.loop && pa.player.getPlayerState() === 1) {  // (t already includes the display lead)  // loop: back to the start bar at the end of the last one
    const bt = pa.data.sync.barTimes, z = pa.loop.z;
    const endT = bt[z + 1] ?? bt[z] + (bt[z] - bt[z - 1] || 1.9);
    if (performance.now() < (pa.loopGuard || 0)) return;  // a jump is still landing
    if (t >= endT - 0.02 || t < bt[pa.loop.a] - 2.5) { pa.loopGuard = performance.now() + 400; pa.player.seekTo(Math.max(0, bt[pa.loop.a] - pa.nudge - 0.08), true); pa.loopCount = (pa.loopCount || 0) + 1; paHint(`לופ תיבות ${barNo(pa.loop.a)}–${barNo(z)} · סיבוב ${pa.loopCount + 1}`); return; }
  }
  const hl = $("pa-hl"), cur = $("pa-cur");
  if (!hl) return;
  if (i < 0) {
    hl.hidden = cur.hidden = true; $("pa-bar").textContent = "–"; $("pa-sec").textContent = t < 0.2 ? "מוכן" : "פתיחה בעוד רגע…";
    const s0 = pa.geom.box.querySelector("svg").getBoundingClientRect().width / pa.geom.width;
    paNames(0, -1, s0);  // preview the names of the first bar
    return;
  }
  const b = pa.geom.bars[i]; if (!b) return;
  const svg = pa.geom.box.querySelector("svg"), s = svg.getBoundingClientRect().width / pa.geom.width;
  hl.hidden = cur.hidden = false;
  const hlTop = (b.top - 30) * s;
  let hlBottom = (b.bottom + 32) * s;
  if (pa.names && pa.namesBottom && pa.lastBar === i) hlBottom = Math.max(hlBottom, pa.namesBottom + 6);  // frame wraps the names too
  Object.assign(hl.style, { left: b.x * s + "px", top: hlTop + "px", width: b.w * s + "px", height: hlBottom - hlTop + "px" });
  const cx = b.start + frac * (b.end - b.start);
  Object.assign(cur.style, { left: cx * s + "px", top: (b.top - 34) * s + "px", height: (b.bottom - b.top + 70) * s + "px" });
  $("pa-bar").textContent = barNo(i);
  $("pa-sec").textContent = sectionOf(i) + passOf(i);
  paNames(i, cx, s);
  // scroll to the line that is about to play, a little before it starts
  const ahead = pa.geom.bars[barAt(t + PA_SCROLL_AHEAD).i] || b;
  const row = Math.round(ahead.y);
  if (pa.follow && row !== pa.lastRow && pa.player.getPlayerState() === 1) {
    pa.lastRow = row;
    const body = pa.geom.box.closest(".nt-body"), panel = $("pa");
    const target = pa.geom.box.offsetTop + (ahead.top - 78) * s - (panel ? panel.offsetHeight : 0) - 46;
    body.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }
}
// names of the drums under every note of the bar that is playing now (only that bar); the current hit is lit
function paNames(i, cx, s) {
  const box = $("pa-names-box");
  if (!box) return;
  if (!pa.names) { if (box.childElementCount) box.innerHTML = ""; pa.lastBar = -1; return; }
  const b = pa.geom.bars[i];
  if (i !== pa.lastBar) {
    pa.lastBar = i;
    box.innerHTML = (b.hits || []).map((h, k) => {
      const parts = [];
      h.items.forEach((it) => [...it.inst].forEach((c) => { const nm = DRUM_NAMES[c]; if (nm && !parts.includes(nm)) parts.push(nm + (it.flam && c === "S" ? " (פלאם)" : "") + (it.ghost && c === "S" ? " (גוסט)" : "")); }));
      const crowded = b.hits.length > 1 && (b.w * s) / b.hits.length < 64;  // narrow bar: every other label one row lower
      const top = (b.bottom + 36) * s + (crowded && k % 2 ? 22 : 0);
      return `<div class="pa-nm${crowded ? " sm" : ""}" data-k="${k}" style="left:${h.x * s}px;top:${top}px">${parts.map((x) => `<span>${x}</span>`).join("")}</div>`;
    }).join("");
    pa.namesBottom = Math.max(0, ...[...box.children].map((el) => el.offsetTop + el.offsetHeight));
  }
  const hs = b.hits || [];
  let cur = -1;
  for (let k = 0; k < hs.length; k++) if (hs[k].x - 4 <= cx) cur = k;
  box.querySelectorAll(".pa-nm").forEach((el) => el.classList.toggle("on", Number(el.dataset.k) === cur));
}
const printed = (i) => pa.geom?.order?.[i] ?? i;   // place on the page of the i-th bar that is played
const barNo = (i) => pa.geom?.nums?.[i] ?? (pa.data.firstBar || 1) + printed(i);
function passOf(i) {   // " · 2/3" inside a printed repeat
  const o = pa.geom?.nums || pa.geom?.order; if (!o) return "";
  const all = o.map((q, k) => (q === o[i] ? k : -1)).filter((k) => k >= 0);
  return all.length > 1 ? ` · פעם ${all.indexOf(i) + 1} מתוך ${all.length}` : "";
}
const sectionIndex = (i) => { let k = 0; const p = printed(i); return pa.data.sections.findIndex((sec) => (k += sec.bars?.length || 0) > p); };
function paHint(txt) { const h = $("pa-hint"); if (h) h.textContent = txt; }
function sectionRange(i) {
  const s = sectionIndex(i), n = pa.data.sync.barTimes.length; let a = i, z = i;
  while (a > 0 && sectionIndex(a - 1) === s) a--;
  while (z < n - 1 && sectionIndex(z + 1) === s) z++;
  return [a, z];
}
function drawLoop(a, z) {
  const box = pa.geom.box;
  box.querySelectorAll(".pa-loop").forEach((e) => e.remove());
  if (a == null) return;
  const s = box.querySelector("svg").getBoundingClientRect().width / pa.geom.width;
  const drawn = new Set();
  for (let k = Math.min(a, z); k <= Math.max(a, z); k++) {
    const id = pa.geom.bars[k].x + "_" + pa.geom.bars[k].y;
    if (drawn.has(id)) continue;
    drawn.add(id);
    const b = pa.geom.bars[k], el = document.createElement("div");
    el.className = "pa-loop" + (k === Math.min(a, z) ? " first" : "") + (k === Math.max(a, z) ? " last" : "");
    Object.assign(el.style, { left: b.x * s + "px", top: (b.top - 30) * s + "px", width: b.w * s + "px", height: (b.bottom - b.top + 62) * s + "px" });
    box.appendChild(el);
  }
}
function setLoop(a, z) {
  if (z < a) [a, z] = [z, a];
  pa.loop = { a, z }; pa.pick = null; pa.loopCount = 0;
  drawLoop(a, z);
  const btn = $("pa-loopbtn"); btn.textContent = `✕ ביטול לופ (${barNo(a)}–${barNo(z)})`; btn.classList.add("on");
  paHint(`לופ תיבות ${barNo(a)}–${barNo(z)} · מתנגן שוב ושוב`);
  pa.player.seekTo(Math.max(0, pa.data.sync.barTimes[a] - pa.nudge - 0.08), true); pa.player.playVideo();
}
function clearLoop() {
  pa.loop = null; pa.pick = null; drawLoop(null);
  const btn = $("pa-loopbtn"); if (btn) { btn.textContent = "🔁 סימון לופ"; btn.classList.remove("on"); }
  paHint("לחיצה על תיבה בתווים קופצת אליה בשיר");
}
const sectionOf = (i) => pa.data.sections[sectionIndex(i)]?.label || "";
function stopPlayAlong() {
  cancelAnimationFrame(pa.raf); pa.raf = 0;
  try { pa.player?.destroy?.(); } catch (e) {}
  pa.player = null; pa.geom = null; pa.isReady = false; pa.loop = null; pa.pick = null; pa.lastBar = -1; pa.clock = { yt: -1, perf: 0, shown: 0 };
  document.getElementById("pa")?.remove();
}
