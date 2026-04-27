import maplibregl from "maplibre-gl";
import type { POI } from "./api.js";

export type MapEngine = "maplibre" | "mapbox";
export type MapTheme = "light" | "dark" | "satellite" | "tileserver";

export interface MapConfig {
  container: HTMLElement;
  engine: MapEngine;
  theme: MapTheme;
  center: [number, number];
  zoom: number;
  tileserverUrl?: string;
  mapboxToken?: string;
  onPoiClick?: (poi: POI) => void;
  onMapClick?: (lat: number, lng: number) => void;
  onBoundsChange?: (bounds: maplibregl.LngLatBounds) => void;
}

// ─── Style URLs ───────────────────────────────────────────────────────────
function getStyleUrl(theme: MapTheme, config: Pick<MapConfig, "tileserverUrl" | "mapboxToken">): string {
  const ts = config.tileserverUrl ?? "http://localhost:8080";
  switch (theme) {
    case "tileserver": return `${ts}/styles/osm-bright/style.json`;
    case "dark":       return "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";
    case "satellite":  return "https://api.maptiler.com/maps/satellite/style.json?key=get_your_own_key";
    case "light":
    default:           return "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
  }
}

// ─── POI Category colors ──────────────────────────────────────────────────
const CATEGORY_COLORS: Record<string, string> = {
  tourism:   "#e74c3c",
  amenity:   "#3498db",
  shop:      "#2ecc71",
  leisure:   "#f39c12",
  transport: "#9b59b6",
  historic:  "#e67e22",
  natural:   "#1abc9c",
  emergency: "#e74c3c",
};

export function getCategoryColor(category: string): string {
  return CATEGORY_COLORS[category] ?? "#95a5a6";
}

export class MapManager {
  private map: maplibregl.Map | null = null;
  private markers: maplibregl.Marker[] = [];
  private popups: maplibregl.Popup[] = [];
  private config: MapConfig;
  private userMarker: maplibregl.Marker | null = null;

  constructor(config: MapConfig) {
    this.config = config;
  }

