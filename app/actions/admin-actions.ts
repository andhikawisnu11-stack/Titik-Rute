"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/guards";
import { getSql, withTransaction } from "@/lib/db";

// Unambiguous uppercase alphabet (excludes 0, O, 1, I).
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

function generateSingleCode(): string {
  const bytes = crypto.randomBytes(8);
  let chars = "";
  for (let i = 0; i < 8; i += 1) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `TR-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export async function generateRedeemBatchAction(input: {
  count: number;
  tier: "trip_pass" | "jelajah_pass";
  batchLabel: string;
}) {
  const { user } = await requireAdmin();

  const parsed = z
    .object({
      count: z.number().int().min(1).max(500),
      tier: z.enum(["trip_pass", "jelajah_pass"]),
      batchLabel: z
        .string()
        .trim()
        .min(2)
        .max(60)
        .regex(/^[a-zA-Z0-9._-]+$/, "Gunakan huruf, angka, titik, atau tanda hubung."),
    })
    .parse(input);

  const generated = new Set<string>();
  while (generated.size < parsed.count) {
    generated.add(generateSingleCode());
  }

  const insertedCodes = await withTransaction(async (client) => {
    const out: string[] = [];
    for (const code of generated) {
      const res = await client.query<{ code: string }>(
        `INSERT INTO redeem_codes (code, tier, batch_label, status, created_by)
         VALUES ($1, $2, $3, 'active', $4)
         ON CONFLICT (code) DO NOTHING
         RETURNING code`,
        [code, parsed.tier, parsed.batchLabel, user.id]
      );
      if (res.rows[0]?.code) out.push(res.rows[0].code);
    }
    return out;
  });

  revalidatePath("/admin/codes");
  return { ok: true as const, codes: insertedCodes };
}

export async function revokeRedeemCodeAction(codeId: string) {
  await requireAdmin();
  const id = z.string().uuid().parse(codeId);
  const sql = getSql();
  await sql.query(
    `UPDATE redeem_codes
        SET status = 'revoked', revoked_at = NOW()
      WHERE id = $1 AND status = 'active'`,
    [id]
  );
  revalidatePath("/admin/codes");
  return { ok: true as const };
}

export async function updateFuelPriceAction(input: {
  regionKey: string;
  fuelType: string;
  pricePerLiterIdr: number;
}) {
  await requireAdmin();
  const parsed = z
    .object({
      regionKey: z.string().min(1),
      fuelType: z.string().min(1),
      pricePerLiterIdr: z.number().int().min(1000).max(100000),
    })
    .parse(input);

  const sql = getSql();
  await sql.query(
    `UPDATE regional_fuel_prices
        SET price_per_liter_idr = $3, updated_at = NOW()
      WHERE region_key = $1 AND fuel_type = $2`,
    [parsed.regionKey, parsed.fuelType, parsed.pricePerLiterIdr]
  );
  revalidatePath("/admin/rates");
  return { ok: true as const };
}

export async function updateCostTierAction(input: {
  tierKey: string;
  roomCapacity: number;
  backpackerMinIdr: number;
  backpackerMaxIdr: number;
  budgetMinIdr: number;
  budgetMaxIdr: number;
  midMinIdr: number;
  midMaxIdr: number;
  resortMinIdr: number;
  resortMaxIdr: number;
  mealMinIdr: number;
  mealMaxIdr: number;
  localTransportDayIdr: number;
}) {
  await requireAdmin();
  const parsed = z
    .object({
      tierKey: z.string().min(1),
      roomCapacity: z.number().int().min(1).max(6),
      backpackerMinIdr: z.number().int().min(0),
      backpackerMaxIdr: z.number().int().min(0),
      budgetMinIdr: z.number().int().min(0),
      budgetMaxIdr: z.number().int().min(0),
      midMinIdr: z.number().int().min(0),
      midMaxIdr: z.number().int().min(0),
      resortMinIdr: z.number().int().min(0),
      resortMaxIdr: z.number().int().min(0),
      mealMinIdr: z.number().int().min(0),
      mealMaxIdr: z.number().int().min(0),
      localTransportDayIdr: z.number().int().min(0),
    })
    .parse(input);

  const sql = getSql();
  await sql.query(
    `UPDATE cost_tiers
        SET room_capacity = $2,
            backpacker_min_idr = $3, backpacker_max_idr = $4,
            budget_min_idr = $5, budget_max_idr = $6,
            mid_min_idr = $7, mid_max_idr = $8,
            resort_min_idr = $9, resort_max_idr = $10,
            meal_min_idr = $11, meal_max_idr = $12,
            local_transport_day_idr = $13,
            updated_at = NOW()
      WHERE tier_key = $1`,
    [
      parsed.tierKey,
      parsed.roomCapacity,
      parsed.backpackerMinIdr,
      parsed.backpackerMaxIdr,
      parsed.budgetMinIdr,
      parsed.budgetMaxIdr,
      parsed.midMinIdr,
      parsed.midMaxIdr,
      parsed.resortMinIdr,
      parsed.resortMaxIdr,
      parsed.mealMinIdr,
      parsed.mealMaxIdr,
      parsed.localTransportDayIdr,
    ]
  );
  revalidatePath("/admin/rates");
  return { ok: true as const };
}

export async function updateTransportRateAction(input: {
  modeKey: string;
  baseFareIdr: number;
  ratePerKmIdr: number;
  spreadLow: number;
  spreadHigh: number;
}) {
  await requireAdmin();
  const parsed = z
    .object({
      modeKey: z.string().min(1),
      baseFareIdr: z.number().int().min(0),
      ratePerKmIdr: z.number().int().min(0),
      spreadLow: z.number().min(0.5).max(1.5),
      spreadHigh: z.number().min(0.5).max(2.5),
    })
    .parse(input);

  const sql = getSql();
  await sql.query(
    `UPDATE transport_rate_config
        SET base_fare_idr = $2, rate_per_km_idr = $3,
            spread_low = $4, spread_high = $5, updated_at = NOW()
      WHERE mode_key = $1`,
    [
      parsed.modeKey,
      parsed.baseFareIdr,
      parsed.ratePerKmIdr,
      parsed.spreadLow,
      parsed.spreadHigh,
    ]
  );
  revalidatePath("/admin/rates");
  return { ok: true as const };
}
