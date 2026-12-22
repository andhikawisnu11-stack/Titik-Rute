import {
  createCustomOrigin,
  findOriginHubByCodeOrName,
} from "./origin-hubs";
import { ROUTE_TEMPLATES } from "./route-templates";
import { computeEqualSplits } from "../split-bill";
import {
  addDaysToYmd,
  localWallTimeToUtcIso,
  shortToIanaTimezone,
} from "../timezone";
import type {
  CostTierKey,
  FuelRegionKey,
  IanaTimezone,
  StayStyle,
  TripDraft,
  TripItem,
  TripMember,
  TripOrigin,
} from "../types/trip";

const DEFAULT_NAMES = ["Raka", "Dina", "Bima", "Sari"];

function buildMembers(count: number): TripMember[] {
  const safeCount = Math.max(1, Math.min(4, Math.round(count)));
  return Array.from({ length: safeCount }, (_, idx) => ({
    id: `m-${idx + 1}`,
    name: DEFAULT_NAMES[idx] ?? `Teman ${idx + 1}`,
    role: idx === 0 ? "owner" : "editor",
  }));
}

function defaultStartDate(): string {
  return "2026-12-26";
}

function makeItem(
  dayNumber: number,
  sortOrder: number,
  partial: Omit<TripItem, "dayNumber" | "sortOrder">
): TripItem {
  return { dayNumber, sortOrder, ...partial };
}

function resolveTierAndFuel(destination: string): {
  timezone: IanaTimezone;
  costTier: CostTierKey;
  fuelRegion: FuelRegionKey;
} {
  const lower = destination.toLowerCase();
  if (lower.includes("raja ampat") || lower.includes("papua") || lower.includes("sorong") || lower.includes("maluku")) {
    return {
      timezone: "Asia/Jayapura",
      costTier: "tier_bahari_premium",
      fuelRegion: "maluku_papua",
    };
  }
  if (lower.includes("bajo") || lower.includes("komodo") || lower.includes("bali") || lower.includes("lombok") || lower.includes("penida")) {
    return {
      timezone: "Asia/Makassar",
      costTier: lower.includes("bajo") || lower.includes("komodo")
        ? "tier_bahari_premium"
        : "tier_wisata_populer",
      fuelRegion: "jawa_bali_nusa",
    };
  }
  if (lower.includes("makassar") || lower.includes("toraja") || lower.includes("balikpapan") || lower.includes("manado")) {
    return {
      timezone: "Asia/Makassar",
      costTier: "tier_menengah",
      fuelRegion: "sumatera_kalimantan_sulawesi",
    };
  }
  if (lower.includes("medan") || lower.includes("toba") || lower.includes("padang") || lower.includes("belitung")) {
    return {
      timezone: "Asia/Jakarta",
      costTier: "tier_menengah",
      fuelRegion: "sumatera_kalimantan_sulawesi",
    };
  }
  if (lower.includes("jogja") || lower.includes("yogyakarta") || lower.includes("solo") || lower.includes("bandung") || lower.includes("semarang")) {
    return {
      timezone: "Asia/Jakarta",
      costTier: "tier_ekonomis",
      fuelRegion: "jawa_bali_nusa",
    };
  }
  return {
    timezone: "Asia/Jakarta",
    costTier: "tier_menengah",
    fuelRegion: "jawa_bali_nusa",
  };
}

