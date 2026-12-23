import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "@neondatabase/serverless";
import {
  CURATED_DESTINATIONS,
  type BestTimeSlot,
  type CuratedDestination,
  type CuratedSpot,
  type SpotCategory,
  type VibeTag,
} from "../lib/data/destinations/index";

// Load .env.local explicitly (Next.js convention)
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

const CACHE_DIR = path.resolve(process.cwd(), "scripts/data/osm-cache");
const TARGET_PER_CATEGORY = 50;
const BATCH_SIZE = 250;
const OVERPASS_DELAY_MS = 4500;
const DEDUPE_DISTANCE_METERS = 80;
const FETCH_TIMEOUT_MS = 60_000;

const OVERPASS_MIRRORS = [
  "https://lz4.overpass-api.de/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const CATEGORIES: SpotCategory[] = [
  "wisata",
  "kuliner",
  "alam",
  "budaya",
  "foto",
  "oleh_oleh",
];

interface OverpassElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

interface OsmCacheFile {
  slug: string;
  fetched_at: string;
  mirror: string;
  centers: SearchCenter[];
  elements: OverpassElement[];
}

interface SearchCenter {
  label: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  kulinerRadiusMeters: number;
}

interface CatalogRow {
  id: string;
  destination_slug: string;
  name: string;
  category: SpotCategory;
  area_cluster: string;
  lat: number;
  lng: number;
  ticket_idr: number;
  duration_min: number;
  best_time: BestTimeSlot;
  vibe_tags: VibeTag[];
  short_desc: string;
  insider_tip: string;
  source: "curated" | "osm";
  is_featured: boolean;
  osm_id: string | null;
}

interface ScoredCandidate {
  element: OverpassElement;
  osmId: string;
  name: string;
  normName: string;
  category: SpotCategory;
  lat: number;
  lng: number;
  tags: Record<string, string>;
  score: number;
  isChain: boolean;
}

const GENERIC_CHAIN_PATTERNS: RegExp[] = [
  /\b(kfc|kentucky fried chicken|mcdonald'?s?|mcd\b|burger king|starbucks|pizza hut|phd\b|domino'?s?|wendy'?s?|a&w|subway|hokben|hoka hoka bento|solaria|richeese|j\.?co|mixue|kopi kenangan|janji jiwa|fore coffee|tomoro|chatime|kulo|haus!|point coffee|dunkin|breadtalk|mako|roti'?o|rotiboy|gokana|yoshinoya|marugame|pepper lunch|ichiban sushi|bakmi gm|d'?cost|es teler 77|aw\b|indomaret|alfamart|alfamidi|lawson|familymart|circle k|super indo|transmart|hypermart|carrefour|hero|lotte mart|dairy queen|baskin robbins|krispy kreme|auntie anne|cold stone|gong cha|koi the|xing fu tang|gulu gulu|flash coffee|kopi soe|kopi lain hati|tuku\s?chain|cf\b|texas chicken|cfc|wingstop|carls? jr|popeyes|papa john|sizzler|steak 21|holy cow)\b/i,
  /\b(h&m|uniqlo|zara|pull\s?&\s?bear|bershka|stradivarius|matahari|ramayana|miniso|mr\.?\s?diy|ace hardware|azko|informa|ikea|decathlon|sport station|sports station|erajaya|ibox|digimap|erafone|guardian|watson|century|kimia farma|k-24|apotek)\b/i,
];

const GENERIC_NAMES = new Set([
  "park",
  "taman",
  "taman kota",
  "beach",
  "pantai",
  "cafe",
  "kafe",
  "coffee",
  "kopi",
  "coffee shop",
  "kedai kopi",
  "warung",
  "warung makan",
  "angkringan",
  "rumah makan",
  "restoran",
  "restaurant",
  "food court",
  "kantin",
  "bakso",
  "mie ayam",
  "sate",
  "soto",
  "toko",
  "shop",
  "store",
  "pasar",
  "market",
  "marketplace",
  "bakery",
  "roti",
  "toko roti",
  "cake",
  "pastry",
  "boutique",
  "butik",
  "tailor",
  "penjahit",
  "konveksi",
  "toko baju",
  "toko pakaian",
  "pakaian",
  "souvenir",
  "gift shop",
  "viewpoint",
  "gardu pandang",
  "gallery",
  "galeri",
  "museum",
  "artwork",
  "monument",
  "monumen",
  "tugu",
  "tower",
  "menara",
  "bridge",
  "jembatan",
  "lighthouse",
  "mercusuar",
  "waterfall",
  "air terjun",
  "curug",
  "peak",
  "puncak",
  "bukit",
  "gunung",
  "spring",
  "mata air",
  "cave",
  "gua",
  "goa",
  "bay",
  "teluk",
  "garden",
  "kebun",
  "attraction",
  "wisata",
  "tempat wisata",
  "objek wisata",
  "masjid",
  "musholla",
  "musala",
  "mushola",
  "gereja",
  "vihara",
  "pura",
  "klenteng",
  "candi",
  "waterpark",
  "water park",
  "kolam renang",
]);

const UTILITY_TOWER_PATTERN =
  /\b(bts|sutet|pln|telkom|telkomsel|indosat|xl\b|tri\b|smartfren|tower bersama|protelindo|mitratel|water tower|toren|menara air|silo|chimney|cerobong|pemancar|relay|transmisi|radar|antena|antenna|seluler|cellular|radio|tvri|airnav|atc\b|air traffic|control tower|menara kontrol|menara pengawas|aviasi|pdam)\b/i;

const NON_TOURIST_MARKET_PATTERN =
  /\b(pasar burung|pasar hewan|pasar kambing|pasar sapi|pasar ternak|pasar loak|pasar onderdil|pasar mobil|pasar motor|pasar kayu|pasar besi|pasar baja|pasar material|pasar ikan|pasar induk|pasar grosir|pasar sayur|pasar ayam|pasar potong|pasar rph|pasar bibit)\b/i;

const OLEH_OLEH_LOCAL_KEYWORDS =
  /\b(batik|oleh[\s-]?oleh|bandeng|bakpia|pia\b|pie susu|keripik|kripik|kerupuk|krupuk|sentra|kopi|coffee|roastery|tenun|songket|ulos|ikat|gerabah|keramik|ukir|kerajinan|craft|souvenir|cinderamata|cendera mata|khas|tradisional|bika ambon|bolu|wingko|lumpia|dodol|pempek|rendang|brem|salak|peuyeum|geplak|gudeg|abon|petis|terasi|sambal|kacang|coklat|cokelat|chocolate|teh|tea|mochi|gandos|nopia|mendoan|getuk|gethuk|yangko|klappertaart|lapis|strudel|apel|emping|carica|purwaceng|tahu|tempe|garut|cangkuang|krispi|crispy|art shop|artshop|galeri|gallery|kayu|perak|silver|mutiara|pearl|kain|sarung|lurik|jumputan|sasirangan|tapis|pala|cengkeh|rempah|madu|honey)\b/i;

const HERITAGE_WORSHIP_KEYWORDS =
  /\b(agung|raya|besar|gede|tua|bersejarah|kuno|lama|katedral|cathedral|kauman|demak|baiturrahman|istiqlal|sultan|keraton|candi|pura|klenteng|kelenteng|vihara|wihara|sam poo kong|tay kak sie|chiao|bio|paroki|santa|santo|maranatha|blenduk|menara kudus|sunan|wali|makam|petilasan|ziarah)\b/i;

const PANORAMA_KEYWORDS =
  /\b(viewpoint|view point|gardu pandang|skywalk|sky bridge|sunset|sunrise|panorama|penanjakan|menara pandang|puncak|bukit|tebing|cliff|cape|tanjung|mercusuar|lighthouse|tugu|monumen|monument|alun[\s-]?alun|landmark|jembatan|bridge|galeri|gallery|artwork|patung|statue|mural|kampung warna|kampung pelangi|observatory|heha|kalibiru|tebing|love|pelangi|selfie|spot foto)\b/i;

const KULINER_LOCAL_KEYWORDS =
  /\b(warung|rm\b|rumah makan|soto|gudeg|bakso|mie|mi\b|sate|satay|rawon|pecel|nasi|bebek|ayam|ikan|seafood|bakar|goreng|padang|minang|sunda|jawa|bali|betawi|manado|makassar|coto|konro|sop|lumpia|tahu|kupat|bubur|pempek|tekwan|martabak|serabi|es\b|wedang|angkringan|kopi|roastery|kedai|depot|lesehan|babi guling|lawar|betutu|se'i|babi|rendang|gulai|tongseng|tengkleng|selat|timlo|garang asem|mangut|cwie|penyet|lalapan|ikan bakar|crab|kepiting|udang|bistik|kambing|kikil|rujak|lontong|ketoprak|kerak telor|panada|tinutuan|ikan kuah|papeda|mie aceh|bika|saksang|arsik|laksa|empal|gepuk|karedok|batagor|siomay|seblak|cireng|tahugejrot)\b/i;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cleanName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function roundTo5k(value: number): number {
  return Math.round(value / 5000) * 5000;
}

function parseArgs(): {
  slug: string | null;
  refresh: boolean;
  curatedOnly: boolean;
  skipOsm: boolean;
} {
  let slug: string | null = null;
  let refresh = false;
  let curatedOnly = false;
  let skipOsm = false;

  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--slug=")) {
      slug = arg.slice("--slug=".length).trim().toLowerCase() || null;
    } else if (arg === "--refresh") {
      refresh = true;
    } else if (arg === "--curated-only") {
      curatedOnly = true;
    } else if (arg === "--skip-osm") {
      skipOsm = true;
    }
  }

  return { slug, refresh, curatedOnly, skipOsm };
}

