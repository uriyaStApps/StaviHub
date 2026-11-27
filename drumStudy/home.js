// Home screen: daily rudiment warm-up. Each exercise has printed notation (VexFlow), a live sticking display,
// its own metronome (Web Audio, look-ahead scheduler) and a per-exercise SAVE (tempo + date) kept in the
// signed-in user's Supabase auth metadata (no extra table), mirrored to localStorage.
const RUDIMENTS = [
  { id: "pdd", name: "פרדידל-דידל", en: "Paradiddle-diddle", sticking: "RLRRLL", grid: "t", bpm: 70, tip: "שישה תווים בטריולות. האקסנט על ה-R הראשון." },
  { id: "pd", name: "פרדידל", en: "Paradiddle", sticking: "RLRRLRLL", grid: "16", bpm: 80, tip: "שמונה שש-עשריות. שימו לב לדאבל בסוף כל חצי." },
  { id: "dbl", name: "דאבלים", en: "Double strokes", sticking: "RRLL", grid: "16", bpm: 90, tip: "שתי מכות שוות לכל יד. השנייה חזקה כמו הראשונה." },
  { id: "tpl", name: "טריפלים", en: "Triple strokes", sticking: "RRRLLL", grid: "t", bpm: 70, tip: "שלוש מכות לכל יד, בטריולות. שמרו על אחידות." },
];
const SAVE_KEY = "drum_rudiments";
const home = { saved: {}, bpm: {}, playing: null, ctx: null, timer: null, nextTime: 0, step: 0, noteEls: {}, taps: [] };

// ---------- persistence ----------
function loadSaved() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}"); } catch (e) {}
  const meta = (typeof user !== "undefined" && user?.user_metadata?.[SAVE_KEY]) || {};
  for (const k of Object.keys(meta)) if (!s[k] || (meta[k].at || "") > (s[k].at || "")) s[k] = meta[k];
  home.saved = s;
  for (const r of RUDIMENTS) home.bpm[r.id] = s[r.id]?.bpm || r.bpm;
}
async function saveRudiment(id) {
  const bpm = home.bpm[id], prev = home.saved[id];
  const rec = { bpm, at: new Date().toISOString(), best: Math.max(bpm, prev?.best || 0), count: (prev?.count || 0) + 1 };
  home.saved[id] = rec;
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(home.saved)); } catch (e) {}
  const btn = document.querySelector(`[data-rsave="${id}"]`);
  btn.classList.add("saving");
  const { data, error } = await sb.auth.updateUser({ data: { [SAVE_KEY]: home.saved } });
  btn.classList.remove("saving");
  if (error) { toast("נשמר במכשיר הזה בלבד (השמירה בחשבון נכשלה)", 5000); }
  else { if (data?.user) user = data.user; btn.classList.add("saved"); setTimeout(() => btn.classList.remove("saved"), 1400); toast(`נשמר ✓ ${RUDIMENTS.find((r) => r.id === id).name}: ${bpm} BPM`); }
  renderSavedLine(id);
}
function renderSavedLine(id) {
  const s = home.saved[id], el = document.getElementById(`rsaved-${id}`);
  if (!el) return;
  el.innerHTML = s
    ? `💾 נשמר: <b>${s.bpm}</b> BPM · ${new Date(s.at).toLocaleDateString("he-IL")}${s.best > s.bpm ? ` · שיא <b>${s.best}</b>` : ""}${s.count > 1 ? ` · ${s.count} שמירות` : ""}`
    : `עוד לא נשמר. בחרו קצב ולחצו שמירה`;
}

