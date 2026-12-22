import { NextResponse } from "next/server";
import { z } from "zod";
import { getSql, isDatabaseConfigured } from "@/lib/db";

const ADM4_REGEX = /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/;

const querySchema = z.object({
  adm4: z.string().trim().optional(),
  kabCode: z.string().trim().max(16).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    adm4: searchParams.get("adm4") ?? undefined,
    kabCode: searchParams.get("kabCode") ?? undefined,
    date: searchParams.get("date") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Parameter cuaca tidak valid." },
      { status: 400 }
    );
  }

  // BMKG public forecast only covers up to H-3 from today.
  if (parsed.data.date) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const target = new Date(`${parsed.data.date}T00:00:00Z`);
    const diffDays = (target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24);
    if (diffDays > 3) {
      return NextResponse.json({
        available: false,
        attribution: "BMKG",
        message: "Prakiraan cuaca BMKG tersedia mulai H-3 keberangkatan.",
        forecasts: [],
      });
    }
  }

  let code = parsed.data.adm4 && ADM4_REGEX.test(parsed.data.adm4)
    ? parsed.data.adm4
    : "";

  if (!code && parsed.data.kabCode && isDatabaseConfigured()) {
    const sql = getSql();
    const rows = (await sql.query(
      `SELECT default_adm4_code FROM regions_kab WHERE kab_code = $1 LIMIT 1`,
      [parsed.data.kabCode]
    )) as { default_adm4_code: string | null }[];
    const fallback = rows[0]?.default_adm4_code ?? "";
    if (ADM4_REGEX.test(fallback)) {
      code = fallback;
    }
  }

  if (!code) {
    return NextResponse.json(
      {
        error: "Kode wilayah adm4 belum valid (gunakan format xx.xx.xx.xxxx).",
        attribution: "BMKG",
      },
      { status: 400 }
    );
  }

  // Server cache via Next.js fetch revalidate (45 minutes = 2700s).
  try {
    const res = await fetch(
      `https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=${encodeURIComponent(code)}`,
      {
        next: { revalidate: 2700 },
        signal: AbortSignal.timeout(6000),
      }
    );

    if (!res.ok) {
      return NextResponse.json(
        {
          available: false,
          attribution: "BMKG",
          message: "Data cuaca BMKG sementara tidak tersedia.",
          forecasts: [],
        },
        { status: 502 }
      );
    }

    const raw = (await res.json()) as {
      lokasi?: { desa?: string; kotkab?: string; provinsi?: string };
      data?: { cuaca?: { local_datetime?: string; t?: number; hu?: number; weather_desc?: string }[][] }[];
    };

    const flatSlots = (raw.data?.[0]?.cuaca ?? []).flat().slice(0, 8).map((slot) => ({
      time: slot.local_datetime ?? "",
      tempC: slot.t ?? null,
      humidity: slot.hu ?? null,
      condition: slot.weather_desc ?? "Cerah berawan",
    }));

    return NextResponse.json({
      available: true,
      adm4: code,
      attribution: "BMKG",
      location: raw.lokasi
        ? `${raw.lokasi.desa ?? ""}, ${raw.lokasi.kotkab ?? ""}`.replace(/^,\s*/, "")
        : code,
      forecasts: flatSlots,
    });
  } catch {
    return NextResponse.json(
      {
        available: false,
        attribution: "BMKG",
        message: "Gagal terhubung ke layanan prakiraan BMKG.",
        forecasts: [],
      },
      { status: 504 }
    );
  }
}
