// Page-faithful renderer: used when a transcription has `rows` (bars per printed line of the source page).
// Same bar text as notation.js, plus:
//   D long crash (circled x), E long ride (circled x), N tambourine (diamond), U / L note above / below a one-line staff
//   O open hi-hat (o above)
//   flags: s staccato, l tie to the next note (h = from the highest head of the chord, j = drawn below), t triplet, w two small notes before, u fermata, r / rr / rrr tremolo strokes
//   G cross-stick, Y claps, J diamond on the hi-hat line, V diamond on the ride line; flag m = small head
//   bars: "%%" = the last two bars again, "*14 Play 14 More" = one printed box played 14 times
//   data: play [[from,to],...] = printed boxes in playing order (D.S., endings, coda); voltas [{from,to,text}]; segno / coda / codaEnd [bar]; above {bar: text}
//   data: repeats [{from,to,times,text}] = printed repeat signs, el._geom.order = the bars as they are played; hairpins [{a:[bar,beat],z:[bar,beat],t:"<"|">"}];
//         below {bar: text}; plainLabels = section names without a frame; centerRests   "|" = break the beam   "%4" = repeat bar with a count   ">>" first = diminuendo
const EXACT_KEYS = { ...DRUM_KEYS, D: "a/5/cx", E: "f/5/cx", N: "f/5/d1", U: "c/5", L: "a/4", G: "c/5/d1", Y: "c/5/d2", J: "g/5/d1", V: "f/5/d1" };
const EXACT_REST = { up: { 1: "d/5", 2: "d/5", 4: "d/5", 8: "d/5" }, down: { 1: "g/4", 2: "e/4", 4: "e/4", 8: "e/4" } };

function exactVoice(VF, text, dir, two, beats, center, slash) {
  const notes = [], beams = [], ties = [], trip = []; let run = [], pos = 0, lastBeat = -1;
  const words = text.trim().split(/\s+/), explicit = words.includes("|");
  const flush = () => { if (run.length > 1) { const q = new VF.Beam(run); q.render_options.flat_beams = !(explicit && run.length === 2 && !center); beams.push(q); } run = []; };
  words.forEach((w) => {
    if (w === "|") return flush();
    const m = w.match(/^([A-Z]+)(\d+)(d?)([gfavslhjtwurm]*)$/);
    if (!m) throw new Error("לא הבנתי את הסימון " + w);
    const [, inst, d, dot, fl] = m, dur = d + (dot ? "d" : ""), len = (4 / +d) * (dot ? 1.5 : 1) * (fl.includes("t") ? 2 / 3 : 1), nd = fl.includes("v") ? -1 : dir;
    const beat = Math.floor(pos + 1e-6);
    if (!explicit && beat !== lastBeat) flush();
    lastBeat = beat; pos += len;
    if (inst === "X") {
      if (!(fl.includes("t") && d === "8" && run.length)) flush();   // a rest inside a triplet stays under the beam
      const full = !two && d === "1";
      const key = full ? "d/5" : beats === "one" ? "c/4" : center && !two ? "b/4" : EXACT_REST[dir > 0 ? "up" : "down"][d];
      const r = new VF.StaveNote({ keys: [key], duration: dur + "r", align_center: full });
      if (dot) VF.Dot.buildAndAttach([r], { all: true });
      if (fl.includes("t")) trip.push(r);
      notes.push(r); return;
    }
    const keys = [...new Set([...inst].map((c) => EXACT_KEYS[c]))].sort((a, b) => keyOrder(a) - keyOrder(b));
    const n = new VF.StaveNote({ keys, duration: dur, stem_direction: nd, ...(fl.includes("m") ? { glyph_font_scale: 27 } : {}) });
    n.__inst = inst; n.__flam = fl.includes("f"); n.__ghost = fl.includes("g");
    if (dot) VF.Dot.buildAndAttach([n], { all: true });
    n.__mark = fl.includes("a") ? ">" : fl.includes("s") ? "." : "";   // drawn after the beams, always clear of them
    if (n.__ghost) { n.addModifier(new VF.Parenthesis(VF.ModifierPosition.LEFT), 0); n.addModifier(new VF.Parenthesis(VF.ModifierPosition.RIGHT), 0); }
    if (n.__flam) n.addModifier(new VF.GraceNoteGroup([new VF.GraceNote({ keys: [inst.includes("T") && !inst.includes("S") ? "e/5" : "c/5"], duration: "8", slash: !!slash, stem_direction: 1 })], false), 0);
    if (fl.includes("w")) n.addModifier(new VF.GraceNoteGroup([0, 1].map(() => new VF.GraceNote({ keys: ["c/5"], duration: "16", slash: true, stem_direction: 1 })), false).beamNotes(), 0);
    n.__open = inst.includes("O"); n.__fermata = fl.includes("u"); n.__trem = (fl.match(/r/g) || []).length;
    if (/[lhj]/.test(fl)) { n.__tie = fl.includes("h") ? "h" : fl.includes("j") ? "j" : "l"; ties.push(notes.length); }
    if (fl.includes("t")) trip.push(n);
    notes.push(n);
    if (+d >= 8) run.push(n); else flush();
  });
  flush();
  const tuplets = [];
  for (let i = 0; i + 2 < trip.length; i += 3) { const g = trip.slice(i, i + 3); tuplets.push(new VF.Tuplet(g, { bracketed: g.some((q) => q.isRest()) && !(g[0].beam && g[0].beam === g[2].beam) || g[0].getDuration() === "4" })); }
  return { notes, beams, ties, tuplets };
}

