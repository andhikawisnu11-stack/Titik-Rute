import { findDestinationByKabOrName } from "./destinations";
import {
  createCustomOrigin,
  findOriginHubByCodeOrName,
} from "./origin-hubs";
import { ROUTE_TEMPLATES } from "./route-templates";
import {
  generateSmartTrip,
  type TripVibe,
} from "../itinerary-generator";
import { buildInitialExpensesFromBudget } from "../trip-budget-engine";
import type {
  CostTierKey,
  IanaTimezone,
  StayStyle,
  TransportMode,
  TripDraft,
  TripMember,
  TripOrigin,
} from "../types/trip";

const DEFAULT_NAMES = [
  "Raka",
  "Dina",
  "Bima",
  "Sari",
  "Nisa",
  "Fajar",
  "Tia",
  "Hendra",
  "Laras",
  "Bayu",
  "Putri",
  "Dimas",
];

const LEGACY_TEMPLATE_TO_SLUG: Record<string, string> = {
  "labuan-bajo-4h3m": "labuan-bajo-komodo",
  "yogyakarta-solo-3h2m": "yogyakarta",
  "raja-ampat-5h4m": "raja-ampat",
  "bali-nusa-penida-4h3m": "bali-nusa-penida",
  "bandung-weekend-2h1m": "bandung",
};

const VALID_VIBES: TripVibe[] = [
  "rekomendasi",
  "santai",
  "padat",
  "kuliner",
  "keluarga",
  "hemat",
];

function buildMembers(count: number, maxCap = 4): TripMember[] {
  const safeCount = Math.max(1, Math.min(maxCap, Math.round(count)));
  return Array.from({ length: safeCount }, (_, idx) => ({
    id: `m-${idx + 1}`,
    name: DEFAULT_NAMES[idx] ?? `Teman ${idx + 1}`,
    role: idx === 0 ? "owner" : "editor",
  }));
}

function defaultStartDate(): string {
  return "2026-12-26";
}

function resolveDefaultOriginForDestination(destCode: string): TripOrigin {
  if (destCode === "31.71") {
    return findOriginHubByCodeOrName("32.73")!; // Bandung -> Jakarta
  }
  return findOriginHubByCodeOrName("31.71")!; // Jakarta -> everywhere else
}

function resolveCostTier(
  curatedCostTier: CostTierKey | undefined,
  islandGroup: TripOrigin["island_group"]
): CostTierKey {
  if (curatedCostTier) return curatedCostTier;
  if (islandGroup === "papua" || islandGroup === "maluku") {
    return "tier_bahari_premium";
  }
  if (islandGroup === "bali" || islandGroup === "nusa_tenggara") {
    return "tier_wisata_populer";
  }
  if (islandGroup === "jawa") return "tier_ekonomis";
  return "tier_menengah";
}

export function createDraftFromParams(input: {
  templateSlug?: string;
  to?: string;
  from?: string;
  fromName?: string;
  fromTz?: string;
  days?: string;
  pax?: string;
  stay?: string;
  vibe?: string;
  date?: string;
  transportMode?: TransportMode;
  origin?: TripOrigin | null;
  maxMembersCap?: number;
}): TripDraft {
  const matchedTemplate = input.templateSlug
    ? ROUTE_TEMPLATES.find((r) => r.slug === input.templateSlug)
    : undefined;

  const mappedSlug = input.templateSlug
    ? LEGACY_TEMPLATE_TO_SLUG[input.templateSlug] ?? input.templateSlug
    : undefined;

  const rawDestQuery =
    input.to?.trim() || mappedSlug || matchedTemplate?.title || "yogyakarta";
  const matchedCurated = findDestinationByKabOrName(rawDestQuery);

  const parsedOrigin: TripOrigin | null =
    input.origin ??
    findOriginHubByCodeOrName(input.from) ??
    findOriginHubByCodeOrName(input.fromName) ??
    (input.fromName?.trim()
      ? createCustomOrigin(
          input.fromName.trim(),
          input.fromTz === "Asia/Makassar" || input.fromTz === "Asia/Jayapura"
            ? (input.fromTz as IanaTimezone)
            : "Asia/Jakarta"
        )
      : null);

  const targetCode = matchedCurated?.kab_code ?? "";
  const effectiveOrigin =
    parsedOrigin && parsedOrigin.code !== targetCode
      ? parsedOrigin
      : resolveDefaultOriginForDestination(targetCode);

  const parsedDays = Number.parseInt(input.days || "", 10);
  const daysCount =
    Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 7
      ? parsedDays
      : matchedTemplate
      ? matchedTemplate.days
      : matchedCurated?.recommended_days[0] ?? 3;

  const parsedPax = Number.parseInt(input.pax || "", 10);
  const requestedPax =
    Number.isFinite(parsedPax) && parsedPax >= 1 && parsedPax <= 12
      ? parsedPax
      : 2;
  const members = buildMembers(requestedPax, input.maxMembersCap ?? 12);

  const validStays: StayStyle[] = ["backpacker", "budget", "mid", "resort"];
  const stayStyle: StayStyle = validStays.includes(input.stay as StayStyle)
    ? (input.stay as StayStyle)
    : matchedTemplate
    ? matchedTemplate.stayDefault
    : "budget";

  const tripVibe: TripVibe = VALID_VIBES.includes(input.vibe as TripVibe)
    ? (input.vibe as TripVibe)
    : "rekomendasi";

  const startDate =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : defaultStartDate();

  const smart = generateSmartTrip({
    origin: effectiveOrigin,
    destination: matchedCurated ?? rawDestQuery,
    days: daysCount,
    pax: members.length,
    stayStyle,
    tripVibe,
    transportMode: input.transportMode,
    startDate,
    season: "weekday",
  });

  const initialExpenses = buildInitialExpensesFromBudget(
    smart.budget,
    members,
    { idPrefix: "init-est" }
  );

  const checklist = [
    {
      id: "chk-1",
      title: "KTP / identitas asli setiap peserta",
      category: "dokumen" as const,
      assigneeId: members[0]?.id,
      done: true,
    },
    {
      id: "chk-2",
      title: `Cek e-ticket ${smart.budget.breakdown.transport_pp.label}`,
      category: "tiket" as const,
      assigneeId: members[0]?.id,
      done: false,
    },
    {
      id: "chk-3",
      title: "Pakaian nyaman, alas kaki anti selip & powerbank",
      category: "packing" as const,
      assigneeId: members[1]?.id ?? members[0]?.id,
      done: false,
    },
    {
      id: "chk-4",
      title: "Obat pribadi, sunblock, plester & uang tunai secukupnya",
      category: "obat" as const,
      assigneeId: members[2]?.id ?? members[0]?.id,
      done: false,
    },
  ];

  const destinationTitle = smart.curatedDestination?.name ?? smart.destination.name;

  return {
    id: `demo-${smart.curatedDestination?.slug ?? "custom"}`,
    title: `Liburan ${destinationTitle}`,
    destination: destinationTitle,
    origin: effectiveOrigin,
    templateSlug: smart.curatedDestination?.slug ?? matchedTemplate?.slug,
    daysCount: smart.days,
    startDate: smart.startDate,
    timezone: smart.destination.timezone,
    stayStyle: smart.stayStyle,
    season: "weekday",
    costTier: resolveCostTier(
      smart.curatedDestination?.cost_tier,
      smart.destination.island_group
    ),
    fuelRegion: effectiveOrigin.fuel_region_key,
    members,
    items: smart.items,
    expenses: initialExpenses.slice(0, 2),
    checklist,
    updatedAtIso: new Date().toISOString(),
  };
}