function buildLabuanBajoItems(
  startDate: string,
  origin?: TripOrigin | null
): TripItem[] {
  const d1 = startDate;
  const d2 = addDaysToYmd(startDate, 1);
  const d3 = addDaysToYmd(startDate, 2);
  const d4 = addDaysToYmd(startDate, 3);

  const originName = origin?.name ?? "Kota asal";
  const originTz: IanaTimezone = origin?.timezone ?? "Asia/Makassar";

  return [
    makeItem(1, 0, {
      id: "lbj-1",
      title: origin
        ? `Perjalanan ${originName} ke Labuan Bajo`
        : "Perjalanan menuju Labuan Bajo",
      category: "transport",
      startUtcIso: localWallTimeToUtcIso(d1, "10:00", originTz),
      endUtcIso: localWallTimeToUtcIso(d1, "13:20", "Asia/Makassar"),
      timezone: "Asia/Makassar",
      locationLabel: "Bandara Komodo (LBJ)",
      lat: -8.4867,
      lng: 119.8891,
      estimateIdr: 1850000,
      notes: origin
        ? "Tiba siang WITA, langsung menuju penginapan di sekitar dermaga."
        : "Pilih kota asalmu untuk menyesuaikan jadwal & estimasi tiket berangkat.",
      transport: {
        mode: "pesawat",
        originLabel: origin
          ? `${origin.name}${origin.nearest_airport_iata ? ` (${origin.nearest_airport_iata})` : ""}`
          : "Pilih kota asal",
        originTimezone: originTz,
        originLat: origin && origin.lat !== 0 ? origin.lat : undefined,
        originLng: origin && origin.lng !== 0 ? origin.lng : undefined,
        destinationLabel: "Labuan Bajo (LBJ)",
        destinationTimezone: "Asia/Makassar",
        destinationLat: -8.4867,
        destinationLng: 119.8891,
        carrierName: undefined,
        officialUrl: "https://www.traveloka.com/id-id/flight",
      },
    }),
    makeItem(1, 1, {
      id: "lbj-2",
      title: "Check-in & istirahat siang",
      category: "hotel",
      startUtcIso: localWallTimeToUtcIso(d1, "14:15", "Asia/Makassar"),
      endUtcIso: localWallTimeToUtcIso(d1, "16:00", "Asia/Makassar"),
      timezone: "Asia/Makassar",
      locationLabel: "Kawasan Soekarno Hatta, Labuan Bajo",
      lat: -8.4964,
      lng: 119.8768,
      estimateIdr: 950000,
    }),
    makeItem(1, 2, {
      id: "lbj-3",
      title: "Sunset Bukit Sylvia & makan malam seafood",
      category: "kuliner",
      startUtcIso: localWallTimeToUtcIso(d1, "17:00", "Asia/Makassar"),
      endUtcIso: localWallTimeToUtcIso(d1, "20:00", "Asia/Makassar"),
      timezone: "Asia/Makassar",
      locationLabel: "Bukit Sylvia & Kampung Ujung",
      lat: -8.4743,
      lng: 119.8726,
      estimateIdr: 220000,
    }),
    makeItem(2, 0, {
      id: "lbj-4",
      title: "Trekking pagi Pulau Padar",
      category: "wisata",
      startUtcIso: localWallTimeToUtcIso(d2, "05:30", "Asia/Makassar"),
      endUtcIso: localWallTimeToUtcIso(d2, "08:30", "Asia/Makassar"),
      timezone: "Asia/Makassar",
      locationLabel: "Pulau Padar, TN Komodo",
      lat: -8.6512,
      lng: 119.5858,
      estimateIdr: 150000,
      notes: "Bawa air minum minimal 1 liter dan sepatu ringan.",
    }),
    makeItem(2, 1, {
      id: "lbj-5",
      title: "Snorkeling Pink Beach & makan siang di kapal",
      category: "wisata",
      startUtcIso: localWallTimeToUtcIso(d2, "10:00", "Asia/Makassar"),
      endUtcIso: localWallTimeToUtcIso(d2, "13:30", "Asia/Makassar"),
      timezone: "Asia/Makassar",
      locationLabel: "Long Beach (Pink Beach)",
      lat: -8.6134,
      lng: 119.5469,
    }),
    makeItem(3, 0, {
      id: "lbj-6",
      title: "Kunjungan Pulau Rinca & Manta Point",
      category: "wisata",
      startUtcIso: localWallTimeToUtcIso(d3, "07:30", "Asia/Makassar"),
      endUtcIso: localWallTimeToUtcIso(d3, "13:00", "Asia/Makassar"),
      timezone: "Asia/Makassar",
      locationLabel: "Pulau Rinca",
      lat: -8.6584,
      lng: 119.6716,
    }),
    makeItem(4, 0, {
      id: "lbj-7",
      title: "Kopi pagi & beli oleh-oleh sebelum ke bandara",
      category: "kuliner",
      startUtcIso: localWallTimeToUtcIso(d4, "08:30", "Asia/Makassar"),
      endUtcIso: localWallTimeToUtcIso(d4, "10:30", "Asia/Makassar"),
      timezone: "Asia/Makassar",
      locationLabel: "Jalan Soekarno Hatta",
      lat: -8.494,
      lng: 119.878,
    }),
  ];
}

