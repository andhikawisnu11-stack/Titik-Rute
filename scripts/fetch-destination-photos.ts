import fs from "node:fs";
import path from "node:path";

const USER_AGENT =
  "TitikRuteAssetFetcher/1.0 (https://github.com/andhikawisnu11-stack/Titik-Rute; travel-asset-script)";
const OUTPUT_DIR = path.join(process.cwd(), "public", "destinations");
const CREDITS_FILE = path.join(
  process.cwd(),
  "lib",
  "data",
  "destinations",
  "photo-credits.ts"
);

const MIN_FILE_BYTES = 15 * 1024;
// Standard Wikimedia thumbnail width close to ~1200px
const TARGET_WIDTH = 1280;

interface TargetDestination {
  slug: string;
  label: string;
  queries: string[];
  mustContainAny?: string[];
}

// 16 destinations to fetch (the other 4 reuse /hero/*.jpg:
// yogyakarta -> prambanan.jpg, malang-batu-bromo -> bromo.jpg,
// labuan-bajo-komodo -> padar.jpg, raja-ampat -> wayag.jpg)
const TARGETS: TargetDestination[] = [
  {
    slug: "bandung",
    label: "Bandung",
    queries: [
      "Situ Patenggang",
      "Gedung Sate Bandung",
      "Kawah Putih Ciwidey",
    ],
  },
  {
    slug: "bogor-puncak",
    label: "Bogor & Puncak",
    queries: [
      "Kebun Raya Bogor",
      "Bogor Botanical Gardens",
      "Tea plantation Puncak",
      "Istana Bogor",
    ],
    mustContainAny: ["bogor", "puncak", "kebun raya", "botanical", "tea"],
  },
  {
    slug: "jakarta-kepulauan-seribu",
    label: "Jakarta & Kep. Seribu",
    queries: [
      "Monumen Nasional",
      "Monas Jakarta",
      "Bundaran HI",
    ],
    mustContainAny: ["monas", "monumen nasional", "bundaran", "jakarta", "kota tua"],
  },
  {
    slug: "semarang-karimunjawa",
    label: "Semarang & Karimunjawa",
    queries: [
      "Lawang Sewu Semarang",
      "Gereja Blenduk Semarang",
      "Karimunjawa",
    ],
  },
  {
    slug: "solo-karanganyar",
    label: "Solo & Karanganyar",
    queries: [
      "Candi Sukuh",
      "Candi Cetho",
      "Grojogan Sewu",
      "Pura Mangkunegaran",
    ],
    mustContainAny: ["cetho", "sukuh", "mangkunegaran", "grojogan", "sheikh zayed"],
  },
  {
    slug: "dieng-wonosobo",
    label: "Dieng & Wonosobo",
    queries: [
      "Arjuna Temple Dieng",
      "Candi Arjuna Dieng",
      "Telaga Warna Dieng",
      "Kawah Sikidang",
    ],
    mustContainAny: ["dieng", "arjuna", "telaga warna", "sikidang", "sikunir"],
  },
  {
    slug: "banyuwangi",
    label: "Banyuwangi",
    queries: [
      "Ijen crater lake",
      "Kawah Ijen",
      "Ijen volcano",
      "Baluran",
    ],
    mustContainAny: ["ijen", "baluran", "banyuwangi"],
  },
  {
    slug: "surabaya-madura",
    label: "Surabaya & Madura",
    queries: [
      "Tugu Pahlawan Surabaya",
      "Suramadu Bridge",
      "Jembatan Suramadu",
    ],
  },
  {
    slug: "bali-nusa-penida",
    label: "Bali (Selatan, Ubud & Nusa Penida)",
    queries: [
      "Kelingking Beach Nusa Penida",
      "Ulun Danu Bratan",
      "Uluwatu Temple",
    ],
  },
  {
    slug: "lombok-gili",
    label: "Lombok & Gili",
    queries: [
      "Tanjung Aan Lombok",
      "Gili Trawangan",
      "Bukit Merese",
    ],
  },
  {
    slug: "medan-danau-toba",
    label: "Medan & Danau Toba",
    queries: [
      "Lake Toba",
      "Danau Toba",
      "Pulau Samosir",
    ],
    mustContainAny: ["toba", "samosir", "parapat"],
  },
  {
    slug: "padang-bukittinggi",
    label: "Padang & Bukittinggi",
    queries: [
      "Lembah Harau",
      "Jam Gadang",
      "Ngarai Sianok",
    ],
  },
  {
    slug: "belitung",
    label: "Belitung",
    queries: [
      "Tanjung Tinggi",
      "Lengkuas Island",
      "Pulau Lengkuas",
      "Belitung beach",
    ],
    mustContainAny: ["belitung", "tanjung tinggi", "lengkuas", "belitong"],
  },
  {
    slug: "lampung-pahawang",
    label: "Lampung & Pahawang",
    queries: [
      "Pahawang",
      "Pulau Pahawang",
      "Menara Siger",
      "Teluk Kiluan",
      "Pantai Tanjung Setia",
    ],
    mustContainAny: ["pahawang", "siger", "kiluan", "lampung", "tanjung setia"],
  },
  {
    slug: "makassar-toraja",
    label: "Makassar & Toraja",
    queries: [
      "Rammang-Rammang",
      "Kete Kesu",
      "Tongkonan Toraja",
    ],
  },
  {
    slug: "manado-bunaken",
    label: "Manado & Bunaken",
    queries: [
      "Bunaken",
      "Siladen",
      "Tomohon",
      "Manado",
    ],
    mustContainAny: ["bunaken", "siladen", "linow", "manado", "tondano", "tomohon", "lokon"],
  },
];

