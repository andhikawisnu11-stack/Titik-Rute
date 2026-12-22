import { notFound, redirect } from "next/navigation";
import {
  AdminCodesClient,
  type AdminCodeRow,
} from "@/components/admin/AdminCodesClient";
import { FloatingNavbar } from "@/components/FloatingNavbar";
import { AuthGuardError, requireAdmin } from "@/lib/auth/guards";
import { getSql, isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminCodesPage() {
  try {
    await requireAdmin();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/auth/sign-in?next=/admin/codes");
    }
    notFound();
  }

  let rows: AdminCodeRow[] = [];
  if (isDatabaseConfigured()) {
    const sql = getSql();
    const res = (await sql.query(
      `SELECT id, code, tier, batch_label, status, redeemed_by, redeemed_at, created_at
         FROM redeem_codes
        ORDER BY created_at DESC
        LIMIT 300`
    )) as {
      id: string;
      code: string;
      tier: "trip_pass" | "jelajah_pass";
      batch_label: string;
      status: "active" | "redeemed" | "revoked";
      redeemed_by: string | null;
      redeemed_at: string | Date | null;
      created_at: string | Date;
    }[];

    rows = res.map((r) => ({
      ...r,
      redeemed_at: r.redeemed_at ? new Date(r.redeemed_at).toISOString() : null,
      created_at: new Date(r.created_at).toISOString(),
    }));
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <FloatingNavbar isHome={false} />
      <main
        id="konten-utama"
        className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 pt-24 md:pt-28 pb-20"
      >
        <AdminCodesClient initialRows={rows} />
      </main>
    </div>
  );
}
