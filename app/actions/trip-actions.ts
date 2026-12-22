"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession, requireTripAccess } from "@/lib/auth/guards";
import { getSql, withTransaction } from "@/lib/db";
import { createDraftFromParams } from "@/lib/data/demo-seed";
import { importDemoDraftInTransaction } from "@/lib/server/trips";
import { computeEqualSplits } from "@/lib/split-bill";
import {
  checklistCategorySchema,
  costTierSchema,
  fuelRegionSchema,
  ianaTzSchema,
  itemCategorySchema,
  reorderBatchSchema,
  seasonSchema,
  stayStyleSchema,
  transportModeSchema,
  tripOriginSchema,
} from "@/lib/validation/trip-schema";

export async function createCloudTripAction(input: {
  title?: string;
  destination?: string;
  templateSlug?: string;
  origin?: z.infer<typeof tripOriginSchema> | null;
}) {
  const { user } = await requireSession();

  const parsed = z
    .object({
      title: z.string().trim().min(1).max(120).optional(),
      destination: z.string().trim().min(1).max(120).optional(),
      templateSlug: z.string().trim().max(80).optional(),
      origin: tripOriginSchema.nullable().optional(),
    })
    .parse(input);

  const seedDraft = createDraftFromParams({
    templateSlug: parsed.templateSlug,
    to: parsed.destination || parsed.title || "Labuan Bajo",
    origin: parsed.origin ?? null,
  });
  if (parsed.title) seedDraft.title = parsed.title;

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
      draft: seedDraft,
      entitlementId: ent?.id ?? null,
      tier: ent?.tier ?? "trial",
      maxMembers: ent?.max_members_per_trip ?? 4,
    });
  });

  revalidatePath("/dashboard");
  return { ok: true as const, tripId };
}

export async function updateTripMetaAction(input: {
  tripId: string;
  title?: string;
  destination?: string;
  timezone?: string;
  daysCount?: number;
  stayStyle?: string;
  season?: string;
  costTier?: string;
  fuelRegion?: string;
  origin?: z.infer<typeof tripOriginSchema> | null;
}) {
  const parsed = z
    .object({
      tripId: z.string().uuid(),
      title: z.string().trim().min(1).max(120).optional(),
      destination: z.string().trim().min(1).max(120).optional(),
      timezone: ianaTzSchema.optional(),
      daysCount: z.number().int().min(1).max(30).optional(),
      stayStyle: stayStyleSchema.optional(),
      season: seasonSchema.optional(),
      costTier: costTierSchema.optional(),
      fuelRegion: fuelRegionSchema.optional(),
      origin: tripOriginSchema.nullable().optional(),
    })
    .parse(input);

  await requireTripAccess(parsed.tripId, ["owner", "editor"]);
  const sql = getSql();
  await sql.query(
    `UPDATE trips
        SET title = COALESCE($2, title),
            destination = COALESCE($3, destination),
            timezone = COALESCE($4, timezone),
            days_count = COALESCE($5, days_count),
            stay_style = COALESCE($6, stay_style),
            season = COALESCE($7, season),
            cost_tier = COALESCE($8, cost_tier),
            fuel_region = COALESCE($9, fuel_region),
            updated_at = NOW()
      WHERE id = $1`,
    [
      parsed.tripId,
      parsed.title ?? null,
      parsed.destination ?? null,
      parsed.timezone ?? null,
      parsed.daysCount ?? null,
      parsed.stayStyle ?? null,
      parsed.season ?? null,
      parsed.costTier ?? null,
      parsed.fuelRegion ?? null,
    ]
  );

  if (parsed.origin !== undefined) {
    const colCheck = (await sql.query(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'trips' AND column_name = 'origin_kab_code'
       ) AS exists`
    )) as { exists: boolean }[];
    if (colCheck[0]?.exists) {
      const o = parsed.origin;
      await sql.query(
        `UPDATE trips
            SET origin_kab_code = $2, origin_name = $3, origin_province = $4,
                origin_timezone = $5, origin_lat = $6, origin_lng = $7,
                origin_island_group = $8, origin_fuel_region_key = $9,
                origin_airport_iata = $10, origin_station_name = $11
          WHERE id = $1`,
        o
          ? [
              parsed.tripId,
              o.code,
              o.name,
              o.province,
              o.timezone,
              o.lat,
              o.lng,
              o.island_group,
              o.fuel_region_key,
              o.nearest_airport_iata,
              o.nearest_station_name,
            ]
          : [parsed.tripId, null, null, null, null, null, null, null, null, null, null]
      );
    }
  }

  revalidatePath(`/trip/${parsed.tripId}`);
  revalidatePath("/dashboard");
  return { ok: true as const };
}

export async function addTripMemberAction(input: {
  tripId: string;
  displayName: string;
  role?: "editor" | "viewer";
}) {
  const parsed = z
    .object({
      tripId: z.string().uuid(),
      displayName: z.string().trim().min(1).max(60),
      role: z.enum(["editor", "viewer"]).default("editor"),
    })
    .parse(input);

  const access = await requireTripAccess(parsed.tripId, ["owner", "editor"]);

  const member = await withTransaction(async (client) => {
    const countRes = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM trip_members WHERE trip_id = $1`,
      [parsed.tripId]
    );
    const total = countRes.rows[0]?.total ?? 0;
    if (total >= access.maxMembers) {
      throw new Error(
        `Batas maksimal ${access.maxMembers} anggota untuk paket ini sudah tercapai.`
      );
    }

    const res = await client.query<{ id: string; display_name: string; role: string }>(
      `INSERT INTO trip_members (trip_id, display_name, role)
       VALUES ($1, $2, $3)
       RETURNING id, display_name, role`,
      [parsed.tripId, parsed.displayName, parsed.role]
    );
    return res.rows[0];
  });

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const, member };
}

