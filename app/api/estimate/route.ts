import { NextResponse } from "next/server";
import { z } from "zod";
import { ORIGIN_HUBS } from "@/lib/data/origin-hubs";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import {
  ROAD_WINDING_FACTOR,
  SEASON_MULTIPLIERS,
  analyzeRouteCorridor,
  buildOfficialTransportLink,
  haversineDistanceKm,
  resolveRegionalFuelPrice,
} from "@/lib/estimator-core";
import type { FuelRegionKey, IanaTimezone } from "@/lib/types/trip";

const estimateSchema = z.object({
  originKabCode: z.string().trim().min(2).max(60).optional(),
  originName: z.string().trim().max(100).optional(),
  originLat: z.number().optional(),
  originLng: z.number().optional(),
  originTimezone: z
    .enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"])
    .optional(),
  originFuelRegionKey: z
    .enum(["jawa_bali_nusa", "sumatera_kalimantan_sulawesi", "maluku_papua"])
    .optional(),
  originIslandGroup: z
    .enum([
      "sumatera",
      "jawa",
      "bali",
      "nusa_tenggara",
      "kalimantan",
      "sulawesi",
      "maluku",
      "papua",
    ])
    .optional(),
  originAirportIata: z.string().max(8).nullable().optional(),
  originStationName: z.string().max(80).nullable().optional(),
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

  const codesToFetch = [input.destKabCode];
  if (input.originKabCode && !input.originKabCode.startsWith("custom-")) {
    codesToFetch.push(input.originKabCode);
  }

  const kabRows = (await sql.query(
    `SELECT kab_code, name, island_group, timezone, lat, lng,
            nearest_airport_iata, nearest_station_name,
            cost_tier_key, fuel_region_key
       FROM regions_kab
      WHERE kab_code = ANY($1::text[])`,
    [codesToFetch]
  )) as {
    kab_code: string;
    name: string;
    island_group: string;
    timezone: IanaTimezone;
    lat: number;
    lng: number;
    nearest_airport_iata: string | null;
    nearest_station_name: string | null;
    cost_tier_key: string;
    fuel_region_key: FuelRegionKey;
  }[];

  const dest = kabRows.find((r) => r.kab_code === input.destKabCode);
  if (!dest) {
    return NextResponse.json(
      { error: "Kode wilayah tujuan tidak ditemukan." },
      { status: 404 }
    );
  }

  const dbOrigin = input.originKabCode
    ? kabRows.find((r) => r.kab_code === input.originKabCode)
    : undefined;
  const hubOrigin = input.originKabCode
    ? ORIGIN_HUBS.find((h) => h.code === input.originKabCode)
    : undefined;

  // Accept DB row, curated hub fallback, or explicit custom origin coordinates.
  const origin = dbOrigin
    ? {
        code: dbOrigin.kab_code,
        name: dbOrigin.name,
        island_group: (dbOrigin.island_group || "jawa") as NonNullable<
          typeof input.originIslandGroup
        >,
        lat: Number(dbOrigin.lat),
        lng: Number(dbOrigin.lng),
        timezone: dbOrigin.timezone,
        fuel_region_key: dbOrigin.fuel_region_key,
        nearest_airport_iata: dbOrigin.nearest_airport_iata,
        nearest_station_name: dbOrigin.nearest_station_name,
      }
    : hubOrigin
    ? {
        code: hubOrigin.code,
        name: hubOrigin.name,
        island_group: hubOrigin.island_group,
        lat: hubOrigin.lat,
        lng: hubOrigin.lng,
        timezone: hubOrigin.timezone,
        fuel_region_key: hubOrigin.fuel_region_key,
        nearest_airport_iata: hubOrigin.nearest_airport_iata,
        nearest_station_name: hubOrigin.nearest_station_name,
      }
    : input.originLat !== undefined && input.originLng !== undefined
    ? {
        code: input.originKabCode ?? "custom-origin",
        name: input.originName ?? "Kota Asal",
        island_group: input.originIslandGroup ?? "jawa",
        lat: input.originLat,
        lng: input.originLng,
        timezone: input.originTimezone ?? "Asia/Jakarta",
        fuel_region_key: input.originFuelRegionKey ?? "jawa_bali_nusa",
        nearest_airport_iata: input.originAirportIata ?? null,
        nearest_station_name: input.originStationName ?? null,
      }
    : null;

  if (!origin) {
    return NextResponse.json(
      { error: "Pilih kota asal terlebih dahulu untuk menghitung estimasi." },
      { status: 400 }
    );
  }

  const destHubFallback = ORIGIN_HUBS.find((h) => h.code === dest.kab_code);
  const corridor = analyzeRouteCorridor(
    {
      island_group: origin.island_group,
      nearest_airport_iata: origin.nearest_airport_iata,
      nearest_station_name: origin.nearest_station_name,
    },
    {
      island_group: (dest.island_group ||
        destHubFallback?.island_group ||
        "jawa") as NonNullable<typeof input.originIslandGroup>,
      nearest_airport_iata:
        dest.nearest_airport_iata ?? destHubFallback?.nearest_airport_iata ?? null,
      nearest_station_name:
        dest.nearest_station_name ?? destHubFallback?.nearest_station_name ?? null,
    }
  );

  const tierRows = (await sql.query(
    `SELECT * FROM cost_tiers WHERE tier_key = $1 LIMIT 1`,
    [dest.cost_tier_key]
  )) as Record<string, unknown>[];
  const tier = tierRows[0];

  const { pricePerLiter: fuelPrice, blended: fuelBlended } =
    resolveRegionalFuelPrice(
      origin.fuel_region_key,
      input.fuelType,
      dest.fuel_region_key
    );

  const straightKm = haversineDistanceKm(origin.lat, origin.lng, dest.lat, dest.lng);
  const legs = input.roundTrip ? 2 : 1;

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

  const dynamicLink = buildOfficialTransportLink(
    input.mode,
    origin.name,
    dest.name,
    origin.nearest_airport_iata,
    dest.nearest_airport_iata
  );
  let officialLabel = dynamicLink.officialLabel;
  let officialUrl = dynamicLink.officialUrl;

  if (input.mode === "pesawat") {
    const token = process.env.TRAVELPAYOUTS_TOKEN?.trim();
    const oIata = origin.nearest_airport_iata;
    const dIata = dest.nearest_airport_iata ?? destHubFallback?.nearest_airport_iata;

    if (token && oIata && dIata) {
      // Unique cache key per origin-destination pair and departure date.
      const cacheKey = `flight:${oIata}:${dIata}:${input.departureDate}:${input.roundTrip ? "rt" : "ow"}`;
      const cached = await readCache(cacheKey);
      if (cached && typeof cached.price === "number") {
        source = "aviasales_cache";
        transportMinPerPax = Math.round(cached.price * 0.92);
        transportMaxPerPax = Math.round(cached.price * 1.18);
      } else {
        try {
          const url = new URL("https://api.travelpayouts.com/aviasales/v3/prices_for_dates");
          url.searchParams.set("origin", oIata);
          url.searchParams.set("destination", dIata);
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
          // Fall back to Haversine formula.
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
    let roadOneWayKm = Math.round(straightKm * ROAD_WINDING_FACTOR);
    const orsKey = process.env.ORS_HEIGIT_API_KEY?.trim();

    if (orsKey && corridor.sameIsland) {
      const cacheKey = `road:${origin.code}:${dest.kab_code}`;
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
    const presetRows = (await sql.query(
      `SELECT min_idr, max_idr, official_label, official_url
         FROM corridor_presets
        WHERE mode = $3
          AND ((origin_kab_code = $1 AND dest_kab_code = $2)
            OR (origin_kab_code = $2 AND dest_kab_code = $1))
        LIMIT 1`,
      [origin.code, dest.kab_code, input.mode]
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
    }
  }

  const transportGroupMin = transportMinPerPax * input.pax;
  const transportGroupMax = transportMaxPerPax * input.pax;

  return NextResponse.json({
    source,
    disclaimer: DISCLAIMER,
    distanceKm: Math.round(distanceKm * 10) / 10,
    fuelPricePerLiterIdr: fuelPrice,
    fuelBlended,
    officialLabel,
    officialUrl,
    corridor,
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
