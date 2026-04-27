-- Enable PostGIS extensions
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS postgis_topology;
CREATE EXTENSION IF NOT EXISTS fuzzystrmatch;
CREATE EXTENSION IF NOT EXISTS postgis_tiger_geocoder;

-- ─── POI (Points of Interest) ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pois (
  id          BIGSERIAL PRIMARY KEY,
  osm_id      BIGINT UNIQUE,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,          -- amenity, tourism, shop, etc.
  subcategory TEXT,                   -- restaurant, museum, supermarket, etc.
  tags        JSONB DEFAULT '{}',
  geom        GEOMETRY(Point, 4326) NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  updated_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Areas (polygons: parks, buildings, neighborhoods) ───────────────────
CREATE TABLE IF NOT EXISTS areas (
  id          BIGSERIAL PRIMARY KEY,
  osm_id      BIGINT UNIQUE,
  name        TEXT NOT NULL,
  area_type   TEXT NOT NULL,          -- park, building, landuse, boundary
  tags        JSONB DEFAULT '{}',
  geom        GEOMETRY(MultiPolygon, 4326),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Routes (ways: roads, paths, rivers) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS routes (
  id          BIGSERIAL PRIMARY KEY,
  osm_id      BIGINT UNIQUE,
  name        TEXT,
  route_type  TEXT NOT NULL,          -- highway, cycleway, footway, waterway
  tags        JSONB DEFAULT '{}',
  geom        GEOMETRY(MultiLineString, 4326),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── User bookmarks ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bookmarks (
  id          BIGSERIAL PRIMARY KEY,
  session_id  TEXT NOT NULL,
  name        TEXT NOT NULL,
  description TEXT,
  poi_id      BIGINT REFERENCES pois(id) ON DELETE CASCADE,
  custom_geom GEOMETRY(Point, 4326),
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- ─── Spatial indexes ─────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS pois_geom_idx    ON pois    USING GIST(geom);
CREATE INDEX IF NOT EXISTS areas_geom_idx   ON areas   USING GIST(geom);
CREATE INDEX IF NOT EXISTS routes_geom_idx  ON routes  USING GIST(geom);
CREATE INDEX IF NOT EXISTS pois_category_idx ON pois   (category);
CREATE INDEX IF NOT EXISTS pois_tags_idx    ON pois    USING GIN(tags);

-- ─── Seed sample data (Milan, Italy) ─────────────────────────────────────
INSERT INTO pois (osm_id, name, category, subcategory, tags, geom) VALUES
  (1000001, 'Duomo di Milano',       'tourism',  'attraction', '{"tourism":"attraction","historic":"cathedral","wikidata":"Q13416"}',   ST_SetSRID(ST_MakePoint(9.1919, 45.4641), 4326)),
  (1000002, 'Castello Sforzesco',    'tourism',  'attraction', '{"tourism":"attraction","historic":"castle","wikidata":"Q131544"}',     ST_SetSRID(ST_MakePoint(9.1796, 45.4705), 4326)),
  (1000003, 'Pinacoteca di Brera',   'tourism',  'museum',     '{"tourism":"museum","name:en":"Brera Art Gallery"}',                   ST_SetSRID(ST_MakePoint(9.1876, 45.4721), 4326)),
  (1000004, 'Galleria Vittorio Emanuele II', 'tourism', 'attraction', '{"tourism":"attraction","historic":"yes"}',                     ST_SetSRID(ST_MakePoint(9.1899, 45.4654), 4326)),
  (1000005, 'Navigli',               'tourism',  'attraction', '{"tourism":"attraction","description":"Historic canal district"}',     ST_SetSRID(ST_MakePoint(9.1729, 45.4535), 4326)),
  (1000006, 'Parco Sempione',        'leisure',  'park',       '{"leisure":"park","wikidata":"Q736230"}',                              ST_SetSRID(ST_MakePoint(9.1767, 45.4728), 4326)),
  (1000007, 'Stazione Centrale',     'transport','station',    '{"railway":"station","name:en":"Milano Centrale"}',                   ST_SetSRID(ST_MakePoint(9.2041, 45.4856), 4326)),
  (1000008, 'Teatro alla Scala',     'amenity',  'theatre',    '{"amenity":"theatre","wikidata":"Q26273"}',                           ST_SetSRID(ST_MakePoint(9.1896, 45.4677), 4326)),
  (1000009, 'Università degli Studi','amenity',  'university', '{"amenity":"university","wikidata":"Q210694"}',                      ST_SetSRID(ST_MakePoint(9.2019, 45.4603), 4326)),
  (1000010, 'Mercato Centrale',      'shop',     'market',     '{"shop":"mall","name":"Mercato Centrale Milano"}',                    ST_SetSRID(ST_MakePoint(9.2042, 45.4860), 4326))
ON CONFLICT (osm_id) DO NOTHING;

-- ─── Helper function: find POIs within radius ─────────────────────────────
CREATE OR REPLACE FUNCTION pois_within_radius(
  lat FLOAT, lng FLOAT, radius_meters FLOAT
)
RETURNS TABLE (
  id BIGINT, osm_id BIGINT, name TEXT, category TEXT, subcategory TEXT,
  tags JSONB, latitude FLOAT, longitude FLOAT, distance_m FLOAT
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    p.id, p.osm_id, p.name, p.category, p.subcategory, p.tags,
    ST_Y(p.geom)::FLOAT AS latitude,
    ST_X(p.geom)::FLOAT AS longitude,
    ST_Distance(
      p.geom::GEOGRAPHY,
      ST_SetSRID(ST_MakePoint(lng, lat), 4326)::GEOGRAPHY
    )::FLOAT AS distance_m
  FROM pois p
  WHERE ST_DWithin(
    p.geom::GEOGRAPHY,
    ST_SetSRID(ST_MakePoint(lng, lat), 4326)::GEOGRAPHY,
    radius_meters
  )
  ORDER BY distance_m;
END;
$$ LANGUAGE plpgsql;
