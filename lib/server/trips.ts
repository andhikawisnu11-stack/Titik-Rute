import type { PoolClient } from "@neondatabase/serverless";
import crypto from "node:crypto";
import { getSql, isDatabaseConfigured } from "@/lib/db";
import { ROUTE_TEMPLATES } from "@/lib/data/route-templates";
import { computeEqualSplits } from "@/lib/split-bill";
import { addDaysToYmd } from "@/lib/timezone";
import type {
  ChecklistItem,
  IanaTimezone,
  TripDraft,
  TripExpense,
  TripItem,
  TripMember,
} from "@/lib/types/trip";
import type { demoDraftImportSchema } from "@/lib/validation/trip-schema";
import type { z } from "zod";

export type DemoDraftImportInput = z.infer<typeof demoDraftImportSchema>;

function makeShareSlug(destination: string): string {
  const base = destination
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);
  const rand = crypto.randomBytes(3).toString("hex");
  return `${base || "trip"}-${rand}`;
}

export async function importDemoDraftInTransaction(
  client: PoolClient,
  params: {
    userId: string;
    userName: string;
    draft: DemoDraftImportInput;
    entitlementId?: string | null;
    tier: "trial" | "trip_pass" | "jelajah_pass";
    maxMembers: number;
  }
): Promise<string> {
  const { draft, userId, entitlementId, tier, maxMembers } = params;
  const shareSlug = makeShareSlug(draft.destination);

  const tripRes = await client.query<{ id: string }>(
    `INSERT INTO trips (
      owner_user_id, title, destination, template_slug, days_count,
      start_date, timezone, stay_style, season, cost_tier, fuel_region,
      tier, is_unlocked, max_members, share_slug, entitlement_id
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
    RETURNING id`,
    [
      userId,
      draft.title,
      draft.destination,
      draft.templateSlug ?? null,
      draft.daysCount,
      draft.startDate,
      draft.timezone,
      draft.stayStyle,
      draft.season,
      draft.costTier,
      draft.fuelRegion,
      tier,
      tier !== "trial",
      maxMembers,
      shareSlug,
      entitlementId ?? null,
    ]
  );

  const tripId = tripRes.rows[0].id;

  // Store dynamic origin columns when db/migrations/20261222_add_trip_origin.sql has been applied.
  if (draft.origin) {
    const colCheck = await client.query<{ exists: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'trips' AND column_name = 'origin_kab_code'
       ) AS exists`
    );
    if (colCheck.rows[0]?.exists) {
      const o = draft.origin;
      await client.query(
        `UPDATE trips
            SET origin_kab_code = $2, origin_name = $3, origin_province = $4,
                origin_timezone = $5, origin_lat = $6, origin_lng = $7,
                origin_island_group = $8, origin_fuel_region_key = $9,
                origin_airport_iata = $10, origin_station_name = $11
          WHERE id = $1`,
        [
          tripId,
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
      );
    }
  }

  // Map local member IDs (e.g. m-1) to newly inserted DB UUIDs.
  const memberIdMap = new Map<string, string>();
  const cappedMembers = draft.members.slice(0, maxMembers);

  for (let i = 0; i < cappedMembers.length; i += 1) {
    const member = cappedMembers[i];
    const isOwner = i === 0;
    const memberRes = await client.query<{ id: string }>(
      `INSERT INTO trip_members (trip_id, user_id, display_name, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id`,
      [
        tripId,
        isOwner ? userId : null,
        isOwner ? member.name || params.userName : member.name,
        isOwner ? "owner" : member.role === "viewer" ? "viewer" : "editor",
      ]
    );
    memberIdMap.set(member.id, memberRes.rows[0].id);
  }

  for (let d = 1; d <= draft.daysCount; d += 1) {
    const dayDate = addDaysToYmd(draft.startDate, d - 1);
    await client.query(
      `INSERT INTO trip_days (trip_id, day_number, day_date)
       VALUES ($1, $2, $3)
       ON CONFLICT (trip_id, day_number) DO NOTHING`,
      [tripId, d, dayDate]
    );
  }

  for (const item of draft.items) {
    const itemRes = await client.query<{ id: string }>(
      `INSERT INTO trip_items (
        trip_id, day_number, sort_order, title, category,
        start_utc, end_utc, timezone, location_label, lat, lng, estimate_idr, notes
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      RETURNING id`,
      [
        tripId,
        Math.min(Math.max(1, item.dayNumber), draft.daysCount),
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
          itemRes.rows[0].id,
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

  const fallbackMemberId = Array.from(memberIdMap.values())[0];

  for (const exp of draft.expenses) {
    const payerUuid = memberIdMap.get(exp.payerId) ?? fallbackMemberId;
    const expRes = await client.query<{ id: string }>(
      `INSERT INTO expenses (
        trip_id, title, category, payer_member_id, amount_idr, split_mode, is_estimate_locked
      ) VALUES ($1,$2,$3,$4,$5,$6,$7)
      RETURNING id`,
      [
        tripId,
        exp.title,
        exp.category,
        payerUuid,
        exp.amountIdr,
        exp.splitMode,
        Boolean(exp.isEstimateLocked),
      ]
    );

    const mappedSplits =
      exp.splitMode === "equal"
        ? computeEqualSplits(
            exp.amountIdr,
            exp.participantIds
              .map((pid) => memberIdMap.get(pid))
              .filter((v): v is string => Boolean(v))
          )
        : exp.splits
            .map((s) => ({
              memberId: memberIdMap.get(s.memberId),
              amountIdr: s.amountIdr,
            }))
            .filter(
              (s): s is { memberId: string; amountIdr: number } =>
                Boolean(s.memberId) && s.amountIdr >= 0
            );

    for (const split of mappedSplits) {
      await client.query(
        `INSERT INTO expense_splits (expense_id, member_id, amount_idr)
         VALUES ($1, $2, $3)
         ON CONFLICT (expense_id, member_id) DO UPDATE SET amount_idr = EXCLUDED.amount_idr`,
        [expRes.rows[0].id, split.memberId, split.amountIdr]
      );
    }
  }

  for (const chk of draft.checklist) {
    const assigneeUuid = chk.assigneeId ? memberIdMap.get(chk.assigneeId) ?? null : null;
    await client.query(
      `INSERT INTO checklist_items (trip_id, title, category, assignee_member_id, done)
       VALUES ($1, $2, $3, $4, $5)`,
      [tripId, chk.title, chk.category, assigneeUuid, chk.done]
    );
  }

  if (entitlementId) {
    await client.query(
      `UPDATE trip_entitlements
          SET used_trips = used_trips + 1
        WHERE id = $1`,
      [entitlementId]
    );
  }

  return tripId;
}

export async function fetchFullTripDraft(tripId: string): Promise<{
  draft: TripDraft;
  tier: "trial" | "trip_pass" | "jelajah_pass";
  maxMembers: number;
} | null> {
  if (!isDatabaseConfigured()) return null;
  const sql = getSql();

  const tripRows = (await sql.query(
    `SELECT * FROM trips WHERE id = $1 LIMIT 1`,
    [tripId]
  )) as Record<string, unknown>[];

  const t = tripRows[0];
  if (!t) return null;

  const memberRows = (await sql.query(
    `SELECT id, display_name, role
       FROM trip_members
      WHERE trip_id = $1
      ORDER BY created_at ASC`,
    [tripId]
  )) as { id: string; display_name: string; role: "owner" | "editor" | "viewer" }[];

  const itemRows = (await sql.query(
    `SELECT ti.*, tl.mode AS tr_mode, tl.origin_label, tl.origin_timezone,
            tl.origin_lat, tl.origin_lng, tl.destination_label, tl.destination_timezone,
            tl.destination_lat, tl.destination_lng, tl.carrier_name, tl.seat_info,
            tl.booking_ref, tl.official_url
       FROM trip_items ti
       LEFT JOIN transport_legs tl ON tl.trip_item_id = ti.id
      WHERE ti.trip_id = $1
      ORDER BY ti.day_number ASC, ti.sort_order ASC`,
    [tripId]
  )) as Record<string, unknown>[];

  const expenseRows = (await sql.query(
    `SELECT * FROM expenses WHERE trip_id = $1 ORDER BY created_at DESC`,
    [tripId]
  )) as Record<string, unknown>[];

  const splitRows = (await sql.query(
    `SELECT es.expense_id, es.member_id, es.amount_idr
       FROM expense_splits es
       JOIN expenses e ON e.id = es.expense_id
      WHERE e.trip_id = $1`,
    [tripId]
  )) as { expense_id: string; member_id: string; amount_idr: number }[];

  const checklistRows = (await sql.query(
    `SELECT id, title, category, assignee_member_id, done
       FROM checklist_items
      WHERE trip_id = $1
      ORDER BY created_at ASC`,
    [tripId]
  )) as {
    id: string;
    title: string;
    category: ChecklistItem["category"];
    assignee_member_id: string | null;
    done: boolean;
  }[];

  const splitsByExpense = new Map<string, { memberId: string; amountIdr: number }[]>();
  for (const s of splitRows) {
    const list = splitsByExpense.get(s.expense_id) ?? [];
    list.push({ memberId: s.member_id, amountIdr: Number(s.amount_idr) });
    splitsByExpense.set(s.expense_id, list);
  }

  const members: TripMember[] = memberRows.map((m) => ({
    id: m.id,
    name: m.display_name,
    role: m.role,
  }));

  const items: TripItem[] = itemRows.map((row) => ({
    id: String(row.id),
    dayNumber: Number(row.day_number),
    sortOrder: Number(row.sort_order),
    title: String(row.title),
    category: row.category as TripItem["category"],
    startUtcIso: new Date(String(row.start_utc)).toISOString(),
    endUtcIso: new Date(String(row.end_utc)).toISOString(),
    timezone: row.timezone as IanaTimezone,
    locationLabel: String(row.location_label ?? ""),
    lat: row.lat === null ? undefined : Number(row.lat),
    lng: row.lng === null ? undefined : Number(row.lng),
    estimateIdr: row.estimate_idr === null ? undefined : Number(row.estimate_idr),
    notes: row.notes === null ? undefined : String(row.notes),
    transport: row.tr_mode
      ? {
          mode: row.tr_mode as NonNullable<TripItem["transport"]>["mode"],
          originLabel: String(row.origin_label ?? ""),
          originTimezone: row.origin_timezone as IanaTimezone,
          originLat: row.origin_lat === null ? undefined : Number(row.origin_lat),
          originLng: row.origin_lng === null ? undefined : Number(row.origin_lng),
          destinationLabel: String(row.destination_label ?? ""),
          destinationTimezone: row.destination_timezone as IanaTimezone,
          destinationLat:
            row.destination_lat === null ? undefined : Number(row.destination_lat),
          destinationLng:
            row.destination_lng === null ? undefined : Number(row.destination_lng),
          carrierName:
            row.carrier_name === null ? undefined : String(row.carrier_name),
          seatInfo: row.seat_info === null ? undefined : String(row.seat_info),
          bookingRef:
            row.booking_ref === null ? undefined : String(row.booking_ref),
          officialUrl:
            row.official_url === null ? undefined : String(row.official_url),
        }
      : undefined,
  }));

  const expenses: TripExpense[] = expenseRows.map((row) => {
    const splits = splitsByExpense.get(String(row.id)) ?? [];
    return {
      id: String(row.id),
      title: String(row.title),
      category: row.category as TripExpense["category"],
      payerId: String(row.payer_member_id ?? members[0]?.id ?? ""),
      amountIdr: Number(row.amount_idr),
      splitMode: row.split_mode as "equal" | "custom",
      participantIds: splits.map((s) => s.memberId),
      splits,
      createdAtIso: new Date(String(row.created_at)).toISOString(),
      isEstimateLocked: Boolean(row.is_estimate_locked),
    };
  });

  const checklist: ChecklistItem[] = checklistRows.map((c) => ({
    id: c.id,
    title: c.title,
    category: c.category,
    assigneeId: c.assignee_member_id ?? undefined,
    done: Boolean(c.done),
  }));

  const startDateRaw = t.start_date;
  const startDate =
    startDateRaw instanceof Date
      ? startDateRaw.toISOString().slice(0, 10)
      : String(startDateRaw).slice(0, 10);

  return {
    tier: t.tier as "trial" | "trip_pass" | "jelajah_pass",
    maxMembers: Number(t.max_members),
    draft: {
      id: String(t.id),
      title: String(t.title),
      destination: String(t.destination),
      origin:
        t.origin_kab_code && t.origin_name
          ? {
              code: String(t.origin_kab_code),
              name: String(t.origin_name),
              province: String(t.origin_province ?? "Indonesia"),
              island_group: (t.origin_island_group as NonNullable<TripDraft["origin"]>["island_group"]) || "jawa",
              lat: t.origin_lat === null || t.origin_lat === undefined ? 0 : Number(t.origin_lat),
              lng: t.origin_lng === null || t.origin_lng === undefined ? 0 : Number(t.origin_lng),
              timezone: (t.origin_timezone as IanaTimezone) || "Asia/Jakarta",
              fuel_region_key: (t.origin_fuel_region_key as TripDraft["fuelRegion"]) || "jawa_bali_nusa",
              nearest_airport_iata: t.origin_airport_iata ? String(t.origin_airport_iata) : null,
              nearest_station_name: t.origin_station_name ? String(t.origin_station_name) : null,
            }
          : null,
      templateSlug: t.template_slug ? String(t.template_slug) : undefined,
      daysCount: Number(t.days_count),
      startDate,
      timezone: t.timezone as IanaTimezone,
      stayStyle: t.stay_style as TripDraft["stayStyle"],
      season: t.season as TripDraft["season"],
      costTier: t.cost_tier as TripDraft["costTier"],
      fuelRegion: t.fuel_region as TripDraft["fuelRegion"],
      members,
      items,
      expenses,
      checklist,
      updatedAtIso: new Date(String(t.updated_at)).toISOString(),
      shareSlug: t.share_slug ? String(t.share_slug) : undefined,
    },
  };
}

export async function fetchDashboardData(userId: string) {
  if (!isDatabaseConfigured()) {
    return {
      trips: [],
      entitlements: [],
      templates: ROUTE_TEMPLATES.map((t) => ({
        slug: t.slug,
        title: t.title,
        regionLabel: t.regionLabel,
        durationLabel: t.durationLabel,
        days: t.days,
        timezone: t.timezone,
        style: t.style,
      })),
    };
  }

  const sql = getSql();

  const trips = (await sql.query(
    `SELECT t.id, t.title, t.destination, t.days_count, t.start_date, t.timezone,
            t.tier, t.max_members, t.updated_at, tm.role,
            (SELECT COUNT(*)::int FROM trip_members x WHERE x.trip_id = t.id) AS member_count
       FROM trips t
       JOIN trip_members tm ON tm.trip_id = t.id
      WHERE tm.user_id = $1
      ORDER BY t.updated_at DESC`,
    [userId]
  )) as {
    id: string;
    title: string;
    destination: string;
    days_count: number;
    start_date: string | Date;
    timezone: string;
    tier: string;
    max_members: number;
    updated_at: string | Date;
    role: string;
    member_count: number;
  }[];

  const entitlements = (await sql.query(
    `SELECT id, tier, max_trips, used_trips, max_members_per_trip, expires_at
       FROM trip_entitlements
      WHERE user_id = $1
        AND (expires_at IS NULL OR expires_at > NOW())
      ORDER BY created_at DESC`,
    [userId]
  )) as {
    id: string;
    tier: "trip_pass" | "jelajah_pass";
    max_trips: number;
    used_trips: number;
    max_members_per_trip: number;
    expires_at: string | Date | null;
  }[];

  let templates: {
    slug: string;
    title: string;
    regionLabel: string;
    durationLabel: string;
    days: number;
    timezone: string;
    style: string;
  }[] = [];

  try {
    const dbTemplates = (await sql.query(
      `SELECT slug, title, region_label, duration_label, days, timezone, style
         FROM route_templates
        ORDER BY title ASC`
    )) as {
      slug: string;
      title: string;
      region_label: string;
      duration_label: string;
      days: number;
      timezone: string;
      style: string;
    }[];
    templates = dbTemplates.map((row) => ({
      slug: row.slug,
      title: row.title,
      regionLabel: row.region_label,
      durationLabel: row.duration_label,
      days: Number(row.days),
      timezone: row.timezone,
      style: row.style,
    }));
  } catch {
    templates = [];
  }

  if (templates.length === 0) {
    templates = ROUTE_TEMPLATES.map((t) => ({
      slug: t.slug,
      title: t.title,
      regionLabel: t.regionLabel,
      durationLabel: t.durationLabel,
      days: t.days,
      timezone: t.timezone,
      style: t.style,
    }));
  }

  return { trips, entitlements, templates };
}
