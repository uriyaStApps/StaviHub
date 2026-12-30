// DrumStudy (StaviHub): songs with YouTube links + sheet-music files.
// Supabase schema "stavihub" (tables drum_songs, drum_files), private storage bucket "stavihub" (folder drum/).
// Google sign-in + allow-list (stavihub.allowed_users).
const SUPABASE_URL = "https://pualpwrkztjzhgpaqudm.supabase.co";
const SUPABASE_KEY = "sb_publishable_TFMMqLxLWHatd3lXYrUlTQ_aO7MvaQ9";
const BUCKET = "stavihub";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: "stavihub" },
  auth: { detectSessionInUrl: false }, // handled in consumeAuthRedirect()
});

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const STATUS = { learning: "בתרגול", known: "יודע", wishlist: "רוצה ללמוד" };
const state = { tab: "home", songs: [], files: [], q: "", fq: "", fkind: "songs", st: "", editing: null, editingFile: null };
let user = null;

function toast(msg, ms = 3500) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), ms);
}
function fail(what, error) { console.error(what, error); toast(`${what} נכשל: ${error?.message || error}`, 6000); }

// ---------- YouTube ----------
function ytId(url) {
  if (!url) return null;
  const m = String(url).trim().match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/))([\w-]{11})/);
  return m ? m[1] : null;
}
function ytStart(url) {
  const m = String(url || "").match(/[?&#](?:t|start)=(\d+h)?(\d+m)?(\d+)s?/);
  if (!m) return 0;
  return (parseInt(m[1]) || 0) * 3600 + (parseInt(m[2]) || 0) * 60 + (parseInt(m[3]) || 0);
}

// escaped text with http(s) links made clickable
function linkify(text) {
  return esc(text).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g, (u) => `<a href="${u}" target="_blank" rel="noopener" class="link-btn">${u.replace(/^https?:\/\/(www\.)?/, "").slice(0, 45)}${u.length > 55 ? "…" : ""}</a>`);
}

// ---------- data ----------
async function loadAll() {
  const [s, f] = await Promise.all([
    sb.from("drum_songs").select("*").order("title", { ascending: true }),
    sb.from("drum_files").select("*").order("created_at", { ascending: false }),
  ]);
  if (s.error) throw s.error;
  if (f.error) throw f.error;
  state.songs = s.data; state.files = f.data;
}
const songById = (id) => state.songs.find((s) => s.id === id);
const filesOf = (songId) => state.files.filter((f) => f.song_id === songId);
const isAudio = (f) => String(f.mime || "").startsWith("audio/");
const fileIcon = (f) => (notationForFile(f) ? "🎼" : String(f.mime || "").startsWith("audio/") ? "🎧" : String(f.mime || "").startsWith("image/") ? "🖼️" : "📄");

// ---------- render ----------
function render() {
  document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));
  $("view-home").hidden = state.tab !== "home";
  $("view-songs").hidden = state.tab !== "songs";
  $("view-files").hidden = state.tab !== "files";
  if (state.tab !== "home") stopMetro();
  if (state.tab === "home") renderHome(); else if (state.tab === "songs") renderSongs(); else renderFiles();
}

// tempo of each song: detected from its YouTube audio (beats/index.json), else the BPM typed in the song form
const songBpm = (s) => (state.bpms && state.bpms[ytId(s.youtube_url)]) || Number(s.bpm) || 0;
fetch("beats/index.json?v=13").then((r) => r.ok ? r.json() : {}).then((m) => { state.bpms = m; if (state.songs?.length) renderSongs(); }).catch(() => {});
$("clk-sound").innerHTML = Object.entries(CLK_SOUNDS).map(([k, v]) => `<option value="${k}"${k === clkPref.sound ? " selected" : ""}>${v}</option>`).join("");
$("clk-sound").addEventListener("change", (e) => { clkPref.sound = e.target.value; clkSave(); clkPreview(clkPref.sound); });
$("clk-try").addEventListener("click", () => clkPreview(clkPref.sound));
$("clk-meter").innerHTML = clkMeterOptions();
$("clk-meter").addEventListener("change", (e) => { clkSetMeter(e.target.value); clkPreview(clkPref.sound); });

