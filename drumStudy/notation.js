// Printed drum notation from a compact text format, rendered with VexFlow.
// Token = instruments + duration + flags, e.g. "HK8" (hi-hat+kick, eighth), "S16g" (ghost snare 16th), "HK8t" (triplet), "S4f?" (flam, unsure).
// Instruments: H hi-hat, O open hi-hat, C crash, R ride, S snare, K kick, T high tom, M mid tom, F floor tom, X rest.
const DRUM_KEYS = { H: "g/5/x2", O: "g/5/x2", C: "a/5/x2", R: "f/5/x2", S: "c/5", K: "f/4", T: "e/5", M: "d/5", F: "a/4" };
const NOTATION_INDEX = { "sledgehammer": "notation/sledgehammer.json" };

function parseToken(tok) {
  const m = tok.match(/^([HOCRSKTMFX]+)(\d+)([tgf?]*)$/);
  if (!m) throw new Error("bad token " + tok);
  return { inst: m[1], dur: m[2], triplet: m[3].includes("t"), ghost: m[3].includes("g"), flam: m[3].includes("f"), unsure: m[3].includes("?") };
}

function drawBar(VF, ctx, x, y, w, barText, first) {
  const stave = new VF.Stave(x, y, w);
  if (first) stave.addClef("percussion").addTimeSignature("4/4");
  stave.setContext(ctx).draw();
  const toks = barText.trim().split(/\s+/).map(parseToken);
  const notes = toks.map((t) => {
    if (t.inst === "X") return new VF.StaveNote({ keys: ["b/4"], duration: t.dur + "r" });
    const keys = [...t.inst].map((c) => DRUM_KEYS[c]).sort((a, b) => noteOrder(a) - noteOrder(b));
    const n = new VF.StaveNote({ keys, duration: t.dur, stem_direction: VF.Stem.UP });
    if (t.inst.includes("O")) n.addModifier(new VF.Annotation("o").setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
    if (t.ghost) n.addModifier(new VF.Annotation("( )").setFont("sans-serif", 9).setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0);
    if (t.flam) {
      const g = new VF.GraceNote({ keys: ["c/5"], duration: "8", slash: true, stem_direction: VF.Stem.UP });
      n.addModifier(new VF.GraceNoteGroup([g], false), 0);
    }
    if (t.unsure) n.setStyle({ fillStyle: "#c86a00", strokeStyle: "#c86a00" });
    return n;
  });
  const tuplets = [];
  for (let i = 0; i < toks.length; i++) {
    if (toks[i].triplet && toks[i + 1]?.triplet && toks[i + 2]?.triplet) { tuplets.push(new VF.Tuplet(notes.slice(i, i + 3))); i += 2; }
  }
  const voice = new VF.Voice({ num_beats: 4, beat_value: 4 }).setMode(VF.Voice.Mode.SOFT).addTickables(notes);
  const beams = VF.Beam.generateBeams(notes, { stem_direction: VF.Stem.UP, groups: [new VF.Fraction(1, 4)] });
  new VF.Formatter().joinVoices([voice]).format([voice], w - (first ? 80 : 25));
  voice.draw(ctx, stave);
  beams.forEach((b) => b.setContext(ctx).draw());
  tuplets.forEach((t) => t.setContext(ctx).draw());
}
function noteOrder(k) { const [l, o] = k.split("/"); return parseInt(o) * 7 + "cdefgab".indexOf(l); }

// Renders a transcription object into `el` (white "paper" page). Returns nothing; throws on bad data.
function renderNotation(el, data) {
  const VF = Vex.Flow;
  el.innerHTML = `<div class="nt-head"><b>${data.song}</b><span class="nt-legend">HH = x מעל הקווים · סנר = קו אמצעי · בס = למטה</span></div>${data.note ? `<p class="nt-note">${data.note}</p>` : ""}`;
  const width = Math.max(320, el.clientWidth - 24);
  for (const sec of data.sections) {
    const h = document.createElement("div");
    h.className = "nt-sec";
    h.innerHTML = `<span class="nt-label">${sec.label}</span>${sec.repeat ? `<span class="nt-rep">${sec.repeat}</span>` : ""}`;
    el.appendChild(h);
    if (sec.text) { const p = document.createElement("p"); p.className = "nt-text"; p.textContent = sec.text; el.appendChild(p); }
    if (!sec.bars?.length) continue;
    const barW = Math.min(360, Math.max(250, width / 2 - 10));
    const perLine = Math.max(1, Math.floor((width - 80) / barW));
    const lines = Math.ceil(sec.bars.length / perLine);
    const box = document.createElement("div");
    el.appendChild(box);
    const renderer = new VF.Renderer(box, VF.Renderer.Backends.SVG);
    renderer.resize(width, lines * 130 + 10);
    const ctx = renderer.getContext();
    sec.bars.forEach((bar, i) => {
      const line = Math.floor(i / perLine), col = i % perLine;
      const first = col === 0;
      const x = first ? 10 : 10 + (barW + 60) + (col - 1) * barW;
      drawBar(VF, ctx, x, line * 130 + 10, first ? barW + 60 : barW, bar, first);
    });
  }
}

function notationFor(songTitle) {
  return NOTATION_INDEX[String(songTitle || "").trim().toLowerCase()] || null;
}
