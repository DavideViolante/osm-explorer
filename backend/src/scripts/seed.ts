/**
 * Seed script — imports real POI data from Overpass API for a given city.
 * Run: npm run seed -- --city=milan
 */
import "dotenv/config";
import { fetchPOIsFromOverpass } from "../services/overpass.js";
import { insertPOI, getPool } from "../services/database.js";

const CITIES: Record<string, { minLat: number; minLng: number; maxLat: number; maxLng: number; name: string }> = {
  milan:  { name: "Milan",  minLat: 45.38, minLng: 9.06, maxLat: 45.55, maxLng: 9.30 },
  rome:   { name: "Rome",   minLat: 41.75, minLng: 12.37, maxLat: 41.98, maxLng: 12.65 },
  london: { name: "London", minLat: 51.42, minLng: -0.25, maxLat: 51.59, maxLng: -0.02 },
  paris:  { name: "Paris",  minLat: 48.80, minLng: 2.25,  maxLat: 48.92, maxLng: 2.42 },
};

const CATEGORIES = ["amenity", "tourism", "shop", "leisure"];

async function seed() {
  const cityArg = process.argv.find((a) => a.startsWith("--city="))?.split("=")[1] ?? "milan";
  const city = CITIES[cityArg];

  if (!city) {
    console.error(`Unknown city "${cityArg}". Available: ${Object.keys(CITIES).join(", ")}`);
    process.exit(1);
  }

  console.log(`\n🗺  Seeding OSM data for ${city.name}...`);

  let totalImported = 0;
  let totalSkipped = 0;

  for (const category of CATEGORIES) {
    console.log(`  📍 Fetching category: ${category}`);
    try {
      const pois = await fetchPOIsFromOverpass(
        { minLat: city.minLat, minLng: city.minLng, maxLat: city.maxLat, maxLng: city.maxLng },
        [category]
      );

      console.log(`     Found ${pois.length} POIs from Overpass`);

      for (const poi of pois.slice(0, 100)) { // limit per category
        try {
        // @ts-expect-error asd
          await insertPOI(poi);
          totalImported++;
        } catch {
          totalSkipped++; // duplicate
        }
      }
    } catch (err) {
      console.warn(`     ⚠ Failed to fetch ${category}:`, (err as Error).message);
    }
  }

  console.log(`\n✅ Seed complete!`);
  console.log(`   Imported: ${totalImported}`);
  console.log(`   Skipped:  ${totalSkipped} (duplicates)`);

  await getPool().end();
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
