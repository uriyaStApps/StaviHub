// Printed drum notation (VexFlow), from a compact text format transcribed from Uriya's handwritten pages.
// Bar = space-separated tokens: instruments + duration + flags. "%" alone = repeat previous bar.
//   instruments: H hi-hat, O open hi-hat, W open hi-hat (circled x), P hi-hat foot, C crash, R ride, B ride bell, S snare, K kick,
//                T high tom, M mid tom, F floor tom, Q floor-tom rim (x), X rest, Z invisible rest
//   two voices: "hands ; feet" (first stems up, second stems down)
//   duration: 1 2 4 8 16 32, "d" after it = dotted; flags: t triplet, g ghost, f flam, a accent, ? unsure (orange)
// e.g. "HK8 H8 HS8a H8"  "S16g?"  "K8d S16"  "HK8t H8t H8t"
const DRUM_KEYS = { H: "g/5/x2", O: "g/5/x2", W: "g/5/cx", Q: "a/4/x2", P: "d/4/x2", C: "a/5/x2", R: "f/5/x2", B: "f/5/d2", S: "c/5", K: "f/4", T: "e/5", M: "d/5", F: "a/4" };

// transcriptions by source file title (as uploaded) -> json path
const NOTATION_FILES = {
  "Sledgehammer – תווים": "notation/sledgehammer.json",
  "Californication – תווים": "notation/californication.json",
  "Boulevard of Broken Dreams – תווים": "notation/boulevard.json",
  "על כל הניסים – תווים": "notation/al-kol-hanisim.json",
  "בורא קדושים – תווים": "notation/bore-kdoshim.json",
  "לכו נרננה – תווים": "notation/lechu-neranena.json",
  "Benny Greb – תרגילים (18 נוב׳)": "notation/benny-greb-ex.json",
  "Benny Greb – תרגילים (13 אוק׳)": "notation/benny-greb-ex.json",
  "דף תווים מהאייפד (1)": "notation/ipad-1.json",
  "דף תווים מהאייפד (2) – Disco": "notation/ipad-2.json",
  "דף תווים – כותרת לא ברורה (1)": "notation/page04.json",
  "דף תווים – כותרת לא ברורה (2)": "notation/page05.json",
  "תרגילים 1-3 – כותרת לא ברורה": "notation/page06.json",
  "דף תווים – כותרת לא ברורה (3)": "notation/page07.json",
  "דף שיעור – כותרת לא ברורה": "notation/page09.json",
  "דף תווים – כותרת מחוקה": "notation/page11.json",
  "תרגילי סטיקינג 8/12/24": "notation/page00.json",
  "Licks 11/8/26": "notation/page13.json",
  "Virtual Insanity – הערות 16/9/26": "notation/page14.json",
  "אור גדול – תווים": "notation/or-gadol.json",
  "הללויה כי מלך אדוני – תווים": "notation/halleluya.json",
  "הללויה כי מלך אדוני – תווים (2)": "notation/halleluya.json",
  "Therefore I Am – תווים": "notation/therefore-i-am.json",
  "סאן דייגו – תווים": "notation/san-diego.json",
  "גשם חזק – תווי תופים (PDF)": "notation/geshem-hazak.json",
  "Virtual Insanity – תווי תופים (Web Drummer)": "notation/virtual-insanity.json",
};
// same mapping by storage path (stable even after renaming a file on the site)
const NOTATION_PATHS = {
 "drum/17987400000000-clocks.pdf": "notation/clocks.json",
 "drum/17987400000001-crazy-little-thing.pdf": "notation/crazy-little-thing.json",
 "drum/17987400000002-chasing-cars.pdf": "notation/chasing-cars.json",
 "drum/17987400000003-help.pdf": "notation/help.json",
 "drum/17987400000004-paint-it-black.pdf": "notation/paint-it-black.json",
 "drum/17987400000005-beautiful-day.pdf": "notation/beautiful-day.json",
 "drum/17987400000006-dont-speak.pdf": "notation/dont-speak.json",
 "drum/17987400000007-use-somebody.pdf": "notation/use-somebody.json",
 "drum/1795772432375-kxjjgh.jpg": "notation/page00.json",
 "drum/1795772433397-j4tzzg.jpg": "notation/sledgehammer.json",
 "drum/1795772433959-1acfuj.jpg": "notation/al-kol-hanisim.json",
 "drum/1795772434598-0udvtj.jpg": "notation/californication.json",
 "drum/1795772435418-fqeac0.jpg": "notation/page04.json",
 "drum/1795772435906-ik3fjc.jpg": "notation/page05.json",
 "drum/1795772436349-16cqto.jpg": "notation/page06.json",
 "drum/1795772436919-p3ygoq.jpg": "notation/page07.json",
 "drum/1795772437410-23econ.jpg": "notation/bore-kdoshim.json",
 "drum/1795772438079-4l4fo4.jpg": "notation/page09.json",
 "drum/1795772439119-f8rgwg.jpg": "notation/page11.json",
 "drum/1795772440341-a1o5ui.jpg": "notation/lechu-neranena.json",
 "drum/1795772440818-k8vtlm.jpg": "notation/page13.json",
 "drum/1795772441280-86ilaf.jpg": "notation/page14.json",
 "drum/1795772441865-s4p6e2.jpg": "notation/boulevard.json",
 "drum/1795772442845-hwy2lt.jpg": "notation/ipad-1.json",
 "drum/1795772443510-7lnbx9.jpg": "notation/ipad-2.json",
 "drum/1795772444676-8blj8i.jpg": "notation/benny-greb-ex.json",
 "drum/1795772445079-gbxqjg.jpg": "notation/benny-greb-ex.json",
 "drum/1795785806435-0wy5oo.jpg": "notation/or-gadol.json",
 "drum/1795785812269-ltn07y.jpg": "notation/halleluya.json",
 "drum/1795785812701-lgsir2.jpg": "notation/halleluya.json",
 "drum/1795785813128-576v7w.jpg": "notation/therefore-i-am.json",
 "drum/1795785814531-o0nhof.jpg": "notation/san-diego.json",
 "drum/1796316018508-geshem.pdf": "notation/geshem-hazak.json",
 "drum/1795785816775-6m7v1g.jpg": "notation/virtual-insanity.json",
 "drum/1796831635861-its-my-life.pdf": "notation/its-my-life.json",
 "drum/1798567200000-sister-golden-hair.pdf": "notation/sister-golden-hair.json",
 "drum/1798567200001-butterfly-singles.pdf": "notation/butterfly-singles.json",
 "drum/1798653600000-could-you-be-loved.pdf": "notation/could-you-be-loved.json",
 "drum/1798653600001-born-in-the-usa.pdf": "notation/born-in-the-usa.json",
 "drum/1798653600002-paradise.pdf": "notation/paradise.json"
};
function notationForFile(f) {
  if (typeof f === "string") return NOTATION_FILES[f.trim()] || null;
  return (f && (NOTATION_PATHS[f.path] || NOTATION_FILES[String(f.title || "").trim()])) || null;
}

