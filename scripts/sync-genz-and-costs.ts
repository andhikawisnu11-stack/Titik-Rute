import dotenv from "dotenv";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import {
  CURATED_DESTINATIONS,
  enrichSpotCosts,
  type BestTimeSlot,
  type SpotCategory,
  type VibeTag,
} from "../lib/data/destinations/index";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

const UPSERT_BATCH_SIZE = 200;
const OSM_UPDATE_BATCH_SIZE = 400;

interface ExistingOsmRow {
  id: string;
  destination_slug: string;
  name: string;
  category: SpotCategory;
  area_cluster: string;
  lat: number;
  lng: number;
  ticket_idr: number;
  duration_min: number;
  best_time: BestTimeSlot;
  vibe_tags: VibeTag[] | null;
  short_desc: string;
  insider_tip: string;
}

async function syncCuratedAndGenZ(pool: Pool): Promise<{
  totalCurated: number;
  totalGenZ: number;
}> {
  const rows = CURATED_DESTINATIONS.flatMap((dest) =>
    dest.spots.map((spot) => ({
      id: spot.id,
      destination_slug: dest.slug,
      name: spot.name,
      category: spot.category,
      area_cluster: spot.area_cluster,
      lat: spot.lat,
      lng: spot.lng,
      ticket_idr: spot.ticket_idr,
      avg_spend_idr: spot.avg_spend_idr,
      parking_idr: spot.parking_idr,
      activity_addon_idr: spot.activity_addon_idr,
      price_note: spot.price_note,
      duration_min: spot.duration_min,
      best_time: spot.best_time,
      vibe_tags: spot.vibe_tags,
      short_desc: spot.short_desc,
      insider_tip: spot.insider_tip,
      source: "curated",
      is_featured: true,
      is_genz_pick: Boolean(spot.is_genz_pick),
      osm_id: null as string | null,
    }))
  );

  for (let i = 0; i < rows.length; i += UPSERT_BATCH_SIZE) {
    const chunk = rows.slice(i, i + UPSERT_BATCH_SIZE);
    const values: unknown[] = [];
    const placeholders: string[] = [];

    chunk.forEach((row, idx) => {
      const b = idx * 21;
      placeholders.push(
        `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9}, $${b + 10}, $${b + 11}, $${b + 12}, $${b + 13}, $${b + 14}, $${b + 15}, $${b + 16}, $${b + 17}, $${b + 18}, $${b + 19}, $${b + 20}, $${b + 21}, NOW())`
      );
      values.push(
        row.id,
        row.destination_slug,
        row.name,
        row.category,
        row.area_cluster,
        row.lat,
        row.lng,
        row.ticket_idr,
        row.avg_spend_idr,
        row.parking_idr,
        row.activity_addon_idr,
        row.price_note,
        row.duration_min,
        row.best_time,
        row.vibe_tags,
        row.short_desc,
        row.insider_tip,
        row.source,
        row.is_featured,
        row.is_genz_pick,
        row.osm_id
      );
    });

    await pool.query(
      `INSERT INTO destination_catalog (
        id, destination_slug, name, category, area_cluster, lat, lng,
        ticket_idr, avg_spend_idr, parking_idr, activity_addon_idr, price_note,
        duration_min, best_time, vibe_tags, short_desc, insider_tip,
        source, is_featured, is_genz_pick, osm_id, updated_at
      ) VALUES ${placeholders.join(",\n")}
      ON CONFLICT (id) DO UPDATE SET
        destination_slug = EXCLUDED.destination_slug,
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        area_cluster = EXCLUDED.area_cluster,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        ticket_idr = EXCLUDED.ticket_idr,
        avg_spend_idr = EXCLUDED.avg_spend_idr,
        parking_idr = EXCLUDED.parking_idr,
        activity_addon_idr = EXCLUDED.activity_addon_idr,
        price_note = EXCLUDED.price_note,
        duration_min = EXCLUDED.duration_min,
        best_time = EXCLUDED.best_time,
        vibe_tags = EXCLUDED.vibe_tags,
        short_desc = EXCLUDED.short_desc,
        insider_tip = EXCLUDED.insider_tip,
        source = EXCLUDED.source,
        is_featured = EXCLUDED.is_featured,
        is_genz_pick = EXCLUDED.is_genz_pick,
        updated_at = NOW()`,
      values
    );
  }

  return {
    totalCurated: rows.length,
    totalGenZ: rows.filter((r) => r.is_genz_pick).length,
  };
}

