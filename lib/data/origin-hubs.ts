import type { FuelRegionKey, IanaTimezone } from "../types/trip";

export type IslandGroup =
  | "sumatera"
  | "jawa"
  | "bali"
  | "nusa_tenggara"
  | "kalimantan"
  | "sulawesi"
  | "maluku"
  | "papua";

export interface OriginHub {
  code: string; // BPS / Kemendagri kab/kota code (or custom-* for manual entries)
  name: string;
  province: string;
  island_group: IslandGroup;
  lat: number;
  lng: number;
  timezone: IanaTimezone;
  fuel_region_key: FuelRegionKey;
  nearest_airport_iata: string | null;
  nearest_station_name: string | null;
  aliases?: string[];
  is_popular?: boolean;
}

// 50 curated hubs spanning Sumatera, Jawa, Bali, NTB, NTT, Kalimantan, Sulawesi, Maluku, and Papua.
// Used for zero-DB / and /demo flows and as fallback when DB region search is unavailable.
export const ORIGIN_HUBS: OriginHub[] = [
  // Sumatera (12)
  {
    code: "11.71",
    name: "Banda Aceh",
    province: "Aceh",
    island_group: "sumatera",
    lat: 5.5483,
    lng: 95.3238,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "BTJ",
    nearest_station_name: null,
  },
  {
    code: "12.71",
    name: "Medan",
    province: "Sumatera Utara",
    island_group: "sumatera",
    lat: 3.5952,
    lng: 98.6722,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "KNO",
    nearest_station_name: "Medan",
    aliases: ["kno", "kualanamu", "sumut", "mdn", "danau toba", "toba"],
    is_popular: true,
  },
  {
    code: "13.71",
    name: "Padang",
    province: "Sumatera Barat",
    island_group: "sumatera",
    lat: -0.9471,
    lng: 100.4172,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PDG",
    nearest_station_name: "Padang",
  },
  {
    code: "13.75",
    name: "Bukittinggi",
    province: "Sumatera Barat",
    island_group: "sumatera",
    lat: -0.3055,
    lng: 100.3692,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PDG",
    nearest_station_name: null,
  },
  {
    code: "14.71",
    name: "Pekanbaru",
    province: "Riau",
    island_group: "sumatera",
    lat: 0.5071,
    lng: 101.4478,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PKU",
    nearest_station_name: null,
  },
  {
    code: "21.71",
    name: "Batam",
    province: "Kepulauan Riau",
    island_group: "sumatera",
    lat: 1.0456,
    lng: 104.0305,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "BTH",
    nearest_station_name: null,
  },
  {
    code: "21.72",
    name: "Tanjung Pinang",
    province: "Kepulauan Riau",
    island_group: "sumatera",
    lat: 0.9188,
    lng: 104.4665,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "TNJ",
    nearest_station_name: null,
  },
  {
    code: "15.71",
    name: "Jambi",
    province: "Jambi",
    island_group: "sumatera",
    lat: -1.6101,
    lng: 103.6131,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "DJB",
    nearest_station_name: null,
  },
  {
    code: "16.71",
    name: "Palembang",
    province: "Sumatera Selatan",
    island_group: "sumatera",
    lat: -2.9761,
    lng: 104.7754,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PLM",
    nearest_station_name: "Kertapati",
  },
  {
    code: "19.71",
    name: "Pangkal Pinang",
    province: "Kep. Bangka Belitung",
    island_group: "sumatera",
    lat: -2.1316,
    lng: 106.1169,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PGK",
    nearest_station_name: null,
  },
  {
    code: "17.71",
    name: "Bengkulu",
    province: "Bengkulu",
    island_group: "sumatera",
    lat: -3.7928,
    lng: 102.2608,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "BKS",
    nearest_station_name: null,
  },
  {
    code: "18.71",
    name: "Bandar Lampung",
    province: "Lampung",
    island_group: "sumatera",
    lat: -5.3971,
    lng: 105.2668,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "TKG",
    nearest_station_name: "Tanjung Karang",
  },

  // Jawa (13)
  {
    code: "31.71",
    name: "Jakarta",
    province: "DKI Jakarta",
    island_group: "jawa",
    lat: -6.1862,
    lng: 106.8341,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "CGK",
    nearest_station_name: "Gambir",
    aliases: ["jkt", "cgk", "hlp", "soekarno hatta", "soetta", "halim", "gambir", "gmr", "dki"],
    is_popular: true,
  },
  {
    code: "32.71",
    name: "Bogor",
    province: "Jawa Barat",
    island_group: "jawa",
    lat: -6.5971,
    lng: 106.806,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "CGK",
    nearest_station_name: "Bogor",
  },
  {
    code: "36.71",
    name: "Tangerang",
    province: "Banten",
    island_group: "jawa",
    lat: -6.1702,
    lng: 106.6403,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "CGK",
    nearest_station_name: "Tangerang",
  },
  {
    code: "32.75",
    name: "Bekasi",
    province: "Jawa Barat",
    island_group: "jawa",
    lat: -6.2383,
    lng: 106.9756,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "HLP",
    nearest_station_name: "Bekasi",
  },
  {
    code: "32.73",
    name: "Bandung",
    province: "Jawa Barat",
    island_group: "jawa",
    lat: -6.9126,
    lng: 107.6024,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "BDO",
    nearest_station_name: "Bandung",
    aliases: ["bdg", "bdo", "lembang", "ciwidey", "jabar", "braga"],
    is_popular: true,
  },
  {
    code: "32.74",
    name: "Cirebon",
    province: "Jawa Barat",
    island_group: "jawa",
    lat: -6.732,
    lng: 108.5523,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "KJT",
    nearest_station_name: "Cirebon",
  },
  {
    code: "33.02",
    name: "Purwokerto",
    province: "Jawa Tengah",
    island_group: "jawa",
    lat: -7.4244,
    lng: 109.2396,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "PWL",
    nearest_station_name: "Purwokerto",
  },
  {
    code: "33.74",
    name: "Semarang",
    province: "Jawa Tengah",
    island_group: "jawa",
    lat: -6.9714,
    lng: 110.3741,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "SRG",
    nearest_station_name: "Semarang Tawang",
    aliases: ["smg", "srg", "tawang", "jateng", "kota lama"],
    is_popular: true,
  },
  {
    code: "33.72",
    name: "Solo (Surakarta)",
    province: "Jawa Tengah",
    island_group: "jawa",
    lat: -7.5567,
    lng: 110.8213,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "SOC",
    nearest_station_name: "Solo Balapan",
    aliases: ["solo", "surakarta", "soc", "slo", "balapan"],
  },
  {
    code: "34.71",
    name: "Yogyakarta",
    province: "DI Yogyakarta",
    island_group: "jawa",
    lat: -7.7892,
    lng: 110.3635,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "YIA",
    nearest_station_name: "Yogyakarta Tugu",
    aliases: ["jogja", "yogya", "yia", "yk", "tugu", "malioboro", "diy", "prambanan", "borobudur"],
    is_popular: true,
  },
  {
    code: "35.78",
    name: "Surabaya",
    province: "Jawa Timur",
    island_group: "jawa",
    lat: -7.2575,
    lng: 112.7521,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "SUB",
    nearest_station_name: "Surabaya Gubeng",
    aliases: ["sby", "sub", "juanda", "gubeng", "jatim"],
    is_popular: true,
  },
  {
    code: "35.73",
    name: "Malang",
    province: "Jawa Timur",
    island_group: "jawa",
    lat: -7.9666,
    lng: 112.6326,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "MLG",
    nearest_station_name: "Malang Kotabaru",
    aliases: ["mlg", "bromo", "batu", "gunung bromo"],
  },
  {
    code: "35.10",
    name: "Banyuwangi",
    province: "Jawa Timur",
    island_group: "jawa",
    lat: -8.2192,
    lng: 114.3691,
    timezone: "Asia/Jakarta",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "BWX",
    nearest_station_name: "Ketapang",
  },

  // Bali & Nusa Tenggara (6)
  {
    code: "51.71",
    name: "Denpasar",
    province: "Bali",
    island_group: "bali",
    lat: -8.6705,
    lng: 115.2126,
    timezone: "Asia/Makassar",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "DPS",
    nearest_station_name: null,
    aliases: ["bali", "dps", "ngurah rai", "kuta", "canggu", "seminyak", "sanur", "nusa penida", "penida"],
    is_popular: true,
  },
  {
    code: "51.04",
    name: "Ubud (Gianyar)",
    province: "Bali",
    island_group: "bali",
    lat: -8.5069,
    lng: 115.2625,
    timezone: "Asia/Makassar",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "DPS",
    nearest_station_name: null,
    aliases: ["ubud", "gianyar", "bali"],
  },
  {
    code: "52.71",
    name: "Mataram (Lombok)",
    province: "Nusa Tenggara Barat",
    island_group: "nusa_tenggara",
    lat: -8.5833,
    lng: 116.1167,
    timezone: "Asia/Makassar",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "LOP",
    nearest_station_name: null,
    aliases: ["lombok", "lop", "ntb", "gili", "mandalika", "senggigi"],
    is_popular: true,
  },
  {
    code: "52.04",
    name: "Sumbawa Besar",
    province: "Nusa Tenggara Barat",
    island_group: "nusa_tenggara",
    lat: -8.4964,
    lng: 117.4202,
    timezone: "Asia/Makassar",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "SWQ",
    nearest_station_name: null,
  },
  {
    code: "53.15",
    name: "Labuan Bajo",
    province: "Nusa Tenggara Timur",
    island_group: "nusa_tenggara",
    lat: -8.4867,
    lng: 119.8891,
    timezone: "Asia/Makassar",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "LBJ",
    nearest_station_name: null,
    aliases: ["bajo", "lbj", "komodo", "padar", "pulau padar", "ntt", "flores"],
    is_popular: true,
  },
  {
    code: "53.71",
    name: "Kupang",
    province: "Nusa Tenggara Timur",
    island_group: "nusa_tenggara",
    lat: -10.1772,
    lng: 123.607,
    timezone: "Asia/Makassar",
    fuel_region_key: "jawa_bali_nusa",
    nearest_airport_iata: "KOE",
    nearest_station_name: null,
  },

  // Kalimantan (6)
  {
    code: "61.71",
    name: "Pontianak",
    province: "Kalimantan Barat",
    island_group: "kalimantan",
    lat: -0.0263,
    lng: 109.3425,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PNK",
    nearest_station_name: null,
  },
  {
    code: "62.71",
    name: "Palangka Raya",
    province: "Kalimantan Tengah",
    island_group: "kalimantan",
    lat: -2.2161,
    lng: 113.9139,
    timezone: "Asia/Jakarta",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PKY",
    nearest_station_name: null,
  },
  {
    code: "63.71",
    name: "Banjarmasin",
    province: "Kalimantan Selatan",
    island_group: "kalimantan",
    lat: -3.3186,
    lng: 114.5944,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "BDJ",
    nearest_station_name: null,
  },
  {
    code: "64.71",
    name: "Balikpapan",
    province: "Kalimantan Timur",
    island_group: "kalimantan",
    lat: -1.2379,
    lng: 116.8529,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "BPN",
    nearest_station_name: null,
    aliases: ["bpn", "kaltim", "sepinggan", "ikn"],
    is_popular: true,
  },
  {
    code: "64.72",
    name: "Samarinda",
    province: "Kalimantan Timur",
    island_group: "kalimantan",
    lat: -0.4948,
    lng: 117.1436,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "AAP",
    nearest_station_name: null,
  },
  {
    code: "65.71",
    name: "Tarakan",
    province: "Kalimantan Utara",
    island_group: "kalimantan",
    lat: 3.3274,
    lng: 117.5785,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "TRK",
    nearest_station_name: null,
  },

  // Sulawesi (7)
  {
    code: "71.71",
    name: "Manado",
    province: "Sulawesi Utara",
    island_group: "sulawesi",
    lat: 1.4748,
    lng: 124.8421,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "MDC",
    nearest_station_name: null,
  },
  {
    code: "75.71",
    name: "Gorontalo",
    province: "Gorontalo",
    island_group: "sulawesi",
    lat: 0.5435,
    lng: 123.0568,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "GTO",
    nearest_station_name: null,
  },
  {
    code: "72.71",
    name: "Palu",
    province: "Sulawesi Tengah",
    island_group: "sulawesi",
    lat: -0.9003,
    lng: 119.878,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "PLW",
    nearest_station_name: null,
  },
  {
    code: "76.02",
    name: "Mamuju",
    province: "Sulawesi Barat",
    island_group: "sulawesi",
    lat: -2.677,
    lng: 118.8878,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "MJU",
    nearest_station_name: null,
  },
  {
    code: "73.71",
    name: "Makassar",
    province: "Sulawesi Selatan",
    island_group: "sulawesi",
    lat: -5.1477,
    lng: 119.4327,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "UPG",
    nearest_station_name: null,
    aliases: ["upg", "mks", "ujung pandang", "sulsel", "hasanuddin"],
    is_popular: true,
  },
  {
    code: "73.18",
    name: "Tana Toraja",
    province: "Sulawesi Selatan",
    island_group: "sulawesi",
    lat: -3.0992,
    lng: 119.8569,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: null,
    nearest_station_name: null,
  },
  {
    code: "74.71",
    name: "Kendari",
    province: "Sulawesi Tenggara",
    island_group: "sulawesi",
    lat: -3.9985,
    lng: 122.513,
    timezone: "Asia/Makassar",
    fuel_region_key: "sumatera_kalimantan_sulawesi",
    nearest_airport_iata: "KDI",
    nearest_station_name: null,
  },

  // Maluku & Papua (6)
  {
    code: "81.71",
    name: "Ambon",
    province: "Maluku",
    island_group: "maluku",
    lat: -3.6954,
    lng: 128.1814,
    timezone: "Asia/Jayapura",
    fuel_region_key: "maluku_papua",
    nearest_airport_iata: "AMQ",
    nearest_station_name: null,
  },
  {
    code: "82.71",
    name: "Ternate",
    province: "Maluku Utara",
    island_group: "maluku",
    lat: 0.7893,
    lng: 127.38,
    timezone: "Asia/Jayapura",
    fuel_region_key: "maluku_papua",
    nearest_airport_iata: "TTE",
    nearest_station_name: null,
  },
  {
    code: "96.71",
    name: "Sorong",
    province: "Papua Barat Daya",
    island_group: "papua",
    lat: -0.8919,
    lng: 131.2899,
    timezone: "Asia/Jayapura",
    fuel_region_key: "maluku_papua",
    nearest_airport_iata: "SOQ",
    nearest_station_name: null,
    aliases: ["raja ampat", "wayag", "waisai", "soq", "piaynemo", "misool", "papua"],
    is_popular: true,
  },
  {
    code: "92.02",
    name: "Manokwari",
    province: "Papua Barat",
    island_group: "papua",
    lat: -0.8615,
    lng: 134.062,
    timezone: "Asia/Jayapura",
    fuel_region_key: "maluku_papua",
    nearest_airport_iata: "MKW",
    nearest_station_name: null,
  },
  {
    code: "91.71",
    name: "Jayapura",
    province: "Papua",
    island_group: "papua",
    lat: -2.5337,
    lng: 140.7181,
    timezone: "Asia/Jayapura",
    fuel_region_key: "maluku_papua",
    nearest_airport_iata: "DJJ",
    nearest_station_name: null,
  },
  {
    code: "93.01",
    name: "Merauke",
    province: "Papua Selatan",
    island_group: "papua",
    lat: -8.4932,
    lng: 140.4018,
    timezone: "Asia/Jayapura",
    fuel_region_key: "maluku_papua",
    nearest_airport_iata: "MKQ",
    nearest_station_name: null,
  },
];

