import type {
  CostTierKey,
  FuelRegionKey,
  FuelTypeKey,
  IanaTimezone,
  SeasonType,
  StayStyle,
  TransportMode,
} from "./types/trip";

export interface IndonesiaHub {
  code: string;
  label: string;
  city: string;
  lat: number;
  lng: number;
  timezone: IanaTimezone;
}

export const INDONESIA_HUBS: IndonesiaHub[] = [
  { code: "CGK", label: "Jakarta (CGK / Gambir)", city: "Jakarta", lat: -6.1256, lng: 106.6559, timezone: "Asia/Jakarta" },
  { code: "BDO", label: "Bandung (Stasiun Bandung)", city: "Bandung", lat: -6.9126, lng: 107.6024, timezone: "Asia/Jakarta" },
  { code: "SRG", label: "Semarang (SRG / Tawang)", city: "Semarang", lat: -6.9714, lng: 110.3741, timezone: "Asia/Jakarta" },
  { code: "YIA", label: "Yogyakarta (YIA / Tugu)", city: "Yogyakarta", lat: -7.7892, lng: 110.3635, timezone: "Asia/Jakarta" },
  { code: "SLO", label: "Solo (Solo Balapan)", city: "Solo", lat: -7.5567, lng: 110.8213, timezone: "Asia/Jakarta" },
  { code: "SUB", label: "Surabaya (SUB / Gubeng)", city: "Surabaya", lat: -7.3798, lng: 112.7869, timezone: "Asia/Jakarta" },
  { code: "MLG", label: "Malang / Bromo", city: "Malang", lat: -7.9425, lng: 112.953, timezone: "Asia/Jakarta" },
  { code: "DPS", label: "Bali (Ngurah Rai / Sanur)", city: "Denpasar", lat: -8.7482, lng: 115.1672, timezone: "Asia/Makassar" },
  { code: "LBJ", label: "Labuan Bajo (Komodo)", city: "Labuan Bajo", lat: -8.4867, lng: 119.8891, timezone: "Asia/Makassar" },
  { code: "UPG", label: "Makassar (Sultan Hasanuddin)", city: "Makassar", lat: -5.0616, lng: 119.554, timezone: "Asia/Makassar" },
  { code: "SOQ", label: "Sorong / Waisai", city: "Sorong", lat: -0.8919, lng: 131.2899, timezone: "Asia/Jayapura" },
  { code: "KNO", label: "Medan (Kualanamu)", city: "Medan", lat: 3.6422, lng: 98.8854, timezone: "Asia/Jakarta" },
];

// Reference prices aligned with initial seed.sql assumptions (editable by admin in later phases).
export const REGIONAL_FUEL_PRICES: Record<
  FuelRegionKey,
  { label: string; prices: Record<FuelTypeKey, number> }
> = {
  jawa_bali_nusa: {
    label: "Jawa, Bali, NTB & NTT",
    prices: {
      pertalite: 10000,
      pertamax: 15950,
      pertamax_turbo: 16900,
      dexlite: 15500,
    },
  },
  sumatera_kalimantan_sulawesi: {
    label: "Sumatera, Kalimantan & Sulawesi",
    prices: {
      pertalite: 10000,
      pertamax: 16400,
      pertamax_turbo: 17350,
      dexlite: 15850,
    },
  },
  maluku_papua: {
    label: "Maluku & Papua",
    prices: {
      pertalite: 10000,
      pertamax: 16700,
      pertamax_turbo: 17650,
      dexlite: 16200,
    },
  },
};

export const FUEL_TYPE_LABELS: Record<FuelTypeKey, string> = {
  pertalite: "Pertalite",
  pertamax: "Pertamax",
  pertamax_turbo: "Pertamax Turbo",
  dexlite: "Dexlite",
};

export const SEASON_MULTIPLIERS: Record<
  SeasonType,
  { label: string; multiplier: number }
> = {
  weekday: { label: "Hari kerja (1,0x)", multiplier: 1.0 },
  weekend: { label: "Akhir pekan (1,2x)", multiplier: 1.2 },
  peak: { label: "Musim ramai / Libur (1,35x)", multiplier: 1.35 },
};

export interface CostTierConfig {
  label: string;
  roomCapacity: number;
  nightly: Record<StayStyle, [number, number]>;
  mealDailyPerPax: [number, number];
  localTransportDaily: number;
}

