"use client";

import { useMemo, useState } from "react";
import { findOriginHubByCodeOrName, resolveDestinationHub } from "@/lib/data/origin-hubs";
import {
  FUEL_TYPE_LABELS,
  REGIONAL_FUEL_PRICES,
  SEASON_MULTIPLIERS,
  analyzeRouteCorridor,
} from "@/lib/estimator-core";
import {
  computeEqualSplits,
  computeMemberBalances,
  computeTotalExpensesIdr,
  formatRupiah,
  formatWhatsAppSummary,
  simplifyDebts,
  validateCustomSplits,
} from "@/lib/split-bill";
import {
  STAY_STYLE_LABELS,
  buildInitialExpensesFromBudget,
  calculateDetailedTripBudget,
} from "@/lib/trip-budget-engine";
import type {
  FuelRegionKey,
  FuelTypeKey,
  ItemCategory,
  SeasonType,
  StayStyle,
  TransportMode,
  TripDraft,
  TripExpense,
  TripOrigin,
  TripStorageCapabilities,
} from "@/lib/types/trip";
import { LocationPicker } from "../OriginSelector";
import {
  CheckGlyph,
  CopyGlyph,
  ExternalGlyph,
  PrintGlyph,
  ReceiptGlyph,
  SwapGlyph,
  TrashGlyph,
} from "../Icons";
import type { UpgradeReason } from "./UpgradeModal";

interface BudgetTabProps {
  trip: TripDraft;
  capabilities: TripStorageCapabilities;
  onUpdateTrip: (updater: (prev: TripDraft) => TripDraft) => void;
  onTriggerUpgrade: (reason: UpgradeReason) => void;
}

const STAY_LABELS: Record<StayStyle, string> = {
  backpacker: "Backpacker",
  budget: "Budget",
  mid: "Nyaman (Mid)",
  resort: "Resort",
};

