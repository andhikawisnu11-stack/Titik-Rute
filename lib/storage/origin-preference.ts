import type { OriginHub } from "../data/origin-hubs";

export const ORIGIN_STORAGE_KEY = "titikrute_origin_v1";

export function loadSavedOrigin(): OriginHub | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ORIGIN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OriginHub>;
    if (
      typeof parsed.code === "string" &&
      typeof parsed.name === "string" &&
      typeof parsed.timezone === "string"
    ) {
      return {
        code: parsed.code,
        name: parsed.name,
        province: parsed.province ?? "Indonesia",
        island_group: parsed.island_group ?? "jawa",
        lat: typeof parsed.lat === "number" ? parsed.lat : 0,
        lng: typeof parsed.lng === "number" ? parsed.lng : 0,
        timezone: parsed.timezone as OriginHub["timezone"],
        fuel_region_key: parsed.fuel_region_key ?? "jawa_bali_nusa",
        nearest_airport_iata: parsed.nearest_airport_iata ?? null,
        nearest_station_name: parsed.nearest_station_name ?? null,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveOriginPreference(origin: OriginHub | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!origin) {
      window.localStorage.removeItem(ORIGIN_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(ORIGIN_STORAGE_KEY, JSON.stringify(origin));
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}
