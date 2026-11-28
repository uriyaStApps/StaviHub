// TripAtlas (StaviHub): trip-planning documents (made from PDFs) shown as a rich page + live map.
// Supabase schema "stavihub", table trip_trips (slug, title, data jsonb). Google sign-in + allow-list.
//
// Trip JSON ("data" column / imported .json):
// { slug, title, subtitle, country: "it", countryName, when, start?, end?, summary, cover, coverCredit, accent,
//   stats: [{ value, label }],
//   places: { id: { name, short?, lat, lng, kind: base|airport|hike|sight|town|ferry, img?, off? } },
//   routes: [{ from, to, via?: [ids], kind: main|daytrip|flight, label?, day? }],
//   legend: [{ kind, label }],
//   sections: [{ id, title, icon, blocks: [...] }] }
// Block types: p, h, note, callout{tone}, list{items, ordered}, table{head, rows, total, collapsible},
//   drives{rows:[{from,to,km,time}]}, costbars{rows:[{label,min,max}], unit}, hero-number{value,label},
//   matrix{cols, rows:[{label,cells,best}]}, months{items:[{label,tone,text}]}, tiles{items:[{icon,big,label,text}]},
//   cards{items:[{place,title,meta,badges,text,points,options,note}]}, days{items:[{title,text,places,drive,sleep}]},
//   sources{items:[[title,url]]}
// Inline text: **bold**, [text](url), [[placeId]] (clickable place chip).
const SUPABASE_URL = "https://pualpwrkztjzhgpaqudm.supabase.co";
const SUPABASE_KEY = "sb_publishable_TFMMqLxLWHatd3lXYrUlTQ_aO7MvaQ9";
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: "stavihub" },
  auth: { detectSessionInUrl: false },
});

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DAY_COLORS = ["#ff9a4d", "#4fa3ff", "#5fd39a", "#ff6f91", "#b48cff", "#ffd166", "#3fd0d4", "#ff7b54", "#a3d65c", "#f28fd0", "#8fa8ff", "#ffb347"];
const dayColor = (i) => DAY_COLORS[i % DAY_COLORS.length];
const KIND = {
  base: { e: "🏠", get label() { return tr("k_base"); } }, airport: { e: "✈️", get label() { return tr("k_airport"); } }, hike: { e: "🥾", get label() { return tr("k_hike"); } },
  sight: { e: "📍", get label() { return tr("k_sight"); } }, town: { e: "🏘️", get label() { return tr("k_town"); } }, ferry: { e: "⛴️", get label() { return tr("k_ferry"); } },
};
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && new URLSearchParams(location.search).has("local");
let user = null;

