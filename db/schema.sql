-- TitikRute Phase 3 schema for Neon PostgreSQL (aws-ap-southeast-1)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS profiles (
  user_id TEXT PRIMARY KEY,
  email TEXT,
  display_name TEXT,
  avatar_url TEXT,
  is_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS redeem_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('trip_pass', 'jelajah_pass')),
  batch_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'redeemed', 'revoked')),
  redeemed_by TEXT REFERENCES profiles(user_id) ON DELETE SET NULL,
  redeemed_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by TEXT REFERENCES profiles(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_redeem_codes_status_batch
  ON redeem_codes(status, batch_label, created_at DESC);

CREATE TABLE IF NOT EXISTS trip_entitlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('trip_pass', 'jelajah_pass')),
  max_trips INT NOT NULL,
  used_trips INT NOT NULL DEFAULT 0,
  max_members_per_trip INT NOT NULL,
  source_code_id UUID UNIQUE REFERENCES redeem_codes(id) ON DELETE SET NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_entitlements_user
  ON trip_entitlements(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS redeem_attempts (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT,
  ip_address TEXT,
  attempted_code TEXT,
  success BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_redeem_attempts_user_time
  ON redeem_attempts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_redeem_attempts_ip_time
  ON redeem_attempts(ip_address, created_at DESC);

CREATE TABLE IF NOT EXISTS trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id TEXT NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  destination TEXT NOT NULL,
  template_slug TEXT,
  days_count INT NOT NULL DEFAULT 3 CHECK (days_count BETWEEN 1 AND 30),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  stay_style TEXT NOT NULL DEFAULT 'mid' CHECK (stay_style IN ('backpacker', 'budget', 'mid', 'resort')),
  season TEXT NOT NULL DEFAULT 'weekend' CHECK (season IN ('weekday', 'weekend', 'peak')),
  cost_tier TEXT NOT NULL DEFAULT 'tier_menengah',
  fuel_region TEXT NOT NULL DEFAULT 'jawa_bali_nusa',
  tier TEXT NOT NULL DEFAULT 'trial' CHECK (tier IN ('trial', 'trip_pass', 'jelajah_pass')),
  is_unlocked BOOLEAN NOT NULL DEFAULT FALSE,
  max_members INT NOT NULL DEFAULT 4 CHECK (max_members BETWEEN 1 AND 12),
  share_slug TEXT UNIQUE,
  entitlement_id UUID REFERENCES trip_entitlements(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trips_owner ON trips(owner_user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS trip_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES profiles(user_id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('owner', 'editor', 'viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_members_trip ON trip_members(trip_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_user ON trip_members(user_id);

CREATE TABLE IF NOT EXISTS trip_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_number INT NOT NULL CHECK (day_number BETWEEN 1 AND 30),
  day_date DATE NOT NULL,
  UNIQUE (trip_id, day_number)
);

CREATE TABLE IF NOT EXISTS trip_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  day_number INT NOT NULL CHECK (day_number BETWEEN 1 AND 30),
  sort_order INT NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('wisata', 'kuliner', 'hotel', 'transport', 'bebas')),
  start_utc TIMESTAMPTZ NOT NULL,
  end_utc TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
  location_label TEXT NOT NULL DEFAULT '',
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  estimate_idr INT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_items_trip_day
  ON trip_items(trip_id, day_number, sort_order);

CREATE TABLE IF NOT EXISTS transport_legs (
  trip_item_id UUID PRIMARY KEY REFERENCES trip_items(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('kai', 'pesawat', 'kapal', 'bus', 'darat')),
  origin_label TEXT NOT NULL,
  origin_timezone TEXT NOT NULL,
  origin_lat DOUBLE PRECISION,
  origin_lng DOUBLE PRECISION,
  destination_label TEXT NOT NULL,
  destination_timezone TEXT NOT NULL,
  destination_lat DOUBLE PRECISION,
  destination_lng DOUBLE PRECISION,
  carrier_name TEXT,
  seat_info TEXT,
  booking_ref TEXT,
  official_url TEXT
);

CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'umum',
  payer_member_id UUID REFERENCES trip_members(id) ON DELETE SET NULL,
  amount_idr INT NOT NULL CHECK (amount_idr > 0),
  split_mode TEXT NOT NULL DEFAULT 'equal' CHECK (split_mode IN ('equal', 'custom')),
  is_estimate_locked BOOLEAN NOT NULL DEFAULT FALSE,
  receipt_object_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expenses_trip ON expenses(trip_id, created_at DESC);

CREATE TABLE IF NOT EXISTS expense_splits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id UUID NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES trip_members(id) ON DELETE CASCADE,
  amount_idr INT NOT NULL CHECK (amount_idr >= 0),
  UNIQUE (expense_id, member_id)
);

CREATE TABLE IF NOT EXISTS checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('dokumen', 'packing', 'tiket', 'obat')),
  assignee_member_id UUID REFERENCES trip_members(id) ON DELETE SET NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_checklist_trip ON checklist_items(trip_id, category);

CREATE TABLE IF NOT EXISTS route_templates (
  slug TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  region_label TEXT NOT NULL,
  duration_label TEXT NOT NULL,
  days INT NOT NULL,
  nights INT NOT NULL,
  timezone TEXT NOT NULL,
  estimate_idr_min INT NOT NULL,
  estimate_idr_max INT NOT NULL,
  style TEXT NOT NULL,
  stay_default TEXT NOT NULL DEFAULT 'mid',
  highlights_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS regional_fuel_prices (
  region_key TEXT NOT NULL,
  fuel_type TEXT NOT NULL,
  region_label TEXT NOT NULL,
  price_per_liter_idr INT NOT NULL CHECK (price_per_liter_idr > 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (region_key, fuel_type)
);

CREATE TABLE IF NOT EXISTS cost_tiers (
  tier_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  room_capacity INT NOT NULL DEFAULT 2,
  backpacker_min_idr INT NOT NULL,
  backpacker_max_idr INT NOT NULL,
  budget_min_idr INT NOT NULL,
  budget_max_idr INT NOT NULL,
  mid_min_idr INT NOT NULL,
  mid_max_idr INT NOT NULL,
  resort_min_idr INT NOT NULL,
  resort_max_idr INT NOT NULL,
  meal_min_idr INT NOT NULL,
  meal_max_idr INT NOT NULL,
  local_transport_day_idr INT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_rate_config (
  mode_key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  base_fare_idr INT NOT NULL,
  rate_per_km_idr INT NOT NULL,
  spread_low NUMERIC(5,2) NOT NULL DEFAULT 0.85,
  spread_high NUMERIC(5,2) NOT NULL DEFAULT 1.25,
  official_label TEXT NOT NULL,
  official_url TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Atomic redeem function: locks the code row with FOR UPDATE to prevent double-spend.
CREATE OR REPLACE FUNCTION redeem_trip_pass(
  p_code TEXT,
  p_user_id TEXT,
  p_ip TEXT
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_code TEXT := UPPER(TRIM(COALESCE(p_code, '')));
  v_row redeem_codes%ROWTYPE;
  v_entitlement_id UUID;
  v_max_trips INT;
  v_max_members INT;
  v_expires_at TIMESTAMPTZ;
BEGIN
  IF v_code = '' OR p_user_id IS NULL OR p_user_id = '' THEN
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Kode atau akun tidak valid.');
  END IF;

  SELECT *
    INTO v_row
    FROM redeem_codes
   WHERE code = v_code
     FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO redeem_attempts(user_id, ip_address, attempted_code, success)
    VALUES (p_user_id, p_ip, v_code, FALSE);
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Kode akses tidak ditemukan.');
  END IF;

  IF v_row.status = 'redeemed' THEN
    INSERT INTO redeem_attempts(user_id, ip_address, attempted_code, success)
    VALUES (p_user_id, p_ip, v_code, FALSE);
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Kode akses ini sudah pernah digunakan.');
  END IF;

  IF v_row.status = 'revoked' THEN
    INSERT INTO redeem_attempts(user_id, ip_address, attempted_code, success)
    VALUES (p_user_id, p_ip, v_code, FALSE);
    RETURN jsonb_build_object('ok', FALSE, 'error', 'Kode akses ini sudah dinonaktifkan.');
  END IF;

  IF v_row.tier = 'jelajah_pass' THEN
    v_max_trips := 5;
    v_max_members := 12;
    v_expires_at := NOW() + INTERVAL '6 months';
  ELSE
    v_max_trips := 1;
    v_max_members := 8;
    v_expires_at := NULL;
  END IF;

  UPDATE redeem_codes
     SET status = 'redeemed',
         redeemed_by = p_user_id,
         redeemed_at = NOW()
   WHERE id = v_row.id;

  INSERT INTO trip_entitlements(
    user_id, tier, max_trips, used_trips, max_members_per_trip, source_code_id, expires_at
  )
  VALUES (
    p_user_id, v_row.tier, v_max_trips, 0, v_max_members, v_row.id, v_expires_at
  )
  RETURNING id INTO v_entitlement_id;

  INSERT INTO redeem_attempts(user_id, ip_address, attempted_code, success)
  VALUES (p_user_id, p_ip, v_code, TRUE);

  RETURN jsonb_build_object(
    'ok', TRUE,
    'entitlementId', v_entitlement_id,
    'tier', v_row.tier,
    'maxTrips', v_max_trips,
    'maxMembersPerTrip', v_max_members,
    'expiresAt', v_expires_at
  );
END;
$$;