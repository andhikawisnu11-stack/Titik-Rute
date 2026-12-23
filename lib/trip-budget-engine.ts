import type { CuratedDestination, CuratedSpot } from "./data/destinations/types";
import { findDestinationByKabOrName } from "./data/destinations";
import { resolveDestinationHub } from "./data/origin-hubs";
import {
  COST_TIERS,
  ROAD_WINDING_FACTOR,
  SEASON_MULTIPLIERS,
  TRANSPORT_RATE_CONFIG,
  analyzeRouteCorridor,
  buildOfficialTransportLink,
  calculateFuelCost,
  haversineDistanceKm,
} from "./estimator-core";
import { computeEqualSplits } from "./split-bill";
import type {
  CostTierKey,
  FuelTypeKey,
  SeasonType,
  SpotCostBreakdown,
  StayStyle,
  TransportMode,
  TripExpense,
  TripItem,
  TripMember,
  TripOrigin,
} from "./types/trip";

export const STAY_STYLE_LABELS: Record<StayStyle, string> = {
  backpacker: "Backpacker / Hostel",
  budget: "Budget / Hotel Simpel",
  mid: "Boutique / Estetik",
  resort: "Villa / Resort",
};

export interface TransportSubBreakdown {
  base_fare_total_idr: number;
  fuel_total_idr: number;
  toll_total_idr: number;
  ferry_total_idr: number;
  transfer_total_idr: number;
  transfer_label: string | null;
  toll_label: string | null;
  crossing_label: string | null;
  vehicles_needed: number;
  road_one_way_km: number;
  liters_needed: number;
}

export interface TransportOptionComparison {
  mode: TransportMode;
  label: string;
  duration_minutes: number;
  price_per_pax_pp: number;
  total_group_pp: number;
  note: string;
  available: boolean;
  recommended: boolean;
  officialLabel: string;
  officialUrl: string;
  sub_breakdown: TransportSubBreakdown;
}

export interface BudgetSubLine {
  label: string;
  total_idr: number;
  per_pax_idr?: number;
}

export interface BudgetLineItem {
  key:
    | "transport_pp"
    | "accommodation"
    | "tickets"
    | "meals"
    | "local_transport"
    | "buffer";
  label: string;
  total_idr: number;
  per_pax_idr: number;
  detail: string;
  subItems?: BudgetSubLine[];
}

export interface DetailedTripBudgetBreakdown {
  transport_pp: BudgetLineItem;
  accommodation: BudgetLineItem;
  tickets: BudgetLineItem;
  meals: BudgetLineItem;
  local_transport: BudgetLineItem;
  buffer: BudgetLineItem;
}

export interface BudgetTierScenario {
  key: "hemat" | "standar" | "puas";
  label: string;
  stayStyle: StayStyle;
  stayLabel: string;
  transportMode: TransportMode;
  transportLabel: string;
  total_group_idr: number;
  per_pax_idr: number;
  highlight: string;
}

export interface DailyBudgetBreakdown {
  dayNumber: number;
  label: string;
  spotCount: number;
  spotNames: string[];
  transport_pp_idr: number;
  accommodation_idr: number;
  tickets_activity_idr: number;
  meals_hangout_idr: number;
  local_transport_parking_idr: number;
  souvenir_idr: number;
  buffer_idr: number;
  total_group_idr: number;
  per_pax_idr: number;
}

export interface DetailedBudgetCostDetails {
  transportBaseIdr: number;
  fuelIdr: number;
  tollIdr: number;
  ferryIdr: number;
  terminalTransferIdr: number;
  ticketOnlyIdr: number;
  activityAddonIdr: number;
  mealsBaseIdr: number;
  cafeHangoutIdr: number;
  localRideIdr: number;
  parkingIdr: number;
  souvenirIdr: number;
  emergencyBufferIdr: number;
}

export interface DetailedTripBudget {
  origin: TripOrigin;
  destination: TripOrigin;
  curatedDestinationSlug: string | null;
  distance_km: number;
  days: number;
  nights: number;
  pax: number;
  rooms: number;
  stayStyle: StayStyle;
  stayStyleLabel: string;
  season: SeasonType;
  selectedMode: TransportMode;
  recommendedMode: TransportMode;
  transportOptions: TransportOptionComparison[];
  breakdown: DetailedTripBudgetBreakdown;
  costDetails: DetailedBudgetCostDetails;
  budgetTiers: BudgetTierScenario[];
  dailyBreakdown: DailyBudgetBreakdown[];
  subtotal_group_idr: number;
  total_group_idr: number;
  per_pax_idr: number;
}

export type ActiveSpotCostInput = Pick<CuratedSpot, "ticket_idr"> &
  Partial<
    Pick<
      CuratedSpot,
      | "id"
      | "name"
      | "category"
      | "avg_spend_idr"
      | "parking_idr"
      | "activity_addon_idr"
      | "price_note"
      | "best_time"
    >
  > & { dayNumber?: number };

export type ActiveItemCostInput = Pick<TripItem, "category" | "estimateIdr"> &
  Partial<Pick<TripItem, "title" | "dayNumber" | "costBreakdown">>;

export interface DetailedBudgetInput {
  origin: TripOrigin;
  destination: CuratedDestination | TripOrigin | string;
  days: number;
  pax: number;
  stayStyle: StayStyle;
  season?: SeasonType;
  transportMode?: TransportMode;
  fuelType?: FuelTypeKey;
  efficiencyKmPerLiter?: number;
  activeSpots?: ActiveSpotCostInput[];
  items?: ActiveItemCostInput[];
}

function roundToThousand(value: number): number {
  return Math.max(0, Math.round(value / 1000) * 1000);
}

function roundToFiveThousand(value: number): number {
  return Math.max(0, Math.round(value / 5000) * 5000);
}

