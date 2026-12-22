import type {
  CostTierKey,
  FuelRegionKey,
  IanaTimezone,
  StayStyle,
  TripOrigin,
} from "../../types/trip";

export type SpotCategory =
  | "wisata"
  | "kuliner"
  | "alam"
  | "budaya"
  | "foto"
  | "oleh_oleh";

export type BestTimeSlot = "pagi" | "siang" | "sore" | "malam";

export type VibeTag =
  | "wajib"
  | "santai"
  | "padat"
  | "kuliner"
  | "keluarga"
  | "hemat"
  | "petualangan"
  | "hidden_gem";

export type DestinationIslandGroup = TripOrigin["island_group"];

export interface CuratedSpot {
  id: string;
  name: string;
  category: SpotCategory;
  area_cluster: string;
  lat: number;
  lng: number;
  ticket_idr: number;
  duration_min: number;
  best_time: BestTimeSlot;
  vibe_tags: VibeTag[];
  short_desc: string;
  insider_tip: string;
}

export interface StayStyleRates {
  backpacker: number;
  budget: number;
  mid: number;
  resort: number;
}

export interface CuratedDestination {
  slug: string;
  name: string;
  kab_code: string;
  province: string;
  island_group: DestinationIslandGroup;
  tagline: string;
  hero_image: string;
  fallback_gradient: string;
  lat: number;
  lng: number;
  timezone: IanaTimezone;
  fuel_region_key: FuelRegionKey;
  nearest_airport_iata: string | null;
  nearest_station_name: string | null;
  recommended_days: number[];
  local_transport_per_day_idr: number;
  hotel_per_night_idr: Record<StayStyle, number>;
  meal_per_day_idr: Record<StayStyle, number>;
  highlights: string[];
  spots: CuratedSpot[];
  cost_tier?: CostTierKey;
  aliases?: string[];
}
