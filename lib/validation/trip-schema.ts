import { z } from "zod";

export const REDEEM_CODE_REGEX = /^TR-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export const ianaTzSchema = z.enum([
  "Asia/Jakarta",
  "Asia/Makassar",
  "Asia/Jayapura",
]);

export const stayStyleSchema = z.enum(["backpacker", "budget", "mid", "resort"]);
export const seasonSchema = z.enum(["weekday", "weekend", "peak"]);
export const costTierSchema = z.enum([
  "tier_ekonomis",
  "tier_menengah",
  "tier_wisata_populer",
  "tier_bahari_premium",
]);
export const fuelRegionSchema = z.enum([
  "jawa_bali_nusa",
  "sumatera_kalimantan_sulawesi",
  "maluku_papua",
]);
export const itemCategorySchema = z.enum([
  "wisata",
  "kuliner",
  "hotel",
  "transport",
  "bebas",
]);
export const transportModeSchema = z.enum([
  "kai",
  "pesawat",
  "kapal",
  "bus",
  "darat",
]);
export const checklistCategorySchema = z.enum([
  "dokumen",
  "packing",
  "tiket",
  "obat",
]);

export const tripOriginSchema = z.object({
  code: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(100),
  province: z.string().max(100),
  island_group: z.enum([
    "sumatera",
    "jawa",
    "bali",
    "nusa_tenggara",
    "kalimantan",
    "sulawesi",
    "maluku",
    "papua",
  ]),
  lat: z.number(),
  lng: z.number(),
  timezone: ianaTzSchema,
  fuel_region_key: fuelRegionSchema,
  nearest_airport_iata: z.string().max(8).nullable(),
  nearest_station_name: z.string().max(80).nullable(),
});

export const demoDraftImportSchema = z.object({
  title: z.string().trim().min(1).max(120),
  destination: z.string().trim().min(1).max(120),
  origin: tripOriginSchema.nullable().optional(),
  templateSlug: z.string().max(80).optional(),
  daysCount: z.number().int().min(1).max(30),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timezone: ianaTzSchema,
  stayStyle: stayStyleSchema,
  season: seasonSchema,
  costTier: costTierSchema,
  fuelRegion: fuelRegionSchema,
  members: z
    .array(
      z.object({
        id: z.string(),
        name: z.string().trim().min(1).max(60),
        role: z.enum(["owner", "editor", "viewer"]),
      })
    )
    .min(1)
    .max(12),
  items: z.array(
    z.object({
      id: z.string(),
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
      costBreakdown: z
        .object({
          ticketIdr: z.number().int().min(0),
          avgSpendIdr: z.number().int().min(0),
          parkingIdr: z.number().int().min(0),
          activityAddonIdr: z.number().int().min(0),
          priceNote: z.string().max(240).optional(),
          spotCategory: z
            .enum(["wisata", "kuliner", "alam", "budaya", "foto", "oleh_oleh"])
            .optional(),
        })
        .optional(),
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
  expenses: z.array(
    z.object({
      id: z.string(),
      title: z.string().trim().min(1).max(160),
      category: z.enum(["wisata", "kuliner", "hotel", "transport", "bebas", "umum"]),
      payerId: z.string(),
      amountIdr: z.number().int().positive(),
      splitMode: z.enum(["equal", "custom"]),
      participantIds: z.array(z.string()),
      splits: z.array(
        z.object({ memberId: z.string(), amountIdr: z.number().int().min(0) })
      ),
      createdAtIso: z.string(),
      isEstimateLocked: z.boolean().optional(),
    })
  ),
  checklist: z.array(
    z.object({
      id: z.string(),
      title: z.string().trim().min(1).max(160),
      category: checklistCategorySchema,
      assigneeId: z.string().optional(),
      done: z.boolean(),
    })
  ),
});

export const redeemRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => REDEEM_CODE_REGEX.test(v), {
      message: "Format kode harus TR-XXXX-XXXX.",
    }),
  importDemo: z.boolean().optional(),
  demoDraft: demoDraftImportSchema.optional(),
});

export const reorderBatchSchema = z.object({
  tripId: z.string().uuid(),
  updates: z
    .array(
      z.object({
        id: z.string().uuid(),
        dayNumber: z.number().int().min(1).max(30),
        sortOrder: z.number().int().min(0),
      })
    )
    .min(1)
    .max(200),
});