interface WikimediaPage {
  pageid: number;
  title: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    width?: number;
    height?: number;
    size?: number;
    mime?: string;
    descriptionurl?: string;
    extmetadata?: {
      Artist?: { value?: string };
      LicenseShortName?: { value?: string };
      DateTimeOriginal?: { value?: string };
    };
  }>;
}

interface PhotoCreditEntry {
  slug: string;
  file: string;
  source: "local-hero" | "wikimedia-commons";
  title: string;
  author: string;
  license: string;
  sourceUrl: string;
}

const LOCAL_HERO_CREDITS: PhotoCreditEntry[] = [
  {
    slug: "yogyakarta",
    file: "/hero/prambanan.jpg",
    source: "local-hero",
    title: "Candi Prambanan, Yogyakarta",
    author: "TitikRute Local Hero Asset",
    license: "Existing project asset",
    sourceUrl: "/hero/prambanan.jpg",
  },
  {
    slug: "malang-batu-bromo",
    file: "/hero/bromo.jpg",
    source: "local-hero",
    title: "Kaldera Gunung Bromo, Jawa Timur",
    author: "TitikRute Local Hero Asset",
    license: "Existing project asset",
    sourceUrl: "/hero/bromo.jpg",
  },
  {
    slug: "labuan-bajo-komodo",
    file: "/hero/padar.jpg",
    source: "local-hero",
    title: "Pulau Padar, Labuan Bajo",
    author: "TitikRute Local Hero Asset",
    license: "Existing project asset",
    sourceUrl: "/hero/padar.jpg",
  },
  {
    slug: "raja-ampat",
    file: "/hero/wayag.jpg",
    source: "local-hero",
    title: "Wayag, Raja Ampat",
    author: "TitikRute Local Hero Asset",
    license: "Existing project asset",
    sourceUrl: "/hero/wayag.jpg",
  },
];

const BAD_TITLE_KEYWORDS = [
  "logo",
  "map",
  "peta",
  "flag",
  "coat of arms",
  "icon",
  "stamp",
  "poster",
  "banner",
  "diagram",
  "chart",
  "locator",
  "ticket",
  "coin",
  "collectie",
  "tropenmuseum",
  "nmvwereldculturen",
  "kitlv",
  "rijksmuseum",
  "raden saleh",
  "painting",
  "lukisan",
  "engraving",
  "sketch",
  "drawing",
  "postcard",
  "portrait",
  "potret",
  "adipati",
  "pakubuwono",
  "sultan",
  "president",
  "jokowi",
  "busway",
  "transjakarta",
  "buitenzorg",
  "batavia",
  "stamp",
  "signboard",
  "plaque",
  "plang",
  "papan",
  "informasi",
  "petunjuk",
  "monochrome",
  "black and white",
];

