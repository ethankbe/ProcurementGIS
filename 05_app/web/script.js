/**
 * Who Buys What? — PhilGEPS ICT Procurement Map
 * Integrates the floating command UI with FastAPI endpoints:
 *   /api/filters, /api/pins, /api/pin-contracts,
 *   /api/items/pins, /api/items/compare, /api/items/suggest
 */

// =========================================================================
// 1. Helpers & Formatting
// =========================================================================
const $ = id => document.getElementById(id);
const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
const setHTML = (id, html) => { const el = $(id); if (el) el.innerHTML = html; };
const setHidden = (id, hidden) => { const el = $(id); if (el) el.hidden = hidden; };
const setVal = (id, val) => { const el = $(id); if (el) el.value = val; };
const onId = (id, evt, fn) => $(id)?.addEventListener(evt, fn);

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;"
}[c]));

const peso = n => {
  if (n == null || Number.isNaN(Number(n))) return "n/a";
  const val = Number(n);
  const d = Math.abs(val) < 100 ? 2 : 0;
  return "PHP " + val.toLocaleString("en-PH", {
    minimumFractionDigits: d,
    maximumFractionDigits: d
  });
};

const pesoShort = n => {
  if (n == null || Number.isNaN(Number(n))) return "n/a";
  const val = Number(n);
  const abs = Math.abs(val);
  if (abs >= 1e9) return "PHP " + (val / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
  if (abs >= 1e6) return "PHP " + (val / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (abs >= 1e3) return "PHP " + (val / 1e3).toFixed(1).replace(/\.0$/, "") + "k";
  return peso(val);
};

const num = n => (n == null || Number.isNaN(Number(n)))
  ? "n/a"
  : Number(n).toLocaleString("en-PH", { maximumFractionDigits: 2 });

const formatDate = dateStr => {
  if (!dateStr) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr).trim());
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(dateStr);
  return Number.isNaN(d.getTime())
    ? String(dateStr)
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

const smartCase = str => {
  const s = String(str ?? "").trim();
  if (!s) return "";
  if (/[a-z]/.test(s)) return s.charAt(0).toUpperCase() + s.slice(1);

  const keepUpper = /^(lan|wan|ict|it|pc|ups|led|lcd|usb|hdmi|vga|ssd|hdd|ram|cpu|gpu|cctv|dvr|nvr|wifi|voip|ip|id|ncr|car|barmm|dpwh|bir|lgu|deped|doh|dilg|dost|dict|lto|mtrcb|sec|sss|gsis|pnp|afp|bfp|bjmp|ched|tesda|neda|dbm|dof|dti|dole|denr|da|dar|dswd|dot|dotr|doe|psa|coa|csc|comelec|deo|rhu|i|ii|iii|iv|v|vi|vii|viii|ix|x|xi|xii)$/i;
  const minorWords = /^(a|an|the|and|but|or|for|nor|on|at|to|from|by|in|of|with)$/i;

  return s.toLowerCase().replace(/\b([a-z0-9']+)\b/g, (word, _, offset, full) => {
    if (word === "philgeps") return "PhilGEPS";
    if (keepUpper.test(word)) return word.toUpperCase();
    const prev = offset > 0 ? full.charAt(offset - 1) : "";
    const afterBoundary = offset === 0 || prev === "-" || prev === "(" || prev === "/" || prev === ":";
    if (!afterBoundary && minorWords.test(word)) return word;
    return word.charAt(0).toUpperCase() + word.slice(1);
  });
};

const isUnnumberedAward = id =>
  typeof id === "string" && id.includes(":NO-AWARD-NO-");

const refBadgesHTML = (bidRef, awardId, sizeClass = "text-[10px] px-1.5 py-0.5 rounded-md") => {
  const pillCls = `${sizeClass} font-sans font-medium tabular-nums bg-[#f1f5f9] text-[#475569] border border-[#e2e8f0] dark:bg-slate-800/90 dark:text-slate-300 dark:border-slate-700`;
  const bidBadge = `<span class="${pillCls}" title="Bid Reference Number">Bid ${esc(bidRef ?? "—")}</span>`;
  if (!awardId || isUnnumberedAward(awardId)) return bidBadge;
  return `${bidBadge}<a href="https://philgeps.gov.ph/Indexes/viewAwardNotice/${esc(awardId)}" target="_blank" rel="noopener noreferrer" class="${pillCls} hover:bg-slate-200/80 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition inline-flex items-center gap-0.5" title="View award notice on PhilGEPS">Award ${esc(awardId)} ↗</a>`;
};

const itemSubLabel = l => l.item_secondary ??
  (l.item_name && l.item_name !== l.item ? l.item_name : null);

const BASIS_PILL_CLASSES = {
  per_item: "bg-[#ecfdf5] text-[#047857] border border-[#a7f3d0] dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
  whole_lot: "bg-[#fef3c7] text-[#b45309] border border-[#fde68a] dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30"
};

const basisBadgeHTML = l => {
  if (l.comparable) {
    return `<span class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-md ${BASIS_PILL_CLASSES.per_item}">Per-item est.</span>`;
  }
  return `<span class="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded-md ${BASIS_PILL_CLASSES.whole_lot}">${l.item_budget != null ? "Whole lot" : "No price"}</span>`;
};

const sumRefText = e => {
  const bid = `Bid ${esc(e.bid_ref || "—")}`;
  return !e.award_id || isUnnumberedAward(e.award_id)
    ? bid
    : `${bid} · Award ${esc(e.award_id)}`;
};

const lotRangeText = p => {
  if (!p.n_lots || p.lot_min == null) return "n/a";
  return p.lot_min === p.lot_max
    ? pesoShort(p.lot_min)
    : `${pesoShort(p.lot_min)} – ${pesoShort(p.lot_max)}`;
};

const median = arr => {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// =========================================================================
// 2. Application Constants, UNSPSC Fallback Map & State
// =========================================================================
const FILTER_STORAGE_KEY = "procurement-filters-v2";
const FILTERS_DATA_CACHE_KEY = "procurement-filters-data-v2";
const RECENT_SEARCH_STORAGE_KEY = "procurement-recent-searches-v2";
const DEFAULT_RECENT_SEARCHES = ["laptop", "printer", "server", "monitor", "software"];
const MAX_RECENT_CHIPS = 20;
const MAX_CHIP_TERM_LEN = 20;

const BUDGET_MIN = 0;
const BUDGET_MAX = 10000000;
const BUDGET_GUIDEPOSTS = [0, 1000000, 2000000, 5000000, 10000000];
const BUDGET_SNAP_THRESHOLD = 50000;
const BUDGET_MIN_GAP = 1000;
const REGION_CLUSTER_MAX_ZOOM = 7;

const UNSPSC_SEGMENTS = {
  "26000000": "Power Generation & Distribution",
  "32000000": "Electronic Components & Supplies",
  "39000000": "Electrical Systems & Wire Management",
  "43000000": "IT, Broadcasting & Telecommunications",
  "44000000": "Office Equipment & Supplies",
  "45000000": "Printing, Photo & Audio-Visual",
  "46000000": "Security & Safety Equipment",
  "52000000": "Consumer Electronics",
  "55000000": "Published Products",
  "81000000": "IT & Engineering Services",
  "83000000": "Telecom & Information Services"
};

const UNSPSC_FAMILIES = {
  "communications devices and accessories": { code: "43190000", segCode: "43000000" },
  "components for information technology or broadcasting or telecommunications": { code: "43200000", segCode: "43000000" },
  "computer equipment and accessories": { code: "43210000", segCode: "43000000" },
  "data voice or multimedia network equipment or platforms and accessories": { code: "43220000", segCode: "43000000" },
  "software": { code: "43230000", segCode: "43000000" },
  "office machines and their supplies and accessories": { code: "44100000", segCode: "44000000" },
  "printing and publishing equipment": { code: "45100000", segCode: "45000000" },
  "audio and visual presentation and composing equipment": { code: "45110000", segCode: "45000000" },
  "photographic or filming or video equipment": { code: "45120000", segCode: "45000000" },
  "photographic and recording media": { code: "45130000", segCode: "45000000" },
  "security surveillance and detection": { code: "46170000", segCode: "46000000" },
  "consumer electronics": { code: "52160000", segCode: "52000000" },
  "electronic reference material": { code: "55110000", segCode: "55000000" },
  "printed circuits and integrated circuits and microassemblies": { code: "32100000", segCode: "32000000" },
  "electronic hardware and component parts and accessories": { code: "32130000", segCode: "32000000" },
  "automation control devices and components and accessories": { code: "32150000", segCode: "32000000" },
  "batteries and generators and kinetic power transmission": { code: "26110000", segCode: "26000000" },
  "electrical wire and cable and harness": { code: "26120000", segCode: "26000000" },
  "electrical wire management devices and accessories and supplies": { code: "39130000", segCode: "39000000" },
  "computer services": { code: "81110000", segCode: "81000000" },
  "information technology service delivery": { code: "81160000", segCode: "81000000" },
  "telecommunications media services": { code: "83110000", segCode: "83000000" },
  "information services": { code: "83120000", segCode: "83000000" }
};

function resolveUnspscMeta(cat) {
  const rawName = String(cat?.name || "");
  const norm = rawName.trim().toLowerCase().replace(/\s+/g, " ");
  const fb = UNSPSC_FAMILIES[norm] || { code: "43210000", segCode: "43000000" };
  const segCode = cat?.unspsc_segment_code || fb.segCode;
  return {
    name: rawName,
    n: Number(cat?.n) || 0,
    unspsc_code: cat?.unspsc_code || fb.code,
    unspsc_family: cat?.unspsc_family || smartCase(rawName),
    unspsc_segment_code: segCode,
    unspsc_segment: cat?.unspsc_segment || UNSPSC_SEGMENTS[segCode] || "ICT & Related Equipment"
  };
}

const state = {
  search: "",
  region: "",
  province: "",
  city: "",
  category: "",
  minBudget: BUDGET_MIN,
  maxBudget: BUDGET_MAX,
  summaryBasis: "per_item",
  selectedCompare: [], // [{ id, entities }]
  dockExpanded: false,
  railCollapsed: false,
  mobileRailCollapsed: false,
  activeLocationId: null,
  sortOpen: false,
  sortBy: "price",      // "price" | "type" | "alpha" | "region"
  sortDirs: {
    price: "asc",
    type: "per_item",
    alpha: "asc",
    region: "asc"
  },
  sortExplicit: false
};

let FILTERS = null;
let agencyMeta = {};
let markersById = {};
let propsById = {};
let featureById = {};
let lastFeatures = [];
let lastIsItemMode = false;
let lastItemQuery = "";
let isClusterMode = true;
let pendingFocusId = null;
let suppressNextPinClick = false;

let lastMode = "";
let fitNext = false;
let refreshTimer = null;
let commitTimer = null;
let suggestTimer = null;
let lastSearchHadResults = false;
let activeDidYouMean = "";
let activePopupAbort = null;
let activeSuggestAbort = null;
let activeRefreshAbort = null;
let lastSummaryData = null;

const popupContractsCache = {};
const contractDrawerCache = {};

function getLocationRegion(p) {
  if (p?.region) return p.region;
  const names = String(p?.entities || "").split(";").map(s => s.trim()).filter(Boolean);
  for (const name of names) {
    if (agencyMeta[name]?.region) return agencyMeta[name].region;
  }
  return "Unspecified Region";
}

function getLocationMeta(p) {
  const names = String(p?.entities || "").split(";").map(s => s.trim()).filter(Boolean);
  for (const name of names) {
    if (agencyMeta[name]) {
      const m = agencyMeta[name];
      const parts = [m.region, m.city].filter(Boolean);
      if (parts.length) return parts.join(" · ");
    }
  }
  if (p?.region) return p.region;
  return p?.precision ? `${smartCase(p.precision)} precision` : "Philippines";
}

// =========================================================================
// 3. Map Initialization, Region Clustering & Zoom Controls
// =========================================================================
const DEFAULT_VIEW = {
  center: [12.8797, 121.7740],
  zoom: 6
};

const PH_BOUNDS = L.latLngBounds(
  [2.0, 113.0],
  [23.5, 131.0]
);

const getMinZoom = () => (window.innerWidth >= 768 ? 6 : 5);

const map = L.map("map", {
  center: DEFAULT_VIEW.center,
  zoom: DEFAULT_VIEW.zoom,
  minZoom: getMinZoom(),
  maxZoom: 19,
  maxBounds: PH_BOUNDS,
  maxBoundsViscosity: 1.0
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

const TILE_LAYER_DEFAULTS = {
  noWrap: true,
  keepBuffer: 8,
  updateWhenZooming: false,
  updateWhenIdle: true
};

const BASEMAPS = {
  osm: {
    label: "Standard",
    subtitle: "OpenStreetMap",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    options: { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }
  },
  light: {
    label: "Clean Light",
    subtitle: "Minimal canvas",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    options: { maxZoom: 19, maxNativeZoom: 16, attribution: "Tiles &copy; Esri" }
  },
  topo: {
    label: "Terrain",
    subtitle: "Topographic relief",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    options: { maxZoom: 19, attribution: "Tiles &copy; Esri" }
  },
  satellite: {
    label: "Satellite",
    subtitle: "Aerial imagery",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    options: { maxZoom: 19, attribution: "Tiles &copy; Esri" }
  }
};

let activeBasemap = "osm";
try {
  const savedBasemap = localStorage.getItem("wbw-basemap");
  if (savedBasemap && BASEMAPS[savedBasemap]) activeBasemap = savedBasemap;
} catch {}

let activeTileLayer = null;
const tileLayersByKey = {};
let layerControlEl = null;

function setBasemap(key, persist = true) {
  const nextKey = BASEMAPS[key] ? key : "osm";
  const cfg = BASEMAPS[nextKey];
  activeBasemap = nextKey;

  if (activeTileLayer && map.hasLayer(activeTileLayer)) {
    map.removeLayer(activeTileLayer);
  }
  if (!tileLayersByKey[nextKey]) {
    tileLayersByKey[nextKey] = L.tileLayer(cfg.url, { ...TILE_LAYER_DEFAULTS, ...cfg.options });
  }
  activeTileLayer = tileLayersByKey[nextKey].addTo(map);
  if (typeof activeTileLayer.bringToBack === "function") activeTileLayer.bringToBack();

  const mapEl = map.getContainer ? map.getContainer() : $("map");
  if (mapEl) mapEl.dataset.basemap = nextKey;

  if (layerControlEl) {
    layerControlEl.querySelectorAll(".map-layer-opt").forEach(btn => {
      const active = btn.dataset.basemap === nextKey;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }

  if (persist) {
    try { localStorage.setItem("wbw-basemap", nextKey); } catch {}
  }
}

setBasemap(activeBasemap, false);

function closeLayerMenu() {
  document.body?.classList?.remove("has-layer-menu-open");
  if (!layerControlEl) return;
  const menu = layerControlEl.querySelector(".map-layer-menu");
  const toggle = layerControlEl.querySelector(".leaflet-layer-toggle");
  layerControlEl.classList.remove("is-open");
  if (menu) menu.hidden = true;
  if (toggle) toggle.setAttribute("aria-expanded", "false");
}

function syncMobileBottomStack() {
  const rootStyle = document.documentElement?.style;
  if (!rootStyle) return;
  if (window.innerWidth >= 1024 || !state.mobileRailCollapsed) {
    rootStyle.removeProperty("--compare-dock-h");
    rootStyle.removeProperty("--mobile-bottom-stack-h");
    return;
  }
  const dockH = $("compareDock")?.offsetHeight || 46;
  const railH = $("rightRail")?.offsetHeight || 72;
  rootStyle.setProperty("--compare-dock-h", `${dockH}px`);
  rootStyle.setProperty("--mobile-bottom-stack-h", `${dockH + railH}px`);
}

function syncMapControlOffset() {
  const topLeft = $("top-left");
  const zoomCorner = document.querySelector(".leaflet-top.leaflet-left");
  if (!topLeft || !zoomCorner) return;
  const w = window.innerWidth;
  const h = topLeft.offsetHeight || 90;
  const isDesktop = w >= 1024;
  const baseTop = isDesktop ? 14 : (w < 768 ? 10 : 12);
  const leftOffset = isDesktop ? 14 : (w < 768 ? 10 : 12);
  const topOffset = baseTop + h + 10;
  zoomCorner.style.top = `${topOffset}px`;
  zoomCorner.style.left = `${leftOffset}px`;

  const legend = $("legendCard");
  if (legend) {
    const controlsH = zoomCorner.offsetHeight || 166;
    const gap = isDesktop ? 10 : 8;
    legend.style.top = `${topOffset + controlsH + gap}px`;
    legend.style.left = `${leftOffset}px`;
  }

  syncMobileBottomStack();
}

function applyTheme(theme, persist = false) {
  const next = theme === "dark" ? "dark" : "light";
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.dataset.theme = next;
  void root.offsetWidth;
  requestAnimationFrame(() => root.classList.remove("theme-switching"));

  ["themeToggleBtn", "mobileThemeBtn"].forEach(id => {
    const btn = $(id);
    if (btn) {
      btn.setAttribute("aria-pressed", String(next === "dark"));
      btn.title = next === "dark" ? "Switch to light theme" : "Switch to dark theme";
    }
  });

  if (persist) {
    try {
      localStorage.setItem("procurement-theme", next);
      localStorage.setItem("wbw-theme", next);
    } catch {}
  }
}

applyTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light", false);

function resetMapView() {
  map.closePopup();
  const cur = map.getCenter();
  const alreadyCentered =
    map.getZoom() === DEFAULT_VIEW.zoom &&
    Math.abs(cur.lat - DEFAULT_VIEW.center[0]) < 0.02 &&
    Math.abs(cur.lng - DEFAULT_VIEW.center[1]) < 0.02;
  if (alreadyCentered) return;

  if (reduceMotion) {
    map.setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom, { animate: false });
  } else {
    map.setView(DEFAULT_VIEW.center, DEFAULT_VIEW.zoom, { animate: true, duration: 0.4 });
  }
}

const ResetZoomControl = L.Control.extend({
  options: { position: "topleft" },
  onAdd() {
    const container = L.DomUtil.create("div", "leaflet-bar leaflet-control leaflet-reset-bar");
    const btn = L.DomUtil.create("a", "", container);
    btn.href = "#";
    btn.title = "Reset map zoom to Philippines";
    btn.setAttribute("role", "button");
    btn.setAttribute("aria-label", "Reset map zoom");
    btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>`;
    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.on(btn, "click", e => {
      L.DomEvent.preventDefault(e);
      resetMapView();
    });
    return container;
  }
});
new ResetZoomControl().addTo(map);

const MapLayerControl = L.Control.extend({
  options: { position: "topleft" },
  onAdd() {
    const container = L.DomUtil.create("div", "leaflet-bar leaflet-control leaflet-layer-bar");
    layerControlEl = container;

    const btn = L.DomUtil.create("a", "leaflet-layer-toggle", container);
    btn.href = "#";
    btn.title = "Switch map layer";
    btn.setAttribute("role", "button");
    btn.setAttribute("aria-label", "Switch map layer");
    btn.setAttribute("aria-haspopup", "true");
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/></svg>`;

    const menu = L.DomUtil.create("div", "map-layer-menu", container);
    menu.hidden = true;
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Map view");
    menu.innerHTML = `
      <div class="px-2 pt-1 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-slate-400">Map View</div>
      ${Object.entries(BASEMAPS).map(([key, cfg]) => `
        <button type="button" role="menuitemradio" aria-checked="${key === activeBasemap}" data-basemap="${key}"
          class="map-layer-opt ${key === activeBasemap ? "is-active" : ""}">
          <span class="min-w-0">
            <span class="block leading-tight">${esc(cfg.label)}</span>
            <span class="block text-[10px] font-normal text-slate-400 leading-tight">${esc(cfg.subtitle)}</span>
          </span>
        </button>
      `).join("")}
    `;

    L.DomEvent.disableClickPropagation(container);
    L.DomEvent.disableScrollPropagation(container);

    L.DomEvent.on(btn, "click", e => {
      L.DomEvent.preventDefault(e);
      L.DomEvent.stopPropagation(e);
      const nextOpen = menu.hidden;
      menu.hidden = !nextOpen;
      container.classList.toggle("is-open", nextOpen);
      document.body?.classList?.toggle("has-layer-menu-open", nextOpen);
      btn.setAttribute("aria-expanded", String(nextOpen));
      if (nextOpen) {
        const legend = $("legendCard");
        if (legend) {
          legend.classList.remove("is-open");
          legend.setAttribute("aria-expanded", "false");
        }
      }
    });

    menu.querySelectorAll(".map-layer-opt").forEach(opt => {
      L.DomEvent.on(opt, "click", e => {
        L.DomEvent.preventDefault(e);
        L.DomEvent.stopPropagation(e);
        setBasemap(opt.dataset.basemap, true);
        closeLayerMenu();
      });
    });

    return container;
  }
});
new MapLayerControl().addTo(map);
requestAnimationFrame(syncMapControlOffset);

const markersLayer = L.layerGroup().addTo(map);

function createMarkerIcon(tone = "default", isActive = false, locId = "") {
  const cls = isActive ? "is-active" : `tone-${tone}`;
  return L.divIcon({
    className: "map-node-wrap",
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -10],
    html: `<span class="map-node ${cls}" data-pin-loc-id="${esc(locId)}" title="Click to view · Drag to Compare"></span>`
  });
}

function createRegionClusterIcon(regionName, count, isItemMode) {
  const unitLabel = isItemMode ? "matching location" : "procuring location";
  return L.divIcon({
    className: "region-cluster-wrap",
    iconSize: [0, 0],
    iconAnchor: [0, 0],
    html: `<button type="button" class="region-cluster-btn" title="Zoom into ${esc(regionName)} (${num(count)} ${unitLabel}${count === 1 ? "" : "s"})" aria-label="Zoom to ${esc(regionName)}, ${num(count)} locations">
      <span class="region-cluster-name">${esc(regionName)}</span>
      <span class="region-cluster-sep" aria-hidden="true">·</span>
      <span class="region-cluster-count">${num(count)}</span>
    </button>`
  });
}

function getPopupCenteredLatLng(latLng, zoom = map.getZoom(), popHeight = 320) {
  const mapSize = map.getSize();
  const isDesktop = window.innerWidth >= 1024;
  const rightInset = isDesktop && !state.railCollapsed
    ? (($("rightRail")?.offsetWidth || 390) + 14)
    : 0;
  const topRect = $("top-left")?.getBoundingClientRect();
  const topInset = Math.min(140, Math.max(16, Math.round((topRect?.bottom || 96) + 12)));

  // Center popup horizontally in the unobstructed area to the left of the right rail
  const xOffset = Math.round(rightInset / 2);

  // Center popup vertically between the top search bar and the bottom edge
  const openCenterY = topInset + Math.max(0, mapSize.y - topInset - 20) / 2;
  const desiredMarkerY = Math.min(mapSize.y - 28, Math.round(openCenterY + popHeight / 2 + 12));
  const yOffset = Math.max(0, desiredMarkerY - Math.round(mapSize.y / 2));

  const targetPt = map.project(latLng, zoom).add([xOffset, -yOffset]);
  return map.unproject(targetPt, zoom);
}

function moveMapSmoothly(targetLl, targetZoom) {
  const curZoom = map.getZoom();
  const zoomDiff = Math.abs(targetZoom - curZoom);
  const mapSize = map.getSize();
  const curPt = map.project(map.getCenter(), targetZoom);
  const nextPt = map.project(targetLl, targetZoom);
  const pixelDist = curPt.distanceTo(nextPt);

  if (zoomDiff === 0 && pixelDist < 12) return;

  map.stop();
  const isLongJump = zoomDiff > 2 || pixelDist > Math.max(mapSize.x, mapSize.y) * 1.8;
  if (reduceMotion || isLongJump) {
    map.setView(targetLl, targetZoom, { animate: false });
  } else if (zoomDiff > 0) {
    map.setView(targetLl, targetZoom, { animate: true, duration: 0.35 });
  } else {
    map.panTo(targetLl, { animate: true, duration: 0.35 });
  }
}

function centerPopupOnMap(marker, popup, zoom = map.getZoom()) {
  const popHeight = popup?.getElement()?.offsetHeight || 320;
  const targetLl = getPopupCenteredLatLng(marker.getLatLng(), zoom, popHeight);
  moveMapSmoothly(targetLl, zoom);
}

function focusLocation(id) {
  if (window.innerWidth < 1024 && typeof window.scrollTo === "function") {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }
  const locId = String(id ?? "");
  const marker = markersById[locId];
  const targetZoom = Math.max(map.getZoom(), 14);

  if (marker) {
    if (marker.isPopupOpen()) {
      marker._targetZoom = targetZoom;
      centerPopupOnMap(marker, marker.getPopup(), targetZoom);
      return;
    }
    marker._pendingZoom = targetZoom;
    marker.openPopup();
    return;
  }

  // If currently in region-cluster view, jump directly to popup-centered coordinates
  // so zoomend mounts individual pins without a flyTo white-flash or double pan
  const feat = featureById[locId];
  if (!feat) return;
  const [lon, lat] = feat.geometry?.coordinates || [];
  if (lat == null || lon == null) return;

  pendingFocusId = locId;
  state.activeLocationId = locId;
  const targetLl = getPopupCenteredLatLng(L.latLng(lat, lon), targetZoom, 320);
  moveMapSmoothly(targetLl, targetZoom);
}

function shouldShowRegionClusters() {
  return map.getZoom() <= REGION_CLUSTER_MAX_ZOOM;
}

function resolveNonOverlappingClusterPoints(clusterList) {
  if (!clusterList.length || typeof map.latLngToLayerPoint !== "function") return clusterList;
  const placed = [];
  const sorted = [...clusterList].sort((a, b) => b.lat - a.lat || a.lon - b.lon);

  sorted.forEach(item => {
    const pt = map.latLngToLayerPoint([item.lat, item.lon]);
    const estWidth = Math.max(66, item.regName.length * 6.5 + 32);
    const estHeight = 26;
    let x = pt.x;
    let y = pt.y;

    for (let iter = 0; iter < 16; iter++) {
      let moved = false;
      for (const other of placed) {
        const dx = x - other.x;
        const dy = y - other.y;
        const minW = (estWidth + other.w) / 2 + 4;
        const minH = (estHeight + other.h) / 2 + 3;
        if (Math.abs(dx) < minW && Math.abs(dy) < minH) {
          const overlapY = minH - Math.abs(dy);
          const overlapX = minW - Math.abs(dx);
          if (overlapY <= overlapX) {
            y += (dy >= 0 ? 1 : -1) * (overlapY + 1);
          } else {
            x += (dx >= 0 ? 1 : -1) * (overlapX + 2);
          }
          moved = true;
        }
      }
      if (!moved) break;
    }

    const adjusted = map.layerPointToLatLng([x, y]);
    placed.push({ ...item, x, y, w: estWidth, h: estHeight, displayLat: adjusted.lat, displayLon: adjusted.lng });
  });

  return placed;
}

function renderMapMarkers() {
  markersLayer.clearLayers();
  markersById = {};
  isClusterMode = shouldShowRegionClusters();

  syncModeAndLegend(lastIsItemMode, lastItemQuery);

  if (!lastFeatures.length) return;

  if (isClusterMode) {
    const groups = new Map();
    lastFeatures.forEach(f => {
      const p = f.properties;
      const [lon, lat] = f.geometry?.coordinates || [];
      if (lat == null || lon == null) return;
      const reg = getLocationRegion(p);
      if (!groups.has(reg)) groups.set(reg, []);
      groups.get(reg).push({ f, p, lat, lon });
    });

    const clusters = [];
    groups.forEach((entries, regName) => {
      let sumLat = 0;
      let sumLon = 0;
      const latLngs = [];

      entries.forEach(({ lat, lon }) => {
        sumLat += lat;
        sumLon += lon;
        latLngs.push([lat, lon]);
      });

      clusters.push({
        regName,
        count: entries.length,
        lat: sumLat / entries.length,
        lon: sumLon / entries.length,
        latLngs
      });
    });

    const positioned = resolveNonOverlappingClusterPoints(clusters);
    positioned.forEach(cl => {
      const displayLat = cl.displayLat ?? cl.lat;
      const displayLon = cl.displayLon ?? cl.lon;
      const clusterMarker = L.marker([displayLat, displayLon], {
        icon: createRegionClusterIcon(cl.regName, cl.count, lastIsItemMode),
        zIndexOffset: 250
      });

      clusterMarker.on("click", () => {
        const regBounds = L.latLngBounds(cl.latLngs).pad(0.15);
        const fitZoom = Math.max(10, Math.min(13, map.getBoundsZoom(regBounds)));
        map.setView(regBounds.getCenter(), fitZoom, { animate: !reduceMotion, duration: 0.4 });
      });

      clusterMarker.addTo(markersLayer);
    });
    return;
  }

  // Individual agency pins view
  let globalMin = Infinity;
  let globalMax = -Infinity;
  if (lastIsItemMode) {
    lastFeatures.forEach(f => {
      const p = f.properties;
      if (p.min_unit != null && p.min_unit > 0 && p.min_unit < globalMin) globalMin = p.min_unit;
      if (p.max_unit != null && p.max_unit > 0 && p.max_unit > globalMax) globalMax = p.max_unit;
    });
  }

  const getTone = p => {
    if (lastIsItemMode && globalMin !== Infinity && globalMax !== -Infinity && globalMin !== globalMax) {
      if (p.min_unit != null && p.min_unit === globalMin) return "low";
      if (p.max_unit != null && p.max_unit === globalMax) return "high";
    }
    return "default";
  };

  lastFeatures.forEach(f => {
    const p = f.properties;
    const [lon, lat] = f.geometry?.coordinates || [];
    if (lat == null || lon == null) return;

    const tone = getTone(p);
    const isActive = state.activeLocationId === p.id;
    const zOff = isActive ? 1000 : (tone !== "default" ? 500 : 0);

    const marker = L.marker([lat, lon], {
      icon: createMarkerIcon(tone, isActive, p.id),
      zIndexOffset: zOff,
      riseOnHover: true
    });

    marker.bindPopup(
      () => (lastIsItemMode ? buildItemPopupHTML(p) : buildAgencyPopupHTML(p)),
      { minWidth: 280, maxWidth: 360, autoPan: false }
    );

    marker.on("click", () => {
      if (suppressNextPinClick) {
        suppressNextPinClick = false;
        return;
      }
      if (!marker.isPopupOpen()) {
        marker.openPopup();
      }
    });

    marker.on("popupopen", e => {
      state.activeLocationId = p.id;
      marker.setIcon(createMarkerIcon(tone, true, p.id));
      marker.setZIndexOffset(1000);

      const targetZoom = marker._pendingZoom || map.getZoom();
      marker._pendingZoom = null;
      marker._targetZoom = targetZoom;

      if (lastIsItemMode) {
        loadItemPopupLines(p, marker, e.popup, lastItemQuery);
      } else {
        loadAgencyPopupLines(p, marker, e.popup);
      }
      centerPopupOnMap(marker, e.popup, targetZoom);
    });

    marker.on("popupclose", () => {
      if (state.activeLocationId === p.id) state.activeLocationId = null;
      marker.setIcon(createMarkerIcon(tone, false, p.id));
      marker.setZIndexOffset(tone !== "default" ? 500 : 0);
    });

    marker.addTo(markersLayer);
    markersById[p.id] = marker;
  });

  if (pendingFocusId != null && markersById[pendingFocusId]) {
    const targetId = pendingFocusId;
    pendingFocusId = null;
    markersById[targetId].openPopup();
  }
}

map.on("zoomend", () => {
  const nextCluster = shouldShowRegionClusters();
  if (nextCluster) {
    map.closePopup();
  }
  if (nextCluster !== isClusterMode || nextCluster) {
    renderMapMarkers();
  }
});

// =========================================================================
// 4. Recent Searches, Filter Controls, UNSPSC Dropdown & Budget Slider
// =========================================================================
function loadRecentSearches() {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_STORAGE_KEY);
    if (!raw) return [...DEFAULT_RECENT_SEARCHES];
    const arr = JSON.parse(raw);
    const clean = Array.isArray(arr) ? arr.filter(x => typeof x === "string" && x.trim().length >= 2) : [];
    return clean.length ? clean : [...DEFAULT_RECENT_SEARCHES];
  } catch {
    return [...DEFAULT_RECENT_SEARCHES];
  }
}

function recordRecentSearch(rawSearch) {
  const terms = String(rawSearch || "")
    .split(",")
    .map(t => t.trim())
    .filter(t => t.length >= 2);
  if (!terms.length) return;

  const existing = loadRecentSearches();
  let updated = [...existing];
  for (let i = terms.length - 1; i >= 0; i--) {
    const term = terms[i];
    const lower = term.toLowerCase();
    updated = [term, ...updated.filter(x => x.toLowerCase() !== lower)];
  }
  updated = updated.slice(0, MAX_RECENT_CHIPS);
  try {
    localStorage.setItem(RECENT_SEARCH_STORAGE_KEY, JSON.stringify(updated));
  } catch {}
  renderQuickChips();
}

function renderQuickChips() {
  const listEl = $("quickChipsList");
  const labelEl = $("quickChipsLabel");
  if (!listEl || !labelEl) return;

  labelEl.textContent = "Recent:";
  const recent = loadRecentSearches();

  listEl.innerHTML = recent.map(term => {
    const display = term.length > MAX_CHIP_TERM_LEN
      ? term.slice(0, MAX_CHIP_TERM_LEN - 1) + "…"
      : term;
    const isMono = /^\d+$/.test(term);
    return `<button type="button" data-chip="${esc(term)}" title="${esc(term)}"
      class="quick-chip glass-panel text-[11px] ${isMono ? "font-mono" : "font-medium"} px-2.5 py-0.5 rounded-full text-slate-700 dark:text-slate-200 hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition shrink-0">${esc(display)}</button>`;
  }).join("");

  listEl.querySelectorAll(".quick-chip").forEach(chip => {
    chip.addEventListener("click", e => {
      if (listEl._suppressChipClick) {
        e.preventDefault();
        return;
      }
      const clickedVal = chip.dataset.chip || "";
      const isAlreadyActive = state.search.trim().toLowerCase() === clickedVal.toLowerCase();
      const nextVal = isAlreadyActive ? "" : clickedVal;
      state.search = nextVal;
      setVal("omniSearch", nextVal);
      setHidden("clearSearchBtn", !nextVal);
      syncQuickChips();
      closeSuggestions();
      clearTimeout(commitTimer);
      clearTimeout(refreshTimer);
      refresh(true);
    });
  });

  syncQuickChips();
  requestAnimationFrame(() => {
    syncQuickChipsFade();
    syncMapControlOffset();
  });
}

function syncQuickChipsFade() {
  const listEl = $("quickChipsList");
  if (!listEl) return;
  const maxScroll = Math.max(0, (listEl.scrollWidth || 0) - (listEl.clientWidth || 0));
  const left = listEl.scrollLeft || 0;
  listEl.classList.toggle("can-scroll-left", maxScroll > 2 && left > 4);
  listEl.classList.toggle("can-scroll-right", maxScroll > 2 && left < maxScroll - 4);
}

(() => {
  const listEl = $("quickChipsList");
  if (!listEl) return;

  listEl.addEventListener("wheel", e => {
    if ((listEl.scrollWidth || 0) <= (listEl.clientWidth || 0)) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!delta) return;
    e.preventDefault();
    listEl.scrollLeft += delta;
    syncQuickChipsFade();
  }, { passive: false });

  listEl.addEventListener("scroll", syncQuickChipsFade, { passive: true });

  let dragStartX = 0;
  let dragStartScroll = 0;
  let dragging = false;
  let moved = false;

  listEl.addEventListener("pointerdown", e => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if ((listEl.scrollWidth || 0) <= (listEl.clientWidth || 0)) return;
    dragging = true;
    moved = false;
    dragStartX = e.clientX;
    dragStartScroll = listEl.scrollLeft || 0;
  });

  window.addEventListener("pointermove", e => {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    if (Math.abs(dx) >= 6) {
      moved = true;
      listEl.classList.add("is-dragging");
    }
    if (moved) {
      listEl.scrollLeft = dragStartScroll - dx;
      syncQuickChipsFade();
    }
  });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    listEl.classList.remove("is-dragging");
    if (moved) {
      listEl._suppressChipClick = true;
      setTimeout(() => { listEl._suppressChipClick = false; }, 0);
    }
  };
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
})();