export async function removeTripMemberAction(input: {
  tripId: string;
  memberId: string;
}) {
  const parsed = z
    .object({ tripId: z.string().uuid(), memberId: z.string().uuid() })
    .parse(input);

  await requireTripAccess(parsed.tripId, ["owner"]);
  const sql = getSql();
  await sql.query(
    `DELETE FROM trip_members WHERE id = $1 AND trip_id = $2 AND role <> 'owner'`,
    [parsed.memberId, parsed.tripId]
  );

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const };
}

export async function upsertTripItemAction(input: {
  tripId: string;
  itemId?: string;
  dayNumber: number;
  sortOrder: number;
  title: string;
  category: string;
  startUtcIso: string;
  endUtcIso: string;
  timezone: string;
  locationLabel: string;
  lat?: number;
  lng?: number;
  estimateIdr?: number;
  notes?: string;
  transport?: {
    mode: string;
    originLabel: string;
    originTimezone: string;
    originLat?: number;
    originLng?: number;
    destinationLabel: string;
    destinationTimezone: string;
    destinationLat?: number;
    destinationLng?: number;
    carrierName?: string;
    seatInfo?: string;
    bookingRef?: string;
    officialUrl?: string;
  };
}) {
  const parsed = z
    .object({
      tripId: z.string().uuid(),
      itemId: z.string().uuid().optional(),
      dayNumber: z.number().int().min(1).max(30),
      sortOrder: z.number().int().min(0),
      title: z.string().trim().min(1).max(160),
      category: itemCategorySchema,
      startUtcIso: z.string(),
      endUtcIso: z.string(),
      timezone: ianaTzSchema,
      locationLabel: z.string().max(160),
      lat: z.number().optional(),
      lng: z.number().optional(),
      estimateIdr: z.number().int().min(0).optional(),
      notes: z.string().max(500).optional(),
      transport: z
        .object({
          mode: transportModeSchema,
          originLabel: z.string().max(120),
          originTimezone: ianaTzSchema,
          originLat: z.number().optional(),
          originLng: z.number().optional(),
          destinationLabel: z.string().max(120),
          destinationTimezone: ianaTzSchema,
          destinationLat: z.number().optional(),
          destinationLng: z.number().optional(),
          carrierName: z.string().max(120).optional(),
          seatInfo: z.string().max(80).optional(),
          bookingRef: z.string().max(60).optional(),
          officialUrl: z.string().max(300).optional(),
        })
        .optional(),
    })
    .parse(input);

  await requireTripAccess(parsed.tripId, ["owner", "editor"]);

  const savedId = await withTransaction(async (client) => {
    let itemId = parsed.itemId;
    if (itemId) {
      await client.query(
        `UPDATE trip_items
            SET day_number = $3, sort_order = $4, title = $5, category = $6,
                start_utc = $7, end_utc = $8, timezone = $9, location_label = $10,
                lat = COALESCE($11, lat), lng = COALESCE($12, lng),
                estimate_idr = $13, notes = $14, updated_at = NOW()
          WHERE id = $1 AND trip_id = $2`,
        [
          itemId,
          parsed.tripId,
          parsed.dayNumber,
          parsed.sortOrder,
          parsed.title,
          parsed.category,
          parsed.startUtcIso,
          parsed.endUtcIso,
          parsed.timezone,
          parsed.locationLabel,
          parsed.lat ?? null,
          parsed.lng ?? null,
          parsed.estimateIdr ?? null,
          parsed.notes ?? null,
        ]
      );
    } else {
      const res = await client.query<{ id: string }>(
        `INSERT INTO trip_items (
          trip_id, day_number, sort_order, title, category, start_utc, end_utc,
          timezone, location_label, lat, lng, estimate_idr, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        RETURNING id`,
        [
          parsed.tripId,
          parsed.dayNumber,
          parsed.sortOrder,
          parsed.title,
          parsed.category,
          parsed.startUtcIso,
          parsed.endUtcIso,
          parsed.timezone,
          parsed.locationLabel,
          parsed.lat ?? null,
          parsed.lng ?? null,
          parsed.estimateIdr ?? null,
          parsed.notes ?? null,
        ]
      );
      itemId = res.rows[0].id;
    }

    if (parsed.category === "transport" && parsed.transport) {
      const t = parsed.transport;
      await client.query(
        `INSERT INTO transport_legs (
          trip_item_id, mode, origin_label, origin_timezone, origin_lat, origin_lng,
          destination_label, destination_timezone, destination_lat, destination_lng,
          carrier_name, seat_info, booking_ref, official_url
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
        ON CONFLICT (trip_item_id) DO UPDATE SET
          mode = EXCLUDED.mode,
          origin_label = EXCLUDED.origin_label,
          origin_timezone = EXCLUDED.origin_timezone,
          origin_lat = EXCLUDED.origin_lat,
          origin_lng = EXCLUDED.origin_lng,
          destination_label = EXCLUDED.destination_label,
          destination_timezone = EXCLUDED.destination_timezone,
          destination_lat = EXCLUDED.destination_lat,
          destination_lng = EXCLUDED.destination_lng,
          carrier_name = EXCLUDED.carrier_name,
          seat_info = EXCLUDED.seat_info,
          booking_ref = EXCLUDED.booking_ref,
          official_url = EXCLUDED.official_url`,
        [
          itemId,
          t.mode,
          t.originLabel,
          t.originTimezone,
          t.originLat ?? null,
          t.originLng ?? null,
          t.destinationLabel,
          t.destinationTimezone,
          t.destinationLat ?? null,
          t.destinationLng ?? null,
          t.carrierName ?? null,
          t.seatInfo ?? null,
          t.bookingRef ?? null,
          t.officialUrl ?? null,
        ]
      );
    } else {
      await client.query(`DELETE FROM transport_legs WHERE trip_item_id = $1`, [
        itemId,
      ]);
    }

    await client.query(`UPDATE trips SET updated_at = NOW() WHERE id = $1`, [
      parsed.tripId,
    ]);
    return itemId!;
  });

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const, itemId: savedId };
}

