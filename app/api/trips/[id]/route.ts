import { NextResponse } from "next/server";
import { AuthGuardError, requireTripAccess } from "@/lib/auth/guards";
import { fetchFullTripDraft } from "@/lib/server/trips";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "ID perjalanan tidak valid." }, { status: 400 });
  }

  try {
    await requireTripAccess(id, ["owner", "editor", "viewer"]);
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Akses ditolak." }, { status: 403 });
  }

  const data = await fetchFullTripDraft(id);
  if (!data) {
    return NextResponse.json({ error: "Perjalanan tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json(data);
}