function syncQuickChips() {
  const cur = state.search.trim().toLowerCase();
  document.querySelectorAll(".quick-chip").forEach(chip => {
    const val = (chip.dataset.chip || "").toLowerCase();
    const active = Boolean(cur) && val === cur;
    chip.classList.toggle("is-active", active);
    chip.classList.toggle("text-slate-700", !active);
    chip.classList.toggle("dark:text-slate-200", !active);
    chip.setAttribute("aria-pressed", String(active));
  });
}

function buildAgencyMeta(filtersData) {
  agencyMeta = {};
  (filtersData?.agencies || []).forEach(a => {
    if (a?.name) {
      agencyMeta[a.name] = {
        city: a.city || "",
        province: a.province || "",
        region: a.region || ""
      };
    }
  });
}

function populateFilterControls() {
  if (!FILTERS) return;

  const regions = FILTERS.regions || [];
  const provinces = (FILTERS.provinces || []).filter(p => !state.region || p.region === state.region);
  const cities = (FILTERS.cities || []).filter(c =>
    (!state.region || c.region === state.region) &&
    (!state.province || c.province === state.province)
  );

  const fillSelect = (id, list, placeholder, current) => {
    const el = $(id);
    if (!el) return "";
    const optionsHtml = `<option value="">${placeholder}</option>` + list.map(item => {
      const val = typeof item === "object" ? item.name : item;
      return `<option value="${esc(val)}">${esc(smartCase(val))}</option>`;
    }).join("");
    el.innerHTML = optionsHtml;
    const valid = list.some(item => (typeof item === "object" ? item.name : item) === current);
    el.value = valid ? current : "";
    return el.value;
  };

  state.region = fillSelect("fRegion", regions, "All Regions", state.region);
  state.province = fillSelect("fProvince", provinces, "All Provinces", state.province);
  state.city = fillSelect("fCity", cities, "All Cities", state.city);

  // Clean Alphabetical Category <select> (UNSPSC-backed, no leading numeric codes)
  const catSelect = $("fCategory");
  if (catSelect) {
    const resolvedCats = (FILTERS.categories || [])
      .map(resolveUnspscMeta)
      .map(c => ({
        ...c,
        cleanLabel: String(c.unspsc_family || smartCase(c.name)).replace(/^\d{6,8}\s*[-–·:]\s*/g, "").trim()
      }))
      .sort((a, b) => a.cleanLabel.localeCompare(b.cleanLabel, undefined, { sensitivity: "base" }));

    const totalAll = resolvedCats.reduce((sum, c) => sum + c.n, 0);
    // let html = `<option value="">All Categories (${num(totalAll)})</option>`;
    let html = `<option value="">All Categories</option>`;
    const validValues = new Set([""]);

    resolvedCats.forEach(c => {
      validValues.add(c.name);
      // html += `<option value="${esc(c.name)}">${esc(c.cleanLabel)} (${num(c.n)})</option>`;
      html += `<option value="${esc(c.name)}">${esc(c.cleanLabel)}</option>`;
    });

    catSelect.innerHTML = html;
    if (!validValues.has(state.category)) {
      state.category = "";
    }
    catSelect.value = state.category;
  }

  countActiveFilters();
}

