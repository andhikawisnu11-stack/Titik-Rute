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
  StayStyle,
  TransportMode,
  TripExpense,
  TripItem,
  TripMember,
  TripOrigin,
} from "./types/trip";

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
}

export interface DetailedTripBudgetBreakdown {
  transport_pp: BudgetLineItem;
  accommodation: BudgetLineItem;
  tickets: BudgetLineItem;
  meals: BudgetLineItem;
  local_transport: BudgetLineItem;
  buffer: BudgetLineItem;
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
  season: SeasonType;
  selectedMode: TransportMode;
  recommendedMode: TransportMode;
  transportOptions: TransportOptionComparison[];
  breakdown: DetailedTripBudgetBreakdown;
  subtotal_group_idr: number;
  total_group_idr: number;
  per_pax_idr: number;
}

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
  activeSpots?: Pick<CuratedSpot, "ticket_idr">[];
  items?: Pick<TripItem, "category" | "estimateIdr">[];
}

function roundToThousand(value: number): number {
  return Math.max(0, Math.round(value / 1000) * 1000);
}

function roundToFiveThousand(value: number): number {
  return Math.max(0, Math.round(value / 5000) * 5000);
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

  // 1. Pesawat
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
  const pesawatTransferAndBagasi = straightKm > 1500 ? 220000 : 140000;
  const pesawatPerPaxPp = pesawatAvailable
    ? roundToFiveThousand(
        Math.max(
          1050000,
          (TRANSPORT_RATE_CONFIG.pesawat.baseFareIdr +
            straightKm * TRANSPORT_RATE_CONFIG.pesawat.ratePerKmIdr) *
            2 +
            pesawatTransferAndBagasi
        )
      )
    : 0;
  const pesawatLink = buildOfficialTransportLink(
    "pesawat",
    origin.name,
    destination.name,
    origin.nearest_airport_iata,
    destination.nearest_airport_iata
  );

  // 2. Kereta (KAI)
  const kaiAvailable = isDirectKaiCorridor(origin, destination, straightKm);
  const kaiTrackKm = Math.round(straightKm * 1.18);
  const kaiDurationMin = kaiAvailable
    ? Math.max(50, Math.round((kaiTrackKm / 76) * 60))
    : 0;
  const kaiPerPaxPp = kaiAvailable
    ? roundToFiveThousand(
        Math.max(
          140000,
          (TRANSPORT_RATE_CONFIG.kai.baseFareIdr +
            straightKm * TRANSPORT_RATE_CONFIG.kai.ratePerKmIdr) *
            2
        )
      )
    : 0;
  const kaiLink = buildOfficialTransportLink(
    "kai",
    origin.name,
    destination.name,
    origin.nearest_airport_iata,
    destination.nearest_airport_iata
  );

  // 3. Darat (Mobil/Motor BBM + Tol/Ferry)
  const daratAvailable = corridor.roadAllowed;
  const vehiclesNeeded = Math.max(1, Math.ceil(pax / 5));
  const tollEligible =
    (origin.island_group === "jawa" || origin.island_group === "sumatera") &&
    straightKm >= 45;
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
  const daratTotalGroupPp = daratAvailable
    ? roundToThousand(
        vehiclesNeeded *
          (fuelOneVehiclePp.totalIdr + crossing.ferryCostPerVehiclePp)
      )
    : 0;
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

  const options: TransportOptionComparison[] = [
    {
      mode: "pesawat",
      label: "Pesawat",
      duration_minutes: pesawatDurationMin,
      price_per_pax_pp: pesawatPerPaxPp,
      total_group_pp: pesawatPerPaxPp * pax,
      note: pesawatAvailable
        ? `${origin.nearest_airport_iata}–${destination.nearest_airport_iata} PP · termasuk estimasi bagasi & transfer bandara`
        : straightKm <= 280 && corridor.sameIsland
        ? "Jarak relatif dekat dalam satu pulau; darat atau kereta lebih efisien."
        : "Bandara komersial terdekat belum terhubung langsung untuk rute ini.",
      available: pesawatAvailable,
      recommended: recommendedMode === "pesawat" && pesawatAvailable,
      officialLabel: pesawatLink.officialLabel,
      officialUrl: pesawatLink.officialUrl,
    },
    {
      mode: "kai",
      label: "Kereta Api (KAI)",
      duration_minutes: kaiDurationMin,
      price_per_pax_pp: kaiPerPaxPp,
      total_group_pp: kaiPerPaxPp * pax,
      note: kaiAvailable
        ? `Stasiun ${origin.nearest_station_name} ↔ ${destination.nearest_station_name} · bebas macet`
        : "Jalur kereta api langsung KAI belum tersedia di koridor rute ini.",
      available: kaiAvailable,
      recommended: recommendedMode === "kai" && kaiAvailable,
      officialLabel: kaiLink.officialLabel,
      officialUrl: kaiLink.officialUrl,
    },
    {
      mode: "darat",
      label: "Mobil / Darat (BBM)",
      duration_minutes: daratDurationMin,
      price_per_pax_pp: daratPerPaxPp,
      total_group_pp: daratTotalGroupPp,
      note: daratAvailable
        ? `${vehiclesNeeded} mobil (${roadOneWayKm} km sekali jalan)${
            tollOneWayPerVehicle > 0 ? " + tol" : ""
          }${crossing.crossingLabel ? ` + ${crossing.crossingLabel}` : ""} · patungan ${pax} org`
        : "Tidak tersambung jalur darat atau feri langsung lintas pulau ini.",
      available: daratAvailable,
      recommended: recommendedMode === "darat" && daratAvailable,
      officialLabel: daratLink.officialLabel,
      officialUrl: daratLink.officialUrl,
    },
    {
      mode: "bus",
      label: "Bus / Shuttle AKAP",
      duration_minutes: busDurationMin,
      price_per_pax_pp: busPerPaxPp,
      total_group_pp: busPerPaxPp * pax,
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
    },
    {
      mode: "kapal",
      label: isShortSeaCrossing ? "Kapal Cepat / Feri" : "Kapal Laut (PELNI)",
      duration_minutes: kapalDurationMin,
      price_per_pax_pp: kapalPerPaxPp,
      total_group_pp: kapalPerPaxPp * pax,
      note: kapalAvailable
        ? isShortSeaCrossing
          ? "Penyeberangan fast boat / feri penumpang antarpulau."
          : "Opsi hemat pelayaran antarpulau PELNI (durasi lebih panjang)."
        : "Berada di pulau yang sama; jalur darat atau kereta lebih relevan.",
      available: kapalAvailable,
      recommended: recommendedMode === "kapal" && kapalAvailable,
      officialLabel: kapalLink.officialLabel,
      officialUrl: kapalLink.officialUrl,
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

export function calculateDetailedTripBudget(
  input: DetailedBudgetInput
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

  // 1. Transport PP
  const transportTotalIdr = Math.round(selectedOption.total_group_pp);
  const transportPerPaxIdr = Math.round(transportTotalIdr / pax);

  // 2. Accommodation (1-day trip = Rp0)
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

  // 3. Tickets (summed directly from active spots or itinerary items * pax)
  let ticketSumPerPax = 0;
  let spotCount = 0;
  if (input.activeSpots) {
    for (const spot of input.activeSpots) {
      const fee = Math.max(0, Math.round(spot.ticket_idr ?? 0));
      ticketSumPerPax += fee;
      spotCount += 1;
    }
  } else if (input.items) {
    for (const item of input.items) {
      if (item.category === "transport" || item.category === "hotel") continue;
      const fee = Math.max(0, Math.round(item.estimateIdr ?? 0));
      ticketSumPerPax += fee;
      spotCount += 1;
    }
  }
  const ticketsTotalIdr = ticketSumPerPax * pax;
  const ticketsPerPaxIdr = ticketSumPerPax;

  // 4. Meals
  const mealDailyPerPax = resolveMealDailyRate(
    input.stayStyle,
    destination,
    curated
  );
  const mealsTotalIdr = mealDailyPerPax * days * pax;
  const mealsPerPaxIdr = mealDailyPerPax * days;

  // 5. Local Transport
  const localConfig = resolveLocalTransportDailyGroupCost(
    pax,
    destination,
    curated
  );
  const localTransportTotalIdr = localConfig.dailyGroupIdr * days;
  const localTransportPerPaxIdr = Math.round(localTransportTotalIdr / pax);

  // 6. Buffer (10% of subtotal for emergency & souvenirs)
  const subtotalGroupIdr =
    transportTotalIdr +
    accommodationTotalIdr +
    ticketsTotalIdr +
    mealsTotalIdr +
    localTransportTotalIdr;
  const bufferTotalIdr = Math.round(subtotalGroupIdr * 0.1);
  const bufferPerPaxIdr = Math.round(bufferTotalIdr / pax);

  const totalGroupIdr = subtotalGroupIdr + bufferTotalIdr;
  const perPaxIdr = Math.round(totalGroupIdr / pax);

  const breakdown: DetailedTripBudgetBreakdown = {
    transport_pp: {
      key: "transport_pp",
      label: `Transport PP (${selectedOption.label})`,
      total_idr: transportTotalIdr,
      per_pax_idr: transportPerPaxIdr,
      detail: selectedOption.note,
    },
    accommodation: {
      key: "accommodation",
      label: "Penginapan",
      total_idr: accommodationTotalIdr,
      per_pax_idr: accommodationPerPaxIdr,
      detail:
        nights === 0
          ? "Trip 1 hari tanpa menginap (Rp0)"
          : `${rooms} kamar × ${nights} malam (${input.stayStyle})`,
    },
    tickets: {
      key: "tickets",
      label: "Tiket Wisata & Aktivitas",
      total_idr: ticketsTotalIdr,
      per_pax_idr: ticketsPerPaxIdr,
      detail:
        spotCount > 0
          ? `Akumulasi ${spotCount} spot itinerary aktif × ${pax} org`
          : "Belum ada tiket spot berbayar di itinerary",
    },
    meals: {
      key: "meals",
      label: "Konsumsi & Makan Harian",
      total_idr: mealsTotalIdr,
      per_pax_idr: mealsPerPaxIdr,
      detail: `${days} hari × ${pax} org (gaya ${input.stayStyle})`,
    },
    local_transport: {
      key: "local_transport",
      label: "Transport Lokal",
      total_idr: localTransportTotalIdr,
      per_pax_idr: localTransportPerPaxIdr,
      detail: `${localConfig.unitLabel} × ${days} hari di ${destination.name}`,
    },
    buffer: {
      key: "buffer",
      label: "Dana Darurat & Oleh-Oleh (10%)",
      total_idr: bufferTotalIdr,
      per_pax_idr: bufferPerPaxIdr,
      detail: "Cadangan 10% dari subtotal untuk tak terduga & buah tangan",
    },
  };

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
    season,
    selectedMode: selectedOption.mode,
    recommendedMode: transportEval.recommendedMode,
    transportOptions: transportEval.options,
    breakdown,
    subtotal_group_idr: subtotalGroupIdr,
    total_group_idr: totalGroupIdr,
    per_pax_idr: perPaxIdr,
  };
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
      title: `Estimasi Penginapan ${budget.destination.name} (${budget.nights} malam, ${budget.rooms} kamar)`,
      category: "hotel",
      amountIdr: budget.breakdown.accommodation.total_idr,
    },
    {
      suffix: "tickets",
      title: `Estimasi Tiket & Aktivitas ${budget.destination.name}`,
      category: "wisata",
      amountIdr: budget.breakdown.tickets.total_idr,
    },
    {
      suffix: "meals",
      title: `Estimasi Makan Harian (${budget.days} hari, ${budget.pax} org)`,
      category: "kuliner",
      amountIdr: budget.breakdown.meals.total_idr,
    },
    {
      suffix: "local-transport",
      title: `Estimasi Transport Lokal ${budget.destination.name}`,
      category: "transport",
      amountIdr: budget.breakdown.local_transport.total_idr,
    },
    {
      suffix: "buffer",
      title: "Estimasi Dana Darurat & Oleh-Oleh (10%)",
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