export function BudgetTab({
  trip,
  capabilities,
  onUpdateTrip,
  onTriggerUpgrade,
}: BudgetTabProps) {
  const destinationHub = useMemo(
    () => resolveDestinationHub(trip.destination),
    [trip.destination]
  );

  const [customDest, setCustomDest] = useState<TripOrigin | null>(null);
  const [swapRotated, setSwapRotated] = useState(false);
  const selectedDest = customDest ?? destinationHub;

  const activeOrigin = trip.origin ?? null;
  const isSameCity = Boolean(activeOrigin && activeOrigin.code === selectedDest.code);
  const corridor = useMemo(
    () =>
      activeOrigin ? analyzeRouteCorridor(activeOrigin, selectedDest) : null,
    [activeOrigin, selectedDest]
  );

  const handleSwapRoute = () => {
    if (!activeOrigin) return;
    const prevOrigin = activeOrigin;
    const prevDest = selectedDest;
    setCustomDest(prevOrigin);
    setSwapRotated((prev) => !prev);
    onUpdateTrip((prev) => ({
      ...prev,
      origin: prevDest,
      fuelRegion: prevDest.fuel_region_key ?? prev.fuelRegion,
    }));
  };

  const [transportMode, setTransportMode] = useState<TransportMode>(() => {
    const firstTransport = trip.items.find(
      (i) => i.category === "transport" && i.transport?.mode
    );
    return firstTransport?.transport?.mode ?? "pesawat";
  });
  const [fuelType, setFuelType] = useState<FuelTypeKey>("pertamax");
  const [efficiency, setEfficiency] = useState("12");
  const [showDailyBreakdown, setShowDailyBreakdown] = useState(true);
  const [copiedAllPos, setCopiedAllPos] = useState(false);

  // Expense form local state
  const [expTitle, setExpTitle] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expPayerId, setExpPayerId] = useState(trip.members[0]?.id ?? "");
  const [expCategory, setExpCategory] = useState<ItemCategory | "umum">("kuliner");
  const [splitMode, setSplitMode] = useState<"equal" | "custom">("equal");
  const [participantIds, setParticipantIds] = useState<string[]>(
    trip.members.map((m) => m.id)
  );
  const [customSplits, setCustomSplits] = useState<Record<string, string>>({});
  const [expError, setExpError] = useState<string | null>(null);

  const [copiedWa, setCopiedWa] = useState(false);

  const effectiveOriginForBudget = useMemo<TripOrigin>(() => {
    if (activeOrigin) return activeOrigin;
    const isJkt =
      selectedDest.code === "31.71" ||
      trip.destination.toLowerCase().includes("jakarta");
    return isJkt
      ? findOriginHubByCodeOrName("32.73")!
      : findOriginHubByCodeOrName("31.71")!;
  }, [activeOrigin, selectedDest.code, trip.destination]);

  const detailedBudget = useMemo(
    () =>
      calculateDetailedTripBudget({
        origin: effectiveOriginForBudget,
        destination: trip.templateSlug || selectedDest,
        days: trip.daysCount,
        pax: trip.members.length,
        stayStyle: trip.stayStyle,
        season: trip.season,
        transportMode,
        fuelType,
        efficiencyKmPerLiter: Number.parseFloat(efficiency) || 12,
        items: trip.items,
      }),
    [
      effectiveOriginForBudget,
      trip.templateSlug,
      selectedDest,
      trip.daysCount,
      trip.members.length,
      trip.stayStyle,
      trip.season,
      transportMode,
      fuelType,
      efficiency,
      trip.items,
    ]
  );

  const detailedBreakdownRows = useMemo(
    () => [
      detailedBudget.breakdown.transport_pp,
      detailedBudget.breakdown.accommodation,
      detailedBudget.breakdown.tickets,
      detailedBudget.breakdown.meals,
      detailedBudget.breakdown.local_transport,
      detailedBudget.breakdown.buffer,
    ],
    [detailedBudget.breakdown]
  );

  const activeTransportOpt = useMemo(
    () =>
      detailedBudget.transportOptions.find(
        (o) => o.mode === detailedBudget.selectedMode
      ) ?? detailedBudget.transportOptions[0],
    [detailedBudget.transportOptions, detailedBudget.selectedMode]
  );

  const totalExpensesIdr = useMemo(
    () => computeTotalExpensesIdr(trip.expenses),
    [trip.expenses]
  );
  const balances = useMemo(
    () => computeMemberBalances(trip.members, trip.expenses),
    [trip.members, trip.expenses]
  );
  const transfers = useMemo(() => simplifyDebts(balances), [balances]);

  const effectiveParticipantIds = participantIds.filter((id) =>
    trip.members.some((m) => m.id === id)
  );

  const handleInsertAllPosToSplitBill = () => {
    const generated = buildInitialExpensesFromBudget(
      detailedBudget,
      trip.members,
      { idPrefix: `est-${Date.now()}` }
    );
    onUpdateTrip((prev) => {
      const manual = prev.expenses.filter((e) => !e.isEstimateLocked);
      return {
        ...prev,
        expenses: [...generated, ...manual],
      };
    });
    setCopiedAllPos(true);
    window.setTimeout(() => setCopiedAllPos(false), 2600);
  };

  const handleToggleParticipant = (memberId: string) => {
    setParticipantIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId]
    );
  };

  const handleAddExpense = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = expTitle.trim();
    const amount = Number.parseInt(expAmount.replace(/[^\d]/g, ""), 10);

    if (!title) {
      setExpError("Masukkan nama pengeluaran terlebih dahulu.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setExpError("Nominal pengeluaran harus lebih dari Rp0.");
      return;
    }

    const payerId = trip.members.some((m) => m.id === expPayerId)
      ? expPayerId
      : trip.members[0]?.id;
    if (!payerId) return;

    let splits;
    let usedParticipants = effectiveParticipantIds;

    if (splitMode === "equal") {
      if (usedParticipants.length === 0) {
        setExpError("Pilih minimal 1 anggota untuk membagi pengeluaran.");
        return;
      }
      splits = computeEqualSplits(amount, usedParticipants);
    } else {
      const parsedSplits = trip.members.map((m) => ({
        memberId: m.id,
        amountIdr:
          Number.parseInt((customSplits[m.id] ?? "").replace(/[^\d]/g, ""), 10) ||
          0,
      }));
      const check = validateCustomSplits(amount, parsedSplits);
      if (!check.valid) {
        setExpError(
          `Jumlah pembagian kustom belum pas (selisih ${formatRupiah(check.diffIdr)}).`
        );
        return;
      }
      splits = parsedSplits.filter((s) => s.amountIdr > 0);
      usedParticipants = splits.map((s) => s.memberId);
    }

    const newExpense: TripExpense = {
      id: `exp-${crypto.randomUUID()}`,
      title,
      category: expCategory,
      payerId,
      amountIdr: amount,
      splitMode,
      participantIds: usedParticipants,
      splits,
      createdAtIso: new Date().toISOString(),
    };

    onUpdateTrip((prev) => ({
      ...prev,
      expenses: [newExpense, ...prev.expenses],
    }));

    setExpTitle("");
    setExpAmount("");
    setCustomSplits({});
    setExpError(null);
  };

  const handleDeleteExpense = (id: string) => {
    onUpdateTrip((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));
  };

  const handleCopyWhatsApp = async () => {
    const shareUrl = trip.shareSlug
      ? `${window.location.origin}/s/${trip.shareSlug}`
      : undefined;
    const text = formatWhatsAppSummary(
      trip,
      balances,
      transfers,
      shareUrl,
      detailedBudget
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2400);
    } catch {
      window.prompt("Salin ringkasan patungan berikut:", text);
    }
  };

  return (
    <div className="space-y-8">
      {/* Estimator Biaya Super Lengkap */}
      <section
        aria-labelledby="heading-estimator"
        className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 sm:p-6 space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E6E2DA]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#14453D] tabular-nums">
              {trip.members.length} Peserta · {trip.daysCount}H
              {Math.max(0, trip.daysCount - 1)}M · {detailedBudget.stayStyleLabel}
            </p>
            <h2
              id="heading-estimator"
              className="mt-1 text-[20px] font-bold text-[#181818] tracking-[-0.015em]"
            >
              Estimasi biaya lengkap (6 pos + harian)
            </h2>
            <p className="mt-1 text-[13px] text-[#6B6B6B]">
              Semua biaya sudah dirinci termasuk tol, feri, transfer bandara/stasiun, aktivitas khusus, ngopi, dan parkir.
            </p>
          </div>
          <div className="flex flex-wrap items-baseline gap-5 tabular-nums">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#6B6B6B]">
                Total Rombongan
              </span>
              <span className="text-[22px] font-extrabold text-[#181818]">
                {formatRupiah(detailedBudget.total_group_idr)}
              </span>
            </div>
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-[#14453D]">
                Per Orang
              </span>
              <span className="text-[22px] font-extrabold text-[#14453D]">
                {formatRupiah(detailedBudget.per_pax_idr)}
              </span>
            </div>
          </div>
        </div>

        {/* 3 Skenario Cepat */}
        {detailedBudget.budgetTiers.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {detailedBudget.budgetTiers.map((tier) => {
              const tierLabel =
                tier.key === "hemat"
                  ? "Hemat"
                  : tier.key === "standar"
                  ? "Standar"
                  : "Puas / Estetik";
              const isCurrent =
                trip.stayStyle === tier.stayStyle &&
                detailedBudget.selectedMode === tier.transportMode;
              return (
                <button
                  key={tier.key}
                  type="button"
                  aria-pressed={isCurrent}
                  onClick={() => {
                    onUpdateTrip((prev) => ({
                      ...prev,
                      stayStyle: tier.stayStyle,
                    }));
                    setTransportMode(tier.transportMode);
                  }}
                  className={`rounded-xl border p-3.5 text-left transition-all ${
                    isCurrent
                      ? "border-[#14453D] bg-[#14453D]/[0.05] ring-1 ring-[#14453D]"
                      : "border-[#E6E2DA] bg-[#F8F7F4]/70 hover:border-[#181818]/35"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-[#181818]">
                      {tierLabel}
                    </span>
                    <span className="text-[14px] font-extrabold text-[#14453D] tabular-nums">
                      {formatRupiah(tier.per_pax_idr)}/org
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#6B6B6B] tabular-nums">
                    Total {formatRupiah(tier.total_group_idr)} · {tier.highlight}
                  </p>
                </button>
              );
            })}
          </div>
        )}

        {/* Controls: Stay, Season, Origin <-> Dest, Mode, Fuel */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <h3 className="text-[15px] font-bold text-[#181818]">
              Pengaturan penginapan, rute &amp; moda
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="est-stay"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Gaya menginap
                </label>
                <select
                  id="est-stay"
                  value={trip.stayStyle}
                  onChange={(event) =>
                    onUpdateTrip((prev) => ({
                      ...prev,
                      stayStyle: event.target.value as StayStyle,
                    }))
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px]"
                >
                  {(Object.keys(STAY_STYLE_LABELS) as StayStyle[]).map(
                    (style) => (
                      <option key={style} value={style}>
                        {STAY_STYLE_LABELS[style]}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="est-season"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Musim berangkat
                </label>
                <select
                  id="est-season"
                  value={trip.season}
                  onChange={(event) =>
                    onUpdateTrip((prev) => ({
                      ...prev,
                      season: event.target.value as SeasonType,
                    }))
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px]"
                >
                  {(Object.keys(SEASON_MULTIPLIERS) as SeasonType[]).map((s) => (
                    <option key={s} value={s}>
                      {SEASON_MULTIPLIERS[s].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
              <LocationPicker
                id="est-origin"
                mode="origin"
                label="Kota asal"
                value={activeOrigin}
                onChange={(nextOrigin: TripOrigin | null) =>
                  onUpdateTrip((prev) => ({
                    ...prev,
                    origin: nextOrigin,
                    fuelRegion: nextOrigin?.fuel_region_key ?? prev.fuelRegion,
                  }))
                }
                enableRemoteSearch={capabilities.mode === "server"}
                showSubBadge
                placeholder="Pilih kota asal..."
              />

              <button
                type="button"
                onClick={handleSwapRoute}
                disabled={!activeOrigin}
                aria-label="Tukar kota asal dan tujuan"
                title="Tukar arah"
                className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#14453D] hover:bg-[#14453D] hover:text-white disabled:opacity-40 transition-colors justify-self-center"
              >
                <SwapGlyph
                  className={`w-4 h-4 transition-transform duration-300 ${
                    swapRotated ? "rotate-180" : "rotate-0"
                  }`}
                />
              </button>

              <LocationPicker
                id="est-dest"
                mode="destination"
                label="Kota tujuan"
                value={selectedDest}
                onChange={(nextDest: TripOrigin | null) =>
                  setCustomDest(nextDest)
                }
                enableRemoteSearch={capabilities.mode === "server"}
                showSubBadge
                align="right"
                placeholder="Pilih kota tujuan..."
              />
            </div>

            <div>
              <label
                htmlFor="est-mode"
                className="block text-[12px] font-semibold text-[#181818]"
              >
                Moda transport utama ({detailedBudget.distance_km} km)
              </label>
              <select
                id="est-mode"
                value={detailedBudget.selectedMode}
                onChange={(event) =>
                  setTransportMode(event.target.value as TransportMode)
                }
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px]"
              >
                {detailedBudget.transportOptions.map((opt) => (
                  <option
                    key={opt.mode}
                    value={opt.mode}
                    disabled={!opt.available}
                  >
                    {opt.label}
                    {opt.available
                      ? ` — ${formatRupiah(opt.price_per_pax_pp)}/org PP`
                      : " (Belum tersedia)"}
                  </option>
                ))}
              </select>
            </div>

            {isSameCity && (
              <p className="rounded-xl bg-[#B14D31]/10 border border-[#B14D31]/30 px-3 py-2 text-[12px] font-medium text-[#B14D31]">
                Kota asal dan tujuan sama. Pilih kota berbeda agar estimasi rute lebih akurat.
              </p>
            )}

            {corridor?.recommendedBadge && transportMode === "darat" && (
              <p className="rounded-xl bg-[#C45C3E]/12 border border-[#C45C3E]/30 px-3 py-2 text-[12px] font-medium text-[#B14D31]">
                {corridor.recommendedBadge}: jalur darat langsung lintas laut belum tersedia untuk rute ini.
              </p>
            )}

            {corridor?.ferryNote && transportMode === "darat" && (
              <p className="rounded-xl bg-[#14453D]/10 px-3 py-2 text-[12px] font-medium text-[#14453D]">
                {corridor.ferryNote}
              </p>
            )}

            {corridor && !corridor.kaiAvailable && transportMode === "kai" && (
              <p className="rounded-xl bg-[#C45C3E]/12 border border-[#C45C3E]/30 px-3 py-2 text-[12px] font-medium text-[#B14D31]">
                {corridor.kaiNote}
              </p>
            )}

            {detailedBudget.selectedMode === "darat" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="est-fuel-reg"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Wilayah BBM
                  </label>
                  <select
                    id="est-fuel-reg"
                    value={trip.fuelRegion}
                    onChange={(event) =>
                      onUpdateTrip((prev) => ({
                        ...prev,
                        fuelRegion: event.target.value as FuelRegionKey,
                      }))
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-2.5 text-[13px]"
                  >
                    {(Object.keys(REGIONAL_FUEL_PRICES) as FuelRegionKey[]).map(
                      (reg) => (
                        <option key={reg} value={reg}>
                          {REGIONAL_FUEL_PRICES[reg].label}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="est-fuel-type"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Jenis BBM
                  </label>
                  <select
                    id="est-fuel-type"
                    value={fuelType}
                    onChange={(event) =>
                      setFuelType(event.target.value as FuelTypeKey)
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-2.5 text-[13px]"
                  >
                    {(Object.keys(FUEL_TYPE_LABELS) as FuelTypeKey[]).map((ft) => (
                      <option key={ft} value={ft}>
                        {FUEL_TYPE_LABELS[ft]} (
                        {formatRupiah(
                          REGIONAL_FUEL_PRICES[trip.fuelRegion].prices[ft]
                        )}
                        /L)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="est-eff"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Konsumsi (km/L)
                  </label>
                  <input
                    id="est-eff"
                    type="number"
                    min="3"
                    max="60"
                    value={efficiency}
                    onChange={(event) => setEfficiency(event.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px] tabular-nums"
                  />
                </div>
              </div>
            )}

            {activeTransportOpt && (
              <div className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-3.5 text-[12px] space-y-1">
                <p className="font-semibold text-[#181818]">
                  Rincian {activeTransportOpt.label}:
                </p>
                <p className="text-[#6B6B6B]">{activeTransportOpt.note}</p>
                <a
                  href={activeTransportOpt.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 pt-0.5 font-semibold text-[#14453D] hover:underline"
                >
                  <span>{activeTransportOpt.officialLabel}</span>
                  <ExternalGlyph className="w-3 h-3" />
                </a>
              </div>
            )}
          </div>

          {/* 6-Pos Complete Breakdown */}
          <div className="space-y-4">
            <h3 className="text-[15px] font-bold text-[#181818]">
              Rincian lengkap 6 pos biaya
            </h3>

            <div className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-4 space-y-3">
              {detailedBreakdownRows.map((row) => {
                const pct =
                  detailedBudget.total_group_idr > 0
                    ? Math.round(
                        (row.total_idr / detailedBudget.total_group_idr) * 100
                      )
                    : 0;
                return (
                  <div
                    key={row.key}
                    className="pb-2.5 border-b border-[#E6E2DA]/80 last:border-b-0 last:pb-0 space-y-1"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-[13px]">
                      <span className="font-bold text-[#181818]">
                        {row.label}
                      </span>
                      <span className="shrink-0 font-bold text-[#14453D] tabular-nums">
                        {formatRupiah(row.total_idr)}{" "}
                        <span className="text-[11px] font-medium text-[#6B6B6B]">
                          ({formatRupiah(row.per_pax_idr)}/org · {pct}%)
                        </span>
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6B6B6B] leading-snug">
                      {row.detail}
                    </p>
                    {row.subItems &&
                      row.subItems.filter((s) => s.total_idr > 0).length > 0 && (
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 pt-0.5">
                          {row.subItems
                            .filter((s) => s.total_idr > 0)
                            .map((sub) => (
                              <span
                                key={sub.label}
                                className="text-[11px] text-[#6B6B6B] tabular-nums"
                              >
                                • {sub.label}:{" "}
                                <strong className="text-[#181818]">
                                  {formatRupiah(sub.total_idr)}
                                </strong>
                              </span>
                            ))}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleInsertAllPosToSplitBill}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#14453D] px-5 text-[13px] font-semibold text-white hover:bg-[#0E332D] transition-colors"
            >
              {copiedAllPos ? (
                <>
                  <CheckGlyph className="w-4 h-4" />
                  <span>Semua pos masuk ke Split Bill</span>
                </>
              ) : (
                <span>Masukkan Semua Pos ke Split Bill</span>
              )}
            </button>
          </div>
        </div>

        {/* Rincian Pengeluaran Per Hari */}
        {detailedBudget.dailyBreakdown.length > 0 && (
          <div className="pt-4 border-t border-[#E6E2DA] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[15px] font-bold text-[#181818]">
                Rincian Harian ({detailedBudget.dailyBreakdown.length} hari)
              </h3>
              <button
                type="button"
                onClick={() => setShowDailyBreakdown((prev) => !prev)}
                className="text-[12px] font-semibold text-[#14453D] hover:underline"
              >
                {showDailyBreakdown ? "Ringkas" : "Tampilkan"}
              </button>
            </div>

            {showDailyBreakdown && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {detailedBudget.dailyBreakdown.map((dayRow) => (
                  <div
                    key={dayRow.dayNumber}
                    className="rounded-xl border border-[#E6E2DA] bg-[#F8F7F4]/70 p-3 space-y-1.5"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[13px] font-bold text-[#181818]">
                        {dayRow.label}
                      </span>
                      <span className="text-[13px] font-extrabold text-[#14453D] tabular-nums">
                        {formatRupiah(dayRow.total_group_idr)}
                      </span>
                    </div>
                    <p className="text-[11px] font-medium text-[#6B6B6B] tabular-nums">
                      {formatRupiah(dayRow.per_pax_idr)}/org · {dayRow.spotCount} agenda
                    </p>
                    <div className="text-[11px] text-[#6B6B6B] space-y-0.5 tabular-nums border-t border-[#E6E2DA]/70 pt-1.5">
                      {dayRow.transport_pp_idr > 0 && (
                        <p>Transport PP: {formatRupiah(dayRow.transport_pp_idr)}</p>
                      )}
                      {dayRow.accommodation_idr > 0 && (
                        <p>Penginapan: {formatRupiah(dayRow.accommodation_idr)}</p>
                      )}
                      {dayRow.tickets_activity_idr > 0 && (
                        <p>
                          Tiket &amp; Aktivitas: {formatRupiah(dayRow.tickets_activity_idr)}
                        </p>
                      )}
                      <p>Makan &amp; Ngopi: {formatRupiah(dayRow.meals_hangout_idr)}</p>
                      <p>
                        Lokal &amp; Parkir:{" "}
                        {formatRupiah(dayRow.local_transport_parking_idr)}
                      </p>
                      {(dayRow.souvenir_idr > 0 || dayRow.buffer_idr > 0) && (
                        <p>
                          {dayRow.souvenir_idr > 0
                            ? `Oleh-oleh: ${formatRupiah(dayRow.souvenir_idr)} · `
                            : ""}
                          Cadangan: {formatRupiah(dayRow.buffer_idr)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Split bill & recorded expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_0.95fr] gap-6 items-start">
        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E6E2DA]">
            <div>
              <h2 className="text-[19px] font-bold text-[#181818]">
                Catat pengeluaran
              </h2>
              <p className="text-[13px] text-[#6B6B6B] tabular-nums">
                Total tercatat: {formatRupiah(totalExpensesIdr)}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (!capabilities.canUploadReceipt) {
                  onTriggerUpgrade("receipt-upload");
                }
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[12px] font-semibold text-[#181818] hover:border-[#181818]/35"
            >
              <ReceiptGlyph className="w-3.5 h-3.5" />
              <span>Unggah struk</span>
            </button>
          </div>

          <form onSubmit={handleAddExpense} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="exp-title"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Keterangan
                </label>
                <input
                  id="exp-title"
                  type="text"
                  value={expTitle}
                  onChange={(event) => {
                    setExpTitle(event.target.value);
                    if (expError) setExpError(null);
                  }}
                  placeholder="Contoh: Makan malam seafood"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                />
              </div>

              <div>
                <label
                  htmlFor="exp-amount"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Nominal (Rp)
                </label>
                <input
                  id="exp-amount"
                  type="text"
                  inputMode="numeric"
                  value={expAmount}
                  onChange={(event) => {
                    setExpAmount(event.target.value.replace(/[^\d]/g, ""));
                    if (expError) setExpError(null);
                  }}
                  placeholder="Contoh: 400000"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px] tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="exp-payer"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Dibayar oleh
                </label>
                <select
                  id="exp-payer"
                  value={expPayerId}
                  onChange={(event) => setExpPayerId(event.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                >
                  {trip.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="exp-cat"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Kategori
                </label>
                <select
                  id="exp-cat"
                  value={expCategory}
                  onChange={(event) =>
                    setExpCategory(event.target.value as ItemCategory | "umum")
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                >
                  <option value="kuliner">Kuliner</option>
                  <option value="hotel">Hotel</option>
                  <option value="transport">Transport</option>
                  <option value="wisata">Wisata</option>
                  <option value="umum">Lainnya</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="exp-split-mode"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Cara bagi
                </label>
                <select
                  id="exp-split-mode"
                  value={splitMode}
                  onChange={(event) =>
                    setSplitMode(event.target.value as "equal" | "custom")
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                >
                  <option value="equal">Bagi rata</option>
                  <option value="custom">Nominal kustom</option>
                </select>
              </div>
            </div>

            {splitMode === "equal" ? (
              <div>
                <p className="text-[12px] font-semibold text-[#181818]">
                  Peserta yang ikut patungan
                </p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {trip.members.map((m) => {
                    const checked = effectiveParticipantIds.includes(m.id);
                    return (
                      <label
                        key={m.id}
                        className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${
                          checked
                            ? "border-[#14453D] bg-[#14453D]/10 text-[#14453D]"
                            : "border-[#E6E2DA] bg-[#F8F7F4] text-[#6B6B6B]"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleParticipant(m.id)}
                          className="h-3.5 w-3.5 accent-[#14453D]"
                        />
                        <span>{m.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2 rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-3">
                <p className="text-[12px] font-semibold text-[#181818]">
                  Porsi tiap anggota (Rp)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {trip.members.map((m) => (
                    <div key={m.id} className="flex items-center gap-2">
                      <label
                        htmlFor={`custom-${m.id}`}
                        className="w-20 text-[13px] font-medium text-[#181818] truncate"
                      >
                        {m.name}
                      </label>
                      <input
                        id={`custom-${m.id}`}
                        type="text"
                        inputMode="numeric"
                        value={customSplits[m.id] ?? ""}
                        onChange={(event) => {
                          setCustomSplits((prev) => ({
                            ...prev,
                            [m.id]: event.target.value.replace(/[^\d]/g, ""),
                          }));
                          if (expError) setExpError(null);
                        }}
                        placeholder="0"
                        className="min-h-[38px] flex-1 rounded-lg border border-[#E6E2DA] bg-white px-2.5 text-[13px] tabular-nums"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {expError && (
              <p className="text-[13px] font-medium text-[#B14D31]">{expError}</p>
            )}

            <button
              type="submit"
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#14453D] px-5 text-[14px] font-semibold text-white hover:bg-[#0E332D] transition-colors"
            >
              Simpan pengeluaran
            </button>
          </form>

          {/* Expense list */}
          <ul className="mt-6 divide-y divide-[#E6E2DA] border-t border-[#E6E2DA]">
            {trip.expenses.length === 0 ? (
              <li className="py-6 text-center text-[13px] text-[#6B6B6B]">
                Belum ada pengeluaran tercatat.
              </li>
            ) : (
              trip.expenses.map((expense) => {
                const payerName =
                  trip.members.find((m) => m.id === expense.payerId)?.name ??
                  "Anggota";
                return (
                  <li
                    key={expense.id}
                    className="flex items-start justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[#181818]">
                        {expense.title}
                        {expense.isEstimateLocked && (
                          <span className="ml-2 inline-block rounded bg-[#E6E2DA] px-1.5 py-0.5 text-[11px] font-medium text-[#181818]">
                            Estimasi
                          </span>
                        )}
                      </p>
                      <p className="text-[12px] text-[#6B6B6B] tabular-nums">
                        Dibayar {payerName} ·{" "}
                        {expense.splitMode === "equal"
                          ? `bagi rata (${expense.participantIds.length} org)`
                          : "bagi kustom"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[14px] font-bold text-[#181818] tabular-nums">
                        {formatRupiah(expense.amountIdr)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(expense.id)}
                        aria-label={`Hapus pengeluaran ${expense.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#6B6B6B] hover:text-[#B14D31] hover:bg-[#F8F7F4]"
                      >
                        <TrashGlyph className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })
            )}
          </ul>
        </section>

        {/* Balances & Debt simplification */}
        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="text-[19px] font-bold text-[#181818]">
              Saldo &amp; patungan otomatis
            </h2>
            <p className="mt-1 text-[13px] text-[#6B6B6B]">
              Perhitungan Rupiah bulat tanpa selisih Rp1, diringkas ke jumlah transfer paling sedikit.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-[#E6E2DA] text-left text-[12px] text-[#6B6B6B]">
                  <th className="py-2 pr-2 font-semibold">Anggota</th>
                  <th className="py-2 px-2 font-semibold text-right">Dibayar</th>
                  <th className="py-2 px-2 font-semibold text-right">Porsi</th>
                  <th className="py-2 pl-2 font-semibold text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E2DA] tabular-nums">
                {balances.map((b) => (
                  <tr key={b.memberId}>
                    <td className="py-2.5 pr-2 font-semibold text-[#181818]">
                      {b.name}
                    </td>
                    <td className="py-2.5 px-2 text-right text-[#6B6B6B]">
                      {formatRupiah(b.paidIdr)}
                    </td>
                    <td className="py-2.5 px-2 text-right text-[#6B6B6B]">
                      {formatRupiah(b.owedIdr)}
                    </td>
                    <td
                      className={`py-2.5 pl-2 text-right font-bold ${
                        b.netIdr > 0
                          ? "text-[#14453D]"
                          : b.netIdr < 0
                          ? "text-[#B14D31]"
                          : "text-[#6B6B6B]"
                      }`}
                    >
                      {b.netIdr > 0 ? "+" : ""}
                      {formatRupiah(b.netIdr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-4">
            <h3 className="text-[13px] font-bold text-[#181818]">
              Transfer minimal ({transfers.length})
            </h3>
            {transfers.length === 0 ? (
              <p className="mt-2 text-[13px] text-[#6B6B6B]">
                Semua patungan sudah seimbang.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {transfers.map((t, idx) => (
                  <li
                    key={`${t.fromMemberId}-${t.toMemberId}-${idx}`}
                    className="flex items-center justify-between gap-2 text-[13px] bg-white border border-[#E6E2DA] rounded-lg px-3 py-2"
                  >
                    <span className="text-[#181818]">
                      <strong>{t.fromName}</strong> → <strong>{t.toName}</strong>
                    </span>
                    <span className="font-bold text-[#14453D] tabular-nums">
                      {formatRupiah(t.amountIdr)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-[#14453D] px-5 text-[14px] font-semibold text-white hover:bg-[#0E332D] transition-colors"
            >
              {copiedWa ? (
                <>
                  <CheckGlyph className="w-4 h-4" />
                  <span>Tersalin ke clipboard</span>
                </>
              ) : (
                <>
                  <CopyGlyph className="w-4 h-4" />
                  <span>Salin ke WhatsApp</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!capabilities.canExportCleanPdf) {
                  onTriggerUpgrade("clean-pdf");
                } else {
                  window.print();
                }
              }}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full border border-[#181818]/20 bg-[#F8F7F4] px-5 text-[14px] font-semibold text-[#181818] hover:border-[#181818]/40 transition-colors"
            >
              <PrintGlyph className="w-4 h-4" />
              <span>Cetak PDF</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
