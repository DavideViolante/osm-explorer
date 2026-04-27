// ─── OSM Explorer API Client ──────────────────────────────────────────────

export interface POI {
  id: number;
  osmId: number | null;
  name: string;
  category: string;
  subcategory: string | null;
  tags: Record<string, string>;
  latitude: number;
  longitude: number;
  distanceMeters?: number;
}

export interface GeocodeResult {
  lat: number;
  lng: number;
  displayName: string;
  boundingBox: { minLat: number; minLng: number; maxLat: number; maxLng: number };
}

export interface Bookmark {
  id: number;
  name: string;
  description: string | null;
  poiId: number | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
}

// @ts-expect-error asd
const BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001";
const SESSION_ID = (() => {
  let id = localStorage.getItem("osm_session");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("osm_session", id); }
  return id;
})();

async function apiFetch<T>(path: string, opts?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      "x-session-id": SESSION_ID,
      ...(opts?.headers ?? {}),
    },
  });
  const json = await res.json();
  if (!json.success) throw new Error(json.error ?? "API error");
  return json.data as T;
}

export const api = {
  // ─── POIs ─────────────────────────────────────────────────────────
  async getPOIsInBBox(
    minLng: number, minLat: number, maxLng: number, maxLat: number,
    category?: string | string[]
  ): Promise<POI[]> {
    const params = new URLSearchParams({
      bbox: `${minLng},${minLat},${maxLng},${maxLat}`,
      ...(category ? { category: Array.isArray(category) ? category.join(",") : category } : {}),
    });
    return apiFetch<POI[]>(`/api/pois?${params}`);
  },

  async getPOIsNearby(
    lat: number, lng: number,
    radiusMeters = 1000,
    category?: string | string[]
  ): Promise<POI[]> {
    const params = new URLSearchParams({
      lat: String(lat), lng: String(lng),
      radius: String(radiusMeters),
      ...(category ? { category: Array.isArray(category) ? category.join(",") : category } : {}),
    });
    return apiFetch<POI[]>(`/api/pois/nearby?${params}`);
  },

  async searchPOIs(q: string): Promise<POI[]> {
    return apiFetch<POI[]>(`/api/pois?q=${encodeURIComponent(q)}`);
  },

  async getPOI(id: number): Promise<POI> {
    return apiFetch<POI>(`/api/pois/${id}`);
  },

  // ─── Geocoding ────────────────────────────────────────────────────
  async geocode(address: string): Promise<GeocodeResult> {
    return apiFetch<GeocodeResult>(`/api/geocode?q=${encodeURIComponent(address)}`);
  },

  async reverseGeocode(lat: number, lng: number) {
    return apiFetch<{ displayName: string; address: Record<string, string> }>(
      `/api/geocode/reverse?lat=${lat}&lng=${lng}`
    );
  },

  // ─── Bookmarks ────────────────────────────────────────────────────
  async getBookmarks(): Promise<Bookmark[]> {
    return apiFetch<Bookmark[]>("/api/bookmarks");
  },

  async createBookmark(data: {
    name: string; description?: string;
    poiId?: number; latitude?: number; longitude?: number;
  }): Promise<Bookmark> {
    return apiFetch<Bookmark>("/api/bookmarks", {
      method: "POST",
      body: JSON.stringify(data),
    });
  },

  async deleteBookmark(id: number): Promise<void> {
    await apiFetch(`/api/bookmarks/${id}`, { method: "DELETE" });
  },

  // ─── Stats ────────────────────────────────────────────────────────
  async getStats(): Promise<Record<string, number>> {
    return apiFetch<Record<string, number>>("/api/stats");
  },
};
