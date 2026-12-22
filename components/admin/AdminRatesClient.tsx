"use client";

import Link from "next/link";
import { useState } from "react";
import {
  updateCostTierAction,
  updateFuelPriceAction,
  updateTransportRateAction,
} from "@/app/actions/admin-actions";

export interface FuelRow {
  region_key: string;
  fuel_type: string;
  region_label: string;
  price_per_liter_idr: number;
}

export interface CostTierRow {
  tier_key: string;
  label: string;
  room_capacity: number;
  backpacker_min_idr: number;
  backpacker_max_idr: number;
  budget_min_idr: number;
  budget_max_idr: number;
  mid_min_idr: number;
  mid_max_idr: number;
  resort_min_idr: number;
  resort_max_idr: number;
  meal_min_idr: number;
  meal_max_idr: number;
  local_transport_day_idr: number;
}

export interface TransportRateRow {
  mode_key: string;
  label: string;
  base_fare_idr: number;
  rate_per_km_idr: number;
  spread_low: number;
  spread_high: number;
}

export function AdminRatesClient({
  fuelRows,
  costTierRows,
  transportRows,
}: {
  fuelRows: FuelRow[];
  costTierRows: CostTierRow[];
  transportRows: TransportRateRow[];
}) {
  const [fuels, setFuels] = useState(fuelRows);
  const [tiers, setTiers] = useState(costTierRows);
  const [transports, setTransports] = useState(transportRows);
  const [notice, setNotice] = useState<string | null>(null);

  const saveFuel = async (row: FuelRow) => {
    setNotice(null);
    await updateFuelPriceAction({
      regionKey: row.region_key,
      fuelType: row.fuel_type,
      pricePerLiterIdr: row.price_per_liter_idr,
    });
    setNotice(`Harga ${row.fuel_type} (${row.region_label}) disimpan.`);
  };

  const saveTier = async (row: CostTierRow) => {
    setNotice(null);
    await updateCostTierAction({
      tierKey: row.tier_key,
      roomCapacity: row.room_capacity,
      backpackerMinIdr: row.backpacker_min_idr,
      backpackerMaxIdr: row.backpacker_max_idr,
      budgetMinIdr: row.budget_min_idr,
      budgetMaxIdr: row.budget_max_idr,
      midMinIdr: row.mid_min_idr,
      midMaxIdr: row.mid_max_idr,
      resortMinIdr: row.resort_min_idr,
      resortMaxIdr: row.resort_max_idr,
      mealMinIdr: row.meal_min_idr,
      mealMaxIdr: row.meal_max_idr,
      localTransportDayIdr: row.local_transport_day_idr,
    });
    setNotice(`Tarif wilayah "${row.label}" disimpan.`);
  };

  const saveTransport = async (row: TransportRateRow) => {
    setNotice(null);
    await updateTransportRateAction({
      modeKey: row.mode_key,
      baseFareIdr: row.base_fare_idr,
      ratePerKmIdr: row.rate_per_km_idr,
      spreadLow: Number(row.spread_low),
      spreadHigh: Number(row.spread_high),
    });
    setNotice(`Tarif moda "${row.label}" disimpan.`);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-semibold text-[#14453D]">Panel Admin</p>
          <h1 className="mt-1 text-[28px] font-extrabold tracking-[-0.025em]">
            Kelola tarif &amp; harga BBM
          </h1>
          <p className="mt-1 text-[14px] text-[#6B6B6B]">
            Perbarui referensi bulanan langsung tanpa redeploy aplikasi.
          </p>
        </div>
        <Link
          href="/admin/codes"
          className="inline-flex min-h-[40px] items-center rounded-full border border-[#E6E2DA] bg-white px-4 text-[13px] font-semibold"
        >
          Kelola Kode Redeem
        </Link>
      </div>

      {notice && (
        <p
          role="status"
          className="rounded-xl border border-[#14453D]/30 bg-white px-4 py-3 text-[13px] font-semibold text-[#14453D]"
        >
          {notice}
        </p>
      )}

      {/* Fuel prices */}
      <section className="rounded-2xl bg-white border border-[#E6E2DA] p-5 sm:p-6">
        <h2 className="text-[18px] font-bold">Harga BBM regional (Rp / liter)</h2>
        <div className="mt-4 divide-y divide-[#E6E2DA]">
          {fuels.map((row, idx) => (
            <div
              key={`${row.region_key}-${row.fuel_type}`}
              className="py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-[200px]">
                <p className="text-[14px] font-semibold">{row.region_label}</p>
                <p className="text-[12px] text-[#6B6B6B]">{row.fuel_type}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={row.price_per_liter_idr}
                  onChange={(event) => {
                    const val = Number.parseInt(event.target.value, 10) || 0;
                    setFuels((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, price_per_liter_idr: val } : item
                      )
                    );
                  }}
                  className="min-h-[38px] w-32 rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px] tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => void saveFuel(row)}
                  className="min-h-[38px] rounded-full bg-[#181818] px-4 text-[12px] font-semibold text-white hover:bg-[#14453D]"
                >
                  Simpan
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Cost tiers */}
      <section className="rounded-2xl bg-white border border-[#E6E2DA] p-5 sm:p-6 space-y-5">
        <h2 className="text-[18px] font-bold">Tarif akomodasi &amp; makan harian</h2>
        {tiers.map((row, idx) => (
          <div
            key={row.tier_key}
            className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold">{row.label}</h3>
              <button
                type="button"
                onClick={() => void saveTier(row)}
                className="min-h-[36px] rounded-full bg-[#14453D] px-4 text-[12px] font-semibold text-white"
              >
                Simpan tier
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px]">
              {(
                [
                  ["mid_min_idr", "Mid Min"],
                  ["mid_max_idr", "Mid Max"],
                  ["meal_min_idr", "Makan Min"],
                  ["local_transport_day_idr", "Transport/hari"],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="block">
                  <span className="font-semibold text-[#6B6B6B]">{label}</span>
                  <input
                    type="number"
                    value={row[field]}
                    onChange={(event) => {
                      const val = Number.parseInt(event.target.value, 10) || 0;
                      setTiers((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, [field]: val } : item
                        )
                      );
                    }}
                    className="mt-1 min-h-[38px] w-full rounded-lg border border-[#E6E2DA] bg-white px-2.5 text-[13px] tabular-nums"
                  />
                </label>
              ))}
            </div>
          </div>
        ))}
      </section>

      {/* Transport rate config */}
      <section className="rounded-2xl bg-white border border-[#E6E2DA] p-5 sm:p-6">
        <h2 className="text-[18px] font-bold">Konfigurasi tarif dasar transportasi</h2>
        <div className="mt-4 divide-y divide-[#E6E2DA]">
          {transports.map((row, idx) => (
            <div
              key={row.mode_key}
              className="py-4 flex flex-wrap items-end justify-between gap-3"
            >
              <div className="min-w-[140px]">
                <p className="text-[14px] font-bold">{row.label}</p>
                <p className="text-[12px] text-[#6B6B6B]">{row.mode_key}</p>
              </div>
              <div className="flex flex-wrap items-end gap-2.5 text-[12px]">
                <label className="block">
                  <span className="text-[#6B6B6B] font-semibold">Tarif dasar</span>
                  <input
                    type="number"
                    value={row.base_fare_idr}
                    onChange={(event) => {
                      const val = Number.parseInt(event.target.value, 10) || 0;
                      setTransports((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, base_fare_idr: val } : item
                        )
                      );
                    }}
                    className="mt-1 min-h-[38px] w-28 rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-2.5 tabular-nums"
                  />
                </label>
                <label className="block">
                  <span className="text-[#6B6B6B] font-semibold">Per km (Rp)</span>
                  <input
                    type="number"
                    value={row.rate_per_km_idr}
                    onChange={(event) => {
                      const val = Number.parseInt(event.target.value, 10) || 0;
                      setTransports((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, rate_per_km_idr: val } : item
                        )
                      );
                    }}
                    className="mt-1 min-h-[38px] w-24 rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-2.5 tabular-nums"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void saveTransport(row)}
                  className="min-h-[38px] rounded-full bg-[#181818] px-4 text-[12px] font-semibold text-white hover:bg-[#14453D]"
                >
                  Simpan
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