function renderSongs() {
  const q = state.q.trim().toLowerCase();
  const list = state.songs.filter((s) => (!state.st || q || s.status === state.st)   // a search looks in all songs
    && (!q || `${s.title} ${s.artist || ""} ${s.notes || ""}`.toLowerCase().includes(q)));
  if (!list.length) {
    $("songs").innerHTML = `<div class="empty card" style="grid-column:1/-1">${state.songs.length ? "לא נמצאו שירים" : "עדיין אין שירים. לחצו על <b>+ שיר חדש</b> כדי להוסיף את הראשון 🥁"}</div>`;
    return;
  }
  $("songs").innerHTML = list.map((s) => {
    const id = ytId(s.youtube_url);
    const all = filesOf(s.id);
    const audios = all.filter(isAudio);
    const files = all.filter((f) => !isAudio(f));
    // recordings sit in the media area like the YouTube video (player loads on click)
    const audioBox = audios.map((f) => `<div class="rec" data-rec="${f.id}"><button class="rec-play" data-recplay="${f.id}" aria-label="ניגון">▶</button><span class="rec-name">🎧 ${esc(f.title.replace(/^.*–\s*/, "") || f.title)}</span></div>`).join("");
    const media = id
      ? `<button class="thumb" data-play="${s.id}" style="background-image:url('https://i.ytimg.com/vi/${id}/hqdefault.jpg')" aria-label="ניגון: ${esc(s.title)}"></button>`
      : audios.length ? `<div class="nothumb rec-only">🎧</div>` : `<div class="nothumb">🥁</div>`;
    const pf = files.find((f) => PLAYALONG_FILES.has(notationForFile(f))), bpm = songBpm(s);
    // one row per song: small picture, name, sheets, metronome, play-along; ▾ opens the rest
    return `<article class="card song" data-song="${s.id}">
      <div class="song-media">${media}</div>
      <div class="song-body">
        <h3>${esc(s.title)}</h3>${s.artist ? `<div class="artist">${esc(s.artist)}</div>` : ""}
        <div class="meta">
          <span class="pill st-${s.status}">${STATUS[s.status] || s.status}</span>
          ${bpm ? `<span class="bpm">♩ = ${Math.round(bpm)}</span>` : ""}
          ${s.youtube_url && !id ? `<a href="${esc(s.youtube_url)}" target="_blank" rel="noopener" class="link-btn">קישור</a>` : ""}
          ${id ? `<a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener" class="link-btn">יוטיוב ↗</a>` : ""}
          <span class="attach">${files.map((f) => `<button data-view="${f.id}" title="${esc(f.title)}">${fileIcon(f)} ${files.length > 1 ? esc(f.title) : "תווים"}</button>`).join("")}</span>
        </div>
      </div>
      ${id || bpm ? `<div data-mt="${s.id}"></div>` : ""}
      ${pf ? `<button class="pa-card" data-paplay="${pf.id}">🥁 נגן עם היוטיוב והתווים</button>` : ""}
      <div class="song-tools">
        <button class="icon-btn" data-more="${s.id}" aria-expanded="false" aria-label="עוד אפשרויות: ${esc(s.title)}" title="עוד">▾</button>
        <button class="icon-btn" data-edit="${s.id}" title="עריכה" aria-label="עריכה: ${esc(s.title)}">✏️</button>
      </div>
      ${audioBox || s.notes ? `<div class="song-extra">${audioBox}${s.notes ? `<p class="notes">${linkify(s.notes)}</p>` : ""}</div>` : ""}
    </article>`;
  }).join("");
  // one metronome per song
  state.mt = {};
  $("songs").querySelectorAll("[data-mt]").forEach((h) => {
    const s = songById(Number(h.dataset.mt));
    state.mt[s.id] = mtCreate(h, { youtubeId: ytId(s.youtube_url), bpm: songBpm(s), card: h.closest(".song") });
  });
}

function songOpen(card, on) {
  card.classList.toggle("open", on);
  const b = card.querySelector("[data-more]"); b.setAttribute("aria-expanded", on); b.textContent = on ? "▴" : "▾";
}

function renderFiles() {
  const q = state.fq.trim().toLowerCase();
  // songs = linked to a song; exercises = everything not linked to a song (exercises, lessons, books)
  const isSong = (f) => !!songById(f.song_id);
  const sheets = state.files.filter((f) => !isAudio(f)); // recordings live only in the song card
  $("cnt-songs").textContent = sheets.filter(isSong).length;
  $("cnt-ex").textContent = sheets.filter((f) => !isSong(f)).length;
  document.querySelectorAll("#file-kind .subtab").forEach((b) => b.classList.toggle("active", b.dataset.kind === state.fkind));
  const list = sheets.filter((f) => (state.fkind === "songs") === isSong(f))
    .filter((f) => !q || `${f.title} ${songById(f.song_id)?.title || ""}`.toLowerCase().includes(q));
  if (state.fkind === "songs") list.sort((a, b) => (songById(a.song_id).title.localeCompare(songById(b.song_id).title, "he")) || a.title.localeCompare(b.title, "he"));
  if (!list.length) {
    $("files").innerHTML = `<div class="empty card">${q ? "לא נמצאו תווים" : state.fkind === "songs" ? "אין תווים שמשויכים לשירים" : "אין תרגילים. כל קובץ שלא משויך לשיר יופיע כאן."}</div>`;
    return;
  }
  $("files").innerHTML = list.map((f) => {
    const song = songById(f.song_id);
    return `<div class="card file-row">
      <span class="ic">${fileIcon(f)}</span>
      <div class="grow">
        <div class="name" data-view="${f.id}">${esc(f.title)}</div>
        <div class="muted">${song ? `🎵 ${esc(song.title)}${song.artist ? ` · ${esc(song.artist)}` : ""}` : "תרגיל"} · ${new Date(f.created_at).toLocaleDateString("he-IL")}</div>
      </div>
      <button class="btn small" data-view="${f.id}">צפייה</button>
      <button class="icon-btn" data-fedit="${f.id}" title="עריכה">✏️</button>
    </div>`;
  }).join("");
}

function songOptions(selected) {
  return `<option value="">— בלי שיר —</option>` + state.songs.map((s) =>
    `<option value="${s.id}" ${s.id === selected ? "selected" : ""}>${esc(s.title)}${s.artist ? ` · ${esc(s.artist)}` : ""}</option>`).join("");
}

// ---------- songs: add / edit / delete ----------
function openSong(song) {
  state.editing = song || null;
  const f = $("song-form");
  f.reset();
  $("song-dlg-title").textContent = song ? "עריכת שיר" : "שיר חדש";
  if (song) for (const k of ["title", "artist", "youtube_url", "bpm", "status", "notes"]) f.elements[k].value = song[k] ?? "";
  $("song-del").hidden = !song;
  $("song-files-box").hidden = !song;
  $("song-new-hint").hidden = !!song;
  renderSongFiles();
  $("song-dlg").showModal();
}
function renderSongFiles() {
  const s = state.editing;
  if (!s) return;
  const files = filesOf(s.id);
  $("song-files").innerHTML = files.length
    ? files.map((f) => `<div class="f"><span>${fileIcon(f)} ${esc(f.title)}</span><button type="button" class="link-btn" data-unlink="${f.id}">הסרה מהשיר</button></div>`).join("")
    : `<span class="muted">אין עדיין תווים לשיר הזה</span>`;
}

$("song-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const row = {
    title: f.title.value.trim(),
    artist: f.artist.value.trim() || null,
    youtube_url: f.youtube_url.value.trim() || null,
    bpm: f.bpm.value ? parseInt(f.bpm.value, 10) : null,
    status: f.status.value,
    notes: f.notes.value.trim() || null,
  };
  if (!row.title) return;
  if (row.youtube_url && !/^https?:\/\//i.test(row.youtube_url)) row.youtube_url = "https://" + row.youtube_url;
  $("song-save").disabled = true;
  const wasNew = !state.editing;
  const res = state.editing
    ? await sb.from("drum_songs").update(row).eq("id", state.editing.id).select().single()
    : await sb.from("drum_songs").insert(row).select().single();
  $("song-save").disabled = false;
  if (res.error) return fail("שמירת השיר", res.error);
  const i = state.songs.findIndex((s) => s.id === res.data.id);
  if (i >= 0) state.songs[i] = res.data; else state.songs.push(res.data);
  state.songs.sort((a, b) => a.title.localeCompare(b.title, "he"));
  render();
  if (wasNew) { openSong(res.data); toast("השיר נשמר. אפשר לצרף לו תווים עכשיו."); }
  else { $("song-dlg").close(); toast("נשמר ✓"); }
});

$("song-del").addEventListener("click", async () => {
  const s = state.editing;
  if (!s || !confirm(`למחוק את "${s.title}"?\nקבצי התווים שלו יישארו בלשונית "תווים".`)) return;
  const { error } = await sb.from("drum_songs").delete().eq("id", s.id);
  if (error) return fail("המחיקה", error);
  state.songs = state.songs.filter((x) => x.id !== s.id);
  state.files.forEach((f) => { if (f.song_id === s.id) f.song_id = null; });
  $("song-dlg").close();
  render();
  toast("השיר נמחק");
});

$("song-file-input").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  if (!files.length || !state.editing) return;
  await uploadFiles(files, state.editing.id, "", (m) => { $("song-files").innerHTML = `<span class="muted">${esc(m)}</span>`; });
  renderSongFiles();
  render();
});

// ---------- files: upload / view / edit / delete ----------
function storageKey(file) {
  // storage keys must be ASCII: keep only the extension of the (often Hebrew) file name
  const ext = (file.name.match(/\.([a-z0-9]{1,6})$/i)?.[1] || "bin").toLowerCase();
  return `drum/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
}
const baseName = (name) => name.replace(/\.[^.]+$/, "");

async function uploadFiles(files, songId, title, progress) {
  let ok = 0;
  for (const [i, file] of files.entries()) {
    progress?.(`מעלה ${i + 1} מתוך ${files.length}: ${file.name}`);
    if (file.size > 50 * 1024 * 1024) { toast(`${file.name} גדול מ-50MB, דילגתי עליו`, 6000); continue; }
    const path = storageKey(file);
    const up = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
    if (up.error) { fail(`העלאת ${file.name}`, up.error); continue; }
    const row = {
      song_id: songId || null,
      title: (files.length === 1 && title) ? title : (title ? `${title} (${i + 1})` : baseName(file.name)),
      path, mime: file.type || null, size_bytes: file.size,
    };
    const ins = await sb.from("drum_files").insert(row).select().single();
    if (ins.error) { await sb.storage.from(BUCKET).remove([path]); fail(`שמירת ${file.name}`, ins.error); continue; }
    state.files.unshift(ins.data);
    ok++;
  }
  progress?.("");
  if (ok) toast(ok === 1 ? "הקובץ הועלה ✓" : `${ok} קבצים הועלו ✓`);
  return ok;
}

$("add-file").addEventListener("click", () => {
  $("file-form").reset();
  $("file-song").innerHTML = songOptions(null);
  $("file-progress").textContent = "";
  $("file-dlg").showModal();
});
$("file-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const files = [...f.files.files];
  if (!files.length) return;
  $("file-go").disabled = true;
  const ok = await uploadFiles(files, f.song_id.value ? Number(f.song_id.value) : null, f.title.value.trim(), (m) => ($("file-progress").textContent = m));
  $("file-go").disabled = false;
  if (ok) { $("file-dlg").close(); render(); }
});

async function viewFile(id, original = false) {
  const f = state.files.find((x) => x.id === id);
  if (!f) return;
  if (!original && notationForFile(f)) return openNotation(f);
  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 3600);
  if (error) return fail("פתיחת הקובץ", error);
  const url = data.signedUrl;
  $("view-title").textContent = f.title;
  $("view-open").href = url;
  const mime = String(f.mime || "");
  $("view-body").innerHTML = mime.startsWith("image/") ? `<img src="${esc(url)}" alt="${esc(f.title)}">`
    : mime.startsWith("audio/") ? `<audio controls autoplay src="${esc(url)}" style="width:min(600px,90%)"></audio>`
    : `<p class="pdf-msg" role="status">טוען תווים…</p>`;
  $("view-body").classList.remove("pdf");
  $("view-dlg").showModal();
  if (!mime.startsWith("image/") && !mime.startsWith("audio/")) showPdf(url, f.title);
}
// Phones do not show a PDF inside a page (Android: nothing, iPhone: first page only),
// so every page is drawn here with pdf.js, loaded only when a PDF is opened.
let pdfLib = null, pdfRun = 0;
function loadPdfLib() {
  return pdfLib ||= new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "vendor/pdfjs/pdf.min.js";
    s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdfjs/pdf.worker.min.js"; ok(pdfjsLib); };
    s.onerror = () => { pdfLib = null; s.remove(); no(new Error("pdf.js")); };
    document.head.appendChild(s);
  });
}
async function showPdf(url, title) {
  const run = ++pdfRun, box = $("view-body");
  let doc;
  try {
    const lib = await loadPdfLib();
    if (run !== pdfRun) return;
    doc = await lib.getDocument({ url, isEvalSupported: false }).promise;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      if (run !== pdfRun) break;
      const one = page.getViewport({ scale: 1 });
      const width = Math.max(1600, Math.min(2400, box.clientWidth * (window.devicePixelRatio || 1)));
      const vp = page.getViewport({ scale: width / one.width });
      const c = document.createElement("canvas");
      c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", `${title}, עמוד ${n} מתוך ${doc.numPages}`);
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      if (run !== pdfRun) break;
      if (n === 1) { box.innerHTML = ""; box.classList.add("pdf"); box.scrollTop = 0; }
      box.appendChild(c);
    }
  } catch (e) {
    if (run === pdfRun) { box.classList.remove("pdf"); box.innerHTML = `<p class="pdf-msg" role="alert">התווים לא נטענו כאן. אפשר ללחוץ על "פתיחה בחלון חדש".</p>`; }
  } finally { doc?.destroy(); }
}
$("view-dlg").addEventListener("close", () => { pdfRun++; $("view-body").innerHTML = ""; });

