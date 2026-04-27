import type {
  OverpassResponse,
  OverpassNode,
  BoundingBox,
  POI,
} from "../types/index.js";

const OVERPASS_URL =
  process.env.OVERPASS_API_URL || "https://overpass-api.de/api/interpreter";

const TIMEOUT_MS = 30_000;

/**
 * Execute an Overpass QL query and return raw response
 */
export async function runOverpassQuery(
  ql: string
): Promise<OverpassResponse> {
  const body = `data=${encodeURIComponent(ql)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch(OVERPASS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Overpass returned HTTP ${res.status}`);
    }

    return (await res.json()) as OverpassResponse;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch POIs by category within a bounding box from Overpass API
 */
export async function fetchPOIsFromOverpass(
  bbox: BoundingBox,
  categories: string[]
): Promise<Omit<POI, "id" | "createdAt" | "updatedAt">[]> {
  const { minLat, minLng, maxLat, maxLng } = bbox;
  const bboxStr = `${minLat},${minLng},${maxLat},${maxLng}`;

  const filters = categories
    .map((cat) => `node["${cat}"](${bboxStr});`)
    .join("\n");

  const ql = `
    [out:json][timeout:25];
    (
      ${filters}
    );
    out body;
  `;

  const response = await runOverpassQuery(ql);

  return response.elements
    .filter((el): el is OverpassNode => el.type === "node" && !!el.tags?.name)
    .map((node) => {
      const tags = node.tags ?? {};
      const category = categories.find((c) => tags[c]) ?? "amenity";
      return {
        osmId: node.id,
        name: tags.name ?? `OSM Node ${node.id}`,
        category,
        subcategory: tags[category] ?? null,
        tags,
        latitude: node.lat,
        longitude: node.lon,
      };
    });
}

/**
 * Nominatim geocoding — forward (address → coords)
 */
export async function geocodeAddress(query: string): Promise<{
  lat: number;
  lng: number;
  displayName: string;
  boundingBox: BoundingBox;
} | null> {
  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", query);
  url.searchParams.set("format", "json");
  url.searchParams.set("limit", "1");
  url.searchParams.set("addressdetails", "1");

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": "OSM-Explorer/1.0 (portfolio project)" },
  });

  if (!res.ok) return null;

  const data = (await res.json()) as Array<{
    lat: string;
    lon: string;
    display_name: string;
    boundingbox: string[];
  }>;

  if (!data.length) return null;

  const hit = data[0];
  const [minLat, maxLat, minLng, maxLng] = hit.boundingbox.map(Number);

  return {
    lat: parseFloat(hit.lat),
    lng: parseFloat(hit.lon),
    displayName: hit.display_name,
    boundingBox: { minLat, minLng, maxLat, maxLng },
  };
}

/**
 * Nominatim reverse geocoding — coords → address
 */
export async function reverseGeocode(
  lat: number,
  lng: number
): Promise<{ displayName: string; address: Record<string, string> } | null> {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("format", "json");

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": "OSM-Explorer/1.0 (portfolio project)" },
  });

  if (!res.ok) return null;

  const data = (await res.json()) as {
    display_name: string;
    address: Record<string, string>;
  };

  return { displayName: data.display_name, address: data.address };
}