function stripHtml(raw: string | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function isJpegBuffer(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function isWebpBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function isBadTitle(title: string): boolean {
  const lower = title.toLowerCase();
  if (BAD_TITLE_KEYWORDS.some((kw) => lower.includes(kw))) return true;
  // Filter out obvious historical years 1600-1989 in file title
  if (/\b(1[6-8]\d{2}|19[0-8]\d)\b/.test(lower)) return true;
  return false;
}

function isBadDate(dateRaw: string | undefined): boolean {
  if (!dateRaw) return false;
  const yearMatch = /\b(1[6-9]\d{2}|20[0-2]\d)\b/.exec(dateRaw);
  if (!yearMatch) return false;
  const year = Number.parseInt(yearMatch[1], 10);
  return year < 2005;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildExistingCreditsMap(): Map<string, PhotoCreditEntry> {
  const map = new Map<string, PhotoCreditEntry>();
  if (!fs.existsSync(CREDITS_FILE)) return map;
  const raw = fs.readFileSync(CREDITS_FILE, "utf8");
  const startIdx = raw.indexOf("= {");
  if (startIdx < 0) return map;
  const blockRegex =
    /"([a-z0-9-]+)":\s*\{\s*slug:\s*"([^"]+)",\s*file:\s*"([^"]+)",\s*source:\s*"([^"]+)",\s*title:\s*"((?:\\.|[^"])*)",\s*author:\s*"((?:\\.|[^"])*)",\s*license:\s*"((?:\\.|[^"])*)",\s*sourceUrl:\s*"((?:\\.|[^"])*)",?\s*\}/g;
  let m: RegExpExecArray | null;
  while ((m = blockRegex.exec(raw)) !== null) {
    map.set(m[1], {
      slug: m[2],
      file: m[3],
      source: m[4] as PhotoCreditEntry["source"],
      title: JSON.parse(`"${m[5]}"`),
      author: JSON.parse(`"${m[6]}"`),
      license: JSON.parse(`"${m[7]}"`),
      sourceUrl: JSON.parse(`"${m[8]}"`),
    });
  }
  return map;
}

async function searchWikimediaCandidates(
  query: string,
  mustContainAny?: string[]
): Promise<WikimediaPage[]> {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrnamespace: "6",
    gsrlimit: "15",
    gsrsearch: `${query} filetype:bitmap`,
    prop: "imageinfo",
    iiprop: "url|size|mime|extmetadata",
    iiurlwidth: String(TARGET_WIDTH),
  });

  const url = `https://commons.wikimedia.org/w/api.php?${params.toString()}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  });

  if (!res.ok) {
    throw new Error(`Wikimedia API HTTP ${res.status} for "${query}"`);
  }

  const data = (await res.json()) as {
    query?: { pages?: Record<string, WikimediaPage> };
  };
  const pages = Object.values(data.query?.pages ?? {});

  return pages
    .filter((page) => {
      if (isBadTitle(page.title)) return false;
      const lowerTitle = page.title.toLowerCase();
      if (
        mustContainAny &&
        mustContainAny.length > 0 &&
        !mustContainAny.some((kw) => lowerTitle.includes(kw))
      ) {
        return false;
      }
      const info = page.imageinfo?.[0];
      if (!info) return false;
      if (info.mime !== "image/jpeg" && info.mime !== "image/webp") return false;
      if (isBadDate(stripHtml(info.extmetadata?.DateTimeOriginal?.value))) {
        return false;
      }
      const w = info.width ?? 0;
      const h = info.height ?? 0;
      if (w < 900 || h < 500) return false;
      const ratio = w / h;
      if (ratio < 1.25 || ratio > 2.0) return false;
      return Boolean(info.thumburl || info.url);
    })
    .sort((a, b) => {
      const ia = a.imageinfo![0];
      const ib = b.imageinfo![0];
      const diffA = Math.abs((ia.width ?? 1600) / (ia.height ?? 1000) - 1.55);
      const diffB = Math.abs((ib.width ?? 1600) / (ib.height ?? 1000) - 1.55);
      return diffA - diffB;
    });
}

async function downloadImageWithRetry(
  url: string
): Promise<{ buf: Buffer | null; status: number }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "image/jpeg,image/webp,image/*",
      },
    });
    if (res.status === 429) {
      await sleep(2500 * (attempt + 1));
      continue;
    }
    if (!res.ok) {
      return { buf: null, status: res.status };
    }
    const arr = await res.arrayBuffer();
    const buf = Buffer.from(arr);
    if (buf.length < MIN_FILE_BYTES) {
      return { buf: null, status: res.status };
    }
    if (!isJpegBuffer(buf) && !isWebpBuffer(buf)) {
      return { buf: null, status: res.status };
    }
    return { buf, status: res.status };
  }
  return { buf: null, status: 429 };
}

function writeCreditsFile(credits: PhotoCreditEntry[]) {
  const lines = [
    "export interface DestinationPhotoCredit {",
    "  slug: string;",
    "  file: string;",
    '  source: "local-hero" | "wikimedia-commons";',
    "  title: string;",
    "  author: string;",
    "  license: string;",
    "  sourceUrl: string;",
    "}",
    "",
    "export const DESTINATION_PHOTO_CREDITS: Record<string, DestinationPhotoCredit> = {",
  ];

  for (const c of credits) {
    lines.push(`  ${JSON.stringify(c.slug)}: {`);
    lines.push(`    slug: ${JSON.stringify(c.slug)},`);
    lines.push(`    file: ${JSON.stringify(c.file)},`);
    lines.push(`    source: ${JSON.stringify(c.source)},`);
    lines.push(`    title: ${JSON.stringify(c.title)},`);
    lines.push(`    author: ${JSON.stringify(c.author)},`);
    lines.push(`    license: ${JSON.stringify(c.license)},`);
    lines.push(`    sourceUrl: ${JSON.stringify(c.sourceUrl)},`);
    lines.push("  },");
  }

  lines.push("};");
  lines.push("");

  fs.writeFileSync(CREDITS_FILE, lines.join("\n"), "utf8");
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlySlugs = onlyArg
    ? new Set(
        onlyArg
          .replace("--only=", "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    : null;

  const creditsMap = buildExistingCreditsMap();
  for (const hc of LOCAL_HERO_CREDITS) {
    creditsMap.set(hc.slug, hc);
  }

  const activeTargets = onlySlugs
    ? TARGETS.filter((t) => onlySlugs.has(t.slug))
    : TARGETS;

  const succeeded: Array<{ slug: string; bytes: number; title: string }> = [];
  const failed: Array<{ slug: string; label: string; reason: string }> = [];

  for (const target of activeTargets) {
    const outPath = path.join(OUTPUT_DIR, `${target.slug}.jpg`);
    let fetched = false;
    let lastReason = "Tidak ada gambar valid >15KB dari Wikimedia Commons API";

    for (const query of target.queries) {
      try {
        const candidates = await searchWikimediaCandidates(
          query,
          target.mustContainAny
        );
        if (candidates.length === 0) {
          lastReason = `0 kandidat cocok untuk "${query}"`;
        }
        for (const candidate of candidates.slice(0, 6)) {
          const info = candidate.imageinfo?.[0];
          const downloadUrl = info?.thumburl || info?.url;
          if (!downloadUrl) continue;

          await sleep(750);
          const { buf, status } = await downloadImageWithRetry(downloadUrl);
          if (!buf) {
            lastReason = `HTTP ${status} / ukuran <15KB untuk ${candidate.title}`;
            continue;
          }

          fs.writeFileSync(outPath, buf);
          const author =
            stripHtml(info?.extmetadata?.Artist?.value) ||
            "Wikimedia Commons Contributor";
          const license =
            stripHtml(info?.extmetadata?.LicenseShortName?.value) ||
            "CC / Wikimedia Commons";
          const sourceUrl =
            info?.descriptionurl ||
            `https://commons.wikimedia.org/wiki/${encodeURIComponent(candidate.title.replace(/ /g, "_"))}`;

          creditsMap.set(target.slug, {
            slug: target.slug,
            file: `/destinations/${target.slug}.jpg`,
            source: "wikimedia-commons",
            title: candidate.title.replace(/^File:/i, ""),
            author: author.slice(0, 120),
            license: license.slice(0, 80),
            sourceUrl,
          });

          succeeded.push({
            slug: target.slug,
            bytes: buf.length,
            title: candidate.title.replace(/^File:/i, ""),
          });
          console.log(
            `OK  ${target.slug.padEnd(26)} ${(buf.length / 1024).toFixed(1).padStart(6)} KB  ${candidate.title}`
          );
          fetched = true;
          break;
        }
        if (fetched) break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastReason = msg;
        console.warn(`WARN ${target.slug} query "${query}": ${msg}`);
      }
      await sleep(500);
    }

    if (!fetched) {
      failed.push({
        slug: target.slug,
        label: target.label,
        reason: lastReason,
      });
      console.error(`FAIL ${target.slug} (${target.label}) -> ${lastReason}`);
    }
  }

  const sortedCredits = Array.from(creditsMap.values()).sort((a, b) =>
    a.slug.localeCompare(b.slug)
  );
  writeCreditsFile(sortedCredits);

  console.log("\n=== RINGKASAN ===");
  console.log(`Berhasil unduh: ${succeeded.length}/${activeTargets.length}`);
  console.log(`Gagal: ${failed.length}`);
  for (const f of failed) {
    console.log(`- ${f.slug}: ${f.reason}`);
  }
  console.log(`Credits ditulis ke: ${CREDITS_FILE}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
