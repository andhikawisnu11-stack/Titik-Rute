export type IanaTimezone =
  | "Asia/Jakarta"
  | "Asia/Makassar"
  | "Asia/Jayapura";

export type ShortTimezone = "WIB" | "WITA" | "WIT";

export type StayStyle = "backpacker" | "budget" | "mid" | "resort";

export type SeasonType = "weekday" | "weekend" | "peak";

export type ItemCategory = "wisata" | "kuliner" | "hotel" | "transport" | "bebas";

export type TransportMode = "kai" | "pesawat" | "kapal" | "bus" | "darat";

export type ChecklistCategory = "dokumen" | "packing" | "tiket" | "obat";

export type CostTierKey =
  | "tier_ekonomis"
  | "tier_menengah"
  | "tier_wisata_populer"
  | "tier_bahari_premium";

export type FuelRegionKey =
  | "jawa_bali_nusa"
  | "sumatera_kalimantan_sulawesi"
  | "maluku_papua";

export type FuelTypeKey = "pertalite" | "pertamax" | "pertamax_turbo" | "dexlite";

export type MemberRole = "owner" | "editor" | "viewer";

export interface TripMember {
  id: string;
  name: string;
  role: MemberRole;
}

export interface TransportDetails {
  mode: TransportMode;
  originLabel: string;
  originTimezone: IanaTimezone;
  originLat?: number;
  originLng?: number;
  destinationLabel: string;
  destinationTimezone: IanaTimezone;
  destinationLat?: number;
  destinationLng?: number;
  carrierName?: string;
  seatInfo?: string;
  bookingRef?: string;
  officialUrl?: string;
}

export interface SpotCostBreakdown {
  ticketIdr: number;
  avgSpendIdr: number;
  parkingIdr: number;
  activityAddonIdr: number;
  priceNote?: string;
  spotCategory?: "wisata" | "kuliner" | "alam" | "budaya" | "foto" | "oleh_oleh";
}

export interface TripItem {
  id: string;
  dayNumber: number;
  sortOrder: number;
  title: string;
  category: ItemCategory;
  startUtcIso: string;
  endUtcIso: string;
  timezone: IanaTimezone;
  locationLabel: string;
  lat?: number;
  lng?: number;
  estimateIdr?: number;
  costBreakdown?: SpotCostBreakdown;
  notes?: string;
  transport?: TransportDetails;
}

export interface ExpenseSplit {
  memberId: string;
  amountIdr: number;
}

export interface TripExpense {
  id: string;
  title: string;
  category: ItemCategory | "umum";
  payerId: string;
  amountIdr: number;
  splitMode: "equal" | "custom";
  participantIds: string[];
  splits: ExpenseSplit[];
  createdAtIso: string;
  isEstimateLocked?: boolean;
}

export interface ChecklistItem {
  id: string;
  title: string;
  category: ChecklistCategory;
  assigneeId?: string;
  done: boolean;
}

export interface TripOrigin {
  code: string;
  name: string;
  province: string;
  island_group:
    | "sumatera"
    | "jawa"
    | "bali"
    | "nusa_tenggara"
    | "kalimantan"
    | "sulawesi"
    | "maluku"
    | "papua";
  lat: number;
  lng: number;
  timezone: IanaTimezone;
  fuel_region_key: FuelRegionKey;
  nearest_airport_iata: string | null;
  nearest_station_name: string | null;
}

export interface TripDraft {
  id: string;
  title: string;
  destination: string;
  origin?: TripOrigin | null;
  templateSlug?: string;
  daysCount: number;
  startDate: string; // YYYY-MM-DD in trip primary timezone
  timezone: IanaTimezone;
  stayStyle: StayStyle;
  season: SeasonType;
  costTier: CostTierKey;
  fuelRegion: FuelRegionKey;
  members: TripMember[];
  items: TripItem[];
  expenses: TripExpense[];
  checklist: ChecklistItem[];
  updatedAtIso: string;
  shareSlug?: string;
}

export interface TripStorageCapabilities {
  mode: "local" | "server";
  maxMembers: number;
  canUploadReceipt: boolean;
  canExportCleanPdf: boolean;
  canCollaborateCloud: boolean;
}

export interface TripStorageAdapter {
  readonly capabilities: TripStorageCapabilities;
  load(): TripDraft | null;
  save(draft: TripDraft): void;
  clear(): void;
}
