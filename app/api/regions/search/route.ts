import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql, isDatabaseConfigured } from "@/lib/db";

const querySchema = z
  .object({
    q: z.string().trim(),
    type: z.enum(["kab", "desa"]).default("kab"),
    kabCode: z.string().trim().max(16).optional(),
  })
  .superRefine((val, ctx) => {
    const minLen = val.type === "desa" ? 3 : 2;
    if (val.q.length < minLen) {
      ctx.addIssue({
        code: "custom",
        message: `Masukkan minimal ${minLen} karakter untuk pencarian ${val.type}.`,
      });
    }
  });

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    q: searchParams.get("q") ?? "",
    type: searchParams.get("type") === "desa" ? "desa" : "kab",
    kabCode: searchParams.get("kabCode") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Parameter pencarian tidak valid." },
      { status: 400 }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Basis data wilayah belum dikonfigurasi.", results: [] },
      { status: 503 }
    );
  }

  const sql = getSql();
  const { q, type, kabCode } = parsed.data;
  const pattern = `%${q}%`;

  if (type === "kab") {
    const rows = (await sql.query(
      `SELECT kab_code, name, province_name, timezone, lat, lng,
              nearest_airport_iata, cost_tier_key, fuel_region_key, default_adm4_code,
              similarity(name, $1) AS sim
         FROM regions_kab
        WHERE name ILIKE $2 OR province_name ILIKE $2 OR similarity(name, $1) > 0.2
        ORDER BY (name ILIKE $2) DESC, sim DESC, name ASC
        LIMIT 20`,
      [q, pattern]
    )) as Record<string, unknown>[];

    return NextResponse.json({
      type: "kab",
      results: rows.map((r) => ({
        code: String(r.kab_code),
        label: String(r.name),
        sublabel: String(r.province_name),
        timezone: String(r.timezone),
        lat: Number(r.lat),
        lng: Number(r.lng),
        airportIata: r.nearest_airport_iata ? String(r.nearest_airport_iata) : null,
        costTierKey: String(r.cost_tier_key),
        fuelRegionKey: String(r.fuel_region_key),
        adm4Code: r.default_adm4_code ? String(r.default_adm4_code) : null,
      })),
    });
  }

  const desaRows = (await sql.query(
    kabCode
      ? `SELECT d.desa_code, d.name, d.kecamatan_name, d.kab_code, d.adm4_code,
                k.name AS kab_name, k.default_adm4_code, similarity(d.name, $1) AS sim
           FROM regions_desa d
           JOIN regions_kab k ON k.kab_code = d.kab_code
          WHERE d.kab_code = $3
            AND (d.name ILIKE $2 OR d.kecamatan_name ILIKE $2 OR similarity(d.name, $1) > 0.2)
          ORDER BY (d.name ILIKE $2) DESC, sim DESC, d.name ASC
          LIMIT 20`
      : `SELECT d.desa_code, d.name, d.kecamatan_name, d.kab_code, d.adm4_code,
                k.name AS kab_name, k.default_adm4_code, similarity(d.name, $1) AS sim
           FROM regions_desa d
           JOIN regions_kab k ON k.kab_code = d.kab_code
          WHERE d.name ILIKE $2 OR d.kecamatan_name ILIKE $2 OR similarity(d.name, $1) > 0.25
          ORDER BY (d.name ILIKE $2) DESC, sim DESC, d.name ASC
          LIMIT 20`,
    kabCode ? [q, pattern, kabCode] : [q, pattern]
  )) as Record<string, unknown>[];

  return NextResponse.json({
    type: "desa",
    results: desaRows.map((r) => ({
      code: String(r.desa_code),
      kabCode: String(r.kab_code),
      label: String(r.name),
      sublabel: `${String(r.kecamatan_name)}, ${String(r.kab_name)}`,
      adm4Code: r.adm4_code
        ? String(r.adm4_code)
        : r.default_adm4_code
        ? String(r.default_adm4_code)
        : null,
    })),
  });
}
