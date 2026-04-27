import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { poisRouter } from "./routes/pois.js";
import { geocodeRouter, bookmarksRouter } from "./routes/geocode.js";
import { getPool } from "./services/database.js";
import * as db from "./services/database.js";

const app = express();
const PORT = parseInt(process.env.PORT ?? "3001");

// ─── Middleware ───────────────────────────────────────────────────────────
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(cors({ origin: process.env.CORS_ORIGIN ?? "*" }));
app.use(express.json({ limit: "1mb" }));

const limiter = rateLimit({
  windowMs: 60_000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: "Too many requests" },
});
app.use("/api", limiter);

// ─── Routes ───────────────────────────────────────────────────────────────
app.use("/api/pois", poisRouter);
app.use("/api/geocode", geocodeRouter);
app.use("/api/bookmarks", bookmarksRouter);

// ─── Health check ─────────────────────────────────────────────────────────
app.get("/health", async (_req, res) => {
  try {
    await getPool().query("SELECT 1");
    const stats = await db.getStats();
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      database: "connected",
      poiStats: stats,
    });
  } catch (err) {
    res.status(503).json({
      status: "error",
      database: "disconnected",
      error: String(err),
    });
  }
});

// ─── Stats ────────────────────────────────────────────────────────────────
app.get("/api/stats", async (_req, res) => {
  try {
    const stats = await db.getStats();
    res.json({ success: true, data: stats });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
});

// ─── 404 ──────────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ success: false, error: "Endpoint not found" });
});

// ─── Start ────────────────────────────────────────────────────────────────
app.listen(PORT, "0.0.0.0", () => {
  console.log(`[OSM Explorer API] Running on http://localhost:${PORT}`);
  console.log(`[OSM Explorer API] Environment: ${process.env.NODE_ENV ?? "development"}`);
});

process.on("SIGTERM", async () => {
  console.log("[OSM Explorer API] Shutting down...");
  await getPool().end();
  process.exit(0);
});