// ---------- language (he / en) ----------
let lang = store0("ta-lang", "he");
function store0(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
const UI = {
  he: {
    k_base: "בסיס / לינה", k_airport: "שדה תעופה", k_hike: "מסלול", k_sight: "אתר", k_town: "עיירה", k_ferry: "מעבורת",
    notFound: "הטיול לא נמצא.", emptyPast: "עדיין אין כאן טיולים שהיו 📸", emptyPlanned: "עדיין אין כאן טיולים מתוכננים ✈️",
    goPast: "ליומן הטיול ←", goPlanned: "לתוכנית המלאה ←", sat: "🛰 לוויין", mapBtn: "🗺 מפה", offRoute: " · לא במסלול",
    nav: "🧭 ניווט", lgBase: "בסיס", lgHike: "מסלול", best: "הכי מומלץ", ok: "אפשרי", bad: "פחות מתאים", hrs: "שע'", km: 'ק"מ',
    lowEst: "הערכה נמוכה", rangeEst: "טווח עד ההערכה הגבוהה", recommended: "מומלץ", showOnMap: "הצג במפה", onMap: "🗺 במפה",
    waypoints: "נקודות בדרך", day: "יום", sources: "מקורות", loadingPhotos: "טוען תמונות…", allTrips: "→ כל הטיולים",
    creditsPast: "📷 התמונות שלנו · מפה: Esri, OpenStreetMap · מסלולים: OSRM",
    creditsWiki: '📷 התמונות מ-<a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a> (CC BY-SA) · מפה: Esri, OpenStreetMap · מסלולים: OSRM',
    uploading: "מעלה תמונות…", saved: (a, b, f) => `✓ נשמרו ${a} טיולים ו-${b} תמונות${f ? ` · ${f} נכשלו` : ""}`,
    loginFail: "הכניסה נכשלה: ", notAllowed: (e) => `מחובר בתור <b dir="ltr">${e}</b>, אבל הכתובת הזו לא ברשימת המורשים.<br><button class="link-btn" id="logout">התחברות עם חשבון אחר</button>`,
    logout: "התנתקות", noTable: "טבלת הטיולים עוד לא קיימת: צריך להריץ את tripAtlas/supabase_trips.sql ב-Supabase.", loadErr: "שגיאה בטעינת הנתונים: ",
    arrow: "←", prev: "›", next: "‹",
    // static page text (data-i18n)
    upload: "⬆ העלאת טיולים", loading: "טוען…", loginLead: "תכנון טיולים בעולם: מסלול, מפה חיה והסברים.", google: "התחברות עם Google",
    heroTitle: "לאן נוסעים?", heroLead: "כל טיול: מפה חיה, מסלולים, עלויות, מתי כדאי לנסוע וכל מה שצריך לבדוק.",
    tabPlanned: "🧭 טיולים מתוכננים", tabPast: "📸 טיולים שהיו", wholeTrip: "⤢ כל הטיול", resize: "גרירה משנה את גודל המפה",
    langBtn: "English",
  },
  en: {
    k_base: "Base / stay", k_airport: "Airport", k_hike: "Hike", k_sight: "Sight", k_town: "Town", k_ferry: "Ferry",
    notFound: "Trip not found.", emptyPast: "No past trips here yet 📸", emptyPlanned: "No planned trips here yet ✈️",
    goPast: "Open the trip journal →", goPlanned: "Open the full plan →", sat: "🛰 Satellite", mapBtn: "🗺 Map", offRoute: " · not on the route",
    nav: "🧭 Directions", lgBase: "Base", lgHike: "Hike", best: "Best", ok: "Possible", bad: "Less suitable", hrs: "h", km: "km",
    lowEst: "Low estimate", rangeEst: "Range up to the high estimate", recommended: "Recommended", showOnMap: "Show on map", onMap: "🗺 On map",
    waypoints: "Points along the way", day: "Day", sources: "sources", loadingPhotos: "Loading photos…", allTrips: "← All trips",
    creditsPast: "📷 Our photos · Map: Esri, OpenStreetMap · Routes: OSRM",
    creditsWiki: '📷 Photos from <a href="https://commons.wikimedia.org" target="_blank" rel="noopener">Wikimedia Commons</a> (CC BY-SA) · Map: Esri, OpenStreetMap · Routes: OSRM',
    uploading: "Uploading photos…", saved: (a, b, f) => `✓ Saved ${a} trips and ${b} photos${f ? ` · ${f} failed` : ""}`,
    loginFail: "Sign-in failed: ", notAllowed: (e) => `Signed in as <b>${e}</b>, but this address is not on the allowed list.<br><button class="link-btn" id="logout">Sign in with another account</button>`,
    logout: "Sign out", noTable: "The trips table does not exist yet: run tripAtlas/supabase_trips.sql in Supabase.", loadErr: "Error loading data: ",
    arrow: "→", prev: "‹", next: "›",
    upload: "⬆ Upload trips", loading: "Loading…", loginLead: "Trip planning around the world: routes, a live map and notes.", google: "Sign in with Google",
    heroTitle: "Where to next?", heroLead: "Every trip: a live map, routes, costs, when to go and everything to check.",
    tabPlanned: "🧭 Planned trips", tabPast: "📸 Past trips", wholeTrip: "⤢ Whole trip", resize: "Drag to resize the map",
    langBtn: "עברית",
  },
};
const tr = (k) => UI[lang][k] ?? UI.he[k] ?? k;
// the trip as shown in the current language (English text lives in data.en, same structure)
const view = (t) => (lang === "en" && t && t.en ? { ...t.en, slug: t.slug, status: t.status, en: t.en } : t);
function applyLang() {
  const root = document.documentElement;
  root.lang = lang; root.dir = lang === "en" ? "ltr" : "rtl";
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = tr(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => { el.title = tr(el.dataset.i18nTitle); });
  document.querySelector(".lb-prev").textContent = tr("prev"); document.querySelector(".lb-next").textContent = tr("next");
  $("map-layer").textContent = typeof baseName !== "undefined" && baseName === "sat" ? tr("mapBtn") : tr("sat");
}
document.addEventListener("click", (e) => {
  if (!e.target.closest("#lang-btn")) return;
  lang = lang === "he" ? "en" : "he";
  try { localStorage.setItem("ta-lang", JSON.stringify(lang)); } catch {}
  applyLang();
  if (trips.length) route();
});
let trips = [];
let trip = null; // currently shown

function toast(msg, ms = 3500) {
  const t = $("toast"); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), ms);
}
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const nf = (n) => Math.round(n).toLocaleString("he-IL");

