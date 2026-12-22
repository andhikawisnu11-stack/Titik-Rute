import { NextResponse } from "next/server";
import { AuthGuardError, requireSession } from "@/lib/auth/guards";
import { isDatabaseConfigured, withTransaction } from "@/lib/db";
import { importDemoDraftInTransaction } from "@/lib/server/trips";
import { demoDraftImportSchema } from "@/lib/validation/trip-schema";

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
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = demoDraftImportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Format draft lokal tidak valid." },
      { status: 400 }
    );
  }

  const tripId = await withTransaction(async (client) => {
    const entRes = await client.query<{
      id: string;
      tier: "trip_pass" | "jelajah_pass";
      max_members_per_trip: number;
    }>(
      `SELECT id, tier, max_members_per_trip
         FROM trip_entitlements
        WHERE user_id = $1
          AND used_trips < max_trips
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY created_at ASC
        LIMIT 1
        FOR UPDATE`,
      [user.id]
    );

    const ent = entRes.rows[0];
    return importDemoDraftInTransaction(client, {
      userId: user.id,
      userName: user.name,
      draft: parsed.data,
      entitlementId: ent?.id ?? null,
      tier: ent?.tier ?? "trial",
      maxMembers: ent?.max_members_per_trip ?? 4,
    });
  });

  return NextResponse.json({ ok: true, tripId });
}