function buildJogjaSoloItems(
  startDate: string,
  origin?: TripOrigin | null
): TripItem[] {
  const d1 = startDate;
  const d2 = addDaysToYmd(startDate, 1);
  const d3 = addDaysToYmd(startDate, 2);

  const originTz: IanaTimezone = origin?.timezone ?? "Asia/Jakarta";
  const hasKai = Boolean(origin?.island_group === "jawa" && origin?.nearest_station_name);
  const mode = hasKai ? "kai" : origin && origin.island_group !== "jawa" ? "pesawat" : "darat";

  return [
    makeItem(1, 0, {
      id: "jog-1",
      title: origin
        ? `Perjalanan ${origin.name} ke Yogyakarta`
        : "Perjalanan menuju Yogyakarta",
      category: "transport",
      startUtcIso: localWallTimeToUtcIso(d1, "06:40", originTz),
      endUtcIso: localWallTimeToUtcIso(d1, "13:15", "Asia/Jakarta"),
      timezone: "Asia/Jakarta",
      locationLabel: "Stasiun Yogyakarta (Tugu)",
      lat: -7.7892,
      lng: 110.3635,
      estimateIdr: 420000,
      transport: {
        mode,
        originLabel: origin?.name ?? "Pilih kota asal",
        originTimezone: originTz,
        originLat: origin && origin.lat !== 0 ? origin.lat : undefined,
        originLng: origin && origin.lng !== 0 ? origin.lng : undefined,
        destinationLabel: "Yogyakarta (YK / YIA)",
        destinationTimezone: "Asia/Jakarta",
        destinationLat: -7.7892,
        destinationLng: 110.3635,
        officialUrl: hasKai
          ? "https://booking.kai.id"
          : "https://www.traveloka.com/id-id/flight",
      },
    }),
    makeItem(1, 1, {
      id: "jog-2",
      title: "Makan siang gudeg & kopi Kotabaru",
      category: "kuliner",
      startUtcIso: localWallTimeToUtcIso(d1, "14:00", "Asia/Jakarta"),
      endUtcIso: localWallTimeToUtcIso(d1, "16:00", "Asia/Jakarta"),
      timezone: "Asia/Jakarta",
      locationLabel: "Kotabaru, Yogyakarta",
      lat: -7.7867,
      lng: 110.3749,
      estimateIdr: 85000,
    }),
    makeItem(2, 0, {
      id: "jog-3",
      title: "Sunrise Candi Prambanan",
      category: "wisata",
      startUtcIso: localWallTimeToUtcIso(d2, "06:00", "Asia/Jakarta"),
      endUtcIso: localWallTimeToUtcIso(d2, "09:00", "Asia/Jakarta"),
      timezone: "Asia/Jakarta",
      locationLabel: "Candi Prambanan",
      lat: -7.752,
      lng: 110.4915,
      estimateIdr: 50000,
    }),
    makeItem(2, 1, {
      id: "jog-4",
      title: "KRL Jogja ke Solo & kuliner Pasar Gede",
      category: "kuliner",
      startUtcIso: localWallTimeToUtcIso(d2, "11:00", "Asia/Jakarta"),
      endUtcIso: localWallTimeToUtcIso(d2, "15:30", "Asia/Jakarta"),
      timezone: "Asia/Jakarta",
      locationLabel: "Pasar Gede Harjonagoro, Solo",
      lat: -7.5698,
      lng: 110.8313,
      estimateIdr: 90000,
    }),
    makeItem(3, 0, {
      id: "jog-5",
      title: "Belanja batik & persiapan kereta pulang",
      category: "bebas",
      startUtcIso: localWallTimeToUtcIso(d3, "09:00", "Asia/Jakarta"),
      endUtcIso: localWallTimeToUtcIso(d3, "12:00", "Asia/Jakarta"),
      timezone: "Asia/Jakarta",
      locationLabel: "Kampung Batik Laweyan / Malioboro",
      lat: -7.7926,
      lng: 110.3658,
    }),
  ];
}