export function getPopularOriginHubs(): OriginHub[] {
  return ORIGIN_HUBS.filter((h) => h.is_popular);
}

export function searchOriginHubs(query: string, limit = 16): OriginHub[] {
  const q = query.trim().toLowerCase();
  if (!q) return getPopularOriginHubs();

  const scored: { hub: OriginHub; score: number }[] = [];
  for (const hub of ORIGIN_HUBS) {
    const nameL = hub.name.toLowerCase();
    const provL = hub.province.toLowerCase();
    const iataL = (hub.nearest_airport_iata ?? "").toLowerCase();
    const stationL = (hub.nearest_station_name ?? "").toLowerCase();
    const aliases = (hub.aliases ?? []).map((a) => a.toLowerCase());

    let score = 0;
    if (nameL === q || iataL === q || aliases.includes(q)) score = 100;
    else if (nameL.startsWith(q)) score = 85;
    else if (aliases.some((a) => a.startsWith(q))) score = 80;
    else if (nameL.includes(q)) score = 65;
    else if (aliases.some((a) => a.includes(q))) score = 60;
    else if (iataL.includes(q) || stationL.includes(q)) score = 55;
    else if (provL.includes(q) || hub.island_group.includes(q)) score = 40;

    if (score > 0) {
      if (hub.is_popular) score += 4;
      scored.push({ hub, score });
    }
  }

  return scored
    .sort((a, b) => b.score - a.score || a.hub.name.localeCompare(b.hub.name))
    .slice(0, limit)
    .map((entry) => entry.hub);
}

