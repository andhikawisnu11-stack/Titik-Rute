import type {
  BestTimeSlot,
  CuratedDestination,
  CuratedSpot,
  SpotCategory,
} from "./data/destinations/types";
import { haversineDistanceKm } from "./estimator-core";
import {
  addDaysToYmd,
  calculateDurationMinutes,
  formatDurationLabel,
  getTimezoneShiftLabel,
  localWallTimeToUtcIso,
  utcIsoToLocalParts,
} from "./timezone";
import {
  type DetailedTripBudget,
  calculateDetailedTripBudget,
  destinationToTripOrigin,
  evaluateTransportOptions,
} from "./trip-budget-engine";
import type {
  IanaTimezone,
  ItemCategory,
  SeasonType,
  StayStyle,
  TransportMode,
  TripItem,
  TripOrigin,
} from "./types/trip";

export type TripVibe =
  | "rekomendasi"
  | "kekinian"
  | "genz"
  | "santai"
  | "padat"
  | "kuliner"
  | "keluarga"
  | "hemat";

export function isGenZVibe(vibe: TripVibe): boolean {
  return vibe === "kekinian" || vibe === "genz";
}

export interface SmartTripInput {
  origin: TripOrigin;
  destination: CuratedDestination | TripOrigin | string;
  days: number;
  pax: number;
  stayStyle: StayStyle;
  tripVibe: TripVibe;
  transportMode?: TransportMode;
  startDate?: string;
  season?: SeasonType;
}

export interface DayClusterSummary {
  dayNumber: number;
  dateYmd: string;
  areaCluster: string;
  themeLabel: string;
  itemCount: number;
}

export interface SmartTripResult {
  origin: TripOrigin;
  destination: TripOrigin;
  curatedDestination: CuratedDestination | null;
  days: number;
  pax: number;
  stayStyle: StayStyle;
  tripVibe: TripVibe;
  startDate: string;
  transportMode: TransportMode;
  items: TripItem[];
  selected_spots: CuratedSpot[];
  unused_recommended_spots: CuratedSpot[];
  day_clusters: DayClusterSummary[];
  budget: DetailedTripBudget;
}

function defaultStartDate(): string {
  return "2026-12-26";
}

function addMinutesToUtcIso(utcIso: string, minutes: number): string {
  const baseMs = Date.parse(utcIso);
  if (Number.isNaN(baseMs)) return utcIso;
  return new Date(baseMs + Math.round(minutes) * 60000).toISOString();
}

function timeHmToMinutes(timeHm: string): number {
  const [hStr, mStr] = timeHm.split(":");
  const h = Number.parseInt(hStr ?? "0", 10);
  const m = Number.parseInt(mStr ?? "0", 10);
  return h * 60 + m;
}

function minutesToTimeHm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function mapSpotCategoryToItemCategory(category: SpotCategory): ItemCategory {
  if (category === "kuliner") return "kuliner";
  if (category === "oleh_oleh") return "bebas";
  return "wisata";
}

function scoreSpotForVibe(spot: CuratedSpot, vibe: TripVibe): number {
  let score = 20;
  const tags = new Set(spot.vibe_tags);

  if (tags.has("wajib")) score += 22;

  switch (vibe) {
    case "rekomendasi":
      if (tags.has("wajib")) score += 25;
      if (spot.category === "alam" || spot.category === "budaya") score += 8;
      if (spot.is_genz_pick) score += 6;
      break;
    case "kekinian":
    case "genz":
      if (spot.is_genz_pick) score += 65;
      if (tags.has("kekinian")) score += 45;
      if (tags.has("ngopi_skena")) score += 30;
      if (tags.has("aesthetic")) score += 28;
      if (tags.has("viral")) score += 25;
      if (tags.has("healing")) score += 20;
      if (tags.has("night_chill")) score += 20;
      if (tags.has("hidden_gem")) score += 12;
      if (tags.has("padat") && !spot.is_genz_pick) score -= 10;
      break;
    case "santai":
      if (tags.has("santai")) score += 35;
      if (spot.category === "foto") score += 12;
      if (tags.has("padat")) score -= 18;
      if (spot.duration_min <= 120) score += 6;
      break;
    case "padat":
      if (tags.has("wajib")) score += 20;
      if (tags.has("padat")) score += 28;
      if (tags.has("petualangan")) score += 20;
      break;
    case "kuliner":
      if (spot.category === "kuliner") score += 50;
      if (tags.has("kuliner")) score += 30;
      if (tags.has("viral")) score += 15;
      break;
    case "keluarga":
      if (tags.has("keluarga")) score += 42;
      if (tags.has("santai")) score += 15;
      if (tags.has("petualangan") && !tags.has("keluarga")) score -= 20;
      break;
    case "hemat":
      if (tags.has("hemat")) score += 36;
      if (spot.ticket_idr === 0) score += 30;
      else if (spot.ticket_idr <= 30000) score += 20;
      else if (spot.ticket_idr <= 60000) score += 8;
      else if (spot.ticket_idr >= 150000) score -= 28;
      break;
  }

  return score;
}

interface ClusterGroup {
  name: string;
  spots: CuratedSpot[];
  centroidLat: number;
  centroidLng: number;
  distanceFromCenterKm: number;
  totalScore: number;
  hasOlehOleh: boolean;
  hasNightKuliner: boolean;
}

function buildGeographicClusters(
  dest: CuratedDestination,
  vibe: TripVibe
): ClusterGroup[] {
  const map = new Map<string, CuratedSpot[]>();
  for (const spot of dest.spots) {
    const existing = map.get(spot.area_cluster) ?? [];
    existing.push(spot);
    map.set(spot.area_cluster, existing);
  }

  const groups: ClusterGroup[] = [];
  for (const [name, spots] of map.entries()) {
    const centroidLat =
      spots.reduce((sum, s) => sum + s.lat, 0) / Math.max(1, spots.length);
    const centroidLng =
      spots.reduce((sum, s) => sum + s.lng, 0) / Math.max(1, spots.length);
    const distanceFromCenterKm = haversineDistanceKm(
      dest.lat,
      dest.lng,
      centroidLat,
      centroidLng
    );
    const sortedSpots = [...spots].sort(
      (a, b) => scoreSpotForVibe(b, vibe) - scoreSpotForVibe(a, vibe)
    );
    const totalScore = sortedSpots.reduce(
      (sum, s) => sum + scoreSpotForVibe(s, vibe),
      0
    );

    groups.push({
      name,
      spots: sortedSpots,
      centroidLat,
      centroidLng,
      distanceFromCenterKm,
      totalScore,
      hasOlehOleh: spots.some((s) => s.category === "oleh_oleh"),
      hasNightKuliner: spots.some(
        (s) => s.category === "kuliner" && s.best_time === "malam"
      ),
    });
  }

  return groups;
}

function pickArrivalCluster(
  clusters: ClusterGroup[],
  vibe: TripVibe
): ClusterGroup {
  const genZBonusWeight = isGenZVibe(vibe) ? 0.08 : 0;
  const sorted = [...clusters].sort((a, b) => {
    // Prefer cluster near destination hub that also has oleh-oleh / night dinner options
    const aPriority =
      a.distanceFromCenterKm -
      (a.hasOlehOleh ? 14 : 0) -
      (a.hasNightKuliner ? 8 : 0) -
      a.totalScore * genZBonusWeight;
    const bPriority =
      b.distanceFromCenterKm -
      (b.hasOlehOleh ? 14 : 0) -
      (b.hasNightKuliner ? 8 : 0) -
      b.totalScore * genZBonusWeight;
    return aPriority - bPriority;
  });
  return sorted[0];
}

