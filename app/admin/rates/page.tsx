import { notFound, redirect } from "next/navigation";
import {
  AdminRatesClient,
  type CostTierRow,
  type FuelRow,
  type TransportRateRow,
} from "@/components/admin/AdminRatesClient";
import { FloatingNavbar } from "@/components/FloatingNavbar";
import { AuthGuardError, requireAdmin } from "@/lib/auth/guards";
import { getSql, isDatabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminRatesPage() {
  try {
    await requireAdmin();
  } catch (err) {
    if (err instanceof AuthGuardError && err.status === 401) {
      redirect("/auth/sign-in?next=/admin/rates");
    }
    notFound();
  }

  let fuelRows: FuelRow[] = [];
  let costTierRows: CostTierRow[] = [];
  let transportRows: TransportRateRow[] = [];

  if (isDatabaseConfigured()) {
    const sql = getSql();
    fuelRows = (await sql.query(
      `SELECT region_key, fuel_type, region_label, price_per_liter_idr
         FROM regional_fuel_prices
        ORDER BY region_key ASC, fuel_type ASC`
    )) as FuelRow[];

    costTierRows = (await sql.query(
      `SELECT tier_key, label, room_capacity,
              backpacker_min_idr, backpacker_max_idr,
              budget_min_idr, budget_max_idr,
              mid_min_idr, mid_max_idr,
              resort_min_idr, resort_max_idr,
              meal_min_idr, meal_max_idr,
              local_transport_day_idr
         FROM cost_tiers
        ORDER BY tier_key ASC`
    )) as CostTierRow[];

    transportRows = (await sql.query(
      `SELECT mode_key, label, base_fare_idr, rate_per_km_idr, spread_low, spread_high
         FROM transport_rate_config
        ORDER BY mode_key ASC`
    )) as TransportRateRow[];
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <FloatingNavbar isHome={false} />
      <main
        id="konten-utama"
        className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8 pt-24 md:pt-28 pb-20"
      >
        <AdminRatesClient
          fuelRows={fuelRows}
          costTierRows={costTierRows}
          transportRows={transportRows}
        />
      </main>
    </div>
  );
}