  async initialize(): Promise<void> {
    const styleUrl = getStyleUrl(this.config.theme, this.config);

    this.map = new maplibregl.Map({
      container: this.config.container,
      style: styleUrl,
      center: this.config.center,
      zoom: this.config.zoom,
      // attributionControl: true,
    });

    this.map.addControl(new maplibregl.NavigationControl(), "top-right");
    this.map.addControl(
      new maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true },
        trackUserLocation: true,
      }),
      "top-right"
    );
    this.map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

    this.map.on("moveend", () => {
      if (this.config.onBoundsChange) {
        this.config.onBoundsChange(this.map!.getBounds());
      }
    });

    this.map.on("click", (e) => {
      if (this.config.onMapClick) {
        this.config.onMapClick(e.lngLat.lat, e.lngLat.lng);
      }
    });

    return new Promise((resolve) => this.map!.on("load", resolve));
  }

  setTheme(theme: MapTheme): void {
    if (!this.map) return;
    this.config.theme = theme;
    this.map.setStyle(getStyleUrl(theme, this.config));
  }

  getBounds(): maplibregl.LngLatBounds | null {
    return this.map?.getBounds() ?? null;
  }

  flyTo(lat: number, lng: number, zoom = 14): void {
    this.map?.flyTo({ center: [lng, lat], zoom, duration: 1200 });
  }

  fitBounds(bounds: { minLat: number; minLng: number; maxLat: number; maxLng: number }): void {
    this.map?.fitBounds(
      [[bounds.minLng, bounds.minLat], [bounds.maxLng, bounds.maxLat]],
      { padding: 60, duration: 1000 }
    );
  }

  // ─── POI Markers ────────────────────────────────────────────────────────
  renderPOIs(pois: POI[], onClickCallback?: (poi: POI) => void): void {
    this.clearMarkers();

    for (const poi of pois) {
      const color = getCategoryColor(poi.category);
      const el = this.createMarkerElement(color, poi.category);

      const popup = new maplibregl.Popup({ offset: 28, closeButton: true, maxWidth: "280px" })
        .setHTML(this.buildPopupHTML(poi));

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([poi.longitude, poi.latitude])
        .setPopup(popup)
        .addTo(this.map!);

      if (onClickCallback) {
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          onClickCallback(poi);
        });
      }

      this.markers.push(marker);
      this.popups.push(popup);
    }
  }

  clearMarkers(): void {
    this.markers.forEach((m) => m.remove());
    this.popups.forEach((p) => p.remove());
    this.markers = [];
    this.popups = [];
  }

  setUserLocation(lat: number, lng: number): void {
    this.userMarker?.remove();
    const el = document.createElement("div");
    el.className = "user-location-marker";
    el.innerHTML = `<div class="pulse"></div><div class="dot"></div>`;
    this.userMarker = new maplibregl.Marker({ element: el })
      .setLngLat([lng, lat])
      .addTo(this.map!);
  }

  // ─── GeoJSON layer (areas / routes) ─────────────────────────────────────
  addGeoJSONLayer(id: string, geojson: GeoJSON.FeatureCollection, paint: Record<string, unknown>): void {
    if (!this.map) return;
    if (this.map.getSource(id)) {
      (this.map.getSource(id) as maplibregl.GeoJSONSource).setData(geojson);
    } else {
      this.map.addSource(id, { type: "geojson", data: geojson });
      this.map.addLayer({ id, source: id, type: "fill", paint } as maplibregl.FillLayerSpecification);
    }
  }

  destroy(): void {
    this.clearMarkers();
    this.userMarker?.remove();
    this.map?.remove();
    this.map = null;
  }

  // ─── Private helpers ─────────────────────────────────────────────────────
  private createMarkerElement(color: string, category: string): HTMLElement {
    const el = document.createElement("div");
    el.className = "poi-marker";
    el.setAttribute("data-category", category);

    // inner element holds the visual rotation/scale so maplibre's positioning transform
    // (applied inline on the outer element) is not overwritten by hover handlers.
    const inner = document.createElement("div");
    inner.className = "poi-marker-inner";
    inner.style.cssText = `
      width: 32px; height: 32px; border-radius: 50% 50% 50% 0;
      background: ${color}; border: 2px solid white;
      transform: rotate(-45deg); cursor: pointer;
      box-shadow: 0 2px 8px rgba(0,0,0,0.3);
      transition: transform 0.15s ease;
      display: block;
    `;

    el.title = category;
    inner.addEventListener("mouseenter", () => { inner.style.transform = "rotate(-45deg) scale(1.2)"; });
    inner.addEventListener("mouseleave", () => { inner.style.transform = "rotate(-45deg) scale(1)"; });

    el.appendChild(inner);
    return el;
  }

  private buildPopupHTML(poi: POI): string {
    const color = getCategoryColor(poi.category);
    const distance = poi.distanceMeters
      ? `<span class="popup-distance">${poi.distanceMeters < 1000
          ? `${Math.round(poi.distanceMeters)}m`
          : `${(poi.distanceMeters / 1000).toFixed(1)}km`} away</span>`
      : "";

    const tagHtml = Object.entries(poi.tags)
      .filter(([k]) => !["name", "source", "created_by"].includes(k))
      .slice(0, 5)
      .map(([k, v]) => `<div class="popup-tag"><span>${k}</span><span>${v}</span></div>`)
      .join("");

    return `
      <div class="popup-content">
        <div class="popup-header" style="border-left: 4px solid ${color}">
          <h3>${poi.name}</h3>
          <span class="popup-badge" style="background:${color}20;color:${color}">${poi.subcategory ?? poi.category}</span>
          ${distance}
        </div>
        ${tagHtml ? `<div class="popup-tags">${tagHtml}</div>` : ""}
        <div class="popup-actions">
          <button class="popup-btn" onclick="window.open('https://www.openstreetmap.org/node/${poi.osmId}', '_blank')">View on OSM</button>
          <button class="popup-btn popup-btn-primary" data-bookmark-poi="${poi.id}">Bookmark</button>
        </div>
      </div>
    `;
  }
}
