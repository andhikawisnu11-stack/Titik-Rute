import { NextResponse } from "next/server";
import { AuthGuardError, requireTripAccess } from "@/lib/auth/guards";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import {
  createReceiptReadUrl,
  isReceiptStorageConfigured,
} from "@/lib/storage/s3-receipts";

export async function GET(
  _request: Request,
  context: { params: Promise<{ expenseId: string }> }
) {
  const { expenseId } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(expenseId)) {
    return NextResponse.json({ error: "ID pengeluaran tidak valid." }, { status: 400 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Basis data belum dikonfigurasi." },
      { status: 503 }
    );
  }

  const sql = getSql();
  const rows = (await sql.query(
    `SELECT trip_id, receipt_object_key
       FROM expenses
      WHERE id = $1
      LIMIT 1`,
    [expenseId]
  )) as { trip_id: string; receipt_object_key: string | null }[];

  const row = rows[0];
  if (!row) {
    return NextResponse.json(
      { error: "Pengeluaran tidak ditemukan." },
      { status: 404 }
    );
  }

  try {
    await requireTripAccess(row.trip_id, ["owner", "editor", "viewer"]);
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  if (!row.receipt_object_key) {
    return NextResponse.json(
      { error: "Belum ada foto struk untuk pengeluaran ini." },
      { status: 404 }
    );
  }

  if (!isReceiptStorageConfigured()) {
    return NextResponse.json(
      { error: "Penyimpanan foto struk privat belum dikonfigurasi." },
      { status: 503 }
    );
  }

  const url = await createReceiptReadUrl(row.receipt_object_key, 300);
  return NextResponse.json({ ok: true, url, expiresInSeconds: 300 });
}
