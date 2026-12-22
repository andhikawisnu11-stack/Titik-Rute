-- TitikRute Phase 4 schema extension (idempotent, run after db/schema.sql)

CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS is_unlocked BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE trips
   SET is_unlocked = TRUE
 WHERE tier IN ('trip_pass', 'jelajah_pass')
   AND is_unlocked = FALSE;

CREATE TABLE IF NOT EXISTS regions_kab (
  kab_code TEXT PRIMARY KEY,
  level SMALLINT NOT NULL DEFAULT 2 CHECK (level IN (1, 2)),
  name TEXT NOT NULL,
  province_name TEXT NOT NULL,
  island_group TEXT NOT NULL DEFAULT 'jawa',
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  nearest_airport_iata TEXT,
  nearest_station_name TEXT,
  cost_tier_key TEXT NOT NULL DEFAULT 'tier_menengah',
  fuel_region_key TEXT NOT NULL DEFAULT 'jawa_bali_nusa',
  default_adm4_code TEXT
);

CREATE INDEX IF NOT EXISTS idx_regions_kab_name_trgm
  ON regions_kab USING GIN (name gin_trgm_ops);

CREATE TABLE IF NOT EXISTS regions_desa (
  desa_code TEXT PRIMARY KEY,
  kab_code TEXT NOT NULL REFERENCES regions_kab(kab_code) ON DELETE CASCADE,
  kecamatan_name TEXT NOT NULL,
  name TEXT NOT NULL,
  adm4_code TEXT
);

CREATE INDEX IF NOT EXISTS idx_regions_desa_name_trgm
  ON regions_desa USING GIN (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_regions_desa_kab
  ON regions_desa(kab_code);

CREATE TABLE IF NOT EXISTS corridor_presets (
  origin_kab_code TEXT NOT NULL REFERENCES regions_kab(kab_code) ON DELETE CASCADE,
  dest_kab_code TEXT NOT NULL REFERENCES regions_kab(kab_code) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('kai', 'bus', 'kapal', 'pesawat')),
  min_idr INT NOT NULL,
  max_idr INT NOT NULL,
  official_label TEXT NOT NULL,
  official_url TEXT NOT NULL,
  note TEXT,
  PRIMARY KEY (origin_kab_code, dest_kab_code, mode)
);

CREATE TABLE IF NOT EXISTS price_cache (
  cache_key TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_price_cache_expires ON price_cache(expires_at);

-- Starter sample kab/kota rows (replace or extend with full 514 kab & 83,762 desa import)
INSERT INTO regions_kab (
  kab_code, name, province_name, island_group, timezone, lat, lng,
  nearest_airport_iata, nearest_station_name, cost_tier_key, fuel_region_key, default_adm4_code
) VALUES
  ('31.71', 'Kota Jakarta Pusat', 'DKI Jakarta', 'jawa', 'Asia/Jakarta', -6.1862, 106.8341, 'CGK', 'Gambir', 'tier_ekonomis', 'jawa_bali_nusa', '31.71.01.1001'),
  ('32.73', 'Kota Bandung', 'Jawa Barat', 'jawa', 'Asia/Jakarta', -6.9126, 107.6024, 'BDO', 'Bandung', 'tier_ekonomis', 'jawa_bali_nusa', '32.73.01.1001'),
  ('33.74', 'Kota Semarang', 'Jawa Tengah', 'jawa', 'Asia/Jakarta', -6.9714, 110.3741, 'SRG', 'Semarang Tawang', 'tier_ekonomis', 'jawa_bali_nusa', '33.74.01.1001'),
  ('34.71', 'Kota Yogyakarta', 'DI Yogyakarta', 'jawa', 'Asia/Jakarta', -7.7892, 110.3635, 'YIA', 'Yogyakarta Tugu', 'tier_ekonomis', 'jawa_bali_nusa', '34.71.01.1001'),
  ('33.72', 'Kota Surakarta (Solo)', 'Jawa Tengah', 'jawa', 'Asia/Jakarta', -7.5567, 110.8213, 'SOC', 'Solo Balapan', 'tier_ekonomis', 'jawa_bali_nusa', '33.72.01.1001'),
  ('35.78', 'Kota Surabaya', 'Jawa Timur', 'jawa', 'Asia/Jakarta', -7.2575, 112.7521, 'SUB', 'Surabaya Gubeng', 'tier_ekonomis', 'jawa_bali_nusa', '35.78.01.1001'),
  ('35.73', 'Kota Malang', 'Jawa Timur', 'jawa', 'Asia/Jakarta', -7.9666, 112.6326, 'MLG', 'Malang Kotabaru', 'tier_menengah', 'jawa_bali_nusa', '35.73.01.1001'),
  ('51.71', 'Kota Denpasar', 'Bali', 'bali', 'Asia/Makassar', -8.6705, 115.2126, 'DPS', NULL, 'tier_wisata_populer', 'jawa_bali_nusa', '51.71.01.1001'),
  ('53.15', 'Kab. Manggarai Barat (Labuan Bajo)', 'Nusa Tenggara Timur', 'nusa_tenggara', 'Asia/Makassar', -8.4867, 119.8891, 'LBJ', NULL, 'tier_bahari_premium', 'jawa_bali_nusa', '53.15.05.1001'),
  ('96.01', 'Kab. Raja Ampat (Waisai)', 'Papua Barat Daya', 'papua', 'Asia/Jayapura', -0.4326, 130.8229, 'SOQ', NULL, 'tier_bahari_premium', 'maluku_papua', '96.01.01.1001'),
  ('73.71', 'Kota Makassar', 'Sulawesi Selatan', 'sulawesi', 'Asia/Makassar', -5.1477, 119.4327, 'UPG', NULL, 'tier_menengah', 'sumatera_kalimantan_sulawesi', '73.71.01.1001'),
  ('12.71', 'Kota Medan', 'Sumatera Utara', 'sumatera', 'Asia/Jakarta', 3.5952, 98.6722, 'KNO', 'Medan', 'tier_menengah', 'sumatera_kalimantan_sulawesi', '12.71.01.1001')
ON CONFLICT (kab_code) DO NOTHING;

INSERT INTO corridor_presets (origin_kab_code, dest_kab_code, mode, min_idr, max_idr, official_label, official_url, note) VALUES
  ('31.71', '34.71', 'kai', 350000, 680000, 'Cek Access by KAI', 'https://booking.kai.id', 'Koridor Gambir - Yogyakarta (Ekonomi/Eksekutif)'),
  ('31.71', '32.73', 'kai', 150000, 290000, 'Cek Access by KAI', 'https://booking.kai.id', 'Koridor Gambir - Bandung'),
  ('31.71', '32.73', 'bus', 110000, 195000, 'Cek Traveloka Bus', 'https://www.traveloka.com/id-id/bus-and-shuttle', 'Shuttle travel Jakarta - Bandung'),
  ('31.71', '35.78', 'kai', 400000, 820000, 'Cek Access by KAI', 'https://booking.kai.id', 'Koridor Gambir - Surabaya Gubeng/Pasarturi')
ON CONFLICT (origin_kab_code, dest_kab_code, mode) DO NOTHING;
