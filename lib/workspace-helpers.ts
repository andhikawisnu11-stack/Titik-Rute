import type { CuratedSpot, SpotCategory } from "./data/destinations/types";
import {
  addDaysToYmd,
  calculateDurationMinutes,
  formatDurationLabel,
  getTimezoneShiftLabel,
  localWallTimeToUtcIso,
} from "./timezone";
import type { TransportOptionComparison } from "./trip-budget-engine";
import type {
  IanaTimezone,
  ItemCategory,
  TransportMode,
  TripItem,
  TripOrigin,
} from "./types/trip";

function addMinutesIso(utcIso: string, minutes: number): string {
  const ms = Date.parse(utcIso);
  if (Number.isNaN(ms)) return utcIso;
  return new Date(ms + Math.round(minutes) * 60000).toISOString();
}

export function mapCuratedCategoryToItemCategory(
  cat: SpotCategory
): ItemCategory {
  if (cat === "kuliner") return "kuliner";
  if (cat === "oleh_oleh") return "bebas";
  return "wisata";
}

function defaultStartTimeForSpot(
  spot: CuratedSpot,
  existingOnDay: TripItem[]
): string {
  const byBestTime: Record<CuratedSpot["best_time"], string> = {
    pagi: "09:00",
    siang: "12:30",
    sore: "15:30",
    malam: "19:00",
  };
  if (existingOnDay.length === 0) return byBestTime[spot.best_time];

  // Try to place sensibly after existing non-return items
  const nonReturn = existingOnDay.filter(
    (item) =>
      !(
        item.category === "transport" &&
        item.title.toLowerCase().includes("pulang")
      )
  );
  if (nonReturn.length === 0) return byBestTime[spot.best_time];
  return byBestTime[spot.best_time];
}

export function buildTripItemFromSpot(params: {
  spot: CuratedSpot;
  dayNumber: number;
  existingItems: TripItem[];
  startDate: string;
  timezone: IanaTimezone;
}): TripItem {
  const { spot, dayNumber, existingItems, startDate, timezone } = params;
  const sameDay = existingItems
    .filter((i) => i.dayNumber === dayNumber)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const dateYmd = addDaysToYmd(startDate, dayNumber - 1);
  const startHm = defaultStartTimeForSpot(spot, sameDay);
  const startUtcIso = localWallTimeToUtcIso(dateYmd, startHm, timezone);
  const endUtcIso = addMinutesIso(startUtcIso, Math.min(spot.duration_min, 180));

  const totalPerPaxEstimate =
    spot.ticket_idr + spot.activity_addon_idr + spot.avg_spend_idr;

  return {
    id: `spot-${spot.id}-${Date.now()}`,
    dayNumber,
    sortOrder: sameDay.length,
    title: spot.name,
    category: mapCuratedCategoryToItemCategory(spot.category),
    startUtcIso,
    endUtcIso,
    timezone,
    locationLabel: spot.area_cluster,
    lat: spot.lat,
    lng: spot.lng,
    estimateIdr: totalPerPaxEstimate,
    costBreakdown: {
      ticketIdr: spot.ticket_idr,
      avgSpendIdr: spot.avg_spend_idr,
      parkingIdr: spot.parking_idr,
      activityAddonIdr: spot.activity_addon_idr,
      priceNote: spot.price_note,
      spotCategory: spot.category,
    },
    notes: `${spot.short_desc} Tip: ${spot.insider_tip}`,
  };
}

export function swapTripItemWithSpot(
  item: TripItem,
  newSpot: CuratedSpot
): TripItem {
  const endUtcIso = addMinutesIso(
    item.startUtcIso,
    Math.min(newSpot.duration_min, 180)
  );
  return {
    ...item,
    title: newSpot.name,
    category: mapCuratedCategoryToItemCategory(newSpot.category),
    endUtcIso,
    locationLabel: newSpot.area_cluster,
    lat: newSpot.lat,
    lng: newSpot.lng,
    estimateIdr:
      newSpot.ticket_idr + newSpot.activity_addon_idr + newSpot.avg_spend_idr,
    costBreakdown: {
      ticketIdr: newSpot.ticket_idr,
      avgSpendIdr: newSpot.avg_spend_idr,
      parkingIdr: newSpot.parking_idr,
      activityAddonIdr: newSpot.activity_addon_idr,
      priceNote: newSpot.price_note,
      spotCategory: newSpot.category,
    },
    notes: `${newSpot.short_desc} Tip: ${newSpot.insider_tip}`,
  };
}