function orderExplorationClusters(
  clusters: ClusterGroup[],
  arrivalCluster: ClusterGroup
): ClusterGroup[] {
  const others = clusters.filter((c) => c.name !== arrivalCluster.name);
  if (others.length === 0) return [arrivalCluster];

  // Prioritize highest-scoring clusters, ordered by geographic proximity so multi-day flow stays smooth
  const remaining = [...others];
  const ordered: ClusterGroup[] = [];

  // First exploration day: pick top-scoring iconic cluster (e.g. TN Komodo, Bromo, Ubud, Prambanan)
  remaining.sort((a, b) => b.totalScore - a.totalScore);
  const first = remaining.shift();
  if (first) ordered.push(first);

  while (remaining.length > 0) {
    const prev = ordered[ordered.length - 1];
    remaining.sort((a, b) => {
      const distA = haversineDistanceKm(
        prev.centroidLat,
        prev.centroidLng,
        a.centroidLat,
        a.centroidLng
      );
      const distB = haversineDistanceKm(
        prev.centroidLat,
        prev.centroidLng,
        b.centroidLat,
        b.centroidLng
      );
      // Blend proximity with cluster appeal
      return distA - b.totalScore * 0.15 - (distB - a.totalScore * 0.15);
    });
    const next = remaining.shift();
    if (next) ordered.push(next);
  }

  ordered.push(arrivalCluster);
  return ordered;
}

function buildTransportEndpointLabel(
  hub: TripOrigin,
  mode: TransportMode
): string {
  if (mode === "pesawat" && hub.nearest_airport_iata) {
    return `${hub.name} (${hub.nearest_airport_iata})`;
  }
  if (mode === "kai" && hub.nearest_station_name) {
    return `Stasiun ${hub.nearest_station_name}`;
  }
  return hub.name;
}

function buildTransportItem(params: {
  id: string;
  dayNumber: number;
  sortOrder: number;
  direction: "outbound" | "return";
  origin: TripOrigin;
  destination: TripOrigin;
  mode: TransportMode;
  modeLabel: string;
  dateYmd: string;
  departureTimeHm: string;
  durationMinutes: number;
  pricePerPaxOneWay: number;
  officialUrl: string;
}): { item: TripItem; arrivalLocalParts: { dateYmd: string; timeHm: string } } {
  const from = params.direction === "outbound" ? params.origin : params.destination;
  const to = params.direction === "outbound" ? params.destination : params.origin;

  const startUtcIso = localWallTimeToUtcIso(
    params.dateYmd,
    params.departureTimeHm,
    from.timezone
  );
  const endUtcIso = addMinutesToUtcIso(startUtcIso, params.durationMinutes);
  const actualDurationMin = calculateDurationMinutes(startUtcIso, endUtcIso);
  const arrivalLocal = utcIsoToLocalParts(endUtcIso, to.timezone);
  const tzShift = getTimezoneShiftLabel(from.timezone, to.timezone);

  const originLabel = buildTransportEndpointLabel(from, params.mode);
  const destinationLabel = buildTransportEndpointLabel(to, params.mode);

  const title =
    params.direction === "outbound"
      ? `${params.modeLabel}: ${from.name} → ${to.name}`
      : `${params.modeLabel} Pulang: ${from.name} → ${to.name}`;

  const notesParts = [
    `Estimasi durasi ${formatDurationLabel(actualDurationMin)}`,
    ...(tzShift ? [`beda zona waktu ${tzShift}`] : []),
    params.direction === "outbound"
      ? "Siapkan identitas & e-ticket sebelum keberangkatan."
      : "Tiba di titik keberangkatan minimal 60–90 menit sebelumnya.",
  ];

  const item: TripItem = {
    id: params.id,
    dayNumber: params.dayNumber,
    sortOrder: params.sortOrder,
    title,
    category: "transport",
    startUtcIso,
    endUtcIso,
    timezone: to.timezone,
    locationLabel: destinationLabel,
    lat: to.lat !== 0 ? to.lat : undefined,
    lng: to.lng !== 0 ? to.lng : undefined,
    estimateIdr: params.pricePerPaxOneWay,
    notes: notesParts.join(" · "),
    transport: {
      mode: params.mode,
      originLabel,
      originTimezone: from.timezone,
      originLat: from.lat !== 0 ? from.lat : undefined,
      originLng: from.lng !== 0 ? from.lng : undefined,
      destinationLabel,
      destinationTimezone: to.timezone,
      destinationLat: to.lat !== 0 ? to.lat : undefined,
      destinationLng: to.lng !== 0 ? to.lng : undefined,
      officialUrl: params.officialUrl,
    },
  };

  return {
    item,
    arrivalLocalParts: {
      dateYmd: arrivalLocal.dateYmd,
      timeHm: arrivalLocal.timeHm,
    },
  };
}

function makeSpotTripItem(params: {
  id: string;
  dayNumber: number;
  sortOrder: number;
  dateYmd: string;
  startTimeHm: string;
  durationMin: number;
  timezone: IanaTimezone;
  spot: CuratedSpot;
}): TripItem {
  const startUtcIso = localWallTimeToUtcIso(
    params.dateYmd,
    params.startTimeHm,
    params.timezone
  );
  const endUtcIso = addMinutesToUtcIso(startUtcIso, params.durationMin);

  const totalPerPaxEstimate =
    params.spot.ticket_idr +
    params.spot.activity_addon_idr +
    params.spot.avg_spend_idr;

  return {
    id: params.id,
    dayNumber: params.dayNumber,
    sortOrder: params.sortOrder,
    title: params.spot.name,
    category: mapSpotCategoryToItemCategory(params.spot.category),
    startUtcIso,
    endUtcIso,
    timezone: params.timezone,
    locationLabel: `${params.spot.area_cluster}`,
    lat: params.spot.lat,
    lng: params.spot.lng,
    estimateIdr: totalPerPaxEstimate,
    costBreakdown: {
      ticketIdr: params.spot.ticket_idr,
      avgSpendIdr: params.spot.avg_spend_idr,
      parkingIdr: params.spot.parking_idr,
      activityAddonIdr: params.spot.activity_addon_idr,
      priceNote: params.spot.price_note,
      spotCategory: params.spot.category,
    },
    notes: `${params.spot.short_desc} Tip: ${params.spot.insider_tip}`,
  };
}

function makeContextualItem(params: {
  id: string;
  dayNumber: number;
  sortOrder: number;
  title: string;
  category: ItemCategory;
  dateYmd: string;
  startTimeHm: string;
  durationMin: number;
  timezone: IanaTimezone;
  locationLabel: string;
  lat?: number;
  lng?: number;
  estimateIdr?: number;
  notes?: string;
}): TripItem {
  const startUtcIso = localWallTimeToUtcIso(
    params.dateYmd,
    params.startTimeHm,
    params.timezone
  );
  const endUtcIso = addMinutesToUtcIso(startUtcIso, params.durationMin);

  return {
    id: params.id,
    dayNumber: params.dayNumber,
    sortOrder: params.sortOrder,
    title: params.title,
    category: params.category,
    startUtcIso,
    endUtcIso,
    timezone: params.timezone,
    locationLabel: params.locationLabel,
    lat: params.lat && params.lat !== 0 ? params.lat : undefined,
    lng: params.lng && params.lng !== 0 ? params.lng : undefined,
    estimateIdr: params.estimateIdr,
    notes: params.notes,
  };
}

