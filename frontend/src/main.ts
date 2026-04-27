import "maplibre-gl/dist/maplibre-gl.css";
import { MapManager, getCategoryColor } from "./services/mapManager.js";
import { api, type POI } from "./services/api.js";

// ─── Config ───────────────────────────────────────────────────────────────
const DEFAULT_CENTER: [number, number] = [9.19, 45.464]; // Milan
const DEFAULT_ZOOM = 13;
// @ts-expect-error asd
const TILESERVER_URL = import.meta.env.VITE_TILESERVER_URL ?? "http://localhost:8080";

const CATEGORIES: { id: string; label: string; icon: string }[] = [
  { id: "tourism",   label: "Tourism",   icon: "🏛" },
  { id: "amenity",   label: "Amenity",   icon: "🏥" },
  { id: "shop",      label: "Shop",      icon: "🛍" },
  { id: "leisure",   label: "Leisure",   icon: "🌿" },
  { id: "transport", label: "Transport", icon: "🚉" },
  { id: "historic",  label: "Historic",  icon: "🏰" },
];

// ─── State ────────────────────────────────────────────────────────────────
let mapManager: MapManager | null = null;
let currentPOIs: POI[] = [];
let activeCategories: Set<string> = new Set(CATEGORIES.map(c => c.id));
let searchTimeout: ReturnType<typeof setTimeout> | null = null;
let currentEngine: "maplibre" | "mapbox" = "maplibre";
let currentTheme: "light" | "dark" | "satellite" | "tileserver" = "dark";
let userLocation: { lat: number; lng: number } | null = null;

// ─── DOM refs ─────────────────────────────────────────────────────────────
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const mapEl = $("#map");
const loadingOverlay = $("#loading-overlay");
const poiList = $("#poi-list");
const statPois = $("#stat-pois");
const statCoords = $("#stat-coords");
const radiusSlider = $<HTMLInputElement>("#radius-slider");
const radiusDisplay = $("#radius-display");
const searchInput = $<HTMLInputElement>("#search-input");
const searchDropdown = $("#search-dropdown");
const categoryGrid = $("#category-grid");
const engineLabel = $("#engine-label");
const panelToggle = $("#panel-toggle");
const sidePanel = $("#side-panel");