function openFileEdit(id) {
  const f = state.files.find((x) => x.id === id);
  if (!f) return;
  state.editingFile = f;
  $("fedit-form").elements.title.value = f.title;
  $("fedit-song").innerHTML = songOptions(f.song_id);
  $("fedit-dlg").showModal();
}
$("fedit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = state.editingFile, el = e.target.elements;
  const row = { title: el.title.value.trim(), song_id: el.song_id.value ? Number(el.song_id.value) : null };
  if (!row.title) return;
  const { error } = await sb.from("drum_files").update(row).eq("id", f.id);
  if (error) return fail("השמירה", error);
  Object.assign(f, row);
  $("fedit-dlg").close();
  render();
  toast("נשמר ✓");
});
$("fedit-del").addEventListener("click", async () => {
  const f = state.editingFile;
  if (!f || !confirm(`למחוק את "${f.title}"? הקובץ יימחק לגמרי.`)) return;
  const st = await sb.storage.from(BUCKET).remove([f.path]);
  if (st.error) return fail("מחיקת הקובץ", st.error);
  const { error } = await sb.from("drum_files").delete().eq("id", f.id);
  if (error) return fail("המחיקה", error);
  state.files = state.files.filter((x) => x.id !== f.id);
  $("fedit-dlg").close();
  render();
  toast("נמחק");
});