export const COST_TIERS: Record<CostTierKey, CostTierConfig> = {
  tier_ekonomis: {
    label: "Kota Besar & Kereta Jawa",
    roomCapacity: 2,
    nightly: {
      backpacker: [120000, 190000],
      budget: [280000, 420000],
      mid: [550000, 880000],
      resort: [1250000, 2100000],
    },
    mealDailyPerPax: [90000, 150000],
    localTransportDaily: 120000,
  },
  tier_menengah: {
    label: "Wisata Darat & Dataran Tinggi",
    roomCapacity: 2,
    nightly: {
      backpacker: [130000, 210000],
      budget: [300000, 480000],
      mid: [620000, 980000],
      resort: [1400000, 2400000],
    },
    mealDailyPerPax: [100000, 175000],
    localTransportDaily: 150000,
  },
  tier_wisata_populer: {
    label: "Bali, Lombok & Destinasi Populer",
    roomCapacity: 2,
    nightly: {
      backpacker: [160000, 260000],
      budget: [360000, 580000],
      mid: [780000, 1300000],
      resort: [1850000, 3400000],
    },
    mealDailyPerPax: [130000, 225000],
    localTransportDaily: 200000,
  },
  tier_bahari_premium: {
    label: "Bahari & Kepulauan Timur",
    roomCapacity: 2,
    nightly: {
      backpacker: [240000, 380000],
      budget: [520000, 820000],
      mid: [1150000, 1950000],
      resort: [2600000, 4800000],
    },
    mealDailyPerPax: [160000, 280000],
    localTransportDaily: 320000,
  },
};

export const TRANSPORT_RATE_CONFIG: Record<
  Exclude<TransportMode, "darat">,
  {
    label: string;
    baseFareIdr: number;
    ratePerKmIdr: number;
    spreadLow: number;
    spreadHigh: number;
    officialLabel: string;
    officialUrl: string;
  }
> = {
  pesawat: {
    label: "Pesawat",
    baseFareIdr: 420000,
    ratePerKmIdr: 980,
    spreadLow: 0.86,
    spreadHigh: 1.24,
    officialLabel: "Cek Traveloka",
    officialUrl: "https://www.traveloka.com/id-id/flight",
  },
  kai: {
    label: "Kereta (KAI)",
    baseFareIdr: 90000,
    ratePerKmIdr: 680,
    spreadLow: 0.88,
    spreadHigh: 1.18,
    officialLabel: "Cek Access by KAI",
    officialUrl: "https://booking.kai.id",
  },
  bus: {
    label: "Bus / Shuttle",
    baseFareIdr: 45000,
    ratePerKmIdr: 470,
    spreadLow: 0.88,
    spreadHigh: 1.16,
    officialLabel: "Cek Traveloka Bus",
    officialUrl: "https://www.traveloka.com/id-id/bus-and-shuttle",
  },
  kapal: {
    label: "Kapal / Fastboat",
    baseFareIdr: 120000,
    ratePerKmIdr: 1450,
    spreadLow: 0.85,
    spreadHigh: 1.25,
    officialLabel: "Cek Ferizy",
    officialUrl: "https://www.ferizy.com",
  },
};

export const ROAD_WINDING_FACTOR = 1.3;

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export interface FuelEstimateResult {
  distanceKm: number;
  litersNeeded: number;
  fuelPricePerLiter: number;
  fuelCostIdr: number;
  tollCostIdr: number;
  totalIdr: number;
}

export function calculateFuelCost(params: {
  distanceKm: number;
  efficiencyKmPerLiter: number;
  fuelRegion: FuelRegionKey;
  fuelType: FuelTypeKey;
  tollCostIdr?: number;
}): FuelEstimateResult {
  const distanceKm = Math.max(0, params.distanceKm);
  const efficiency = Math.max(1, params.efficiencyKmPerLiter);
  const fuelPricePerLiter =
    REGIONAL_FUEL_PRICES[params.fuelRegion].prices[params.fuelType];
  const litersNeeded = Math.round((distanceKm / efficiency) * 10) / 10;
  const fuelCostIdr = Math.round((distanceKm / efficiency) * fuelPricePerLiter);
  const tollCostIdr = Math.max(0, Math.round(params.tollCostIdr ?? 0));
  return {
    distanceKm,
    litersNeeded,
    fuelPricePerLiter,
    fuelCostIdr,
    tollCostIdr,
    totalIdr: fuelCostIdr + tollCostIdr,
  };
}

export interface StayEstimateResult {
  roomsNeeded: number;
  nights: number;
  lodgingMinIdr: number;
  lodgingMaxIdr: number;
  mealMinIdr: number;
  mealMaxIdr: number;
  localTransportIdr: number;
  totalMinIdr: number;
  totalMaxIdr: number;
  totalMidIdr: number;
}