function countActiveFilters() {
  let n = 0;
  if (state.region) n++;
  if (state.province) n++;
  if (state.city) n++;
  if (state.category) n++;
  if (state.minBudget > BUDGET_MIN || state.maxBudget < BUDGET_MAX) n++;
  const badge = $("filterBadge");
  if (badge) {
    badge.textContent = String(n);
    badge.hidden = n === 0;
  }
}

function formatNumberWithCommas(val) {
  return Number(val).toLocaleString("en-PH", { maximumFractionDigits: 0 });
}

function parseBudgetInputVal(val, fallback = 0) {
  const digits = String(val ?? "").replace(/\D/g, "");
  if (!digits) return fallback;
  const n = Number(digits);
  return Number.isNaN(n) ? fallback : n;
}

function formatBudgetInputSmooth(inputEl) {
  if (!inputEl) return null;
  const raw = String(inputEl.value ?? "");
  const caret = typeof inputEl.selectionStart === "number" ? inputEl.selectionStart : raw.length;
  let digitsBeforeCaret = 0;
  for (let i = 0; i < caret && i < raw.length; i++) {
    if (/\d/.test(raw[i])) digitsBeforeCaret++;
  }

  let digits = raw.replace(/\D/g, "");
  if (!digits) {
    inputEl.value = "";
    return null;
  }

  let numeric = Number(digits);
  if (numeric > BUDGET_MAX) {
    numeric = BUDGET_MAX;
  }
  const formatted = formatNumberWithCommas(numeric);
  inputEl.value = formatted;

  if (typeof inputEl.setSelectionRange === "function") {
    let seen = 0;
    let nextPos = formatted.length;
    for (let i = 0; i < formatted.length; i++) {
      if (/\d/.test(formatted[i])) seen++;
      if (seen >= digitsBeforeCaret) {
        nextPos = digitsBeforeCaret === 0 ? 0 : i + 1;
        break;
      }
    }
    if (digitsBeforeCaret === 0) nextPos = 0;
    inputEl.setSelectionRange(nextPos, nextPos);
  }
  return numeric;
}

function snapToBudgetGuidepost(val) {
  for (const gp of BUDGET_GUIDEPOSTS) {
    if (Math.abs(val - gp) <= BUDGET_SNAP_THRESHOLD) return gp;
  }
  return Math.max(BUDGET_MIN, Math.min(BUDGET_MAX, Math.round(val / 1000) * 1000));
}

function syncSliderUI(snap = false, activeHandle = null, preserveFocusedInput = false) {
  const minSliderEl = $("minSlider");
  const maxSliderEl = $("maxSlider");
  if (!minSliderEl || !maxSliderEl) return;

  let min = Number(minSliderEl.value);
  let max = Number(maxSliderEl.value);
  if (Number.isNaN(min)) min = BUDGET_MIN;
  if (Number.isNaN(max)) max = BUDGET_MAX;

  min = Math.max(BUDGET_MIN, Math.min(BUDGET_MAX - BUDGET_MIN_GAP, min));
  max = Math.min(BUDGET_MAX, Math.max(BUDGET_MIN + BUDGET_MIN_GAP, max));

  if (snap) {
    if (activeHandle === "min") {
      min = snapToBudgetGuidepost(min);
    } else if (activeHandle === "max") {
      max = snapToBudgetGuidepost(max);
    } else {
      min = snapToBudgetGuidepost(min);
      max = snapToBudgetGuidepost(max);
    }
  }

  // Enforce strict minimum gap of ₱1,000 so handles never overlap or lock up
  if (activeHandle === "min") {
    min = Math.max(BUDGET_MIN, Math.min(min, max - BUDGET_MIN_GAP));
    if (max < min + BUDGET_MIN_GAP) max = Math.min(BUDGET_MAX, min + BUDGET_MIN_GAP);
  } else if (activeHandle === "max") {
    max = Math.min(BUDGET_MAX, Math.max(max, min + BUDGET_MIN_GAP));
    if (min > max - BUDGET_MIN_GAP) min = Math.max(BUDGET_MIN, max - BUDGET_MIN_GAP);
  } else if (min > max - BUDGET_MIN_GAP) {
    min = Math.max(BUDGET_MIN, max - BUDGET_MIN_GAP);
    if (max - min < BUDGET_MIN_GAP) {
      max = Math.min(BUDGET_MAX, min + BUDGET_MIN_GAP);
    }
  }

  minSliderEl.value = String(min);
  maxSliderEl.value = String(max);
  minSliderEl.style.zIndex = min > BUDGET_MAX / 2 ? "4" : "2";
  maxSliderEl.style.zIndex = min > BUDGET_MAX / 2 ? "2" : "4";

  state.minBudget = min;
  state.maxBudget = max;
  if (!preserveFocusedInput || document.activeElement !== $("minInput")) {
    setVal("minInput", formatNumberWithCommas(min));
  }
  if (!preserveFocusedInput || document.activeElement !== $("maxInput")) {
    setVal("maxInput", formatNumberWithCommas(max));
  }

  const pctMin = (min / BUDGET_MAX) * 100;
  const pctMax = (max / BUDGET_MAX) * 100;
  const fill = $("rangeFill");
  if (fill) {
    fill.style.left = `${pctMin}%`;
    fill.style.right = `${100 - pctMax}%`;
  }

  setText(
    "budgetReadout",
    `₱${formatNumberWithCommas(min)} – ${max >= BUDGET_MAX ? "₱10,000,000+" : "₱" + formatNumberWithCommas(max)}`
  );

  countActiveFilters();
}

function filterParams(forItems) {
  const p = new URLSearchParams();
  if (state.region) p.set("region", state.region);
  if (state.province) p.set("province", state.province);
  if (state.city) p.set("city", state.city);
  if (state.category) p.set("category", state.category);

  if (state.minBudget > BUDGET_MIN) {
    p.set("min_budget", String(state.minBudget));
  } else if (forItems) {
    p.set("min_budget", String(state.minBudget));
  }
  if (state.maxBudget < BUDGET_MAX) {
    p.set("max_budget", String(state.maxBudget));
  }
  return p;
}

function saveFilterState() {
  try {
    sessionStorage.setItem(FILTER_STORAGE_KEY, JSON.stringify({
      search: state.search,
      region: state.region,
      province: state.province,
      city: state.city,
      category: state.category,
      minBudget: state.minBudget,
      maxBudget: state.maxBudget
    }));
  } catch {}
}

