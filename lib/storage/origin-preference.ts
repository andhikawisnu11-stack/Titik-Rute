import type { OriginHub } from "../data/origin-hubs";

export const ORIGIN_STORAGE_KEY = "titikrute_origin_v1";
export const RECENT_ORIGINS_KEY = "titikrute_recent_origins_v1";
export const RECENT_DESTINATIONS_KEY = "titikrute_recent_destinations_v1";

const MAX_RECENTS = 3;

function normalizeHub(parsed: Partial<OriginHub>): OriginHub | null {
  if (
    typeof parsed.code !== "string" ||
    typeof parsed.name !== "string" ||
    typeof parsed.timezone !== "string"
  ) {
    return null;
  }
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
    aliases: Array.isArray(parsed.aliases) ? parsed.aliases : undefined,
    is_popular: Boolean(parsed.is_popular),
  };
}

export function loadSavedOrigin(): OriginHub | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ORIGIN_STORAGE_KEY);
    if (!raw) return null;
    return normalizeHub(JSON.parse(raw) as Partial<OriginHub>);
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
    pushRecentLocation("origin", origin);
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export function loadRecentLocations(mode: "origin" | "destination"): OriginHub[] {
  if (typeof window === "undefined") return [];
  const key = mode === "origin" ? RECENT_ORIGINS_KEY : RECENT_DESTINATIONS_KEY;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((item) => normalizeHub(item as Partial<OriginHub>))
      .filter((h): h is OriginHub => h !== null)
      .slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

export function pushRecentLocation(
  mode: "origin" | "destination",
  hub: OriginHub
): void {
  if (typeof window === "undefined") return;
  const key = mode === "origin" ? RECENT_ORIGINS_KEY : RECENT_DESTINATIONS_KEY;
  try {
    const prev = loadRecentLocations(mode).filter((item) => item.code !== hub.code);
    const next = [hub, ...prev].slice(0, MAX_RECENTS);
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage errors.
  }
}
