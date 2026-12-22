import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { Pool, type PoolClient } from "@neondatabase/serverless";

// Load .env.local first (Next.js convention), then fallback to .env.
dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

type Level = "prov" | "kab" | "kec" | "desa";

interface RawRegionRecord {
  code: string;
  name: string;
  lat?: number | null;
  lng?: number | null;
  timezone?: string | null;
  adm4?: string | null;
}

interface KabRow {
  code: string;
  level: "prov" | "kab";
  name: string;
  provinceName: string;
  islandGroup: string;
  timezone: "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura";
  lat: number | null;
  lng: number | null;
  fuelRegionKey: string;
  costTierKey: string;
}

interface DesaRow {
  code: string;
  adm4Code: string | null;
  kabCode: string;
  kecName: string;
  desaName: string;
  lat: number | null;
  lng: number | null;
}

const DATA_DIR = path.resolve(process.cwd(), "scripts/data");
const BATCH_SIZE = 750;

// Fallback timezone per Kepmendagri 2-digit province prefix.
function getTimezoneByProvince(
  provCode: string
): "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura" {
  // WITA (UTC+8): Bali, NTB, NTT, Kalsel, Kaltim, Kaltara, semua Sulawesi
  if (
    ["51", "52", "53", "63", "64", "65", "71", "72", "73", "74", "75", "76"].includes(
      provCode
    )
  ) {
    return "Asia/Makassar";
  }
  // WIT (UTC+9): Maluku, Maluku Utara, semua Papua (91..96)
  if (["81", "82", "91", "92", "93", "94", "95", "96"].includes(provCode)) {
    return "Asia/Jayapura";
  }
  return "Asia/Jakarta";
}

function getFuelRegionKeyByProvince(provCode: string): string {
  if (["31", "32", "33", "34", "35", "36", "51", "52", "53"].includes(provCode)) {
    return "jawa_bali_ntb_ntt";
  }
  if (["13", "14", "21", "65"].includes(provCode)) {
    return "sumbar_riau_kepri_kaltara";
  }
  if (["11", "12", "15", "16", "17", "18", "19"].includes(provCode)) {
    return "sumatera_umum";
  }
  return "kal_sul_mal_papua";
}

function getIslandGroupByProvince(provCode: string): string {
  const n = Number.parseInt(provCode, 10);
  if (n >= 11 && n <= 21) return "sumatera";
  if (n >= 31 && n <= 36) return "jawa";
  if (n === 51) return "bali";
  if (n === 52 || n === 53) return "nusa_tenggara";
  if (n >= 61 && n <= 65) return "kalimantan";
  if (n >= 71 && n <= 76) return "sulawesi";
  if (n === 81 || n === 82) return "maluku";
  if (n >= 91 && n <= 96) return "papua";
  return "jawa";
}

function getDefaultCostTier(provCode: string, name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("raja ampat") || lower.includes("manggarai barat")) {
    return "tier_bahari_premium";
  }
  if (["51", "52", "53"].includes(provCode)) return "tier_wisata_populer";
  if (["31", "32", "33", "34", "35", "36"].includes(provCode)) {
    return "tier_ekonomis";
  }
  return "tier_menengah";
}

function detectLevel(code: string): Level | null {
  const parts = code.trim().split(".");
  if (parts.length === 1 && /^\d{2}$/.test(parts[0])) return "prov";
  if (parts.length === 2 && /^\d{2}\.\d{2}$/.test(code)) return "kab";
  if (parts.length === 3 && /^\d{2}\.\d{2}\.\d{2}$/.test(code)) return "kec";
  if (parts.length === 4 && /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(code)) return "desa";
  return null;
}

function normalizeTimezone(
  raw: string | null | undefined,
  provCode: string
): "Asia/Jakarta" | "Asia/Makassar" | "Asia/Jayapura" {
  const v = (raw ?? "").trim().toUpperCase();
  if (v === "ASIA/MAKASSAR" || v === "WITA" || v === "UTC+8" || v === "+08:00") {
    return "Asia/Makassar";
  }
  if (v === "ASIA/JAYAPURA" || v === "WIT" || v === "UTC+9" || v === "+09:00") {
    return "Asia/Jayapura";
  }
  if (v === "ASIA/JAKARTA" || v === "WIB" || v === "UTC+7" || v === "+07:00") {
    return "Asia/Jakarta";
  }
  return getTimezoneByProvince(provCode);
}

