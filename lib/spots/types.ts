import type { CuratedSpot, SpotCategory } from "@/lib/data/destinations/types";

export const SPOT_CATEGORIES: SpotCategory[] = [
  "wisata",
  "kuliner",
  "alam",
  "budaya",
  "foto",
  "oleh_oleh",
];

export type SpotCategoryFilter = "all" | SpotCategory;

export interface CatalogSpotDTO extends CuratedSpot {
  destinationSlug: string;
  isFeatured: boolean;
  is_genz_pick: boolean;
}

export interface SpotCategoryCounts {
  all: number;
  wisata: number;
  kuliner: number;
  alam: number;
  budaya: number;
  foto: number;
  oleh_oleh: number;
}

export interface SpotsApiResponse {
  items: CatalogSpotDTO[];
  total: number;
  genzCount: number;
  hasMore: boolean;
  countsByCategory: SpotCategoryCounts;
  clusters: string[];
  page: number;
  limit: number;
  source: "catalog" | "fallback";
}