// first visit: create the starting song list (seed_songs.js) once, only while the table is still empty
async function seedSongs() {
  if (state.songs.length || typeof SEED_SONGS === "undefined" || !SEED_SONGS.length) return;
  const rows = SEED_SONGS.map((s) => ({ title: s.title, artist: s.artist || null, youtube_url: s.youtube_url || null, bpm: s.bpm || null, status: s.status || "learning", notes: s.notes || null }));
  const { data, error } = await sb.from("drum_songs").insert(rows).select();
  if (error) return fail("יצירת רשימת השירים", error);
  state.songs = data.sort((a, b) => a.title.localeCompare(b.title, "he"));
  toast(`נוספו ${data.length} שירים מהרשימה שלך 🥁`, 6000);
}

// ---------- import: manifest.json + files (from the "processed" folder) ----------
// Re-running is safe: songs are matched by title, files by title (existing ones are skipped).
async function importBundle(fileList) {
  const files = [...fileList];
  const mf = files.find((f) => f.name.toLowerCase() === "manifest.json");
  if (!mf) return toast("צריך לבחור גם את הקובץ manifest.json מהתיקייה", 6000);
  let man;
  try { man = JSON.parse(await mf.text()); } catch (e) { return fail("קריאת manifest.json", e); }
  const byName = new Map(files.map((f) => [f.name, f]));
  const norm = (t) => String(t || "").trim().toLowerCase();
  let addedSongs = 0, addedFiles = 0, skipped = 0, missing = [];
  const progress = (m) => ($("status").textContent = m);

  for (const [i, s] of (man.songs || []).entries()) {
    progress(`ייבוא שירים ${i + 1}/${man.songs.length}…`);
    const have = state.songs.find((x) => norm(x.title) === norm(s.title));
    const row = { title: s.title, artist: s.artist || null, youtube_url: s.youtube_url || null, bpm: s.bpm || null, status: s.status || "learning", notes: s.notes || null };
    if (have) {
      const fill = {};
      for (const k of ["artist", "youtube_url", "bpm", "notes"]) if (!have[k] && row[k]) fill[k] = row[k];
      if (Object.keys(fill).length) {
        const { data, error } = await sb.from("drum_songs").update(fill).eq("id", have.id).select().single();
        if (error) { fail(`עדכון ${s.title}`, error); continue; }
        Object.assign(have, data);
      }
      continue;
    }
    const { data, error } = await sb.from("drum_songs").insert(row).select().single();
    if (error) { fail(`הוספת ${s.title}`, error); continue; }
    state.songs.push(data); addedSongs++;
  }
  for (const [i, f] of (man.files || []).entries()) {
    progress(`העלאת תווים ${i + 1}/${man.files.length}…`);
    if (state.files.some((x) => norm(x.title) === norm(f.title))) { skipped++; continue; }
    const file = byName.get(f.file);
    if (!file) { missing.push(f.file); continue; }
    const song = f.song ? state.songs.find((x) => norm(x.title) === norm(f.song)) : null;
    addedFiles += await uploadFiles([file], song?.id || null, f.title);
  }
  state.songs.sort((a, b) => a.title.localeCompare(b.title, "he"));
  progress("");
  render();
  toast(`ייבוא הסתיים: ${addedSongs} שירים חדשים, ${addedFiles} קבצי תווים${skipped ? `, ${skipped} כבר היו` : ""}${missing.length ? `. חסרים בבחירה: ${missing.join(", ")}` : ""}`, 9000);
}
$("import-input").addEventListener("change", async (e) => {
  const list = e.target.files;
  if (list.length) await importBundle(list);
  e.target.value = "";
});

