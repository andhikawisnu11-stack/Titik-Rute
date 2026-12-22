import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { AuthGuardError, requireTripAccess } from "@/lib/auth/guards";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import {
  createReceiptUploadUrl,
  isReceiptStorageConfigured,
} from "@/lib/storage/s3-receipts";

const bodySchema = z.object({
  tripId: z.string().uuid(),
  expenseId: z.string().uuid().optional(),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  sizeBytes: z.number().int().positive().max(5 * 1024 * 1024),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "File harus JPG/PNG/WebP dengan ukuran maksimal 5 MB." },
      { status: 400 }
    );
  }

  try {
    await requireTripAccess(parsed.data.tripId, ["owner", "editor"]);
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Basis data belum dikonfigurasi." },
      { status: 503 }
    );
  }

  const sql = getSql();
  const rows = (await sql.query(
    `SELECT is_unlocked, tier FROM trips WHERE id = $1 LIMIT 1`,
    [parsed.data.tripId]
  )) as { is_unlocked: boolean; tier: string }[];

  const trip = rows[0];
  if (!trip || (!trip.is_unlocked && trip.tier === "trial")) {
    return NextResponse.json(
      { error: "Unggah foto struk membutuhkan Trip Pass aktif." },
      { status: 403 }
    );
  }

  if (!isReceiptStorageConfigured()) {
    return NextResponse.json(
      { error: "Penyimpanan foto struk privat belum dikonfigurasi di server." },
      { status: 503 }
    );
  }

  const ext =
    parsed.data.contentType === "image/png"
      ? "png"
      : parsed.data.contentType === "image/jpeg"
      ? "jpg"
      : "webp";
  const objectKey = `receipts/${parsed.data.tripId}/${crypto.randomUUID()}.${ext}`;

  const uploadUrl = await createReceiptUploadUrl({
    objectKey,
    contentType: parsed.data.contentType,
    contentLength: parsed.data.sizeBytes,
    expiresInSeconds: 300,
  });

  if (parsed.data.expenseId) {
    await sql.query(
      `UPDATE expenses SET receipt_object_key = $3 WHERE id = $1 AND trip_id = $2`,
      [parsed.data.expenseId, parsed.data.tripId, objectKey]
    );
  }

  return NextResponse.json({
    ok: true,
    objectKey,
    uploadUrl,
    expiresInSeconds: 300,
  });
}