export function calculateStayAndDailyCost(params: {
  pax: number;
  days: number;
  stayStyle: StayStyle;
  season: SeasonType;
  costTier: CostTierKey;
}): StayEstimateResult {
  const pax = Math.max(1, Math.round(params.pax));
  const days = Math.max(1, Math.round(params.days));
  const nights = Math.max(1, days - 1);
  const tier = COST_TIERS[params.costTier];
  const multiplier = SEASON_MULTIPLIERS[params.season].multiplier;

  // Backpacker beds count per traveler; private rooms assume 2 travelers per room.
  const capacity = params.stayStyle === "backpacker" ? 1 : tier.roomCapacity;
  const roomsNeeded = Math.ceil(pax / capacity);
  const [nightMin, nightMax] = tier.nightly[params.stayStyle];

  const lodgingMinIdr = Math.round(roomsNeeded * nights * nightMin * multiplier);
  const lodgingMaxIdr = Math.round(roomsNeeded * nights * nightMax * multiplier);

  const [mealMin, mealMax] = tier.mealDailyPerPax;
  const mealMinIdr = Math.round(pax * days * mealMin);
  const mealMaxIdr = Math.round(pax * days * mealMax);

  const localTransportIdr = Math.round(tier.localTransportDaily * days);

  const totalMinIdr = lodgingMinIdr + mealMinIdr + localTransportIdr;
  const totalMaxIdr = lodgingMaxIdr + mealMaxIdr + localTransportIdr;
  const totalMidIdr = Math.round((totalMinIdr + totalMaxIdr) / 2);

  return {
    roomsNeeded,
    nights,
    lodgingMinIdr,
    lodgingMaxIdr,
    mealMinIdr,
    mealMaxIdr,
    localTransportIdr,
    totalMinIdr,
    totalMaxIdr,
    totalMidIdr,
  };
}

export interface TransportEstimateResult {
  mode: TransportMode;
  distanceKm: number;
  perPersonMinIdr: number;
  perPersonMaxIdr: number;
  groupMinIdr: number;
  groupMaxIdr: number;
  groupMidIdr: number;
  formulaLabel: string;
  officialLabel: string;
  officialUrl: string;
  fuelBreakdown?: FuelEstimateResult;
}

export function calculateTransportEstimate(params: {
  mode: TransportMode;
  originCode: string;
  destinationCode: string;
  pax: number;
  roundTrip: boolean;
  fuelRegion: FuelRegionKey;
  fuelType: FuelTypeKey;
  efficiencyKmPerLiter: number;
  tollOneWayIdr: number;
}): TransportEstimateResult {
  const origin =
    INDONESIA_HUBS.find((h) => h.code === params.originCode) ?? INDONESIA_HUBS[0];
  const dest =
    INDONESIA_HUBS.find((h) => h.code === params.destinationCode) ??
    INDONESIA_HUBS[8];

  const straightKm = haversineDistanceKm(
    origin.lat,
    origin.lng,
    dest.lat,
    dest.lng
  );
  const pax = Math.max(1, Math.round(params.pax));
  const tripLegs = params.roundTrip ? 2 : 1;

  if (params.mode === "darat") {
    const roadOneWayKm = Math.round(straightKm * ROAD_WINDING_FACTOR);
    const fuel = calculateFuelCost({
      distanceKm: roadOneWayKm * tripLegs,
      efficiencyKmPerLiter: params.efficiencyKmPerLiter,
      fuelRegion: params.fuelRegion,
      fuelType: params.fuelType,
      tollCostIdr: params.tollOneWayIdr * tripLegs,
    });

    const minTotal = Math.round(fuel.totalIdr * 0.92);
    const maxTotal = Math.round(fuel.totalIdr * 1.12);

    return {
      mode: "darat",
      distanceKm: roadOneWayKm * tripLegs,
      perPersonMinIdr: Math.round(minTotal / pax),
      perPersonMaxIdr: Math.round(maxTotal / pax),
      groupMinIdr: minTotal,
      groupMaxIdr: maxTotal,
      groupMidIdr: Math.round((minTotal + maxTotal) / 2),
      formulaLabel: `Jarak kelok estimasi ${roadOneWayKm} km${tripLegs === 2 ? " PP" : ""} · ${fuel.litersNeeded} L ${FUEL_TYPE_LABELS[params.fuelType]}`,
      officialLabel: "Cek tarif tol BPJT",
      officialUrl: "https://bpjt.pu.go.id/cek-tarif-tol",
      fuelBreakdown: fuel,
    };
  }

  const rate = TRANSPORT_RATE_CONFIG[params.mode];
  const baseOneWay = rate.baseFareIdr + straightKm * rate.ratePerKmIdr;
  const perPersonMinIdr = Math.round(baseOneWay * rate.spreadLow * tripLegs);
  const perPersonMaxIdr = Math.round(baseOneWay * rate.spreadHigh * tripLegs);
  const groupMinIdr = perPersonMinIdr * pax;
  const groupMaxIdr = perPersonMaxIdr * pax;

  return {
    mode: params.mode,
    distanceKm: straightKm * tripLegs,
    perPersonMinIdr,
    perPersonMaxIdr,
    groupMinIdr,
    groupMaxIdr,
    groupMidIdr: Math.round((groupMinIdr + groupMaxIdr) / 2),
    formulaLabel: `Jarak garis lurus ${straightKm} km${tripLegs === 2 ? " PP" : ""} · tarif referensi ${rate.label}`,
    officialLabel: rate.officialLabel,
    officialUrl: rate.officialUrl,
  };
}
