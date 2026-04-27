import { Router, Request, Response } from "express";
import { z } from "zod";
import * as db from "../services/database.js";
import { fetchPOIsFromOverpass } from "../services/overpass.js";
import type { ApiResponse, POI } from "../types/index.js";

export const poisRouter = Router();

// ─── GET /api/pois?bbox=minLng,minLat,maxLng,maxLat&category=X ───────────
poisRouter.get("/", async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      bbox: z
        .string()
        .regex(/^-?\d+\.?\d*,-?\d+\.?\d*,-?\d+\.?\d*,-?\d+\.?\d*$/)
        .optional(),
      category: z.string().optional(),
      q: z.string().optional(),
    });

    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        // @ts-expect-error asd
        error: parsed.error.flatten().fieldErrors,
      } satisfies ApiResponse<never>);
    }

    const { bbox, category, q } = parsed.data;
    const categories = category ? category.split(",").map((s) => s.trim()).filter(Boolean) : undefined;

    // Full-text search mode
    if (q) {
      const pois = await db.searchPOIsByName(q);
      return res.json({ success: true, data: pois, meta: { total: pois.length } } satisfies ApiResponse<POI[]>);
    }

    // BBox mode
    if (bbox) {
      const [minLng, minLat, maxLng, maxLat] = bbox.split(",").map(Number);
      const pois = await db.findPOIsInBBox({ minLng, minLat, maxLng, maxLat });
      const filtered = categories ? pois.filter((p) => categories.includes(p.category)) : pois;
      return res.json({ success: true, data: filtered, meta: { total: filtered.length } } satisfies ApiResponse<POI[]>);
    }

    return res.status(400).json({
      success: false,
      error: "Provide either ?bbox= or ?q= query parameter",
    } satisfies ApiResponse<never>);
  } catch (err) {
    console.error("[GET /pois]", err);
    return res.status(500).json({ success: false, error: "Internal server error" });
  }
});

// ─── GET /api/pois/nearby?lat=&lng=&radius=&category= ────────────────────
poisRouter.get("/nearby", async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      lat: z.coerce.number().min(-90).max(90),
      lng: z.coerce.number().min(-180).max(180),
      radius: z.coerce.number().min(50).max(50_000).default(1000),
      category: z.string().optional(),
    });

    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: parsed.error.flatten().fieldErrors });
    }

    const { lat, lng, radius, category } = parsed.data;
    const categoriesNearby = category ? category.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
    const pois = await db.findPOIsNear(lat, lng, radius);
    const filtered = categoriesNearby ? pois.filter((p) => categoriesNearby.includes(p.category)) : pois;

    return res.json({
      success: true,
      data: filtered,
      meta: { total: filtered.length },
    });
  } catch (err) {
    console.error("[GET /pois/nearby]", err);
    return res.status(500).json({ success: false, error: "Internal server error" });
  }
});

// ─── GET /api/pois/:id ────────────────────────────────────────────────────
poisRouter.get("/:id", async (req: Request, res: Response) => {
  const id = parseInt(req.params.id);
  if (isNaN(id)) return res.status(400).json({ success: false, error: "Invalid ID" });

  const poi = await db.findPOIById(id);
  if (!poi) return res.status(404).json({ success: false, error: "POI not found" });

  return res.json({ success: true, data: poi });
});

// ─── POST /api/pois (import from Overpass) ────────────────────────────────
poisRouter.post("/import", async (req: Request, res: Response) => {
  try {
    const schema = z.object({
      bbox: z.object({
        minLng: z.number(),
        minLat: z.number(),
        maxLng: z.number(),
        maxLat: z.number(),
      }),
      categories: z.array(z.string()).min(1).default(["amenity", "tourism", "shop"]),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: parsed.error.flatten() });
    }

    const { bbox, categories } = parsed.data;
    const overpassPOIs = await fetchPOIsFromOverpass(bbox, categories);

    let imported = 0;
    const errors: string[] = [];

    for (const poi of overpassPOIs) {
      try {
        // @ts-expect-error asd
        await db.insertPOI(poi);
        imported++;
      } catch (err) {
        // Skip duplicates (unique constraint on osm_id)
        if ((err as NodeJS.ErrnoException).code !== "23505") {
          errors.push(`Failed to insert ${poi.name}: ${(err as Error).message}`);
        }
      }
    }

    return res.status(201).json({
      success: true,
      data: { imported, skipped: overpassPOIs.length - imported, errors },
    });
  } catch (err) {
    console.error("[POST /pois/import]", err);
    return res.status(500).json({ success: false, error: String(err) });
  }
});
