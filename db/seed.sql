-- Initial seed data aligned with lib/data/route-templates.ts and lib/estimator-core.ts

INSERT INTO route_templates (
  slug, title, region_label, duration_label, days, nights, timezone,
  estimate_idr_min, estimate_idr_max, style, stay_default, highlights_json
) VALUES
  (
    'labuan-bajo-4h3m', 'Labuan Bajo', 'NTT', '4H3M', 4, 3, 'WITA',
    4200000, 5400000, 'Pulau & Kapal', 'mid',
    '["Pulau Padar","Pink Beach","Rinca","Sunset Bukit Sylvia"]'::jsonb
  ),
  (
    'yogyakarta-solo-3h2m', 'Yogyakarta–Solo', 'Jawa', '3H2M', 3, 2, 'WIB',
    1400000, 1900000, 'KAI & Kuliner', 'budget',
    '["Candi Prambanan","Kereta Bandara & KRL Solo","Pasar Gede"]'::jsonb
  ),
  (
    'raja-ampat-5h4m', 'Raja Ampat', 'Papua', '5H4M', 5, 4, 'WIT',
    6800000, 8500000, 'Bahari & Pulau', 'mid',
    '["Wayag","Piaynemo","Arborek","Laguna Misool / Waisai"]'::jsonb
  ),
  (
    'bali-nusa-penida-4h3m', 'Bali & Nusa Penida', 'Bali', '4H3M', 4, 3, 'WITA',
    2600000, 3600000, 'Santai & Alam', 'mid',
    '["Kelingking Cliff","Crystal Bay","Ubud","Sanur Fastboat"]'::jsonb
  ),
  (
    'bandung-weekend-2h1m', 'Bandung Weekend', 'Jawa', '2H1M', 2, 1, 'WIB',
    850000, 1350000, 'Weekend Singkat', 'budget',
    '["Kebun Teh Ciwidey","Kopi Lembang","Jalan Braga"]'::jsonb
  )
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  region_label = EXCLUDED.region_label,
  duration_label = EXCLUDED.duration_label,
  days = EXCLUDED.days,
  nights = EXCLUDED.nights,
  timezone = EXCLUDED.timezone,
  estimate_idr_min = EXCLUDED.estimate_idr_min,
  estimate_idr_max = EXCLUDED.estimate_idr_max,
  style = EXCLUDED.style,
  stay_default = EXCLUDED.stay_default,
  highlights_json = EXCLUDED.highlights_json;

INSERT INTO regional_fuel_prices (region_key, fuel_type, region_label, price_per_liter_idr) VALUES
  ('jawa_bali_nusa', 'pertalite', 'Jawa, Bali, NTB & NTT', 10000),
  ('jawa_bali_nusa', 'pertamax', 'Jawa, Bali, NTB & NTT', 15950),
  ('jawa_bali_nusa', 'pertamax_turbo', 'Jawa, Bali, NTB & NTT', 16900),
  ('jawa_bali_nusa', 'dexlite', 'Jawa, Bali, NTB & NTT', 15500),
  ('sumatera_kalimantan_sulawesi', 'pertalite', 'Sumatera, Kalimantan & Sulawesi', 10000),
  ('sumatera_kalimantan_sulawesi', 'pertamax', 'Sumatera, Kalimantan & Sulawesi', 16400),
  ('sumatera_kalimantan_sulawesi', 'pertamax_turbo', 'Sumatera, Kalimantan & Sulawesi', 17350),
  ('sumatera_kalimantan_sulawesi', 'dexlite', 'Sumatera, Kalimantan & Sulawesi', 15850),
  ('maluku_papua', 'pertalite', 'Maluku & Papua', 10000),
  ('maluku_papua', 'pertamax', 'Maluku & Papua', 16700),
  ('maluku_papua', 'pertamax_turbo', 'Maluku & Papua', 17650),
  ('maluku_papua', 'dexlite', 'Maluku & Papua', 16200)
ON CONFLICT (region_key, fuel_type) DO NOTHING;

INSERT INTO cost_tiers (
  tier_key, label, room_capacity,
  backpacker_min_idr, backpacker_max_idr,
  budget_min_idr, budget_max_idr,
  mid_min_idr, mid_max_idr,
  resort_min_idr, resort_max_idr,
  meal_min_idr, meal_max_idr, local_transport_day_idr
) VALUES
  ('tier_ekonomis', 'Kota Besar & Kereta Jawa', 2, 120000, 190000, 280000, 420000, 550000, 880000, 1250000, 2100000, 90000, 150000, 120000),
  ('tier_menengah', 'Wisata Darat & Dataran Tinggi', 2, 130000, 210000, 300000, 480000, 620000, 980000, 1400000, 2400000, 100000, 175000, 150000),
  ('tier_wisata_populer', 'Bali, Lombok & Destinasi Populer', 2, 160000, 260000, 360000, 580000, 780000, 1300000, 1850000, 3400000, 130000, 225000, 200000),
  ('tier_bahari_premium', 'Bahari & Kepulauan Timur', 2, 240000, 380000, 520000, 820000, 1150000, 1950000, 2600000, 4800000, 160000, 280000, 320000)
ON CONFLICT (tier_key) DO NOTHING;

INSERT INTO transport_rate_config (
  mode_key, label, base_fare_idr, rate_per_km_idr, spread_low, spread_high, official_label, official_url
) VALUES
  ('pesawat', 'Pesawat', 420000, 980, 0.86, 1.24, 'Cek Traveloka', 'https://www.traveloka.com/id-id/flight'),
  ('kai', 'Kereta (KAI)', 90000, 680, 0.88, 1.18, 'Cek Access by KAI', 'https://booking.kai.id'),
  ('bus', 'Bus / Shuttle', 45000, 470, 0.88, 1.16, 'Cek Traveloka Bus', 'https://www.traveloka.com/id-id/bus-and-shuttle'),
  ('kapal', 'Kapal / Fastboat', 120000, 1450, 0.85, 1.25, 'Cek Ferizy', 'https://www.ferizy.com')
ON CONFLICT (mode_key) DO NOTHING;