// ---------- render ----------
function renderHome() {
  const v = $("view-home");
  if (v.dataset.built) { RUDIMENTS.forEach((r) => renderSavedLine(r.id)); return; }
  v.dataset.built = "1";
  const first = (user?.user_metadata?.full_name || "").split(" ")[0];
  v.innerHTML = `
    <section class="hero">
      <div class="hero-glow"></div>
      <div class="hero-text">
        <div class="hero-kicker">חימום יומי · Rudiments</div>
        <h2>${first ? `יאללה ${esc(first)}, ` : ""}מקלות ביד 🥁</h2>
        <p>ארבעה תרגילי יסוד. לכל אחד מטרונום משלו: מתחילים לאט, מעלים קצב, ושומרים את הקצב שהגעתם אליו.</p>
      </div>
      <div class="hero-stats" id="hero-stats"></div>
    </section>
    <div class="rgrid">${RUDIMENTS.map((r, i) => rudimentCard(r, i)).join("")}</div>`;
  RUDIMENTS.forEach((r) => { drawRudiment(r); renderSavedLine(r.id); });
  renderHeroStats();
}
function renderHeroStats() {
  const saved = RUDIMENTS.filter((r) => home.saved[r.id]);
  $("hero-stats").innerHTML = `
    <div class="hstat"><b>${saved.length}/${RUDIMENTS.length}</b><span>תרגילים שמורים</span></div>
    <div class="hstat"><b>${saved.length ? Math.max(...saved.map((r) => home.saved[r.id].best || home.saved[r.id].bpm)) : "–"}</b><span>שיא BPM</span></div>`;
}
function rudimentCard(r, i) {
  const letters = [...r.sticking].map((h, k) => `<span class="hand h-${h}" data-k="${k}">${h}</span>`).join("");
  return `
  <article class="rcard" id="rc-${r.id}" style="--i:${i}">
    <div class="rhead">
      <div class="rnum">${String(i + 1).padStart(2, "0")}</div>
      <div><h3>${r.name}</h3><div class="ren">${r.en} · ${r.grid === "t" ? "טריולות" : "שש-עשריות"}</div></div>
      <div class="rbeat" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="sticking" id="st-${r.id}">${letters}</div>
    <div class="rpaper"><div class="rnote" id="rn-${r.id}"></div></div>
    <p class="rtip">${r.tip}</p>
    <div class="rctl">
      <button class="rplay" data-rplay="${r.id}" aria-label="הפעלת מטרונום"><span class="ico">▶</span></button>
      <div class="rtempo">
        <div class="bpm-big"><span id="bpm-${r.id}">${home.bpm[r.id]}</span><small>BPM</small></div>
        <input type="range" min="30" max="220" value="${home.bpm[r.id]}" data-rrange="${r.id}" aria-label="קצב">
        <div class="rsteps">
          <button data-rstep="${r.id}" data-d="-5">−5</button><button data-rstep="${r.id}" data-d="-1">−1</button>
          <button data-rtap="${r.id}">TAP</button>
          <button data-rstep="${r.id}" data-d="1">+1</button><button data-rstep="${r.id}" data-d="5">+5</button>
        </div>
      </div>
    </div>
    <div class="rfoot">
      <div class="rsaved" id="rsaved-${r.id}"></div>
      <button class="rsave" data-rsave="${r.id}">💾 שמירה</button>
    </div>
  </article>`;
}

// printed notation: one 4/4 bar (2 cycles in triplets / as many cycles of 16ths as fit), R/L under each note
function drawRudiment(r) {
  const VF = Vex.Flow, box = document.getElementById(`rn-${r.id}`);
  box.innerHTML = "";
  const per = r.grid === "t" ? 12 : 16;
  const hands = Array.from({ length: per }, (_, k) => r.sticking[k % r.sticking.length]);
  const W = 520, renderer = new VF.Renderer(box, VF.Renderer.Backends.SVG);
  renderer.resize(W, 118);
  const ctx = renderer.getContext();
  const stave = new VF.Stave(4, 4, W - 10);
  stave.addClef("percussion").addTimeSignature("4/4").setContext(ctx).draw();
  const notes = hands.map((h, k) => {
    const n = new VF.StaveNote({ keys: ["c/5"], duration: r.grid === "t" ? "8" : "16", stem_direction: 1 });
    n.addModifier(new VF.Annotation(h).setFont("Arial", 12, "bold").setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0);
    if (k % r.sticking.length === 0) n.addModifier(new VF.Articulation("a>").setPosition(VF.Modifier.Position.ABOVE), 0);
    return n;
  });
  const tuplets = [];
  if (r.grid === "t") for (let k = 0; k < per; k += 3) tuplets.push(new VF.Tuplet(notes.slice(k, k + 3), { bracketed: false }));
  const beams = VF.Beam.generateBeams(notes, { stem_direction: 1, groups: [new VF.Fraction(1, 4)] });
  const voice = new VF.Voice({ num_beats: 4, beat_value: 4 }).setMode(VF.Voice.Mode.SOFT).addTickables(notes);
  new VF.Formatter().joinVoices([voice]).formatToStave([voice], stave);
  voice.draw(ctx, stave);
  beams.forEach((b) => b.setContext(ctx).draw());
  tuplets.forEach((t) => t.setContext(ctx).draw());
  home.noteEls[r.id] = notes.map((n) => n.getSVGElement && n.getSVGElement()).filter(Boolean);
  box.querySelector("svg").setAttribute("viewBox", `0 0 ${W} 118`);
  box.querySelector("svg").removeAttribute("width");
  box.querySelector("svg").removeAttribute("height");
}

