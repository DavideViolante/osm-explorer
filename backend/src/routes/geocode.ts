import { Router, Request, Response } from "express";
import { z } from "zod";
import { geocodeAddress, reverseGeocode } from "../services/overpass.js";
import * as db from "../services/database.js";

export const geocodeRouter = Router();
export const bookmarksRouter = Router();

// ─── GET /api/geocode?q=address ──────────────────────────────────────────
geocodeRouter.get("/", async (req: Request, res: Response) => {
  const q = String(req.query.q ?? "").trim();
  if (!q) return res.status(400).json({ success: false, error: "q is required" });

  try {
    const result = await geocodeAddress(q);
    if (!result) return res.status(404).json({ success: false, error: "Location not found" });
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

// ─── GET /api/geocode/reverse?lat=&lng= ──────────────────────────────────
geocodeRouter.get("/reverse", async (req: Request, res: Response) => {
  const schema = z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
  });
  const parsed = schema.safeParse(req.query);
  if (!parsed.success) return res.status(400).json({ success: false, error: "Invalid lat/lng" });

  try {
    const result = await reverseGeocode(parsed.data.lat, parsed.data.lng);
    if (!result) return res.status(404).json({ success: false, error: "No result" });
    return res.json({ success: true, data: result });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

// ─── Bookmarks CRUD ───────────────────────────────────────────────────────

bookmarksRouter.get("/", async (req: Request, res: Response) => {
  const sessionId = String(req.headers["x-session-id"] ?? "").trim();
  if (!sessionId) return res.status(400).json({ success: false, error: "x-session-id header required" });

  try {
    const bookmarks = await db.getBookmarks(sessionId);
    return res.json({ success: true, data: bookmarks });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

bookmarksRouter.post("/", async (req: Request, res: Response) => {
  const sessionId = String(req.headers["x-session-id"] ?? "").trim();
  if (!sessionId) return res.status(400).json({ success: false, error: "x-session-id header required" });

  const schema = z.object({
    name: z.string().min(1).max(100),
    description: z.string().max(500).optional(),
    poiId: z.number().int().positive().optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.flatten() });

  try {
    const bookmark = await db.createBookmark({ sessionId, ...parsed.data });
    return res.status(201).json({ success: true, data: bookmark });
  } catch (err) {
    return res.status(500).json({ success: false, error: String(err) });
  }
});

bookmarksRouter.delete("/:id", async (req: Request, res: Response) => {
  const sessionId = String(req.headers["x-session-id"] ?? "").trim();
  const id = parseInt(req.params.id);
  if (!sessionId || isNaN(id)) return res.status(400).json({ success: false, error: "Invalid request" });

  const deleted = await db.deleteBookmark(id, sessionId);
  if (!deleted) return res.status(404).json({ success: false, error: "Bookmark not found" });
  return res.json({ success: true, data: { deleted: true } });
});
