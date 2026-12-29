// Page-faithful renderer: used when a transcription has `rows` (bars per printed line of the source page).
// Same bar text as notation.js, plus:
//   D long crash (circled x), E long ride (circled x), N tambourine (diamond), U / L note above / below a one-line staff
//   flags: s staccato, l tie to the next note   "|" = break the beam   "%4" = repeat bar with a count   ">>" first = diminuendo
const EXACT_KEYS = { ...DRUM_KEYS, D: "a/5/cx", E: "f/5/cx", N: "f/5/d1", U: "c/5", L: "a/4" };
const EXACT_REST = { up: { 1: "d/5", 2: "d/5", 4: "d/5", 8: "d/5" }, down: { 1: "g/4", 2: "e/4", 4: "e/4", 8: "e/4" } };

function exactVoice(VF, text, dir, two, beats) {
  const notes = [], beams = [], ties = []; let run = [], pos = 0, lastBeat = -1;
  const words = text.trim().split(/\s+/), explicit = words.includes("|");
  const flush = () => { if (run.length > 1) { const q = new VF.Beam(run); q.render_options.flat_beams = !(explicit && run.length === 2); beams.push(q); } run = []; };
  words.forEach((w) => {
    if (w === "|") return flush();
    const m = w.match(/^([A-Z]+)(\d+)(d?)([gfavsl]*)$/);
    if (!m) throw new Error("לא הבנתי את הסימון " + w);
    const [, inst, d, dot, fl] = m, dur = d + (dot ? "d" : ""), len = (4 / +d) * (dot ? 1.5 : 1), nd = fl.includes("v") ? -1 : dir;
    const beat = Math.floor(pos + 1e-6);
    if (!explicit && beat !== lastBeat) flush();
    lastBeat = beat; pos += len;
    if (inst === "X") {
      flush();
      const full = !two && d === "1";
      const key = full ? "d/5" : beats === "one" ? "c/4" : EXACT_REST[dir > 0 ? "up" : "down"][d];
      const r = new VF.StaveNote({ keys: [key], duration: dur + "r", align_center: full });
      if (dot) VF.Dot.buildAndAttach([r], { all: true });
      notes.push(r); return;
    }
    const keys = [...new Set([...inst].map((c) => EXACT_KEYS[c]))].sort((a, b) => keyOrder(a) - keyOrder(b));
    const n = new VF.StaveNote({ keys, duration: dur, stem_direction: nd });
    n.__inst = inst; n.__flam = fl.includes("f"); n.__ghost = fl.includes("g");
    if (dot) VF.Dot.buildAndAttach([n], { all: true });
    n.__mark = fl.includes("a") ? ">" : fl.includes("s") ? "." : "";   // drawn after the beams, always clear of them
    if (n.__ghost) { n.addModifier(new VF.Parenthesis(VF.ModifierPosition.LEFT), 0); n.addModifier(new VF.Parenthesis(VF.ModifierPosition.RIGHT), 0); }
    if (n.__flam) n.addModifier(new VF.GraceNoteGroup([new VF.GraceNote({ keys: ["c/5"], duration: "8", slash: false, stem_direction: 1 })], false), 0);
    if (fl.includes("l")) ties.push(notes.length);
    notes.push(n);
    if (+d >= 8) run.push(n); else flush();
  });
  flush();
  return { notes, beams, ties };
}