function restoreFilterState() {
  try {
    const raw = sessionStorage.getItem(FILTER_STORAGE_KEY);
    if (!raw) return;
    const s = JSON.parse(raw);

    if (typeof s.search === "string") {
      state.search = s.search;
      setVal("omniSearch", s.search);
      setHidden("clearSearchBtn", !s.search);
    }
    if (typeof s.region === "string") state.region = s.region;
    if (typeof s.province === "string") state.province = s.province;
    if (typeof s.city === "string") state.city = s.city;
    if (typeof s.category === "string") state.category = s.category;
    if (s.minBudget != null) {
      setVal("minSlider", String(Math.min(BUDGET_MAX - BUDGET_MIN_GAP, Math.max(BUDGET_MIN, Number(s.minBudget) || 0))));
    }
    if (s.maxBudget != null) {
      setVal("maxSlider", String(Math.min(BUDGET_MAX, Math.max(BUDGET_MIN + BUDGET_MIN_GAP, Number(s.maxBudget) || BUDGET_MAX))));
    }

    syncSliderUI(false);
    populateFilterControls();
    syncQuickChips();
  } catch {}
}

// =========================================================================
// 5. Legend, Benchmark Summary, Sorting & Ranked Location Cards
// =========================================================================
function isReferenceSearch(q) {
  const s = String(q || "").trim();
  if (!s) return false;
  return /^(?:(?:bid|award|ref(?:erence)?)\s*[:\-#]?\s*)?\d[\d\s\-]{2,}$/i.test(s);
}

function syncModeAndLegend(isItemMode, searchLabel = "") {
  const isRef = isReferenceSearch(searchLabel);

  if (isRef) {
    setText("modeLabel", "View by: Award ID");
    setHTML("legendItems", `
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-blue-600 inline-block shrink-0"></i> Matched</span>
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-amber-500 inline-block shrink-0"></i> Selected</span>
    `);
    return;
  }

  if (isItemMode) {
    setText("modeLabel", "View by: Item");
    setHTML("legendItems", `
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-emerald-600 inline-block shrink-0"></i> Lowest</span>
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-blue-600 inline-block shrink-0"></i> Typical</span>
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-rose-600 inline-block shrink-0"></i> Highest</span>
      <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-amber-500 inline-block shrink-0"></i> Selected</span>
    `);
    return;
  }

  setText("modeLabel", "View by: Agency Location");
  setHTML("legendItems", isClusterMode
    ? `<span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-blue-600 inline-block shrink-0"></i> Region</span>
       <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-amber-500 inline-block shrink-0"></i> Selected</span>`
    : `<span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-blue-600 inline-block shrink-0"></i> Agency</span>
       <span class="inline-flex items-center gap-1.5 whitespace-nowrap"><i class="w-2 h-2 rounded-full bg-amber-500 inline-block shrink-0"></i> Selected</span>`);
}

function renderBenchmarkSummary(summary) {
  lastSummaryData = summary;
  const sec = $("benchmarkSection");
  if (!sec) return;

  const data = {
    per_item: (summary && summary.per_item) || { available: 0, national: null, regions: [] },
    whole_lot: (summary && summary.whole_lot) || { available: 0, national: null, regions: [] }
  };

  const perCount = data.per_item.available || 0;
  const lotCount = data.whole_lot.available || 0;
  setText("countPerItem", num(perCount));
  setText("countWholeLot", num(lotCount));

  if (!perCount && !lotCount) {
    sec.hidden = true;
    return;
  }

  if (state.summaryBasis === "per_item" && !perCount && lotCount) {
    state.summaryBasis = "whole_lot";
  } else if (state.summaryBasis === "whole_lot" && !lotCount && perCount) {
    state.summaryBasis = "per_item";
  }

  document.querySelectorAll(".basis-tab").forEach(btn => {
    const isThis = btn.dataset.basis === state.summaryBasis;
    const disabled = (btn.dataset.basis === "per_item" && !perCount) || (btn.dataset.basis === "whole_lot" && !lotCount);
    btn.disabled = disabled;
    btn.className = isThis
      ? "basis-tab px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm transition"
      : "basis-tab px-2.5 py-1 rounded-lg text-slate-600 dark:text-slate-400 disabled:opacity-40 transition";
  });

  const active = data[state.summaryBasis];
  const priceKey = state.summaryBasis === "per_item" ? "unit_budget" : "item_budget";
  const nat = active.national || {};
  const lo = nat.lowest;
  const hi = nat.highest;

  sec.hidden = false;

  const kpiBtn = (entry, label, val, toneClass) => {
    if (entry && entry.address_id != null) {
      return `<button type="button" data-focus-id="${esc(entry.address_id)}" title="Focus ${esc(smartCase(entry.entity))} on map"
        class="rounded-xl ${toneClass} p-2 text-left hover:scale-[1.02] transition">
        <span class="text-[10px] font-bold uppercase block opacity-80">${label}</span>
        <strong class="text-xs font-extrabold block truncate">${val}</strong>
      </button>`;
    }
    return `<div class="rounded-xl ${toneClass} p-2 text-left">
      <span class="text-[10px] font-bold uppercase block opacity-80">${label}</span>
      <strong class="text-xs font-extrabold block truncate">${val}</strong>
    </div>`;
  };

  setHTML("kpiStrip",
    kpiBtn(lo, "Lowest", lo ? pesoShort(lo[priceKey]) : "n/a",
      "bg-emerald-50/90 dark:bg-emerald-500/15 border border-emerald-200/70 dark:border-emerald-500/30 text-emerald-900 dark:text-emerald-100") +
    kpiBtn(null, "Median", nat.median != null ? pesoShort(nat.median) : "n/a",
      "bg-white dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 text-slate-900 dark:text-white") +
    kpiBtn(hi, "Highest", hi ? pesoShort(hi[priceKey]) : "n/a",
      "bg-rose-50/90 dark:bg-rose-500/15 border border-rose-200/70 dark:border-rose-500/30 text-rose-900 dark:text-rose-100")
  );

  const extremeCard = (entry, isLow) => {
    if (!entry) return "";
    const agency = smartCase(entry.entity) || "Agency";
    const itemLabel = smartCase(entry.item) || "Item";
    const region = entry.region || "Unspecified region";
    const badgeText = isLow
      ? (state.summaryBasis === "per_item" ? "Lowest / Unit" : "Smallest Lot")
      : (state.summaryBasis === "per_item" ? "Highest / Unit" : "Largest Lot");
    return `<button type="button" data-focus-id="${esc(entry.address_id)}"
      class="w-full rounded-xl bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/80 p-2.5 text-left hover:border-blue-400 transition block">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${isLow ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300" : "bg-rose-50 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"}">${badgeText}</span>
        <strong class="text-xs font-bold text-slate-900 dark:text-white">${peso(entry[priceKey])}</strong>
      </div>
      <p class="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate mt-1">${esc(agency)}</p>
      <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate">${esc(itemLabel)} · ${num(entry.quantity)} ${esc(entry.uom || "")} (${esc(region)})</p>
      <p class="text-[10px] font-sans tabular-nums text-slate-400 mt-0.5 truncate">${sumRefText(entry)}</p>
    </button>`;
  };

  const showBothExtremes = lo && hi && (lo.address_id !== hi.address_id || lo[priceKey] !== hi[priceKey]);
  setHTML("extremeCards", extremeCard(lo, true) + (showBothExtremes ? extremeCard(hi, false) : ""));

  const regions = active.regions || [];
  const regDetails = $("regionalDetails");
  if (regDetails) {
    if (!regions.length) {
      regDetails.hidden = true;
    } else {
      regDetails.hidden = false;
      const globalLoVal = lo && typeof lo[priceKey] === "number" ? lo[priceKey] : null;
      const globalHiVal = hi && typeof hi[priceKey] === "number" ? hi[priceKey] : null;
      const globalSpan = (globalLoVal != null && globalHiVal != null && globalHiVal > globalLoVal)
        ? globalHiVal - globalLoVal
        : 0;
      const maxMed = Math.max(...regions.map(r => Number(r.median) || 0), 1);

      setText("regionalSummaryTitle", `Regional breakdown (${regions.length} region${regions.length === 1 ? "" : "s"})`);
      setHTML("regionalBars", regions.map(rg => {
        const rLo = rg.lowest && typeof rg.lowest[priceKey] === "number" ? rg.lowest[priceKey] : null;
        const rHi = rg.highest && typeof rg.highest[priceKey] === "number" ? rg.highest[priceKey] : null;

        let barHtml;
        if (globalSpan > 0 && rLo != null && rHi != null) {
          const leftPct = Math.max(0, Math.min(100, ((rLo - globalLoVal) / globalSpan) * 100));
          const rightPct = Math.max(0, Math.min(100 - leftPct, 100 - ((rHi - globalLoVal) / globalSpan) * 100));
          const widthPct = Math.max(8, 100 - leftPct - rightPct);
          barHtml = `<div class="reg-range-track"><span class="reg-range-fill" style="left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%"></span></div>`;
        } else {
          const pct = Math.max(12, Math.round(((Number(rg.median) || 0) / maxMed) * 100));
          barHtml = `<div class="reg-range-track"><span class="reg-range-fill" style="left:0%;width:${pct}%"></span></div>`;
        }

        const lowChip = rg.lowest?.address_id != null
          ? `<button type="button" data-focus-id="${esc(rg.lowest.address_id)}" title="Lowest in ${esc(rg.region)}: ${peso(rLo)}"
               class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 text-[10px] font-sans font-medium tabular-nums hover:underline">Low ${pesoShort(rLo)}</button>`
          : "";
        const highChip = rg.highest?.address_id != null
          ? `<button type="button" data-focus-id="${esc(rg.highest.address_id)}" title="Highest in ${esc(rg.region)}: ${peso(rHi)}"
               class="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300 text-[10px] font-sans font-medium tabular-nums hover:underline">High ${pesoShort(rHi)}</button>`
          : "";

        return `<div class="space-y-1">
          <div class="flex items-center justify-between gap-2 text-[11px]">
            <span class="font-medium text-slate-700 dark:text-slate-200 truncate">${esc(rg.region)} <span class="text-slate-400 font-normal">(${num(rg.count)})</span></span>
            <span class="font-sans font-medium tabular-nums text-slate-900 dark:text-white shrink-0" title="Regional median">${pesoShort(rg.median)}</span>
          </div>
          ${barHtml}
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] text-slate-400">${num(rg.count)} line${rg.count === 1 ? "" : "s"} · median</span>
            <div class="flex items-center gap-1">${lowChip}${highChip}</div>
          </div>
        </div>`;
      }).join(""));
    }
  }

  setText(
    "benchmarkFootnote",
    state.summaryBasis === "per_item"
      ? "Unit estimates derived from independent line-item budgets."
      : "Whole-lot contract totals; not divided by unit quantity."
  );
}

// =========================================================================
// 5B. Right Sidebar Card Sorting
// =========================================================================
function renderSortPills() {
  document.querySelectorAll(".sort-pill").forEach(btn => {
    const key = btn.dataset.sort;
    const isActive = state.sortBy === key;
    const dir = state.sortDirs[key];
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-pressed", String(isActive));

    if (key === "price") {
      btn.textContent = dir === "asc" ? "Price ↑" : "Price ↓";
      btn.title = dir === "asc" ? "Price: Low to High" : "Price: High to Low";
    } else if (key === "type") {
      btn.textContent = dir === "per_item" ? "Per Item" : "Whole Lot";
      btn.title = dir === "per_item" ? "Prioritize Per-Item records" : "Prioritize Whole-Lot records";
    } else if (key === "alpha") {
      btn.textContent = dir === "asc" ? "A → Z" : "Z → A";
      btn.title = dir === "asc" ? "Alphabetical A to Z" : "Alphabetical Z to A";
    } else if (key === "region") {
      btn.textContent = dir === "asc" ? "Region ↑" : "Region ↓";
      btn.title = dir === "asc" ? "Region A to Z" : "Region Z to A";
    }
  });
}

function getSortablePrice(p, isItemMode) {
  if (isItemMode) {
    if (p.n_comparable && p.median_unit != null) return Number(p.median_unit);
    if (p.n_comparable && p.min_unit != null) return Number(p.min_unit);
    if (p.lot_min != null) return Number(p.lot_min);
    return null;
  }
  return p.total_budget != null ? Number(p.total_budget) : null;
}

function sortLocationRows(rows, isItemMode) {
  const activeDir = state.sortDirs[state.sortBy];
  const dirMul = activeDir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    if (state.sortBy === "alpha") {
      const na = smartCase(a.entities || "");
      const nb = smartCase(b.entities || "");
      return dirMul * na.localeCompare(nb, undefined, { sensitivity: "base" });
    }
    if (state.sortBy === "region") {
      const ra = getLocationRegion(a);
      const rb = getLocationRegion(b);
      const cmp = dirMul * ra.localeCompare(rb, undefined, { sensitivity: "base" });
      if (cmp !== 0) return cmp;
      return smartCase(a.entities || "").localeCompare(smartCase(b.entities || ""), undefined, { sensitivity: "base" });
    }
    if (state.sortBy === "type") {
      const preferPerItem = activeDir !== "whole_lot";
      const score = p => {
        if (isItemMode) {
          return (p.n_comparable > 0) ? 1 : 0;
        }
        // Agency mode fallback: multi-contract / itemized vs single large contract
        return (Number(p.contracts) || 0) > 1 ? 1 : 0;
      };
      const sa = score(a);
      const sb = score(b);
      if (sa !== sb) return preferPerItem ? sb - sa : sa - sb;
      const pa = getSortablePrice(a, isItemMode) ?? Infinity;
      const pb = getSortablePrice(b, isItemMode) ?? Infinity;
      return pa - pb;
    }

    // Default / "price"
    const pa = getSortablePrice(a, isItemMode);
    const pb = getSortablePrice(b, isItemMode);
    if (pa == null && pb == null) return 0;
    if (pa == null) return 1;
    if (pb == null) return -1;
    if (pa !== pb) return dirMul * (pa - pb);
    return smartCase(a.entities || "").localeCompare(smartCase(b.entities || ""), undefined, { sensitivity: "base" });
  });
}