// ---------- printed notation ----------
// a sheet that was transcribed opens as printed notation; the photo stays one click away
async function openNotation(f, play = false) {
  const url = notationForFile(f);
  if (!url) return false;
  stopPlayAlong();
  $("nt-title").textContent = f.title.replace(/\s*–\s*תווים$/, "");
  $("nt-page").innerHTML = `<p>טוען…</p>`;
  $("nt-dlg").showModal();
  $("nt-orig").onclick = () => document.getElementById("nt-photo")?.scrollIntoView({ behavior: "smooth" });
  try {
    const data = await (await fetch(url + "?v=" + NOTATION_VERSION)).json();
    await new Promise((r) => requestAnimationFrame(r)); // dialog laid out -> real width
    renderNotation($("nt-page"), data);
    if (data.sync?.barTimes) {
      if (play) startPlayAlong($("nt-page"), data);
      else $("nt-page").insertAdjacentHTML("afterbegin", `<button class="pa-start" id="pa-start">▶ נגן עם יוטיוב והתווים זזים יחד</button>`);
      const st = document.getElementById("pa-start");
      if (st) st.onclick = () => { st.remove(); startPlayAlong($("nt-page"), data); };
    }
  } catch (e) { console.error(e); $("nt-page").innerHTML = `<p>שגיאה בהצגת התווים: ${esc(e.message)}</p>`; }
  // the handwritten original, below the printed version
  const { data: su } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 3600);
  if (su?.signedUrl) {
    const box = document.createElement("div");
    box.id = "nt-photo";
    box.className = "nt-photo";
    box.innerHTML = String(f.mime || "").startsWith("image/")
      ? `<h3>📷 המקור בכתב יד</h3><img src="${esc(su.signedUrl)}" alt="${esc(f.title)}">`
      : `<h3>📷 המקור</h3><a class="link-btn" href="${esc(su.signedUrl)}" target="_blank" rel="noopener">פתיחת הקובץ המקורי</a>`;
    $("nt-page").appendChild(box);
  }
  return true;
}
const NOTATION_VERSION = 13;
$("nt-dlg").addEventListener("close", () => stopPlayAlong());