// ─── Toast ────────────────────────────────────────────────────────────────
function toast(msg: string, type: "success" | "error" | "info" = "info") {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.textContent = msg;
  $("#toast-container").appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

// ─── Category filter UI ───────────────────────────────────────────────────
function buildCategoryGrid() {
  categoryGrid.innerHTML = CATEGORIES.map(({ id, label, icon }) => {
    const color = getCategoryColor(id);
    return `
      <button class="cat-btn" data-cat="${id}" style="color: ${color}">
        <span class="cat-dot" style="background: ${color}"></span>
        ${icon} ${label}
      </button>
    `;
  }).join("");

  categoryGrid.querySelectorAll(".cat-btn").forEach((btn) => {
    const cat = btn.getAttribute("data-cat")!;
    // mark active if selected
    if (activeCategories.has(cat)) btn.classList.add("active");
    btn.addEventListener("click", () => {
      if (activeCategories.has(cat)) activeCategories.delete(cat);
      else activeCategories.add(cat);
      categoryGrid.querySelectorAll(".cat-btn").forEach((b) => b.classList.remove("active"));
      categoryGrid.querySelectorAll(".cat-btn").forEach((b) => {
        if (activeCategories.has(b.getAttribute("data-cat")!)) b.classList.add("active");
      });
      console.log("Selected categories:", Array.from(activeCategories));
      if (userLocation) {
        refreshNearby();
      } else {
        loadVisibleArea(false);
      }
    });
  });
}

// ─── POI list ─────────────────────────────────────────────────────────────
function renderPOIList(pois: POI[]) {
  if (!pois.length) {
    poiList.innerHTML = `<div class="empty-state"><div class="empty-state-icon">📍</div><p>No places found in this area</p></div>`;
    return;
  }

  poiList.innerHTML = pois.map((poi) => {
    const color = getCategoryColor(poi.category);
    const dist = poi.distanceMeters
      ? poi.distanceMeters < 1000
        ? `${Math.round(poi.distanceMeters)}m`
        : `${(poi.distanceMeters / 1000).toFixed(1)}km`
      : null;
    return `
      <div class="poi-card" data-poi-id="${poi.id}">
        <div class="poi-card-name">${poi.name}</div>
        <div class="poi-card-meta">
          <span class="poi-badge" style="background:${color}20;color:${color}">${poi.subcategory ?? poi.category}</span>
          ${dist ? `<span class="poi-distance">${dist}</span>` : ""}
        </div>
      </div>
    `;
  }).join("");

  poiList.querySelectorAll(".poi-card").forEach((card) => {
    card.addEventListener("click", () => {
      const poiId = parseInt(card.getAttribute("data-poi-id")!);
      const poi = pois.find((p) => p.id === poiId);
      if (poi) mapManager?.flyTo(poi.latitude, poi.longitude, 16);
    });
  });
}

function updateStats(count: number) {
  statPois.textContent = `${count} POI${count !== 1 ? "s" : ""} loaded`;
}

// ─── Load POIs ────────────────────────────────────────────────────────────
async function refreshNearby() {
  if (!userLocation) return;
  const radius = parseInt(radiusSlider.value);
  try {
    const pois = await api.getPOIsNearby(
      userLocation.lat, userLocation.lng, radius,
      Array.from(activeCategories)
    );
    currentPOIs = pois;
    mapManager?.renderPOIs(pois, (poi) => {
      const card = poiList.querySelector(`[data-poi-id="${poi.id}"]`);
      card?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    renderPOIList(pois);
    updateStats(pois.length);
  } catch (err) {
    toast(`Failed to load POIs: ${(err as Error).message}`, "error");
  }
}

async function loadVisibleArea(showToast: boolean = true) {
  const bounds = mapManager?.getBounds();
  if (!bounds) return;
  if (showToast) toast("Loading POIs in visible area…", "info");
  try {
    const pois = await api.getPOIsInBBox(
      bounds.getWest(), bounds.getSouth(),
      bounds.getEast(), bounds.getNorth(),
      Array.from(activeCategories)
    );
    currentPOIs = pois;
    mapManager?.renderPOIs(pois);
    renderPOIList(pois);
    updateStats(pois.length);
    if (showToast) toast(`Loaded ${pois.length} places`, "success");
  } catch (err) {
    if (showToast) toast("Failed to load area", "error");
  }
}

// ─── Search ───────────────────────────────────────────────────────────────
function showSearchResults(pois: POI[], geocodeResult?: { lat: number; lng: number; displayName: string }) {
  const items: string[] = [];

  if (geocodeResult) {
    items.push(`
      <div class="search-result-item" data-lat="${geocodeResult.lat}" data-lng="${geocodeResult.lng}" data-type="location">
        <span class="search-result-icon">📍</span>
        <span>${geocodeResult.displayName.split(",").slice(0, 3).join(", ")}</span>
      </div>
    `);
  }

  pois.forEach((poi) => {
    const color = getCategoryColor(poi.category);
    items.push(`
      <div class="search-result-item" data-poi-id="${poi.id}" data-lat="${poi.latitude}" data-lng="${poi.longitude}">
        <span class="search-result-icon">📌</span>
        <span style="flex:1">${poi.name}</span>
        <span class="poi-badge" style="background:${color}20;color:${color};font-size:10px">${poi.category}</span>
      </div>
    `);
  });

  if (!items.length) {
    searchDropdown.innerHTML = `<div class="search-result-item" style="color:var(--text-muted)">No results found</div>`;
  } else {
    searchDropdown.innerHTML = items.join("");
    searchDropdown.querySelectorAll(".search-result-item").forEach((item) => {
      item.addEventListener("click", () => {
        const lat = parseFloat(item.getAttribute("data-lat")!);
        const lng = parseFloat(item.getAttribute("data-lng")!);
        mapManager?.flyTo(lat, lng, 15);
        searchDropdown.classList.remove("open");
        searchInput.value = "";
      });
    });
  }

  searchDropdown.classList.add("open");
}

searchInput.addEventListener("input", () => {
  const q = searchInput.value.trim();
  if (!q) { searchDropdown.classList.remove("open"); return; }

  if (searchTimeout) clearTimeout(searchTimeout);
  searchTimeout = setTimeout(async () => {
    try {
      const [pois, geo] = await Promise.allSettled([
        api.searchPOIs(q),
        api.geocode(q),
      ]);
      showSearchResults(
        pois.status === "fulfilled" ? pois.value : [],
        geo.status === "fulfilled" ? geo.value : undefined
      );
    } catch { /* ignore */ }
  }, 350);
});

document.addEventListener("click", (e) => {
  if (!searchDropdown.contains(e.target as Node) && e.target !== searchInput) {
    searchDropdown.classList.remove("open");
  }
});

// ─── Theme & engine switching ─────────────────────────────────────────────
function setTheme(theme: typeof currentTheme) {
  currentTheme = theme;
  document.querySelectorAll("[id^='btn-theme-']").forEach((b) => b.classList.remove("active"));
  $(`#btn-theme-${theme}`)?.classList.add("active");
  mapManager?.setTheme(theme);
}

function switchEngine(engine: typeof currentEngine) {
  currentEngine = engine;
  engineLabel.textContent = engine === "maplibre" ? "MapLibre GL JS" : "Mapbox GL JS";
  document.querySelectorAll("[id^='btn-engine-']").forEach((b) => b.classList.remove("active"));
  $(`#btn-engine-${engine}`)?.classList.add("active");
  toast(`Switched to ${engine === "maplibre" ? "MapLibre GL JS" : "Mapbox GL JS"}`, "success");
  // Re-init map with new engine (same position)
  // const bounds = mapManager?.getBounds();
  initMap().then(() => {
    if (currentPOIs.length) mapManager?.renderPOIs(currentPOIs);
    if (userLocation) mapManager?.setUserLocation(userLocation.lat, userLocation.lng);
  });
}

// ─── Radius slider ────────────────────────────────────────────────────────
radiusSlider.addEventListener("input", () => {
  const v = parseInt(radiusSlider.value);
  radiusDisplay.textContent = v < 1000 ? `${v}m` : `${(v / 1000).toFixed(1)} km`;
});
radiusSlider.addEventListener("change", refreshNearby);

// ─── Map coordinate tracking ──────────────────────────────────────────────
/*function trackCoords() {
  mapEl.addEventListener("mousemove", async (e) => {
    const me = e as MouseEvent;
    const rect = mapEl.getBoundingClientRect();
    const x = me.clientX - rect.left;
    const y = me.clientY - rect.top;
    // We can't directly unproject without map ref, handled via map events
  });
}*/

// ─── Init map ─────────────────────────────────────────────────────────────
async function initMap() {
  mapManager?.destroy();

  mapManager = new MapManager({
    container: mapEl,
    engine: currentEngine,
    theme: currentTheme,
    center: DEFAULT_CENTER,
    zoom: DEFAULT_ZOOM,
    tileserverUrl: TILESERVER_URL,
    onMapClick: async (lat, lng) => {
      statCoords.textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    },
    onBoundsChange: (_bounds) => {
      // could auto-refresh on pan
    },
  });

  await mapManager.initialize();
}

// ─── Wire up controls ─────────────────────────────────────────────────────
$("#btn-engine-maplibre").addEventListener("click", () => switchEngine("maplibre"));
$("#btn-engine-mapbox").addEventListener("click", () => switchEngine("mapbox"));
$("#btn-theme-light").addEventListener("click", () => setTheme("light"));
$("#btn-theme-dark").addEventListener("click", () => setTheme("dark"));
$("#btn-theme-tileserver").addEventListener("click", () => setTheme("tileserver"));
$("#btn-load-area").addEventListener("click", () => loadVisibleArea());
$("#btn-clear").addEventListener("click", () => {
  mapManager?.clearMarkers();
  currentPOIs = [];
  renderPOIList([]);
  updateStats(0);
});

$("#btn-locate").addEventListener("click", () => {
  if (!navigator.geolocation) { toast("Geolocation not available", "error"); return; }
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      userLocation = { lat: coords.latitude, lng: coords.longitude };
      mapManager?.flyTo(coords.latitude, coords.longitude, 14);
      mapManager?.setUserLocation(coords.latitude, coords.longitude);
      await refreshNearby();
      toast("Found your location!", "success");
    },
    () => toast("Could not get location", "error")
  );
});

panelToggle.addEventListener("click", () => {
  sidePanel.classList.toggle("collapsed");
  panelToggle.textContent = sidePanel.classList.contains("collapsed") ? "›" : "‹";
});

// ─── Bootstrap ────────────────────────────────────────────────────────────
async function bootstrap() {
  buildCategoryGrid();
  await initMap();

  // Load initial POIs (Milan center)
  try {
    const pois = await api.getPOIsInBBox(9.12, 45.43, 9.26, 45.50);
    currentPOIs = pois;
    mapManager?.renderPOIs(pois);
    renderPOIList(pois);
    updateStats(pois.length);
  } catch {
    toast("Could not connect to API — showing demo mode", "info");
  }

  loadingOverlay.classList.add("hidden");
}

bootstrap();