const COMPARE_CHECK_ICON = `<svg class="w-3 h-3 shrink-0" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;

function compareBtnClass(inCompare, isPopup = false) {
  const base = isPopup
    ? "pop-cmp-btn py-2 px-3 rounded-xl text-xs font-medium transition inline-flex items-center justify-center gap-1.5"
    : "px-2.5 py-1 rounded-lg text-[11px] font-medium transition shrink-0 inline-flex items-center gap-1";
  if (inCompare) {
    return `${base} border border-indigo-300 dark:border-indigo-500/40 bg-indigo-50/75 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300`;
  }
  return isPopup
    ? `${base} bg-blue-600 hover:bg-blue-700 text-white`
    : `${base} bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700`;
}

function compareBtnHTML(inCompare, isPopup = false) {
  if (inCompare) {
    return `${COMPARE_CHECK_ICON}<span>${isPopup ? "In Compare" : "Added"}</span>`;
  }
  return `<span>+ Compare</span>`;
}

function renderLocationCards() {
  renderSortPills();
  const rows = sortLocationRows(lastFeatures.map(f => f.properties), lastIsItemMode);

  if (!rows.length) {
    setHTML("locationList", `
      <div class="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
        <p class="text-sm font-semibold text-slate-800 dark:text-slate-100">No matching procurement records</p>
        <p class="text-xs text-slate-500 dark:text-slate-400">Try clearing your filters or searching for “laptop”, “printer”, or “monitor”.</p>
      </div>
    `);
    return;
  }

  setHTML("locationList", rows.map((p, idx) => {
    const inCompare = state.selectedCompare.some(s => s.id === p.id);
    const metaLabel = getLocationMeta(p);
    let priceBadge;
    if (lastIsItemMode) {
      if (p.n_comparable && p.min_unit != null) {
        const rangeStr = p.min_unit === p.max_unit
          ? peso(p.min_unit)
          : `${pesoShort(p.min_unit)} – ${pesoShort(p.max_unit)}`;
        priceBadge = `<span class="text-xs font-semibold tabular-nums text-[#047857] dark:text-emerald-300">${rangeStr} <span class="font-normal text-[10px] text-slate-500 dark:text-slate-400">/ item est.</span></span>`;
      } else {
        priceBadge = `<span class="text-xs font-semibold tabular-nums text-[#b45309] dark:text-amber-300">${lotRangeText(p)} <span class="font-normal text-[10px] text-slate-500 dark:text-slate-400">whole lot</span></span>`;
      }
    } else {
      priceBadge = `<span class="text-xs font-semibold text-blue-600 dark:text-blue-400">${num(p.contracts)} contract${p.contracts === 1 ? "" : "s"} · ${pesoShort(p.total_budget)}</span>`;
    }

    return `
      <article role="listitem" draggable="true" data-loc-id="${esc(p.id)}"
        class="loc-card group rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 p-3.5 hover:border-blue-400 dark:hover:border-blue-500 shadow-xs transition cursor-pointer">
        <div class="flex items-start gap-2.5">
          <span class="w-6 h-6 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
            ${idx + 1}
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-medium uppercase tracking-wider text-slate-400 truncate">${esc(metaLabel)}</span>
            </div>
            <h3 class="text-xs font-semibold text-slate-900 dark:text-white leading-snug group-hover:text-blue-600 dark:group-hover:text-blue-400 transition mt-0.5">
              ${esc(smartCase(p.entities))}
            </h3>
            <p class="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">${esc(p.address)}</p>
            <div class="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div class="min-w-0 truncate">${priceBadge}</div>
              <button type="button" data-compare-id="${esc(p.id)}" class="${compareBtnClass(inCompare, false)}">
                ${compareBtnHTML(inCompare, false)}
              </button>
            </div>
          </div>
        </div>
      </article>
    `;
  }).join(""));
}

// =========================================================================
// 6. Popups & Map/Rail Orchestration
// =========================================================================
function buildAgencyPopupHTML(p) {
  const inCompare = state.selectedCompare.some(s => s.id === p.id);
  const metaLabel = getLocationMeta(p);
  return `
    <div class="p-4 space-y-3">
      <div class="popup-drag-handle pr-10 cursor-grab active:cursor-grabbing" draggable="true" data-drag-loc-id="${esc(p.id)}" title="Drag header to Compare Slot A or B">
        <span class="text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">${esc(metaLabel)}</span>
        <h3 class="text-sm font-semibold text-slate-900 dark:text-white leading-snug mt-0.5">${esc(smartCase(p.entities))}</h3>
        <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">${esc(p.address)}</p>
      </div>
      <div class="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/80 rounded-xl p-2.5 text-xs">
        <div>
          <span class="text-[10px] uppercase tracking-wider text-slate-400 font-medium block">Contracts</span>
          <strong class="text-slate-900 dark:text-white font-semibold">${num(p.contracts)}</strong>
        </div>
        <div>
          <span class="text-[10px] uppercase tracking-wider text-slate-400 font-medium block">Total ABC</span>
          <strong class="text-blue-600 dark:text-blue-400 font-semibold">${pesoShort(p.total_budget)}</strong>
        </div>
      </div>
      <div>
        <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Recent Contracts</div>
        <div id="pop-lines-${esc(p.id)}" class="popup-scroll-list max-h-52 overflow-y-auto custom-scroll">
          <p class="text-xs text-slate-400 py-2">Loading contracts…</p>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-1">
        <button type="button" data-drawer-id="${esc(p.id)}"
          class="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 transition">
          View all contracts
        </button>
        <button type="button" data-cmp-id="${esc(p.id)}" class="${compareBtnClass(inCompare, true)}">
          ${compareBtnHTML(inCompare, true)}
        </button>
      </div>
    </div>
  `;
}

function buildItemPopupHTML(p) {
  const inCompare = state.selectedCompare.some(s => s.id === p.id);
  const metaLabel = getLocationMeta(p);
  const priceHeadline = p.n_comparable
    ? (p.min_unit === p.max_unit ? pesoShort(p.min_unit) : `${pesoShort(p.min_unit)}–${pesoShort(p.max_unit)}`)
    : lotRangeText(p);

  return `
    <div class="p-4 space-y-3">
      <div class="popup-drag-handle pr-10 cursor-grab active:cursor-grabbing" draggable="true" data-drag-loc-id="${esc(p.id)}" title="Drag header to Compare Slot A or B">
        <span class="text-[10px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">${esc(metaLabel)}</span>
        <h3 class="text-sm font-semibold text-slate-900 dark:text-white leading-snug mt-0.5">${esc(smartCase(p.entities))}</h3>
        <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">${esc(p.address)}</p>
      </div>
      <div class="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-800/80 rounded-xl p-2.5 text-xs">
        <div>
          <span class="text-[10px] uppercase tracking-wider text-slate-400 font-medium block">Matched Lines</span>
          <strong class="text-slate-900 dark:text-white font-semibold">${num(p.n_items)}${p.total_qty ? ` (${num(p.total_qty)} units)` : ""}</strong>
        </div>
        <div>
          <span class="text-[10px] uppercase tracking-wider text-slate-400 font-medium block">${p.n_comparable ? "Est. Unit Range" : "Whole Lot"}</span>
          <strong class="text-blue-600 dark:text-blue-400 font-semibold">${priceHeadline}</strong>
        </div>
      </div>
      <div>
        <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">Matching Item Lines</div>
        <div id="pop-lines-${esc(p.id)}" class="popup-scroll-list max-h-52 overflow-y-auto custom-scroll">
          <p class="text-xs text-slate-400 py-2">Loading matching items…</p>
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2 pt-1">
        <button type="button" data-drawer-id="${esc(p.id)}"
          class="py-2 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 transition">
          View all contracts
        </button>
        <button type="button" data-cmp-id="${esc(p.id)}" class="${compareBtnClass(inCompare, true)}">
          ${compareBtnHTML(inCompare, true)}
        </button>
      </div>
    </div>
  `;
}

function wirePopupActions(popupEl, p) {
  const drawerBtn = popupEl.querySelector("[data-drawer-id]");
  if (drawerBtn) drawerBtn.onclick = () => openContractDrawer(p);

  const cmpBtn = popupEl.querySelector("[data-cmp-id]");
  if (cmpBtn) {
    cmpBtn.onclick = () => {
      toggleCompare(p.id);
      const isSelected = state.selectedCompare.some(s => s.id === p.id);
      cmpBtn.className = compareBtnClass(isSelected, true);
      cmpBtn.innerHTML = compareBtnHTML(isSelected, true);
    };
  }

  const dragHeader = popupEl.querySelector(".popup-drag-handle");
  if (dragHeader) {
    dragHeader.addEventListener("mousedown", e => e.stopPropagation());
  }
}

async function loadAgencyPopupLines(p, marker, popup) {
  const popupEl = (popup || marker.getPopup())?.getElement();
  if (!popupEl) return;
  wirePopupActions(popupEl, p);

  const listEl = document.getElementById(`pop-lines-${p.id}`);
  if (!listEl) return;

  const qs = filterParams(false).toString();
  const cacheKey = `agency:${p.id}:${qs}`;

  const renderRows = rows => {
    if (!rows.length) {
      listEl.innerHTML = `<p class="text-xs text-slate-400 py-2">No contracts to show.</p>`;
      return;
    }
    listEl.innerHTML = rows.map(c => {
      const pub = formatDate(c.published);
      const subParts = [
        c.awardee ? `Supplier: ${smartCase(c.awardee)}` : "",
        pub ? `Published ${pub}` : ""
      ].filter(Boolean).join(" · ");
      return `
        <div class="py-2 border-b border-slate-100 dark:border-slate-800 last:border-none">
          <div class="flex items-center justify-between gap-2 mb-1">
            <div class="flex items-center gap-1 flex-wrap">${refBadgesHTML(c.bid_ref, c.award_id)}</div>
            <span class="text-xs font-bold text-slate-900 dark:text-white shrink-0">${pesoShort(c.abc)}</span>
          </div>
          <p class="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">${esc(smartCase(c.title || c.bid_ref))}</p>
          ${subParts ? `<p class="text-[10px] text-slate-500 dark:text-slate-400 mt-1">${esc(subParts)}</p>` : ""}
        </div>`;
    }).join("") +
    (p.contracts > rows.length
      ? `<p class="text-[10px] text-slate-400 pt-1.5">Showing ${rows.length} of ${num(p.contracts)} contracts</p>`
      : "");
  };

  if (popupContractsCache[cacheKey]) {
    renderRows(popupContractsCache[cacheKey]);
    return;
  }

  if (activePopupAbort) activePopupAbort.abort();
  const controller = new AbortController();
  activePopupAbort = controller;

  try {
    const pinQ = new URLSearchParams(qs);
    pinQ.set("address_id", p.id);
    pinQ.set("limit", "10");
    const res = await fetch(`/api/pin-contracts?${pinQ.toString()}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();
    popupContractsCache[cacheKey] = rows;
    renderRows(rows);
    if (marker.isPopupOpen()) {
      centerPopupOnMap(marker, popup || marker.getPopup(), marker._targetZoom || map.getZoom());
    }
  } catch (err) {
    if (err?.name === "AbortError") return;
    listEl.innerHTML = `<p class="text-xs text-rose-500 py-2">Could not load contracts.</p>`;
  }
}

async function loadItemPopupLines(p, marker, popup, itemQ) {
  const popupEl = (popup || marker.getPopup())?.getElement();
  if (!popupEl) return;
  wirePopupActions(popupEl, p);

  const listEl = document.getElementById(`pop-lines-${p.id}`);
  if (!listEl) return;

  const qs = filterParams(true).toString();
  const cacheKey = `item:${itemQ}:${p.id}:${qs}`;

  const renderLines = lines => {
    if (!lines.length) {
      listEl.innerHTML = `<p class="text-xs text-slate-400 py-2">No matching items to show.</p>`;
      return;
    }
    listEl.innerHTML = lines.slice(0, 6).map(l => {
      const priceVal = l.comparable ? l.unit_budget : l.item_budget;
      const pub = formatDate(l.published);
      const qtyStr = l.quantity != null ? `${num(l.quantity)} ${esc(l.uom || "")}`.trim() : "";
      const meta = [qtyStr, pub ? `Published ${pub}` : ""].filter(Boolean).join(" · ");
      return `
        <div class="py-2 border-b border-slate-100 dark:border-slate-800 last:border-none">
          <div class="flex items-center justify-between gap-2 mb-1">
            <div class="flex items-center gap-1 flex-wrap">${refBadgesHTML(l.bid_ref, l.award_id)}</div>
            <span class="text-xs font-bold text-slate-900 dark:text-white shrink-0">${peso(priceVal)}</span>
          </div>
          <p class="text-xs font-medium text-slate-800 dark:text-slate-200 line-clamp-2">${esc(smartCase(l.item || l.item_name || "Item"))}</p>
          <div class="flex items-center justify-between gap-2 mt-1 text-[10px]">
            <span class="text-slate-500 dark:text-slate-400 truncate">${esc(meta)}</span>
            ${basisBadgeHTML(l)}
          </div>
        </div>`;
    }).join("") +
    (lines.length > 6 ? `<p class="text-[10px] text-slate-400 pt-1.5">Showing 6 of ${lines.length} matching lines</p>` : "");
  };

  if (popupContractsCache[cacheKey]) {
    renderLines(popupContractsCache[cacheKey]);
    return;
  }

  if (activePopupAbort) activePopupAbort.abort();
  const controller = new AbortController();
  activePopupAbort = controller;

  try {
    const res = await fetch(`/api/items/compare?q=${encodeURIComponent(itemQ)}&a=${encodeURIComponent(p.id)}&b=&${qs}`, {
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const lines = data?.a?.lines || [];
    popupContractsCache[cacheKey] = lines;
    renderLines(lines);
    if (marker.isPopupOpen()) {
      centerPopupOnMap(marker, popup || marker.getPopup(), marker._targetZoom || map.getZoom());
    }
  } catch (err) {
    if (err?.name === "AbortError") return;
    listEl.innerHTML = `<p class="text-xs text-rose-500 py-2">Could not load item lines.</p>`;
  }
}

function renderMapAndRail(data, isItemMode, itemQ = "") {
  const features = data?.features || [];
  lastFeatures = features;
  lastIsItemMode = isItemMode;
  lastItemQuery = itemQ;

  propsById = {};
  featureById = {};
  const bounds = [];
  features.forEach(f => {
    const p = f.properties;
    propsById[p.id] = p;
    featureById[p.id] = f;
    const [lon, lat] = f.geometry?.coordinates || [];
    if (lat != null && lon != null) bounds.push([lat, lon]);
  });

  if (!state.sortExplicit) {
    state.sortBy = "price";
    state.sortDirs.price = isItemMode ? "asc" : "desc";
  }

  if (fitNext && bounds.length) {
    fitNext = false;
    const latLngBounds = L.latLngBounds(bounds).pad(0.08);
    // Zoom directly into pins if a specific location filter is applied
    if (state.region || state.province || state.city) {
      const targetZoom = Math.max(REGION_CLUSTER_MAX_ZOOM + 1, Math.min(13, map.getBoundsZoom(latLngBounds)));
      map.setView(latLngBounds.getCenter(), targetZoom);
    } else {
      map.fitBounds(latLngBounds, { maxZoom: 13 });
    }
  } else {
    fitNext = false;
  }

  renderMapMarkers();

  setHidden("truncatedBanner", !(isItemMode && data?.truncated));
  if (isItemMode) {
    setText("railKicker", "Item Search Matches");
    setText("railHeadline", `${num(features.length)} location${features.length === 1 ? "" : "s"} for “${itemQ}”`);
    renderBenchmarkSummary(data?.summary);
  } else {
    setText("railKicker", state.search.trim() ? "Agency Search Matches" : "Agency Locations");
    setText("railHeadline", `${num(features.length)} location${features.length === 1 ? "" : "s"} found`);
    setHidden("benchmarkSection", true);
    lastSummaryData = null;
  }

  renderLocationCards();
  renderCompareDock();
}

// =========================================================================
// 7. Data Fetching (Agencies, Items, Suggest)
// =========================================================================
const ICT_VOCAB = [
  "laptop", "notebook", "desktop", "computer", "printer", "monitor", "server",
  "software", "projector", "scanner", "photocopier", "router", "switch",
  "camera", "cctv", "ups", "tablet", "keyboard", "mouse", "headset",
  "microphone", "television", "flash drive", "hard drive", "ssd", "antivirus",
  "generator", "toner", "ink", "internet", "cellphone", "drone"
];

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  const dp = Array.from({ length: m + 1 }, (_, i) => i);
  for (let j = 1; j <= n; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= m; i++) {
      const tmp = dp[i];
      dp[i] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[i], dp[i - 1]);
      prev = tmp;
    }
  }
  return dp[m];
}