function buildRajaAmpatItems(startDate: string): TripItem[] {
  const d1 = startDate;
  const d2 = addDaysToYmd(startDate, 1);
  const d3 = addDaysToYmd(startDate, 2);

  return [
    makeItem(1, 0, {
      id: "rja-1",
      title: "Penerbangan Makassar ke Sorong",
      category: "transport",
      startUtcIso: localWallTimeToUtcIso(d1, "08:15", "Asia/Makassar"),
      endUtcIso: localWallTimeToUtcIso(d1, "11:30", "Asia/Jayapura"),
      timezone: "Asia/Jayapura",
      locationLabel: "Bandara DEO Sorong (SOQ)",
      lat: -0.8919,
      lng: 131.2899,
      estimateIdr: 1950000,
      transport: {
        mode: "pesawat",
        originLabel: "Makassar (UPG)",
        originTimezone: "Asia/Makassar",
        destinationLabel: "Sorong (SOQ)",
        destinationTimezone: "Asia/Jayapura",
        carrierName: "Garuda / Batik Air (contoh)",
        officialUrl: "https://www.traveloka.com/id-id/flight",
      },
    }),
    makeItem(1, 1, {
      id: "rja-2",
      title: "Kapal cepat Sorong ke Waisai",
      category: "transport",
      startUtcIso: localWallTimeToUtcIso(d1, "14:00", "Asia/Jayapura"),
      endUtcIso: localWallTimeToUtcIso(d1, "16:00", "Asia/Jayapura"),
      timezone: "Asia/Jayapura",
      locationLabel: "Pelabuhan Waisai",
      lat: -0.4326,
      lng: 130.8229,
      estimateIdr: 250000,
      transport: {
        mode: "kapal",
        originLabel: "Pelabuhan Rakyat Sorong",
        originTimezone: "Asia/Jayapura",
        destinationLabel: "Pelabuhan Waisai",
        destinationTimezone: "Asia/Jayapura",
        carrierName: "Bahari Express",
        officialUrl: "https://www.ferizy.com",
      },
    }),
    makeItem(2, 0, {
      id: "rja-3",
      title: "Puncak Wayag & laguna karst",
      category: "wisata",
      startUtcIso: localWallTimeToUtcIso(d2, "07:00", "Asia/Jayapura"),
      endUtcIso: localWallTimeToUtcIso(d2, "14:30", "Asia/Jayapura"),
      timezone: "Asia/Jayapura",
      locationLabel: "Kepulauan Wayag",
      lat: 0.1684,
      lng: 130.0365,
    }),
    makeItem(3, 0, {
      id: "rja-4",
      title: "Piaynemo & Desa Wisata Arborek",
      category: "wisata",
      startUtcIso: localWallTimeToUtcIso(d3, "08:00", "Asia/Jayapura"),
      endUtcIso: localWallTimeToUtcIso(d3, "15:00", "Asia/Jayapura"),
      timezone: "Asia/Jayapura",
      locationLabel: "Piaynemo, Raja Ampat",
      lat: -0.5625,
      lng: 130.268,
    }),
  ];
}