function parseSqlTuples(content: string): RawRegionRecord[] {
  const records: RawRegionRecord[] = [];
  // Matches ('11.01.01.2001','Keude Bakongan') or optional extra quoted/numeric cols
  const tupleRegex =
    /\(\s*'(\d{2}(?:\.\d{2}){0,2}(?:\.\d{4})?)'\s*,\s*'((?:[^'\\]|''|\\.)*)'(?:\s*,\s*([^)]*))?\)/g;

  let match: RegExpExecArray | null;
  while ((match = tupleRegex.exec(content)) !== null) {
    const code = match[1].trim();
    const name = match[2].replace(/''/g, "'").replace(/\\'/g, "'").trim();
    const extraRaw = match[3];
    let lat: number | null = null;
    let lng: number | null = null;
    let timezone: string | null = null;

    if (extraRaw) {
      const tokens = extraRaw
        .split(",")
        .map((t) => t.trim().replace(/^'|'$/g, ""));
      for (const tok of tokens) {
        if (/^Asia\//i.test(tok) || /^(WIB|WITA|WIT)$/i.test(tok)) {
          timezone = tok;
        } else if (/^-?\d+\.\d+$/.test(tok)) {
          const num = Number.parseFloat(tok);
          if (num >= -12 && num <= 7 && lat === null) {
            lat = num;
          } else if (num >= 94 && num <= 142 && lng === null) {
            lng = num;
          }
        }
      }
    }

    records.push({ code, name, lat, lng, timezone, adm4: code.length === 13 ? code : null });
  }
  return records;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuote = !inQuote;
      }
    } else if (ch === delimiter && !inQuote) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvFile(content: string): RawRegionRecord[] {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes(";") && !lines[0].includes(",") ? ";" : ",";
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());
  const hasHeader = headers.some((h) =>
    ["kode", "code", "id", "adm4", "nama", "name"].includes(h)
  );

  const idxOf = (names: string[]) => headers.findIndex((h) => names.includes(h));
  const codeIdx = hasHeader ? idxOf(["kode", "code", "id", "adm4", "wilayah_kode"]) : 0;
  const nameIdx = hasHeader ? idxOf(["nama", "name", "desa_name", "wilayah_nama"]) : 1;
  const latIdx = hasHeader ? idxOf(["lat", "latitude"]) : -1;
  const lngIdx = hasHeader ? idxOf(["lng", "lon", "longitude"]) : -1;
  const tzIdx = hasHeader ? idxOf(["timezone", "tz", "zona_waktu"]) : -1;
  const adm4Idx = hasHeader ? idxOf(["adm4", "adm4_code", "kode_bmkg"]) : -1;

  const startRow = hasHeader ? 1 : 0;
  const out: RawRegionRecord[] = [];

  for (let i = startRow; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i], delimiter);
    const code = (cols[codeIdx >= 0 ? codeIdx : 0] ?? "").trim();
    const name = (cols[nameIdx >= 0 ? nameIdx : 1] ?? "").trim();
    if (!code || !name || !detectLevel(code)) continue;

    const latRaw = latIdx >= 0 ? Number.parseFloat(cols[latIdx] ?? "") : NaN;
    const lngRaw = lngIdx >= 0 ? Number.parseFloat(cols[lngIdx] ?? "") : NaN;
    const tz = tzIdx >= 0 ? cols[tzIdx] || null : null;
    const adm4 = adm4Idx >= 0 ? cols[adm4Idx] || null : null;

    out.push({
      code,
      name,
      lat: Number.isFinite(latRaw) ? latRaw : null,
      lng: Number.isFinite(lngRaw) ? lngRaw : null,
      timezone: tz,
      adm4: adm4 && detectLevel(adm4) === "desa" ? adm4 : null,
    });
  }

  return out;
}