// ---------- inline text ----------
function placeChip(id) {
  const p = trip?.places?.[id];
  if (!p) return esc(id);
  const thumb = p.img ? `<img src="${esc(p.thumb || p.img)}" alt="" loading="lazy">` : `<span class="pc-e">${KIND[p.kind]?.e || "📍"}</span>`;
  return `<button type="button" class="pchip" data-place="${esc(id)}">${thumb}<span>${esc(p.short || p.name)}</span></button>`;
}
function md(text) {
  let s = esc(text);
  s = s.replace(/\[\[([\w-]+)\]\]/g, (_, id) => placeChip(id));
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, t, u) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`);
  s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
  return s;
}
const paras = (text) => String(text || "").split("\n").filter(Boolean).map((t) => `<p>${md(t)}</p>`).join("");

// ---------- flags ----------
function flagCode(t) {
  let code = (t.country || "").toLowerCase();
  if (!code && t.flag) code = [...t.flag].map((c) => c.codePointAt(0) - 0x1f1e6).filter((n) => n >= 0 && n < 26).map((n) => String.fromCharCode(97 + n)).join("");
  return /^[a-z]{2}$/.test(code) ? code : "";
}
const flagImg = (t, cls = "flag-img") => (flagCode(t) ? `<img class="${cls}" src="https://flagcdn.com/w160/${flagCode(t)}.png" alt="">` : "🌍");

// ---------- data ----------
async function loadTrips() {
  if (LOCAL) {
    const get = (u) => fetch(u, { cache: "no-store" }).then((r) => r.json()).catch(() => null);
    const [planned, past] = await Promise.all([get("local/index.json"), get("local/past/index.json")]);
    const all = await Promise.all([...(planned || []).map((x) => get(`local/${x}.json`)), ...(past || []).map((x) => get(`local/past/${x}.json`))]);
    trips = all.filter(Boolean);
    return;
  }
  const { data, error } = await sb.from("trip_trips").select("slug,title,data,updated_at").order("created_at", { ascending: false });
  if (error) throw error;
  trips = data.map((r) => ({ ...r.data, slug: r.slug, title: r.data.title || r.title }));
}

// ---------- private photos of past trips: storage bucket "stavihub", folder trip/<slug>/ ----------
const BUCKET = "stavihub";
const signed = {}; // "slug/file" -> signed url
const pf = (p) => (typeof p === "string" ? p : p?.f);
const isPhoto = (f) => !!f && !/[\/:]/.test(f);
function photoUrl(t, f) {
  if (!f) return "";
  if (!isPhoto(f)) return f; // a site file or a web image
  if (LOCAL) return `local/past/${t.slug}/img/${f}`;
  return signed[`${t.slug}/${f}`] || "";
}
async function signPhotos(t, files) {
  if (LOCAL) return;
  const need = [...new Set(files.filter(isPhoto))].filter((f) => !signed[`${t.slug}/${f}`]);
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(chunk.map((f) => `trip/${t.slug}/${f}`), 6 * 3600);
    if (error) { console.error(error); return; }
    data.forEach((d, k) => { if (d.signedUrl) signed[`${t.slug}/${chunk[k]}`] = d.signedUrl; });
  }
}
const tripPhotos = (t) => [t.cover, ...(t.sections || []).flatMap((sec) => sec.blocks.flatMap((b) =>
  b.type === "diary" ? b.items.flatMap((d) => (d.photos || []).map(pf)) : b.type === "photos" ? b.items.map(pf) : []))];

// ---------- router ----------
function route() {
  const m = location.hash.match(/^#\/trip\/([\w-]+)/);
  $("view-list").hidden = !!m;
  $("view-trip").hidden = !m;
  document.body.classList.toggle("on-trip", !!m);
  $("status").textContent = "";
  if (m) {
    const t = view(trips.find((x) => x.slug === m[1]));
    if (!t) { $("view-trip").hidden = true; $("status").textContent = tr("notFound"); return; }
    renderTrip(t);
  } else {
    trip = null;
    document.title = "TripAtlas";
    document.documentElement.style.removeProperty("--accent");
    renderList();
  }
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);

// ---------- list: two tabs, planned trips and past trips ----------
const isPast = (t) => t.status === "past";
function renderList() {
  const tab = store.get("ta-tab", "planned");
  const all = trips.map(view);
  const planned = all.filter((t) => !isPast(t)).sort((a, z) => String(a.start).localeCompare(String(z.start)));
  const past = all.filter(isPast).sort((a, z) => String(z.start).localeCompare(String(a.start)));
  $("cnt-planned").textContent = planned.length;
  $("cnt-past").textContent = past.length;
  document.querySelectorAll(".ltab").forEach((b) => b.classList.toggle("active", b.dataset.ltab === tab));
  const list = tab === "past" ? past : planned;
  if (!list.length) {
    $("trips").innerHTML = `<div class="card empty" style="grid-column:1/-1">${tab === "past" ? tr("emptyPast") : tr("emptyPlanned")}</div>`;
    return;
  }
  $("trips").innerHTML = list.map((t) => `
    <a class="trip-card${isPast(t) ? " past" : ""}" href="#/trip/${esc(t.slug)}" style="--accent:${esc(t.accent || "#ff9a4d")}">
      <div class="tc-img" data-cover="${esc(t.slug)}" style="background-image:url('${esc(photoUrl(t, t.cover) || "img/bg-small.jpg")}')"></div>
      <div class="tc-shade"></div>
      <div class="tc-flag">${flagImg(t, "tc-flag-img")}<span>${esc(t.countryName || "")}</span></div>
      <div class="tc-body">
        <div class="tc-when">${esc(t.when || "")}</div>
        <h3>${esc(t.title)}</h3>
        <p>${esc(t.subtitle || "")}</p>
        <div class="tc-stats">${(t.stats || []).slice(0, 2).map((x) => `<span><b dir="auto">${esc(x.value)}</b> ${esc(x.label)}</span>`).join("")}</div>
        <span class="tc-go">${isPast(t) ? tr("goPast") : tr("goPlanned")}</span>
      </div>
    </a>`).join("");
  // covers of past trips are private photos: sign them, then fill them in
  list.filter((t) => isPhoto(t.cover) && !LOCAL).forEach(async (t) => {
    await signPhotos(t, [t.cover]);
    const el = document.querySelector(`[data-cover="${t.slug}"]`);
    if (el && photoUrl(t, t.cover)) el.style.backgroundImage = `url('${photoUrl(t, t.cover)}')`;
  });
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".ltab");
  if (!b) return;
  store.set("ta-tab", b.dataset.ltab);
  renderList();
});

// ---------- map ----------
let map, layers, baseName = "map", routeLayers = [], markers = {}, dayLayer = null;
function baseLayers() {
  return {
    map: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19,
      attribution: "Map &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors · Routes: OSRM" }),
    sat: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19,
      attribution: "Imagery &copy; Esri · Routes: OSRM" }),
  };
}
function ensureMap() {
  if (map) return;
  map = L.map("map", { zoomControl: false, scrollWheelZoom: true });
  L.control.zoom({ position: "bottomleft" }).addTo(map);
  const zoomClass = () => { map.getContainer().classList.toggle("z-far", map.getZoom() < 8); };
  map.on("zoomend", zoomClass);
  map.whenReady(zoomClass);
  layers = baseLayers();
  layers.map.addTo(map);
  $("map-layer").onclick = () => {
    map.removeLayer(layers[baseName]);
    baseName = baseName === "map" ? "sat" : "map";
    layers[baseName].addTo(map);
    $("map-layer").textContent = baseName === "map" ? tr("sat") : tr("mapBtn");
  };
}
function markerIcon(p) {
  const k = KIND[p.kind] || KIND.sight;
  const label = esc(p.short || p.name);
  return L.divIcon({ className: "", iconSize: null,
    html: `<div class="mk mk-${p.kind}${p.off ? " mk-off" : ""}"><span class="mk-dot">${k.e}</span><span class="mk-label">${label}</span></div>` });
}
function popupHtml(id) {
  const p = trip.places[id];
  const nav = `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
  return `${p.img ? `<div class="pp-img" style="background-image:url('${esc(p.img)}')"></div>` : ""}
    <div class="pp-body"><div class="pp-kind">${KIND[p.kind]?.e || ""} ${KIND[p.kind]?.label || ""}${p.off ? tr("offRoute") : ""}</div>
    <b>${esc(p.name)}</b>
    <div class="pp-links"><a href="${nav}" target="_blank" rel="noopener">${tr("nav")}</a>
    <a href="https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}" target="_blank" rel="noopener">📍 Google Maps</a></div></div>`;
}