// ---------- global clicks ----------
document.addEventListener("click", async (e) => {
  const t = e.target;
  const tab = t.closest(".tab");
  if (tab) { state.tab = tab.dataset.tab; return render(); }
  const sk = t.closest("#file-kind .subtab");
  if (sk) { state.fkind = sk.dataset.kind; return renderFiles(); }
  const chip = t.closest("#status-filter .chip");
  if (chip) {
    state.st = chip.dataset.st;
    document.querySelectorAll("#status-filter .chip").forEach((c) => c.classList.toggle("active", c === chip));
    return renderSongs();
  }
  if (t.closest("[data-close]")) return t.closest("dialog").close();
  if (t.closest("#add-song")) return openSong(null);
  const ed = t.closest("[data-edit]");
  if (ed) return openSong(songById(Number(ed.dataset.edit)));
  const v = t.closest("[data-view]");
  if (v) return viewFile(Number(v.dataset.view));
  const fe = t.closest("[data-fedit]");
  if (fe) return openFileEdit(Number(fe.dataset.fedit));
  const ul = t.closest("[data-unlink]");
  if (ul) {
    const f = state.files.find((x) => x.id === Number(ul.dataset.unlink));
    const { error } = await sb.from("drum_files").update({ song_id: null }).eq("id", f.id);
    if (error) return fail("ההסרה", error);
    f.song_id = null; renderSongFiles(); render();
    return toast('הקובץ הוסר מהשיר (נשאר בלשונית "תווים")');
  }
  const pp = t.closest("[data-paplay]");
  if (pp) return openNotation(state.files.find((x) => x.id === Number(pp.dataset.paplay)), true);
  const rp = t.closest("[data-recplay]");
  if (rp) {
    const f = state.files.find((x) => x.id === Number(rp.dataset.recplay));
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 3600);
    if (error) return fail("ניגון ההקלטה", error);
    rp.closest(".rec").innerHTML = `<audio controls autoplay src="${esc(data.signedUrl)}"></audio>`;
    return;
  }
  const more = t.closest("[data-more]");
  if (more) return songOpen(more.closest(".song"), !more.closest(".song").classList.contains("open"));
  const play = t.closest("[data-play]");
  if (play && !play.classList.contains("playing")) {
    const s = songById(Number(play.dataset.play));
    const id = ytId(s.youtube_url), start = ytStart(s.youtube_url);
    play.classList.add("playing"); songOpen(play.closest(".song"), true);
    ytWant(`yt-card-${s.id}`);                  // one video at a time: this one; the others stop right away (also during their ads)
    play.innerHTML = `<div id="yt-card-${s.id}"></div>`;
    const ok = await Promise.race([loadYouTubeApi().then(() => true), new Promise((r) => setTimeout(() => r(false), 8000))]);
    if (!ok) {
      play.innerHTML = `<iframe src="https://www.youtube.com/embed/${id}?autoplay=1&rel=0${start ? "&start=" + start : ""}" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
      return;
    }
    new YT.Player(`yt-card-${s.id}`, {
      videoId: id, width: "100%", height: "100%",
      playerVars: { autoplay: 1, rel: 0, playsinline: 1, start: start || 0 },
      events: { onReady: (ev) => { ytReady(ev.target, `yt-card-${s.id}`); ev.target.playVideo(); const m = state.mt?.[s.id]; if (m) mtAttachPlayer(m, ev.target); else ev.target.setVolume?.(clkPref.yt); },
                onStateChange: ytOnState },
    });
  }
});
$("song-q").addEventListener("input", (e) => { state.q = e.target.value; renderSongs(); });
$("file-q").addEventListener("input", (e) => { state.fq = e.target.value; renderFiles(); });

// ---------- sign-in ----------
const redirectTo = location.origin + location.pathname;
$("google").addEventListener("click", () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } }));
document.addEventListener("click", (e) => { if (e.target.closest("#logout")) sb.auth.signOut().then(() => location.reload()); });

async function consumeAuthRedirect() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  let err = hash.get("error_description") || query.get("error_description");
  try {
    if (hash.get("access_token") && hash.get("refresh_token")) {
      const { error } = await sb.auth.setSession({ access_token: hash.get("access_token"), refresh_token: hash.get("refresh_token") });
      if (error) err = error.message;
    } else if (query.get("code")) {
      const { error } = await sb.auth.exchangeCodeForSession(query.get("code"));
      if (error) err = error.message;
    }
  } catch (e) { err = e.message; }
  if (location.hash || location.search) history.replaceState(null, "", location.pathname);
  return err;
}

function showLogin(html) {
  $("status").textContent = "";
  $("login").hidden = false;
  $("google").hidden = !!html;
  $("noaccess").hidden = !html;
  if (html) $("noaccess").innerHTML = html;
}

// No login (Uriya, 2026-12-03): the site opens for anyone with the link; RLS allows anon on drum_* only.
async function start() {
  if (location.hash || location.search) history.replaceState(null, "", location.pathname); // leftovers of old Google redirects
  try {
    await loadAll();
    await seedSongs();
    await loadSaved();
    $("status").textContent = "";
    document.querySelector(".tabs").hidden = false;
    render();
    sb.from("usage_logs").insert({ visitor_name: null, action: "drum_view" }).then(() => {});
  } catch (err) {
    console.error(err);
    $("status").textContent = `שגיאה בטעינת הנתונים: ${[err?.code, err?.message, err?.hint].filter(Boolean).join(" · ") || err}`;
  }
}
start();
