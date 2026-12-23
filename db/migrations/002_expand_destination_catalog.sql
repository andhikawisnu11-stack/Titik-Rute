-- Idempotent migration: expand destination_catalog for hybrid (curated + OSM) spots
-- Supports up to 50+ real spots per sub-category per destination.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Handle legacy empty UUID-keyed destination_catalog table if present.
-- Preserves data in destination_catalog_legacy if non-empty.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'destination_catalog'
      AND column_name = 'id'
      AND data_type = 'uuid'
  ) THEN
    IF NOT EXISTS (SELECT 1 FROM destination_catalog LIMIT 1) THEN
      DROP TABLE destination_catalog;
    ELSE
      ALTER TABLE destination_catalog RENAME TO destination_catalog_legacy;
    END IF;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS destination_catalog (
  id TEXT PRIMARY KEY,
  destination_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('wisata', 'kuliner', 'alam', 'budaya', 'foto', 'oleh_oleh')),
  area_cluster TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  ticket_idr INTEGER NOT NULL DEFAULT 0,
  duration_min INTEGER NOT NULL DEFAULT 60,
  best_time TEXT NOT NULL DEFAULT 'siang',
  vibe_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  short_desc TEXT NOT NULL DEFAULT '',
  insider_tip TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'curated' CHECK (source IN ('curated', 'osm')),
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  osm_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure all required columns exist when re-running against an existing text-PK table.
ALTER TABLE destination_catalog
  ADD COLUMN IF NOT EXISTS destination_slug TEXT,
  ADD COLUMN IF NOT EXISTS name TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS area_cluster TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS ticket_idr INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS duration_min INTEGER NOT NULL DEFAULT 60,
  ADD COLUMN IF NOT EXISTS best_time TEXT NOT NULL DEFAULT 'siang',
  ADD COLUMN IF NOT EXISTS vibe_tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS short_desc TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS insider_tip TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'curated',
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS osm_id TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_destination_catalog_slug
  ON destination_catalog (destination_slug);

CREATE INDEX IF NOT EXISTS idx_destination_catalog_slug_cat_feat
  ON destination_catalog (destination_slug, category, is_featured DESC);

CREATE INDEX IF NOT EXISTS idx_destination_catalog_osm_id
  ON destination_catalog (osm_id)
  WHERE osm_id IS NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_destination_catalog_name_trgm ON destination_catalog USING GIN (name gin_trgm_ops)';
  ELSE
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_destination_catalog_name_lower ON destination_catalog (LOWER(name))';
  END IF;
END $$;
