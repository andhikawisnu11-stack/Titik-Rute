import { NextResponse } from "next/server";
import { z } from "zod";
import {
  enrichSpotCosts,
  getDestinationBySlug,
} from "@/lib/data/destinations";
import type {
  BestTimeSlot,
  SpotCategory,
  VibeTag,
} from "@/lib/data/destinations/types";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import {
  SPOT_CATEGORIES,
  type CatalogSpotDTO,
  type SpotCategoryCounts,
  type SpotsApiResponse,
} from "@/lib/spots/types";

const categoryEnum = z.enum([
  "all",
  "wisata",
  "kuliner",
  "alam",
  "budaya",
  "foto",
  "oleh_oleh",
]);

const querySchema = z.object({
  destination: z.string().trim().min(1, "Parameter destination wajib diisi.").max(80),
  category: categoryEnum.default("all"),
  vibe: z.string().trim().max(40).optional(),
  genzOnly: z.enum(["true", "false", "1", "0"]).optional(),
  cluster: z.string().trim().max(120).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(200).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

function isSpotGenZ(spot: {
  is_genz_pick?: boolean;
  vibe_tags?: VibeTag[];
}): boolean {
  if (spot.is_genz_pick) return true;
  const tags = spot.vibe_tags ?? [];
  return (
    tags.includes("kekinian") ||
    tags.includes("ngopi_skena") ||
    tags.includes("aesthetic") ||
    tags.includes("viral")
  );
}

function emptyCounts(): SpotCategoryCounts {
  return {
    all: 0,
    wisata: 0,
    kuliner: 0,
    alam: 0,
    budaya: 0,
    foto: 0,
    oleh_oleh: 0,
  };
}

function mapSpotRow(r: Record<string, unknown>): CatalogSpotDTO {
  const vibeTags = Array.isArray(r.vibe_tags)
    ? r.vibe_tags.map((v) => String(v) as VibeTag)
    : [];
  const rawSpot = {
    id: String(r.id),
    name: String(r.name),
    category: String(r.category) as SpotCategory,
    area_cluster: String(r.area_cluster ?? ""),
    lat: Number(r.lat),
    lng: Number(r.lng),
    ticket_idr: Number(r.ticket_idr ?? 0),
    avg_spend_idr:
      r.avg_spend_idr !== null && r.avg_spend_idr !== undefined
        ? Number(r.avg_spend_idr)
        : undefined,
    parking_idr:
      r.parking_idr !== null && r.parking_idr !== undefined
        ? Number(r.parking_idr)
        : undefined,
    activity_addon_idr:
      r.activity_addon_idr !== null && r.activity_addon_idr !== undefined
        ? Number(r.activity_addon_idr)
        : undefined,
    price_note:
      typeof r.price_note === "string" && r.price_note.trim().length > 0
        ? r.price_note
        : undefined,
    duration_min: Number(r.duration_min ?? 60),
    best_time: String(r.best_time ?? "siang") as BestTimeSlot,
    vibe_tags: vibeTags,
    short_desc: String(r.short_desc ?? ""),
    insider_tip: String(r.insider_tip ?? ""),
    is_genz_pick: Boolean(r.is_genz_pick),
  };
  const enriched = enrichSpotCosts(rawSpot, String(r.destination_slug));

  return {
    ...enriched,
    destinationSlug: String(r.destination_slug),
    isFeatured: Boolean(r.is_featured),
    is_genz_pick: Boolean(r.is_genz_pick || enriched.is_genz_pick),
  };
}

function buildFallbackResponse(params: {
  destination: string;
  category: "all" | SpotCategory;
  genzOnly: boolean;
  cluster: string | null;
  q: string | null;
  page: number;
  limit: number;
}): SpotsApiResponse {
  const { destination, category, genzOnly, cluster, q, page, limit } = params;
  const dest = getDestinationBySlug(destination);

  if (!dest) {
    return {
      items: [],
      total: 0,
      genzCount: 0,
      hasMore: false,
      countsByCategory: emptyCounts(),
      clusters: [],
      page,
      limit,
      source: "fallback",
    };
  }

  const allItems: CatalogSpotDTO[] = dest.spots.map((spot) => ({
    ...spot,
    destinationSlug: dest.slug,
    isFeatured: true,
    is_genz_pick: Boolean(spot.is_genz_pick),
  }));

  const countsByCategory = emptyCounts();
  const clusterCountMap = new Map<string, number>();
  let genzCount = 0;

  for (const s of allItems) {
    if (isSpotGenZ(s)) genzCount += 1;
    if (genzOnly && !isSpotGenZ(s)) continue;
    countsByCategory.all += 1;
    countsByCategory[s.category] += 1;
    if (s.area_cluster) {
      clusterCountMap.set(
        s.area_cluster,
        (clusterCountMap.get(s.area_cluster) ?? 0) + 1
      );
    }
  }

  const clusters = Array.from(clusterCountMap.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);

  const qLower = q?.toLowerCase() ?? "";
  const isFree = qLower === "gratis" || qLower === "free";

  const filtered = allItems
    .filter((s) => {
      if (genzOnly && !isSpotGenZ(s)) return false;
      if (category !== "all" && s.category !== category) return false;
      if (cluster && s.area_cluster !== cluster) return false;
      if (qLower) {
        if (isFree && s.ticket_idr === 0) return true;
        const hay = `${s.name} ${s.area_cluster} ${s.short_desc} ${s.price_note}`.toLowerCase();
        if (!hay.includes(qLower)) return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        Number(b.is_genz_pick) - Number(a.is_genz_pick) ||
        Number(b.isFeatured) - Number(a.isFeatured) ||
        a.name.localeCompare(b.name)
    );

  const offset = (page - 1) * limit;
  const items = filtered.slice(offset, offset + limit);

  return {
    items,
    total: filtered.length,
    genzCount,
    hasMore: offset + items.length < filtered.length,
    countsByCategory,
    clusters,
    page,
    limit,
    source: "fallback",
  };
}

const CDN_CACHE_HEADER = "public, s-maxage=86400, stale-while-revalidate=604800";
const FALLBACK_CACHE_HEADER = "public, s-maxage=300, stale-while-revalidate=600";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    destination: searchParams.get("destination") ?? "",
    category: searchParams.get("category") ?? "all",
    vibe: searchParams.get("vibe") ?? undefined,
    genzOnly: searchParams.get("genzOnly") ?? undefined,
    cluster: searchParams.get("cluster") ?? undefined,
    q: searchParams.get("q") ?? undefined,
    page: searchParams.get("page") ?? 1,
    limit: searchParams.get("limit") ?? 20,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Parameter pencarian tidak valid." },
      { status: 400 }
    );
  }

  const destination = parsed.data.destination.toLowerCase();
  const category = parsed.data.category;
  const vibeParam = parsed.data.vibe?.toLowerCase();
  const genzOnly =
    parsed.data.genzOnly === "true" ||
    parsed.data.genzOnly === "1" ||
    vibeParam === "kekinian" ||
    vibeParam === "genz";
  const rawCluster = parsed.data.cluster?.trim();
  const cluster = rawCluster && rawCluster !== "all" && rawCluster !== "semua" ? rawCluster : null;
  const q = parsed.data.q?.trim() || null;
  const { page, limit } = parsed.data;
  const offset = (page - 1) * limit;

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      buildFallbackResponse({ destination, category, genzOnly, cluster, q, page, limit }),
      { headers: { "Cache-Control": FALLBACK_CACHE_HEADER } }
    );
  }

  const sql = getSql();

  const genzSqlCondition = `(is_genz_pick = TRUE OR 'kekinian' = ANY(vibe_tags) OR 'ngopi_skena' = ANY(vibe_tags) OR 'aesthetic' = ANY(vibe_tags) OR 'viral' = ANY(vibe_tags))`;
  const where: string[] = ["destination_slug = $1"];
  const params: unknown[] = [destination];

  if (genzOnly) {
    where.push(genzSqlCondition);
  }
  if (category !== "all") {
    params.push(category);
    where.push(`category = $${params.length}`);
  }
  if (cluster) {
    params.push(cluster);
    where.push(`area_cluster = $${params.length}`);
  }
  if (q) {
    const qLower = q.toLowerCase();
    const isFree = qLower === "gratis" || qLower === "free";
    params.push(`%${q}%`);
    const pIdx = params.length;
    if (isFree) {
      where.push(
        `(ticket_idr = 0 OR name ILIKE $${pIdx} OR area_cluster ILIKE $${pIdx} OR short_desc ILIKE $${pIdx} OR price_note ILIKE $${pIdx})`
      );
    } else {
      where.push(
        `(name ILIKE $${pIdx} OR area_cluster ILIKE $${pIdx} OR short_desc ILIKE $${pIdx} OR price_note ILIKE $${pIdx})`
      );
    }
  }

  const whereSql = where.join(" AND ");
  const listParams = [...params, limit, offset];
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;
  const catScopeSql = genzOnly
    ? `destination_slug = $1 AND ${genzSqlCondition}`
    : `destination_slug = $1`;

  try {
    const [catRows, genzCountRows, clusterRows, totalRows, itemRows] = await Promise.all([
      sql.query(
        `SELECT category, COUNT(*)::int AS cnt
           FROM destination_catalog
          WHERE ${catScopeSql}
          GROUP BY category`,
        [destination]
      ) as Promise<Record<string, unknown>[]>,
      sql.query(
        `SELECT COUNT(*)::int AS cnt
           FROM destination_catalog
          WHERE destination_slug = $1
            AND ${genzSqlCondition}`,
        [destination]
      ) as Promise<Record<string, unknown>[]>,
      sql.query(
        `SELECT area_cluster, COUNT(*)::int AS cnt
           FROM destination_catalog
          WHERE ${catScopeSql}
            AND area_cluster <> ''
          GROUP BY area_cluster
          ORDER BY cnt DESC, area_cluster ASC`,
        [destination]
      ) as Promise<Record<string, unknown>[]>,
      sql.query(
        `SELECT COUNT(*)::int AS cnt
           FROM destination_catalog
          WHERE ${whereSql}`,
        params
      ) as Promise<Record<string, unknown>[]>,
      sql.query(
        `SELECT id, destination_slug, name, category, area_cluster, lat, lng,
                ticket_idr, avg_spend_idr, parking_idr, activity_addon_idr, price_note,
                duration_min, best_time, vibe_tags, short_desc,
                insider_tip, is_featured, is_genz_pick
           FROM destination_catalog
          WHERE ${whereSql}
          ORDER BY is_genz_pick DESC, is_featured DESC, name ASC
          LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
        listParams
      ) as Promise<Record<string, unknown>[]>,
    ]);

    const countsByCategory = emptyCounts();
    for (const r of catRows) {
      const cat = String(r.category) as SpotCategory;
      const cnt = Number(r.cnt ?? 0);
      if (SPOT_CATEGORIES.includes(cat)) {
        countsByCategory[cat] = cnt;
        countsByCategory.all += cnt;
      }
    }
    const genzCount = Number(genzCountRows[0]?.cnt ?? 0);

    // If destination has no rows in catalog yet (without genz filter), serve curated fallback cleanly
    if (countsByCategory.all === 0 && !genzOnly) {
      return NextResponse.json(
        buildFallbackResponse({ destination, category, genzOnly, cluster, q, page, limit }),
        { headers: { "Cache-Control": FALLBACK_CACHE_HEADER } }
      );
    }

    const total = Number(totalRows[0]?.cnt ?? 0);
    const items = itemRows.map(mapSpotRow);

    const payload: SpotsApiResponse = {
      items,
      total,
      genzCount,
      hasMore: offset + items.length < total,
      countsByCategory,
      clusters: clusterRows.map((r) => String(r.area_cluster)),
      page,
      limit,
      source: "catalog",
    };

    return NextResponse.json(payload, {
      headers: { "Cache-Control": CDN_CACHE_HEADER },
    });
  } catch (err) {
    console.error("[/api/spots] fallback triggered:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json(
      buildFallbackResponse({ destination, category, genzOnly, cluster, q, page, limit }),
      { headers: { "Cache-Control": FALLBACK_CACHE_HEADER } }
    );
  }
}
