-- Non-destructive migration: store dynamic departing origin per trip
-- Run once in Neon SQL Editor (safe to re-run).

ALTER TABLE trips
  ADD COLUMN IF NOT EXISTS origin_kab_code TEXT,
  ADD COLUMN IF NOT EXISTS origin_name TEXT,
  ADD COLUMN IF NOT EXISTS origin_province TEXT,
  ADD COLUMN IF NOT EXISTS origin_timezone TEXT,
  ADD COLUMN IF NOT EXISTS origin_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS origin_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS origin_island_group TEXT,
  ADD COLUMN IF NOT EXISTS origin_fuel_region_key TEXT,
  ADD COLUMN IF NOT EXISTS origin_airport_iata TEXT,
  ADD COLUMN IF NOT EXISTS origin_station_name TEXT;