function parseJsonFile(content: string): RawRegionRecord[] {
  const parsed = JSON.parse(content) as unknown;
  const out: RawRegionRecord[] = [];

  const pushObj = (item: Record<string, unknown>, fallbackCode?: string) => {
    const rawCode = String(
      item.kode ?? item.code ?? item.adm4 ?? item.id ?? fallbackCode ?? ""
    ).trim();
    const rawName = String(
      item.nama ?? item.name ?? item.desa_name ?? item.label ?? ""
    ).trim();
    if (!rawCode || !rawName || !detectLevel(rawCode)) return;

    const latVal = item.lat ?? item.latitude;
    const lngVal = item.lng ?? item.lon ?? item.longitude;
    const lat = latVal !== undefined && latVal !== null ? Number(latVal) : NaN;
    const lng = lngVal !== undefined && lngVal !== null ? Number(lngVal) : NaN;
    const tz = item.timezone ?? item.tz ?? item.zona_waktu;
    const adm4 = item.adm4 ?? item.adm4_code ?? item.kode_bmkg;

    out.push({
      code: rawCode,
      name: rawName,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      timezone: typeof tz === "string" ? tz : null,
      adm4: typeof adm4 === "string" && detectLevel(adm4) === "desa" ? adm4 : null,
    });
  };

  if (Array.isArray(parsed)) {
    for (const row of parsed) {
      if (row && typeof row === "object") pushObj(row as Record<string, unknown>);
    }
  } else if (parsed && typeof parsed === "object") {
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof val === "string" && detectLevel(key)) {
        out.push({ code: key, name: val.trim(), adm4: detectLevel(key) === "desa" ? key : null });
      } else if (val && typeof val === "object") {
        pushObj(val as Record<string, unknown>, key);
      }
    }
  }

  return out;
}

