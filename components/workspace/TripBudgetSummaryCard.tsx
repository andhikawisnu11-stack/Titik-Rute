"use client";

import { useMemo, useState } from "react";
import { findOriginHubByCodeOrName } from "@/lib/data/origin-hubs";
import {
  computeMemberBalances,
  formatRupiah,
  formatWhatsAppSummary,
  simplifyDebts,
} from "@/lib/split-bill";
import {
  formatDurationLabel,
  formatLocalTime,
} from "@/lib/timezone";
import {
  buildInitialExpensesFromBudget,
  calculateDetailedTripBudget,
  type DetailedTripBudget,
  type TransportOptionComparison,
} from "@/lib/trip-budget-engine";
import type {
  StayStyle,
  TransportMode,
  TripDraft,
  TripExpense,
  TripOrigin,
} from "@/lib/types/trip";
import {
  CheckGlyph,
  ChevronDownGlyph,
  CopyGlyph,
  ExternalGlyph,
  SplitBillGlyph,
} from "../Icons";

const STAY_PILLS: { value: StayStyle; label: string }[] = [
  { value: "backpacker", label: "Backpacker" },
  { value: "budget", label: "Budget" },
  { value: "mid", label: "Nyaman" },
  { value: "resort", label: "Resort" },
];

const BAR_COLORS: Record<
  keyof DetailedTripBudget["breakdown"],
  string
> = {
  transport_pp: "bg-[#14453D]",
  accommodation: "bg-[#2C6E63]",
  tickets: "bg-[#C45C3E]",
  meals: "bg-[#D8845B]",
  local_transport: "bg-[#546A66]",
  buffer: "bg-[#9E978B]",
};