function isMetroDestination(dest: CuratedDestination): boolean {
  return [
    "jakarta-kepulauan-seribu",
    "bandung",
    "surabaya-madura",
    "yogyakarta",
    "semarang-karimunjawa",
    "bali-nusa-penida",
    "medan-danau-toba",
    "makassar-toraja",
    "malang-batu-bromo",
  ].includes(dest.slug);
}

function buildClusterCentroids(
  dest: CuratedDestination
): { name: string; lat: number; lng: number }[] {
  const map = new Map<string, { lats: number[]; lngs: number[] }>();
  for (const s of dest.spots) {
    let bucket = map.get(s.area_cluster);
    if (!bucket) {
      bucket = { lats: [], lngs: [] };
      map.set(s.area_cluster, bucket);
    }
    bucket.lats.push(s.lat);
    bucket.lngs.push(s.lng);
  }
  const out: { name: string; lat: number; lng: number }[] = [];
  for (const [name, v] of map.entries()) {
    const lat = v.lats.reduce((a, b) => a + b, 0) / v.lats.length;
    const lng = v.lngs.reduce((a, b) => a + b, 0) / v.lngs.length;
    out.push({ name, lat, lng });
  }
  return out;
}

function isArchipelagoOrWideDestination(dest: CuratedDestination): boolean {
  return [
    "semarang-karimunjawa",
    "bali-nusa-penida",
    "lombok-gili",
    "labuan-bajo-komodo",
    "raja-ampat",
    "belitung",
    "lampung-pahawang",
    "manado-bunaken",
    "medan-danau-toba",
    "padang-bukittinggi",
    "makassar-toraja",
    "malang-batu-bromo",
    "banyuwangi",
    "jakarta-kepulauan-seribu",
    "dieng-wonosobo",
  ].includes(dest.slug);
}

function buildSearchCenters(dest: CuratedDestination): SearchCenter[] {
  const metro = isMetroDestination(dest);
  const wide = isArchipelagoOrWideDestination(dest);
  const defaultRadius = wide ? 30_000 : 25_000;
  const defaultKulinerRadius = metro ? 10_000 : wide ? 20_000 : 15_000;

  const centers: SearchCenter[] = [
    {
      label: dest.name,
      lat: dest.lat,
      lng: dest.lng,
      radiusMeters: defaultRadius,
      kulinerRadiusMeters: defaultKulinerRadius,
    },
  ];

  const clusterCentroids = buildClusterCentroids(dest);
  for (const c of clusterCentroids) {
    const minDist = Math.min(
      ...centers.map((existing) =>
        haversineMeters(existing.lat, existing.lng, c.lat, c.lng)
      )
    );
    // Add outer clusters that are > 20 km away (e.g., Karimunjawa, Samosir, Tana Toraja, Wayag, Kepulauan Seribu, Nusa Penida)
    if (minDist > 20_000) {
      const isIslandCluster =
        /karimun|seribu|penida|gili|komodo|wayag|piaynemo|bunaken|pahawang|belitung|samosir|toba/i.test(
          c.name
        );
      centers.push({
        label: c.name,
        lat: c.lat,
        lng: c.lng,
        radiusMeters: isIslandCluster ? 30_000 : 24_000,
        kulinerRadiusMeters: isIslandCluster ? 20_000 : 12_000,
      });
    }
  }

  // Cap at 3 centers (primary + up to 2 distant clusters) so Overpass queries stay fast and light.
  return centers.slice(0, 3);
}

function buildCategoryBlock(
  group: "all" | "nature_culture" | "commerce_food",
  centers: SearchCenter[]
): string {
  const blocks: string[] = [];

  const roundCoord = (n: number) => n.toFixed(4);

  const wisataLines: string[] = [];
  const alamPriorityLines: string[] = [];
  const alamParkLines: string[] = [];
  const budayaPriorityLines: string[] = [];
  const budayaWorshipLines: string[] = [];
  const fotoPriorityLines: string[] = [];
  const fotoStructureLines: string[] = [];
  const olehPriorityLines: string[] = [];
  const olehExtraLines: string[] = [];
  const kulinerCuisineLines: string[] = [];
  const kulinerGeneralLines: string[] = [];

  for (const c of centers) {
    const r = c.radiusMeters;
    const kr = c.kulinerRadiusMeters;
    const la = roundCoord(c.lat);
    const ln = roundCoord(c.lng);

    wisataLines.push(
      `nwr["tourism"~"attraction|theme_park|zoo|aquarium|water_park"]["name"](around:${r},${la},${ln});`,
      `nwr["leisure"~"water_park|amusement_arcade"]["name"](around:${r},${la},${ln});`
    );

    alamPriorityLines.push(
      `nwr["natural"~"beach|waterfall|peak|spring|cave_entrance|bay"]["name"](around:${r},${la},${ln});`,
      `nwr["waterway"="waterfall"]["name"](around:${r},${la},${ln});`,
      `nwr["leisure"="nature_reserve"]["name"](around:${r},${la},${ln});`
    );
    alamParkLines.push(
      `nwr["leisure"~"park|garden"]["name"](around:${kr},${la},${ln});`
    );

    budayaPriorityLines.push(
      `nwr["tourism"="museum"]["name"](around:${r},${la},${ln});`,
      `nwr["historic"]["name"](around:${r},${la},${ln});`,
      `nwr["heritage"]["name"](around:${r},${la},${ln});`
    );
    budayaWorshipLines.push(
      `nwr["amenity"="place_of_worship"]["name"~"Agung|Raya|Katedral|Cathedral|Candi|Keraton|Klenteng|Kelenteng|Vihara|Wihara|Pura |Tua|Bersejarah|Sunan|Wali|Kuno|Sam Poo|Baiturrahman|Istiqlal|Blenduk|Menara Kudus",i](around:${r},${la},${ln});`
    );

    fotoPriorityLines.push(
      `nwr["tourism"~"viewpoint|artwork|gallery"]["name"](around:${r},${la},${ln});`,
      `nwr["man_made"="lighthouse"]["name"](around:${r},${la},${ln});`
    );
    fotoStructureLines.push(
      `nwr["man_made"~"tower|bridge"]["name"](around:${kr},${la},${ln});`
    );

    olehPriorityLines.push(
      `nwr["shop"~"gift|souvenir|craft|tea|coffee"]["name"](around:${kr},${la},${ln});`,
      `nwr["amenity"="marketplace"]["name"](around:${r},${la},${ln});`,
      `nwr["shop"~"bakery|pastry|confectionery|clothes"]["name"~"batik|oleh|bandeng|bakpia|pia|keripik|kripik|sentra|kopi|tenun|songket|khas|souvenir|bika|bolu|wingko|lumpia|dodol|pempek|brem|salak|geplak|mochi|lapis|strudel|coklat|cokelat|pie susu|kacang|kerajinan|ukir|ulos",i](around:${kr},${la},${ln});`
    );
    olehExtraLines.push(
      `nwr["shop"~"bakery|pastry|confectionery"]["name"](around:${kr},${la},${ln});`
    );

    kulinerCuisineLines.push(
      `nwr["amenity"~"restaurant|cafe|food_court"]["cuisine"]["name"](around:${kr},${la},${ln});`,
      `nwr["cuisine"]["name"](around:${kr},${la},${ln});`
    );
    kulinerGeneralLines.push(
      `nwr["amenity"~"restaurant|cafe|food_court"]["name"](around:${kr},${la},${ln});`
    );
  }

  // Cap each prioritized sub-block so iconic places are never crowded out by generic POIs.
  if (group === "all" || group === "nature_culture") {
    blocks.push(`(\n  ${wisataLines.join("\n  ")}\n);\nout center tags 280;`);
    blocks.push(`(\n  ${alamPriorityLines.join("\n  ")}\n);\nout center tags 260;`);
    blocks.push(`(\n  ${alamParkLines.join("\n  ")}\n);\nout center tags 160;`);
    blocks.push(`(\n  ${budayaPriorityLines.join("\n  ")}\n);\nout center tags 260;`);
    blocks.push(`(\n  ${budayaWorshipLines.join("\n  ")}\n);\nout center tags 120;`);
    blocks.push(`(\n  ${fotoPriorityLines.join("\n  ")}\n);\nout center tags 260;`);
    blocks.push(`(\n  ${fotoStructureLines.join("\n  ")}\n);\nout center tags 160;`);
  }

  if (group === "all" || group === "commerce_food") {
    blocks.push(`(\n  ${olehPriorityLines.join("\n  ")}\n);\nout center tags 280;`);
    blocks.push(`(\n  ${olehExtraLines.join("\n  ")}\n);\nout center tags 160;`);
    blocks.push(`(\n  ${kulinerCuisineLines.join("\n  ")}\n);\nout center tags 240;`);
    blocks.push(`(\n  ${kulinerGeneralLines.join("\n  ")}\n);\nout center tags 300;`);
  }

  return `[out:json][timeout:60];\n${blocks.join("\n")}`;
}

