import { Pool, PoolClient } from "pg";
import type { POI, POIWithDistance, Bookmark, BoundingBox } from "../types/index.js";

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = new Pool({
      connectionString:
        process.env.DATABASE_URL ||
        "postgresql://osm_user:osm_password@localhost:5432/osm_explorer",
      max: 20,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });

    pool.on("error", (err) => {
      console.error("[DB] Unexpected pool error:", err.message);
    });
  }
  return pool;
}

export async function query<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const client = await getPool().connect();
  try {
    const result = await client.query(sql, params);
    return result.rows as T[];
  } finally {
    client.release();
  }
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// ─── POI Queries ──────────────────────────────────────────────────────────

export async function findPOIsInBBox(bbox: BoundingBox): Promise<POI[]> {
  const sql = `
    SELECT
      id, osm_id AS "osmId", name, category, subcategory, tags,
      ST_Y(geom) AS latitude, ST_X(geom) AS longitude,
      created_at AS "createdAt", updated_at AS "updatedAt"
    FROM pois
    WHERE geom && ST_MakeEnvelope($1, $2, $3, $4, 4326)
    ORDER BY name
    LIMIT 500
  `;
  return query<POI>(sql, [bbox.minLng, bbox.minLat, bbox.maxLng, bbox.maxLat]);
}

export async function findPOIsNear(
  lat: number,
  lng: number,
  radiusMeters: number,
  category?: string
): Promise<POIWithDistance[]> {
  const sql = `
    SELECT
      id, osm_id AS "osmId", name, category, subcategory, tags,
      latitude, longitude,
      distance_m AS "distanceMeters"
    FROM pois_within_radius($1, $2, $3)
    ${category ? "WHERE category = $4" : ""}
    LIMIT 100
  `;
  const params: unknown[] = [lat, lng, radiusMeters];
  if (category) params.push(category);
  return query<POIWithDistance>(sql, params);
}

export async function findPOIById(id: number): Promise<POI | null> {
  const rows = await query<POI>(
    `SELECT
      id, osm_id AS "osmId", name, category, subcategory, tags,
      ST_Y(geom) AS latitude, ST_X(geom) AS longitude,
      created_at AS "createdAt", updated_at AS "updatedAt"
    FROM pois WHERE id = $1`,
    [id]
  );
  return rows[0] ?? null;
}

export async function searchPOIsByName(
  term: string,
  limit = 20
): Promise<POI[]> {
  return query<POI>(
    `SELECT
      id, osm_id AS "osmId", name, category, subcategory, tags,
      ST_Y(geom) AS latitude, ST_X(geom) AS longitude,
      created_at AS "createdAt", updated_at AS "updatedAt"
    FROM pois
    WHERE name ILIKE $1
    ORDER BY name
    LIMIT $2`,
    [`%${term}%`, limit]
  );
}

export async function insertPOI(data: {
  osmId?: number;
  name: string;
  category: string;
  subcategory?: string;
  tags?: Record<string, string>;
  latitude: number;
  longitude: number;
}): Promise<POI> {
  const rows = await query<POI>(
    `INSERT INTO pois (osm_id, name, category, subcategory, tags, geom)
     VALUES ($1, $2, $3, $4, $5, ST_SetSRID(ST_MakePoint($7, $6), 4326))
     RETURNING
       id, osm_id AS "osmId", name, category, subcategory, tags,
       ST_Y(geom) AS latitude, ST_X(geom) AS longitude,
       created_at AS "createdAt", updated_at AS "updatedAt"`,
    [
      data.osmId ?? null,
      data.name,
      data.category,
      data.subcategory ?? null,
      JSON.stringify(data.tags ?? {}),
      data.latitude,
      data.longitude,
    ]
  );
  return rows[0];
}

// ─── Bookmark Queries ─────────────────────────────────────────────────────

export async function getBookmarks(sessionId: string): Promise<Bookmark[]> {
  return query<Bookmark>(
    `SELECT
      b.id, b.session_id AS "sessionId", b.name, b.description, b.poi_id AS "poiId",
      COALESCE(ST_Y(b.custom_geom), ST_Y(p.geom)) AS latitude,
      COALESCE(ST_X(b.custom_geom), ST_X(p.geom)) AS longitude,
      b.created_at AS "createdAt"
    FROM bookmarks b
    LEFT JOIN pois p ON p.id = b.poi_id
    WHERE b.session_id = $1
    ORDER BY b.created_at DESC`,
    [sessionId]
  );
}

export async function createBookmark(data: {
  sessionId: string;
  name: string;
  description?: string;
  poiId?: number;
  latitude?: number;
  longitude?: number;
}): Promise<Bookmark> {
  if (data.latitude != null && data.longitude != null) {
    const rows = await query<Bookmark>(
      `INSERT INTO bookmarks (session_id, name, description, poi_id, custom_geom)
       VALUES ($1, $2, $3, $4,
         ST_SetSRID(ST_MakePoint($6::double precision, $5::double precision), 4326)
       )
       RETURNING id, session_id AS "sessionId", name, description, poi_id AS "poiId",
         created_at AS "createdAt"`,
      [
        data.sessionId,
        data.name,
        data.description ?? null,
        data.poiId ?? null,
        data.latitude,
        data.longitude,
      ]
    );
    return rows[0];
  }

  const rows = await query<Bookmark>(
    `INSERT INTO bookmarks (session_id, name, description, poi_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, session_id AS "sessionId", name, description, poi_id AS "poiId",
       created_at AS "createdAt"`,
    [data.sessionId, data.name, data.description ?? null, data.poiId ?? null]
  );
  return rows[0];
}

export async function deleteBookmark(
  id: number,
  sessionId: string
): Promise<boolean> {
  const rows = await query(
    "DELETE FROM bookmarks WHERE id = $1 AND session_id = $2 RETURNING id",
    [id, sessionId]
  );
  return rows.length > 0;
}

// ─── Stats ────────────────────────────────────────────────────────────────

export async function getStats(): Promise<Record<string, number>> {
  const rows = await query<{ category: string; count: string }>(
    `SELECT category, COUNT(*)::int AS count FROM pois GROUP BY category ORDER BY count DESC`
  );
  return Object.fromEntries(rows.map((r) => [r.category, parseInt(r.count)]));
}