function pickBestSpot(
  candidates: CuratedSpot[],
  usedIds: Set<string>,
  vibe: TripVibe,
  predicate?: (spot: CuratedSpot) => boolean
): CuratedSpot | undefined {
  const filtered = candidates.filter(
    (s) => !usedIds.has(s.id) && (predicate ? predicate(s) : true)
  );
  if (filtered.length === 0) return undefined;
  filtered.sort((a, b) => scoreSpotForVibe(b, vibe) - scoreSpotForVibe(a, vibe));
  return filtered[0];
}

function buildFallbackItinerary(params: {
  origin: TripOrigin;
  destination: TripOrigin;
  days: number;
  startDate: string;
  transportMode: TransportMode;
  transportLabel: string;
  durationMinutes: number;
  pricePerPaxOneWay: number;
  officialUrl: string;
  stayStyle: StayStyle;
  tripVibe: TripVibe;
}): { items: TripItem[]; dayClusters: DayClusterSummary[] } {
  const { origin, destination, days, startDate } = params;
  const tz = destination.timezone;
  const items: TripItem[] = [];
  const dayClusters: DayClusterSummary[] = [];

  const outbound = buildTransportItem({
    id: "smart-d1-transport",
    dayNumber: 1,
    sortOrder: 0,
    direction: "outbound",
    origin,
    destination,
    mode: params.transportMode,
    modeLabel: params.transportLabel,
    dateYmd: startDate,
    departureTimeHm: "07:30",
    durationMinutes: params.durationMinutes,
    pricePerPaxOneWay: params.pricePerPaxOneWay,
    officialUrl: params.officialUrl,
  });

  if (days === 1) {
    items.push(outbound.item);
    const arrMin = Math.max(
      timeHmToMinutes("10:00"),
      timeHmToMinutes(outbound.arrivalLocalParts.timeHm) + 30
    );
    items.push(
      makeContextualItem({
        id: "smart-d1-explore",
        dayNumber: 1,
        sortOrder: 1,
        title: `Eksplorasi Ikon Kota ${destination.name}`,
        category: "wisata",
        dateYmd: startDate,
        startTimeHm: minutesToTimeHm(arrMin),
        durationMin: 120,
        timezone: tz,
        locationLabel: `Pusat Kota ${destination.name}`,
        lat: destination.lat,
        lng: destination.lng,
        estimateIdr: 35000,
        notes: `Kunjungi alun-alun, landmark utama, atau spot heritage di pusat ${destination.name}.`,
      })
    );
    items.push(
      makeContextualItem({
        id: "smart-d1-lunch",
        dayNumber: 1,
        sortOrder: 2,
        title: `Kuliner Khas ${destination.name}`,
        category: "kuliner",
        dateYmd: startDate,
        startTimeHm: minutesToTimeHm(arrMin + 135),
        durationMin: 75,
        timezone: tz,
        locationLabel: `Sentra Kuliner ${destination.name}`,
        lat: destination.lat,
        lng: destination.lng,
        estimateIdr: 55000,
        notes: `Cicipi hidangan autentik favorit warga lokal ${destination.province}.`,
      })
    );
    items.push(
      makeContextualItem({
        id: "smart-d1-souvenir",
        dayNumber: 1,
        sortOrder: 3,
        title: `Belanja Oleh-Oleh Khas ${destination.name}`,
        category: "bebas",
        dateYmd: startDate,
        startTimeHm: minutesToTimeHm(arrMin + 225),
        durationMin: 60,
        timezone: tz,
        locationLabel: `Sentra Oleh-Oleh ${destination.name}`,
        lat: destination.lat,
        lng: destination.lng,
        estimateIdr: 75000,
        notes: "Beli camilan dan kriya khas daerah sebelum kembali ke titik pulang.",
      })
    );
    const ret = buildTransportItem({
      id: "smart-d1-return",
      dayNumber: 1,
      sortOrder: 4,
      direction: "return",
      origin,
      destination,
      mode: params.transportMode,
      modeLabel: params.transportLabel,
      dateYmd: startDate,
      departureTimeHm: "18:00",
      durationMinutes: params.durationMinutes,
      pricePerPaxOneWay: params.pricePerPaxOneWay,
      officialUrl: params.officialUrl,
    });
    items.push(ret.item);
    dayClusters.push({
      dayNumber: 1,
      dateYmd: startDate,
      areaCluster: `Pusat ${destination.name}`,
      themeLabel: "Trip Singkat 1 Hari",
      itemCount: items.length,
    });
    return { items, dayClusters };
  }

  // Day 1: Arrival
  const d1Items: TripItem[] = [outbound.item];
  const arrMin = timeHmToMinutes(outbound.arrivalLocalParts.timeHm);
  const checkInMin = Math.max(timeHmToMinutes("13:00"), Math.min(arrMin + 45, timeHmToMinutes("16:30")));
  d1Items.push(
    makeContextualItem({
      id: "smart-d1-checkin",
      dayNumber: 1,
      sortOrder: 1,
      title: `Check-in Penginapan ${destination.name}`,
      category: "hotel",
      dateYmd: startDate,
      startTimeHm: minutesToTimeHm(checkInMin),
      durationMin: 75,
      timezone: tz,
      locationLabel: `Pusat ${destination.name}`,
      lat: destination.lat,
      lng: destination.lng,
      notes: "Simpan koper, istirahat sejenak, dan siap-siap eksplorasi sore.",
    })
  );
  d1Items.push(
    makeContextualItem({
      id: "smart-d1-icon",
      dayNumber: 1,
      sortOrder: 2,
      title: `Eksplorasi Ikon Kota & Santai Sore ${destination.name}`,
      category: "wisata",
      dateYmd: startDate,
      startTimeHm: minutesToTimeHm(Math.max(checkInMin + 90, timeHmToMinutes("16:00"))),
      durationMin: 105,
      timezone: tz,
      locationLabel: `Pusat Kota ${destination.name}`,
      lat: destination.lat,
      lng: destination.lng,
      estimateIdr: 25000,
      notes: `Jalan sore di alun-alun, promenade, atau kawasan bersejarah ${destination.name}.`,
    })
  );
  d1Items.push(
    makeContextualItem({
      id: "smart-d1-dinner",
      dayNumber: 1,
      sortOrder: 3,
      title: `Makan Malam Kuliner Khas ${destination.name}`,
      category: "kuliner",
      dateYmd: startDate,
      startTimeHm: "19:00",
      durationMin: 90,
      timezone: tz,
      locationLabel: `Sentra Kuliner Malam ${destination.name}`,
      lat: destination.lat,
      lng: destination.lng,
      estimateIdr: 65000,
      notes: `Nikmati menu ikonik lokal ${destination.province} untuk menutup hari pertama.`,
    })
  );
  items.push(...d1Items);
  dayClusters.push({
    dayNumber: 1,
    dateYmd: startDate,
    areaCluster: `Pusat ${destination.name}`,
    themeLabel: "Kedatangan & Ikon Kota",
    itemCount: d1Items.length,
  });

  // Middle Days
  const middleThemes = [
    {
      cluster: `Wisata Alam Sekitar ${destination.name}`,
      morning: `Wisata Alam & Panorama ${destination.name}`,
      afternoon: `Spot Foto & Santai Sore Sekitar ${destination.name}`,
      ticketMorning: 45000,
      ticketAfternoon: 30000,
    },
    {
      cluster: `Budaya & Heritage ${destination.name}`,
      morning: `Museum, Pasar Tradisional & Budaya ${destination.name}`,
      afternoon: `Kampung Wisata & Kedai Kopi Lokal ${destination.name}`,
      ticketMorning: 30000,
      ticketAfternoon: 40000,
    },
    {
      cluster: `Hidden Gem & Pinggiran ${destination.name}`,
      morning: `Eksplorasi Destinasi Pinggiran ${destination.name}`,
      afternoon: `Pemandangan Senja & Jajanan Lokal ${destination.name}`,
      ticketMorning: 40000,
      ticketAfternoon: 25000,
    },
  ];

  for (let day = 2; day <= days - 1; day += 1) {
    const ymd = addDaysToYmd(startDate, day - 1);
    const theme = middleThemes[(day - 2) % middleThemes.length];
    const dayItems: TripItem[] = [
      makeContextualItem({
        id: `smart-d${day}-morning`,
        dayNumber: day,
        sortOrder: 0,
        title: theme.morning,
        category: "wisata",
        dateYmd: ymd,
        startTimeHm: "08:30",
        durationMin: 165,
        timezone: tz,
        locationLabel: theme.cluster,
        lat: destination.lat,
        lng: destination.lng,
        estimateIdr: theme.ticketMorning,
        notes: "Berangkat pagi agar cuaca nyaman dan area wisata belum terlalu padat.",
      }),
      makeContextualItem({
        id: `smart-d${day}-lunch`,
        dayNumber: day,
        sortOrder: 1,
        title: `Makan Siang Kuliner Khas ${destination.name}`,
        category: "kuliner",
        dateYmd: ymd,
        startTimeHm: "12:00",
        durationMin: 75,
        timezone: tz,
        locationLabel: theme.cluster,
        lat: destination.lat,
        lng: destination.lng,
        estimateIdr: 55000,
        notes: `Istirahat siang dengan hidangan tradisional ${destination.province}.`,
      }),
      makeContextualItem({
        id: `smart-d${day}-afternoon`,
        dayNumber: day,
        sortOrder: 2,
        title: theme.afternoon,
        category: "wisata",
        dateYmd: ymd,
        startTimeHm: "14:00",
        durationMin: 165,
        timezone: tz,
        locationLabel: theme.cluster,
        lat: destination.lat,
        lng: destination.lng,
        estimateIdr: theme.ticketAfternoon,
        notes: "Nikmati suasana sore searah tanpa perlu bolak-balik lintas kawasan.",
      }),
      makeContextualItem({
        id: `smart-d${day}-dinner`,
        dayNumber: day,
        sortOrder: 3,
        title: `Kuliner Malam & Nongkrong Lokal ${destination.name}`,
        category: "kuliner",
        dateYmd: ymd,
        startTimeHm: "18:45",
        durationMin: 90,
        timezone: tz,
        locationLabel: `Pusat ${destination.name}`,
        lat: destination.lat,
        lng: destination.lng,
        estimateIdr: 65000,
        notes: "Santap malam santai dan rekap pengeluaran patungan harian.",
      }),
    ];
    items.push(...dayItems);
    dayClusters.push({
      dayNumber: day,
      dateYmd: ymd,
      areaCluster: theme.cluster,
      themeLabel: `Eksplorasi Hari ${day}`,
      itemCount: dayItems.length,
    });
  }

  // Last Day: Departure
  const lastYmd = addDaysToYmd(startDate, days - 1);
  const lastItems: TripItem[] = [
    makeContextualItem({
      id: `smart-d${days}-morning`,
      dayNumber: days,
      sortOrder: 0,
      title: `Sarapan & Kopi Pagi Santai ${destination.name}`,
      category: "kuliner",
      dateYmd: lastYmd,
      startTimeHm: "08:30",
      durationMin: 90,
      timezone: tz,
      locationLabel: `Pusat ${destination.name}`,
      lat: destination.lat,
      lng: destination.lng,
      estimateIdr: 45000,
      notes: "Nikmati pagi terakhir dengan santai sebelum berkemas.",
    }),
    makeContextualItem({
      id: `smart-d${days}-souvenir`,
      dayNumber: days,
      sortOrder: 1,
      title: `Belanja Oleh-Oleh Khas ${destination.name}`,
      category: "bebas",
      dateYmd: lastYmd,
      startTimeHm: "10:15",
      durationMin: 75,
      timezone: tz,
      locationLabel: `Sentra Oleh-Oleh ${destination.name}`,
      lat: destination.lat,
      lng: destination.lng,
      estimateIdr: 85000,
      notes: `Pilih jajanan kering atau kerajinan khas ${destination.province} untuk buah tangan.`,
    }),
    makeContextualItem({
      id: `smart-d${days}-checkout`,
      dayNumber: days,
      sortOrder: 2,
      title: "Check-out Penginapan & Persiapan Pulang",
      category: "hotel",
      dateYmd: lastYmd,
      startTimeHm: "11:45",
      durationMin: 60,
      timezone: tz,
      locationLabel: `Pusat ${destination.name}`,
      lat: destination.lat,
      lng: destination.lng,
      notes: "Cek ulang barang bawaan, charger, dan dokumen perjalanan.",
    }),
    buildTransportItem({
      id: `smart-d${days}-return`,
      dayNumber: days,
      sortOrder: 3,
      direction: "return",
      origin,
      destination,
      mode: params.transportMode,
      modeLabel: params.transportLabel,
      dateYmd: lastYmd,
      departureTimeHm: "14:00",
      durationMinutes: params.durationMinutes,
      pricePerPaxOneWay: params.pricePerPaxOneWay,
      officialUrl: params.officialUrl,
    }).item,
  ];
  items.push(...lastItems);
  dayClusters.push({
    dayNumber: days,
    dateYmd: lastYmd,
    areaCluster: `Pusat ${destination.name}`,
    themeLabel: "Oleh-Oleh & Kepulangan",
    itemCount: lastItems.length,
  });

  return { items, dayClusters };
}