// ---------- metronome ----------
function setBpm(id, v) {
  v = Math.max(30, Math.min(220, Math.round(v)));
  home.bpm[id] = v;
  $(`bpm-${id}`).textContent = v;
  const rg = document.querySelector(`[data-rrange="${id}"]`); if (rg && +rg.value !== v) rg.value = v;
}
function click(time, accent, beat) {
  const c = home.ctx, o = c.createOscillator(), g = c.createGain();
  o.type = accent ? "square" : "sine";
  o.frequency.value = accent ? 1760 : beat ? 1175 : 880;
  const vol = accent ? 0.35 : beat ? 0.22 : 0.09;
  g.gain.setValueAtTime(vol, time);
  g.gain.exponentialRampToValueAtTime(0.0001, time + (accent ? 0.06 : 0.035));
  o.connect(g).connect(c.destination);
  o.start(time); o.stop(time + 0.08);
}
function schedule() {
  const r = RUDIMENTS.find((x) => x.id === home.playing);
  if (!r) return;
  const sub = r.grid === "t" ? 3 : 4, per = sub * 4;
  while (home.nextTime < home.ctx.currentTime + 0.12) {
    const k = home.step % per;
    const beat = k % sub === 0, accent = k === 0;
    click(home.nextTime, accent, beat);
    const delay = Math.max(0, (home.nextTime - home.ctx.currentTime) * 1000);
    const idx = k;
    setTimeout(() => light(r, idx, beat ? k / sub : -1), delay);
    home.nextTime += 60 / home.bpm[r.id] / sub;
    home.step++;
  }
}
function light(r, k, beatNo) {
  if (home.playing !== r.id) return;
  const card = $(`rc-${r.id}`);
  card.querySelectorAll(".hand.on").forEach((e) => e.classList.remove("on"));
  card.querySelector(`.hand[data-k="${k % r.sticking.length}"]`)?.classList.add("on");
  (home.noteEls[r.id] || []).forEach((e, i) => e.classList.toggle("nt-on", i === k));
  if (beatNo >= 0) card.querySelectorAll(".rbeat i").forEach((e, i) => e.classList.toggle("on", i === beatNo));
}
function stopMetro() {
  if (!home.playing) return;
  const id = home.playing;
  home.playing = null;
  clearInterval(home.timer);
  const card = $(`rc-${id}`);
  card.classList.remove("live");
  card.querySelector(".rplay .ico").textContent = "▶";
  card.querySelectorAll(".on").forEach((e) => e.classList.remove("on"));
  (home.noteEls[id] || []).forEach((e) => e.classList.remove("nt-on"));
}
function startMetro(id) {
  stopMetro();
  home.ctx = home.ctx || new (window.AudioContext || window.webkitAudioContext)();
  home.ctx.resume();
  home.playing = id; home.step = 0; home.nextTime = home.ctx.currentTime + 0.08;
  const card = $(`rc-${id}`);
  card.classList.add("live");
  card.querySelector(".rplay .ico").textContent = "■";
  home.timer = setInterval(schedule, 25);
  schedule();
}

// ---------- events ----------
document.addEventListener("click", (e) => {
  const t = e.target;
  const p = t.closest("[data-rplay]");
  if (p) return home.playing === p.dataset.rplay ? stopMetro() : startMetro(p.dataset.rplay);
  const s = t.closest("[data-rstep]");
  if (s) return setBpm(s.dataset.rstep, home.bpm[s.dataset.rstep] + Number(s.dataset.d));
  const tap = t.closest("[data-rtap]");
  if (tap) {
    const now = performance.now(), id = tap.dataset.rtap;
    home.taps = home.taps.filter((x) => x.id === id && now - x.t < 2500); home.taps.push({ id, t: now });
    if (home.taps.length >= 2) {
      const d = home.taps.slice(1).map((x, i) => x.t - home.taps[i].t), avg = d.reduce((a, b) => a + b, 0) / d.length;
      setBpm(id, 60000 / avg);
    }
    return;
  }
  const sv = t.closest("[data-rsave]");
  if (sv) { saveRudiment(sv.dataset.rsave).then(renderHeroStats); }
});
document.addEventListener("input", (e) => {
  const rg = e.target.closest("[data-rrange]");
  if (rg) setBpm(rg.dataset.rrange, +rg.value);
});
document.addEventListener("keydown", (e) => {
  if (e.code === "Space" && home.playing && !/input|textarea|select/i.test(e.target.tagName)) { e.preventDefault(); stopMetro(); }
});