// road geometry from the public OSRM server (cached); falls back to a straight dashed line
async function roadLine(points) {
  const coords = points.map((p) => `${p[1].toFixed(5)},${p[0].toFixed(5)}`).join(";");
  const key = `ta-route:${coords}`;
  const cached = store.get(key, null);
  if (cached) return cached;
  const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson`);
  const j = await r.json();
  if (j.code !== "Ok") throw new Error(j.code);
  const out = { line: j.routes[0].geometry.coordinates.map(([x, y]) => [+y.toFixed(5), +x.toFixed(5)]), km: Math.round(j.routes[0].distance / 1000) };
  store.set(key, out);
  return out;
}
function arc(a, b) { // gentle curve for flights
  const pts = [], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const dx = b[1] - a[1], dy = b[0] - a[0];
  const c = [mx + dx * 0.18, my - dy * 0.18];
  for (let t = 0; t <= 1.0001; t += 0.04) {
    pts.push([(1 - t) ** 2 * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]]);
  }
  return pts;
}
const ROUTE_STYLE = {
  main: (acc) => ({ color: acc, weight: 5, opacity: .95 }),
  daytrip: () => ({ color: "#1d5fa8", weight: 3.5, opacity: .9, dashArray: "8 7" }),
  flight: () => ({ color: "#5a6475", weight: 2.5, opacity: .85, dashArray: "2 8", lineCap: "round" }),
};
function drawMap(t) {
  ensureMap();
  routeLayers.forEach((l) => l.layer.remove());
  Object.values(markers).forEach((m) => m.remove());
  if (dayLayer) { dayLayer.remove(); dayLayer = null; }
  routeLayers = []; markers = {};
  const acc = t.accent || "#e8553e";
  (t.routes || []).forEach((r) => {
    const ids = [r.from, ...(r.via || []), r.to].filter((id) => t.places[id]);
    const pts = ids.map((id) => [t.places[id].lat, t.places[id].lng]);
    const style = (ROUTE_STYLE[r.kind] || ROUTE_STYLE.main)(acc);
    const group = L.featureGroup().addTo(map);
    const entry = { r, layer: group, style };
    routeLayers.push(entry);
    if (r.kind === "flight") {
      L.polyline(arc(pts[0], pts[pts.length - 1]), style).addTo(group);
      if (r.label) L.marker(arc(pts[0], pts[pts.length - 1])[12], { icon: L.divIcon({ className: "", iconSize: null, html: `<div class="rt-label">✈ ${esc(r.label)}</div>` }), interactive: false }).addTo(group);
      return;
    }
    const tmp = L.polyline(pts, { ...style, dashArray: "4 8", opacity: .5 }).addTo(group);
    roadLine(pts).then((res) => {
      group.removeLayer(tmp);
      if (r.kind === "main") L.polyline(res.line, { color: "#fff", weight: style.weight + 4, opacity: .9, interactive: false }).addTo(group);
      L.polyline(res.line, style).addTo(group);
    }).catch(() => {});
  });
  Object.entries(t.places).forEach(([id, p]) => {
    if (!isFinite(p.lat)) return;
    const m = L.marker([p.lat, p.lng], { icon: markerIcon(p), riseOnHover: true, zIndexOffset: p.kind === "base" || p.kind === "airport" ? 500 : 0 })
      .bindPopup(popupHtml(id), { maxWidth: 260, minWidth: 220, className: "pp" }).addTo(map);
    markers[id] = m;
  });
  $("map-legend").innerHTML = (t.legend || []).map((l) => `<span class="lg lg-${esc(l.kind)}" style="--acc:${esc(acc)}"><i></i>${esc(l.label)}</span>`).join("")
    + `<span class="lg"><b>🏠</b>${tr("lgBase")}</span><span class="lg"><b>🥾</b>${tr("lgHike")}</span>`;
  setTimeout(() => { map.invalidateSize(); fitAll(); }, 60);
  $("map-all").onclick = () => { clearDay(); fitAll(); };
}
function fitAll() {
  const pts = Object.values(trip.places).filter((p) => isFinite(p.lat) && !p.off).map((p) => [p.lat, p.lng]);
  if (pts.length) map.fitBounds(pts, { padding: [36, 36], maxZoom: 12 });
}
function flyToPlace(id, open = true) {
  const p = trip.places[id];
  if (!p || !map) return;
  if (window.matchMedia("(max-width: 960px)").matches) $("map-anchor").scrollIntoView({ behavior: "smooth", block: "start" });
  map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 12), { duration: .8 });
  if (open) setTimeout(() => markers[id]?.openPopup(), 850);
}
function clearDay() {
  document.querySelectorAll(".day.active").forEach((e) => e.classList.remove("active"));
  if (dayLayer) { dayLayer.remove(); dayLayer = null; }
  routeLayers.forEach((e) => e.layer.setStyle?.({ opacity: e.style.opacity }));
}
function showDay(i, item) {
  clearDay();
  document.querySelector(`.day[data-day="${i}"]`)?.classList.add("active");
  const ids = (item.places || []).filter((id) => trip.places[id]);
  routeLayers.forEach((e) => e.layer.setStyle?.({ opacity: e.r.day === i ? 1 : .25 }));
  dayLayer = L.featureGroup().addTo(map);
  ids.forEach((id, k) => {
    const p = trip.places[id];
    L.circleMarker([p.lat, p.lng], { radius: 17, color: dayColor(i), weight: 3, fillOpacity: .15, interactive: false }).addTo(dayLayer);
  });
  if (ids.length === 1) map.flyTo([trip.places[ids[0]].lat, trip.places[ids[0]].lng], 11, { duration: .8 });
  else if (ids.length) map.flyToBounds(ids.map((id) => [trip.places[id].lat, trip.places[id].lng]), { padding: [60, 60], maxZoom: 11, duration: .8 });
}

// ---------- photo gallery ----------
function gallery(list) {
  const items = (list || []).map((p) => (typeof p === "string" ? { f: p } : p)).filter((p) => p && p.f);
  if (!items.length) return "";
  return `<div class="gal gal-${Math.min(items.length, 5)}">${items.map((p) => {
    const u = photoUrl(trip, p.f);
    return `<button type="button" class="gp" data-photo="${esc(u)}" data-cap="${esc(p.c || "")}">
      <img src="${esc(u)}" alt="${esc(p.c || "")}" loading="lazy">${p.c ? `<span class="gp-cap">${esc(p.c)}</span>` : ""}</button>`;
  }).join("")}</div>`;
}

// ---------- blocks ----------
const TONE = { get best() { return ["✓", tr("best")]; }, get ok() { return ["~", tr("ok")]; }, get bad() { return ["✕", tr("bad")]; } };
const BLOCKS = {
  p: (b) => `<div class="b-p">${paras(b.text)}</div>`,
  h: (b) => `<h4 class="b-h">${md(b.text)}</h4>`,
  note: (b) => `<p class="b-note">ℹ️ ${md(b.text)}</p>`,
  callout: (b) => `<div class="b-callout ${b.tone === "warn" ? "warn" : "tip"}"><span class="ci">${b.tone === "warn" ? "⚠️" : "💡"}</span><div>${md(b.text)}</div></div>`,
  list: (b) => `<${b.ordered ? "ol" : "ul"} class="b-list${b.ordered ? " ordered" : ""}">${b.items.map((x) => `<li>${md(x)}</li>`).join("")}</${b.ordered ? "ol" : "ul"}>`,
  "hero-number": (b) => `<div class="b-hero"><div class="hn" dir="auto">${esc(b.value)}</div><div class="hl">${esc(b.label)}</div></div>`,
  table: (b) => {
    const tbl = `<div class="tbl-wrap"><table class="b-table"><thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${b.rows.map((r) => `<tr>${r.map((c, i) => `<td${i === 0 ? ' class="first"' : ""}>${md(c)}</td>`).join("")}</tr>`).join("")}</tbody>
      ${b.total ? `<tfoot><tr>${b.total.map((c) => `<td>${esc(c)}</td>`).join("")}</tr></tfoot>` : ""}</table></div>`;
    return b.collapsible ? `<details class="b-details"><summary>${esc(b.collapsible)}</summary>${tbl}</details>` : tbl;
  },
  drives: (b) => {
    const max = Math.max(...b.rows.map((r) => { const [h, m] = r.time.split(":").map(Number); return h * 60 + m; }));
    return `<div class="b-drives">${b.rows.map((r) => {
      const [h, m] = r.time.split(":").map(Number);
      return `<div class="drv"><div class="drv-route">${placeChip(r.from)}<span class="arr">${tr("arrow")}</span>${placeChip(r.to)}</div>
        <div class="drv-bar"><i style="width:${((h * 60 + m) / max) * 100}%"></i></div>
        <div class="drv-num"><b>${esc(r.time)}</b> ${tr("hrs")} · ${esc(r.km)} ${tr("km")}</div></div>`;
    }).join("")}</div>`;
  },
  costbars: (b) => {
    const rows = [...b.rows].sort((a, z) => z.max - a.max);
    const max = Math.max(...rows.map((r) => r.max));
    const ranges = rows.some((r) => r.max > r.min);
    return `${b.title ? `<h4 class="b-h">${esc(b.title)}</h4>` : ""}<div class="b-costs" role="list">${rows.map((r) => {
      const val = r.min === r.max ? nf(r.min) : `${nf(r.min)}–${nf(r.max)}`;
      return `<div class="cb" role="listitem" data-tip="${esc(r.label)}: ${b.unit || ""}${val}">
        <div class="cb-label">${esc(r.label)}</div>
        <div class="cb-track"><i class="cb-min" style="inset-inline-start:0;width:${(r.min / max) * 100}%"></i>${r.max > r.min ? `<i class="cb-range" style="inset-inline-start:${(r.min / max) * 100}%;width:${((r.max - r.min) / max) * 100}%"></i>` : ""}</div>
        <div class="cb-val">${b.unit || ""}${val}</div></div>`;
    }).join("")}${ranges ? `<div class="cb-key"><span><i class="k-min"></i>${tr("lowEst")}</span><span><i class="k-range"></i>${tr("rangeEst")}</span></div>` : ""}</div>`;
  },
  matrix: (b) => `<div class="b-matrix">${b.title ? `<div class="mx-title">${esc(b.title)}</div>` : ""}
    <div class="mx-grid" style="grid-template-columns:auto repeat(${b.cols.length},1fr)"><span></span>${b.cols.map((c) => `<span class="mx-col">${esc(c)}</span>`).join("")}
    ${b.rows.map((r) => `<span class="mx-row">${esc(r.label)}</span>${r.cells.map((c, i) => `<span class="mx-cell${r.best === i ? " best" : ""}">${r.best === i ? `<em>${tr("recommended")}</em>` : ""}₪${esc(c)}</span>`).join("")}`).join("")}</div></div>`,
  months: (b) => `<div class="b-months">${b.items.map((x) => `<div class="mo mo-${esc(x.tone)}"><div class="mo-head"><span class="mo-badge">${TONE[x.tone]?.[0] || ""} ${TONE[x.tone]?.[1] || ""}</span><b>${esc(x.label)}</b></div><p>${md(x.text)}</p></div>`).join("")}</div>`,
  tiles: (b) => `${b.title ? `<h4 class="b-h">${esc(b.title)}</h4>` : ""}<div class="b-tiles">${b.items.map((x) => `<div class="tile"><div class="t-top"><span class="t-ic">${esc(x.icon || "")}</span><div><div class="t-big" dir="auto">${esc(x.big)}</div>${x.label ? `<div class="t-lbl">${esc(x.label)}</div>` : ""}</div></div><p>${md(x.text)}</p></div>`).join("")}</div>`,
  cards: (b) => `<div class="b-cards">${b.items.map((c) => {
    const p = trip.places[c.place] || {};
    return `<article class="pcard${p.off ? " off" : ""}">
      <button type="button" class="pc-img" data-place="${esc(c.place)}" style="${p.img ? `background-image:url('${esc(p.img)}')` : ""}" aria-label="${tr("showOnMap")}">
        ${p.img ? "" : `<span class="pc-noimg">${KIND[p.kind]?.e || "🥾"}</span>`}<span class="pc-map">${tr("onMap")}</span>
        <h5>${esc(c.title)}</h5></button>
      <div class="pc-body">
        ${(c.badges || []).length ? `<div class="pc-badges">${c.badges.map((x) => `<span class="bdg bdg-${esc(x.tone || "info")}">${{ good: "✓", warn: "⚠", mid: "◐", info: "⏱" }[x.tone || "info"]} ${esc(x.t)}</span>`).join("")}</div>` : ""}
        ${(c.meta || []).length ? `<div class="pc-meta">${c.meta.map((m) => `<span>${esc(m)}</span>`).join("")}</div>` : ""}
        ${paras(c.text)}
        ${(c.options || []).map((o) => `<div class="opt"><div class="opt-t">${esc(o.title)}</div>${(o.meta || []).length ? `<div class="pc-meta">${o.meta.map((m) => `<span>${esc(m)}</span>`).join("")}</div>` : ""}${paras(o.text)}</div>`).join("")}
        ${(c.points || []).length ? `<div class="pc-points"><div class="opt-t">${esc(c.pointsTitle || tr("waypoints"))}</div><ol>${c.points.map((x) => `<li>${md(x)}</li>`).join("")}</ol></div>` : ""}
        ${c.note ? `<p class="b-note">ℹ️ ${md(c.note)}</p>` : ""}
      </div></article>`;
  }).join("")}</div>`,
  days: (b) => `<ol class="b-days">${b.items.map((d, i) => `
    <li class="day" data-day="${i}" style="--day:${dayColor(i)}">
      <button type="button" class="day-num" data-showday="${i}"><small>${tr("day")}</small>${i + 1}</button>
      <div class="day-card" data-showday="${i}">
        <div class="day-title">${esc(d.title)}</div>
        ${d.text ? `<p>${md(d.text)}</p>` : ""}
        <div class="day-places">${(d.places || []).map(placeChip).join("")}</div>
        <div class="day-meta">${d.drive ? `<span>🚗 ${esc(d.drive)}</span>` : ""}${d.sleep ? `<span>🛏️ ${esc(d.sleep)}</span>` : ""}</div>
      </div></li>`).join("")}</ol>`,
  diary: (b) => `<ol class="b-diary">${b.items.map((d, i) => `
    <li class="day dy" data-day="${i}" style="--day:${dayColor(i)}">
      <div class="dy-head" data-showday="${i}">
        <span class="dy-date" dir="ltr">${esc(d.date)}</span>
        <div class="dy-h">
          <div class="dy-title">${esc(d.title)}</div>
          ${(d.places || []).length ? `<div class="day-places">${d.places.map(placeChip).join("")}</div>` : ""}
        </div>
      </div>
      ${d.text ? `<div class="dy-text">${paras(d.text)}</div>` : ""}
      ${gallery(d.photos)}
    </li>`).join("")}</ol>`,
  photos: (b) => gallery(b.items),
  sources: (b) => `<details class="b-details"><summary>${b.items.length} ${tr("sources")}</summary><ul class="b-sources">${b.items.map(([t, u]) => {
    let host = ""; try { host = new URL(u).hostname; } catch {}
    return `<li><a href="${esc(u)}" target="_blank" rel="noopener"><img src="https://www.google.com/s2/favicons?domain=${esc(host)}&sz=32" alt="" loading="lazy">${esc(t)}</a></li>`;
  }).join("")}</ul></details>`,
};

// ---------- trip page ----------
async function renderTrip(t) {
  trip = t;
  if (isPast(t) && !LOCAL) {
    $("status").textContent = tr("loadingPhotos");
    await signPhotos(t, tripPhotos(t));
    $("status").textContent = "";
  }
  document.title = `${t.title} · TripAtlas`;
  document.documentElement.style.setProperty("--accent", t.accent || "#ff9a4d");

  $("trip-hero").innerHTML = `
    <div class="th-img" style="background-image:url('${esc(photoUrl(t, t.cover) || "img/bg.jpg")}')"></div>
    <div class="th-shade"></div>
    <div class="th-content">
      <a class="back" href="#/">${tr("allTrips")}</a>
      <div class="th-flag">${flagImg(t, "th-flag-img")}<span>${esc(t.countryName || "")}</span>${t.when ? `<span class="th-when">${esc(t.when)}</span>` : ""}</div>
      <h2>${esc(t.title)}</h2>
      ${t.subtitle ? `<div class="th-sub">${esc(t.subtitle)}</div>` : ""}
      ${t.summary ? `<p class="th-summary">${md(t.summary)}</p>` : ""}
      <div class="th-stats">${(t.stats || []).map((s) => `<div class="st"><b dir="auto">${esc(s.value)}</b><span>${esc(s.label)}</span></div>`).join("")}</div>
    </div>
    ${t.coverCredit ? `<div class="th-credit">📷 ${esc(t.coverCredit)}</div>` : ""}`;

  const sections = t.sections || [];
  $("trip-nav").innerHTML = `<a href="#map-anchor" class="nav-map">${tr("mapBtn")}</a>` + sections.map((s) => `<a href="#sec-${esc(s.id)}">${esc(s.icon || "")} ${esc(s.title)}</a>`).join("");
  $("trip-body").innerHTML = sections.map((s) => `
    <section class="sec" id="sec-${esc(s.id)}">
      <h3 class="sec-title"><span class="sec-ic">${esc(s.icon || "")}</span>${esc(s.title)}</h3>
      ${s.blocks.map((b) => { try { return (BLOCKS[b.type] || (() => ""))(b); } catch (e) { console.error(b, e); return ""; } }).join("")}
    </section>`).join("")
    + `<p class="credits">${isPast(t) ? tr("creditsPast") : tr("creditsWiki")}</p>`;

  // interactions
  const dayItems = sections.flatMap((s) => s.blocks.filter((b) => b.type === "days" || b.type === "diary").flatMap((b) => b.items));
  $("view-trip").onclick = (e) => {
    const ph = e.target.closest("[data-photo]");
    if (ph) return openLightbox(ph);
    const pl = e.target.closest("[data-place]");
    if (pl) { e.preventDefault(); return flyToPlace(pl.dataset.place); }
    const d = e.target.closest("[data-showday]");
    if (d) { const i = +d.dataset.showday; if (window.matchMedia("(max-width: 960px)").matches) $("map-anchor").scrollIntoView({ behavior: "smooth" }); return showDay(i, dayItems[i]); }
  };
  $("trip-nav").onclick = (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    e.preventDefault();
    document.querySelector(a.getAttribute("href"))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  // cost bar tooltip
  const tip = $("tip");
  $("trip-body").onmousemove = (e) => {
    const cb = e.target.closest("[data-tip]");
    if (!cb) { tip.hidden = true; return; }
    tip.textContent = cb.dataset.tip; tip.hidden = false;
    tip.style.left = `${e.clientX}px`; tip.style.top = `${e.clientY - 12}px`;
  };
  $("trip-body").onmouseleave = () => (tip.hidden = true);

  // scrollspy for the section nav
  if (renderTrip.obs) renderTrip.obs.disconnect();
  renderTrip.obs = new IntersectionObserver((entries) => {
    entries.filter((x) => x.isIntersecting).forEach((x) => {
      document.querySelectorAll("#trip-nav a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === `#${x.target.id}`));
      document.querySelector(`#trip-nav a[href="#${x.target.id}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
    });
  }, { rootMargin: "-20% 0px -70% 0px" });
  document.querySelectorAll(".sec").forEach((el) => renderTrip.obs.observe(el));

  drawMap(t);
}

// ---------- map size: drag the handle (desktop: width, phone: height) ----------
(function mapResizer() {
  const handle = $("map-resize"), layout = document.querySelector(".trip-layout"), col = $("map-anchor");
  const narrow = () => window.matchMedia("(max-width: 960px)").matches;
  const apply = () => {
    const w = store.get("ta-mapw", 0), h = store.get("ta-maph", 0);
    layout.style.setProperty("--mapw", w ? `${w}px` : "");
    col.style.setProperty("--maph", h ? `${h}px` : "");
    if (map) map.invalidateSize();
  };
  apply();
  let drag = null, raf = 0;
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    drag = { r: col.getBoundingClientRect(), lw: layout.getBoundingClientRect().width };
    document.body.classList.add("resizing");
  });
  handle.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (narrow()) {
      const h = Math.round(Math.min(window.innerHeight * 0.85, Math.max(200, e.clientY - drag.r.top)));
      col.style.setProperty("--maph", `${h}px`); drag.v = ["ta-maph", h];
    } else {
      const raw = lang === "en" ? drag.r.right - e.clientX : e.clientX - drag.r.left;
      const w = Math.round(Math.min(drag.lw - 360, Math.max(280, raw)));
      layout.style.setProperty("--mapw", `${w}px`); drag.v = ["ta-mapw", w];
    }
    cancelAnimationFrame(raf); raf = requestAnimationFrame(() => map && map.invalidateSize());
  });
  const end = () => {
    if (!drag) return;
    if (drag.v) store.set(drag.v[0], drag.v[1]);
    drag = null;
    document.body.classList.remove("resizing");
    if (map) map.invalidateSize();
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
  handle.addEventListener("dblclick", () => { store.set("ta-mapw", 0); store.set("ta-maph", 0); apply(); });
  window.addEventListener("resize", () => map && map.invalidateSize());
})();

// ---------- lightbox ----------
let lbList = [], lbI = 0;
function openLightbox(btn) {
  lbList = [...$("trip-body").querySelectorAll("[data-photo]")];
  lbI = Math.max(0, lbList.indexOf(btn));
  showLb();
  $("lb").hidden = false;
  document.body.style.overflow = "hidden";
}
function showLb() {
  const b = lbList[lbI];
  if (!b) return;
  const img = $("lb-img");
  img.style.maxWidth = ""; img.style.maxHeight = "";
  img.onload = () => { // never blow a photo up past ~1.25x its real size: small photos stay sharp instead of blurry
    img.style.maxWidth = `min(100%, ${Math.round(img.naturalWidth * 1.25)}px)`;
    img.style.maxHeight = `min(calc(100vh - 90px), ${Math.round(img.naturalHeight * 1.25)}px)`;
  };
  img.src = b.dataset.photo;
  $("lb-cap").textContent = b.dataset.cap || "";
  $("lb-count").textContent = `${lbI + 1} / ${lbList.length}`;
}
function closeLb() { $("lb").hidden = true; document.body.style.overflow = ""; }
const lbStep = (d) => { lbI = (lbI + d + lbList.length) % lbList.length; showLb(); };
$("lb").addEventListener("click", (e) => {
  if (e.target.closest(".lb-next")) return lbStep(1);
  if (e.target.closest(".lb-prev")) return lbStep(-1);
  if (e.target.closest(".lb-x") || e.target === $("lb") || e.target.classList.contains("lb-stage")) closeLb();
});
document.addEventListener("keydown", (e) => {
  if ($("lb").hidden) return;
  if (e.key === "Escape") closeLb();
  const rtl = lang !== "en";
  if (e.key === "ArrowLeft") lbStep(rtl ? 1 : -1);
  if (e.key === "ArrowRight") lbStep(rtl ? -1 : 1);
});
let touchX = null;
$("lb").addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
$("lb").addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX; touchX = null;
  if (Math.abs(dx) > 50) lbStep((dx > 0) === (lang !== "en") ? 1 : -1);
});

// ---------- upload: trip .json files + photos named <slug>__<file>.jpg, all in one go ----------
$("import-btn").onclick = () => $("import-file").click();
$("import-file").onchange = async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  const imgs = files.filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name));
  const jsons = files.filter((f) => /\.json$/i.test(f.name) && f.name !== "index.json");
  let done = 0, failed = 0;
  const queue = [...imgs];
  const worker = async () => {
    for (let f; (f = queue.shift());) {
      const m = f.name.match(/^([a-z0-9-]+)__(.+)$/i);
      if (!m) { failed++; continue; }
      const { error } = await sb.storage.from(BUCKET).upload(`trip/${m[1]}/${m[2]}`, f, { upsert: true, contentType: f.type || "image/jpeg" });
      if (error) { failed++; console.error(f.name, error); } else done++;
      toast(`${tr("uploading")} ${done + failed} / ${imgs.length}`, 60000);
    }
  };
  if (imgs.length) await Promise.all([1, 2, 3, 4].map(worker));
  let saved = 0;
  for (const f of jsons) {
    try {
      const data = JSON.parse(await f.text());
      if (!data.slug || !data.title || !data.places || !Array.isArray(data.sections)) throw new Error("missing slug / title / places / sections");
      const { error } = await sb.from("trip_trips").upsert({ slug: data.slug, title: data.title, data });
      if (error) throw error;
      saved++;
    } catch (err) {
      failed++;
      console.error(f.name, err);
    }
  }
  toast(tr("saved")(saved, done, failed), 8000);
  await loadTrips();
  route();
};

// ---------- sign-in ----------
const redirectTo = location.origin + location.pathname;
$("google").addEventListener("click", () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo } }));
document.addEventListener("click", (e) => { if (e.target.closest("#logout")) sb.auth.signOut().then(() => location.reload()); });

async function consumeAuthRedirect() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  let err = hash.get("error_description") || query.get("error_description");
  let touched = false;
  try {
    if (hash.get("access_token") && hash.get("refresh_token")) {
      touched = true;
      const { error } = await sb.auth.setSession({ access_token: hash.get("access_token"), refresh_token: hash.get("refresh_token") });
      if (error) err = error.message;
    } else if (query.get("code")) {
      touched = true;
      const { error } = await sb.auth.exchangeCodeForSession(query.get("code"));
      if (error) err = error.message;
    }
  } catch (e) { err = e.message; }
  if (touched || err) history.replaceState(null, "", location.pathname);
  return err;
}

function showLogin(html) {
  $("status").textContent = "";
  $("login").hidden = false;
  $("google").hidden = !!html;
  $("noaccess").hidden = !html;
  if (html) $("noaccess").innerHTML = html;
}

async function start() {
  applyLang();
  if (LOCAL) { await loadTrips(); route(); return; }
  const authErr = await consumeAuthRedirect();
  const { data: { session } } = await sb.auth.getSession();
  user = session?.user || null;
  if (!user) { showLogin(); if (authErr) { $("noaccess").hidden = false; $("noaccess").textContent = tr("loginFail") + authErr; } return; }
  const { data: me, error: meErr } = await sb.from("allowed_users").select("email").ilike("email", user.email).maybeSingle();
  if (meErr || !me) {
    return showLogin(tr("notAllowed")(esc(user.email)));
  }
  $("who").innerHTML = `${esc(user.user_metadata?.full_name || user.email)} · <button class="link-btn" id="logout">${tr("logout")}</button>`;
  $("import-btn").hidden = false;
  try {
    await loadTrips();
    route();
    sb.from("usage_logs").insert({ visitor_name: user.email, action: "trip_view" }).then(() => {});
  } catch (err) {
    console.error(err);
    const setup = ["PGRST205", "42P01"].includes(err?.code);
    $("status").textContent = setup
      ? tr("noTable")
      : `${tr("loadErr")}${[err?.code, err?.message].filter(Boolean).join(" · ") || err}`;
  }
}
start();