function updateDidYouMean(rawSearch, suggestCandidates = [], resultCount = 0) {
  const q = String(rawSearch || "").trim();
  const ql = q.toLowerCase();
  if (ql.length < 2 || isReferenceSearch(q) || q.includes(",")) {
    activeDidYouMean = "";
    setHidden("didYouMeanBar", true);
    requestAnimationFrame(syncMapControlOffset);
    return;
  }

  const agencyNames = (FILTERS?.agencies || []).map(a => a.name).filter(Boolean);
  const pool = [...new Set([...ICT_VOCAB, ...loadRecentSearches(), ...suggestCandidates, ...agencyNames])];

  // If query is already an exact match (or has results and matches a known word cleanly), hide
  if (pool.some(w => w.toLowerCase() === ql)) {
    activeDidYouMean = "";
    setHidden("didYouMeanBar", true);
    requestAnimationFrame(syncMapControlOffset);
    return;
  }

  let best = "";
  let bestScore = Infinity;

  for (const cand of pool) {
    const cl = String(cand).toLowerCase();
    if (!cl || cl === ql) continue;
    // Partial prefix match (e.g. "lapt" -> "laptop", "dili" -> "Diliman")
    if (ql.length >= 3 && cl.startsWith(ql) && cl.length > ql.length) {
      const score = 0.5 + (cl.length - ql.length) * 0.05;
      if (score < bestScore) {
        bestScore = score;
        best = cand;
      }
      continue;
    }
    // Typo match (e.g. "laptpo" -> "laptop", "printr" -> "printer")
    const maxDist = ql.length <= 4 ? 1 : 2;
    const d = levenshtein(ql, cl);
    if (d <= maxDist && d < bestScore) {
      bestScore = d;
      best = cand;
    }
  }

  if (best && (resultCount === 0 || bestScore <= 2)) {
    activeDidYouMean = best;
    setText("didYouMeanBtn", smartCase(best));
    setHidden("didYouMeanBar", false);
  } else {
    activeDidYouMean = "";
    setHidden("didYouMeanBar", true);
  }
  requestAnimationFrame(syncMapControlOffset);
}

async function refresh(commit = false) {
  saveFilterState();

  const rawSearch = state.search.trim();
  const mode = rawSearch ? `search:${rawSearch}` : "agency";
  if (mode !== lastMode) {
    fitNext = true;
    lastMode = mode;
  }

  if (activeRefreshAbort) activeRefreshAbort.abort();
  const controller = new AbortController();
  activeRefreshAbort = controller;

  try {
    if (!rawSearch) {
      lastSearchHadResults = false;
      updateDidYouMean("", [], 0);
      const params = filterParams(false);
      const res = await fetch(`/api/pins?${params.toString()}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      renderMapAndRail(data, false, "");
      return;
    }

    if (rawSearch.length < 2) {
      lastSearchHadResults = false;
      updateDidYouMean("", [], 0);
      syncModeAndLegend(false, rawSearch);
      setText("railKicker", "Search");
      setText("railHeadline", "Type at least 2 characters…");
      setHidden("benchmarkSection", true);
      setHidden("truncatedBanner", true);
      return;
    }

    const itemParams = filterParams(true);
    const itemRes = await fetch(
      `/api/items/pins?q=${encodeURIComponent(rawSearch)}&${itemParams.toString()}`,
      { signal: controller.signal }
    );
    if (!itemRes.ok) throw new Error(`HTTP ${itemRes.status}`);
    const itemData = await itemRes.json();

    const ql = rawSearch.toLowerCase();
    const matchesKnownAgency = Boolean(
      FILTERS?.agencies?.some(a => (a.name || "").toLowerCase().includes(ql))
    );
    if ((itemData.features || []).length === 0 && matchesKnownAgency) {
      const agencyParams = filterParams(false);
      agencyParams.set("q", rawSearch);
      const agencyRes = await fetch(`/api/pins?${agencyParams.toString()}`, { signal: controller.signal });
      if (agencyRes.ok) {
        const agencyData = await agencyRes.json();
        const agencyCount = (agencyData.features || []).length;
        if (agencyCount > 0) {
          lastSearchHadResults = true;
          updateDidYouMean(rawSearch, [], agencyCount);
          if (commit) recordRecentSearch(rawSearch);
          renderMapAndRail(agencyData, false, rawSearch);
          return;
        }
      }
    }

    const itemCount = (itemData.features || []).length;
    lastSearchHadResults = itemCount > 0;
    updateDidYouMean(rawSearch, currentSuggestions.map(s => s.value), itemCount);
    if (commit && itemCount > 0) {
      recordRecentSearch(rawSearch);
    }
    renderMapAndRail(itemData, true, rawSearch);
  } catch (err) {
    if (err?.name === "AbortError") return;
    console.error("Refresh failed:", err);
    setText("railKicker", "Connection Error");
    setText("railHeadline", "Could not load records");
    setHidden("benchmarkSection", true);
    setHTML("locationList", `
      <div class="rounded-2xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-300">
        Could not reach the FastAPI server. Check that it is running and try again.
      </div>
    `);
  }
}

const later = () => {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refresh(false), 320);
};

// =========================================================================
// 8. Typeahead Autocomplete (/api/items/suggest + Agency Suggestions)
// =========================================================================
let activeSuggestIdx = -1;
let currentSuggestions = [];

function closeSuggestions() {
  const ul = $("searchSuggestions");
  if (!ul) return;
  ul.hidden = true;
  ul.innerHTML = "";
  activeSuggestIdx = -1;
  currentSuggestions = [];
}

function selectSuggestion(value) {
  state.search = value;
  setVal("omniSearch", value);
  setHidden("clearSearchBtn", !value);
  syncQuickChips();
  closeSuggestions();
  clearTimeout(commitTimer);
  clearTimeout(refreshTimer);
  refresh(true);
}

function highlightSuggestion(idx) {
  const ul = $("searchSuggestions");
  if (!ul) return;
  const items = ul.querySelectorAll(".suggest-item");
  items.forEach((el, i) => el.classList.toggle("is-active", i === idx));
  activeSuggestIdx = idx;
}

async function fetchSuggestions(q) {
  if (activeSuggestAbort) activeSuggestAbort.abort();
  const controller = new AbortController();
  activeSuggestAbort = controller;

  try {
    const res = await fetch(`/api/items/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal });
    const itemSuggestions = res.ok ? await res.json() : [];

    const ql = q.toLowerCase();
    const agencyMatches = (FILTERS?.agencies || [])
      .map(a => a.name)
      .filter(name => name && name.toLowerCase().includes(ql))
      .slice(0, 3);

    const seen = new Set();
    const merged = [];
    itemSuggestions.forEach(s => {
      const k = String(s).toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        merged.push({ value: s, kind: "Item / Ref" });
      }
    });
    agencyMatches.forEach(name => {
      const k = name.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        merged.push({ value: name, kind: "Agency" });
      }
    });

    currentSuggestions = merged.slice(0, 10);
    updateDidYouMean(q, currentSuggestions.map(s => s.value), lastFeatures.length);
    const ul = $("searchSuggestions");
    if (!ul || !currentSuggestions.length || document.activeElement !== $("omniSearch")) {
      closeSuggestions();
      return;
    }

    ul.innerHTML = currentSuggestions.map((s, idx) => `
      <li role="option" data-idx="${idx}"
        class="suggest-item flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs cursor-pointer text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition">
        <span class="truncate font-medium">${esc(smartCase(s.value))}</span>
        <span class="text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">${esc(s.kind)}</span>
      </li>
    `).join("");
    activeSuggestIdx = -1;
    ul.hidden = false;

    ul.querySelectorAll(".suggest-item").forEach(li => {
      li.addEventListener("mousedown", e => {
        e.preventDefault();
        const item = currentSuggestions[Number(li.dataset.idx)];
        if (item) selectSuggestion(item.value);
      });
      li.addEventListener("mouseenter", () => highlightSuggestion(Number(li.dataset.idx)));
    });
  } catch (err) {
    if (err?.name !== "AbortError") closeSuggestions();
  }
}