// tremolo strokes on the stem (above the head when there is no stem)
function exactTremolo(ctx, n) {
  const top = Math.min(...n.getYs()), low = Math.max(...n.getYs()), k = n.__trem;
  let x, y;
  if (n.hasStem()) {
    const tip = Math.min(n.getStemExtents().topY, top), beams = n.getBeam?.() || n.beam ? Math.max(1, Math.log2(+n.getDuration() / 4)) * 7 : /^(8|16)$/.test(n.getDuration()) ? 10 : 0;
    x = n.getStemX(); y = (tip + beams + top - 5) / 2;
  } else { x = n.getAbsoluteX() + n.getGlyphWidth() / 2; y = low - 18; }
  for (let i = 0; i < k; i++) {
    const c = y + (i - (k - 1) / 2) * 5;
    ctx.beginPath(); ctx.moveTo(x - 5, c + 3); ctx.lineTo(x + 5, c); ctx.lineTo(x + 5, c - 2.6); ctx.lineTo(x - 5, c + .4); ctx.closePath(); ctx.fill();
  }
}

function renderExact(el, data) {
  const VF = Vex.Flow;
  const e2 = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  el.innerHTML = `<div class="nt-top"><h2>${e2(data.title)}</h2>${data.artist ? `<div class="nt-artist">${e2(data.artist)}</div>` : ""}${data.tempo ? `<div class="nt-tempo">♩ = ${e2(data.tempo)}</div>` : ""}</div>`
    + (data.note ? `<p class="nt-note">${e2(data.note)}</p>` : "");
  const one = data.staff === "one", bars = [];
  data.sections.forEach((sec) => sec.bars.forEach((t, i) => bars.push({ text: t, no: bars.length + 1, label: i ? "" : sec.label || "" })));
  const many = bars.map((b) => (b.text === "%%" ? 2 : b.text[0] === "*" ? parseInt(b.text.slice(1), 10) : 1));
  { let q = 1; bars.forEach((b, i) => { b.num = data.play ? q : b.no; q += many[i]; }); }   // the number shown: real bars, not boxes
  const one0 = data.staff === "one", width = Math.max(one0 ? 720 : 330, Math.min(980, window.innerWidth - 70));  // a one-staff bar holds up to 21 notes: draw it wider and scale down
  const weight = (b) => (b.text[0] === "*" && width < 760 ? 1.9 : /^(%%|\*)/.test(b.text) ? 1.5 : /^(%|X1$)/.test(b.text) ? 1 : one ? 4 : data.play && width < 760 && /\dt/.test(b.text) ? 3.4 : data.play && width < 760 && b.text.trim().split(/\s+/).length > 7 && !/16/.test(b.text) ? 2.6 : (b.text.match(/16/g) || []).length > 7 || (data.graceSlash && b.text.trim().split(/\s+/).length + (b.text.match(/f\b/g) || []).length > 14) ? 3.4 : 2.2);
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
  const reps = data.repeats || [], repFrom = new Set(reps.filter((r) => !r.noStart).map((r) => r.from)), repTo = new Map(reps.map((r) => [r.to, r])), spots = [];
  let tieFrom = null;   // a tie that continues into the next bar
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
      if (repFrom.has(b.no)) st.setBegBarType(T.REPEAT_BEGIN);
      if (repTo.has(b.no) && !repTo.get(b.no).noEnd) st.setEndBarType(T.REPEAT_END); else if (b.no === bars.length) st.setEndBarType(T.END); else if (dbl.has(b.no)) st.setEndBarType(T.DOUBLE);
      st.setContext(ctx).draw();
      const top = st.getYForLine(0), bottom = st.getYForLine(4);
      if (!ci && b.no > 1) text(String(b.num), one ? x - 14 : x, top - (one || data.plainLabels ? 26 : 12), one ? 21 : 16, "italic");
      if (one && !ci) {
        new VF.StaveConnector(st, st).setType(VF.StaveConnector.type.BRACKET).setContext(ctx).draw();
        if (name) text(b.no === 1 ? data.instrument[0] : data.instrument[1], b.no === 1 ? 8 : 52, st.getYForLine(2) + 5, 16);
      }
      const signed = ["segno", "coda"].some((q) => (data[q] || []).includes(b.no)) ? 24 : 0; let labEnd = 0;   // the sign stands left of the section name
      if (b.label) {
        ctx.save(); ctx.setFont("Georgia, serif", 14); const tw = ctx.measureText(b.label).width;
        if (!data.plainLabels) { ctx.beginPath(); ctx.rect(x, top - 84, tw + 10, 19); ctx.stroke(); }
        ctx.fillText(b.label, x + 5 + signed, top - 69); ctx.restore(); labEnd = x + 5 + signed + tw * 1.34 + 10;
      }
      const rem = (data.remarks || {})[b.no];
      if (rem) {
        ctx.save(); ctx.setFont("Georgia, serif", 13, "normal", "italic"); const tw = ctx.measureText(rem.replace(/^>/, "")).width; ctx.restore();
        text(rem.replace(/^>/, ""), rem[0] === ">" ? x + w - tw - 8 : (data.play ? Math.max(x + 84, labEnd) : x + 84), rem[0] === ">" ? top - 14 : top - 69, 15, "italic");
      }
      const times = repTo.get(b.no)?.text;
      if (times) { ctx.save(); ctx.setFont("Times New Roman, serif", 16); const tw = ctx.measureText(times).width; ctx.restore(); text(times, tw > 24 ? x + w - tw - 2 : x + w - 24, top - 66, 16); }
      const low = (data.below || {})[b.no];
      if (low) { ctx.save(); ctx.setFont("Times New Roman, serif", 15); const tw = ctx.measureText(low).width; ctx.restore(); text(low.replace(/^</, ""), low[0] === "<" ? x + 4 : x + w - tw - 4, bottom + 44, 15); }
      if ((data.above || {})[b.no]) text(data.above[b.no], x + (ci ? 6 : lead + 4), top - 38, 14);
      const sign = (list, glyph, right) => { if ((data[list] || []).includes(b.no)) VF.Glyph.renderGlyph(ctx, right ? x + w - 30 : x - (ci ? 6 : -2), top - 52, 30, glyph); };
      sign("segno", "segno"); sign("coda", "coda"); sign("codaEnd", "coda", true);
      (data.voltas || []).forEach((v) => {   // endings: a line over the bars, a hook where the ending starts
        if (b.no < v.from || b.no > v.to) return;
        const vy = top - 76, a = b.no === v.from ? x + 5 : x, z = b.no === v.to ? x + w - 5 : x + w;
        ctx.beginPath(); if (b.no === v.from) ctx.moveTo(a, vy + 18); else ctx.moveTo(a, vy); ctx.lineTo(a, vy); ctx.lineTo(z, vy); if (b.no === v.to && v.close) ctx.lineTo(z, vy + 18); ctx.stroke();
        if (b.no === v.from) text(v.text, a + 5, vy + 15, 15);
      });
      let built = [], body = b.text, dim = false;
      if (body.startsWith(">>")) { dim = true; body = body.slice(2); }
      if (body[0] === "*" || body === "%%") {
        const cx = (st.getNoteStartX() + st.getNoteEndX()) / 2, m = st.getYForLine(2);
        if (body[0] === "*") {
          const s = body.replace(/^\*\d+ /, ""); ctx.save(); ctx.setFont("Arial, sans-serif", 13, "bold"); const tw = ctx.measureText(s).width;
          ctx.setFillStyle("#fff"); ctx.fillRect(cx - tw / 2 - 3, m - 8, tw + 6, 16); ctx.setFillStyle("#111"); ctx.fillText(s, cx - tw / 2, m + 5); ctx.restore();
        } else {
          ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx, bottom); ctx.stroke();
          [-5, 5].forEach((q) => { ctx.beginPath(); ctx.moveTo(cx + q - 12, m + 10); ctx.lineTo(cx + q + 8, m - 10); ctx.lineTo(cx + q + 12, m - 10); ctx.lineTo(cx + q - 8, m + 10); ctx.closePath(); ctx.fill(); });
          [[-15, -5], [15, 5]].forEach(([a, z]) => { ctx.beginPath(); ctx.arc(cx + a, m + z, 2.4, 0, Math.PI * 2, false); ctx.fill(); });
          ctx.save(); ctx.setFont("Times New Roman, serif", 20, "bold"); ctx.fillText("2", cx - 5, top - 7); ctx.restore();
        }
        built = [{ notes: [], beams: [], ties: [], tuplets: [] }];
      } else if (body[0] === "%") {
        const r = new VF.RepeatNote("1", { duration: "w", align_center: true });
        built = [{ notes: [r], beams: [], ties: [], tuplets: [] }];
      } else {
        const parts = body.split(";");
        built = parts.map((p, i) => exactVoice(VF, p, i ? -1 : 1, parts.length > 1, one ? "one" : "", data.centerRests, data.graceSlash));
      }
      const voices = built.map((v) => new VF.Voice({ num_beats: 4, beat_value: 4 }).setMode(VF.Voice.Mode.SOFT).addTickables(v.notes));
      if (built[0].notes.length) new VF.Formatter().joinVoices(voices).formatToStave(voices, st);
      if (data.centerRests) built.forEach((v) => v.notes.forEach((n) => { if (n.isRest?.() && n.getTuplet?.()) n.setKeyLine(0, 3); }));   // VexFlow moves rests of a triplet next to its notes
      if (built[0].notes.length) voices.forEach((v) => v.draw(ctx, st));
      built.forEach((v) => {
        v.beams.forEach((q) => q.setContext(ctx).draw());
        v.tuplets.forEach((q) => q.setContext(ctx).draw());
        const tie = (p, q) => {   // p or q is missing when the tie runs over the end of a printed line
          const kind = (p || q).__tie, at = (n) => [kind === "h" && n ? n.keys.length - 1 : 0];
          new VF.StaveTie({ first_note: p, last_note: q, first_indices: at(p), last_indices: at(q) }).setDirection(kind === "j" ? 1 : -1).setContext(ctx).draw();
        };
        if (tieFrom) { const same = tieFrom.li === li, q = v.notes[0]; q.__tie = q.__tie || tieFrom.n.__tie; if (same) tie(tieFrom.n, q); else { tieFrom.end(); tie(null, q); } tieFrom = null; }
        v.ties.forEach((i) => { if (v.notes[i + 1]) tie(v.notes[i], v.notes[i + 1]); else tieFrom = { n: v.notes[i], li, end: () => tie(v.notes[i], null) }; });
      });
      if (body.length > 1 && body[0] === "%" && body !== "%%") text(body.slice(1), x + w / 2 - 4, top - 10, 17);
      if (dim) {
        const a = st.getNoteStartX() + 14, z = x + w - 6, m = bottom + 36;
        ctx.beginPath(); ctx.moveTo(a, m - 6); ctx.lineTo(z, m); ctx.lineTo(a, m + 6); ctx.stroke();
      }
      built.forEach(({ notes }) => notes.forEach((n) => {
        if (n.__trem) exactTremolo(ctx, n);
        if (!n.__mark && !n.__open && !n.__fermata) return;
        const cx = n.getAbsoluteX() + n.getGlyphWidth() / 2, ext = n.hasStem() ? n.getStemExtents() : { topY: 1e4, baseY: 1e4 }, my = Math.min(top - 4, ext.topY, ext.baseY, ...n.getYs().map((v) => v - 6)) - (n.__fermata ? 26 : 8);
        ctx.beginPath();
        if (n.__open) { ctx.arc(cx, my - 1, 3.4, 0, Math.PI * 2, false); ctx.stroke(); return; }
        if (n.__fermata) { ctx.arc(cx, my, 10, Math.PI, Math.PI * 2, false); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, my - 2, 1.8, 0, Math.PI * 2, false); ctx.fill(); return; }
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
      { let q = 0; spots[b.no] = { li, at: [], end: x + w, bottom }; b.text.split(";")[0].trim().split(/\s+/).forEach((tk) => { const m = tk.match(/^[A-Z]+(\d+)(d?)([a-z]*)$/); if (!m) return; const nn = built[0].notes[spots[b.no].at.length]; spots[b.no].at.push([q, nn.getAbsoluteX() + nn.getGlyphWidth() / 2]); q += (4 / +m[1]) * (m[2] ? 1.5 : 1) * (m[3].includes("t") ? 2 / 3 : 1); }); spots[b.no].start = st.getNoteStartX(); }
      el._geom.bars.push({ x, y, w, hits, start: st.getNoteStartX(), end: st.getNoteEndX(), top, bottom });
      x += w;
    });
    if (courtesy) { const c = new VF.Stave(x, y, courtesy); c.setConfigForLines(hide); c.setBegBarType(T.NONE).setEndBarType(T.NONE); c.addTimeSignature(data.meters[ln.at(-1).no + 1], 4); c.setContext(ctx).draw(); }
  });
  (data.hairpins || []).forEach((h) => {
    const where = ([no, beat]) => { const s = spots[no]; if (!s.at.length) s.at.push([0, s.start]); const pts = [...s.at, [4, s.end - 4]]; let i = 0; while (i + 2 < pts.length && pts[i + 1][0] <= beat) i++; const [p, q] = [pts[i], pts[i + 1]]; return p[1] + (q[1] - p[1]) * Math.min(1, (beat - p[0]) / (q[0] - p[0])); };
    const segs = [];
    for (let no = h.a[0]; no <= h.z[0]; no++) { const s = spots[no], a = no === h.a[0] ? where(h.a) : s.start, z = no === h.z[0] ? where(h.z) : s.end; const l = segs.at(-1); if (l && l.li === s.li) l.z = z; else segs.push({ li: s.li, a, z, y: s.bottom + 38 }); }
    const total = segs.reduce((t, s) => t + s.z - s.a, 0); let done = 0;
    segs.forEach((s) => {   // the opening keeps growing (or closing) when a narrow screen splits the line
      const o = (d) => 6 * (h.t === "<" ? d / total : 1 - d / total), y0 = o(done), y1 = o(done += s.z - s.a);
      [-1, 1].forEach((k) => { ctx.beginPath(); ctx.moveTo(s.a, s.y + k * y0); ctx.lineTo(s.z, s.y + k * y1); ctx.stroke(); });
    });
  });
  // the bars in playing order: printed repeats are played again
  const order = [];
  for (let no = 1; no <= bars.length; no++) {
    order.push(no - 1);
    const r = repTo.get(no);
    if (r) for (let k = 1; k < r.times; k++) for (let q = r.from; q <= r.to; q++) order.push(q - 1);
  }
  if (data.play) {   // written out: the printed boxes in the order they are played, every box as many bars as it stands for
    const G = el._geom, cells = G.bars, out = [], ord = [], nums = [];
    data.play.forEach(([a, z]) => { for (let i = a - 1; i < z; i++) for (let k = 0; k < many[i]; k++) {
      const c = cells[i]; ord.push(i); nums.push(bars[i].num + k);
      out.push(many[i] === 2 && bars[i].text === "%%" ? { ...c, x: c.x + (c.w / 2) * k, w: c.w / 2, start: k ? c.x + c.w / 2 : c.start, end: k ? c.end : c.x + c.w / 2 } : c);
    } });
    Object.assign(G, { bars: out, order: ord, nums, total: many.reduce((s, n) => s + n, 0) });
  } else if (reps.length) { el._geom.order = order; el._geom.bars = order.map((i) => el._geom.bars[i]); }
  const svg = box.querySelector("svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${lines.length * lineH + 10}`);
  ["width", "height", "style"].forEach((a) => svg.removeAttribute(a));
  box.removeAttribute("style");  // VexFlow fixes the box width too
  svg.style.width = "100%"; svg.style.height = "auto"; svg.style.maxWidth = width + "px";
  if (data.key) { const p = document.createElement("div"); p.className = "nt-key"; p.textContent = data.key; el.appendChild(p); }
}