function parseToken(tok) {
  const m = tok.match(/^([HOWPQCRBSKTMFXZ]+)(\d+)(d?)([tgfav?]*)$/);
  if (!m) throw new Error("לא הבנתי את הסימון " + tok);
  return { inst: m[1], dur: m[2], dot: !!m[3], triplet: m[4].includes("t"), ghost: m[4].includes("g"), flam: m[4].includes("f"), accent: m[4].includes("a"), down: m[4].includes("v"), unsure: m[4].includes("?") };
}
const keyOrder = (k) => { const [l, o] = k.split("/"); return parseInt(o) * 7 + "cdefgab".indexOf(l); };

function buildNotes(VF, barText, stem = 1, beamHalf = false) {
  if (barText.trim() === "%") return { notes: [new VF.RepeatNote("1", { duration: "w" })], tuplets: [], beams: [] };
  if (barText.trim() === "/") barText = "/4 /4 /4 /4";
  if (barText.includes("/4")) {  // rhythm slashes = keep time (play the groove)
    const notes = barText.trim().split(/\s+/).map((t) => new VF.TextNote({ text: "⧸", duration: "q", font: { family: "Arial", size: 30, weight: "bold" } }).setLine(1).setJustification(VF.TextNote.Justification.CENTER));
    return { notes, tuplets: [], beams: [] };
  }
  // beam controls (sheet-faithful bars): "~" first = beam per half bar even with 16ths; "|" = break the beam here
  const raw = barText.trim().split(/\s+/), forceHalf = raw[0] === "~", breaks = new Set();
  const toks = [];
  raw.forEach((w) => { if (w === "~") return; if (w === "|") { breaks.add(toks.length); return; } toks.push(parseToken(w)); });
  const notes = toks.map((t) => {
    const dur = t.dur + (t.dot ? "d" : "");
    if (t.inst === "Z") return new VF.GhostNote({ duration: dur });
    if (t.inst === "X") {
      const r = new VF.StaveNote({ keys: ["b/4"], duration: dur + "r" });
      if (t.dot) VF.Dot.buildAndAttach([r], { all: true });
      return r;
    }
    const keys = [...new Set([...t.inst].map((c) => DRUM_KEYS[c]))].sort((a, b) => keyOrder(a) - keyOrder(b));
    const n = new VF.StaveNote({ keys, duration: dur, stem_direction: t.down ? -1 : stem });
    n.__inst = t.inst; n.__down = t.down; n.__flam = t.flam; n.__ghost = t.ghost;
    if (t.dot) VF.Dot.buildAndAttach([n], { all: true });
    if (t.inst.includes("O")) n.addModifier(new VF.Annotation("o").setFont("serif", 11).setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
    if (t.accent) n.addModifier(new VF.Articulation("a>").setPosition(VF.Modifier.Position.ABOVE), 0);
    if (t.ghost) {
      const si = keys.indexOf("c/5");
      n.addModifier(new VF.Parenthesis(VF.ModifierPosition ? VF.ModifierPosition.LEFT : 1), si < 0 ? 0 : si);
      n.addModifier(new VF.Parenthesis(VF.ModifierPosition ? VF.ModifierPosition.RIGHT : 2), si < 0 ? 0 : si);
    }
    if (t.flam) n.addModifier(new VF.GraceNoteGroup([new VF.GraceNote({ keys: [keys.includes("e/5") && !keys.includes("c/5") ? "e/5" : "c/5"], duration: "8", slash: true, stem_direction: VF.Stem.UP })], false), 0);
    if (t.unsure) n.setStyle({ fillStyle: "#c86a00", strokeStyle: "#c86a00" });
    return n;
  });
  const tuplets = [];
  for (let i = 0; i + 2 < toks.length; i++) {
    if (toks[i].triplet && toks[i + 1].triplet && toks[i + 2].triplet) { tuplets.push(new VF.Tuplet(notes.slice(i, i + 3), { bracketed: false })); i += 2; }
  }
  const real = notes.filter((n) => !(n instanceof VF.GhostNote));
  // beamHalf (sheets that beam eighths in fours): runs of eighths/16ths beam per half bar; a half bar that holds 16ths beams per beat
  // (unless the bar starts with "~"). Runs break on a quarter, rest, hidden note, "|", or a change of stem direction.
  let beams;
  if (beamHalf) {
    const lens = toks.map((t) => (4 / +t.dur) * (t.dot ? 1.5 : 1) * (t.triplet ? 2 / 3 : 1));
    const starts = []; lens.reduce((p, l, i) => (starts[i] = p, p + l), 0);
    const has16 = [0, 1].map((h) => toks.some((t, i) => (+t.dur >= 16 || t.triplet) && Math.floor(starts[i] / 2 + 1e-6) === h));
    beams = []; let run = [], win = null, dir = 0;
    const flush = () => { if (run.length > 1) beams.push(new VF.Beam(run)); run = []; };
    toks.forEach((t, i) => {
      const h = Math.floor(starts[i] / 2 + 1e-6), w = has16[h] && !forceHalf ? "b" + Math.floor(starts[i] + 1e-6) : "h" + h, nn = notes[i];
      const beamable = +t.dur >= 8 && t.inst !== "X" && t.inst !== "Z", d = t.down ? -1 : stem;
      if (!beamable || w !== win || d !== dir || breaks.has(i)) flush();
      if (beamable) { run.push(nn); win = w; dir = d; }
    });
    flush();
  } else beams = VF.Beam.generateBeams(real.filter((n) => !n.__down), { stem_direction: stem, groups: [new VF.Fraction(1, 4)] });
  return { notes, tuplets, beams };
}

function drawBar(VF, ctx, x, y, w, barText, opts) {
  const stave = new VF.Stave(x, y, w);
  if (opts.clef) stave.addClef("percussion");
  if (opts.time) stave.addTimeSignature("4/4");
  if (opts.repeatStart) stave.setBegBarType(VF.Barline.type.REPEAT_BEGIN);
  if (opts.repeatEnd) stave.setEndBarType(VF.Barline.type.REPEAT_END);
  if (opts.measure) stave.setMeasure(opts.measure);
  stave.setContext(ctx).draw();
  const parts = barText.includes(";") ? barText.split(";").map((p) => p.trim()) : [barText];
  const built = parts.map((p, i) => buildNotes(VF, p, parts.length > 1 && i === 1 ? -1 : 1, opts.beamHalf));
  const voices = built.map(({ notes }) => {
    notes.forEach((n) => n instanceof VF.TextNote && n.setContext(ctx).setStave(stave));
    return new VF.Voice({ num_beats: 4, beat_value: 4 }).setMode(VF.Voice.Mode.SOFT).addTickables(notes);
  });
  new VF.Formatter().joinVoices(voices).formatToStave(voices, stave);
  voices.forEach((v) => v.draw(ctx, stave));
  built.forEach(({ beams, tuplets }) => { beams.forEach((b) => b.setContext(ctx).draw()); tuplets.forEach((t) => t.setContext(ctx).draw()); });
  // note positions (both voices merged by x) for the "note names" overlay of the play-along
  const hits = [];
  built.forEach(({ notes }) => notes.forEach((nn) => {
    if (!nn.__inst) return;
    const nx = nn.getAbsoluteX() + (nn.getGlyphWidth ? nn.getGlyphWidth() / 2 : 5);
    const near = hits.find((h) => Math.abs(h.x - nx) < 6);
    const item = { inst: nn.__inst, flam: nn.__flam, ghost: nn.__ghost };
    if (near) near.items.push(item); else hits.push({ x: nx, items: [item] });
  }));
  hits.sort((a, b) => a.x - b.x);
  return { x, y, w, hits, start: stave.getNoteStartX(), end: stave.getNoteEndX(), top: stave.getYForLine(0), bottom: stave.getYForLine(4) };
}

// Renders a transcription into `el` as a white printed page: bars flow across full lines (4 per line on desktop),
// each section starts with its boxed name above the bar, repeat count and remarks next to it.
function renderNotation(el, data) {
  if (data.rows) return renderExact(el, data);  // page-faithful layout (notation-exact.js)
  const VF = Vex.Flow;
  const esc2 = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  el.innerHTML = `<div class="nt-top"><h2>${esc2(data.title || data.song)}</h2>${data.artist ? `<div class="nt-artist">${esc2(data.artist)}</div>` : ""}${data.tempo ? `<div class="nt-tempo">♩ = ${esc2(data.tempo)}</div>` : ""}</div>`
    + (data.note ? `<p class="nt-note">${esc2(data.note)}</p>` : "");
  // flatten: every bar carries the label/remark of the section it opens
  const bars = []; let pending = [];
  for (const sec of data.sections) {
    if (!sec.bars?.length) { pending.push([sec.label, sec.repeat, sec.text].filter(Boolean).join(" ")); continue; }
    sec.bars.forEach((b, i) => bars.push({
      text: b, label: i === 0 ? sec.label : "", note: i === 0 ? [...pending, sec.repeat ? `${sec.repeat}` : "", sec.text || ""].filter(Boolean).join("  ") : "",
      repStart: !!sec.repeat && i === 0, repEnd: !!sec.repeat && i === sec.bars.length - 1,
    }));
    pending = [];
  }
  const width = Math.max(330, Math.min(980, window.innerWidth - 70));
  const perLine = width >= 760 ? 4 : width >= 520 ? 3 : 2;
  const lineH = 165, lead = 58, barW = (width - 12 - lead) / perLine;
  const lines = Math.ceil(bars.length / perLine);
  const box = document.createElement("div");
  box.className = "nt-svg";
  el.appendChild(box);
  const renderer = new VF.Renderer(box, VF.Renderer.Backends.SVG);
  renderer.resize(width, lines * lineH + 10);
  el._geom = { width, bars: [], box };
  const ctx = renderer.getContext();
  bars.forEach((b, i) => {
    const line = Math.floor(i / perLine), col = i % perLine;
    const x = col === 0 ? 6 : 6 + lead + col * barW, w = col === 0 ? barW + lead : barW;
    const y = line * lineH + 48;
    ctx.save();
    ctx.setFont("Heebo, Arial", 12, "bold");
    if (b.label) {
      const tw = ctx.measureText(b.label).width;
      const lx = x + (col === 0 ? lead : 4);
      ctx.beginPath(); ctx.rect(lx - 3, y - 40, tw + 6, 16); ctx.stroke();
      ctx.fillText(b.label, lx, y - 28);
    }
    if (b.note) {
      ctx.setFont("Georgia, Heebo, serif", 12, "italic");
      const lx = x + (col === 0 ? lead : 4) + (b.label ? ctx.measureText(b.label).width + 16 : 0);
      ctx.fillText(b.note, lx, y - 28);
    }
    ctx.restore();
    el._geom.bars.push(drawBar(VF, ctx, x, y, w, b.text, { clef: col === 0, time: i === 0, repeatStart: b.repStart, repeatEnd: b.repEnd, measure: col === 0 ? (data.firstBar || 1) + i : 0, beamHalf: data.beam === "half" }));
  });
  { // scale with the page (VexFlow sets fixed width/height; keep only the viewBox)
    const svg = box.querySelector("svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${lines * lineH + 10}`);
    svg.removeAttribute("width"); svg.removeAttribute("height"); svg.removeAttribute("style");
    svg.style.width = "100%"; svg.style.height = "auto"; svg.style.maxWidth = width + "px";
  }
  if (pending.length) {
    const p = document.createElement("p"); p.className = "nt-text nt-tail"; p.textContent = pending.join(" · "); el.appendChild(p);
  }
  const key = document.createElement("div");
  key.className = "nt-key";
  key.textContent = "מקרא: x מעל הקווים = היי-הט · x גבוה עם קו = מצילה · תו בקו האמצעי = סנר · תו למטה = בס · ( ) = גוסט · תו קטן לפני = פלאם · כתום = לא ודאי בכתב היד";
  el.appendChild(key);
}