export function findOriginHubByCodeOrName(
  query: string | undefined | null
): OriginHub | undefined {
  if (!query) return undefined;
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return undefined;
  return (
    ORIGIN_HUBS.find((h) => h.code.toLowerCase() === trimmed) ??
    ORIGIN_HUBS.find(
      (h) => h.nearest_airport_iata?.toLowerCase() === trimmed
    ) ??
    ORIGIN_HUBS.find((h) => h.name.toLowerCase() === trimmed) ??
    ORIGIN_HUBS.find((h) =>
      (h.aliases ?? []).some((a) => a.toLowerCase() === trimmed)
    ) ??
    ORIGIN_HUBS.find((h) => trimmed.includes(h.name.toLowerCase()))
  );
}

export function findNearestOriginHub(lat: number, lng: number): OriginHub {
  let best = ORIGIN_HUBS[0];
  let bestDist = Infinity;
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  for (const hub of ORIGIN_HUBS) {
    const dLat = toRad(hub.lat - lat);
    const dLng = toRad(hub.lng - lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat)) * Math.cos(toRad(hub.lat)) * Math.sin(dLng / 2) ** 2;
    const d = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    if (d < bestDist) {
      bestDist = d;
      best = hub;
    }
  }
  return best;
}

export function resolveDestinationHub(destination: string): OriginHub {
  const lower = destination.toLowerCase();
  if (lower.includes("bajo") || lower.includes("komodo") || lower.includes("padar")) {
    return ORIGIN_HUBS.find((h) => h.code === "53.15")!;
  }
  if (lower.includes("jogja") || lower.includes("yogyakarta") || lower.includes("prambanan")) {
    return ORIGIN_HUBS.find((h) => h.code === "34.71")!;
  }
  if (lower.includes("solo") || lower.includes("surakarta")) {
    return ORIGIN_HUBS.find((h) => h.code === "33.72")!;
  }
  if (lower.includes("raja ampat") || lower.includes("wayag") || lower.includes("sorong")) {
    return ORIGIN_HUBS.find((h) => h.code === "96.71")!;
  }
  if (lower.includes("bali") || lower.includes("penida") || lower.includes("denpasar")) {
    return ORIGIN_HUBS.find((h) => h.code === "51.71")!;
  }
  if (lower.includes("bandung") || lower.includes("ciwidey") || lower.includes("lembang")) {
    return ORIGIN_HUBS.find((h) => h.code === "32.73")!;
  }
  if (lower.includes("bromo") || lower.includes("malang")) {
    return ORIGIN_HUBS.find((h) => h.code === "35.73")!;
  }
  if (lower.includes("lombok") || lower.includes("mataram")) {
    return ORIGIN_HUBS.find((h) => h.code === "52.71")!;
  }
  return findOriginHubByCodeOrName(destination) ?? ORIGIN_HUBS.find((h) => h.code === "51.71")!;
}

export function createCustomOrigin(
  name: string,
  timezone: IanaTimezone = "Asia/Jakarta"
): OriginHub {
  const trimmed = name.trim();
  const fuelRegion: FuelRegionKey =
    timezone === "Asia/Jayapura" ? "maluku_papua" : "jawa_bali_nusa";
  const islandGroup: IslandGroup =
    timezone === "Asia/Jayapura"
      ? "papua"
      : timezone === "Asia/Makassar"
      ? "sulawesi"
      : "jawa";

  return {
    code: `custom-${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    name: trimmed,
    province: "Input manual",
    island_group: islandGroup,
    lat: 0,
    lng: 0,
    timezone,
    fuel_region_key: fuelRegion,
    nearest_airport_iata: null,
    nearest_station_name: null,
  };
}