function formatCompactRp(amount: number): string {
  if (amount >= 1_000_000) {
    return `Rp${(amount / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  }
  return `Rp${Math.round(amount / 1000).toLocaleString("id-ID")} rb`;
}

export function isCuratedDestination(
  value: CuratedDestination | TripOrigin | string
): value is CuratedDestination {
  return (
    typeof value === "object" &&
    value !== null &&
    "spots" in value &&
    "kab_code" in value
  );
}

export function destinationToTripOrigin(
  destination: CuratedDestination | TripOrigin | string
): { originLike: TripOrigin; curated: CuratedDestination | null } {
  if (typeof destination === "string") {
    const matchedCurated = findDestinationByKabOrName(destination);
    if (matchedCurated) {
      return {
        curated: matchedCurated,
        originLike: {
          code: matchedCurated.kab_code,
          name: matchedCurated.name,
          province: matchedCurated.province,
          island_group: matchedCurated.island_group,
          lat: matchedCurated.lat,
          lng: matchedCurated.lng,
          timezone: matchedCurated.timezone,
          fuel_region_key: matchedCurated.fuel_region_key,
          nearest_airport_iata: matchedCurated.nearest_airport_iata,
          nearest_station_name: matchedCurated.nearest_station_name,
        },
      };
    }
    const hub = resolveDestinationHub(destination);
    return { curated: null, originLike: hub };
  }

  if (isCuratedDestination(destination)) {
    return {
      curated: destination,
      originLike: {
        code: destination.kab_code,
        name: destination.name,
        province: destination.province,
        island_group: destination.island_group,
        lat: destination.lat,
        lng: destination.lng,
        timezone: destination.timezone,
        fuel_region_key: destination.fuel_region_key,
        nearest_airport_iata: destination.nearest_airport_iata,
        nearest_station_name: destination.nearest_station_name,
      },
    };
  }

  const matchedCurated =
    findDestinationByKabOrName(destination.code) ??
    findDestinationByKabOrName(destination.name) ??
    null;

  return {
    curated: matchedCurated,
    originLike: destination,
  };
}

function resolveCostTierForDestination(
  dest: TripOrigin,
  curated: CuratedDestination | null
): CostTierKey {
  if (curated?.cost_tier) return curated.cost_tier;
  if (dest.island_group === "papua" || dest.island_group === "maluku") {
    return "tier_bahari_premium";
  }
  if (dest.island_group === "bali" || dest.island_group === "nusa_tenggara") {
    return "tier_wisata_populer";
  }
  if (dest.island_group === "jawa") {
    return "tier_ekonomis";
  }
  return "tier_menengah";
}

function getSumateraRailSubnetwork(code: string): string | null {
  if (code.startsWith("12.")) return "sumut";
  if (code.startsWith("13.")) return "sumbar";
  if (code.startsWith("16.") || code.startsWith("18.")) return "sumbagsel";
  return null;
}

function isDirectKaiCorridor(
  origin: TripOrigin,
  dest: TripOrigin,
  straightKm: number
): boolean {
  const corridor = analyzeRouteCorridor(origin, dest);
  if (!corridor.kaiAvailable) return false;
  if (straightKm < 25) return false;
  if (
    origin.nearest_station_name &&
    dest.nearest_station_name &&
    origin.nearest_station_name.toLowerCase() ===
      dest.nearest_station_name.toLowerCase()
  ) {
    return false;
  }

  if (origin.island_group === "sumatera" && dest.island_group === "sumatera") {
    const netO = getSumateraRailSubnetwork(origin.code);
    const netD = getSumateraRailSubnetwork(dest.code);
    return Boolean(netO && netD && netO === netD);
  }

  return origin.island_group === "jawa" && dest.island_group === "jawa";
}

function estimateStraitCrossing(
  origin: TripOrigin,
  dest: TripOrigin
): {
  ferryCostPerVehiclePp: number;
  ferryDurationMinOneWay: number;
  crossingLabel: string | null;
} {
  if (origin.island_group === dest.island_group) {
    return {
      ferryCostPerVehiclePp: 0,
      ferryDurationMinOneWay: 0,
      crossingLabel: null,
    };
  }
  const pair = [origin.island_group, dest.island_group].sort().join(":");
  if (pair === "jawa:sumatera") {
    return {
      ferryCostPerVehiclePp: 950000,
      ferryDurationMinOneWay: 120,
      crossingLabel: "feri Merak–Bakauheni",
    };
  }
  if (pair === "bali:jawa") {
    return {
      ferryCostPerVehiclePp: 420000,
      ferryDurationMinOneWay: 75,
      crossingLabel: "feri Ketapang–Gilimanuk",
    };
  }
  if (pair === "bali:nusa_tenggara") {
    return {
      ferryCostPerVehiclePp: 1950000,
      ferryDurationMinOneWay: 270,
      crossingLabel: "feri Padangbai–Lembar",
    };
  }
  return {
    ferryCostPerVehiclePp: 0,
    ferryDurationMinOneWay: 0,
    crossingLabel: null,
  };
}

function resolveTollCorridorLabel(
  origin: TripOrigin,
  dest: TripOrigin
): string | null {
  if (origin.island_group === "jawa" && dest.island_group === "jawa") {
    return "Tol Trans Jawa";
  }
  if (origin.island_group === "sumatera" && dest.island_group === "sumatera") {
    return "Tol Trans Sumatera";
  }
  const pair = [origin.island_group, dest.island_group].sort().join(":");
  if (pair === "jawa:sumatera") return "Tol Trans Jawa & Sumatera";
  if (pair === "bali:jawa") return "Tol Trans Jawa–Probowangi";
  return null;
}

export function evaluateTransportOptions(params: {
  origin: TripOrigin;
  destination: TripOrigin;
  pax: number;
  fuelType?: FuelTypeKey;
  efficiencyKmPerLiter?: number;
}): {
  distance_km: number;
  options: TransportOptionComparison[];
  recommendedMode: TransportMode;
} {
  const { origin, destination } = params;
  const pax = Math.max(1, Math.min(12, Math.round(params.pax)));
  const fuelType: FuelTypeKey = params.fuelType ?? "pertamax";
  const efficiencyKmPerLiter = params.efficiencyKmPerLiter ?? 12;

  const hasCoords =
    (origin.lat !== 0 || origin.lng !== 0) &&
    (destination.lat !== 0 || destination.lng !== 0);

  const straightKm = hasCoords
    ? haversineDistanceKm(origin.lat, origin.lng, destination.lat, destination.lng)
    : 450;

  const corridor = analyzeRouteCorridor(origin, destination);
  const roadOneWayKm = Math.max(10, Math.round(straightKm * ROAD_WINDING_FACTOR));
  const crossing = estimateStraitCrossing(origin, destination);
  const transferUnits = Math.max(1, Math.ceil(pax / 3));

  // 1. Pesawat (Tiket + Bagasi PP + Transfer Bandara ↔ Kota PP)
  const sameAirport =
    Boolean(origin.nearest_airport_iata) &&
    origin.nearest_airport_iata === destination.nearest_airport_iata;
  const pesawatAvailable =
    Boolean(origin.nearest_airport_iata && destination.nearest_airport_iata) &&
    !sameAirport &&
    (straightKm > 280 || !corridor.sameIsland);

  const pesawatDurationMin = pesawatAvailable
    ? Math.max(55, Math.round((straightKm / 720) * 60) + 40)
    : 0;
  const pesawatBaseTicketPpPerPax = pesawatAvailable
    ? roundToFiveThousand(
        Math.max(
          980000,
          (TRANSPORT_RATE_CONFIG.pesawat.baseFareIdr +
            straightKm * TRANSPORT_RATE_CONFIG.pesawat.ratePerKmIdr) *
            2
        )
      )
    : 0;
  const pesawatBaseTotal = pesawatBaseTicketPpPerPax * pax;
  const pesawatTransferTotal = pesawatAvailable
    ? roundToFiveThousand(
        transferUnits * (straightKm > 1200 ? 220000 : 180000)
      )
    : 0;
  const pesawatTotalGroupPp = pesawatBaseTotal + pesawatTransferTotal;
  const pesawatPerPaxPp = pesawatAvailable
    ? Math.round(pesawatTotalGroupPp / pax)
    : 0;
  const pesawatLink = buildOfficialTransportLink(
    "pesawat",
    origin.name,
    destination.name,
    origin.nearest_airport_iata,
    destination.nearest_airport_iata
  );

  // 2. Kereta (KAI) + Transfer Stasiun ↔ Hotel PP
  const kaiAvailable = isDirectKaiCorridor(origin, destination, straightKm);
  const kaiTrackKm = Math.round(straightKm * 1.18);
  const kaiDurationMin = kaiAvailable
    ? Math.max(50, Math.round((kaiTrackKm / 76) * 60))
    : 0;
  const kaiBasePerPaxPp = kaiAvailable
    ? roundToFiveThousand(
        Math.max(
          130000,
          (TRANSPORT_RATE_CONFIG.kai.baseFareIdr +
            straightKm * TRANSPORT_RATE_CONFIG.kai.ratePerKmIdr) *
            2
        )
      )
    : 0;
  const kaiBaseTotal = kaiBasePerPaxPp * pax;
  const kaiTransferTotal = kaiAvailable
    ? roundToFiveThousand(transferUnits * 80000)
    : 0;
  const kaiTotalGroupPp = kaiBaseTotal + kaiTransferTotal;
  const kaiPerPaxPp = kaiAvailable ? Math.round(kaiTotalGroupPp / pax) : 0;
  const kaiLink = buildOfficialTransportLink(
    "kai",
    origin.name,
    destination.name,
    origin.nearest_airport_iata,
    destination.nearest_airport_iata
  );

  // 3. Darat (Mobil/Motor BBM Regional + Estimasi Tol + Penyeberangan Ferry)
  const daratAvailable = corridor.roadAllowed;
  const vehiclesNeeded = Math.max(1, Math.ceil(pax / 5));
  const tollLabel = resolveTollCorridorLabel(origin, destination);
  const tollEligible = Boolean(tollLabel) && straightKm >= 45;
  const tollOneWayPerVehicle = tollEligible
    ? roundToFiveThousand(Math.min(roadOneWayKm * 920, 880000))
    : 0;
  const fuelOneVehiclePp = calculateFuelCost({
    distanceKm: roadOneWayKm * 2,
    efficiencyKmPerLiter,
    fuelRegion: origin.fuel_region_key,
    destFuelRegion: destination.fuel_region_key,
    fuelType,
    tollCostIdr: tollOneWayPerVehicle * 2,
  });
  const daratFuelTotal = daratAvailable
    ? roundToThousand(vehiclesNeeded * fuelOneVehiclePp.fuelCostIdr)
    : 0;
  const daratTollTotal = daratAvailable
    ? roundToThousand(vehiclesNeeded * fuelOneVehiclePp.tollCostIdr)
    : 0;
  const daratFerryTotal = daratAvailable
    ? roundToThousand(vehiclesNeeded * crossing.ferryCostPerVehiclePp)
    : 0;
  const daratTotalGroupPp = daratFuelTotal + daratTollTotal + daratFerryTotal;
  const daratPerPaxPp = daratAvailable
    ? Math.round(daratTotalGroupPp / pax)
    : 0;
  const daratDurationMin = daratAvailable
    ? Math.max(
        30,
        Math.round((roadOneWayKm / 62) * 60) + crossing.ferryDurationMinOneWay
      )
    : 0;
  const daratLink = buildOfficialTransportLink(
    "darat",
    origin.name,
    destination.name
  );

  // 4. Bus / Shuttle AKAP
  const busAvailable =
    corridor.roadAllowed && straightKm >= 40 && straightKm <= 1650;
  const busDurationMin = busAvailable
    ? Math.max(
        60,
        Math.round((roadOneWayKm / 54) * 60) +
          crossing.ferryDurationMinOneWay +
          25
      )
    : 0;
  const busPerPaxPp = busAvailable
    ? roundToFiveThousand(
        Math.max(
          110000,
          (TRANSPORT_RATE_CONFIG.bus.baseFareIdr +
            straightKm * TRANSPORT_RATE_CONFIG.bus.ratePerKmIdr) *
            2 +
            (crossing.crossingLabel ? 70000 : 0)
        )
      )
    : 0;
  const busTotalGroupPp = busPerPaxPp * pax;
  const busLink = buildOfficialTransportLink(
    "bus",
    origin.name,
    destination.name
  );

  // 5. Kapal / PELNI / Fast Boat
  const kapalAvailable = !corridor.sameIsland;
  const isShortSeaCrossing = straightKm < 260;
  const kapalDurationMin = kapalAvailable
    ? isShortSeaCrossing
      ? Math.max(75, Math.round((straightKm / 42) * 60) + 35)
      : Math.max(360, Math.round((straightKm / 34) * 60))
    : 0;
  const kapalPerPaxPp = kapalAvailable
    ? roundToFiveThousand(
        isShortSeaCrossing
          ? Math.max(180000, (120000 + straightKm * 1150) * 2)
          : Math.max(420000, (190000 + straightKm * 370) * 2)
      )
    : 0;
  const kapalTotalGroupPp = kapalPerPaxPp * pax;
  const kapalLink = buildOfficialTransportLink(
    "kapal",
    origin.name,
    destination.name
  );

  // Pick single most realistic recommended mode
  let recommendedMode: TransportMode = "darat";
  if (straightKm < 25 && daratAvailable) {
    recommendedMode = "darat";
  } else if (corridor.sameIsland) {
    if (kaiAvailable && straightKm >= 95 && straightKm <= 900) {
      recommendedMode = "kai";
    } else if (pesawatAvailable && straightKm > 550) {
      recommendedMode = "pesawat";
    } else if (daratAvailable) {
      recommendedMode = "darat";
    } else if (busAvailable) {
      recommendedMode = "bus";
    }
  } else {
    if (pesawatAvailable && (straightKm > 280 || !corridor.roadAllowed)) {
      recommendedMode = "pesawat";
    } else if (daratAvailable && straightKm <= 280) {
      recommendedMode = "darat";
    } else if (pesawatAvailable) {
      recommendedMode = "pesawat";
    } else if (kapalAvailable) {
      recommendedMode = "kapal";
    }
  }

  const daratNoteParts = [
    `${vehiclesNeeded} mobil (${roadOneWayKm} km/arah): BBM ${formatCompactRp(daratFuelTotal)}`,
    ...(daratTollTotal > 0
      ? [`${tollLabel ?? "Tol"} ${formatCompactRp(daratTollTotal)}`]
      : []),
    ...(daratFerryTotal > 0
      ? [`${crossing.crossingLabel ?? "Ferry"} ${formatCompactRp(daratFerryTotal)}`]
      : []),
  ];

  const options: TransportOptionComparison[] = [
    {
      mode: "pesawat",
      label: "Pesawat",
      duration_minutes: pesawatDurationMin,
      price_per_pax_pp: pesawatPerPaxPp,
      total_group_pp: pesawatTotalGroupPp,
      note: pesawatAvailable
        ? `${origin.nearest_airport_iata}–${destination.nearest_airport_iata} PP (${formatCompactRp(pesawatBaseTotal)}) + transfer bandara/Damri (${formatCompactRp(pesawatTransferTotal)})`
        : straightKm <= 280 && corridor.sameIsland
        ? "Jarak relatif dekat dalam satu pulau; darat atau kereta lebih efisien."
        : "Bandara komersial terdekat belum terhubung langsung untuk rute ini.",
      available: pesawatAvailable,
      recommended: recommendedMode === "pesawat" && pesawatAvailable,
      officialLabel: pesawatLink.officialLabel,
      officialUrl: pesawatLink.officialUrl,
      sub_breakdown: {
        base_fare_total_idr: pesawatBaseTotal,
        fuel_total_idr: 0,
        toll_total_idr: 0,
        ferry_total_idr: 0,
        transfer_total_idr: pesawatTransferTotal,
        transfer_label: pesawatAvailable ? "Transfer Bandara ↔ Kota PP (Damri/Ojol/Taksi)" : null,
        toll_label: null,
        crossing_label: null,
        vehicles_needed: 0,
        road_one_way_km: 0,
        liters_needed: 0,
      },
    },
    {
      mode: "kai",
      label: "Kereta Api (KAI)",
      duration_minutes: kaiDurationMin,
      price_per_pax_pp: kaiPerPaxPp,
      total_group_pp: kaiTotalGroupPp,
      note: kaiAvailable
        ? `Stasiun ${origin.nearest_station_name} ↔ ${destination.nearest_station_name} (${formatCompactRp(kaiBaseTotal)}) + ojol/feeder stasiun (${formatCompactRp(kaiTransferTotal)})`
        : "Jalur kereta api langsung KAI belum tersedia di koridor rute ini.",
      available: kaiAvailable,
      recommended: recommendedMode === "kai" && kaiAvailable,
      officialLabel: kaiLink.officialLabel,
      officialUrl: kaiLink.officialUrl,
      sub_breakdown: {
        base_fare_total_idr: kaiBaseTotal,
        fuel_total_idr: 0,
        toll_total_idr: 0,
        ferry_total_idr: 0,
        transfer_total_idr: kaiTransferTotal,
        transfer_label: kaiAvailable ? "Transfer Stasiun ↔ Penginapan PP (Ojol/Taksi)" : null,
        toll_label: null,
        crossing_label: null,
        vehicles_needed: 0,
        road_one_way_km: 0,
        liters_needed: 0,
      },
    },
    {
      mode: "darat",
      label: "Road Trip / Mobil",
      duration_minutes: daratDurationMin,
      price_per_pax_pp: daratPerPaxPp,
      total_group_pp: daratTotalGroupPp,
      note: daratAvailable
        ? `${daratNoteParts.join(" + ")} · patungan ${pax} org`
        : "Tidak tersambung jalur darat atau feri langsung lintas pulau ini.",
      available: daratAvailable,
      recommended: recommendedMode === "darat" && daratAvailable,
      officialLabel: daratLink.officialLabel,
      officialUrl: daratLink.officialUrl,
      sub_breakdown: {
        base_fare_total_idr: 0,
        fuel_total_idr: daratFuelTotal,
        toll_total_idr: daratTollTotal,
        ferry_total_idr: daratFerryTotal,
        transfer_total_idr: 0,
        transfer_label: null,
        toll_label: daratTollTotal > 0 ? tollLabel : null,
        crossing_label: crossing.crossingLabel,
        vehicles_needed: daratAvailable ? vehiclesNeeded : 0,
        road_one_way_km: daratAvailable ? roadOneWayKm : 0,
        liters_needed: daratAvailable
          ? Math.round(vehiclesNeeded * fuelOneVehiclePp.litersNeeded * 10) / 10
          : 0,
      },
    },
    {
      mode: "bus",
      label: "Bus / Shuttle AKAP",
      duration_minutes: busDurationMin,
      price_per_pax_pp: busPerPaxPp,
      total_group_pp: busTotalGroupPp,
      note: busAvailable
        ? `Opsi ekonomis darat ${roadOneWayKm} km${
            crossing.crossingLabel ? ` via ${crossing.crossingLabel}` : ""
          }`
        : !corridor.roadAllowed
        ? "Rute lintas pulau tanpa koneksi bus langsung."
        : "Jarak rute terlalu dekat/jauh untuk layanan bus AKAP reguler.",
      available: busAvailable,
      recommended: recommendedMode === "bus" && busAvailable,
      officialLabel: busLink.officialLabel,
      officialUrl: busLink.officialUrl,
      sub_breakdown: {
        base_fare_total_idr: busTotalGroupPp,
        fuel_total_idr: 0,
        toll_total_idr: 0,
        ferry_total_idr: 0,
        transfer_total_idr: 0,
        transfer_label: null,
        toll_label: null,
        crossing_label: crossing.crossingLabel,
        vehicles_needed: 0,
        road_one_way_km: busAvailable ? roadOneWayKm : 0,
        liters_needed: 0,
      },
    },
    {
      mode: "kapal",
      label: isShortSeaCrossing ? "Kapal Cepat / Feri" : "Kapal Laut (PELNI)",
      duration_minutes: kapalDurationMin,
      price_per_pax_pp: kapalPerPaxPp,
      total_group_pp: kapalTotalGroupPp,
      note: kapalAvailable
        ? isShortSeaCrossing
          ? "Penyeberangan fast boat / feri penumpang antarpulau."
          : "Opsi hemat pelayaran antarpulau PELNI (durasi lebih panjang)."
        : "Berada di pulau yang sama; jalur darat atau kereta lebih relevan.",
      available: kapalAvailable,
      recommended: recommendedMode === "kapal" && kapalAvailable,
      officialLabel: kapalLink.officialLabel,
      officialUrl: kapalLink.officialUrl,
      sub_breakdown: {
        base_fare_total_idr: kapalTotalGroupPp,
        fuel_total_idr: 0,
        toll_total_idr: 0,
        ferry_total_idr: 0,
        transfer_total_idr: 0,
        transfer_label: null,
        toll_label: null,
        crossing_label: null,
        vehicles_needed: 0,
        road_one_way_km: 0,
        liters_needed: 0,
      },
    },
  ];

  // Guarantee exactly one available option is marked recommended
  if (!options.some((opt) => opt.available && opt.recommended)) {
    const firstAvailable = options.find((opt) => opt.available);
    if (firstAvailable) {
      firstAvailable.recommended = true;
      recommendedMode = firstAvailable.mode;
    }
  }

  return {
    distance_km: straightKm,
    options,
    recommendedMode,
  };
}

function resolveHotelNightlyRate(
  stayStyle: StayStyle,
  dest: TripOrigin,
  curated: CuratedDestination | null
): number {
  if (curated) {
    return curated.hotel_per_night_idr[stayStyle];
  }
  const tier = COST_TIERS[resolveCostTierForDestination(dest, null)];
  const [minRate, maxRate] = tier.nightly[stayStyle];
  return roundToThousand((minRate + maxRate) / 2);
}

function resolveMealDailyRate(
  stayStyle: StayStyle,
  dest: TripOrigin,
  curated: CuratedDestination | null
): number {
  if (curated) {
    return curated.meal_per_day_idr[stayStyle];
  }
  const tier = COST_TIERS[resolveCostTierForDestination(dest, null)];
  const [minMeal, maxMeal] = tier.mealDailyPerPax;
  const styleFactor: Record<StayStyle, number> = {
    backpacker: 0.78,
    budget: 1.0,
    mid: 1.35,
    resort: 2.0,
  };
  return roundToThousand(((minMeal + maxMeal) / 2) * styleFactor[stayStyle]);
}

function resolveLocalTransportDailyGroupCost(
  pax: number,
  dest: TripOrigin,
  curated: CuratedDestination | null
): { dailyGroupIdr: number; unitLabel: string } {
  const baseDaily =
    curated?.local_transport_per_day_idr ??
    COST_TIERS[resolveCostTierForDestination(dest, null)].localTransportDaily;

  if (pax <= 2) {
    return {
      dailyGroupIdr: baseDaily,
      unitLabel: "1 unit (motor/ojol/perahu share)",
    };
  }
  if (pax <= 5) {
    return {
      dailyGroupIdr: roundToThousand(baseDaily * 1.75),
      unitLabel: "1 mobil / 2 motor lokal",
    };
  }
  if (pax <= 9) {
    return {
      dailyGroupIdr: roundToThousand(baseDaily * 2.75),
      unitLabel: "2 mobil / minibus lokal",
    };
  }
  return {
    dailyGroupIdr: roundToThousand(baseDaily * 3.6),
    unitLabel: "HiAce / 2–3 kendaraan lokal",
  };
}

interface NormalizedSpotCost {
  dayNumber: number;
  title: string;
  spotCategory: SpotCostBreakdown["spotCategory"] | "other";
  ticketIdr: number;
  activityAddonIdr: number;
  avgSpendIdr: number;
  parkingIdr: number;
}

function normalizeActiveCostEntries(
  input: DetailedBudgetInput,
  curated: CuratedDestination | null,
  days: number
): NormalizedSpotCost[] {
  const spotByTitle = new Map<string, CuratedSpot>();
  if (curated) {
    for (const s of curated.spots) {
      spotByTitle.set(s.name.trim().toLowerCase(), s);
    }
  }

  const out: NormalizedSpotCost[] = [];

  if (input.activeSpots && input.activeSpots.length > 0) {
    input.activeSpots.forEach((spot, idx) => {
      const matched = spot.name
        ? spotByTitle.get(spot.name.trim().toLowerCase())
        : undefined;
      const cat = spot.category ?? matched?.category ?? "wisata";
      const dayNumber = Math.min(
        days,
        Math.max(1, spot.dayNumber ?? ((idx % days) + 1))
      );
      const rawTicket = Math.max(0, Math.round(spot.ticket_idr ?? 0));
      const avgSpend = Math.max(
        0,
        Math.round(spot.avg_spend_idr ?? matched?.avg_spend_idr ?? 0)
      );
      const parking = Math.max(
        0,
        Math.round(spot.parking_idr ?? matched?.parking_idr ?? 0)
      );
      const activityAddon = Math.max(
        0,
        Math.round(spot.activity_addon_idr ?? matched?.activity_addon_idr ?? 0)
      );

      out.push({
        dayNumber,
        title: spot.name ?? matched?.name ?? "Aktivitas Wisata",
        spotCategory: cat,
        ticketIdr:
          cat === "kuliner" || cat === "oleh_oleh"
            ? avgSpend === 0
              ? 0
              : rawTicket
            : rawTicket,
        activityAddonIdr: activityAddon,
        avgSpendIdr:
          (cat === "kuliner" || cat === "oleh_oleh") && avgSpend === 0
            ? rawTicket
            : avgSpend,
        parkingIdr: parking,
      });
    });
    return out;
  }

  if (input.items && input.items.length > 0) {
    for (const item of input.items) {
      if (item.category === "transport" || item.category === "hotel") continue;

      const dayNumber = Math.min(
        days,
        Math.max(1, Math.round(item.dayNumber ?? 1))
      );
      const matched = item.title
        ? spotByTitle.get(item.title.trim().toLowerCase())
        : undefined;
      const cb = item.costBreakdown;

      if (cb) {
        out.push({
          dayNumber,
          title: item.title ?? "Agenda",
          spotCategory:
            cb.spotCategory ??
            matched?.category ??
            (item.category === "kuliner"
              ? "kuliner"
              : item.category === "bebas"
              ? "oleh_oleh"
              : "wisata"),
          ticketIdr: Math.max(0, Math.round(cb.ticketIdr)),
          activityAddonIdr: Math.max(0, Math.round(cb.activityAddonIdr)),
          avgSpendIdr: Math.max(0, Math.round(cb.avgSpendIdr)),
          parkingIdr: Math.max(0, Math.round(cb.parkingIdr)),
        });
      } else if (matched) {
        out.push({
          dayNumber,
          title: matched.name,
          spotCategory: matched.category,
          ticketIdr: matched.ticket_idr,
          activityAddonIdr: matched.activity_addon_idr,
          avgSpendIdr: matched.avg_spend_idr,
          parkingIdr: matched.parking_idr,
        });
      } else {
        const est = Math.max(0, Math.round(item.estimateIdr ?? 0));
        if (item.category === "kuliner") {
          out.push({
            dayNumber,
            title: item.title ?? "Kuliner",
            spotCategory: "kuliner",
            ticketIdr: 0,
            activityAddonIdr: 0,
            avgSpendIdr: est,
            parkingIdr: est > 0 ? 5000 : 0,
          });
        } else if (item.category === "bebas") {
          out.push({
            dayNumber,
            title: item.title ?? "Belanja / Bebas",
            spotCategory: "oleh_oleh",
            ticketIdr: 0,
            activityAddonIdr: 0,
            avgSpendIdr: est,
            parkingIdr: est > 0 ? 5000 : 0,
          });
        } else {
          out.push({
            dayNumber,
            title: item.title ?? "Wisata",
            spotCategory: "wisata",
            ticketIdr: est,
            activityAddonIdr: 0,
            avgSpendIdr: 0,
            parkingIdr: est > 0 ? 5000 : 0,
          });
        }
      }
    }
  }

  return out;
}

function computeBudgetCore(
  input: DetailedBudgetInput,
  includeTiers: boolean
): DetailedTripBudget {
  const days = Math.max(1, Math.min(7, Math.round(input.days)));
  const nights = Math.max(days - 1, 0);
  const pax = Math.max(1, Math.min(12, Math.round(input.pax)));
  const rooms = Math.ceil(pax / 2);
  const season: SeasonType = input.season ?? "weekday";
  const seasonMultiplier = SEASON_MULTIPLIERS[season].multiplier;

  const { originLike: destination, curated } = destinationToTripOrigin(
    input.destination
  );

  const transportEval = evaluateTransportOptions({
    origin: input.origin,
    destination,
    pax,
    fuelType: input.fuelType,
    efficiencyKmPerLiter: input.efficiencyKmPerLiter,
  });

  const requestedOption = input.transportMode
    ? transportEval.options.find(
        (opt) => opt.mode === input.transportMode && opt.available
      )
    : undefined;

  const selectedOption =
    requestedOption ??
    transportEval.options.find((opt) => opt.recommended && opt.available) ??
    transportEval.options.find((opt) => opt.available) ??
    transportEval.options[0];

  // 1. Transport PP (with sub-breakdown: base fare / BBM / Tol / Ferry / Airport-Station Transfer)
  const transportTotalIdr = Math.round(selectedOption.total_group_pp);
  const transportPerPaxIdr = Math.round(transportTotalIdr / pax);
  const tSub = selectedOption.sub_breakdown;

  const transportSubItems: BudgetSubLine[] = [];
  if (selectedOption.mode === "darat") {
    if (tSub.fuel_total_idr > 0) {
      transportSubItems.push({
        label: `BBM Regional (${tSub.liters_needed} L, ${tSub.vehicles_needed} mobil)`,
        total_idr: tSub.fuel_total_idr,
        per_pax_idr: Math.round(tSub.fuel_total_idr / pax),
      });
    }
    if (tSub.toll_total_idr > 0) {
      transportSubItems.push({
        label: `${tSub.toll_label ?? "Estimasi Tarif Tol"} PP`,
        total_idr: tSub.toll_total_idr,
        per_pax_idr: Math.round(tSub.toll_total_idr / pax),
      });
    }
    if (tSub.ferry_total_idr > 0) {
      transportSubItems.push({
        label: `Penyeberangan ${tSub.crossing_label ?? "Ferry"} PP`,
        total_idr: tSub.ferry_total_idr,
        per_pax_idr: Math.round(tSub.ferry_total_idr / pax),
      });
    }
  } else {
    if (tSub.base_fare_total_idr > 0) {
      transportSubItems.push({
        label: `Tiket ${selectedOption.label} PP (${pax} org)`,
        total_idr: tSub.base_fare_total_idr,
        per_pax_idr: Math.round(tSub.base_fare_total_idr / pax),
      });
    }
    if (tSub.transfer_total_idr > 0) {
      transportSubItems.push({
        label: tSub.transfer_label ?? "Transfer Bandara/Stasiun PP",
        total_idr: tSub.transfer_total_idr,
        per_pax_idr: Math.round(tSub.transfer_total_idr / pax),
      });
    }
  }

  // 2. Accommodation (1-day trip = Rp0)
  const stayStyleLabel = STAY_STYLE_LABELS[input.stayStyle];
  const baseHotelNightly = resolveHotelNightlyRate(
    input.stayStyle,
    destination,
    curated
  );
  const adjustedHotelNightly = roundToThousand(
    baseHotelNightly * seasonMultiplier
  );
  const accommodationTotalIdr =
    nights === 0 ? 0 : rooms * nights * adjustedHotelNightly;
  const accommodationPerPaxIdr = Math.round(accommodationTotalIdr / pax);

  // 3-6. Per-day aggregation from normalized itinerary spots (prevents double counting!)
  const normalizedSpots = normalizeActiveCostEntries(input, curated, days);
  const mealDailyBasePerPax = resolveMealDailyRate(
    input.stayStyle,
    destination,
    curated
  );
  const localConfig = resolveLocalTransportDailyGroupCost(
    pax,
    destination,
    curated
  );
  const vehiclesLocal = Math.max(1, Math.ceil(pax / 5));

  let ticketOnlyTotalIdr = 0;
  let activityAddonTotalIdr = 0;
  let mealsBaseTotalIdr = 0;
  let cafeHangoutTotalIdr = 0;
  let localRideTotalIdr = 0;
  let parkingTotalIdr = 0;
  let souvenirSpotTotalIdr = 0;
  let activityAddonSpotCount = 0;
  let cafeCulinarySpotCount = 0;
  let souvenirSpotCount = 0;

  const dailyBuckets: Omit<DailyBudgetBreakdown, "buffer_idr" | "total_group_idr" | "per_pax_idr">[] = [];

  for (let day = 1; day <= days; day += 1) {
    const daySpots = normalizedSpots.filter((s) => s.dayNumber === day);

    let dayTickets = 0;
    let dayAddons = 0;
    let dayCulinarySpotsSpendPerPax = 0;
    let dayNonCulinarySpendPerPax = 0;
    let dayCulinaryCount = 0;
    let daySouvenirPerPax = 0;
    let dayParking = 0;

    for (const s of daySpots) {
      dayTickets += s.ticketIdr;
      dayAddons += s.activityAddonIdr;
      if (s.activityAddonIdr > 0) activityAddonSpotCount += 1;

      // Parking scales by number of vehicles/scooters needed for the group
      const spotParkingGroup =
        s.parkingIdr > 0
          ? s.parkingIdr * (pax <= 2 ? 1 : vehiclesLocal)
          : 0;
      dayParking += spotParkingGroup;

      if (s.spotCategory === "oleh_oleh") {
        daySouvenirPerPax += s.avgSpendIdr;
        if (s.avgSpendIdr > 0) souvenirSpotCount += 1;
      } else if (s.spotCategory === "kuliner") {
        dayCulinarySpotsSpendPerPax += s.avgSpendIdr;
        if (s.avgSpendIdr > 0) {
          dayCulinaryCount += 1;
          cafeCulinarySpotCount += 1;
        }
      } else if (s.avgSpendIdr > 0) {
        dayNonCulinarySpendPerPax += s.avgSpendIdr;
        cafeCulinarySpotCount += 1;
      }
    }

    // Anti-double-counting: each culinary spot replaces 35% of base daily meals (max 70%)
    const mealReplacementRatio = Math.min(0.7, dayCulinaryCount * 0.35);
    const remainingBaseMealPerPax = roundToThousand(
      mealDailyBasePerPax * (1 - mealReplacementRatio)
    );
    const dayCafeSpendPerPax =
      dayCulinarySpotsSpendPerPax + dayNonCulinarySpendPerPax;

    const dayMealsBaseGroup = remainingBaseMealPerPax * pax;
    const dayCafeGroup = dayCafeSpendPerPax * pax;
    const dayMealsAndHangoutGroup = dayMealsBaseGroup + dayCafeGroup;

    const dayTicketsGroup = dayTickets * pax;
    const dayAddonsGroup = dayAddons * pax;
    const daySouvenirGroup = daySouvenirPerPax * pax;
    const dayLocalRideGroup = localConfig.dailyGroupIdr;

    const dayTransportShare =
      days === 1
        ? transportTotalIdr
        : day === 1
        ? Math.round(transportTotalIdr / 2)
        : day === days
        ? transportTotalIdr - Math.round(transportTotalIdr / 2)
        : 0;

    const dayAccommodation =
      day <= nights ? rooms * adjustedHotelNightly : 0;

    ticketOnlyTotalIdr += dayTicketsGroup;
    activityAddonTotalIdr += dayAddonsGroup;
    mealsBaseTotalIdr += dayMealsBaseGroup;
    cafeHangoutTotalIdr += dayCafeGroup;
    localRideTotalIdr += dayLocalRideGroup;
    parkingTotalIdr += dayParking;
    souvenirSpotTotalIdr += daySouvenirGroup;

    dailyBuckets.push({
      dayNumber: day,
      label: `Hari ${day}`,
      spotCount: daySpots.length,
      spotNames: daySpots.slice(0, 4).map((s) => s.title),
      transport_pp_idr: dayTransportShare,
      accommodation_idr: dayAccommodation,
      tickets_activity_idr: dayTicketsGroup + dayAddonsGroup,
      meals_hangout_idr: dayMealsAndHangoutGroup,
      local_transport_parking_idr: dayLocalRideGroup + dayParking,
      souvenir_idr: daySouvenirGroup,
    });
  }

  const ticketsTotalIdr = ticketOnlyTotalIdr + activityAddonTotalIdr;
  const ticketsPerPaxIdr = Math.round(ticketsTotalIdr / pax);

  const mealsTotalIdr = mealsBaseTotalIdr + cafeHangoutTotalIdr;
  const mealsPerPaxIdr = Math.round(mealsTotalIdr / pax);

  const localTransportTotalIdr = localRideTotalIdr + parkingTotalIdr;
  const localTransportPerPaxIdr = Math.round(localTransportTotalIdr / pax);

  // Subtotal before emergency buffer (includes explicit souvenir spots)
  const coreBeforeBuffer =
    transportTotalIdr +
    accommodationTotalIdr +
    ticketsTotalIdr +
    mealsTotalIdr +
    localTransportTotalIdr +
    souvenirSpotTotalIdr;

  const emergencyBufferTotalIdr = Math.round(coreBeforeBuffer * 0.1);
  const bufferWithSouvenirTotalIdr = souvenirSpotTotalIdr + emergencyBufferTotalIdr;
  const bufferPerPaxIdr = Math.round(bufferWithSouvenirTotalIdr / pax);

  const subtotalGroupIdr = coreBeforeBuffer;
  const totalGroupIdr = coreBeforeBuffer + emergencyBufferTotalIdr;
  const perPaxIdr = Math.round(totalGroupIdr / pax);

  // Build mathematically consistent dailyBreakdown whose sum equals totalGroupIdr
  let runningBuffer = 0;
  const dailyBreakdown: DailyBudgetBreakdown[] = dailyBuckets.map((b, idx) => {
    const dayCore =
      b.transport_pp_idr +
      b.accommodation_idr +
      b.tickets_activity_idr +
      b.meals_hangout_idr +
      b.local_transport_parking_idr +
      b.souvenir_idr;
    const isLast = idx === dailyBuckets.length - 1;
    const dayBuffer = isLast
      ? Math.max(0, emergencyBufferTotalIdr - runningBuffer)
      : Math.round(dayCore * 0.1);
    runningBuffer += dayBuffer;
    const dayTotal = dayCore + dayBuffer;
    return {
      ...b,
      buffer_idr: dayBuffer,
      total_group_idr: dayTotal,
      per_pax_idr: Math.round(dayTotal / pax),
    };
  });

  const breakdown: DetailedTripBudgetBreakdown = {
    transport_pp: {
      key: "transport_pp",
      label: `Transport PP (${selectedOption.label})`,
      total_idr: transportTotalIdr,
      per_pax_idr: transportPerPaxIdr,
      detail: selectedOption.note,
      subItems: transportSubItems,
    },
    accommodation: {
      key: "accommodation",
      label: "Penginapan",
      total_idr: accommodationTotalIdr,
      per_pax_idr: accommodationPerPaxIdr,
      detail:
        nights === 0
          ? "Trip 1 hari tanpa menginap (Rp0)"
          : `${rooms} kamar × ${nights} malam · ${stayStyleLabel}`,
    },
    tickets: {
      key: "tickets",
      label: "Tiket Masuk & Aktivitas Khusus",
      total_idr: ticketsTotalIdr,
      per_pax_idr: ticketsPerPaxIdr,
      detail:
        normalizedSpots.length > 0
          ? `${normalizedSpots.length} agenda aktif × ${pax} org${
              activityAddonSpotCount > 0
                ? ` (termasuk ${activityAddonSpotCount} aktivitas khusus: Jeep/fastboat/snorkel)`
                : ""
            }`
          : "Belum ada tiket spot berbayar di itinerary",
      subItems: [
        {
          label: "Tiket Masuk Destinasi",
          total_idr: ticketOnlyTotalIdr,
          per_pax_idr: Math.round(ticketOnlyTotalIdr / pax),
        },
        ...(activityAddonTotalIdr > 0
          ? [
              {
                label: "Aktivitas Khusus (Jeep / Fastboat / Snorkel / Tour)",
                total_idr: activityAddonTotalIdr,
                per_pax_idr: Math.round(activityAddonTotalIdr / pax),
              },
            ]
          : []),
      ],
    },
    meals: {
      key: "meals",
      label: "Makan Harian & Ngopi/Nongkrong",
      total_idr: mealsTotalIdr,
      per_pax_idr: mealsPerPaxIdr,
      detail: `${days} hari × ${pax} org · bebas hitung ganda${
        cafeCulinarySpotCount > 0
          ? ` (${cafeCulinarySpotCount} spot kuliner/kafe masuk jadwal)`
          : ""
      }`,
      subItems: [
        {
          label: "Makan Utama Harian (proporsional)",
          total_idr: mealsBaseTotalIdr,
          per_pax_idr: Math.round(mealsBaseTotalIdr / pax),
        },
        ...(cafeHangoutTotalIdr > 0
          ? [
              {
                label: "Ngopi Skena / Kafe / Kuliner Viral di Jadwal",
                total_idr: cafeHangoutTotalIdr,
                per_pax_idr: Math.round(cafeHangoutTotalIdr / pax),
              },
            ]
          : []),
      ],
    },
    local_transport: {
      key: "local_transport",
      label: "Transport Lokal & Parkir",
      total_idr: localTransportTotalIdr,
      per_pax_idr: localTransportPerPaxIdr,
      detail: `${localConfig.unitLabel} × ${days} hari di ${destination.name}${
        parkingTotalIdr > 0 ? " + retribusi parkir spot" : ""
      }`,
      subItems: [
        {
          label: `Mobilitas Lokal (${localConfig.unitLabel})`,
          total_idr: localRideTotalIdr,
          per_pax_idr: Math.round(localRideTotalIdr / pax),
        },
        ...(parkingTotalIdr > 0
          ? [
              {
                label: "Parkir & Retribusi Kunjungan",
                total_idr: parkingTotalIdr,
                per_pax_idr: Math.round(parkingTotalIdr / pax),
              },
            ]
          : []),
      ],
    },
    buffer: {
      key: "buffer",
      label: "Oleh-Oleh & Dana Darurat (10%)",
      total_idr: bufferWithSouvenirTotalIdr,
      per_pax_idr: bufferPerPaxIdr,
      detail:
        souvenirSpotCount > 0
          ? `Termasuk belanja di ${souvenirSpotCount} spot oleh-oleh/thrift + buffer darurat 10%`
          : "Cadangan 10% dari subtotal untuk tak terduga & buah tangan",
      subItems: [
        ...(souvenirSpotTotalIdr > 0
          ? [
              {
                label: "Belanja Oleh-Oleh / Thrift di Jadwal",
                total_idr: souvenirSpotTotalIdr,
                per_pax_idr: Math.round(souvenirSpotTotalIdr / pax),
              },
            ]
          : []),
        {
          label: "Dana Darurat (10% Subtotal)",
          total_idr: emergencyBufferTotalIdr,
          per_pax_idr: Math.round(emergencyBufferTotalIdr / pax),
        },
      ],
    },
  };

  const costDetails: DetailedBudgetCostDetails = {
    transportBaseIdr: tSub.base_fare_total_idr,
    fuelIdr: tSub.fuel_total_idr,
    tollIdr: tSub.toll_total_idr,
    ferryIdr: tSub.ferry_total_idr,
    terminalTransferIdr: tSub.transfer_total_idr,
    ticketOnlyIdr: ticketOnlyTotalIdr,
    activityAddonIdr: activityAddonTotalIdr,
    mealsBaseIdr: mealsBaseTotalIdr,
    cafeHangoutIdr: cafeHangoutTotalIdr,
    localRideIdr: localRideTotalIdr,
    parkingIdr: parkingTotalIdr,
    souvenirIdr: souvenirSpotTotalIdr,
    emergencyBufferIdr: emergencyBufferTotalIdr,
  };

  // 7. 3 Quick Comparison Scenarios (Hemat / Standar / Puas)
  let budgetTiers: BudgetTierScenario[] = [];
  if (includeTiers) {
    const availableOpts = transportEval.options.filter((o) => o.available);
    const cheapestOpt =
      [...availableOpts].sort((a, b) => a.total_group_pp - b.total_group_pp)[0] ??
      selectedOption;
    const comfortOpt =
      availableOpts.find((o) => o.mode === "pesawat") ??
      availableOpts.find((o) => o.mode === "kai") ??
      availableOpts.find((o) => o.mode === "darat") ??
      selectedOption;
    const standardOpt =
      availableOpts.find((o) => o.recommended) ?? selectedOption;

    const hematBudget = computeBudgetCore(
      { ...input, stayStyle: "backpacker", transportMode: cheapestOpt.mode },
      false
    );
    const standarBudget = computeBudgetCore(
      { ...input, stayStyle: "mid", transportMode: standardOpt.mode },
      false
    );
    const puasBudget = computeBudgetCore(
      { ...input, stayStyle: "resort", transportMode: comfortOpt.mode },
      false
    );

    budgetTiers = [
      {
        key: "hemat",
        label: "Hemat (Backpacker)",
        stayStyle: "backpacker",
        stayLabel: STAY_STYLE_LABELS.backpacker,
        transportMode: cheapestOpt.mode,
        transportLabel: cheapestOpt.label,
        total_group_idr: hematBudget.total_group_idr,
        per_pax_idr: hematBudget.per_pax_idr,
        highlight: `${STAY_STYLE_LABELS.backpacker} + ${cheapestOpt.label}`,
      },
      {
        key: "standar",
        label: "Standar (Nyaman)",
        stayStyle: "mid",
        stayLabel: STAY_STYLE_LABELS.mid,
        transportMode: standardOpt.mode,
        transportLabel: standardOpt.label,
        total_group_idr: standarBudget.total_group_idr,
        per_pax_idr: standarBudget.per_pax_idr,
        highlight: `${STAY_STYLE_LABELS.mid} + ${standardOpt.label}`,
      },
      {
        key: "puas",
        label: "Puas (Estetik / Resort)",
        stayStyle: "resort",
        stayLabel: STAY_STYLE_LABELS.resort,
        transportMode: comfortOpt.mode,
        transportLabel: comfortOpt.label,
        total_group_idr: puasBudget.total_group_idr,
        per_pax_idr: puasBudget.per_pax_idr,
        highlight: `${STAY_STYLE_LABELS.resort} + ${comfortOpt.label}`,
      },
    ];
  }

  return {
    origin: input.origin,
    destination,
    curatedDestinationSlug: curated?.slug ?? null,
    distance_km: transportEval.distance_km,
    days,
    nights,
    pax,
    rooms,
    stayStyle: input.stayStyle,
    stayStyleLabel,
    season,
    selectedMode: selectedOption.mode,
    recommendedMode: transportEval.recommendedMode,
    transportOptions: transportEval.options,
    breakdown,
    costDetails,
    budgetTiers,
    dailyBreakdown,
    subtotal_group_idr: subtotalGroupIdr,
    total_group_idr: totalGroupIdr,
    per_pax_idr: perPaxIdr,
  };
}

export function calculateDetailedTripBudget(
  input: DetailedBudgetInput
): DetailedTripBudget {
  return computeBudgetCore(input, true);
}

export function buildInitialExpensesFromBudget(
  budget: DetailedTripBudget,
  members: TripMember[],
  options?: {
    payerId?: string;
    createdAtIso?: string;
    idPrefix?: string;
  }
): TripExpense[] {
  const safeMembers =
    members.length > 0
      ? members
      : [{ id: "m-1", name: "Saya", role: "owner" as const }];

  const participantIds = safeMembers.map((m) => m.id);
  const payerId =
    options?.payerId && participantIds.includes(options.payerId)
      ? options.payerId
      : safeMembers[0].id;
  const createdAtIso = options?.createdAtIso ?? new Date().toISOString();
  const idPrefix = options?.idPrefix ?? "est-exp";

  const entries: {
    suffix: string;
    title: string;
    category: TripExpense["category"];
    amountIdr: number;
  }[] = [
    {
      suffix: "transport",
      title: `Estimasi ${budget.breakdown.transport_pp.label} (${budget.origin.name}–${budget.destination.name})`,
      category: "transport",
      amountIdr: budget.breakdown.transport_pp.total_idr,
    },
    {
      suffix: "hotel",
      title: `Estimasi Penginapan ${budget.destination.name} (${budget.nights} malam, ${budget.rooms} kamar · ${budget.stayStyleLabel})`,
      category: "hotel",
      amountIdr: budget.breakdown.accommodation.total_idr,
    },
    {
      suffix: "tickets",
      title: `Estimasi Tiket & Aktivitas Khusus ${budget.destination.name}`,
      category: "wisata",
      amountIdr: budget.breakdown.tickets.total_idr,
    },
    {
      suffix: "meals",
      title: `Estimasi Makan & Ngopi/Nongkrong (${budget.days} hari, ${budget.pax} org)`,
      category: "kuliner",
      amountIdr: budget.breakdown.meals.total_idr,
    },
    {
      suffix: "local-transport",
      title: `Estimasi Transport Lokal & Parkir ${budget.destination.name}`,
      category: "transport",
      amountIdr: budget.breakdown.local_transport.total_idr,
    },
    {
      suffix: "buffer",
      title: "Estimasi Oleh-Oleh & Dana Darurat (10%)",
      category: "umum",
      amountIdr: budget.breakdown.buffer.total_idr,
    },
  ];

  return entries
    .filter((entry) => entry.amountIdr > 0)
    .map((entry) => ({
      id: `${idPrefix}-${entry.suffix}`,
      title: entry.title,
      category: entry.category,
      payerId,
      amountIdr: Math.round(entry.amountIdr),
      splitMode: "equal" as const,
      participantIds,
      splits: computeEqualSplits(entry.amountIdr, participantIds),
      createdAtIso,
      isEstimateLocked: true,
    }));
}