async function enrichExistingOsmRows(pool: Pool): Promise<number> {
  const res = await pool.query<ExistingOsmRow>(
    `SELECT id, destination_slug, name, category, area_cluster, lat, lng,
            ticket_idr, duration_min, best_time, vibe_tags, short_desc, insider_tip
       FROM destination_catalog
      WHERE source = 'osm'`
  );

  const osmRows = res.rows;
  if (osmRows.length === 0) return 0;

  for (let i = 0; i < osmRows.length; i += OSM_UPDATE_BATCH_SIZE) {
    const chunk = osmRows.slice(i, i + OSM_UPDATE_BATCH_SIZE);
    const values: unknown[] = [];
    const tuples: string[] = [];

    chunk.forEach((row, idx) => {
      const enriched = enrichSpotCosts(
        {
          id: row.id,
          name: row.name,
          category: row.category,
          area_cluster: row.area_cluster ?? "",
          lat: Number(row.lat),
          lng: Number(row.lng),
          ticket_idr: Number(row.ticket_idr ?? 0),
          duration_min: Number(row.duration_min ?? 60),
          best_time: row.best_time ?? "siang",
          vibe_tags: Array.isArray(row.vibe_tags) ? row.vibe_tags : [],
          short_desc: row.short_desc ?? "",
          insider_tip: row.insider_tip ?? "",
        },
        row.destination_slug
      );

      const b = idx * 6;
      tuples.push(
        `($${b + 1}::text, $${b + 2}::int, $${b + 3}::int, $${b + 4}::int, $${b + 5}::int, $${b + 6}::text)`
      );
      values.push(
        row.id,
        enriched.ticket_idr,
        enriched.avg_spend_idr,
        enriched.parking_idr,
        enriched.activity_addon_idr,
        enriched.price_note
      );
    });

    await pool.query(
      `UPDATE destination_catalog AS d
          SET ticket_idr = v.ticket_idr,
              avg_spend_idr = v.avg_spend_idr,
              parking_idr = v.parking_idr,
              activity_addon_idr = v.activity_addon_idr,
              price_note = v.price_note,
              is_genz_pick = COALESCE(d.is_genz_pick, FALSE),
              updated_at = NOW()
         FROM (VALUES ${tuples.join(", ")}) AS v(id, ticket_idr, avg_spend_idr, parking_idr, activity_addon_idr, price_note)
        WHERE d.id = v.id`,
      values
    );
  }

  return osmRows.length;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set in .env.local");
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    console.log("1. Upserting curated + Gen Z spots into destination_catalog...");
    const { totalCurated, totalGenZ } = await syncCuratedAndGenZ(pool);
    console.log(
      `   Done: ${totalCurated} curated spots upserted (${totalGenZ} Gen Z picks).`
    );

    console.log("2. Enriching cost breakdown for existing OSM rows...");
    const osmCount = await enrichExistingOsmRows(pool);
    console.log(`   Done: ${osmCount} OSM rows enriched.`);

    const perDest = await pool.query<{
      destination_slug: string;
      total_cnt: number;
      genz_cnt: number;
      missing_cost_cnt: number;
    }>(
      `SELECT destination_slug,
              COUNT(*)::int AS total_cnt,
              COUNT(*) FILTER (WHERE is_genz_pick = TRUE)::int AS genz_cnt,
              COUNT(*) FILTER (
                WHERE avg_spend_idr IS NULL
                   OR parking_idr IS NULL
                   OR activity_addon_idr IS NULL
                   OR price_note IS NULL
                   OR price_note = ''
              )::int AS missing_cost_cnt
         FROM destination_catalog
        GROUP BY destination_slug
        ORDER BY destination_slug`
    );

    console.log("\n=== Per-destination Neon verification ===");
    for (const r of perDest.rows) {
      console.log(
        `${r.destination_slug.padEnd(28)} total=${String(r.total_cnt).padStart(4)} | genz=${r.genz_cnt} | missing_cost=${r.missing_cost_cnt}`
      );
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
