"use client";

import { useMemo, useState } from "react";
import { resolveDestinationHub } from "@/lib/data/origin-hubs";
import {
  COST_TIERS,
  FUEL_TYPE_LABELS,
  REGIONAL_FUEL_PRICES,
  SEASON_MULTIPLIERS,
  TRANSPORT_RATE_CONFIG,
  analyzeRouteCorridor,
  calculateOriginAwareTransportEstimate,
  calculateStayAndDailyCost,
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
import type {
  CostTierKey,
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

  const [transportMode, setTransportMode] = useState<TransportMode>("pesawat");
  const [roundTrip, setRoundTrip] = useState(true);
  const [fuelType, setFuelType] = useState<FuelTypeKey>("pertamax");
  const [efficiency, setEfficiency] = useState("12");
  const [tollOneWay, setTollOneWay] = useState("150000");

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

  const stayEstimate = useMemo(
    () =>
      calculateStayAndDailyCost({
        pax: trip.members.length,
        days: trip.daysCount,
        stayStyle: trip.stayStyle,
        season: trip.season,
        costTier: trip.costTier,
      }),
    [trip.members.length, trip.daysCount, trip.stayStyle, trip.season, trip.costTier]
  );

  const transportEstimate = useMemo(() => {
    if (!activeOrigin) return null;
    return calculateOriginAwareTransportEstimate({
      mode: transportMode,
      origin: activeOrigin,
      destination: selectedDest,
      pax: trip.members.length,
      roundTrip,
      fuelType,
      efficiencyKmPerLiter: Number.parseFloat(efficiency) || 12,
      tollOneWayIdr: Number.parseInt(tollOneWay.replace(/[^\d]/g, ""), 10) || 0,
    });
  }, [
    activeOrigin,
    transportMode,
    selectedDest,
    trip.members.length,
    roundTrip,
    fuelType,
    efficiency,
    tollOneWay,
  ]);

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

  const lockEstimateToExpenses = (
    title: string,
    amountIdr: number,
    category: ItemCategory
  ) => {
    const memberIds = trip.members.map((m) => m.id);
    const payerId = trip.members[0]?.id ?? "";
    const newExpense: TripExpense = {
      id: `exp-lock-${Date.now()}`,
      title,
      category,
      payerId,
      amountIdr: Math.round(amountIdr),
      splitMode: "equal",
      participantIds: memberIds,
      splits: computeEqualSplits(amountIdr, memberIds),
      createdAtIso: new Date().toISOString(),
      isEstimateLocked: true,
    };

    onUpdateTrip((prev) => ({
      ...prev,
      expenses: [newExpense, ...prev.expenses],
    }));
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
    const text = formatWhatsAppSummary(trip, balances, transfers, shareUrl);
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
      {/* Estimator cepat */}
      <section
        aria-labelledby="heading-estimator"
        className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 pb-4 border-b border-[#E6E2DA]">
          <div>
            <h2
              id="heading-estimator"
              className="text-[20px] font-bold text-[#181818] tracking-[-0.015em]"
            >
              Estimator biaya referensi
            </h2>
            <p className="mt-1 text-[13px] text-[#6B6B6B]">
              Estimasi referensi · sesuaikan dengan tiket aktual di kanal resmi sebelum memesan.
            </p>
          </div>
          <span className="text-[12px] font-semibold text-[#14453D] tabular-nums">
            {trip.members.length} peserta · {trip.daysCount} hari
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Stay & daily estimator */}
          <div className="space-y-4">
            <h3 className="text-[15px] font-bold text-[#181818]">
              Penginapan, makan &amp; transport lokal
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
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                >
                  {(Object.keys(STAY_LABELS) as StayStyle[]).map((style) => (
                    <option key={style} value={style}>
                      {STAY_LABELS[style]}
                    </option>
                  ))}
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
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                >
                  {(Object.keys(SEASON_MULTIPLIERS) as SeasonType[]).map((s) => (
                    <option key={s} value={s}>
                      {SEASON_MULTIPLIERS[s].label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="est-tier"
                className="block text-[12px] font-semibold text-[#181818]"
              >
                Kategori biaya wilayah
              </label>
              <select
                id="est-tier"
                value={trip.costTier}
                onChange={(event) =>
                  onUpdateTrip((prev) => ({
                    ...prev,
                    costTier: event.target.value as CostTierKey,
                  }))
                }
                className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
              >
                {(Object.keys(COST_TIERS) as CostTierKey[]).map((key) => (
                  <option key={key} value={key}>
                    {COST_TIERS[key].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-4 space-y-2 text-[13px]">
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-[#6B6B6B]">
                  Kamar ({stayEstimate.roomsNeeded} kamar × {stayEstimate.nights} malam)
                </span>
                <span className="font-semibold text-[#181818]">
                  {formatRupiah(stayEstimate.lodgingMinIdr)} –{" "}
                  {formatRupiah(stayEstimate.lodgingMaxIdr)}
                </span>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-[#6B6B6B]">
                  Makan ({trip.members.length} org × {trip.daysCount} hari)
                </span>
                <span className="font-semibold text-[#181818]">
                  {formatRupiah(stayEstimate.mealMinIdr)} –{" "}
                  {formatRupiah(stayEstimate.mealMaxIdr)}
                </span>
              </div>
              <div className="flex justify-between gap-2 tabular-nums">
                <span className="text-[#6B6B6B]">Transport lokal harian</span>
                <span className="font-semibold text-[#181818]">
                  {formatRupiah(stayEstimate.localTransportIdr)}
                </span>
              </div>
              <div className="pt-2 border-t border-[#E6E2DA] flex justify-between gap-2 tabular-nums">
                <span className="font-bold text-[#181818]">Total grup</span>
                <span className="font-bold text-[#14453D]">
                  {formatRupiah(stayEstimate.totalMinIdr)} –{" "}
                  {formatRupiah(stayEstimate.totalMaxIdr)}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                lockEstimateToExpenses(
                  `Estimasi hotel & makan (${STAY_LABELS[trip.stayStyle]})`,
                  stayEstimate.totalMidIdr,
                  "hotel"
                )
              }
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#181818] px-5 text-[13px] font-semibold text-white hover:bg-[#14453D] transition-colors"
            >
              Kunci ke Anggaran ({formatRupiah(stayEstimate.totalMidIdr)})
            </button>
          </div>

          {/* Transport & fuel estimator */}
          <div className="space-y-4">
            <h3 className="text-[15px] font-bold text-[#181818]">
              Transport utama &amp; BBM
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="est-mode"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Moda transport
                </label>
                <select
                  id="est-mode"
                  value={transportMode}
                  onChange={(event) =>
                    setTransportMode(event.target.value as TransportMode)
                  }
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                >
                  <option value="pesawat">Pesawat</option>
                  <option value="kai">Kereta (KAI)</option>
                  <option value="bus">Bus / Shuttle</option>
                  <option value="kapal">Kapal / Fastboat</option>
                  <option value="darat">Road trip (Mobil / Motor)</option>
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex min-h-[40px] items-center gap-2 text-[13px] font-medium text-[#181818]">
                  <input
                    type="checkbox"
                    checked={roundTrip}
                    onChange={(event) => setRoundTrip(event.target.checked)}
                    className="h-4 w-4 accent-[#14453D]"
                  />
                  <span>Pulang pergi (PP)</span>
                </label>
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

            {transportMode === "darat" && (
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

                <div className="sm:col-span-3">
                  <label
                    htmlFor="est-toll"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Estimasi tol sekali jalan (opsional, Rp)
                  </label>
                  <input
                    id="est-toll"
                    type="text"
                    inputMode="numeric"
                    value={tollOneWay}
                    onChange={(event) =>
                      setTollOneWay(event.target.value.replace(/[^\d]/g, ""))
                    }
                    className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px] tabular-nums"
                  />
                </div>
              </div>
            )}

            {!transportEstimate || !activeOrigin ? (
              <div className="rounded-xl bg-[#F8F7F4] border border-dashed border-[#E6E2DA] p-4 text-[13px] text-[#6B6B6B]">
                Pilih <strong className="text-[#181818]">kota asal</strong> di atas untuk menghitung jarak, rekomendasi moda, dan estimasi tiket berangkat.
              </div>
            ) : (
              <>
                <div className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-4 space-y-2 text-[13px]">
                  <p className="text-[12px] text-[#6B6B6B] tabular-nums">
                    {transportEstimate.formulaLabel}
                  </p>
                  <div className="flex justify-between gap-2 tabular-nums">
                    <span className="text-[#6B6B6B]">Per orang</span>
                    <span className="font-semibold text-[#181818]">
                      {formatRupiah(transportEstimate.perPersonMinIdr)} –{" "}
                      {formatRupiah(transportEstimate.perPersonMaxIdr)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 tabular-nums pt-2 border-t border-[#E6E2DA]">
                    <span className="font-bold text-[#181818]">Total grup</span>
                    <span className="font-bold text-[#14453D]">
                      {formatRupiah(transportEstimate.groupMinIdr)} –{" "}
                      {formatRupiah(transportEstimate.groupMaxIdr)}
                    </span>
                  </div>
                  <a
                    href={transportEstimate.officialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 pt-1 text-[12px] font-semibold text-[#14453D] hover:underline"
                  >
                    <span>{transportEstimate.officialLabel}</span>
                    <ExternalGlyph className="w-3 h-3" />
                  </a>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    lockEstimateToExpenses(
                      `Estimasi transport ${
                        transportMode === "darat"
                          ? "BBM & tol"
                          : TRANSPORT_RATE_CONFIG[transportMode].label
                      } (${activeOrigin.name}–${selectedDest.name}${roundTrip ? " PP" : ""})`,
                      transportEstimate.groupMidIdr,
                      "transport"
                    )
                  }
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#181818] px-5 text-[13px] font-semibold text-white hover:bg-[#14453D] transition-colors"
                >
                  Kunci ke Anggaran ({formatRupiah(transportEstimate.groupMidIdr)})
                </button>
              </>
            )}
          </div>
        </div>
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
