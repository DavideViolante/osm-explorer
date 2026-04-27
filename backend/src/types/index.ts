// ─── Shared TypeScript types for OSM Explorer ─────────────────────────────

export interface POI {
  id: number;
  osmId: number | null;
  name: string;
  category: string;
  subcategory: string | null;
  tags: Record<string, string>;
  latitude: number;
  longitude: number;
  createdAt: string;
  updatedAt: string;
}

export interface POIWithDistance extends POI {
  distanceMeters: number;
}

export interface Area {
  id: number;
  osmId: number | null;
  name: string;
  areaType: string;
  tags: Record<string, string>;
  geojson: any; //GeoJSON.MultiPolygon | null;
  createdAt: string;
}

export interface Route {
  id: number;
  osmId: number | null;
  name: string | null;
  routeType: string;
  tags: Record<string, string>;
  geojson: any; //GeoJSON.MultiLineString | null;
  createdAt: string;
}

export interface Bookmark {
  id: number;
  sessionId: string;
  name: string;
  description: string | null;
  poiId: number | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
}

export interface BoundingBox {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

export interface OverpassNode {
  type: "node";
  id: number;
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

export interface OverpassWay {
  type: "way";
  id: number;
  nodes: number[];
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

export type OverpassElement = OverpassNode | OverpassWay;

export interface OverpassResponse {
  version: number;
  generator: string;
  osm3s: {
    timestamp_osm_base: string;
    copyright: string;
  };
  elements: OverpassElement[];
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
  };
}

export type POICategory =
  | "amenity"
  | "tourism"
  | "shop"
  | "leisure"
  | "transport"
  | "historic"
  | "natural"
  | "emergency";
