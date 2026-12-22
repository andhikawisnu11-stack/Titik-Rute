import { NextResponse } from "next/server";
import { AuthGuardError, requireSession } from "@/lib/auth/guards";
import { getSql, isDatabaseConfigured, withTransaction } from "@/lib/db";
import { importDemoDraftInTransaction } from "@/lib/server/trips";
import { redeemRequestSchema } from "@/lib/validation/trip-schema";

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim().slice(0, 64);
  return request.headers.get("x-real-ip")?.trim().slice(0, 64) || "unknown";
}

export async function POST(request: Request) {
  let user;
  try {
    ({ user } = await requireSession());
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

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
    return NextResponse.json(
      { error: "Data permintaan tidak valid." },
      { status: 400 }
    );
  }

  const parsed = redeemRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Format kode tidak valid." },
      { status: 400 }
    );
  }

  const ip = getClientIp(request);
  const sql = getSql();

  // Rate limit: max 5 failed attempts in the past 60 seconds per user or IP.
  const limitRows = (await sql.query(
    `SELECT COUNT(*)::int AS failed_count
       FROM redeem_attempts
      WHERE success = FALSE
        AND created_at > NOW() - INTERVAL '1 minute'
        AND (user_id = $1 OR ip_address = $2)`,
    [user.id, ip]
  )) as { failed_count: number }[];

  if ((limitRows[0]?.failed_count ?? 0) >= 5) {
    return NextResponse.json(
      {
        error:
          "Terlalu banyak percobaan gagal. Tunggu sekitar 1 menit lalu coba kembali.",
      },
      { status: 429 }
    );
  }

  const redeemRows = (await sql.query(
    `SELECT redeem_trip_pass($1, $2, $3) AS result`,
    [parsed.data.code, user.id, ip]
  )) as {
    result: {
      ok: boolean;
      error?: string;
      entitlementId?: string;
      tier?: "trip_pass" | "jelajah_pass";
      maxTrips?: number;
      maxMembersPerTrip?: number;
      expiresAt?: string | null;
    };
  }[];

  const result = redeemRows[0]?.result;
  if (!result?.ok) {
    return NextResponse.json(
      { error: result?.error ?? "Kode akses tidak dapat digunakan." },
      { status: 400 }
    );
  }

  let importedTripId: string | null = null;
  if (parsed.data.importDemo && parsed.data.demoDraft && result.entitlementId) {
    importedTripId = await withTransaction((client) =>
      importDemoDraftInTransaction(client, {
        userId: user.id,
        userName: user.name,
        draft: parsed.data.demoDraft!,
        entitlementId: result.entitlementId,
        tier: result.tier ?? "trip_pass",
        maxMembers: result.maxMembersPerTrip ?? 8,
      })
    );
  }

  return NextResponse.json({
    ok: true,
    entitlementId: result.entitlementId,
    tier: result.tier,
    maxTrips: result.maxTrips,
    maxMembersPerTrip: result.maxMembersPerTrip,
    expiresAt: result.expiresAt ?? null,
    importedTripId,
  });
}