export function generateSmartTrip(input: SmartTripInput): SmartTripResult {
  const days = Math.max(1, Math.min(7, Math.round(input.days)));
  const pax = Math.max(1, Math.min(12, Math.round(input.pax)));
  const startDate =
    input.startDate && /^\d{4}-\d{2}-\d{2}$/.test(input.startDate)
      ? input.startDate
      : defaultStartDate();
  const season: SeasonType = input.season ?? "weekday";

  const { originLike: destination, curated } = destinationToTripOrigin(
    input.destination
  );

  // Evaluate transport options so departure/return durations and chosen mode match budget engine 100%
  const transportEval = evaluateTransportOptions({
    origin: input.origin,
    destination,
    pax,
  });

  const chosenTransport =
    (input.transportMode
      ? transportEval.options.find(
          (o) => o.mode === input.transportMode && o.available
        )
      : undefined) ??
    transportEval.options.find((o) => o.recommended && o.available) ??
    transportEval.options.find((o) => o.available) ??
    transportEval.options[0];

  const oneWayPricePerPax = Math.round(chosenTransport.price_per_pax_pp / 2);

  // Fallback path for any of the 514 kab/kota outside the 20 curated destinations
  if (!curated) {
    const fallback = buildFallbackItinerary({
      origin: input.origin,
      destination,
      days,
      startDate,
      transportMode: chosenTransport.mode,
      transportLabel: chosenTransport.label,
      durationMinutes: chosenTransport.duration_minutes,
      pricePerPaxOneWay: oneWayPricePerPax,
      officialUrl: chosenTransport.officialUrl,
      stayStyle: input.stayStyle,
      tripVibe: input.tripVibe,
    });

    const budget = calculateDetailedTripBudget({
      origin: input.origin,
      destination,
      days,
      pax,
      stayStyle: input.stayStyle,
      season,
      transportMode: chosenTransport.mode,
      items: fallback.items,
    });

    return {
      origin: input.origin,
      destination,
      curatedDestination: null,
      days,
      pax,
      stayStyle: input.stayStyle,
      tripVibe: input.tripVibe,
      startDate,
      transportMode: chosenTransport.mode,
      items: fallback.items,
      selected_spots: [],
      unused_recommended_spots: [],
      day_clusters: fallback.dayClusters,
      budget,
    };
  }

  // Curated geographic-clustering itinerary builder
  const tz = curated.timezone;
  const clusters = buildGeographicClusters(curated, input.tripVibe);
  const arrivalCluster = pickArrivalCluster(clusters, input.tripVibe);
  const orderedMiddleClusters = orderExplorationClusters(
    clusters,
    arrivalCluster
  );

  const usedSpotIds = new Set<string>();
  const selectedSpots: CuratedSpot[] = [];
  const items: TripItem[] = [];
  const dayClusters: DayClusterSummary[] = [];

  const markUsed = (spot: CuratedSpot): CuratedSpot => {
    usedSpotIds.add(spot.id);
    selectedSpots.push(spot);
    return spot;
  };

  // Reserve 1 oleh_oleh spot for the final day if trip >= 2 days
  const reservedOlehOleh =
    days >= 2
      ? pickBestSpot(
          curated.spots,
          usedSpotIds,
          input.tripVibe,
          (s) => s.category === "oleh_oleh"
        )
      : undefined;
  const reservedIds = new Set<string>(
    reservedOlehOleh ? [reservedOlehOleh.id] : []
  );

  const isAvailableForRegular = (s: CuratedSpot) =>
    !usedSpotIds.has(s.id) && !reservedIds.has(s.id);

  // Special case: 1-day trip
  if (days === 1) {
    let sortOrder = 0;
    const outbound = buildTransportItem({
      id: `${curated.slug}-d1-transport`,
      dayNumber: 1,
      sortOrder: sortOrder++,
      direction: "outbound",
      origin: input.origin,
      destination,
      mode: chosenTransport.mode,
      modeLabel: chosenTransport.label,
      dateYmd: startDate,
      departureTimeHm: "07:00",
      durationMinutes: chosenTransport.duration_minutes,
      pricePerPaxOneWay: oneWayPricePerPax,
      officialUrl: chosenTransport.officialUrl,
    });
    items.push(outbound.item);

    let cursorMin = Math.max(
      timeHmToMinutes("09:30"),
      timeHmToMinutes(outbound.arrivalLocalParts.timeHm) + 30
    );

    const morningSpot = pickBestSpot(
      arrivalCluster.spots,
      usedSpotIds,
      input.tripVibe,
      (s) => s.category !== "kuliner" && s.category !== "oleh_oleh"
    );
    if (morningSpot) {
      markUsed(morningSpot);
      const dur = Math.min(morningSpot.duration_min, 120);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d1-spot-1`,
          dayNumber: 1,
          sortOrder: sortOrder++,
          dateYmd: startDate,
          startTimeHm: minutesToTimeHm(cursorMin),
          durationMin: dur,
          timezone: tz,
          spot: morningSpot,
        })
      );
      cursorMin += dur + 20;
    }

    const lunchSpot =
      pickBestSpot(
        arrivalCluster.spots,
        usedSpotIds,
        input.tripVibe,
        (s) => s.category === "kuliner"
      ) ??
      pickBestSpot(
        curated.spots,
        usedSpotIds,
        input.tripVibe,
        (s) => s.category === "kuliner"
      );
    if (lunchSpot) {
      markUsed(lunchSpot);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d1-lunch`,
          dayNumber: 1,
          sortOrder: sortOrder++,
          dateYmd: startDate,
          startTimeHm: minutesToTimeHm(Math.max(cursorMin, timeHmToMinutes("12:00"))),
          durationMin: 75,
          timezone: tz,
          spot: lunchSpot,
        })
      );
      cursorMin = Math.max(cursorMin, timeHmToMinutes("12:00")) + 90;
    }

    const afternoonSpot = pickBestSpot(
      arrivalCluster.spots,
      usedSpotIds,
      input.tripVibe,
      (s) => s.category !== "oleh_oleh"
    );
    if (afternoonSpot && cursorMin <= timeHmToMinutes("15:30")) {
      markUsed(afternoonSpot);
      const dur = Math.min(afternoonSpot.duration_min, 105);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d1-spot-2`,
          dayNumber: 1,
          sortOrder: sortOrder++,
          dateYmd: startDate,
          startTimeHm: minutesToTimeHm(cursorMin),
          durationMin: dur,
          timezone: tz,
          spot: afternoonSpot,
        })
      );
      cursorMin += dur + 20;
    }

    const souvenirSpot = pickBestSpot(
      curated.spots,
      usedSpotIds,
      input.tripVibe,
      (s) => s.category === "oleh_oleh"
    );
    if (souvenirSpot && cursorMin <= timeHmToMinutes("17:00")) {
      markUsed(souvenirSpot);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d1-souvenir`,
          dayNumber: 1,
          sortOrder: sortOrder++,
          dateYmd: startDate,
          startTimeHm: minutesToTimeHm(cursorMin),
          durationMin: 45,
          timezone: tz,
          spot: souvenirSpot,
        })
      );
      cursorMin += 60;
    }

    const returnDepMin = Math.max(cursorMin + 20, timeHmToMinutes("18:00"));
    items.push(
      buildTransportItem({
        id: `${curated.slug}-d1-return`,
        dayNumber: 1,
        sortOrder: sortOrder++,
        direction: "return",
        origin: input.origin,
        destination,
        mode: chosenTransport.mode,
        modeLabel: chosenTransport.label,
        dateYmd: startDate,
        departureTimeHm: minutesToTimeHm(Math.min(returnDepMin, timeHmToMinutes("20:00"))),
        durationMinutes: chosenTransport.duration_minutes,
        pricePerPaxOneWay: oneWayPricePerPax,
        officialUrl: chosenTransport.officialUrl,
      }).item
    );

    dayClusters.push({
      dayNumber: 1,
      dateYmd: startDate,
      areaCluster: arrivalCluster.name,
      themeLabel: `Trip Singkat ${arrivalCluster.name}`,
      itemCount: sortOrder,
    });
  } else {
    // =========================================================================
    // DAY 1: Arrival + Check-in + 1-2 Afternoon Spots (Arrival Cluster) + Dinner
    // =========================================================================
    let d1Order = 0;
    const outbound = buildTransportItem({
      id: `${curated.slug}-d1-transport`,
      dayNumber: 1,
      sortOrder: d1Order++,
      direction: "outbound",
      origin: input.origin,
      destination,
      mode: chosenTransport.mode,
      modeLabel: chosenTransport.label,
      dateYmd: startDate,
      departureTimeHm: "07:30",
      durationMinutes: chosenTransport.duration_minutes,
      pricePerPaxOneWay: oneWayPricePerPax,
      officialUrl: chosenTransport.officialUrl,
    });
    items.push(outbound.item);

    const arrivalMin = timeHmToMinutes(outbound.arrivalLocalParts.timeHm);
    const checkInStartMin = Math.max(
      timeHmToMinutes("13:00"),
      Math.min(arrivalMin + 45, timeHmToMinutes("16:30"))
    );
    items.push(
      makeContextualItem({
        id: `${curated.slug}-d1-checkin`,
        dayNumber: 1,
        sortOrder: d1Order++,
        title: `Check-in Penginapan Area ${arrivalCluster.name}`,
        category: "hotel",
        dateYmd: startDate,
        startTimeHm: minutesToTimeHm(checkInStartMin),
        durationMin: 75,
        timezone: tz,
        locationLabel: arrivalCluster.name,
        lat: arrivalCluster.centroidLat,
        lng: arrivalCluster.centroidLng,
        notes: `Check-in, taruh barang, dan istirahat sejenak sebelum menjelajah ${arrivalCluster.name}.`,
      })
    );

    let d1Cursor = checkInStartMin + 90;
    const d1MaxAfternoonSpots =
      input.tripVibe === "santai" ? 1 : d1Cursor <= timeHmToMinutes("15:15") ? 2 : 1;

    for (let i = 0; i < d1MaxAfternoonSpots; i += 1) {
      const afternoonSpot =
        pickBestSpot(
          arrivalCluster.spots,
          usedSpotIds,
          input.tripVibe,
          (s) =>
            isAvailableForRegular(s) &&
            s.category !== "kuliner" &&
            s.category !== "oleh_oleh" &&
            (s.best_time === "sore" || s.best_time === "siang")
        ) ??
        pickBestSpot(
          arrivalCluster.spots,
          usedSpotIds,
          input.tripVibe,
          (s) =>
            isAvailableForRegular(s) &&
            s.category !== "kuliner" &&
            s.category !== "oleh_oleh"
        ) ??
        pickBestSpot(
          curated.spots,
          usedSpotIds,
          input.tripVibe,
          (s) =>
            isAvailableForRegular(s) &&
            s.category !== "kuliner" &&
            s.category !== "oleh_oleh" &&
            s.best_time === "sore"
        );

      if (!afternoonSpot || d1Cursor > timeHmToMinutes("17:30")) break;
      markUsed(afternoonSpot);
      const dur = Math.min(afternoonSpot.duration_min, 105);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d1-spot-${i + 1}`,
          dayNumber: 1,
          sortOrder: d1Order++,
          dateYmd: startDate,
          startTimeHm: minutesToTimeHm(d1Cursor),
          durationMin: dur,
          timezone: tz,
          spot: afternoonSpot,
        })
      );
      d1Cursor += dur + 20;
    }

    // Day 1 Local Dinner
    const d1Dinner =
      pickBestSpot(
        arrivalCluster.spots,
        usedSpotIds,
        input.tripVibe,
        (s) =>
          isAvailableForRegular(s) &&
          s.category === "kuliner" &&
          s.best_time === "malam"
      ) ??
      pickBestSpot(
        curated.spots,
        usedSpotIds,
        input.tripVibe,
        (s) =>
          isAvailableForRegular(s) &&
          s.category === "kuliner" &&
          s.best_time === "malam"
      ) ??
      pickBestSpot(
        arrivalCluster.spots,
        usedSpotIds,
        input.tripVibe,
        (s) => isAvailableForRegular(s) && s.category === "kuliner"
      );

    const dinnerStartMin = Math.max(d1Cursor + 15, timeHmToMinutes("18:45"));
    if (d1Dinner) {
      markUsed(d1Dinner);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d1-dinner`,
          dayNumber: 1,
          sortOrder: d1Order++,
          dateYmd: startDate,
          startTimeHm: minutesToTimeHm(Math.min(dinnerStartMin, timeHmToMinutes("20:00"))),
          durationMin: Math.min(d1Dinner.duration_min, 90),
          timezone: tz,
          spot: d1Dinner,
        })
      );
    } else {
      items.push(
        makeContextualItem({
          id: `${curated.slug}-d1-dinner`,
          dayNumber: 1,
          sortOrder: d1Order++,
          title: `Makan Malam Khas ${curated.name}`,
          category: "kuliner",
          dateYmd: startDate,
          startTimeHm: minutesToTimeHm(Math.min(dinnerStartMin, timeHmToMinutes("20:00"))),
          durationMin: 90,
          timezone: tz,
          locationLabel: arrivalCluster.name,
          lat: arrivalCluster.centroidLat,
          lng: arrivalCluster.centroidLng,
          estimateIdr: 65000,
          notes: `Santap malam kuliner lokal favorit di area ${arrivalCluster.name}.`,
        })
      );
    }

    dayClusters.push({
      dayNumber: 1,
      dateYmd: startDate,
      areaCluster: arrivalCluster.name,
      themeLabel: `Kedatangan & Eksplorasi ${arrivalCluster.name}`,
      itemCount: d1Order,
    });

    // =========================================================================
    // MIDDLE DAYS (Day 2 .. N-1): Strictly Grouped by area_cluster & best_time
    // =========================================================================
    for (let day = 2; day <= days - 1; day += 1) {
      const ymd = addDaysToYmd(startDate, day - 1);
      let sortOrder = 0;

      // Pick the best cluster with remaining unused spots (preserving geographic order)
      const dayCluster =
        orderedMiddleClusters.find((c) =>
          c.spots.some(
            (s) =>
              isAvailableForRegular(s) &&
              s.category !== "oleh_oleh"
          )
        ) ??
        orderedMiddleClusters[(day - 2) % orderedMiddleClusters.length];

      const clusterPool = dayCluster.spots;
      const targetActivities =
        input.tripVibe === "santai"
          ? 4
          : input.tripVibe === "padat"
          ? 6
          : 5;

      const genZMode = isGenZVibe(input.tripVibe);

      // Slot 1: Morning (08:00 - 11:30)
      // In Gen Z / Kekinian mode: start with morning ngopi/brunch at a skena cafe, then creative space / alam
      let cursorMin = timeHmToMinutes("08:30");
      const morningSpot = genZMode
        ? pickBestSpot(
            clusterPool,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category === "kuliner" &&
              s.best_time === "pagi" &&
              (Boolean(s.is_genz_pick) ||
                s.vibe_tags.includes("ngopi_skena") ||
                s.vibe_tags.includes("kekinian"))
          ) ??
          pickBestSpot(
            curated.spots,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category === "kuliner" &&
              s.best_time === "pagi" &&
              (Boolean(s.is_genz_pick) || s.vibe_tags.includes("ngopi_skena"))
          ) ??
          pickBestSpot(
            clusterPool,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category !== "oleh_oleh" &&
              s.best_time === "pagi"
          )
        : pickBestSpot(
            clusterPool,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category !== "kuliner" &&
              s.category !== "oleh_oleh" &&
              s.best_time === "pagi"
          ) ??
          pickBestSpot(
            clusterPool,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category !== "kuliner" &&
              s.category !== "oleh_oleh"
          ) ??
          pickBestSpot(
            curated.spots,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category !== "kuliner" &&
              s.category !== "oleh_oleh" &&
              s.best_time === "pagi"
          );

      if (morningSpot) {
        markUsed(morningSpot);
        const dur = genZMode
          ? Math.min(morningSpot.duration_min, 90)
          : Math.min(morningSpot.duration_min, 180);
        items.push(
          makeSpotTripItem({
            id: `${curated.slug}-d${day}-morning-1`,
            dayNumber: day,
            sortOrder: sortOrder++,
            dateYmd: ymd,
            startTimeHm: minutesToTimeHm(cursorMin),
            durationMin: dur,
            timezone: tz,
            spot: morningSpot,
          })
        );
        cursorMin += dur + 15;
      }

      // Optional Slot 1b for "padat", "kuliner", or "kekinian/genz" (siang creative space / alam)
      if (
        (input.tripVibe === "padat" ||
          input.tripVibe === "kuliner" ||
          genZMode) &&
        cursorMin <= timeHmToMinutes("10:30")
      ) {
        const morningExtra = genZMode
          ? pickBestSpot(
              clusterPool,
              usedSpotIds,
              input.tripVibe,
              (s) =>
                isAvailableForRegular(s) &&
                s.category !== "kuliner" &&
                s.category !== "oleh_oleh" &&
                (s.best_time === "pagi" || s.best_time === "siang")
            ) ??
            pickBestSpot(
              curated.spots,
              usedSpotIds,
              input.tripVibe,
              (s) =>
                isAvailableForRegular(s) &&
                s.category !== "kuliner" &&
                s.category !== "oleh_oleh" &&
                Boolean(s.is_genz_pick)
            )
          : pickBestSpot(
              clusterPool,
              usedSpotIds,
              input.tripVibe,
              (s) =>
                isAvailableForRegular(s) &&
                s.category !== "oleh_oleh" &&
                (input.tripVibe === "kuliner"
                  ? s.category === "kuliner" || s.best_time === "pagi"
                  : s.best_time === "pagi" || s.best_time === "siang")
            );
        if (morningExtra) {
          markUsed(morningExtra);
          const dur = Math.min(morningExtra.duration_min, 105);
          items.push(
            makeSpotTripItem({
              id: `${curated.slug}-d${day}-morning-2`,
              dayNumber: day,
              sortOrder: sortOrder++,
              dateYmd: ymd,
              startTimeHm: minutesToTimeHm(cursorMin),
              durationMin: dur,
              timezone: tz,
              spot: morningExtra,
            })
          );
          cursorMin += dur + 15;
        }
      }

      // Slot 2: Lunch (kuliner) around 12:00 - 13:15
      const lunchStartMin = Math.max(cursorMin, timeHmToMinutes("12:00"));
      const lunchSpot =
        pickBestSpot(
          clusterPool,
          usedSpotIds,
          input.tripVibe,
          (s) =>
            isAvailableForRegular(s) &&
            s.category === "kuliner" &&
            (s.best_time === "siang" || s.best_time === "pagi")
        ) ??
        pickBestSpot(
          clusterPool,
          usedSpotIds,
          input.tripVibe,
          (s) => isAvailableForRegular(s) && s.category === "kuliner"
        ) ??
        pickBestSpot(
          curated.spots,
          usedSpotIds,
          input.tripVibe,
          (s) =>
            isAvailableForRegular(s) &&
            s.category === "kuliner" &&
            s.best_time === "siang"
        );

      if (lunchSpot) {
        markUsed(lunchSpot);
        const dur = Math.min(lunchSpot.duration_min, 75);
        items.push(
          makeSpotTripItem({
            id: `${curated.slug}-d${day}-lunch`,
            dayNumber: day,
            sortOrder: sortOrder++,
            dateYmd: ymd,
            startTimeHm: minutesToTimeHm(lunchStartMin),
            durationMin: dur,
            timezone: tz,
            spot: lunchSpot,
          })
        );
        cursorMin = lunchStartMin + dur + 20;
      } else {
        items.push(
          makeContextualItem({
            id: `${curated.slug}-d${day}-lunch`,
            dayNumber: day,
            sortOrder: sortOrder++,
            title: `Makan Siang Lokal Area ${dayCluster.name}`,
            category: "kuliner",
            dateYmd: ymd,
            startTimeHm: minutesToTimeHm(lunchStartMin),
            durationMin: 75,
            timezone: tz,
            locationLabel: dayCluster.name,
            lat: dayCluster.centroidLat,
            lng: dayCluster.centroidLng,
            estimateIdr: 55000,
            notes: `Istirahat makan siang di warung atau kafe sekitar ${dayCluster.name}.`,
          })
        );
        cursorMin = lunchStartMin + 95;
      }

      // Slot 3: Midday & Sunset Afternoon (13:30 - 17:30), prioritizing best_time === "sore" for sunset
      const afternoonDesired = targetActivities >= 5 ? 2 : 1;
      const preferredOrder: BestTimeSlot[][] =
        afternoonDesired === 2
          ? [
              ["siang", "pagi", "sore"],
              ["sore", "siang"],
            ]
          : [["sore", "siang", "pagi"]];

      for (let slotIdx = 0; slotIdx < afternoonDesired; slotIdx += 1) {
        if (cursorMin > timeHmToMinutes("17:00")) break;
        const isSunsetSlot = slotIdx === afternoonDesired - 1;
        const times = preferredOrder[slotIdx] ?? ["sore", "siang"];

        const chosenSpot =
          pickBestSpot(
            clusterPool,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category !== "oleh_oleh" &&
              (isSunsetSlot
                ? s.best_time === "sore"
                : s.category !== "kuliner" && times.includes(s.best_time))
          ) ??
          pickBestSpot(
            clusterPool,
            usedSpotIds,
            input.tripVibe,
            (s) =>
              isAvailableForRegular(s) &&
              s.category !== "oleh_oleh" &&
              s.category !== "kuliner"
          ) ??
          (sortOrder < 3
            ? pickBestSpot(
                curated.spots,
                usedSpotIds,
                input.tripVibe,
                (s) =>
                  isAvailableForRegular(s) &&
                  s.category !== "oleh_oleh" &&
                  s.category !== "kuliner" &&
                  (isSunsetSlot ? s.best_time === "sore" : true)
              )
            : undefined);

        if (!chosenSpot) break;
        markUsed(chosenSpot);
        const startMin =
          isSunsetSlot && chosenSpot.best_time === "sore"
            ? Math.max(cursorMin, timeHmToMinutes("15:30"))
            : Math.max(cursorMin, timeHmToMinutes("13:30"));
        const dur = Math.min(chosenSpot.duration_min, 120);
        items.push(
          makeSpotTripItem({
            id: `${curated.slug}-d${day}-afternoon-${slotIdx + 1}`,
            dayNumber: day,
            sortOrder: sortOrder++,
            dateYmd: ymd,
            startTimeHm: minutesToTimeHm(startMin),
            durationMin: dur,
            timezone: tz,
            spot: chosenSpot,
          })
        );
        cursorMin = startMin + dur + 20;
      }

      // Slot 4: Evening Dinner (kuliner malam)
      const dinnerSpot =
        pickBestSpot(
          clusterPool,
          usedSpotIds,
          input.tripVibe,
          (s) =>
            isAvailableForRegular(s) &&
            s.category === "kuliner" &&
            s.best_time === "malam"
        ) ??
        pickBestSpot(
          curated.spots,
          usedSpotIds,
          input.tripVibe,
          (s) =>
            isAvailableForRegular(s) &&
            s.category === "kuliner" &&
            s.best_time === "malam"
        ) ??
        pickBestSpot(
          curated.spots,
          usedSpotIds,
          input.tripVibe,
          (s) => isAvailableForRegular(s) && s.category === "kuliner"
        );

      const dinnerStartMin = Math.max(cursorMin + 15, timeHmToMinutes("18:30"));
      if (dinnerSpot) {
        markUsed(dinnerSpot);
        items.push(
          makeSpotTripItem({
            id: `${curated.slug}-d${day}-dinner`,
            dayNumber: day,
            sortOrder: sortOrder++,
            dateYmd: ymd,
            startTimeHm: minutesToTimeHm(Math.min(dinnerStartMin, timeHmToMinutes("20:00"))),
            durationMin: Math.min(dinnerSpot.duration_min, 90),
            timezone: tz,
            spot: dinnerSpot,
          })
        );
      } else {
        items.push(
          makeContextualItem({
            id: `${curated.slug}-d${day}-dinner`,
            dayNumber: day,
            sortOrder: sortOrder++,
            title: `Makan Malam & Santai Area ${dayCluster.name}`,
            category: "kuliner",
            dateYmd: ymd,
            startTimeHm: minutesToTimeHm(Math.min(dinnerStartMin, timeHmToMinutes("20:00"))),
            durationMin: 90,
            timezone: tz,
            locationLabel: dayCluster.name,
            lat: dayCluster.centroidLat,
            lng: dayCluster.centroidLng,
            estimateIdr: 70000,
            notes: `Santap malam hangat untuk menutup eksplorasi kawasan ${dayCluster.name}.`,
          })
        );
      }

      dayClusters.push({
        dayNumber: day,
        dateYmd: ymd,
        areaCluster: dayCluster.name,
        themeLabel: genZMode
          ? `Ngopi, Skena & Golden Hour ${dayCluster.name}`
          : `Eksplorasi ${dayCluster.name}`,
        itemCount: sortOrder,
      });
    }

    // =========================================================================
    // LAST DAY (Day N): Relaxed Morning + Oleh-Oleh + Check-out + Return Transport
    // =========================================================================
    const lastYmd = addDaysToYmd(startDate, days - 1);
    let lastOrder = 0;

    const lastMorningSpot =
      pickBestSpot(
        arrivalCluster.spots,
        usedSpotIds,
        input.tripVibe,
        (s) =>
          isAvailableForRegular(s) &&
          s.category !== "oleh_oleh" &&
          (s.best_time === "pagi" || s.vibe_tags.includes("santai"))
      ) ??
      pickBestSpot(
        arrivalCluster.spots,
        usedSpotIds,
        input.tripVibe,
        (s) => isAvailableForRegular(s) && s.category !== "oleh_oleh"
      ) ??
      pickBestSpot(
        curated.spots,
        usedSpotIds,
        input.tripVibe,
        (s) =>
          isAvailableForRegular(s) &&
          s.category !== "oleh_oleh" &&
          s.duration_min <= 120
      );

    if (lastMorningSpot) {
      markUsed(lastMorningSpot);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d${days}-morning`,
          dayNumber: days,
          sortOrder: lastOrder++,
          dateYmd: lastYmd,
          startTimeHm: "08:30",
          durationMin: Math.min(lastMorningSpot.duration_min, 100),
          timezone: tz,
          spot: lastMorningSpot,
        })
      );
    } else {
      items.push(
        makeContextualItem({
          id: `${curated.slug}-d${days}-morning`,
          dayNumber: days,
          sortOrder: lastOrder++,
          title: `Sarapan & Kopi Pagi Santai ${arrivalCluster.name}`,
          category: "kuliner",
          dateYmd: lastYmd,
          startTimeHm: "08:30",
          durationMin: 90,
          timezone: tz,
          locationLabel: arrivalCluster.name,
          lat: arrivalCluster.centroidLat,
          lng: arrivalCluster.centroidLng,
          estimateIdr: 45000,
          notes: "Nikmati pagi terakhir dengan santai di sekitar penginapan.",
        })
      );
    }

    // Oleh-oleh spot
    if (reservedOlehOleh && !usedSpotIds.has(reservedOlehOleh.id)) {
      markUsed(reservedOlehOleh);
      items.push(
        makeSpotTripItem({
          id: `${curated.slug}-d${days}-oleh-oleh`,
          dayNumber: days,
          sortOrder: lastOrder++,
          dateYmd: lastYmd,
          startTimeHm: "10:25",
          durationMin: Math.min(reservedOlehOleh.duration_min, 65),
          timezone: tz,
          spot: reservedOlehOleh,
        })
      );
    } else {
      items.push(
        makeContextualItem({
          id: `${curated.slug}-d${days}-oleh-oleh`,
          dayNumber: days,
          sortOrder: lastOrder++,
          title: `Belanja Oleh-Oleh Khas ${curated.name}`,
          category: "bebas",
          dateYmd: lastYmd,
          startTimeHm: "10:25",
          durationMin: 60,
          timezone: tz,
          locationLabel: arrivalCluster.name,
          lat: arrivalCluster.centroidLat,
          lng: arrivalCluster.centroidLng,
          estimateIdr: 95000,
          notes: `Siapkan buah tangan khas ${curated.province} sebelum menuju keberangkatan pulang.`,
        })
      );
    }

    // Check-out
    items.push(
      makeContextualItem({
        id: `${curated.slug}-d${days}-checkout`,
        dayNumber: days,
        sortOrder: lastOrder++,
        title: "Check-out Penginapan & Menuju Titik Pulang",
        category: "hotel",
        dateYmd: lastYmd,
        startTimeHm: "11:45",
        durationMin: 75,
        timezone: tz,
        locationLabel: arrivalCluster.name,
        lat: arrivalCluster.centroidLat,
        lng: arrivalCluster.centroidLng,
        notes: "Pastikan seluruh barang, dokumen, dan oleh-oleh aman sebelum check-out.",
      })
    );

    // Return Transport
    items.push(
      buildTransportItem({
        id: `${curated.slug}-d${days}-return`,
        dayNumber: days,
        sortOrder: lastOrder++,
        direction: "return",
        origin: input.origin,
        destination,
        mode: chosenTransport.mode,
        modeLabel: chosenTransport.label,
        dateYmd: lastYmd,
        departureTimeHm: "14:00",
        durationMinutes: chosenTransport.duration_minutes,
        pricePerPaxOneWay: oneWayPricePerPax,
        officialUrl: chosenTransport.officialUrl,
      }).item
    );

    dayClusters.push({
      dayNumber: days,
      dateYmd: lastYmd,
      areaCluster: arrivalCluster.name,
      themeLabel: "Santai Pagi, Oleh-Oleh & Kepulangan",
      itemCount: lastOrder,
    });
  }

  // Remaining recommended spots for 1-click add/swap in UI
  const unusedRecommendedSpots = curated.spots
    .filter((spot) => !usedSpotIds.has(spot.id))
    .sort(
      (a, b) =>
        scoreSpotForVibe(b, input.tripVibe) - scoreSpotForVibe(a, input.tripVibe)
    );

  // Compute detailed 6-category budget synchronized with active itinerary items
  const budget = calculateDetailedTripBudget({
    origin: input.origin,
    destination: curated,
    days,
    pax,
    stayStyle: input.stayStyle,
    season,
    transportMode: chosenTransport.mode,
    items,
  });

  return {
    origin: input.origin,
    destination,
    curatedDestination: curated,
    days,
    pax,
    stayStyle: input.stayStyle,
    tripVibe: input.tripVibe,
    startDate,
    transportMode: chosenTransport.mode,
    items,
    selected_spots: selectedSpots,
    unused_recommended_spots: unusedRecommendedSpots,
    day_clusters: dayClusters,
    budget,
  };
}