export async function replaceTripItemsAction(input: {
  tripId: string;
  daysCount?: number;
  items: {
    dayNumber: number;
    sortOrder: number;
    title: string;
    category: string;
    startUtcIso: string;
    endUtcIso: string;
    timezone: string;
    locationLabel: string;
    lat?: number;
    lng?: number;
    estimateIdr?: number;
    notes?: string;
    transport?: {
      mode: string;
      originLabel: string;
      originTimezone: string;
      originLat?: number;
      originLng?: number;
      destinationLabel: string;
      destinationTimezone: string;
      destinationLat?: number;
      destinationLng?: number;
      carrierName?: string;
      seatInfo?: string;
      bookingRef?: string;
      officialUrl?: string;
    };
  }[];
}) {
  const parsed = z
    .object({
      tripId: z.string().uuid(),
      daysCount: z.number().int().min(1).max(30).optional(),
      items: z.array(
        z.object({
          dayNumber: z.number().int().min(1).max(30),
          sortOrder: z.number().int().min(0),
          title: z.string().trim().min(1).max(160),
          category: itemCategorySchema,
          startUtcIso: z.string(),
          endUtcIso: z.string(),
          timezone: ianaTzSchema,
          locationLabel: z.string().max(160),
          lat: z.number().optional(),
          lng: z.number().optional(),
          estimateIdr: z.number().int().min(0).optional(),
          notes: z.string().max(500).optional(),
          transport: z
            .object({
              mode: transportModeSchema,
              originLabel: z.string().max(120),
              originTimezone: ianaTzSchema,
              originLat: z.number().optional(),
              originLng: z.number().optional(),
              destinationLabel: z.string().max(120),
              destinationTimezone: ianaTzSchema,
              destinationLat: z.number().optional(),
              destinationLng: z.number().optional(),
              carrierName: z.string().max(120).optional(),
              seatInfo: z.string().max(80).optional(),
              bookingRef: z.string().max(60).optional(),
              officialUrl: z.string().max(300).optional(),
            })
            .optional(),
        })
      ),
    })
    .parse(input);

  await requireTripAccess(parsed.tripId, ["owner", "editor"]);

  await withTransaction(async (client) => {
    await client.query(`DELETE FROM trip_items WHERE trip_id = $1`, [
      parsed.tripId,
    ]);
    for (const item of parsed.items) {
      const res = await client.query<{ id: string }>(
        `INSERT INTO trip_items (
          trip_id, day_number, sort_order, title, category, start_utc, end_utc,
          timezone, location_label, lat, lng, estimate_idr, notes
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
        RETURNING id`,
        [
          parsed.tripId,
          item.dayNumber,
          item.sortOrder,
          item.title,
          item.category,
          item.startUtcIso,
          item.endUtcIso,
          item.timezone,
          item.locationLabel,
          item.lat ?? null,
          item.lng ?? null,
          item.estimateIdr ?? null,
          item.notes ?? null,
        ]
      );
      if (item.category === "transport" && item.transport) {
        const t = item.transport;
        await client.query(
          `INSERT INTO transport_legs (
            trip_item_id, mode, origin_label, origin_timezone, origin_lat, origin_lng,
            destination_label, destination_timezone, destination_lat, destination_lng,
            carrier_name, seat_info, booking_ref, official_url
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            res.rows[0].id,
            t.mode,
            t.originLabel,
            t.originTimezone,
            t.originLat ?? null,
            t.originLng ?? null,
            t.destinationLabel,
            t.destinationTimezone,
            t.destinationLat ?? null,
            t.destinationLng ?? null,
            t.carrierName ?? null,
            t.seatInfo ?? null,
            t.bookingRef ?? null,
            t.officialUrl ?? null,
          ]
        );
      }
    }

    if (parsed.daysCount !== undefined) {
      await client.query(
        `UPDATE trips SET days_count = $2, updated_at = NOW() WHERE id = $1`,
        [parsed.tripId, parsed.daysCount]
      );
    } else {
      await client.query(`UPDATE trips SET updated_at = NOW() WHERE id = $1`, [
        parsed.tripId,
      ]);
    }
  });

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const };
}

export async function reorderTripItemsAction(input: unknown) {
  const parsed = reorderBatchSchema.parse(input);
  await requireTripAccess(parsed.tripId, ["owner", "editor"]);

  await withTransaction(async (client) => {
    for (const u of parsed.updates) {
      await client.query(
        `UPDATE trip_items
            SET day_number = $3, sort_order = $4, updated_at = NOW()
          WHERE id = $1 AND trip_id = $2`,
        [u.id, parsed.tripId, u.dayNumber, u.sortOrder]
      );
    }
    await client.query(`UPDATE trips SET updated_at = NOW() WHERE id = $1`, [
      parsed.tripId,
    ]);
  });

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const };
}

export async function deleteTripItemAction(input: {
  tripId: string;
  itemId: string;
}) {
  const parsed = z
    .object({ tripId: z.string().uuid(), itemId: z.string().uuid() })
    .parse(input);
  await requireTripAccess(parsed.tripId, ["owner", "editor"]);
  const sql = getSql();
  await sql.query(`DELETE FROM trip_items WHERE id = $1 AND trip_id = $2`, [
    parsed.itemId,
    parsed.tripId,
  ]);
  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const };
}

export async function createExpenseAction(input: {
  tripId: string;
  title: string;
  category: string;
  payerMemberId: string;
  amountIdr: number;
  splitMode: "equal" | "custom";
  participantIds: string[];
  splits?: { memberId: string; amountIdr: number }[];
  isEstimateLocked?: boolean;
}) {
  const parsed = z
    .object({
      tripId: z.string().uuid(),
      title: z.string().trim().min(1).max(160),
      category: z.enum(["wisata", "kuliner", "hotel", "transport", "bebas", "umum"]),
      payerMemberId: z.string().uuid(),
      amountIdr: z.number().int().positive(),
      splitMode: z.enum(["equal", "custom"]),
      participantIds: z.array(z.string().uuid()),
      splits: z
        .array(
          z.object({ memberId: z.string().uuid(), amountIdr: z.number().int().min(0) })
        )
        .optional(),
      isEstimateLocked: z.boolean().optional(),
    })
    .parse(input);

  await requireTripAccess(parsed.tripId, ["owner", "editor"]);

  const effectiveSplits =
    parsed.splitMode === "equal"
      ? computeEqualSplits(parsed.amountIdr, parsed.participantIds)
      : parsed.splits ?? [];

  const sum = effectiveSplits.reduce((acc, s) => acc + s.amountIdr, 0);
  if (sum !== parsed.amountIdr) {
    throw new Error("Jumlah pembagian tidak sama dengan total pengeluaran.");
  }

  const expenseId = await withTransaction(async (client) => {
    const res = await client.query<{ id: string }>(
      `INSERT INTO expenses (
        trip_id, title, category, payer_member_id, amount_idr, split_mode, is_estimate_locked
      ) VALUES ($1,$2,$3,$4,$5,$6,$7)
      RETURNING id`,
      [
        parsed.tripId,
        parsed.title,
        parsed.category,
        parsed.payerMemberId,
        parsed.amountIdr,
        parsed.splitMode,
        Boolean(parsed.isEstimateLocked),
      ]
    );
    const id = res.rows[0].id;
    for (const s of effectiveSplits) {
      await client.query(
        `INSERT INTO expense_splits (expense_id, member_id, amount_idr)
         VALUES ($1, $2, $3)`,
        [id, s.memberId, s.amountIdr]
      );
    }
    return id;
  });

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const, expenseId };
}

export async function batchCreateExpensesAction(input: {
  tripId: string;
  expenses: {
    title: string;
    category: string;
    payerMemberId: string;
    amountIdr: number;
    participantIds: string[];
    isEstimateLocked?: boolean;
  }[];
}) {
  const parsed = z
    .object({
      tripId: z.string().uuid(),
      expenses: z.array(
        z.object({
          title: z.string().trim().min(1).max(160),
          category: z.enum([
            "wisata",
            "kuliner",
            "hotel",
            "transport",
            "bebas",
            "umum",
          ]),
          payerMemberId: z.string().uuid(),
          amountIdr: z.number().int().positive(),
          participantIds: z.array(z.string().uuid()).min(1),
          isEstimateLocked: z.boolean().optional(),
        })
      ),
    })
    .parse(input);

  await requireTripAccess(parsed.tripId, ["owner", "editor"]);

  await withTransaction(async (client) => {
    for (const exp of parsed.expenses) {
      const effectiveSplits = computeEqualSplits(
        exp.amountIdr,
        exp.participantIds
      );
      const res = await client.query<{ id: string }>(
        `INSERT INTO expenses (
          trip_id, title, category, payer_member_id, amount_idr, split_mode, is_estimate_locked
        ) VALUES ($1,$2,$3,$4,$5,'equal',$6)
        RETURNING id`,
        [
          parsed.tripId,
          exp.title,
          exp.category,
          exp.payerMemberId,
          exp.amountIdr,
          Boolean(exp.isEstimateLocked),
        ]
      );
      for (const s of effectiveSplits) {
        await client.query(
          `INSERT INTO expense_splits (expense_id, member_id, amount_idr)
           VALUES ($1, $2, $3)`,
          [res.rows[0].id, s.memberId, s.amountIdr]
        );
      }
    }
  });

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const };
}

export async function deleteExpenseAction(input: {
  tripId: string;
  expenseId: string;
}) {
  const parsed = z
    .object({ tripId: z.string().uuid(), expenseId: z.string().uuid() })
    .parse(input);
  await requireTripAccess(parsed.tripId, ["owner", "editor"]);
  const sql = getSql();
  await sql.query(`DELETE FROM expenses WHERE id = $1 AND trip_id = $2`, [
    parsed.expenseId,
    parsed.tripId,
  ]);
  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const };
}

export async function syncChecklistAction(input: {
  tripId: string;
  items: {
    id?: string;
    title: string;
    category: string;
    assigneeId?: string;
    done: boolean;
  }[];
}) {
  const parsed = z
    .object({
      tripId: z.string().uuid(),
      items: z.array(
        z.object({
          id: z.string().optional(),
          title: z.string().trim().min(1).max(160),
          category: checklistCategorySchema,
          assigneeId: z.string().uuid().optional(),
          done: z.boolean(),
        })
      ),
    })
    .parse(input);

  await requireTripAccess(parsed.tripId, ["owner", "editor"]);

  await withTransaction(async (client) => {
    await client.query(`DELETE FROM checklist_items WHERE trip_id = $1`, [
      parsed.tripId,
    ]);
    for (const item of parsed.items) {
      await client.query(
        `INSERT INTO checklist_items (trip_id, title, category, assignee_member_id, done)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          parsed.tripId,
          item.title,
          item.category,
          item.assigneeId ?? null,
          item.done,
        ]
      );
    }
  });

  revalidatePath(`/trip/${parsed.tripId}`);
  return { ok: true as const };
}