function buildEndpointLabel(hub: TripOrigin, mode: TransportMode): string {
  if (mode === "pesawat" && hub.nearest_airport_iata) {
    return `${hub.name} (${hub.nearest_airport_iata})`;
  }
  if (mode === "kai" && hub.nearest_station_name) {
    return `Stasiun ${hub.nearest_station_name}`;
  }
  return hub.name;
}

export function applyTransportModeToItems(params: {
  items: TripItem[];
  origin: TripOrigin;
  destination: TripOrigin;
  startDate: string;
  daysCount: number;
  mode: TransportMode;
  option: TransportOptionComparison;
}): TripItem[] {
  const { items, origin, destination, startDate, daysCount, mode, option } =
    params;

  const oneWayEstimate = Math.round(option.price_per_pax_pp / 2);
  const durationMin = Math.max(30, option.duration_minutes);

  const outboundShift = getTimezoneShiftLabel(
    origin.timezone,
    destination.timezone
  );
  const returnShift = getTimezoneShiftLabel(
    destination.timezone,
    origin.timezone
  );

  const originEp = buildEndpointLabel(origin, mode);
  const destEp = buildEndpointLabel(destination, mode);

  let updatedOutbound = false;
  let updatedReturn = false;

  const next = items.map((item) => {
    if (item.category !== "transport") return item;

    const isReturnLeg =
      (daysCount > 1 && item.dayNumber === daysCount) ||
      item.title.toLowerCase().includes("pulang");

    if (!isReturnLeg && !updatedOutbound && item.dayNumber === 1) {
      updatedOutbound = true;
      const startUtcIso = localWallTimeToUtcIso(
        startDate,
        "07:30",
        origin.timezone
      );
      const endUtcIso = addMinutesIso(startUtcIso, durationMin);
      const actualMin = calculateDurationMinutes(startUtcIso, endUtcIso);
      return {
        ...item,
        title: `${option.label}: ${origin.name} → ${destination.name}`,
        startUtcIso,
        endUtcIso,
        timezone: destination.timezone,
        locationLabel: destEp,
        lat: destination.lat !== 0 ? destination.lat : item.lat,
        lng: destination.lng !== 0 ? destination.lng : item.lng,
        estimateIdr: oneWayEstimate,
        notes: [
          `Estimasi durasi ${formatDurationLabel(actualMin)}`,
          ...(outboundShift ? [`beda zona waktu ${outboundShift}`] : []),
          option.note,
        ].join(" · "),
        transport: {
          ...item.transport,
          mode,
          originLabel: originEp,
          originTimezone: origin.timezone,
          originLat: origin.lat !== 0 ? origin.lat : undefined,
          originLng: origin.lng !== 0 ? origin.lng : undefined,
          destinationLabel: destEp,
          destinationTimezone: destination.timezone,
          destinationLat: destination.lat !== 0 ? destination.lat : undefined,
          destinationLng: destination.lng !== 0 ? destination.lng : undefined,
          officialUrl: option.officialUrl,
        },
      };
    }

    if (isReturnLeg && !updatedReturn) {
      updatedReturn = true;
      const lastYmd = addDaysToYmd(startDate, daysCount - 1);
      const startUtcIso = localWallTimeToUtcIso(
        lastYmd,
        daysCount === 1 ? "18:00" : "14:00",
        destination.timezone
      );
      const endUtcIso = addMinutesIso(startUtcIso, durationMin);
      const actualMin = calculateDurationMinutes(startUtcIso, endUtcIso);
      return {
        ...item,
        title: `${option.label} Pulang: ${destination.name} → ${origin.name}`,
        startUtcIso,
        endUtcIso,
        timezone: origin.timezone,
        locationLabel: originEp,
        lat: origin.lat !== 0 ? origin.lat : item.lat,
        lng: origin.lng !== 0 ? origin.lng : item.lng,
        estimateIdr: oneWayEstimate,
        notes: [
          `Estimasi durasi ${formatDurationLabel(actualMin)}`,
          ...(returnShift ? [`beda zona waktu ${returnShift}`] : []),
          "Tiba di titik keberangkatan 60–90 menit sebelumnya.",
        ].join(" · "),
        transport: {
          ...item.transport,
          mode,
          originLabel: destEp,
          originTimezone: destination.timezone,
          originLat: destination.lat !== 0 ? destination.lat : undefined,
          originLng: destination.lng !== 0 ? destination.lng : undefined,
          destinationLabel: originEp,
          destinationTimezone: origin.timezone,
          destinationLat: origin.lat !== 0 ? origin.lat : undefined,
          destinationLng: origin.lng !== 0 ? origin.lng : undefined,
          officialUrl: option.officialUrl,
        },
      };
    }

    return item;
  });

  return next;
}
