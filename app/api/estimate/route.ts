import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import {
  ROAD_WINDING_FACTOR,
  SEASON_MULTIPLIERS,
  haversineDistanceKm,
} from "@/lib/estimator-core";

const estimateSchema = z.object({
  originKabCode: z.string().trim().min(2).max(16),
  destKabCode: z.string().trim().min(2).max(16),
  pax: z.number().int().min(1).max(30),
  nights: z.number().int().min(1).max(30),
  stayStyle: z.enum(["backpacker", "budget", "mid", "resort"]),
  seasonType: z.enum(["weekday", "weekend", "peak"]),
  mode: z.enum(["pesawat", "kai", "bus", "kapal", "darat"]),
  fuelType: z
    .enum(["pertalite", "pertamax", "pertamax_turbo", "dexlite"])
    .default("pertamax"),
  efficiencyKmPerLiter: z.number().min(3).max(60).default(12),
  tollOneWayIdr: z.number().int().min(0).default(0),
  roundTrip: z.boolean().default(true),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const DISCLAIMER = "Estimasi referensi · sesuaikan dengan tiket aktual";

type SourceKind = "preset" | "aviasales_cache" | "ors_road" | "formula_fallback";

async function readCache(key: string): Promise<Record<string, unknown> | null> {
  const sql = getSql();
  const rows = (await sql.query(
    `SELECT payload_json
       FROM price_cache
      WHERE cache_key = $1 AND expires_at > NOW()
      LIMIT 1`,
    [key]
  )) as { payload_json: Record<string, unknown> }[];
  return rows[0]?.payload_json ?? null;
}

async function writeCache(
  key: string,
  source: string,
  payload: Record<string, unknown>,
  ttlSeconds: number
) {
  const sql = getSql();
  await sql.query(
    `INSERT INTO price_cache (cache_key, source, payload_json, expires_at)
     VALUES ($1, $2, $3::jsonb, NOW() + make_interval(secs => $4))
     ON CONFLICT (cache_key) DO UPDATE SET
       source = EXCLUDED.source,
       payload_json = EXCLUDED.payload_json,
       expires_at = EXCLUDED.expires_at,
       created_at = NOW()`,
    [key, source, JSON.stringify(payload), ttlSeconds]
  );
}

export async function POST(request: Request) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Basis data belum dikonfigurasi pada server." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = estimateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Input estimasi tidak valid." },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const sql = getSql();

  const kabRows = (await sql.query(
    `SELECT kab_code, name, island_group, lat, lng, nearest_airport_iata,
            cost_tier_key, fuel_region_key
       FROM regions_kab
      WHERE kab_code IN ($1, $2)`,
    [input.originKabCode, input.destKabCode]
  )) as {
    kab_code: string;
    name: string;
    island_group: string;
    lat: number;
    lng: number;
    nearest_airport_iata: string | null;
    cost_tier_key: string;
    fuel_region_key: string;
  }[];

  const origin = kabRows.find((r) => r.kab_code === input.originKabCode);
  const dest = kabRows.find((r) => r.kab_code === input.destKabCode);
  if (!origin || !dest) {
    return NextResponse.json(
      { error: "Kode wilayah asal atau tujuan tidak ditemukan." },
      { status: 404 }
    );
  }

  const tierRows = (await sql.query(
    `SELECT * FROM cost_tiers WHERE tier_key = $1 LIMIT 1`,
    [dest.cost_tier_key]
  )) as Record<string, unknown>[];
  const tier = tierRows[0];

  const fuelRows = (await sql.query(
    `SELECT price_per_liter_idr
       FROM regional_fuel_prices
      WHERE region_key = $1 AND fuel_type = $2
      LIMIT 1`,
    [origin.fuel_region_key, input.fuelType]
  )) as { price_per_liter_idr: number }[];
  const fuelPrice = Number(fuelRows[0]?.price_per_liter_idr ?? 15950);

  const straightKm = haversineDistanceKm(origin.lat, origin.lng, dest.lat, dest.lng);
  const legs = input.roundTrip ? 2 : 1;

  // Lodging & daily cost calculation from Neon cost_tiers
  const seasonMult = SEASON_MULTIPLIERS[input.seasonType].multiplier;
  const capacity = input.stayStyle === "backpacker" ? 1 : Number(tier?.room_capacity ?? 2);
  const rooms = Math.ceil(input.pax / capacity);
  const styleMin = Number(tier?.[`${input.stayStyle}_min_idr`] ?? 550000);
  const styleMax = Number(tier?.[`${input.stayStyle}_max_idr`] ?? 950000);
  const mealMin = Number(tier?.meal_min_idr ?? 100000);
  const mealMax = Number(tier?.meal_max_idr ?? 180000);
  const localDay = Number(tier?.local_transport_day_idr ?? 150000);
  const days = input.nights + 1;

  const stayMinIdr = Math.round(rooms * input.nights * styleMin * seasonMult);
  const stayMaxIdr = Math.round(rooms * input.nights * styleMax * seasonMult);
  const dailyMinIdr = Math.round(input.pax * days * mealMin + localDay * days);
  const dailyMaxIdr = Math.round(input.pax * days * mealMax + localDay * days);

  let source: SourceKind = "formula_fallback";
  let transportMinPerPax = 0;
  let transportMaxPerPax = 0;
  let distanceKm = straightKm * legs;
  let officialLabel = "Cek Traveloka";
  let officialUrl = "https://www.traveloka.com/id-id";

  // 1) Flights: Travelpayouts (explicit currency=idr) with 24h cache
  if (input.mode === "pesawat") {
    officialLabel = "Cek Harga Resmi (Traveloka)";
    officialUrl = "https://www.traveloka.com/id-id/flight";

    const token = process.env.TRAVELPAYOUTS_TOKEN?.trim();
    if (token && origin.nearest_airport_iata && dest.nearest_airport_iata) {
      const cacheKey = `aviasales:${origin.nearest_airport_iata}:${dest.nearest_airport_iata}:${input.departureDate}:${input.roundTrip ? "rt" : "ow"}`;
      const cached = await readCache(cacheKey);
      if (cached && typeof cached.price === "number") {
        source = "aviasales_cache";
        transportMinPerPax = Math.round(cached.price * 0.92);
        transportMaxPerPax = Math.round(cached.price * 1.18);
      } else {
        try {
          const url = new URL("https://api.travelpayouts.com/aviasales/v3/prices_for_dates");
          url.searchParams.set("origin", origin.nearest_airport_iata);
          url.searchParams.set("destination", dest.nearest_airport_iata);
          url.searchParams.set("departure_at", input.departureDate);
          url.searchParams.set("one_way", input.roundTrip ? "false" : "true");
          url.searchParams.set("currency", "idr");
          url.searchParams.set("limit", "3");
          url.searchParams.set("token", token);

          const res = await fetch(url.toString(), { signal: AbortSignal.timeout(5000) });
          if (res.ok) {
            const json = (await res.json()) as { data?: { price?: number }[] };
            const firstPrice = json.data?.[0]?.price;
            if (typeof firstPrice === "number" && firstPrice > 0) {
              await writeCache(cacheKey, "aviasales_cache", { price: firstPrice }, 86400);
              source = "aviasales_cache";
              transportMinPerPax = Math.round(firstPrice * 0.92);
              transportMaxPerPax = Math.round(firstPrice * 1.18);
            }
          }
        } catch {
          // Fall back silently to Haversine rate formula.
        }
      }
    }

    if (source === "formula_fallback") {
      const rateRows = (await sql.query(
        `SELECT * FROM transport_rate_config WHERE mode_key = 'pesawat' LIMIT 1`
      )) as Record<string, unknown>[];
      const rate = rateRows[0];
      const base = Number(rate?.base_fare_idr ?? 420000);
      const perKm = Number(rate?.rate_per_km_idr ?? 980);
      const low = Number(rate?.spread_low ?? 0.86);
      const high = Number(rate?.spread_high ?? 1.24);
      const oneWay = base + straightKm * perKm;
      transportMinPerPax = Math.round(oneWay * low * legs);
      transportMaxPerPax = Math.round(oneWay * high * legs);
    }
  } else if (input.mode === "darat") {
    officialLabel = "Cek Tarif Tol BPJT";
    officialUrl = "https://bpjt.pu.go.id/cek-tarif-tol";

    let roadOneWayKm = Math.round(straightKm * ROAD_WINDING_FACTOR);
    const sameIsland = origin.island_group === dest.island_group;
    const orsKey = process.env.ORS_HEIGIT_API_KEY?.trim();

    if (orsKey && sameIsland) {
      const cacheKey = `ors:${input.originKabCode}:${input.destKabCode}`;
      const cached = await readCache(cacheKey);
      if (cached && typeof cached.distanceKm === "number") {
        roadOneWayKm = cached.distanceKm;
        source = "ors_road";
      } else {
        try {
          const res = await fetch(
            "https://api.heigit.org/openrouteservice/v2/directions/driving-car",
            {
              method: "POST",
              headers: {
                Authorization: orsKey,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                coordinates: [
                  [origin.lng, origin.lat],
                  [dest.lng, dest.lat],
                ],
              }),
              signal: AbortSignal.timeout(6000),
            }
          );
          if (res.ok) {
            const json = (await res.json()) as {
              routes?: { summary?: { distance?: number } }[];
            };
            const meters = json.routes?.[0]?.summary?.distance;
            if (typeof meters === "number" && meters > 0) {
              roadOneWayKm = Math.round((meters / 1000) * 10) / 10;
              await writeCache(cacheKey, "ors_road", { distanceKm: roadOneWayKm }, 2592000);
              source = "ors_road";
            }
          }
        } catch {
          // Fallback to Haversine * 1.30
        }
      }
    }

    distanceKm = roadOneWayKm * legs;
    const fuelTotal = (distanceKm / input.efficiencyKmPerLiter) * fuelPrice;
    const groupTotal = Math.round(fuelTotal + input.tollOneWayIdr * legs);
    transportMinPerPax = Math.round((groupTotal * 0.92) / input.pax);
    transportMaxPerPax = Math.round((groupTotal * 1.12) / input.pax);
  } else {
    // KAI, Bus, Kapal: prioritize corridor_presets, fallback to transport_rate_config
    const presetRows = (await sql.query(
      `SELECT min_idr, max_idr, official_label, official_url
         FROM corridor_presets
        WHERE mode = $3
          AND ((origin_kab_code = $1 AND dest_kab_code = $2)
            OR (origin_kab_code = $2 AND dest_kab_code = $1))
        LIMIT 1`,
      [input.originKabCode, input.destKabCode, input.mode]
    )) as {
      min_idr: number;
      max_idr: number;
      official_label: string;
      official_url: string;
    }[];

    if (presetRows[0]) {
      source = "preset";
      transportMinPerPax = Number(presetRows[0].min_idr) * legs;
      transportMaxPerPax = Number(presetRows[0].max_idr) * legs;
      officialLabel = presetRows[0].official_label;
      officialUrl = presetRows[0].official_url;
    } else {
      const rateRows = (await sql.query(
        `SELECT * FROM transport_rate_config WHERE mode_key = $1 LIMIT 1`,
        [input.mode]
      )) as Record<string, unknown>[];
      const rate = rateRows[0];
      const base = Number(rate?.base_fare_idr ?? 90000);
      const perKm = Number(rate?.rate_per_km_idr ?? 680);
      const low = Number(rate?.spread_low ?? 0.88);
      const high = Number(rate?.spread_high ?? 1.2);
      const oneWay = base + straightKm * perKm;
      transportMinPerPax = Math.round(oneWay * low * legs);
      transportMaxPerPax = Math.round(oneWay * high * legs);
      officialLabel = String(rate?.official_label ?? "Cek Harga Resmi");
      officialUrl = String(rate?.official_url ?? "https://www.traveloka.com/id-id");
    }
  }

  const transportGroupMin = transportMinPerPax * input.pax;
  const transportGroupMax = transportMaxPerPax * input.pax;

  return NextResponse.json({
    source,
    disclaimer: DISCLAIMER,
    distanceKm: Math.round(distanceKm * 10) / 10,
    fuelPricePerLiterIdr: fuelPrice,
    officialLabel,
    officialUrl,
    breakdown: {
      transportMinPerPax,
      transportMaxPerPax,
      transportGroupMin,
      transportGroupMax,
      stayMinIdr,
      stayMaxIdr,
      dailyMinIdr,
      dailyMaxIdr,
      totalGroupMin: transportGroupMin + stayMinIdr + dailyMinIdr,
      totalGroupMax: transportGroupMax + stayMaxIdr + dailyMaxIdr,
    },
  });
}