function renderExact(el, data) {
  const VF = Vex.Flow;
  const e2 = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  el.innerHTML = `<div class="nt-top"><h2>${e2(data.title)}</h2>${data.artist ? `<div class="nt-artist">${e2(data.artist)}</div>` : ""}${data.tempo ? `<div class="nt-tempo">♩ = ${e2(data.tempo)}</div>` : ""}</div>`
    + (data.note ? `<p class="nt-note">${e2(data.note)}</p>` : "");
  const one = data.staff === "one", bars = [];
  data.sections.forEach((sec) => sec.bars.forEach((t, i) => bars.push({ text: t, no: bars.length + 1, label: i ? "" : sec.label || "" })));
  const one0 = data.staff === "one", width = Math.max(one0 ? 720 : 330, Math.min(980, window.innerWidth - 70));  // a one-staff bar holds up to 21 notes: draw it wider and scale down
  const weight = (b) => (/^(%|X1$)/.test(b.text) ? 1 : one ? 4 : (b.text.match(/16/g) || []).length > 7 ? 3.4 : 2.2);
  const cap = width >= 760 ? 99 : width >= 520 ? 6.6 : 4.3;   // narrow screens split a printed line
  const lines = []; let k = 0;
  data.rows.forEach((n) => {
    let cur = [], sum = 0;
    bars.slice(k, k + n).forEach((b) => { if (cur.length && sum + weight(b) > cap) { lines.push(cur); cur = []; sum = 0; } cur.push(b); sum += weight(b); });
    lines.push(cur); k += n;
  });
  const lineH = one ? 158 : 174, lead = one ? 0 : 44, name = one ? (width < 520 ? 0 : 118) : 0;
  const box = document.createElement("div"); box.className = "nt-svg"; el.appendChild(box);
  const renderer = new VF.Renderer(box, VF.Renderer.Backends.SVG); renderer.resize(width, lines.length * lineH + 10);
  const ctx = renderer.getContext(); el._geom = { width, bars: [], box };
  const dbl = new Set(data.doubleBars || []), T = VF.Barline.type, hide = [0, 1, 2, 3, 4].map((i) => ({ visible: i === 2 }));
  const text = (s, x, y, size, st) => { ctx.save(); ctx.setFont("Times New Roman, serif", size, "normal", st || "normal"); ctx.fillText(s, x, y); ctx.restore(); };
  lines.forEach((ln, li) => {
    const y = li * lineH + 52, extra = ln.map((b) => (one && data.meters[b.no] && data.meters[b.no] !== data.meters[b.no - 1] ? 40 : 0));
    const courtesy = one && data.meters[ln.at(-1).no + 1] && data.meters[ln.at(-1).no + 1] !== data.meters[ln.at(-1).no] ? 36 : 0;
    const x0 = 6 + name, unit = (width - 12 - name - lead - courtesy) / ln.reduce((s, b) => s + weight(b), 0);
    let x = x0;
    ln.forEach((b, ci) => {
      const w = unit * weight(b) + (ci ? 0 : lead), st = new VF.Stave(x, y, w);
      if (one) st.setConfigForLines(hide);
      if (!ci) { st.addClef("percussion"); st.setBegBarType(T.NONE); }
      if (one ? extra[ci] : b.no === 1) st.addTimeSignature(one ? data.meters[b.no] : "4/4");
      if (b.no === bars.length) st.setEndBarType(T.END); else if (dbl.has(b.no)) st.setEndBarType(T.DOUBLE);
      st.setContext(ctx).draw();
      const top = st.getYForLine(0), bottom = st.getYForLine(4);
      if (!ci && b.no > 1) text(String(b.no), one ? x - 14 : x, top - (one ? 26 : 12), one ? 21 : 16, "italic");
      if (one && !ci) {
        new VF.StaveConnector(st, st).setType(VF.StaveConnector.type.BRACKET).setContext(ctx).draw();
        if (name) text(b.no === 1 ? data.instrument[0] : data.instrument[1], b.no === 1 ? 8 : 52, st.getYForLine(2) + 5, 16);
      }
      if (b.label) {
        ctx.save(); ctx.setFont("Georgia, serif", 14); const tw = ctx.measureText(b.label).width;
        ctx.beginPath(); ctx.rect(x, top - 84, tw + 10, 19); ctx.stroke(); ctx.fillText(b.label, x + 5, top - 69); ctx.restore();
      }
      const rem = (data.remarks || {})[b.no];
      if (rem) {
        ctx.save(); ctx.setFont("Georgia, serif", 13, "normal", "italic"); const tw = ctx.measureText(rem.replace(/^>/, "")).width; ctx.restore();
        text(rem.replace(/^>/, ""), rem[0] === ">" ? x + w - tw - 8 : x + 84, rem[0] === ">" ? top - 14 : top - 69, 15, "italic");
      }
      let built = [], body = b.text, dim = false;
      if (body.startsWith(">>")) { dim = true; body = body.slice(2); }
      if (body[0] === "%") {
        const r = new VF.RepeatNote("1", { duration: "w", align_center: true });
        built = [{ notes: [r], beams: [], ties: [] }];
      } else {
        const parts = body.split(";");
        built = parts.map((p, i) => exactVoice(VF, p, i ? -1 : 1, parts.length > 1, one ? "one" : ""));
      }
      const voices = built.map((v) => new VF.Voice({ num_beats: 4, beat_value: 4 }).setMode(VF.Voice.Mode.SOFT).addTickables(v.notes));
      new VF.Formatter().joinVoices(voices).formatToStave(voices, st);
      voices.forEach((v) => v.draw(ctx, st));
      built.forEach((v) => {
        v.beams.forEach((q) => q.setContext(ctx).draw());
        v.ties.forEach((i) => new VF.StaveTie({ first_note: v.notes[i], last_note: v.notes[i + 1], first_indices: [0], last_indices: [0] }).setDirection(-1).setContext(ctx).draw());
      });
      if (body.length > 1 && body[0] === "%") text(body.slice(1), x + w / 2 - 4, top - 10, 17);
      if (dim) {
        const a = st.getNoteStartX() + 14, z = x + w - 6, m = bottom + 36;
        ctx.beginPath(); ctx.moveTo(a, m - 6); ctx.lineTo(z, m); ctx.lineTo(a, m + 6); ctx.stroke();
      }
      built.forEach(({ notes }) => notes.forEach((n) => {
        if (!n.__mark) return;
        const cx = n.getAbsoluteX() + n.getGlyphWidth() / 2, ext = n.getStemExtents(), my = Math.min(top - 4, ext.topY, ext.baseY, ...n.getYs().map((v) => v - 6)) - 8;
        ctx.beginPath();
        if (n.__mark === ">") { ctx.moveTo(cx - 6, my - 4); ctx.lineTo(cx + 6, my); ctx.lineTo(cx - 6, my + 4); ctx.stroke(); }
        else { ctx.arc(cx, my, 1.7, 0, Math.PI * 2, false); ctx.fill(); }
      }));
      const hits = [];
      built.forEach(({ notes }) => notes.forEach((n) => {
        if (!n.__inst) return;
        const nx = n.getAbsoluteX() + n.getGlyphWidth() / 2, near = hits.find((h) => Math.abs(h.x - nx) < 6), it = { inst: n.__inst, flam: n.__flam, ghost: n.__ghost };
        if (near) near.items.push(it); else hits.push({ x: nx, items: [it] });
      }));
      hits.sort((p, q) => p.x - q.x);
      el._geom.bars.push({ x, y, w, hits, start: st.getNoteStartX(), end: st.getNoteEndX(), top, bottom });
      x += w;
    });
    if (courtesy) { const c = new VF.Stave(x, y, courtesy); c.setConfigForLines(hide); c.setBegBarType(T.NONE).setEndBarType(T.NONE); c.addTimeSignature(data.meters[ln.at(-1).no + 1], 4); c.setContext(ctx).draw(); }
  });
  const svg = box.querySelector("svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${lines.length * lineH + 10}`);
  ["width", "height", "style"].forEach((a) => svg.removeAttribute(a));
  box.removeAttribute("style");  // VexFlow fixes the box width too
  svg.style.width = "100%"; svg.style.height = "auto"; svg.style.maxWidth = width + "px";
  if (data.key) { const p = document.createElement("div"); p.className = "nt-key"; p.textContent = data.key; el.appendChild(p); }
}