// =========================================================================
// 9. Slide-Over Contract Drawer (/api/pin-contracts?details=1)
// =========================================================================
async function fetchAllContracts(id) {
  const all = [];
  const qs = filterParams(false).toString();
  for (let offset = 0; offset < 20000; offset += 200) {
    const pinQ = new URLSearchParams(qs);
    pinQ.set("address_id", id);
    pinQ.set("limit", "200");
    pinQ.set("offset", String(offset));
    pinQ.set("details", "1");
    const res = await fetch(`/api/pin-contracts?${pinQ.toString()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = await res.json();
    all.push(...rows);
    if (rows.length < 200) break;
  }
  return all;
}

function renderDrawerContractCard(c) {
  const pub = formatDate(c.published);
  const metaParts = [
    c.awardee ? `<strong>Supplier:</strong> ${esc(smartCase(c.awardee))}` : "",
    pub ? `<span class="text-slate-500 dark:text-slate-400">Published ${esc(pub)}</span>` : ""
  ].filter(Boolean).join(" · ");

  const items = c.items || [];
  const itemsTable = items.length
    ? `<div class="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
        <table class="table-fixed w-full text-left border-collapse text-xs">
          <colgroup>
            <col />
            <col class="w-[88px] sm:w-[116px]" />
            <col class="w-[124px] sm:w-[152px]" />
          </colgroup>
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/80 text-[11px] font-medium text-slate-500">
              <th class="py-2 px-3">Item Details</th>
              <th class="py-2 px-3 text-right">Qty</th>
              <th class="py-2 px-3 text-right">Indicative Budget</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            ${items.map(it => {
              const unitOrLot = it.comparable ? it.unit_budget : it.item_budget;
              const sub = itemSubLabel(it);
              return `
                <tr class="align-top">
                  <td class="py-2.5 px-3 break-words">
                    <div class="font-medium text-slate-900 dark:text-white leading-snug break-words">${esc(smartCase(it.item || it.item_name || c.title || "Item line"))}</div>
                    ${sub ? `<div class="text-[11px] text-slate-400 mt-0.5 break-words">${esc(smartCase(sub))}</div>` : ""}
                  </td>
                  <td class="py-2.5 px-3 text-right font-sans tabular-nums text-slate-700 dark:text-slate-300 break-words">${num(it.quantity)} ${esc(it.uom || "")}</td>
                  <td class="py-2.5 px-3 text-right tabular-nums">
                    <div class="font-semibold text-slate-900 dark:text-white whitespace-nowrap">${peso(unitOrLot)}</div>
                    <div class="mt-0.5">${basisBadgeHTML(it)}</div>
                  </td>
                </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>`
    : `<p class="text-xs text-slate-500 dark:text-slate-400 italic">No item lines recorded for this contract.</p>`;

  return `
    <article class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 space-y-3">
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="flex items-center gap-1.5 flex-wrap">
          ${refBadgesHTML(c.bid_ref, c.award_id, "text-xs px-2 py-0.5 rounded-lg")}
        </div>
        <div class="text-right tabular-nums">
          <span class="text-sm font-semibold text-slate-900 dark:text-white">${peso(c.abc)}</span>
          <span class="block text-[10px] text-slate-400">${c.derived ? "Derived from items" : "Contract ABC"}</span>
        </div>
      </div>

      <div>
        <h3 class="text-sm font-semibold text-slate-900 dark:text-white leading-snug break-words">${esc(smartCase(c.title || c.bid_ref))}</h3>
        ${metaParts ? `<p class="text-xs text-slate-600 dark:text-slate-300 mt-1">${metaParts}</p>` : ""}
      </div>

      ${itemsTable}
    </article>`;
}

function renderDrawerByYear(rows) {
  const byYear = new Map();
  rows.forEach(c => {
    const m = /^(\d{4})/.exec(String(c.published || ""));
    const year = m ? m[1] : "Undated";
    if (!byYear.has(year)) byYear.set(year, []);
    byYear.get(year).push(c);
  });

  return [...byYear.entries()]
    .sort((a, b) => a[0] === "Undated" ? 1 : b[0] === "Undated" ? -1 : Number(b[0]) - Number(a[0]))
    .map(([year, items]) => `
      <details open class="group space-y-3">
        <summary class="flex items-center justify-between cursor-pointer py-1.5 px-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 text-xs font-bold text-slate-700 dark:text-slate-200 list-none select-none">
          <span>${esc(year)}</span>
          <span class="flex items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <span>${num(items.length)} contract${items.length === 1 ? "" : "s"}</span>
            <svg class="w-3.5 h-3.5 transition-transform group-open:rotate-180" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
          </span>
        </summary>
        <div class="space-y-4">${items.map(renderDrawerContractCard).join("")}</div>
      </details>
    `).join("");
}

async function openContractDrawer(p) {
  if (!p) return;
  const drawer = $("contractDrawer");
  if (!drawer) return;

  const id = p.id;
  const key = `${id}:${filterParams(false).toString()}`;
  const token = `${key}:${Date.now()}`;

  drawer.dataset.token = token;
  setText("drawerTitle", smartCase(p.entities) || "Procuring Entity");
  setText("drawerAddress", p.address || "No address listed");
  setText("drawerSummaryCount", "Loading contracts…");
  setHTML("drawerBody", `<div class="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Loading contracts and item lines…</div>`);

  setHidden("compareModal", true);
  setHidden("drawerBackdrop", false);
  drawer.hidden = false;
  $("closeDrawerBtn")?.focus();

  try {
    let rows = contractDrawerCache[key];
    if (!rows) {
      rows = await fetchAllContracts(id);
      contractDrawerCache[key] = rows;
    }
    if (drawer.dataset.token !== token) return;

    setText("drawerSummaryCount", `${num(rows.length)} contract${rows.length === 1 ? "" : "s"} recorded`);
    setHTML("drawerBody", rows.length
      ? renderDrawerByYear(rows)
      : `<p class="text-center py-12 text-xs text-slate-500 dark:text-slate-400">No contracts match the active filters.</p>`);
  } catch {
    if (drawer.dataset.token !== token) return;
    setText("drawerSummaryCount", "Error");
    setHTML("drawerBody", `<p class="text-center py-12 text-xs text-rose-500">Could not load contracts. Please try again.</p>`);
  }
}

function closeContractDrawer() {
  setHidden("drawerBackdrop", true);
  const drawer = $("contractDrawer");
  if (drawer) {
    drawer.hidden = true;
    drawer.dataset.token = "";
  }
}

// =========================================================================
// 10. Compare Dock & Side-by-Side Comparison Modal (/api/items/compare)
// =========================================================================
function toggleCompare(id) {
  const locId = id;
  const p = propsById[locId];
  const idx = state.selectedCompare.findIndex(s => s.id === locId);
  if (idx >= 0) {
    state.selectedCompare.splice(idx, 1);
  } else {
    if (!p) return;
    if (state.selectedCompare.length >= 2) state.selectedCompare.shift();
    state.selectedCompare.push({ id: p.id, entities: p.entities });
    state.dockExpanded = true;
  }
  syncLocationCompareButtons();
  renderCompareDock();
}

function setCompareSlot(slotIdx, p) {
  if (!p) return;
  if (state.selectedCompare.some(s => s.id === p.id)) return;
  const next = [...state.selectedCompare];
  next[slotIdx] = { id: p.id, entities: p.entities };
  state.selectedCompare = next.filter(Boolean).slice(0, 2);
  state.dockExpanded = true;
  syncLocationCompareButtons();
  renderCompareDock();
}

function syncLocationCompareButtons() {
  document.querySelectorAll("[data-compare-id]").forEach(btn => {
    const id = btn.dataset.compareId;
    const inCompare = state.selectedCompare.some(s => s.id === id);
    btn.className = compareBtnClass(inCompare, false);
    btn.innerHTML = compareBtnHTML(inCompare, false);
  });
  document.querySelectorAll("[data-cmp-id]").forEach(btn => {
    const id = btn.dataset.cmpId;
    const inCompare = state.selectedCompare.some(s => s.id === id);
    btn.className = compareBtnClass(inCompare, true);
    btn.innerHTML = compareBtnHTML(inCompare, true);
  });
}

function renderCompareDock() {
  const count = state.selectedCompare.length;
  setText("dockCount", `(${count})`);
  setHidden("clearCompareBtn", count === 0);
  setHidden("dockBody", !state.dockExpanded);
  $("dockHeader")?.setAttribute("aria-expanded", String(state.dockExpanded));
  const arrow = $("dockArrow");
  if (arrow) {
    arrow.style.transform = state.dockExpanded ? "rotate(180deg)" : "rotate(0deg)";
  }
  const launchBtn = $("launchCompareBtn");
  if (launchBtn) launchBtn.disabled = count < 2;

  [0, 1].forEach(i => {
    const slotEl = $(i === 0 ? "slotA" : "slotB");
    if (!slotEl) return;
    const entry = state.selectedCompare[i];
    if (entry) {
      slotEl.className = "tray-slot rounded-xl border border-blue-400/70 bg-blue-50/60 dark:bg-blue-500/10 p-2.5 text-left transition cursor-pointer";
      slotEl.innerHTML = `
        <div class="flex items-center justify-between gap-1">
          <span class="text-[10px] font-bold uppercase text-blue-600 dark:text-blue-400">Slot ${i === 0 ? "A" : "B"}</span>
          <span class="text-xs font-bold text-slate-400 hover:text-rose-500" aria-hidden="true">×</span>
        </div>
        <p class="text-xs font-bold text-slate-900 dark:text-white truncate mt-0.5">${esc(smartCase(entry.entities))}</p>
      `;
      slotEl.onclick = () => {
        state.selectedCompare.splice(i, 1);
        syncLocationCompareButtons();
        renderCompareDock();
      };
    } else {
      slotEl.className = "tray-slot rounded-xl border border-dashed border-slate-300 dark:border-slate-600 p-2.5 text-left transition";
      slotEl.innerHTML = `
        <span class="text-[10px] font-semibold uppercase text-slate-400 block">Slot ${i === 0 ? "A" : "B"}</span>
        <span class="text-[11px] text-slate-500 dark:text-slate-400 truncate block">Drop or + Compare</span>
      `;
      slotEl.onclick = null;
    }
  });
  if (state.mobileRailCollapsed && window.innerWidth < 1024) {
    requestAnimationFrame(() => {
      syncMobileBottomStack();
      map.invalidateSize();
    });
  }
}

async function openComparisonModal() {
  if (state.selectedCompare.length < 2) return;
  const modal = $("compareModal");
  if (!modal) return;

  const selA = state.selectedCompare[0];
  const selB = state.selectedCompare[1];
  const itemQ = state.search.trim();

  setText(
    "compareModalTitle",
    itemQ.length >= 2
      ? `Comparing “${smartCase(itemQ)}” Across 2 Locations`
      : "Side-by-Side Agency Comparison"
  );
  setHTML("compareModalBody", `<div class="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Loading comparison data…</div>`);
  modal.hidden = false;

  try {
    let A, B;
    if (itemQ.length >= 2) {
      const qs = filterParams(true).toString();
      const res = await fetch(`/api/items/compare?q=${encodeURIComponent(itemQ)}&a=${encodeURIComponent(selA.id)}&b=${encodeURIComponent(selB.id)}&${qs}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();
      A = d.a;
      B = d.b;
    } else {
      const qs = filterParams(false).toString();
      const pinQs = (id) => {
        const p = new URLSearchParams(qs);
        p.set("address_id", id);
        p.set("limit", "30");
        p.set("details", "1");
        return p.toString();
      };
      const [resA, resB] = await Promise.all([
        fetch(`/api/pin-contracts?${pinQs(selA.id)}`),
        fetch(`/api/pin-contracts?${pinQs(selB.id)}`)
      ]);
      if (!resA.ok || !resB.ok) throw new Error("Failed loading agency contracts");
      const [contractsA, contractsB] = await Promise.all([resA.json(), resB.json()]);

      const toAgencyCol = (sel, contracts) => {
        const p = propsById[sel.id] || {};
        const lines = contracts.flatMap(c => (c.items || []).map(it => ({
          ...it,
          bid_ref: c.bid_ref,
          award_id: c.award_id,
          awardee: c.awardee,
          published: c.published
        })));
        const unitVals = lines.filter(l => l.comparable && l.unit_budget > 0).map(l => l.unit_budget);
        const lotVals = lines.filter(l => !l.comparable && l.item_budget != null).map(l => l.item_budget);
        return {
          address_id: sel.id,
          address: p.address || "",
          entities: [sel.entities],
          total_abc: contracts.reduce((sum, c) => sum + (Number(c.abc) || 0), 0),
          n_items: lines.length,
          n_comparable: unitVals.length,
          n_lots: lotVals.length,
          min_unit: unitVals.length ? Math.min(...unitVals) : null,
          median_unit: median(unitVals),
          max_unit: unitVals.length ? Math.max(...unitVals) : null,
          lot_min: lotVals.length ? Math.min(...lotVals) : null,
          lot_median: median(lotVals),
          lot_max: lotVals.length ? Math.max(...lotVals) : null,
          lines
        };
      };

      A = toAgencyCol(selA, contractsA);
      B = toAgencyCol(selB, contractsB);
    }

    const headlineMetric = X => {
      if (itemQ.length >= 2) {
        if (X.n_comparable) return { label: "Median Unit Est.", val: X.median_unit };
        if (X.n_lots) return { label: "Median Whole Lot", val: X.lot_median };
        return { label: "No Ranked Price", val: null };
      }
      return { label: "Total Contract ABC", val: X.total_abc };
    };

    const mA = headlineMetric(A);
    const mB = headlineMetric(B);

    const renderCol = (slotLetter, X, myMetric, otherMetric) => {
      const cheaper = myMetric.val != null && otherMetric.val != null && myMetric.val < otherMetric.val;
      const titleName = smartCase((X.entities || []).join("; ")) || `Location ${slotLetter}`;
      const lines = X.lines || [];

      const statsStrip = X.n_comparable
        ? `<div class="grid grid-cols-3 gap-2 text-center">
             <div class="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-2">
               <span class="text-[10px] text-slate-400 block">Lowest</span>
               <strong class="text-xs font-bold text-slate-900 dark:text-white">${pesoShort(X.min_unit)}</strong>
             </div>
             <div class="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-2">
               <span class="text-[10px] text-slate-400 block">Median</span>
               <strong class="text-xs font-bold text-slate-900 dark:text-white">${pesoShort(X.median_unit)}</strong>
             </div>
             <div class="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-2">
               <span class="text-[10px] text-slate-400 block">Highest</span>
               <strong class="text-xs font-bold text-slate-900 dark:text-white">${pesoShort(X.max_unit)}</strong>
             </div>
           </div>`
        : "";

      return `
        <div class="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-4 flex flex-col md:min-h-0 md:overflow-hidden">
          <!-- Locked Summary Header -->
          <div class="shrink-0 space-y-3 pb-3 border-b border-slate-200/70 dark:border-slate-700/70">
            <div class="flex items-start gap-2.5">
              <span class="w-7 h-7 rounded-xl bg-blue-600 text-white font-semibold text-xs flex items-center justify-center shrink-0">${slotLetter}</span>
              <div class="min-w-0">
                <h3 class="text-sm font-semibold text-slate-900 dark:text-white leading-snug">${esc(titleName)}</h3>
                <p class="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">${esc(X.address || "No address listed")}</p>
              </div>
            </div>

            <div class="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 p-3 flex items-center justify-between gap-2">
              <span class="text-xs text-slate-500 dark:text-slate-400">${esc(myMetric.label)}</span>
              <span class="text-sm font-semibold ${cheaper ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white"}">
                ${peso(myMetric.val)} ${cheaper ? `<span class="text-[10px] font-semibold uppercase ml-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/20">Lower</span>` : ""}
              </span>
            </div>

            ${statsStrip}
          </div>

          <!-- Independently Scrollable Item Lines -->
          <div class="flex-1 min-h-0 flex flex-col pt-3">
            <h4 class="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Item Lines (${num(lines.length)})</h4>
            <div class="flex-1 min-h-0 overflow-y-auto custom-scroll pr-2 space-y-2 max-h-[42vh] md:max-h-none">
              ${lines.length ? lines.slice(0, 30).map(l => {
                const priceVal = l.comparable ? l.unit_budget : l.item_budget;
                const pub = formatDate(l.published);
                const meta = [
                  l.quantity != null ? `${num(l.quantity)} ${esc(l.uom || "")}`.trim() : "",
                  pub ? `Published ${pub}` : ""
                ].filter(Boolean).join(" · ");
                const sub = itemSubLabel(l);
                return `
                  <div class="rounded-xl bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 p-2.5 text-xs">
                    <div class="flex items-center justify-between gap-2">
                      <div class="flex items-center gap-1 flex-wrap">${refBadgesHTML(l.bid_ref, l.award_id)}</div>
                      <strong class="text-slate-900 dark:text-white shrink-0">${peso(priceVal)}</strong>
                    </div>
                    <p class="font-medium text-slate-800 dark:text-slate-200 mt-1">${esc(smartCase(l.item || l.item_name || "Item line"))}</p>
                    ${sub ? `<p class="text-[11px] text-slate-400 mt-0.5">${esc(smartCase(sub))}</p>` : ""}
                    ${l.awardee ? `<p class="text-[10px] text-slate-500 dark:text-slate-400 mt-1">Supplier: ${esc(smartCase(l.awardee))}</p>` : ""}
                    <div class="flex items-center justify-between gap-2 mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                      <span>${esc(meta)}</span>
                      ${basisBadgeHTML(l)}
                    </div>
                  </div>`;
              }).join("") : `<p class="text-xs text-slate-400 py-3">No matching item lines found.</p>`}
            </div>
          </div>
        </div>`;
    };

    setHTML("compareModalBody", `
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 md:flex-1 md:min-h-0">
        ${renderCol("A", A, mA, mB)}
        ${renderCol("B", B, mB, mA)}
      </div>
    `);
  } catch (err) {
    console.error("Compare failed:", err);
    setHTML("compareModalBody", `<p class="text-center py-12 text-xs text-rose-500">Could not load comparison data. Please try again.</p>`);
  }
}

// =========================================================================
// 11. Filter Popover / Drawer Helpers & Event Listeners
// =========================================================================
function setFilterPopoverOpen(open) {
  const pop = $("filterPopover");
  const topLeft = $("top-left");
  const backdrop = $("filterBackdrop");
  if (!pop) return;
  pop.hidden = !open;
  if (backdrop) backdrop.hidden = !open;
  if (topLeft) topLeft.classList.toggle("has-filter-open", open);
  document.body?.classList?.toggle("filter-modal-open", open);
  $("filterToggleBtn")?.setAttribute("aria-expanded", String(open));
}

onId("omniSearch", "input", e => {
  state.search = e.target.value;
  setHidden("clearSearchBtn", !state.search);
  syncQuickChips();
  later();

  clearTimeout(commitTimer);
  const q = state.search.trim();
  if (q.length < 2) {
    updateDidYouMean("", [], 0);
    closeSuggestions();
    return;
  }

  commitTimer = setTimeout(() => {
    if (state.search.trim() === q && lastSearchHadResults && !activeDidYouMean) {
      recordRecentSearch(q);
    }
  }, 1800);

  clearTimeout(suggestTimer);
  suggestTimer = setTimeout(() => fetchSuggestions(q), 200);
});

onId("didYouMeanBtn", "click", () => {
  if (!activeDidYouMean) return;
  selectSuggestion(activeDidYouMean);
});

onId("omniSearch", "keydown", e => {
  const ul = $("searchSuggestions");
  if (!ul || ul.hidden) {
    if (e.key === "Enter") {
      clearTimeout(commitTimer);
      clearTimeout(refreshTimer);
      refresh(true);
    }
    return;
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    if (currentSuggestions.length) highlightSuggestion((activeSuggestIdx + 1) % currentSuggestions.length);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (currentSuggestions.length) highlightSuggestion((activeSuggestIdx - 1 + currentSuggestions.length) % currentSuggestions.length);
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (activeSuggestIdx >= 0 && currentSuggestions[activeSuggestIdx]) {
      selectSuggestion(currentSuggestions[activeSuggestIdx].value);
    } else {
      closeSuggestions();
      clearTimeout(commitTimer);
      clearTimeout(refreshTimer);
      refresh(true);
    }
  } else if (e.key === "Escape") {
    closeSuggestions();
  }
});

onId("omniSearch", "blur", () => {
  setTimeout(closeSuggestions, 150);
});

onId("clearSearchBtn", "click", () => {
  state.search = "";
  clearTimeout(commitTimer);
  setVal("omniSearch", "");
  setHidden("clearSearchBtn", true);
  syncQuickChips();
  closeSuggestions();
  updateDidYouMean("", [], 0);
  refresh(false);
  $("omniSearch")?.focus();
});

onId("filterToggleBtn", "click", () => {
  const pop = $("filterPopover");
  if (!pop) return;
  setFilterPopoverOpen(pop.hidden);
});

onId("closeFilterBtn", "click", () => setFilterPopoverOpen(false));
onId("closeFilterHeaderBtn", "click", () => setFilterPopoverOpen(false));
onId("filterBackdrop", "click", () => setFilterPopoverOpen(false));

document.addEventListener("click", e => {
  const pop = $("filterPopover");
  if (pop && !pop.hidden && !e.target.closest("#filterPopover") && !e.target.closest("#filterToggleBtn")) {
    setFilterPopoverOpen(false);
  }
  const legend = $("legendCard");
  if (legend && legend.classList.contains("is-open") && !e.target.closest("#legendCard")) {
    legend.classList.remove("is-open");
    legend.setAttribute("aria-expanded", "false");
  }
  if (layerControlEl && layerControlEl.classList.contains("is-open") && !e.target.closest(".leaflet-layer-bar")) {
    closeLayerMenu();
  }
});

onId("resetFiltersBtn", "click", () => {
  state.region = "";
  state.province = "";
  state.city = "";
  state.category = "";
  setVal("minSlider", String(BUDGET_MIN));
  setVal("maxSlider", String(BUDGET_MAX));
  syncSliderUI(false);
  populateFilterControls();
  clearTimeout(refreshTimer);
  refresh();
});

["fRegion", "fProvince", "fCity"].forEach(id => {
  onId(id, "change", () => {
    state.region = $("fRegion")?.value || "";
    state.province = $("fProvince")?.value || "";
    state.city = $("fCity")?.value || "";
    if (id === "fRegion" || id === "fProvince") {
      fitNext = true;
    }
    populateFilterControls();
    later();
  });
});

onId("fCategory", "change", e => {
  state.category = e.target.value || "";
  countActiveFilters();
  later();
});

onId("minSlider", "input", () => {
  syncSliderUI(true, "min");
  later();
});

onId("maxSlider", "input", () => {
  syncSliderUI(true, "max");
  later();
});

onId("minInput", "input", e => {
  const numVal = formatBudgetInputSmooth(e.target);
  if (numVal == null) return;
  const clamped = Math.min(state.maxBudget - BUDGET_MIN_GAP, Math.max(BUDGET_MIN, numVal));
  setVal("minSlider", String(clamped));
  syncSliderUI(false, "min", true);
  later();
});

onId("minInput", "change", e => {
  const raw = parseBudgetInputVal(e.target.value, BUDGET_MIN);
  const clamped = Math.min(BUDGET_MAX - BUDGET_MIN_GAP, Math.max(BUDGET_MIN, raw));
  setVal("minSlider", String(clamped));
  syncSliderUI(false, "min", false);
  later();
});

onId("minInput", "blur", e => {
  const raw = parseBudgetInputVal(e.target.value, state.minBudget);
  const clamped = Math.min(state.maxBudget - BUDGET_MIN_GAP, Math.max(BUDGET_MIN, raw));
  setVal("minSlider", String(clamped));
  syncSliderUI(false, "min", false);
});

onId("maxInput", "input", e => {
  const numVal = formatBudgetInputSmooth(e.target);
  if (numVal == null) return;
  if (numVal >= state.minBudget + BUDGET_MIN_GAP) {
    const clamped = Math.min(BUDGET_MAX, numVal);
    setVal("maxSlider", String(clamped));
    syncSliderUI(false, "max", true);
    later();
  }
});

onId("maxInput", "change", e => {
  const raw = parseBudgetInputVal(e.target.value, BUDGET_MAX);
  const clamped = Math.min(BUDGET_MAX, Math.max(BUDGET_MIN + BUDGET_MIN_GAP, raw));
  setVal("maxSlider", String(clamped));
  syncSliderUI(false, "max", false);
  later();
});

onId("maxInput", "blur", e => {
  const raw = parseBudgetInputVal(e.target.value, state.maxBudget);
  const clamped = Math.min(BUDGET_MAX, Math.max(state.minBudget + BUDGET_MIN_GAP, raw));
  setVal("maxSlider", String(clamped));
  syncSliderUI(false, "max", false);
});

document.querySelectorAll(".budget-tick").forEach(tick => {
  tick.addEventListener("click", () => {
    const targetVal = Number(tick.dataset.tick);
    const distMin = Math.abs(targetVal - state.minBudget);
    const distMax = Math.abs(targetVal - state.maxBudget);
    if (targetVal === 0 || (distMin <= distMax && targetVal <= state.maxBudget - BUDGET_MIN_GAP)) {
      setVal("minSlider", String(targetVal));
      syncSliderUI(false, "min");
    } else {
      setVal("maxSlider", String(Math.max(targetVal, state.minBudget + BUDGET_MIN_GAP)));
      syncSliderUI(false, "max");
    }
    later();
  });
});

// Compact Legend Button (hover/focus/click toggle)
onId("legendCard", "click", () => {
  const card = $("legendCard");
  if (!card) return;
  closeLayerMenu();
  const open = card.classList.toggle("is-open");
  card.setAttribute("aria-expanded", String(open));
  if (!open) card.blur();
});

onId("legendCard", "keydown", e => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    const card = $("legendCard");
    if (!card) return;
    const open = card.classList.toggle("is-open");
    card.setAttribute("aria-expanded", String(open));
  }
});

// Sort Toggle & Interactive Sort Pills
onId("sortToggleBtn", "click", () => {
  state.sortOpen = !state.sortOpen;
  if (state.mobileRailCollapsed && state.sortOpen) {
    setMobileRailCollapsed(false);
  }
  setHidden("sortBar", !state.sortOpen);
  $("sortToggleBtn")?.setAttribute("aria-expanded", String(state.sortOpen));
});

function setMobileRailCollapsed(collapsed) {
  state.mobileRailCollapsed = collapsed;
  document.body?.classList?.toggle("mobile-rail-collapsed", collapsed);
  setHidden("railContentBody", collapsed);
  if (collapsed) {
    setHidden("sortBar", true);
  } else if (state.sortOpen) {
    setHidden("sortBar", false);
  }
  setText("mobileRailCollapseText", collapsed ? "Show" : "Hide");
  const chev = $("mobileRailCollapseChevron");
  if (chev) chev.style.transform = collapsed ? "rotate(180deg)" : "rotate(0deg)";
  $("mobileRailCollapseBtn")?.setAttribute("aria-expanded", String(!collapsed));
  requestAnimationFrame(() => {
    syncMobileBottomStack();
    syncMapControlOffset();
    map.invalidateSize();
  });
}

onId("mobileRailCollapseBtn", "click", () => {
  setMobileRailCollapsed(!state.mobileRailCollapsed);
});

document.querySelectorAll(".sort-pill").forEach(btn => {
  btn.addEventListener("click", () => {
    const key = btn.dataset.sort;
    state.sortExplicit = true;
    if (state.sortBy === key) {
      if (key === "type") {
        state.sortDirs.type = state.sortDirs.type === "per_item" ? "whole_lot" : "per_item";
      } else {
        state.sortDirs[key] = state.sortDirs[key] === "asc" ? "desc" : "asc";
      }
    } else {
      // Switch to key while preserving its last chosen direction/state
      state.sortBy = key;
    }
    renderLocationCards();
  });
});

// Price Summary Tabs & Focus Click Delegation
document.querySelectorAll(".basis-tab").forEach(btn => {
  btn.addEventListener("click", () => {
    if (btn.disabled) return;
    state.summaryBasis = btn.dataset.basis;
    if (lastSummaryData) renderBenchmarkSummary(lastSummaryData);
  });
});

onId("benchmarkSection", "click", e => {
  const focusBtn = e.target.closest("[data-focus-id]");
  if (focusBtn) focusLocation(focusBtn.dataset.focusId);
});

// Right Rail Collapse Toggle & Location Card Events
onId("railToggleBtn", "click", () => {
  state.railCollapsed = !state.railCollapsed;
  const rail = $("rightRail");
  if (rail) rail.style.transform = state.railCollapsed ? "translateX(calc(100% + 14px))" : "translateX(0)";
  const chevron = $("railChevron");
  if (chevron) chevron.style.transform = state.railCollapsed ? "rotate(180deg)" : "rotate(0deg)";
  $("railToggleBtn")?.setAttribute("aria-expanded", String(!state.railCollapsed));
});

onId("locationList", "click", e => {
  const cmpBtn = e.target.closest("[data-compare-id]");
  if (cmpBtn) {
    e.stopPropagation();
    toggleCompare(cmpBtn.dataset.compareId);
    return;
  }
  const card = e.target.closest(".loc-card");
  if (card) focusLocation(card.dataset.locId);
});

// Multi-Source Drag & Drop (Location Cards, Map Pins, and Popup Headers -> Compare Dock Slots)
document.addEventListener("dragstart", e => {
  const dragEl = e.target.closest(".loc-card, [data-drag-loc-id]");
  if (!dragEl) return;
  const locId = dragEl.dataset.locId || dragEl.dataset.dragLocId;
  if (!locId) return;
  dragEl.classList.add("dragging");
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = "copy";
    e.dataTransfer.setData("text/plain", locId);
  }
  if (!state.dockExpanded) {
    state.dockExpanded = true;
    renderCompareDock();
  }
});

document.addEventListener("dragend", e => {
  const dragEl = e.target.closest(".loc-card, [data-drag-loc-id]");
  if (dragEl) dragEl.classList.remove("dragging");
  document.querySelectorAll(".tray-slot").forEach(s => s.classList.remove("drop-target"));
});

// Threshold-based drag from map pins (keeps normal pin clicks 100% responsive)
let pinDragState = null;

function clearPinDrag() {
  if (!pinDragState) return;
  if (pinDragState.ghost) pinDragState.ghost.remove();
  document.querySelectorAll(".tray-slot").forEach(s => s.classList.remove("drop-target"));
  map.dragging?.enable();
  pinDragState = null;
}

document.addEventListener("pointerdown", e => {
  if (e.button !== 0) return;
  const wrap = e.target.closest(".map-node-wrap");
  const pin = wrap?.querySelector("[data-pin-loc-id]") || e.target.closest("[data-pin-loc-id]");
  if (!pin) return;
  const locId = pin.dataset.pinLocId;
  if (!locId) return;
  map.dragging?.disable();
  pinDragState = { locId, startX: e.clientX, startY: e.clientY, active: false, ghost: null };
});

document.addEventListener("pointermove", e => {
  if (!pinDragState) return;
  const dx = e.clientX - pinDragState.startX;
  const dy = e.clientY - pinDragState.startY;
  if (!pinDragState.active) {
    if (Math.hypot(dx, dy) < 10) return;
    pinDragState.active = true;
    suppressNextPinClick = true;
    if (!state.dockExpanded) {
      state.dockExpanded = true;
      renderCompareDock();
    }
    const ghost = document.createElement("div");
    ghost.className = "pin-drag-ghost";
    ghost.textContent = smartCase(propsById[pinDragState.locId]?.entities || "Location");
    document.body.appendChild(ghost);
    pinDragState.ghost = ghost;
  }
  if (pinDragState.ghost) {
    pinDragState.ghost.style.left = `${e.clientX}px`;
    pinDragState.ghost.style.top = `${e.clientY}px`;
  }
  document.querySelectorAll(".tray-slot").forEach(s => s.classList.remove("drop-target"));
  const under = typeof document.elementFromPoint === "function"
    ? document.elementFromPoint(e.clientX, e.clientY)
    : null;
  const slot = under?.closest?.(".tray-slot");
  if (slot) slot.classList.add("drop-target");
});

document.addEventListener("pointerup", e => {
  if (!pinDragState) return;
  if (pinDragState.active) {
    const under = typeof document.elementFromPoint === "function"
      ? document.elementFromPoint(e.clientX, e.clientY)
      : null;
    const slot = under?.closest?.(".tray-slot");
    const p = propsById[pinDragState.locId];
    if (slot && p) {
      setCompareSlot(Number(slot.dataset.slot), p);
    }
    setTimeout(() => { suppressNextPinClick = false; }, 60);
  }
  clearPinDrag();
});

document.addEventListener("pointercancel", clearPinDrag);

onId("compareDock", "dragover", () => {
  if (!state.dockExpanded) {
    state.dockExpanded = true;
    renderCompareDock();
  }
});

["slotA", "slotB"].forEach(slotId => {
  const slot = $(slotId);
  if (!slot) return;
  slot.addEventListener("dragover", e => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    slot.classList.add("drop-target");
  });
  slot.addEventListener("dragleave", () => slot.classList.remove("drop-target"));
  slot.addEventListener("drop", e => {
    e.preventDefault();
    slot.classList.remove("drop-target");
    const locId = e.dataTransfer.getData("text/plain");
    const p = propsById[locId];
    if (p) setCompareSlot(Number(slot.dataset.slot), p);
  });
});

// Compare Dock Header & Actions
onId("dockHeader", "click", e => {
  if (e.target.closest("#clearCompareBtn")) return;
  state.dockExpanded = !state.dockExpanded;
  renderCompareDock();
});

onId("dockHeader", "keydown", e => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    state.dockExpanded = !state.dockExpanded;
    renderCompareDock();
  }
});

onId("clearCompareBtn", "click", e => {
  e.stopPropagation();
  state.selectedCompare = [];
  syncLocationCompareButtons();
  renderCompareDock();
});

onId("launchCompareBtn", "click", openComparisonModal);
onId("closeCompareModalBtn", "click", () => setHidden("compareModal", true));
onId("compareModal", "click", e => {
  if (e.target === $("compareModal")) setHidden("compareModal", true);
});

onId("closeDrawerBtn", "click", closeContractDrawer);
onId("drawerBackdrop", "click", closeContractDrawer);

// Theme Toggle Buttons
const handleThemeToggle = () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next, true);
};
onId("themeToggleBtn", "click", handleThemeToggle);
onId("mobileThemeBtn", "click", handleThemeToggle);

// Brand Pill Reset
onId("brandResetBtn", "click", () => {
  state.search = "";
  state.region = "";
  state.province = "";
  state.city = "";
  state.category = "";
  state.sortExplicit = false;
  setVal("omniSearch", "");
  setHidden("clearSearchBtn", true);
  setVal("minSlider", String(BUDGET_MIN));
  setVal("maxSlider", String(BUDGET_MAX));
  syncSliderUI(false);
  populateFilterControls();
  syncQuickChips();
  closeSuggestions();
  setFilterPopoverOpen(false);
  map.closePopup();
  resetMapView();
  clearTimeout(refreshTimer);
  refresh();
});

// Global Escape Shortcut
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  setFilterPopoverOpen(false);
  setHidden("compareModal", true);
  closeContractDrawer();
  closeSuggestions();
  closeLayerMenu();
  const legend = $("legendCard");
  if (legend) {
    legend.classList.remove("is-open");
    legend.setAttribute("aria-expanded", "false");
  }
});

window.addEventListener("resize", () => {
  if (window.innerWidth >= 1024 && state.mobileRailCollapsed) {
    setMobileRailCollapsed(false);
  }
  const mz = getMinZoom();
  if (map.getMinZoom() !== mz) map.setMinZoom(mz);
  syncQuickChipsFade();
  syncMapControlOffset();
  map.invalidateSize();
});

// =========================================================================
// 12. Boot Sequence
// =========================================================================
syncSliderUI(false);
renderQuickChips();
renderCompareDock();
renderSortPills();

requestAnimationFrame(() => {
  syncMapControlOffset();
  map.invalidateSize();
});
window.addEventListener("load", () => {
  syncMapControlOffset();
  map.invalidateSize();
}, { once: true });

try {
  const cachedRaw = sessionStorage.getItem(FILTERS_DATA_CACHE_KEY);
  if (cachedRaw) {
    const cached = JSON.parse(cachedRaw);
    if (cached) {
      FILTERS = cached;
      buildAgencyMeta(cached);
      populateFilterControls();
      restoreFilterState();
    }
  }
} catch {}

lastMode = state.search.trim() ? `search:${state.search.trim()}` : "agency";
fitNext = false;

fetch("/api/filters")
  .then(r => (r.ok ? r.json() : null))
  .then(f => {
    if (!f) return;
    const prevSerialized = FILTERS ? JSON.stringify(FILTERS) : "";
    const nextSerialized = JSON.stringify(f);

    FILTERS = f;
    buildAgencyMeta(f);
    try { sessionStorage.setItem(FILTERS_DATA_CACHE_KEY, nextSerialized); } catch {}

    if (prevSerialized !== nextSerialized) {
      populateFilterControls();
      restoreFilterState();
    }
  })
  .catch(() => {
    // Keep offline/cached state cleanly
  })
  .finally(() => {
    lastMode = state.search.trim() ? `search:${state.search.trim()}` : "agency";
    fitNext = false;
    refresh();
  });
