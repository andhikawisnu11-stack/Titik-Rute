import { BALI_NUSRA_DESTINATIONS } from "./bali-nusra";
import { enrichSpotCosts } from "./enrich-costs";
import { getGenZSpotsByDestination } from "./genz-spots";
import { JAWA_BARAT_JAKARTA_DESTINATIONS } from "./jawa-barat-jakarta";
import { JAWA_TENGAH_DIY_DESTINATIONS } from "./jawa-tengah-diy";
import { JAWA_TIMUR_DESTINATIONS } from "./jawa-timur";
import { SULAWESI_KALIMANTAN_TIMUR_DESTINATIONS } from "./sulawesi-kalimantan-timur";
import { SUMATERA_DESTINATIONS } from "./sumatera";
import type {
  CuratedDestination,
  CuratedSpot,
  RawCuratedDestination,
} from "./types";

export * from "./types";
export * from "./enrich-costs";
export * from "./genz-spots";

const RAW_DESTINATIONS: RawCuratedDestination[] = [
  ...JAWA_BARAT_JAKARTA_DESTINATIONS,
  ...JAWA_TENGAH_DIY_DESTINATIONS,
  ...JAWA_TIMUR_DESTINATIONS,
  ...BALI_NUSRA_DESTINATIONS,
  ...SUMATERA_DESTINATIONS,
  ...SULAWESI_KALIMANTAN_TIMUR_DESTINATIONS,
];

function buildEnrichedDestination(
  raw: RawCuratedDestination
): CuratedDestination {
  const enrichedLegacy = raw.spots.map((spot) =>
    enrichSpotCosts(spot, raw.slug)
  );
  const existingIds = new Set(enrichedLegacy.map((s) => s.id));
  const genzSpots: CuratedSpot[] = getGenZSpotsByDestination(raw.slug)
    .filter((spot) => !existingIds.has(spot.id))
    .map(({ destination_slug: _slug, ...spot }) =>
      enrichSpotCosts(spot, raw.slug)
    );

  return {
    ...raw,
    spots: [...enrichedLegacy, ...genzSpots],
  };
}

export const CURATED_DESTINATIONS: CuratedDestination[] = RAW_DESTINATIONS.map(
  buildEnrichedDestination
);

const BY_SLUG = new Map<string, CuratedDestination>(
  CURATED_DESTINATIONS.map((dest) => [dest.slug.toLowerCase(), dest])
);

const BY_KAB_CODE = new Map<string, CuratedDestination>(
  CURATED_DESTINATIONS.map((dest) => [dest.kab_code.toLowerCase(), dest])
);

export function getAllDestinations(): CuratedDestination[] {
  return CURATED_DESTINATIONS;
}

export function getDestinationBySlug(
  slug: string | undefined | null
): CuratedDestination | undefined {
  if (!slug) return undefined;
  return BY_SLUG.get(slug.trim().toLowerCase());
}

export function findDestinationByKabOrName(
  query: string | undefined | null
): CuratedDestination | undefined {
  if (!query) return undefined;
  const q = query.trim().toLowerCase();
  if (!q) return undefined;

  const bySlug = BY_SLUG.get(q);
  if (bySlug) return bySlug;

  const byKab = BY_KAB_CODE.get(q);
  if (byKab) return byKab;

  const exactName = CURATED_DESTINATIONS.find(
    (d) => d.name.toLowerCase() === q
  );
  if (exactName) return exactName;

  const exactAlias = CURATED_DESTINATIONS.find((d) =>
    (d.aliases ?? []).some((a) => a.toLowerCase() === q)
  );
  if (exactAlias) return exactAlias;

  const exactIata = CURATED_DESTINATIONS.find(
    (d) => d.nearest_airport_iata?.toLowerCase() === q
  );
  if (exactIata) return exactIata;

  // Partial containment match: either destination name/alias contains query or query contains destination keyword
  return (
    CURATED_DESTINATIONS.find(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        q.includes(d.name.toLowerCase()) ||
        (d.aliases ?? []).some(
          (a) => a.toLowerCase().includes(q) || q.includes(a.toLowerCase())
        )
    ) ??
    CURATED_DESTINATIONS.find((d) =>
      d.highlights.some((h) => h.toLowerCase().includes(q))
    )
  );
}

export function searchDestinations(
  query: string,
  limit = 20
): CuratedDestination[] {
  const q = query.trim().toLowerCase();
  if (!q) return CURATED_DESTINATIONS.slice(0, limit);

  const scored: { dest: CuratedDestination; score: number }[] = [];

  for (const dest of CURATED_DESTINATIONS) {
    const nameL = dest.name.toLowerCase();
    const slugL = dest.slug.toLowerCase();
    const provL = dest.province.toLowerCase();
    const taglineL = dest.tagline.toLowerCase();
    const iataL = (dest.nearest_airport_iata ?? "").toLowerCase();
    const aliases = (dest.aliases ?? []).map((a) => a.toLowerCase());
    const highlights = dest.highlights.map((h) => h.toLowerCase());
    const spotNames = dest.spots.map((s) => s.name.toLowerCase());
    const clusters = dest.spots.map((s) => s.area_cluster.toLowerCase());

    let score = 0;
    if (nameL === q || slugL === q || dest.kab_code.toLowerCase() === q) {
      score = 100;
    } else if (aliases.includes(q) || iataL === q) {
      score = 95;
    } else if (nameL.startsWith(q)) {
      score = 88;
    } else if (aliases.some((a) => a.startsWith(q))) {
      score = 82;
    } else if (nameL.includes(q)) {
      score = 75;
    } else if (aliases.some((a) => a.includes(q))) {
      score = 70;
    } else if (highlights.some((h) => h.includes(q))) {
      score = 62;
    } else if (clusters.some((c) => c.includes(q)) || spotNames.some((s) => s.includes(q))) {
      score = 55;
    } else if (provL.includes(q) || dest.island_group.includes(q)) {
      score = 45;
    } else if (taglineL.includes(q)) {
      score = 35;
    }

    if (score > 0) {
      scored.push({ dest, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.dest.name.localeCompare(b.dest.name))
    .slice(0, limit)
    .map((entry) => entry.dest);
}

export function getAllCuratedSpots(): (CuratedSpot & { destinationSlug: string })[] {
  return CURATED_DESTINATIONS.flatMap((dest) =>
    dest.spots.map((spot) => ({ ...spot, destinationSlug: dest.slug }))
  );
}
