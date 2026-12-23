-- Idempotent migration: add complete spot cost breakdown & Gen Z curation flag to destination_catalog

ALTER TABLE destination_catalog
  ADD COLUMN IF NOT EXISTS avg_spend_idr INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS parking_idr INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS activity_addon_idr INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS price_note TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_genz_pick BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_destination_catalog_genz
  ON destination_catalog (destination_slug, is_genz_pick DESC, is_featured DESC);