async function getTableColumns(client: PoolClient, tableName: string): Promise<Set<string>> {
  const res = await client.query<{ column_name: string }>(
    `SELECT column_name
       FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1`,
    [tableName]
  );
  return new Set(res.rows.map((r) => r.column_name));
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL belum ditemukan di .env.local atau environment.");
    process.exit(1);
  }

  if (!fs.existsSync(DATA_DIR)) {
    console.error(`ERROR: Folder ${DATA_DIR} tidak ditemukan.`);
    process.exit(1);
  }

  const dataFiles = fs
    .readdirSync(DATA_DIR)
    .filter((f) => /\.(sql|csv|json)$/i.test(f))
    .sort();

  if (dataFiles.length === 0) {
    console.error(
      `ERROR: Tidak ada file .sql, .csv, atau .json di ${DATA_DIR}. Lihat scripts/data/README.md.`
    );
    process.exit(1);
  }

  console.log(`[1/5] Membaca ${dataFiles.length} file dari scripts/data/...`);
  const merged = new Map<string, RawRegionRecord>();

  for (const fileName of dataFiles) {
    const absPath = path.join(DATA_DIR, fileName);
    const content = fs.readFileSync(absPath, "utf8");
    const ext = path.extname(fileName).toLowerCase();

    let parsed: RawRegionRecord[] = [];
    if (ext === ".sql") parsed = parseSqlTuples(content);
    else if (ext === ".csv") parsed = parseCsvFile(content);
    else if (ext === ".json") parsed = parseJsonFile(content);

    console.log(`  - ${fileName}: ${parsed.length.toLocaleString("id-ID")} baris dikenali`);

    for (const row of parsed) {
      const prev = merged.get(row.code);
      if (!prev) {
        merged.set(row.code, row);
      } else {
        merged.set(row.code, {
          code: row.code,
          name: row.name || prev.name,
          lat: row.lat ?? prev.lat,
          lng: row.lng ?? prev.lng,
          timezone: row.timezone ?? prev.timezone,
          adm4: row.adm4 ?? prev.adm4,
        });
      }
    }
  }

  const provMap = new Map<string, RawRegionRecord>();
  const kecMap = new Map<string, RawRegionRecord>();
  const kabRows: KabRow[] = [];
  const desaRows: DesaRow[] = [];

  for (const rec of merged.values()) {
    const lvl = detectLevel(rec.code);
    if (lvl === "prov") provMap.set(rec.code, rec);
    else if (lvl === "kec") kecMap.set(rec.code, rec);
  }

  for (const rec of merged.values()) {
    const lvl = detectLevel(rec.code);
    if (lvl === "prov") {
      kabRows.push({
        code: rec.code,
        level: "prov",
        name: rec.name,
        provinceName: rec.name,
        islandGroup: getIslandGroupByProvince(rec.code),
        timezone: normalizeTimezone(rec.timezone, rec.code),
        lat: rec.lat ?? null,
        lng: rec.lng ?? null,
        fuelRegionKey: getFuelRegionKeyByProvince(rec.code),
        costTierKey: getDefaultCostTier(rec.code, rec.name),
      });
    } else if (lvl === "kab") {
      const provCode = rec.code.slice(0, 2);
      const provName = provMap.get(provCode)?.name ?? `Provinsi ${provCode}`;
      kabRows.push({
        code: rec.code,
        level: "kab",
        name: rec.name,
        provinceName: provName,
        islandGroup: getIslandGroupByProvince(provCode),
        timezone: normalizeTimezone(rec.timezone, provCode),
        lat: rec.lat ?? null,
        lng: rec.lng ?? null,
        fuelRegionKey: getFuelRegionKeyByProvince(provCode),
        costTierKey: getDefaultCostTier(provCode, rec.name),
      });
    } else if (lvl === "desa") {
      const kabCode = rec.code.slice(0, 5);
      const kecCode = rec.code.slice(0, 8);
      const kecName = kecMap.get(kecCode)?.name ?? kecCode;
      desaRows.push({
        code: rec.code,
        adm4Code: rec.adm4 ?? rec.code,
        kabCode,
        kecName,
        desaName: rec.name,
        lat: rec.lat ?? null,
        lng: rec.lng ?? null,
      });
    }
  }

  console.log(
    `[2/5] Terpetakan: ${provMap.size} prov, ${kabRows.length - provMap.size} kab/kota, ${kecMap.size} kec, ${desaRows.length.toLocaleString("id-ID")} desa/kel.`
  );

  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    const kabCols = await getTableColumns(client, "regions_kab");
    const desaCols = await getTableColumns(client, "regions_desa");

    const usesCodePk = kabCols.has("code");
    const hasLevel = kabCols.has("level");
    const desaUsesCodePk = desaCols.has("code");
    const desaHasCoords = desaCols.has("lat") && desaCols.has("lng");

    // Step 3: Batch upsert regions_kab without overwriting manually curated columns.
    const rowsToInsertKab = hasLevel
      ? kabRows
      : kabRows.filter((r) => r.level === "kab");

    console.log(
      `[3/5] Mengimpor ${rowsToInsertKab.length.toLocaleString("id-ID")} baris ke regions_kab...`
    );

    const kabPkCol = usesCodePk ? "code" : "kab_code";
    for (let i = 0; i < rowsToInsertKab.length; i += BATCH_SIZE) {
      const batch = rowsToInsertKab.slice(i, i + BATCH_SIZE);
      const values: unknown[] = [];
      const placeholders: string[] = [];

      batch.forEach((row, idx) => {
        if (hasLevel) {
          const base = idx * 10;
          placeholders.push(
            `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10})`
          );
          values.push(
            row.code,
            row.level === "prov" ? 1 : 2,
            row.name,
            row.provinceName,
            row.islandGroup,
            row.timezone,
            row.lat ?? 0,
            row.lng ?? 0,
            row.costTierKey,
            row.fuelRegionKey
          );
        } else {
          const base = idx * 9;
          placeholders.push(
            `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9})`
          );
          values.push(
            row.code,
            row.name,
            row.provinceName,
            row.islandGroup,
            row.timezone,
            row.lat ?? 0,
            row.lng ?? 0,
            row.costTierKey,
            row.fuelRegionKey
          );
        }
      });

      const colsList = hasLevel
        ? `${kabPkCol}, level, name, province_name, island_group, timezone, lat, lng, cost_tier_key, fuel_region_key`
        : `${kabPkCol}, name, province_name, island_group, timezone, lat, lng, cost_tier_key, fuel_region_key`;

      // Deliberately omit cost_tier_key, nearest_airport_iata, nearest_station_name,
      // and default_adm4_code from DO UPDATE so manually curated seed values survive.
      await client.query(
        `INSERT INTO regions_kab (${colsList})
         VALUES ${placeholders.join(",")}
         ON CONFLICT (${kabPkCol}) DO UPDATE SET
           ${hasLevel ? "level = EXCLUDED.level," : ""}
           name = EXCLUDED.name,
           province_name = EXCLUDED.province_name,
           island_group = EXCLUDED.island_group,
           timezone = EXCLUDED.timezone,
           lat = CASE WHEN EXCLUDED.lat <> 0 THEN EXCLUDED.lat ELSE regions_kab.lat END,
           lng = CASE WHEN EXCLUDED.lng <> 0 THEN EXCLUDED.lng ELSE regions_kab.lng END,
           fuel_region_key = EXCLUDED.fuel_region_key`,
        values
      );
    }

    // Step 4: Batch upsert regions_desa
    console.log(
      `[4/5] Mengimpor ${desaRows.length.toLocaleString("id-ID")} baris ke regions_desa...`
    );

    const validKabCodes = new Set(rowsToInsertKab.map((k) => k.code));
    const filteredDesa = desaRows.filter((d) => validKabCodes.has(d.kabCode));

    for (let i = 0; i < filteredDesa.length; i += BATCH_SIZE) {
      const batch = filteredDesa.slice(i, i + BATCH_SIZE);
      const values: unknown[] = [];
      const placeholders: string[] = [];

      if (desaUsesCodePk && desaHasCoords) {
        batch.forEach((row, idx) => {
          const base = idx * 6;
          placeholders.push(
            `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6})`
          );
          values.push(
            row.adm4Code ?? row.code,
            row.kabCode,
            row.kecName,
            row.desaName,
            row.lat,
            row.lng
          );
        });
        await client.query(
          `INSERT INTO regions_desa (code, kab_code, kec_name, desa_name, lat, lng)
           VALUES ${placeholders.join(",")}
           ON CONFLICT (code) DO UPDATE SET
             kab_code = EXCLUDED.kab_code,
             kec_name = EXCLUDED.kec_name,
             desa_name = EXCLUDED.desa_name,
             lat = COALESCE(EXCLUDED.lat, regions_desa.lat),
             lng = COALESCE(EXCLUDED.lng, regions_desa.lng)`,
          values
        );
      } else {
        batch.forEach((row, idx) => {
          const base = idx * 5;
          placeholders.push(
            `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5})`
          );
          values.push(
            row.code,
            row.kabCode,
            row.kecName,
            row.desaName,
            row.adm4Code ?? row.code
          );
        });
        await client.query(
          `INSERT INTO regions_desa (desa_code, kab_code, kecamatan_name, name, adm4_code)
           VALUES ${placeholders.join(",")}
           ON CONFLICT (desa_code) DO UPDATE SET
             kab_code = EXCLUDED.kab_code,
             kecamatan_name = EXCLUDED.kecamatan_name,
             name = EXCLUDED.name,
             adm4_code = COALESCE(EXCLUDED.adm4_code, regions_desa.adm4_code)`,
          values
        );
      }

      if ((i / BATCH_SIZE) % 10 === 0 || i + BATCH_SIZE >= filteredDesa.length) {
        const done = Math.min(i + BATCH_SIZE, filteredDesa.length);
        console.log(
          `  - Progress desa: ${done.toLocaleString("id-ID")} / ${filteredDesa.length.toLocaleString("id-ID")}`
        );
      }
    }

    // Backfill default_adm4_code only where still NULL.
    const desaCodeExpr = desaUsesCodePk ? "d.code" : "COALESCE(d.adm4_code, d.desa_code)";
    await client.query(
      `UPDATE regions_kab k
          SET default_adm4_code = sub.first_adm4
         FROM (
           SELECT DISTINCT ON (d.kab_code) d.kab_code, ${desaCodeExpr} AS first_adm4
             FROM regions_desa d
            ORDER BY d.kab_code, ${desaCodeExpr} ASC
         ) sub
        WHERE k.${kabPkCol} = sub.kab_code
          AND k.default_adm4_code IS NULL`
    );

    // Step 5: Verification queries
    console.log("[5/5] Verifikasi hasil impor:");
    if (hasLevel) {
      const levelRes = await client.query(
        `SELECT level, count(*)::int AS total FROM regions_kab GROUP BY level ORDER BY level`
      );
      console.table(levelRes.rows);
    } else {
      const kabRes = await client.query(
        `SELECT count(*)::int AS total_kab FROM regions_kab`
      );
      console.table(kabRes.rows);
    }

    const desaRes = await client.query(
      `SELECT count(*)::int AS total_desa FROM regions_desa`
    );
    console.table(desaRes.rows);

    console.log("Selesai.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Impor wilayah gagal:", err);
  process.exit(1);
});