function buildGenericItems(
  destination: string,
  daysCount: number,
  startDate: string,
  timezone: IanaTimezone,
  origin?: TripOrigin | null
): TripItem[] {
  const items: TripItem[] = [];
  const originTz: IanaTimezone = origin?.timezone ?? timezone;
  items.push(
    makeItem(1, 0, {
      id: "gen-1",
      title: origin
        ? `Perjalanan ${origin.name} ke ${destination}`
        : `Perjalanan menuju ${destination}`,
      category: "transport",
      startUtcIso: localWallTimeToUtcIso(startDate, "08:00", originTz),
      endUtcIso: localWallTimeToUtcIso(startDate, "11:15", timezone),
      timezone,
      locationLabel: destination,
      transport: {
        mode: origin && origin.timezone === timezone ? "darat" : "pesawat",
        originLabel: origin?.name ?? "Pilih kota asal",
        originTimezone: originTz,
        originLat: origin && origin.lat !== 0 ? origin.lat : undefined,
        originLng: origin && origin.lng !== 0 ? origin.lng : undefined,
        destinationLabel: destination,
        destinationTimezone: timezone,
      },
    })
  );
  items.push(
    makeItem(1, 1, {
      id: "gen-2",
      title: `Check-in penginapan & makan siang ${destination}`,
      category: "hotel",
      startUtcIso: localWallTimeToUtcIso(startDate, "13:00", timezone),
      endUtcIso: localWallTimeToUtcIso(startDate, "15:00", timezone),
      timezone,
      locationLabel: `Pusat ${destination}`,
    })
  );
  for (let day = 2; day <= daysCount; day += 1) {
    const ymd = addDaysToYmd(startDate, day - 1);
    items.push(
      makeItem(day, 0, {
        id: `gen-${day}-1`,
        title:
          day === daysCount
            ? `Sarapan santai & perjalanan pulang`
            : `Eksplor titik utama hari ${day}`,
        category: day === daysCount ? "bebas" : "wisata",
        startUtcIso: localWallTimeToUtcIso(ymd, "09:00", timezone),
        endUtcIso: localWallTimeToUtcIso(ymd, "12:00", timezone),
        timezone,
        locationLabel: destination,
      })
    );
  }
  return items;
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
  date?: string;
  origin?: TripOrigin | null;
}): TripDraft {
  const resolvedOrigin: TripOrigin | null =
    input.origin ??
    findOriginHubByCodeOrName(input.from) ??
    findOriginHubByCodeOrName(input.fromName) ??
    (input.fromName?.trim()
      ? createCustomOrigin(
          input.fromName.trim(),
          input.fromTz === "Asia/Makassar" || input.fromTz === "Asia/Jayapura"
            ? input.fromTz
            : "Asia/Jakarta"
        )
      : null);

  const matchedTemplate = input.templateSlug
    ? ROUTE_TEMPLATES.find((r) => r.slug === input.templateSlug)
    : undefined;

  const destination = matchedTemplate?.title || input.to?.trim() || "Labuan Bajo";
  const resolved = resolveTierAndFuel(destination);
  const timezone = matchedTemplate
    ? shortToIanaTimezone(matchedTemplate.timezone)
    : resolved.timezone;
  const parsedDays = Number.parseInt(input.days || "", 10);
  const daysCount = matchedTemplate
    ? matchedTemplate.days
    : Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 14
    ? parsedDays
    : 4;
  const parsedPax = Number.parseInt(input.pax || "", 10);
  const members = buildMembers(Number.isFinite(parsedPax) ? parsedPax : 4);
  const validStays: StayStyle[] = ["backpacker", "budget", "mid", "resort"];
  const stayStyle: StayStyle = matchedTemplate
    ? matchedTemplate.stayDefault
    : validStays.includes(input.stay as StayStyle)
    ? (input.stay as StayStyle)
    : "mid";
  const startDate =
    input.date && /^\d{4}-\d{2}-\d{2}$/.test(input.date)
      ? input.date
      : defaultStartDate();

  let items: TripItem[];
  if (matchedTemplate?.slug === "labuan-bajo-4h3m" || (!matchedTemplate && destination.toLowerCase().includes("bajo"))) {
    items = buildLabuanBajoItems(startDate, resolvedOrigin);
  } else if (matchedTemplate?.slug === "yogyakarta-solo-3h2m" || (!matchedTemplate && destination.toLowerCase().includes("jogja"))) {
    items = buildJogjaSoloItems(startDate, resolvedOrigin);
  } else if (matchedTemplate?.slug === "raja-ampat-5h4m") {
    items = buildRajaAmpatItems(startDate);
  } else {
    items = buildGenericItems(destination, daysCount, startDate, timezone, resolvedOrigin);
  }

  const allIds = members.map((m) => m.id);
  const expenses = [
    {
      id: "exp-1",
      title: `Uang muka penginapan ${destination}`,
      category: "hotel" as const,
      payerId: members[0].id,
      amountIdr: 1800000,
      splitMode: "equal" as const,
      participantIds: allIds,
      splits: computeEqualSplits(1800000, allIds),
      createdAtIso: new Date().toISOString(),
    },
    ...(members.length >= 2
      ? [
          {
            id: "exp-2",
            title: "Transport lokal & makan bersama hari 1",
            category: "kuliner" as const,
            payerId: members[1].id,
            amountIdr: 455000,
            splitMode: "equal" as const,
            participantIds: allIds,
            splits: computeEqualSplits(455000, allIds),
            createdAtIso: new Date().toISOString(),
          },
        ]
      : []),
  ];

  const checklist = [
    {
      id: "chk-1",
      title: "KTP / identitas asli setiap peserta",
      category: "dokumen" as const,
      assigneeId: members[0].id,
      done: true,
    },
    {
      id: "chk-2",
      title: "Cek e-ticket transport pergi & pulang",
      category: "tiket" as const,
      assigneeId: members[0].id,
      done: false,
    },
    {
      id: "chk-3",
      title: "Pakaian nyaman, jaket tipis & sandal anti selip",
      category: "packing" as const,
      assigneeId: members[1]?.id ?? members[0].id,
      done: false,
    },
    {
      id: "chk-4",
      title: "Obat mabuk perjalanan, plester & vitamin",
      category: "obat" as const,
      assigneeId: members[2]?.id ?? members[0].id,
      done: false,
    },
  ];

  return {
    id: "demo-trip-1",
    title: `${destination}`,
    destination,
    origin: resolvedOrigin,
    templateSlug: matchedTemplate?.slug,
    daysCount,
    startDate,
    timezone,
    stayStyle,
    season: "weekend",
    costTier: resolved.costTier,
    fuelRegion: resolved.fuelRegion,
    members,
    items,
    expenses,
    checklist,
    updatedAtIso: new Date().toISOString(),
  };
}