async function runOverpassQuery(
  query: string,
  mirror: string
): Promise<OverpassElement[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(mirror, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "User-Agent": "TitikRuteCatalogSeeder/1.0 (+https://titikrute.id)",
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });

    if (!res.ok) {
      const snippet = (await res.text().catch(() => "")).slice(0, 200);
      throw new Error(`HTTP ${res.status} from ${mirror}: ${snippet}`);
    }

    const json = (await res.json()) as { elements?: OverpassElement[] };
    if (!Array.isArray(json.elements)) {
      throw new Error(`Invalid JSON payload from ${mirror}`);
    }
    return json.elements;
  } finally {
    clearTimeout(timeout);
  }
}

function dedupeElements(elements: OverpassElement[]): OverpassElement[] {
  const seen = new Set<string>();
  const out: OverpassElement[] = [];
  for (const el of elements) {
    const key = `${el.type}/${el.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(el);
  }
  return out;
}

async function runOverpassWithRetry(
  query: string,
  mirror: string,
  maxAttempts = 2
): Promise<OverpassElement[]> {
  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await runOverpassQuery(query, mirror);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isPermanent = /osm3s_osm_base|No such file or directory/i.test(msg);
      if (isPermanent) throw err;
      const isCapacity = /429|502|503|504|capacity|aborted|timeout/i.test(msg);
      if (attempt < maxAttempts && isCapacity) {
        const waitMs = Math.min(45_000, attempt * 15_000);
        console.warn(`  [overpass] ${new URL(mirror).hostname} attempt ${attempt}/${maxAttempts} busy (${msg.slice(0, 60)}), waiting ${waitMs / 1000}s...`);
        await sleep(waitMs);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function fetchOsmForDestination(
  dest: CuratedDestination,
  refresh: boolean
): Promise<{ elements: OverpassElement[]; fromCache: boolean; mirror: string }> {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cachePath = path.join(CACHE_DIR, `${dest.slug}.json`);

  if (!refresh && fs.existsSync(cachePath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(cachePath, "utf8")) as OsmCacheFile;
      if (Array.isArray(raw.elements) && raw.elements.length > 0) {
        return {
          elements: raw.elements,
          fromCache: true,
          mirror: raw.mirror || "cache",
        };
      }
    } catch {
      console.warn(`  [cache] Failed to parse ${cachePath}, refetching...`);
    }
  }

  const centers = buildSearchCenters(dest);

  // First try combined query across mirrors; if it times out / fails, fall back to 2 split queries per mirror.
  const fullQuery = buildCategoryBlock("all", centers);
  let lastError: unknown = null;

  for (const mirror of OVERPASS_MIRRORS) {
    try {
      const elements = dedupeElements(
        await runOverpassWithRetry(
          fullQuery,
          mirror,
          mirror.includes("lz4") ? 4 : mirror.includes("overpass-api.de") ? 2 : 1
        )
      );
      if (elements.length > 0) {
        const cache: OsmCacheFile = {
          slug: dest.slug,
          fetched_at: new Date().toISOString(),
          mirror,
          centers,
          elements,
        };
        fs.writeFileSync(cachePath, JSON.stringify(cache));
        return { elements, fromCache: false, mirror };
      }
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`  [overpass] ${mirror} full query failed: ${msg.slice(0, 140)}`);
      await sleep(OVERPASS_DELAY_MS);
    }
  }

  // Fallback: split into 2 lighter queries
  const qA = buildCategoryBlock("nature_culture", centers);
  const qB = buildCategoryBlock("commerce_food", centers);
  const collected: OverpassElement[] = [];
  let usedMirror = "";

  for (const [label, q] of [
    ["nature_culture", qA],
    ["commerce_food", qB],
  ] as const) {
    let succeeded = false;
    for (const mirror of OVERPASS_MIRRORS) {
      try {
        const part = await runOverpassWithRetry(
          q,
          mirror,
          mirror.includes("lz4") ? 4 : mirror.includes("overpass-api.de") ? 2 : 1
        );
        collected.push(...part);
        usedMirror = mirror;
        succeeded = true;
        console.log(`  [overpass] ${label} via ${new URL(mirror).hostname}: ${part.length} raw`);
        await sleep(OVERPASS_DELAY_MS);
        break;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`  [overpass] ${label} on ${mirror} failed: ${msg.slice(0, 140)}`);
        await sleep(OVERPASS_DELAY_MS);
      }
    }
    if (!succeeded) {
      console.warn(`  [overpass] ${label} failed on all mirrors for ${dest.slug}`);
    }
  }

  const deduped = dedupeElements(collected);
  if (deduped.length === 0) {
    throw new Error(
      `All Overpass mirrors failed for ${dest.slug}: ${lastError instanceof Error ? lastError.message : String(lastError)}`
    );
  }

  const cache: OsmCacheFile = {
    slug: dest.slug,
    fetched_at: new Date().toISOString(),
    mirror: usedMirror || "split",
    centers,
    elements: deduped,
  };
  fs.writeFileSync(cachePath, JSON.stringify(cache));
  return { elements: deduped, fromCache: false, mirror: cache.mirror };
}

function isValidName(name: string): boolean {
  if (name.length < 3 || name.length > 100) return false;
  if (/^[0-9\s\-_.,/():;'"#&+]+$/.test(name)) return false;
  const norm = normalizeName(name);
  if (norm.length < 3) return false;
  if (GENERIC_NAMES.has(norm)) return false;
  if (UTILITY_TOWER_PATTERN.test(name)) return false;
  // Filter obvious non-spot noise in OSM tags
  if (/^(jl\.?|jalan|gg\.?|gang|rt\.?\s*\d|rw\.?\s*\d|no\.?\s*\d|blok\s+[a-z0-9]+)/i.test(name)) {
    return false;
  }
  return true;
}

function isChainName(name: string, tags: Record<string, string>): boolean {
  const brand = tags.brand || "";
  const combined = `${name} ${brand}`;
  return GENERIC_CHAIN_PATTERNS.some((re) => re.test(combined));
}

function classifyElement(
  name: string,
  tags: Record<string, string>
): SpotCategory | null {
  const tourism = (tags.tourism || "").toLowerCase();
  const leisure = (tags.leisure || "").toLowerCase();
  const natural = (tags.natural || "").toLowerCase();
  const waterway = (tags.waterway || "").toLowerCase();
  const amenity = (tags.amenity || "").toLowerCase();
  const manMade = (tags.man_made || "").toLowerCase();
  const shop = (tags.shop || "").toLowerCase();
  const historic = tags.historic || "";
  const heritage = tags.heritage || "";
  const cuisine = tags.cuisine || "";

  // Reject private/non-tourist industrial towers
  if (
    manMade === "tower" &&
    /communication|observation_no|cooling|power|lighting|bell_tower_no/i.test(
      tags["tower:type"] || ""
    )
  ) {
    return null;
  }

  // 1. budaya (historic, heritage, museum, iconic heritage places of worship)
  if (
    tourism === "museum" ||
    Boolean(historic) ||
    Boolean(heritage) ||
    (amenity === "place_of_worship" && HERITAGE_WORSHIP_KEYWORDS.test(name))
  ) {
    return "budaya";
  }

  // 2. foto (viewpoint, artwork, gallery, iconic lighthouse/tower/bridge)
  if (
    tourism === "viewpoint" ||
    tourism === "artwork" ||
    tourism === "gallery"
  ) {
    return "foto";
  }
  if (
    (manMade === "lighthouse" || manMade === "tower" || manMade === "bridge") &&
    !UTILITY_TOWER_PATTERN.test(name)
  ) {
    // Keep bridges that look iconic / named landmarks rather than plain unnamed crossings
    if (manMade === "bridge") {
      if (
        /ampera|suramadu|barelang|pasupati|merah putih|kalikuto|siti nurbaya|barito|mahakam|kutai|tengku|siak|gentala|jembatan gantung|sky\s?bridge|jembatan cinta|jembatan lama|jembatan pelangi|jembatan kaca|jembatan merah|jembatan putih|jembatan barito|jembatan kembar/i.test(
          name
        ) ||
        Boolean(tags.wikipedia || tags.wikidata || tourism)
      ) {
        return "foto";
      }
      // Still allow well-known named bridges for foto if they have "Jembatan" + distinct name
      if (/^jembatan\s+[a-z]{4,}/i.test(name) && !/tol|flyover|underpass|sungai kecil|kali\s/i.test(name)) {
        return "foto";
      }
      return null;
    }
    return "foto";
  }

  // 3. wisata (attraction, theme_park, zoo, aquarium, water_park, amusement_arcade)
  if (
    ["attraction", "theme_park", "zoo", "aquarium", "water_park"].includes(
      tourism
    ) ||
    ["water_park", "amusement_arcade"].includes(leisure)
  ) {
    return "wisata";
  }

  // 4. alam (beach, waterfall, peak, spring, cave_entrance, bay, nature_reserve, park, garden)
  if (
    ["beach", "waterfall", "peak", "spring", "cave_entrance", "bay"].includes(
      natural
    ) ||
    waterway === "waterfall" ||
    ["nature_reserve", "park", "garden"].includes(leisure)
  ) {
    return "alam";
  }

  // 5. oleh_oleh (gift, souvenir, bakery, pastry, confectionery, craft, tea, coffee, clothes, marketplace)
  if (
    [
      "gift",
      "souvenir",
      "bakery",
      "pastry",
      "confectionery",
      "craft",
      "tea",
      "coffee",
      "clothes",
    ].includes(shop) ||
    (amenity === "marketplace" && !NON_TOURIST_MARKET_PATTERN.test(name))
  ) {
    return "oleh_oleh";
  }

  // 6. kuliner (restaurant, cafe, food_court, or has cuisine)
  if (
    ["restaurant", "cafe", "food_court"].includes(amenity) ||
    Boolean(cuisine)
  ) {
    return "kuliner";
  }

  return null;
}

function scoreCandidate(
  name: string,
  tags: Record<string, string>,
  category: SpotCategory,
  lat: number,
  lng: number,
  clusters: { name: string; lat: number; lng: number }[]
): { score: number; isChain: boolean } {
  let score = 0;
  const isChain = isChainName(name, tags);

  if (tags.wikipedia || tags.wikidata) score += 45;
  if (tags.website || tags["contact:website"]) score += 14;
  if (tags.opening_hours) score += 12;
  if (tags.description || tags["description:id"] || tags["description:en"]) {
    score += 10;
  }
  if (tags["addr:street"]) score += 5;
  if (tags.phone || tags["contact:phone"]) score += 4;
  if (tags.image || tags.wikimedia_commons) score += 8;

  // Proximity bonus to curated clusters (max +10)
  if (clusters.length > 0) {
    const minDistKm =
      Math.min(
        ...clusters.map((c) => haversineMeters(lat, lng, c.lat, c.lng))
      ) / 1000;
    if (minDistKm <= 5) score += 10;
    else if (minDistKm <= 12) score += 7;
    else if (minDistKm <= 25) score += 4;
  }

  if (category === "wisata") {
    if (
      ["theme_park", "zoo", "aquarium", "water_park"].includes(
        tags.tourism || ""
      )
    ) {
      score += 22;
    } else if (tags.tourism === "attraction") {
      score += 18;
    }
  } else if (category === "alam") {
    if (["beach", "waterfall", "cave_entrance", "spring"].includes(tags.natural || "") || tags.waterway === "waterfall") {
      score += 24;
    } else if (tags.leisure === "nature_reserve") {
      score += 20;
    } else if (tags.natural === "peak" || tags.natural === "bay") {
      score += 16;
    } else if (tags.leisure === "garden") {
      score += 14;
    } else if (tags.leisure === "park") {
      score += 10;
    }
  } else if (category === "budaya") {
    if (tags.tourism === "museum") score += 26;
    if (tags.heritage) score += 22;
    if (tags.historic) score += 18;
    if (/candi|keraton|istana|benteng|museum|tugu|monumen|klenteng|pura /i.test(name)) {
      score += 16;
    }
  } else if (category === "foto") {
    if (tags.tourism === "viewpoint") score += 28;
    if (tags.tourism === "gallery") score += 20;
    if (tags.tourism === "artwork") score += 16;
    if (tags.man_made === "lighthouse") score += 26;
    if (PANORAMA_KEYWORDS.test(name)) score += 18;
  } else if (category === "oleh_oleh") {
    if (["souvenir", "gift", "craft"].includes(tags.shop || "")) score += 32;
    if (["bakery", "pastry", "confectionery", "tea", "coffee"].includes(tags.shop || "")) {
      score += 18;
    }
    if (tags.amenity === "marketplace") {
      score += 12;
      if (/seni|wisata|tradisional|gede|beringharjo|baru|sukawati|klewer|cibaduyut|atas|bawah|lama|johar|floating|kreatif|oleh|souvenir|kerajinan|ikan asin|khas/i.test(name)) {
        score += 16;
      }
    }
    if (tags.shop === "clothes") score -= 6;
    if (OLEH_OLEH_LOCAL_KEYWORDS.test(name)) score += 30;
    // Penalize generic tailor/fashion/boutique/distro shops unless batik/tenun/khas
    if (
      tags.shop === "clothes" &&
      !/batik|tenun|songket|ulos|lurik|kebaya|khas|oleh|pusat|sentra|kaos|dagadu|joger|c59/i.test(
        name
      )
    ) {
      score -= 22;
    }
  } else if (category === "kuliner") {
    if (tags.cuisine) score += 10;
    if (
      /indonesian|javanese|sundanese|balinese|padang|seafood|satay|noodle|soup|coffee_shop|asian/i.test(
        tags.cuisine || ""
      )
    ) {
      score += 8;
    }
    if (KULINER_LOCAL_KEYWORDS.test(name)) score += 18;
    if (tags.amenity === "restaurant") score += 6;
    if (tags.amenity === "food_court") score += 8;
  }

  if (isChain) score -= 55;

  return { score, isChain };
}

function getTierMultiplier(costTier?: string): number {
  switch (costTier) {
    case "tier_bahari_premium":
      return 1.25;
    case "tier_wisata_populer":
      return 1.15;
    case "tier_menengah":
      return 1.0;
    case "tier_ekonomis":
    default:
      return 0.9;
  }
}

function estimateTicketIdr(
  category: SpotCategory,
  tags: Record<string, string>,
  costTier: string | undefined,
  osmId: string
): number {
  if (tags.fee === "no") return 0;
  const h = stableHash(osmId);
  const mult = getTierMultiplier(costTier);

  const pickRange = (min: number, max: number) => {
    const raw = min + (h % Math.max(1, max - min + 1));
    return roundTo5k(raw * mult);
  };

  switch (category) {
    case "kuliner":
      return Math.max(25_000, Math.min(65_000, pickRange(25_000, 55_000)));
    case "wisata":
      if (["theme_park", "zoo", "aquarium", "water_park"].includes(tags.tourism || "") || tags.leisure === "water_park") {
        return Math.max(25_000, Math.min(75_000, pickRange(30_000, 50_000)));
      }
      return Math.max(15_000, Math.min(55_000, pickRange(15_000, 45_000)));
    case "alam":
      if (tags.leisure === "park" && tags.fee !== "yes") {
        return h % 2 === 0 ? 0 : 10_000;
      }
      return Math.max(10_000, Math.min(30_000, pickRange(10_000, 25_000)));
    case "budaya":
      if (tags.amenity === "place_of_worship" && tags.fee !== "yes") {
        return h % 3 === 0 ? 10_000 : 0;
      }
      return Math.max(10_000, Math.min(35_000, pickRange(10_000, 30_000)));
    case "foto":
      if (tags.tourism === "artwork" || tags.man_made === "bridge") return 0;
      return Math.max(0, Math.min(20_000, roundTo5k((h % 4) * 5_000)));
    case "oleh_oleh":
      return Math.max(50_000, Math.min(120_000, pickRange(50_000, 100_000)));
  }
}

function estimateDurationMin(
  category: SpotCategory,
  tags: Record<string, string>,
  osmId: string
): number {
  const h = stableHash(osmId + ":dur");
  switch (category) {
    case "kuliner":
      return [45, 60, 60, 75][h % 4];
    case "wisata":
      if (["theme_park", "zoo", "aquarium", "water_park"].includes(tags.tourism || "") || tags.leisure === "water_park") {
        return 150;
      }
      return [90, 90, 120][h % 3];
    case "alam":
      if (tags.natural === "beach" || tags.natural === "waterfall" || tags.natural === "peak" || tags.waterway === "waterfall") {
        return 120;
      }
      return [60, 90, 120][h % 3];
    case "budaya":
      if (tags.tourism === "museum") return 90;
      return [60, 60, 90][h % 3];
    case "foto":
      return [30, 45, 60][h % 3];
    case "oleh_oleh":
      return [45, 60, 60][h % 3];
  }
}

function inferBestTime(
  category: SpotCategory,
  name: string,
  tags: Record<string, string>,
  osmId: string
): BestTimeSlot {
  const lower = name.toLowerCase();
  const h = stableHash(osmId + ":time");

  if (/sunrise|fajar|subuh/.test(lower)) return "pagi";
  if (/sunset|senja|matahari terbenam/.test(lower)) return "sore";
  if (/malam|night|angkringan|bar\b|pub\b|lounge/.test(lower)) return "malam";
  if (/sarapan|breakfast|bubur|soto pagi/.test(lower)) return "pagi";

  switch (category) {
    case "alam":
      if (tags.natural === "beach" || tags.natural === "bay") return "sore";
      if (tags.natural === "peak" || tags.natural === "waterfall" || tags.waterway === "waterfall" || tags.leisure === "nature_reserve") {
        return "pagi";
      }
      return h % 2 === 0 ? "pagi" : "sore";
    case "foto":
      if (tags.tourism === "gallery") return "siang";
      if (tags.man_made === "bridge" || tags.man_made === "tower") return "sore";
      return h % 3 === 0 ? "pagi" : "sore";
    case "kuliner":
      if (tags.amenity === "cafe" || tags.cuisine === "coffee_shop") {
        return h % 2 === 0 ? "sore" : "malam";
      }
      return (["siang", "sore", "malam"] as BestTimeSlot[])[h % 3];
    case "budaya":
      if (tags.tourism === "museum") return "siang";
      return h % 2 === 0 ? "pagi" : "siang";
    case "oleh_oleh":
      if (tags.amenity === "marketplace") return "pagi";
      return h % 2 === 0 ? "siang" : "sore";
    case "wisata":
      return h % 2 === 0 ? "pagi" : "siang";
  }
}

function inferVibeTags(
  category: SpotCategory,
  tags: Record<string, string>,
  ticketIdr: number,
  isFeaturedCandidate: boolean
): VibeTag[] {
  const out = new Set<VibeTag>();
  if (isFeaturedCandidate) out.add("wajib");
  if (ticketIdr <= 25_000) out.add("hemat");

  switch (category) {
    case "wisata":
      out.add("keluarga");
      out.add(tags.tourism === "theme_park" || tags.leisure === "water_park" ? "padat" : "santai");
      break;
    case "kuliner":
      out.add("kuliner");
      out.add("santai");
      break;
    case "alam":
      out.add(tags.natural === "peak" || tags.natural === "cave_entrance" || tags.natural === "waterfall" || tags.waterway === "waterfall" ? "petualangan" : "santai");
      if (!isFeaturedCandidate) out.add("hidden_gem");
      break;
    case "budaya":
      out.add("keluarga");
      out.add("santai");
      break;
    case "foto":
      out.add("santai");
      if (!isFeaturedCandidate) out.add("hidden_gem");
      break;
    case "oleh_oleh":
      out.add("keluarga");
      if (tags.amenity === "marketplace") out.add("hemat");
      break;
  }

  return Array.from(out).slice(0, 4);
}

function matchAreaCluster(
  lat: number,
  lng: number,
  clusters: { name: string; lat: number; lng: number }[],
  fallback: string
): string {
  if (clusters.length === 0) return fallback;
  let best = clusters[0];
  let bestDist = haversineMeters(lat, lng, best.lat, best.lng);
  for (let i = 1; i < clusters.length; i++) {
    const d = haversineMeters(lat, lng, clusters[i].lat, clusters[i].lng);
    if (d < bestDist) {
      best = clusters[i];
      bestDist = d;
    }
  }
  return best.name;
}

function formatCuisineId(cuisineRaw?: string): string | null {
  if (!cuisineRaw) return null;
  const map: Record<string, string> = {
    indonesian: "masakan Indonesia",
    javanese: "masakan Jawa",
    sundanese: "masakan Sunda",
    balinese: "masakan Bali",
    padang: "masakan Padang",
    minang: "masakan Minang",
    seafood: "hidangan laut",
    fish: "olahan ikan",
    chicken: "olahan ayam",
    satay: "sate",
    noodle: "mie",
    soup: "soto/sup",
    coffee_shop: "kopi",
    tea: "teh",
    bakery: "roti & kue",
    dessert: "hidangan penutup",
    ice_cream: "es krim & gelato",
    chinese: "masakan Tionghoa",
    asian: "masakan Asia",
    japanese: "masakan Jepang",
    korean: "masakan Korea",
    western: "masakan Western",
    italian: "masakan Italia",
    steak_house: "steak",
    burger: "burger",
    local: "kuliner lokal",
    regional: "kuliner khas daerah",
  };
  const first = cuisineRaw.split(/[;,]/)[0].trim().toLowerCase();
  return map[first] || null;
}

function buildShortDesc(
  name: string,
  category: SpotCategory,
  tags: Record<string, string>,
  cluster: string,
  destName: string
): string {
  const street = tags["addr:street"] ? ` di sekitar ${tags["addr:street"]}` : "";
  const locPhrase = street || ` di kawasan ${cluster || destName}`;
  const tourism = (tags.tourism || "").toLowerCase();
  const natural = (tags.natural || "").toLowerCase();
  const leisure = (tags.leisure || "").toLowerCase();
  const amenity = (tags.amenity || "").toLowerCase();
  const shop = (tags.shop || "").toLowerCase();
  const manMade = (tags.man_made || "").toLowerCase();

  switch (category) {
    case "wisata":
      if (tourism === "theme_park") return `Taman hiburan dan wahana rekreasi${locPhrase}, cocok untuk kunjungan bersama keluarga atau rombongan.`;
      if (tourism === "zoo") return `Kebun binatang dan taman satwa edukatif${locPhrase} untuk wisata keluarga.`;
      if (tourism === "aquarium") return `Wahana akuarium dan wisata edukasi bahari${locPhrase}.`;
      if (tourism === "water_park" || leisure === "water_park") return `Taman wisata air dengan wahana kolam dan seluncuran${locPhrase}.`;
      if (leisure === "amusement_arcade") return `Pusat permainan dan hiburan indoor${locPhrase}.`;
      return `Destinasi wisata populer${locPhrase} yang tercatat dalam peta OpenStreetMap kawasan ${destName}.`;

    case "kuliner": {
      const cuisineId = formatCuisineId(tags.cuisine);
      if (amenity === "cafe") {
        return cuisineId
          ? `Kafe dan tempat bersantai menyajikan ${cuisineId}${locPhrase}.`
          : `Kedai kopi dan tempat nongkrong${locPhrase}, cocok untuk rehat di sela perjalanan.`;
      }
      if (amenity === "food_court") {
        return `Pusat kuliner dengan beragam pilihan makanan${locPhrase} untuk rombongan.`;
      }
      return cuisineId
        ? `Rumah makan menyajikan ${cuisineId}${locPhrase}, pilihan bersantap di area ${cluster}.`
        : `Tempat makan dan kuliner lokal${locPhrase} yang bisa disambangi saat menjelajahi ${cluster}.`;
    }

    case "alam":
      if (natural === "beach") return `Kawasan pantai${locPhrase} dengan suasana pesisir untuk menikmati angin laut dan panorama.`;
      if (natural === "waterfall" || tags.waterway === "waterfall") return `Air terjun alami${locPhrase} dengan udara sejuk dan suasana asri.`;
      if (natural === "peak") return `Titik puncak dan lanskap perbukitan${locPhrase} untuk pecinta alam dan pendakian ringan.`;
      if (natural === "spring") return `Mata air alami${locPhrase} dengan suasana tenang di area ${cluster}.`;
      if (natural === "cave_entrance") return `Situs gua alami${locPhrase} bagi wisatawan pencinta eksplorasi alam.`;
      if (natural === "bay") return `Kawasan teluk dan perairan indah${locPhrase} untuk bersantai maupun foto bahari.`;
      if (leisure === "nature_reserve") return `Kawasan cagar alam dan ruang hijau lindung${locPhrase}.`;
      if (leisure === "garden") return `Taman dan kebun terbuka${locPhrase} yang nyaman untuk jalan santai.`;
      return `Taman ruang terbuka hijau${locPhrase} untuk bersantai di tengah perjalanan.`;

    case "budaya":
      if (tourism === "museum") return `Museum${locPhrase} yang menyimpan koleksi sejarah, seni, atau budaya lokal ${destName}.`;
      if (amenity === "place_of_worship") return `Bangunan rumah ibadah bersejarah dan ikon arsitektur religius${locPhrase}.`;
      if (tags.historic || tags.heritage) return `Situs bersejarah dan cagar budaya${locPhrase} yang menjadi bagian dari jejak sejarah ${destName}.`;
      return `Destinasi budaya dan heritage${locPhrase}.`;

    case "foto":
      if (tourism === "viewpoint") return `Gardu pandang dan titik panorama${locPhrase} untuk mengabadikan pemandangan sekitar ${cluster}.`;
      if (tourism === "gallery") return `Galeri seni dan ruang pamer kreatif${locPhrase} dengan sudut visual menarik.`;
      if (tourism === "artwork") return `Instalasi karya seni dan penanda ruang publik${locPhrase} yang cocok untuk berfoto.`;
      if (manMade === "lighthouse") return `Mercusuar pesisir${locPhrase} dengan lanskap laut terbuka sebagai latar foto.`;
      if (manMade === "tower") return `Menara ikonik${locPhrase} yang menjadi landmark visual kawasan ${cluster}.`;
      if (manMade === "bridge") return `Jembatan ikonik${locPhrase} yang sering dijadikan latar foto perjalanan.`;
      return `Titik foto dan panorama${locPhrase}.`;

    case "oleh_oleh":
      if (amenity === "marketplace") return `Pasar lokal${locPhrase} untuk berburu bahan khas, jajanan tradisional, dan oleh-oleh ${destName}.`;
      if (shop === "souvenir" || shop === "gift" || shop === "craft") {
        return `Toko cinderamata dan kerajinan khas${locPhrase} untuk membawa pulang buah tangan ${destName}.`;
      }
      if (shop === "bakery" || shop === "pastry" || shop === "confectionery") {
        return `Toko roti, kue, atau camilan${locPhrase} yang pas sebagai oleh-oleh perjalanan.`;
      }
      if (shop === "coffee" || shop === "tea") {
        return `Gerai kopi atau teh${locPhrase} untuk berburu biji kopi dan minuman khas daerah.`;
      }
      if (shop === "clothes") {
        return `Toko busana dan tekstil lokal${locPhrase}, cek koleksi batik atau motif khas ${destName}.`;
      }
      return `Pusat belanja oleh-oleh dan buah tangan${locPhrase}.`;
  }
}

function buildInsiderTip(
  category: SpotCategory,
  tags: Record<string, string>,
  bestTime: BestTimeSlot
): string {
  const hoursNote = tags.opening_hours
    ? `Jam tercatat di peta: ${tags.opening_hours.slice(0, 60)}.`
    : "";

  switch (category) {
    case "kuliner":
      return (
        hoursNote ||
        `Konfirmasi jam buka dan ketersediaan menu terlebih dahulu sebelum datang pada jam ${bestTime}.`
      );
    case "wisata":
      return hoursNote
        ? `${hoursNote} Datang lebih awal saat akhir pekan untuk menghindari antrean.`
        : `Cek jam operasional terbaru serta kemungkinan biaya parkir atau wahana tambahan.`;
    case "alam":
      return bestTime === "pagi"
        ? "Berangkat pagi agar cuaca masih cerah dan bawa alas kaki yang nyaman serta tidak licin."
        : "Bawa air minum cukup dan perhatikan kondisi cuaca terutama saat sore hari.";
    case "budaya":
      return tags.amenity === "place_of_worship"
        ? "Kenakan pakaian sopan dan hormati waktu ibadah pengunjung setempat."
        : hoursNote || "Cek hari tutup operasional museum/situs (sebagian tutup pada hari Senin).";
    case "foto":
      return bestTime === "sore"
        ? "Manfaatkan cahaya golden hour 30–45 menit sebelum matahari terbenam untuk hasil terbaik."
        : "Datang di luar jam sibuk agar sudut foto lebih leluasa dan minim keramaian.";
    case "oleh_oleh":
      return tags.amenity === "marketplace"
        ? "Siapkan uang tunai kecil dan tanyakan daya tahan makanan bila hendak dibawa perjalanan jauh."
        : "Cek masa simpan produk serta opsi kemasan dus untuk dibawa di bagasi atau kabin.";
  }
}

function mapCuratedSpots(dest: CuratedDestination): CatalogRow[] {
  return dest.spots.map((spot: CuratedSpot) => ({
    id: spot.id,
    destination_slug: dest.slug,
    name: cleanName(spot.name),
    category: spot.category,
    area_cluster: spot.area_cluster,
    lat: spot.lat,
    lng: spot.lng,
    ticket_idr: spot.ticket_idr,
    duration_min: spot.duration_min,
    best_time: spot.best_time,
    vibe_tags: spot.vibe_tags,
    short_desc: spot.short_desc,
    insider_tip: spot.insider_tip,
    source: "curated",
    is_featured: true,
    osm_id: null,
  }));
}

function selectOsmSpotsForDestination(
  dest: CuratedDestination,
  elements: OverpassElement[],
  curatedRows: CatalogRow[]
): CatalogRow[] {
  const clusters = buildClusterCentroids(dest);

  // Track already accepted curated names & coordinates
  const acceptedNamesGlobal = new Set<string>();
  const acceptedCoordsByCat = new Map<SpotCategory, { lat: number; lng: number }[]>();
  const curatedCountByCat = new Map<SpotCategory, number>();

  for (const cat of CATEGORIES) {
    acceptedCoordsByCat.set(cat, []);
    curatedCountByCat.set(cat, 0);
  }

  for (const row of curatedRows) {
    acceptedNamesGlobal.add(normalizeName(row.name));
    acceptedCoordsByCat.get(row.category)?.push({ lat: row.lat, lng: row.lng });
    curatedCountByCat.set(
      row.category,
      (curatedCountByCat.get(row.category) ?? 0) + 1
    );
  }

  // Classify & score all OSM elements
  const pools = new Map<SpotCategory, ScoredCandidate[]>();
  const extraFotoCandidates: ScoredCandidate[] = [];
  for (const cat of CATEGORIES) pools.set(cat, []);

  for (const el of elements) {
    const tags = el.tags;
    if (!tags) continue;
    const rawName = tags.name || tags["name:id"] || tags["name:en"];
    if (!rawName) continue;
    const name = cleanName(rawName);
    if (!isValidName(name)) continue;

    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    if (Number.isNaN(lat) || Number.isNaN(lng)) continue;

    const category = classifyElement(name, tags);
    if (!category) continue;

    const normName = normalizeName(name);
    if (acceptedNamesGlobal.has(normName)) continue;
    // Skip near-exact substring match against curated spot names (e.g. "Dusun Semilir" vs "Dusun Semilir Eco Park Bawen")
    if (
      normName.length >= 10 &&
      curatedRows.some((cr) => {
        const cn = normalizeName(cr.name);
        return cn.includes(normName) || (cn.length >= 10 && normName.includes(cn));
      })
    ) {
      continue;
    }

    const osmId = `${el.type}/${el.id}`;
    const { score, isChain } = scoreCandidate(
      name,
      tags,
      category,
      lat,
      lng,
      clusters
    );

    // Filter out clearly weak generic clothes shops or chains? Keep chains as fallback in kuliner only if score still ok? No, push them to end.
    const candidate: ScoredCandidate = {
      element: el,
      osmId,
      name,
      normName,
      category,
      lat,
      lng,
      tags,
      score,
      isChain,
    };
    pools.get(category)!.push(candidate);

    // Save scenic alam / attraction spots as secondary photo candidates if `foto` runs short
    if (
      category === "alam" &&
      (PANORAMA_KEYWORDS.test(name) ||
        ["beach", "waterfall", "peak", "bay"].includes(
          (tags.natural || "").toLowerCase()
        ) ||
        tags.waterway === "waterfall")
    ) {
      extraFotoCandidates.push({
        ...candidate,
        category: "foto",
        score: score - 12,
      });
    }
  }

  const selected: CatalogRow[] = [];

  // Process primary categories (process foto last so we can supplement if needed with truly scenic distinct spots)
  const order: SpotCategory[] = [
    "wisata",
    "kuliner",
    "alam",
    "budaya",
    "oleh_oleh",
    "foto",
  ];

  for (const cat of order) {
    const needed = Math.max(
      0,
      TARGET_PER_CATEGORY - (curatedCountByCat.get(cat) ?? 0)
    );
    if (needed === 0) continue;

    let candidates = pools.get(cat)!;
    // Sort: non-chains first, then higher score, then stable deterministic tie-break
    candidates.sort(
      (a, b) =>
        Number(a.isChain) - Number(b.isChain) ||
        b.score - a.score ||
        stableHash(a.osmId) - stableHash(b.osmId)
    );

    // Skip generic chain restaurants/shops unless we truly have nothing else (and never more than 1 per brand norm name)
    const coords = acceptedCoordsByCat.get(cat)!;
    let picked = 0;
    let marketplaceCount = 0;

    const tryPick = (c: ScoredCandidate, allowChain: boolean, allowExtraMarket = false) => {
      if (picked >= needed) return;
      if (c.isChain && !allowChain) return;
      if (
        cat === "oleh_oleh" &&
        c.tags.amenity === "marketplace" &&
        marketplaceCount >= 8 &&
        !allowExtraMarket
      ) {
        return;
      }
      if (acceptedNamesGlobal.has(c.normName)) return;
      // Avoid near-duplicate entries within 80 meters in the same category
      const tooClose = coords.some(
        (p) => haversineMeters(p.lat, p.lng, c.lat, c.lng) < DEDUPE_DISTANCE_METERS
      );
      if (tooClose) return;

      acceptedNamesGlobal.add(c.normName);
      coords.push({ lat: c.lat, lng: c.lng });
      if (cat === "oleh_oleh" && c.tags.amenity === "marketplace") {
        marketplaceCount++;
      }

      const areaCluster = matchAreaCluster(c.lat, c.lng, clusters, dest.name);
      const ticketIdr = estimateTicketIdr(cat, c.tags, dest.cost_tier, c.osmId);
      const durationMin = estimateDurationMin(cat, c.tags, c.osmId);
      const bestTime = inferBestTime(cat, c.name, c.tags, c.osmId);
      const vibeTags = inferVibeTags(cat, c.tags, ticketIdr, false);
      const shortDesc = buildShortDesc(
        c.name,
        cat,
        c.tags,
        areaCluster,
        dest.name
      );
      const insiderTip = buildInsiderTip(cat, c.tags, bestTime);
      const shortType = c.element.type[0];

      selected.push({
        id: `osm-${dest.slug}-${shortType}${c.element.id}`,
        destination_slug: dest.slug,
        name: c.name,
        category: cat,
        area_cluster: areaCluster,
        lat: Number(c.lat.toFixed(6)),
        lng: Number(c.lng.toFixed(6)),
        ticket_idr: ticketIdr,
        duration_min: durationMin,
        best_time: bestTime,
        vibe_tags: vibeTags,
        short_desc: shortDesc,
        insider_tip: insiderTip,
        source: "osm",
        is_featured: false,
        osm_id: c.osmId,
      });
      picked++;
    };

    // Pass 1: non-chain authentic places
    for (const c of candidates) {
      if (picked >= needed) break;
      tryPick(c, false);
    }

    // Pass 2: for `foto`, supplement from unused panoramic spots if still under 50
    if (cat === "foto" && picked < needed && extraFotoCandidates.length > 0) {
      extraFotoCandidates.sort(
        (a, b) =>
          b.score - a.score || stableHash(a.osmId) - stableHash(b.osmId)
      );
      for (const c of extraFotoCandidates) {
        if (picked >= needed) break;
        tryPick(c, false);
      }
    }

    // Pass 3: avoid leaving category nearly empty if only a chain/marketplace remains (never add retail chains to oleh_oleh)
    if (cat === "kuliner" && picked < needed) {
      for (const c of candidates) {
        if (picked >= needed) break;
        tryPick(c, true);
      }
    }
    if (cat === "oleh_oleh" && picked < needed) {
      for (const c of candidates) {
        if (picked >= needed) break;
        tryPick(c, false, true);
      }
    }
  }

  return selected;
}

async function upsertCuratedBatch(
  client: PoolClient,
  rows: CatalogRow[]
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const chunk = rows.slice(i, i + BATCH_SIZE);
    const values: unknown[] = [];
    const placeholders: string[] = [];

    chunk.forEach((row, idx) => {
      const base = idx * 16;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}, $${base + 13}, $${base + 14}, $${base + 15}, $${base + 16}, NOW())`
      );
      values.push(
        row.id,
        row.destination_slug,
        row.name,
        row.category,
        row.area_cluster,
        row.lat,
        row.lng,
        row.ticket_idr,
        row.duration_min,
        row.best_time,
        row.vibe_tags,
        row.short_desc,
        row.insider_tip,
        row.source,
        row.is_featured,
        row.osm_id
      );
    });

    await client.query(
      `INSERT INTO destination_catalog (
        id, destination_slug, name, category, area_cluster, lat, lng,
        ticket_idr, duration_min, best_time, vibe_tags, short_desc,
        insider_tip, source, is_featured, osm_id, updated_at
      ) VALUES ${placeholders.join(",\n")}
      ON CONFLICT (id) DO UPDATE SET
        destination_slug = EXCLUDED.destination_slug,
        name = EXCLUDED.name,
        category = EXCLUDED.category,
        area_cluster = EXCLUDED.area_cluster,
        lat = EXCLUDED.lat,
        lng = EXCLUDED.lng,
        ticket_idr = EXCLUDED.ticket_idr,
        duration_min = EXCLUDED.duration_min,
        best_time = EXCLUDED.best_time,
        vibe_tags = EXCLUDED.vibe_tags,
        short_desc = EXCLUDED.short_desc,
        insider_tip = EXCLUDED.insider_tip,
        source = EXCLUDED.source,
        is_featured = EXCLUDED.is_featured,
        osm_id = EXCLUDED.osm_id,
        updated_at = NOW()`,
      values
    );
  }
}

