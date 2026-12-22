import { z } from "zod";
import type { TripDraft, TripStorageAdapter } from "../types/trip";

export const DEMO_DRAFT_STORAGE_KEY = "titikrute_demo_draft_v1";

const ianaTzSchema = z.enum(["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]);

const memberSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  role: z.enum(["owner", "editor", "viewer"]),
});

const transportDetailsSchema = z.object({
  mode: z.enum(["kai", "pesawat", "kapal", "bus", "darat"]),
  originLabel: z.string(),
  originTimezone: ianaTzSchema,
  originLat: z.number().optional(),
  originLng: z.number().optional(),
  destinationLabel: z.string(),
  destinationTimezone: ianaTzSchema,
  destinationLat: z.number().optional(),
  destinationLng: z.number().optional(),
  carrierName: z.string().optional(),
  seatInfo: z.string().optional(),
  bookingRef: z.string().optional(),
  officialUrl: z.string().optional(),
});

const tripItemSchema = z.object({
  id: z.string(),
  dayNumber: z.number().int().min(1),
  sortOrder: z.number().int().min(0),
  title: z.string(),
  category: z.enum(["wisata", "kuliner", "hotel", "transport", "bebas"]),
  startUtcIso: z.string(),
  endUtcIso: z.string(),
  timezone: ianaTzSchema,
  locationLabel: z.string(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  estimateIdr: z.number().optional(),
  notes: z.string().optional(),
  transport: transportDetailsSchema.optional(),
});

const expenseSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.enum(["wisata", "kuliner", "hotel", "transport", "bebas", "umum"]),
  payerId: z.string(),
  amountIdr: z.number(),
  splitMode: z.enum(["equal", "custom"]),
  participantIds: z.array(z.string()),
  splits: z.array(z.object({ memberId: z.string(), amountIdr: z.number() })),
  createdAtIso: z.string(),
  isEstimateLocked: z.boolean().optional(),
});

const checklistSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: z.enum(["dokumen", "packing", "tiket", "obat"]),
  assigneeId: z.string().optional(),
  done: z.boolean(),
});

const tripOriginSchema = z.object({
  code: z.string(),
  name: z.string(),
  province: z.string(),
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
  fuel_region_key: z.enum([
    "jawa_bali_nusa",
    "sumatera_kalimantan_sulawesi",
    "maluku_papua",
  ]),
  nearest_airport_iata: z.string().nullable(),
  nearest_station_name: z.string().nullable(),
});

const tripDraftSchema = z.object({
  id: z.string(),
  title: z.string(),
  destination: z.string(),
  origin: tripOriginSchema.nullable().optional(),
  templateSlug: z.string().optional(),
  daysCount: z.number().int().min(1).max(30),
  startDate: z.string(),
  timezone: ianaTzSchema,
  stayStyle: z.enum(["backpacker", "budget", "mid", "resort"]),
  season: z.enum(["weekday", "weekend", "peak"]),
  costTier: z.enum([
    "tier_ekonomis",
    "tier_menengah",
    "tier_wisata_populer",
    "tier_bahari_premium",
  ]),
  fuelRegion: z.enum([
    "jawa_bali_nusa",
    "sumatera_kalimantan_sulawesi",
    "maluku_papua",
  ]),
  members: z.array(memberSchema).min(1),
  items: z.array(tripItemSchema),
  expenses: z.array(expenseSchema),
  checklist: z.array(checklistSchema),
  updatedAtIso: z.string(),
  shareSlug: z.string().optional(),
});

export class LocalTripAdapter implements TripStorageAdapter {
  readonly capabilities = {
    mode: "local" as const,
    maxMembers: 4,
    canUploadReceipt: false,
    canExportCleanPdf: false,
    canCollaborateCloud: false,
  };

  constructor(private readonly storageKey: string = DEMO_DRAFT_STORAGE_KEY) {}

  load(): TripDraft | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      const result = tripDraftSchema.safeParse(parsed);
      return result.success ? result.data : null;
    } catch {
      return null;
    }
  }

  save(draft: TripDraft): void {
    if (typeof window === "undefined") return;
    try {
      const payload: TripDraft = {
        ...draft,
        updatedAtIso: new Date().toISOString(),
      };
      window.localStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Ignore quota errors on restricted private browsing modes.
    }
  }

  clear(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(this.storageKey);
    } catch {
      // Ignore storage access errors.
    }
  }
}

// Placeholder adapter contract for /trip/[id] cloud persistence in Phase 3.
export class ServerTripAdapter implements TripStorageAdapter {
  readonly capabilities = {
    mode: "server" as const,
    maxMembers: 12,
    canUploadReceipt: true,
    canExportCleanPdf: true,
    canCollaborateCloud: true,
  };

  constructor(public readonly tripId: string) {}

  load(): TripDraft | null {
    return null;
  }

  save(draft: TripDraft): void {
    void draft;
    // Wired to Server Actions in Phase 3.
  }

  clear(): void {
    // No-op for server adapter.
  }
}