function formatCompactIdr(amount: number): string {
  if (amount >= 1_000_000) {
    return `Rp${(amount / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  }
  return `Rp${Math.round(amount / 1000).toLocaleString("id-ID")} rb`;
}

const TIER_SHORT_TITLES: Record<"hemat" | "standar" | "puas", string> = {
  hemat: "Hemat",
  standar: "Standar",
  puas: "Puas / Estetik",
};

interface TripBudgetSummaryCardProps {
  trip: TripDraft;
  selectedTransportMode: TransportMode;
  onSelectTransportMode: (
    mode: TransportMode,
    option: TransportOptionComparison
  ) => void;
  onChangeStayStyle: (style: StayStyle) => void;
  onCopyToSplitBill: (expenses: TripExpense[]) => void;
  onJumpToSplitBill?: () => void;
}

export function TripBudgetSummaryCard({
  trip,
  selectedTransportMode,
  onSelectTransportMode,
  onChangeStayStyle,
  onCopyToSplitBill,
  onJumpToSplitBill,
}: TripBudgetSummaryCardProps) {
  const [expanded, setExpanded] = useState(true);
  const [showDaily, setShowDaily] = useState(false);
  const [copiedSplit, setCopiedSplit] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);

  const effectiveOrigin: TripOrigin = useMemo(() => {
    if (trip.origin) return trip.origin;
    const lowerDest = trip.destination.toLowerCase();
    return lowerDest.includes("jakarta")
      ? findOriginHubByCodeOrName("32.73")!
      : findOriginHubByCodeOrName("31.71")!;
  }, [trip.origin, trip.destination]);

  const budget = useMemo(
    () =>
      calculateDetailedTripBudget({
        origin: effectiveOrigin,
        destination: trip.templateSlug || trip.destination,
        days: trip.daysCount,
        pax: trip.members.length,
        stayStyle: trip.stayStyle,
        season: trip.season,
        transportMode: selectedTransportMode,
        items: trip.items,
      }),
    [
      effectiveOrigin,
      trip.templateSlug,
      trip.destination,
      trip.daysCount,
      trip.members.length,
      trip.stayStyle,
      trip.season,
      selectedTransportMode,
      trip.items,
    ]
  );

  const availableOptions = useMemo(
    () => budget.transportOptions.filter((opt) => opt.available),
    [budget.transportOptions]
  );

  const breakdownRows = useMemo(
    () => [
      budget.breakdown.transport_pp,
      budget.breakdown.accommodation,
      budget.breakdown.tickets,
      budget.breakdown.meals,
      budget.breakdown.local_transport,
      budget.breakdown.buffer,
    ],
    [budget.breakdown]
  );

  const handleCopySplitBill = () => {
    const generated = buildInitialExpensesFromBudget(budget, trip.members, {
      idPrefix: `est-${Date.now()}`,
    });
    onCopyToSplitBill(generated);
    setCopiedSplit(true);
    window.setTimeout(() => setCopiedSplit(false), 3200);
  };

  const handleShareWhatsApp = async () => {
    const balances = computeMemberBalances(trip.members, trip.expenses);
    const transfers = simplifyDebts(balances);
    const shareUrl = trip.shareSlug
      ? `${window.location.origin}/s/${trip.shareSlug}`
      : undefined;
    const text = formatWhatsAppSummary(
      trip,
      balances,
      transfers,
      shareUrl,
      budget
    );
    try {
      await navigator.clipboard.writeText(text);
      setCopiedWa(true);
      window.setTimeout(() => setCopiedWa(false), 2600);
    } catch {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(text)}`,
        "_blank",
        "noopener,noreferrer"
      );
    }
  };

  return (
    <section
      aria-label="Ringkasan estimasi biaya dan perbandingan moda"
      className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] overflow-hidden"
    >
      {/* Top summary header — always visible */}
      <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B6B6B]">
              Estimasi Total ({trip.members.length} org · {trip.daysCount}H
              {Math.max(0, trip.daysCount - 1)}M)
            </p>
            <p className="mt-0.5 text-[26px] sm:text-[30px] font-extrabold tracking-[-0.03em] text-[#181818] tabular-nums leading-tight">
              {formatRupiah(budget.total_group_idr)}
            </p>
          </div>

          <div className="sm:border-l sm:border-[#E6E2DA] sm:pl-5">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#14453D]">
              Estimasi Per Orang
            </p>
            <p className="mt-0.5 text-[20px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-[#14453D] tabular-nums leading-tight">
              {formatRupiah(budget.per_pax_idr)}
              <span className="text-[13px] font-medium text-[#6B6B6B]">
                /org
              </span>
            </p>
          </div>
        </div>

        {/* Right controls: Stay style switcher + collapse toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Pilih kelas penginapan"
            className="inline-flex items-center rounded-full bg-[#F8F7F4] border border-[#E6E2DA] p-1"
          >
            {STAY_PILLS.map((pill) => {
              const active = trip.stayStyle === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeStayStyle(pill.value)}
                  className={`min-h-[32px] rounded-full px-3 text-[12px] font-semibold transition-colors ${
                    active
                      ? "bg-[#181818] text-white"
                      : "text-[#6B6B6B] hover:text-[#181818]"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[12px] font-semibold text-[#181818] hover:border-[#181818]/35"
          >
            <span>{expanded ? "Ringkas" : "Rincian 6 Pos & Moda"}</span>
            <ChevronDownGlyph
              className={`w-3.5 h-3.5 transition-transform ${
                expanded ? "rotate-180" : "rotate-0"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Expandable detailed comparison & 6-part breakdown */}
      {expanded && (
        <div className="border-t border-[#E6E2DA] bg-[#F8F7F4]/55 p-4 sm:p-5 space-y-5">
          {/* 1-Click Transport Mode Comparison */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <p className="text-[12px] font-bold uppercase tracking-[0.05em] text-[#181818]">
                Pilih Moda Transport ({budget.origin.name} →{" "}
                {budget.destination.name} · {budget.distance_km} km)
              </p>
              <span className="text-[12px] text-[#6B6B6B]">
                Klik moda untuk otomatis ubah tiket &amp; jam tiba Hari 1 &amp; Pulang
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {availableOptions.map((opt) => {
                const isSelected = budget.selectedMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectTransportMode(opt.mode, opt)}
                    className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all ${
                      isSelected
                        ? "border-[#14453D] bg-[#14453D]/[0.06] ring-1 ring-[#14453D]"
                        : "border-[#E6E2DA] bg-[#FFFFFF] hover:border-[#181818]/35"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[14px] font-bold text-[#181818]">
                        {opt.label}
                      </span>
                      {opt.recommended && (
                        <span className="rounded-md bg-[#14453D] px-2 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap">
                          Disarankan
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-baseline justify-between gap-2 tabular-nums">
                      <span className="text-[12px] font-medium text-[#6B6B6B]">
                        ~{formatDurationLabel(opt.duration_minutes)}
                      </span>
                      <span className="text-[14px] font-extrabold text-[#14453D]">
                        {formatCompactIdr(opt.price_per_pax_pp)}
                        <span className="text-[11px] font-medium text-[#6B6B6B]">
                          /org PP
                        </span>
                      </span>
                    </div>

                    <p className="mt-1.5 text-[11px] text-[#6B6B6B] leading-snug line-clamp-2">
                      {opt.note}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6-Part Budget Breakdown with clean horizontal proportion bars */}
          <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_0.9fr] gap-5 items-start">
            <div className="rounded-xl bg-[#FFFFFF] border border-[#E6E2DA] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E6E2DA]">
                <p className="text-[13px] font-bold text-[#181818]">
                  Rincian 6 Pos Biaya
                </p>
                <p className="text-[11px] text-[#6B6B6B]">
                  Tiket wisata ikut berubah otomatis saat spot ditambah/dihapus
                </p>
              </div>

              <div className="space-y-3">
                {breakdownRows.map((row) => {
                  const pct =
                    budget.total_group_idr > 0
                      ? Math.round((row.total_idr / budget.total_group_idr) * 100)
                      : 0;
                  return (
                    <div key={row.key} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-[13px]">
                        <div className="min-w-0">
                          <span className="font-semibold text-[#181818]">
                            {row.label}
                          </span>
                          <span className="hidden sm:inline text-[12px] text-[#6B6B6B] ml-2">
                            {row.detail}
                          </span>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <span className="font-bold text-[#181818]">
                            {formatRupiah(row.total_idr)}
                          </span>
                          <span className="ml-1.5 text-[11px] text-[#6B6B6B]">
                            ({formatRupiah(row.per_pax_idr)}/org · {pct}%)
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F3F1EC] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${BAR_COLORS[row.key]}`}
                          style={{ width: `${Math.max(row.total_idr > 0 ? 4 : 0, pct)}%` }}
                        />
                      </div>
                      {row.subItems && row.subItems.length > 0 && row.total_idr > 0 && (
                        <div className="flex flex-wrap gap-x-4 gap-y-0.5 pt-0.5 pl-1">
                          {row.subItems
                            .filter((sub) => sub.total_idr > 0)
                            .map((sub) => (
                              <span
                                key={sub.label}
                                className="text-[11px] text-[#6B6B6B] tabular-nums"
                              >
                                • {sub.label}:{" "}
                                <strong className="font-semibold text-[#181818]">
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

              {/* Per-day cost breakdown toggle */}
              {budget.dailyBreakdown.length > 0 && (
                <div className="pt-3 border-t border-[#E6E2DA]">
                  <button
                    type="button"
                    onClick={() => setShowDaily((prev) => !prev)}
                    aria-expanded={showDaily}
                    className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#14453D] hover:underline"
                  >
                    <span>
                      {showDaily
                        ? "Sembunyikan Rincian Harian"
                        : `Rincian Harian (${budget.dailyBreakdown.length} hari)`}
                    </span>
                    <ChevronDownGlyph
                      className={`w-3.5 h-3.5 transition-transform ${
                        showDaily ? "rotate-180" : "rotate-0"
                      }`}
                    />
                  </button>

                  {showDaily && (
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {budget.dailyBreakdown.map((dayRow) => (
                        <div
                          key={dayRow.dayNumber}
                          className="rounded-lg border border-[#E6E2DA] bg-[#F8F7F4]/70 p-2.5 space-y-1"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-[12px] font-bold text-[#181818]">
                              {dayRow.label}
                            </span>
                            <span className="text-[12px] font-extrabold text-[#14453D] tabular-nums">
                              {formatRupiah(dayRow.total_group_idr)}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#6B6B6B] tabular-nums">
                            {formatRupiah(dayRow.per_pax_idr)}/org ·{" "}
                            {dayRow.spotCount} agenda
                          </p>
                          <div className="text-[10px] text-[#6B6B6B] space-y-0.5 tabular-nums">
                            {dayRow.transport_pp_idr > 0 && (
                              <p>Transport PP: {formatCompactIdr(dayRow.transport_pp_idr)}</p>
                            )}
                            {dayRow.accommodation_idr > 0 && (
                              <p>Penginapan: {formatCompactIdr(dayRow.accommodation_idr)}</p>
                            )}
                            {dayRow.tickets_activity_idr > 0 && (
                              <p>Tiket &amp; Aktivitas: {formatCompactIdr(dayRow.tickets_activity_idr)}</p>
                            )}
                            <p>
                              Makan &amp; Ngopi: {formatCompactIdr(dayRow.meals_hangout_idr)} · Lokal &amp; Parkir: {formatCompactIdr(dayRow.local_transport_parking_idr)}
                            </p>
                            {(dayRow.souvenir_idr > 0 || dayRow.buffer_idr > 0) && (
                              <p>
                                {dayRow.souvenir_idr > 0
                                  ? `Oleh-oleh: ${formatCompactIdr(dayRow.souvenir_idr)} · `
                                  : ""}
                                Cadangan 10%: {formatCompactIdr(dayRow.buffer_idr)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Quick action box: Copy to Split Bill + Share WhatsApp + Official ticket link */}
            <div className="rounded-xl bg-[#FFFFFF] border border-[#E6E2DA] p-4 space-y-3">
              <div>
                <p className="text-[13px] font-bold text-[#181818]">
                  Siap pakai bersama rombongan
                </p>
                <p className="mt-1 text-[12px] text-[#6B6B6B] leading-relaxed">
                  Pindahkan 6 pos estimasi ini langsung ke tab Patungan (Split Bill), atau bagikan ringkasan rute ke grup WhatsApp.
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopySplitBill}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#14453D] px-4 text-[13px] font-semibold text-white hover:bg-[#0E332D] active:scale-[0.99] transition-all"
                >
                  {copiedSplit ? (
                    <>
                      <CheckGlyph className="w-4 h-4" />
                      <span>Semua pos masuk Split Bill</span>
                    </>
                  ) : (
                    <>
                      <SplitBillGlyph className="w-4 h-4" />
                      <span>Masukkan Semua Pos ke Split Bill</span>
                    </>
                  )}
                </button>

                {copiedSplit && onJumpToSplitBill && (
                  <button
                    type="button"
                    onClick={onJumpToSplitBill}
                    className="w-full text-center text-[12px] font-semibold text-[#14453D] underline underline-offset-4 hover:text-[#181818]"
                  >
                    Buka tab Split Bill sekarang →
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleShareWhatsApp()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-full border border-[#E6E2DA] bg-[#F8F7F4] px-4 text-[13px] font-semibold text-[#181818] hover:border-[#181818]/40 transition-colors"
                >
                  {copiedWa ? (
                    <>
                      <CheckGlyph className="w-4 h-4 text-[#14453D]" />
                      <span>Ringkasan disalin untuk WhatsApp</span>
                    </>
                  ) : (
                    <>
                      <CopyGlyph className="w-4 h-4" />
                      <span>Bagikan ke WhatsApp</span>
                    </>
                  )}
                </button>
              </div>

              {(() => {
                const activeOpt = budget.transportOptions.find(
                  (o) => o.mode === budget.selectedMode
                );
                if (!activeOpt) return null;
                return (
                  <div className="pt-2 border-t border-[#E6E2DA] flex items-center justify-between gap-2 text-[12px]">
                    <span className="text-[#6B6B6B]">Cek tarif aktual:</span>
                    <a
                      href={activeOpt.officialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[#14453D] hover:underline"
                    >
                      <span>{activeOpt.officialLabel}</span>
                      <ExternalGlyph className="w-3 h-3" />
                    </a>
                  </div>
                );
              })()}
            </div>
          </div>

          {/* 3-Tier Quick Budget Scenarios */}
          {budget.budgetTiers.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {budget.budgetTiers.map((tier) => {
                const isCurrent =
                  trip.stayStyle === tier.stayStyle &&
                  budget.selectedMode === tier.transportMode;
                return (
                  <button
                    key={tier.key}
                    type="button"
                    aria-pressed={isCurrent}
                    onClick={() => {
                      onChangeStayStyle(tier.stayStyle);
                      const matchedOpt = budget.transportOptions.find(
                        (o) => o.mode === tier.transportMode && o.available
                      );
                      if (matchedOpt) {
                        onSelectTransportMode(tier.transportMode, matchedOpt);
                      }
                    }}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      isCurrent
                        ? "border-[#14453D] bg-[#FFFFFF] ring-1 ring-[#14453D]"
                        : "border-[#E6E2DA] bg-[#FFFFFF]/85 hover:border-[#181818]/35"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-[#181818]">
                        {TIER_SHORT_TITLES[tier.key]}
                      </span>
                      <span className="text-[13px] font-extrabold text-[#14453D] tabular-nums">
                        {formatCompactIdr(tier.per_pax_idr)}/org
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
        </div>
      )}
    </section>
  );
}