async function insertOsmBatch(
  client: PoolClient,
  rows: CatalogRow[]
): Promise<void> {
  if (rows.length === 0) return;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const chunk = rows.slice(i, i + BATCH_SIZE);
    const values: unknown[] = [];
    const placeholders: string[] = [];

    chunk.forEach((row, idx) => {
      const base = idx * 16;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}, $${base + 13}, $${base + 14}, $${base + 15}, $${base + 16})`
      );
      values.push(
        row.id,
        row.destination_slug,
        row.name,
        row.category,
        row.area_cluster,
        row.lat,
        row.lng,
        row.ticket_idr,
        row.duration_min,
        row.best_time,
        row.vibe_tags,
        row.short_desc,
        row.insider_tip,
        row.source,
        row.is_featured,
        row.osm_id
      );
    });

    await client.query(
      `INSERT INTO destination_catalog (
        id, destination_slug, name, category, area_cluster, lat, lng,
        ticket_idr, duration_min, best_time, vibe_tags, short_desc,
        insider_tip, source, is_featured, osm_id
      ) VALUES ${placeholders.join(",\n")}
      ON CONFLICT (id) DO NOTHING`,
      values
    );
  }
}

function summarizeCounts(rows: CatalogRow[]): string {
  const counts: Record<SpotCategory, number> = {
    wisata: 0,
    kuliner: 0,
    alam: 0,
    budaya: 0,
    foto: 0,
    oleh_oleh: 0,
  };
  for (const r of rows) counts[r.category]++;
  return CATEGORIES.map((c) => `${c}:${counts[c]}`).join(" ");
}

async function main() {
  const { slug, refresh, curatedOnly, skipOsm } = parseArgs();

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set in .env.local");
  }

  const targets = slug
    ? CURATED_DESTINATIONS.filter((d) => d.slug.toLowerCase() === slug)
    : CURATED_DESTINATIONS;

  if (targets.length === 0) {
    throw new Error(
      `Destination slug "${slug}" not found. Available: ${CURATED_DESTINATIONS.map((d) => d.slug).join(", ")}`
    );
  }

  console.log(
    `Seeding ${targets.length} destination(s) (target ${TARGET_PER_CATEGORY}/category, refresh=${refresh}, curatedOnly=${curatedOnly || skipOsm})`
  );

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();

  try {
    let totalCurated = 0;
    let totalOsm = 0;
    const failedSlugs: string[] = [];

    for (let i = 0; i < targets.length; i++) {
      const dest = targets[i];
      console.log(
        `\n[${i + 1}/${targets.length}] ${dest.slug} (${dest.name})`
      );

      // Step 1: Curated spots (always upserted with is_featured = true)
      const curatedRows = mapCuratedSpots(dest);
      await upsertCuratedBatch(client, curatedRows);
      totalCurated += curatedRows.length;
      console.log(
        `  curated: ${curatedRows.length} (${summarizeCounts(curatedRows)})`
      );

      if (curatedOnly || skipOsm) continue;

      // Step 2: Fetch OSM spots (from cache or Overpass with mirror fallback)
      try {
        const { elements, fromCache, mirror } = await fetchOsmForDestination(
          dest,
          refresh
        );
        console.log(
          `  osm raw: ${elements.length} (${fromCache ? "cache" : new URL(mirror).hostname})`
        );

        const osmRows = selectOsmSpotsForDestination(
          dest,
          elements,
          curatedRows
        );
        await insertOsmBatch(client, osmRows);
        totalOsm += osmRows.length;

        const combined = [...curatedRows, ...osmRows];
        console.log(
          `  osm added: ${osmRows.length} | total: ${combined.length} (${summarizeCounts(combined)})`
        );

        // Polite delay between live Overpass requests
        if (!fromCache && i < targets.length - 1) {
          await sleep(OVERPASS_DELAY_MS);
        }
      } catch (err) {
        failedSlugs.push(dest.slug);
        console.error(
          `  [ERROR] OSM import failed for ${dest.slug}:`,
          err instanceof Error ? err.message : err
        );
        if (i < targets.length - 1) {
          await sleep(OVERPASS_DELAY_MS);
        }
      }
    }

    console.log(
      `\nDone. Curated upserted: ${totalCurated} | OSM selected/inserted: ${totalOsm}`
    );
    if (failedSlugs.length > 0) {
      console.warn(`Failed OSM slugs (${failedSlugs.length}): ${failedSlugs.join(", ")}`);
    }

    // Print verification summary from DB
    const summary = await client.query<{
      destination_slug: string;
      category: string;
      cnt: string;
      curated_cnt: string;
      osm_cnt: string;
    }>(
      `SELECT
        destination_slug,
        category,
        COUNT(*)::text AS cnt,
        COUNT(*) FILTER (WHERE source = 'curated')::text AS curated_cnt,
        COUNT(*) FILTER (WHERE source = 'osm')::text AS osm_cnt
       FROM destination_catalog
       ${slug ? "WHERE destination_slug = $1" : ""}
       GROUP BY destination_slug, category
       ORDER BY destination_slug, category`,
      slug ? [slug] : []
    );

    const byDest = new Map<string, Record<string, string>>();
    for (const row of summary.rows) {
      let entry = byDest.get(row.destination_slug);
      if (!entry) {
        entry = {};
        byDest.set(row.destination_slug, entry);
      }
      entry[row.category] = `${row.cnt}(${row.curated_cnt}+${row.osm_cnt})`;
    }

    console.log("\n=== Neon destination_catalog summary (total(curated+osm)) ===");
    for (const [dSlug, cats] of byDest.entries()) {
      const line = CATEGORIES.map((c) => `${c}=${cats[c] ?? "0"}`).join(" | ");
      console.log(`${dSlug}: ${line}`);
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
