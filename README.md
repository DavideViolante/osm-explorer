# 🗺 OSM Explorer

> An interactive OpenStreetMap data browser with self-hosted vector tiles, PostGIS spatial queries, and a dual MapLibre GL / Mapbox GL frontend.

![CI](https://github.com/YOUR_USERNAME/osm-explorer/actions/workflows/ci.yml/badge.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.5-blue?logo=typescript)
![MapLibre](https://img.shields.io/badge/MapLibre_GL-4.4-green?logo=mapbox)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker)
![License](https://img.shields.io/badge/License-MIT-yellow)

---

![OSM Explorer preview](image.png)

---

## ✨ Features

| Feature | Description |
|---|---|
| 🗺 **Dual map engine** | Toggle between MapLibre GL JS (open-source) and Mapbox GL JS at runtime |
| 🖥 **Self-hosted tiles** | TileServer GL serves vector tiles from a local `.mbtiles` file |
| 🗄 **PostGIS backend** | Spatial queries: radius search, bounding-box filter, distance sorting |
| 🔴 **Live OSM data** | Import POIs from the Overpass API directly into PostGIS |
| 📍 **Geocoding** | Forward & reverse geocoding via Nominatim (OSM-native, no API key) |
| 🔖 **Bookmarks** | Session-based bookmark system stored in PostgreSQL |
| ⚡ **TypeScript** | End-to-end type safety — shared interfaces for API contracts |
| 🐳 **Docker Compose** | One-command startup: DB + TileServer + Backend + Frontend |
| 🔄 **CI/CD** | GitHub Actions: typecheck → Docker build → integration test |

---

## 🏗 Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Browser                             │
│                                                         │
│   ┌─────────────────────────────────────────────────┐  │
│   │           Frontend (Vite + TypeScript)           │  │
│   │                                                  │  │
│   │  ┌──────────────────┐  ┌──────────────────────┐ │  │
│   │  │  MapLibre GL JS  │  │   Mapbox GL JS        │ │  │
│   │  │  (open-source)   │  │   (proprietary SDK)   │ │  │
│   │  └──────────────────┘  └──────────────────────┘ │  │
│   │           │                      │               │  │
│   │           └────────┬─────────────┘               │  │
│   │                    │                             │  │
│   └────────────────────┼─────────────────────────────┘  │
│                        │                                │
└────────────────────────┼────────────────────────────────┘
                         │
          ┌──────────────┼──────────────────┐
          │              │                  │
          ▼              ▼                  ▼
   ┌─────────────┐ ┌───────────────┐ ┌────────────┐
   │  Backend    │ │  TileServer   │ │  Nominatim │
   │  Express    │ │  GL           │ │  (OSM)     │
   │  TypeScript │ │  Port 8080    │ └────────────┘
   │  Port 3001  │ └───────┬───────┘
   └──────┬──────┘         │
          │                │ Vector tiles (.mbtiles)
          ▼                │
   ┌─────────────┐         │
   │  PostgreSQL │◄────────┘
   │  + PostGIS  │
   │  Port 5432  │
   └─────────────┘
          ▲
          │ (import)
   ┌─────────────┐
   │  Overpass   │
   │  API (OSM)  │
   └─────────────┘
```

---

## 🚀 Quick Start

### Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) ≥ 24
- [Node.js](https://nodejs.org) ≥ 18 (for local dev)
- An `.mbtiles` file (see [Downloading tiles](#downloading-tiles))

### 1. Clone & configure

```bash
git clone https://github.com/YOUR_USERNAME/osm-explorer.git
cd osm-explorer
cp .env.example .env
```

### 2. Download vector tiles

OSM Explorer needs an `.mbtiles` file for the self-hosted tile server.

**Option A — Small area (recommended for dev):**
```bash
# Download a free city extract from maptiler.com or openmaptiles.org
# Place it at:
mkdir -p tileserver/mbtiles
cp your-city.mbtiles tileserver/mbtiles/osm.mbtiles
```

**Option B — Generate with osmium (custom area):**
```bash
# Install: brew install osmium-tool (macOS) / apt install osmium-tool (Ubuntu)
# Download a .osm.pbf from https://download.geofabrik.de/
osmium extract --bbox=9.06,45.38,9.30,45.55 italy-latest.osm.pbf -o milan.osm.pbf
# Then convert to mbtiles with tilemaker or planetiler
```

### 3. Start all services

```bash
docker compose up -d
```

| Service | URL |
|---|---|
| 🌐 Frontend | http://localhost:3000 |
| ⚙ Backend API | http://localhost:3001 |
| 🗺 TileServer GL | http://localhost:8080 |
| 🗄 PostgreSQL | localhost:5432 |

### 4. Seed initial data

```bash
# Seed Milan POIs from Overpass API
npm run seed -- --city=milan

# Other available cities: rome, london, paris
npm run seed -- --city=rome
```

---

## 🛠 Local Development

```bash
# Install all workspace dependencies
npm install

# Start backend + frontend in watch mode
npm run dev

# Backend only (port 3001)
npm run dev -w backend

# Frontend only (port 5173, with Vite HMR)
npm run dev -w frontend
```

---

## 📡 API Reference

### POIs

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/pois?bbox=minLng,minLat,maxLng,maxLat` | POIs in bounding box |
| `GET` | `/api/pois?q=search term` | Full-text name search |
| `GET` | `/api/pois/nearby?lat=&lng=&radius=&category=` | POIs within radius (uses PostGIS `ST_DWithin`) |
| `GET` | `/api/pois/:id` | Single POI by ID |
| `POST` | `/api/pois/import` | Import from Overpass API |

### Geocoding

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/geocode?q=address` | Forward geocode (Nominatim) |
| `GET` | `/api/geocode/reverse?lat=&lng=` | Reverse geocode |

### Bookmarks

| Method | Endpoint | Headers | Description |
|---|---|---|---|
| `GET` | `/api/bookmarks` | `x-session-id` | List bookmarks |
| `POST` | `/api/bookmarks` | `x-session-id` | Create bookmark |
| `DELETE` | `/api/bookmarks/:id` | `x-session-id` | Delete bookmark |

---

## 🗄 Database Schema

```sql
-- Spatial POI table with PostGIS geometry
CREATE TABLE pois (
  id          BIGSERIAL PRIMARY KEY,
  osm_id      BIGINT UNIQUE,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,      -- amenity | tourism | shop | leisure | ...
  subcategory TEXT,
  tags        JSONB,              -- raw OSM tags
  geom        GEOMETRY(Point, 4326)  -- WGS84 coordinates
);

-- Spatial index for fast bbox + radius queries
CREATE INDEX pois_geom_idx ON pois USING GIST(geom);

-- PostGIS radius function (uses geography for accurate meter distances)
SELECT * FROM pois_within_radius(45.464, 9.190, 1000);
-- Returns POIs within 1km of Milan Duomo, sorted by distance
```

---

## 🗺 Map Engines

OSM Explorer demonstrates both major GL map SDKs side-by-side:

| | MapLibre GL JS | Mapbox GL JS |
|---|---|---|
| **License** | BSD-3 (open-source) | Proprietary (API key required) |
| **Bundle size** | ~600KB | ~900KB |
| **Tile sources** | Any (self-hosted ✅) | Mapbox-preferred |
| **Offline maps** | ✅ | ⚠ Limited |
| **3D terrain** | ✅ | ✅ |

The `MapManager` class in `frontend/src/services/mapManager.ts` abstracts both engines behind a common interface. Switching engines re-initializes the map in place with the same camera position.

---

## 📦 Tech Stack

```
Frontend
├── MapLibre GL JS 4.4     — Open-source WebGL map renderer
├── Mapbox GL JS 3.5       — Proprietary WebGL map renderer
├── TypeScript 5.5         — Type-safe frontend code
└── Vite 5                 — Dev server & bundler

Backend
├── Node.js 20 + Express 4 — REST API server
├── TypeScript 5.5         — End-to-end type safety
├── pg (node-postgres)     — PostgreSQL client
├── Zod 3                  — Request validation
└── Helmet + rate-limit    — Security middleware

Infrastructure
├── PostgreSQL 16 + PostGIS 3.4  — Spatial database
├── TileServer GL (MapTiler)      — Self-hosted vector tiles
├── Docker Compose               — Local orchestration
└── GitHub Actions               — CI/CD pipeline

Data
├── OpenStreetMap          — Map data (© ODbL)
├── Overpass API           — Live OSM data queries
└── Nominatim              — Geocoding (OSM-native)
```

---

## 📄 License

MIT © 2024 — Built with ❤ and OpenStreetMap data

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL license.
