"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createDraftFromParams } from "@/lib/data/demo-seed";
import { findOriginHubByCodeOrName } from "@/lib/data/origin-hubs";
import {
  generateSmartTrip,
  type TripVibe,
} from "@/lib/itinerary-generator";
import { loadSavedOrigin } from "@/lib/storage/origin-preference";
import { getShortTimezone } from "@/lib/timezone";
import {
  destinationToTripOrigin,
  evaluateTransportOptions,
  type TransportOptionComparison,
} from "@/lib/trip-budget-engine";
import type {
  StayStyle,
  TransportMode,
  TripDraft,
  TripExpense,
  TripItem,
  TripMember,
  TripOrigin,
  TripStorageAdapter,
} from "@/lib/types/trip";
import { applyTransportModeToItems } from "@/lib/workspace-helpers";
import type { PickerHub } from "../OriginSelector";
import { DestinationCoverImage } from "../DestinationCoverImage";
import {
  BrandRouteIcon,
  ChecklistGlyph,
  MapRouteGlyph,
  PlusGlyph,
  ScheduleGlyph,
  SplitBillGlyph,
} from "../Icons";
import { BudgetTab } from "./BudgetTab";
import { ChecklistTab } from "./ChecklistTab";
import { ItineraryTab } from "./ItineraryTab";
import { MapTab } from "./MapTab";
import { SmartTripControlsBar } from "./SmartTripControlsBar";
import { TripBudgetSummaryCard } from "./TripBudgetSummaryCard";
import { UpgradeModal, type UpgradeReason } from "./UpgradeModal";

export type WorkspaceTab = "itinerary" | "budget" | "map" | "checklist";

export interface DemoQuerySeed {
  templateSlug?: string;
  to?: string;
  from?: string;
  fromName?: string;
  fromTz?: string;
  days?: string;
  pax?: string;
  stay?: string;
  vibe?: string;
  date?: string;
}

interface TripWorkspaceProps {
  adapter: TripStorageAdapter;
  initialQuery?: DemoQuerySeed;
}

const VALID_VIBES: TripVibe[] = [
  "rekomendasi",
  "kekinian",
  "genz",
  "santai",
  "padat",
  "kuliner",
  "keluarga",
  "hemat",
];

function detectInitialTransportMode(draft: TripDraft): TransportMode {
  const firstTransport = draft.items.find(
    (item) => item.category === "transport" && item.transport?.mode
  );
  if (firstTransport?.transport?.mode) return firstTransport.transport.mode;
  const origin =
    draft.origin ?? findOriginHubByCodeOrName("31.71")!;
  const { originLike: dest } = destinationToTripOrigin(
    draft.templateSlug || draft.destination
  );
  return evaluateTransportOptions({
    origin,
    destination: dest,
    pax: draft.members.length,
  }).recommendedMode;
}

export function TripWorkspace({ adapter, initialQuery }: TripWorkspaceProps) {
  const [trip, setTrip] = useState<TripDraft | null>(null);
  const [previousDraft, setPreviousDraft] = useState<TripDraft | null>(null);
  const [isFreshPreview, setIsFreshPreview] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("itinerary");
  const [upgradeReason, setUpgradeReason] = useState<UpgradeReason | null>(null);
  const [quickAddSignal, setQuickAddSignal] = useState(0);
  const [addingMember, setAddingMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState("");
  const [savedNotice, setSavedNotice] = useState<string>(
    "Tersimpan otomatis di browser"
  );
  const [tripVibe, setTripVibe] = useState<TripVibe>(() =>
    VALID_VIBES.includes(initialQuery?.vibe as TripVibe)
      ? (initialQuery?.vibe as TripVibe)
      : "rekomendasi"
  );
  const [selectedTransportMode, setSelectedTransportMode] =
    useState<TransportMode>("pesawat");

  const hasExplicitQuery = Boolean(
    initialQuery?.templateSlug ||
      initialQuery?.to ||
      initialQuery?.days ||
      initialQuery?.pax ||
      initialQuery?.stay ||
      initialQuery?.vibe
  );

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const savedOrigin = loadSavedOrigin();
      const existing = adapter.load();

      if (hasExplicitQuery) {
        const fromQuery = createDraftFromParams({
          ...(initialQuery ?? {}),
          origin:
            initialQuery?.from || initialQuery?.fromName
              ? undefined
              : savedOrigin,
          maxMembersCap: adapter.capabilities.maxMembers,
        });
        if (existing && existing.destination !== fromQuery.destination) {
          setPreviousDraft(existing);
        }
        setTrip(fromQuery);
        setSelectedTransportMode(detectInitialTransportMode(fromQuery));
        adapter.save(fromQuery);
        return;
      }

      if (existing) {
        const hydrated = existing.origin
          ? existing
          : {
              ...existing,
              origin:
                savedOrigin ?? findOriginHubByCodeOrName("31.71") ?? null,
            };
        setTrip(hydrated);
        setSelectedTransportMode(detectInitialTransportMode(hydrated));
        return;
      }

      // Fresh visitor with no query and no saved localStorage draft:
      // Show a full, immediately interactive Yogyakarta preview + welcoming picker bar
      const preview = createDraftFromParams({
        to: "yogyakarta",
        days: "3",
        pax: "2",
        stay: "budget",
        vibe: "rekomendasi",
        origin: savedOrigin,
        maxMembersCap: adapter.capabilities.maxMembers,
      });
      setIsFreshPreview(true);
      setTrip(preview);
      setSelectedTransportMode(detectInitialTransportMode(preview));
      adapter.save(preview);
    });

    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateTrip = (
    updater: (prev: TripDraft) => TripDraft,
    notice = "Draft disimpan ke browser"
  ) => {
    setTrip((prev) => {
      if (!prev) return prev;
      const next: TripDraft = {
        ...updater(prev),
        updatedAtIso: new Date().toISOString(),
      };
      adapter.save(next);
      setSavedNotice(notice);
      return next;
    });
  };

  const resolvedDest = useMemo(() => {
    if (!trip) return null;
    return destinationToTripOrigin(trip.templateSlug || trip.destination);
  }, [trip]);

  const effectiveOrigin = useMemo<TripOrigin>(() => {
    if (trip?.origin) return trip.origin;
    const isJkt =
      resolvedDest?.originLike.code === "31.71" ||
      trip?.destination.toLowerCase().includes("jakarta");
    return isJkt
      ? findOriginHubByCodeOrName("32.73")!
      : findOriginHubByCodeOrName("31.71")!;
  }, [trip, resolvedDest]);

  const regenerateSchedule = (overrides?: {
    origin?: TripOrigin;
    destination?: string | TripOrigin;
    destinationSlug?: string;
    days?: number;
    vibe?: TripVibe;
    stayStyle?: StayStyle;
    transportMode?: TransportMode;
  }) => {
    if (!trip) return;
    const nextOrigin = overrides?.origin ?? effectiveOrigin;
    const nextDestArg =
      overrides?.destination ?? trip.templateSlug ?? trip.destination;
    const nextDays = overrides?.days ?? trip.daysCount;
    const nextVibe = overrides?.vibe ?? tripVibe;
    const nextStay = overrides?.stayStyle ?? trip.stayStyle;

    const smart = generateSmartTrip({
      origin: nextOrigin,
      destination: nextDestArg,
      days: nextDays,
      pax: trip.members.length,
      stayStyle: nextStay,
      tripVibe: nextVibe,
      transportMode: overrides?.transportMode,
      startDate: trip.startDate,
      season: trip.season,
    });

    setSelectedTransportMode(smart.transportMode);
    setIsFreshPreview(false);

    const destDisplayName =
      smart.curatedDestination?.name ?? smart.destination.name;

    updateTrip(
      (prev) => ({
        ...prev,
        title:
          overrides?.destination !== undefined
            ? `Liburan ${destDisplayName}`
            : prev.title,
        destination: destDisplayName,
        templateSlug:
          smart.curatedDestination?.slug ?? overrides?.destinationSlug,
        origin: nextOrigin,
        daysCount: smart.days,
        timezone: smart.destination.timezone,
        stayStyle: smart.stayStyle,
        costTier: smart.curatedDestination?.cost_tier ?? prev.costTier,
        fuelRegion: nextOrigin.fuel_region_key,
        items: smart.items,
      }),
      `Jadwal ${destDisplayName} disusun ulang otomatis`
    );
  };

  const handleUpdateItems = (items: TripItem[]) => {
    updateTrip((prev) => ({ ...prev, items }));
  };

  const handleUpdateDaysCount = (daysCount: number) => {
    const safeDays = Math.max(1, Math.min(7, daysCount));
    regenerateSchedule({ days: safeDays });
  };

  const handleOriginChange = (nextOrigin: TripOrigin | null) => {
    if (!trip) return;
    if (!nextOrigin) {
      updateTrip((prev) => ({ ...prev, origin: null }));
      return;
    }
    const destOrigin = resolvedDest?.originLike;
    if (destOrigin && nextOrigin.code === destOrigin.code) return;

    const evalRes = evaluateTransportOptions({
      origin: nextOrigin,
      destination: destOrigin ?? destinationToTripOrigin(trip.destination).originLike,
      pax: trip.members.length,
    });
    const bestOpt =
      evalRes.options.find((o) => o.recommended && o.available) ??
      evalRes.options.find((o) => o.available) ??
      evalRes.options[0];

    setSelectedTransportMode(bestOpt.mode);
    setIsFreshPreview(false);

    updateTrip(
      (prev) => ({
        ...prev,
        origin: nextOrigin,
        fuelRegion: nextOrigin.fuel_region_key,
        items: applyTransportModeToItems({
          items: prev.items,
          origin: nextOrigin,
          destination: destOrigin ?? destinationToTripOrigin(prev.destination).originLike,
          startDate: prev.startDate,
          daysCount: prev.daysCount,
          mode: bestOpt.mode,
          option: bestOpt,
        }),
      }),
      `Rute keberangkatan diperbarui dari ${nextOrigin.name}`
    );
  };

  const handleDestinationChange = (picked: PickerHub) => {
    if (!trip) return;
    const destTarget = picked.curatedSlug ?? picked;
    regenerateSchedule({
      destination: destTarget,
      destinationSlug: picked.curatedSlug,
    });
  };

  const handleSwapRoute = () => {
    if (!trip || !trip.origin || !resolvedDest) return;
    const prevOrigin = trip.origin;
    const prevDest = resolvedDest.originLike;
    regenerateSchedule({
      origin: prevDest,
      destination: prevOrigin,
    });
  };

  const handleSelectTransportMode = (
    mode: TransportMode,
    option: TransportOptionComparison
  ) => {
    if (!trip || !resolvedDest) return;
    setSelectedTransportMode(mode);
    updateTrip(
      (prev) => ({
        ...prev,
        items: applyTransportModeToItems({
          items: prev.items,
          origin: effectiveOrigin,
          destination: resolvedDest.originLike,
          startDate: prev.startDate,
          daysCount: prev.daysCount,
          mode,
          option,
        }),
      }),
      `Moda transport diubah ke ${option.label}`
    );
  };

  const handleChangeStayStyle = (stayStyle: StayStyle) => {
    updateTrip((prev) => ({ ...prev, stayStyle }), "Kelas penginapan diperbarui");
  };

  const handleCopyBudgetToSplitBill = (expenses: TripExpense[]) => {
    updateTrip(
      (prev) => {
        const manualExpenses = prev.expenses.filter((e) => !e.isEstimateLocked);
        return {
          ...prev,
          expenses: [...expenses, ...manualExpenses],
        };
      },
      "6 pos estimasi disalin ke Split Bill"
    );
  };

  const handleOpenAddMember = () => {
    if (!trip) return;
    if (trip.members.length >= adapter.capabilities.maxMembers) {
      setUpgradeReason("member-limit");
      return;
    }
    setAddingMember(true);
    setNewMemberName("");
  };

  const handleConfirmAddMember = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!trip) return;
    if (trip.members.length >= adapter.capabilities.maxMembers) {
      setAddingMember(false);
      setUpgradeReason("member-limit");
      return;
    }
    const name = newMemberName.trim();
    if (!name) return;

    const newMember: TripMember = {
      id: `m-${Date.now()}`,
      name,
      role: "editor",
    };

    updateTrip((prev) => ({
      ...prev,
      members: [...prev.members, newMember],
    }));
    setAddingMember(false);
    setNewMemberName("");
  };

  const handleRemoveMember = (id: string) => {
    if (!trip || trip.members.length <= 1) return;
    updateTrip((prev) => ({
      ...prev,
      members: prev.members.filter((m) => m.id !== id),
      expenses: prev.expenses.map((e) => {
        const nextParticipants = e.participantIds.filter((pid) => pid !== id);
        return {
          ...e,
          payerId:
            e.payerId === id
              ? prev.members.find((m) => m.id !== id)?.id ?? e.payerId
              : e.payerId,
          participantIds:
            nextParticipants.length > 0
              ? nextParticipants
              : [prev.members.find((m) => m.id !== id)?.id ?? "m-1"],
        };
      }),
    }));
  };

  const handleRestorePrevious = () => {
    if (!previousDraft) return;
    setTrip(previousDraft);
    setSelectedTransportMode(detectInitialTransportMode(previousDraft));
    adapter.save(previousDraft);
    setPreviousDraft(null);
    setSavedNotice("Draft sebelumnya dipulihkan");
  };

  const handleResetDemo = () => {
    adapter.clear();
    const fresh = createDraftFromParams({
      to: "yogyakarta",
      days: "3",
      pax: "2",
      stay: "budget",
      maxMembersCap: adapter.capabilities.maxMembers,
    });
    setTrip(fresh);
    setTripVibe("rekomendasi");
    setSelectedTransportMode(detectInitialTransportMode(fresh));
    adapter.save(fresh);
    setPreviousDraft(null);
    setIsFreshPreview(true);
    setSavedNotice("Draft direset ke contoh awal");
  };

  const tabMeta = useMemo(
    () => [
      {
        id: "itinerary" as const,
        label: "Jadwal & Spot",
        short: "Jadwal",
        Icon: ScheduleGlyph,
      },
      {
        id: "budget" as const,
        label: "Split Bill & Rincian",
        short: "Budget",
        Icon: SplitBillGlyph,
      },
      { id: "map" as const, label: "Peta", short: "Peta", Icon: MapRouteGlyph },
      {
        id: "checklist" as const,
        label: "Ceklis",
        short: "Ceklis",
        Icon: ChecklistGlyph,
      },
    ],
    []
  );

  if (!trip || !resolvedDest) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] px-4 py-10 max-w-[1180px] mx-auto">
        <div className="h-10 w-48 rounded-full bg-[#E6E2DA] animate-pulse" />
        <div className="mt-6 h-28 w-full rounded-2xl bg-[#E6E2DA]/70 animate-pulse" />
        <div className="mt-6 h-56 w-full rounded-2xl bg-[#E6E2DA]/60 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      {/* Workspace top bar */}
      <header className="sticky top-0 z-40 bg-[#F8F7F4]/92 backdrop-blur-xl border-b border-[#E6E2DA]">
        <div className="w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-bold tracking-tight text-[15px] text-[#181818] shrink-0"
              aria-label="Kembali ke beranda TitikRute"
            >
              <BrandRouteIcon className="w-5 h-5" />
              <span className="hidden sm:inline">TitikRute</span>
            </Link>
            <span
              aria-hidden="true"
              className="h-4 w-px bg-[#E6E2DA] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#181818] truncate">
                {trip.title}
              </p>
              <p className="text-[11px] text-[#6B6B6B] tabular-nums truncate">
                {trip.daysCount}H{Math.max(0, trip.daysCount - 1)}M ·{" "}
                {getShortTimezone(trip.timezone)} · {savedNotice}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetDemo}
              className="hidden sm:inline-flex min-h-[38px] items-center justify-center rounded-full border border-[#E6E2DA] bg-white px-3.5 text-[12px] font-medium text-[#6B6B6B] hover:text-[#181818]"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setUpgradeReason("save-cloud")}
              className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#14453D] px-4 text-[13px] font-semibold text-white hover:bg-[#0E332D] transition-colors whitespace-nowrap"
            >
              Simpan Draft ke Akun
            </button>
          </div>
        </div>
      </header>

      <main
        id="konten-utama"
        className="w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-32 md:pb-16 space-y-5"
      >
        {isFreshPreview && (
          <div className="rounded-2xl bg-[#14453D] text-white px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-[14px] font-bold">
                Mulai dari mana saja — langsung ganti Kota Asal &amp; Tujuan di bawah
              </p>
              <p className="text-[12px] text-white/85 mt-0.5">
                Kami siapkan contoh jadwal Yogyakarta 3H2M lengkap dengan estimasi biaya agar kamu langsung melihat cara kerjanya.
              </p>
            </div>
            <Link
              href="/#rute-siap-pakai"
              className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-full bg-white/15 border border-white/25 px-3.5 text-[12px] font-semibold text-white hover:bg-white hover:text-[#181818] transition-colors whitespace-nowrap"
            >
              Lihat 20 destinasi
            </Link>
          </div>
        )}

        {previousDraft && (
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E6E2DA] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-[#6B6B6B]">
              Kamu membuka rute baru. Draft sebelumnya ({previousDraft.title})
              masih bisa dipulihkan.
            </span>
            <button
              type="button"
              onClick={handleRestorePrevious}
              className="font-semibold text-[#14453D] underline underline-offset-4 hover:text-[#181818]"
            >
              Pulihkan {previousDraft.title}
            </button>
          </div>
        )}

        {/* Destination cover banner */}
        <DestinationCoverImage
          src={resolvedDest.curated?.hero_image ?? null}
          alt={`Pemandangan ${trip.destination}`}
          fallbackGradient={
            resolvedDest.curated?.fallback_gradient ??
            "linear-gradient(160deg, #14453D 0%, #24574a 52%, #3a5a40 100%)"
          }
          aspectClassName="aspect-[16/7] sm:aspect-[21/6] max-h-[220px]"
          className="rounded-2xl border border-[#E6E2DA]"
          priority
          fallbackLabel={resolvedDest.originLike.province}
          fallbackBadge={getShortTimezone(trip.timezone)}
        >
          <div className="absolute inset-x-0 bottom-0 z-10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-2 text-white">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/85 tabular-nums">
                {resolvedDest.originLike.province} · {getShortTimezone(trip.timezone)}
                {resolvedDest.curated
                  ? ` · ${resolvedDest.curated.spots.length} spot kurasi`
                  : ""}
              </p>
              <p className="mt-0.5 text-[20px] sm:text-[24px] font-extrabold tracking-[-0.025em] leading-tight truncate drop-shadow-sm">
                {resolvedDest.curated?.name ?? trip.destination}
              </p>
              {resolvedDest.curated?.tagline && (
                <p className="mt-0.5 text-[12px] sm:text-[13px] text-white/90 line-clamp-1 max-w-[680px]">
                  {resolvedDest.curated.tagline}
                </p>
              )}
            </div>
            <span className="self-start sm:self-auto shrink-0 rounded-full bg-[#181818]/65 backdrop-blur-md border border-white/20 px-3 py-1 text-[12px] font-semibold tabular-nums">
              {trip.daysCount}H{Math.max(0, trip.daysCount - 1)}M · {trip.members.length} org
            </span>
          </div>
        </DestinationCoverImage>

        {/* Smart Controls Bar */}
        <SmartTripControlsBar
          trip={trip}
          destinationHub={resolvedDest.originLike}
          tripVibe={tripVibe}
          enableRemoteSearch={adapter.capabilities.mode === "server"}
          subtitleText={
            adapter.capabilities.mode === "local"
              ? `Mode coba lokal (maks. ${adapter.capabilities.maxMembers} peserta · tersimpan otomatis di browser ini).`
              : "Tersimpan di cloud."
          }
          onChangeTitle={(title) => updateTrip((prev) => ({ ...prev, title }))}
          onChangeOrigin={handleOriginChange}
          onChangeDestination={handleDestinationChange}
          onSwapRoute={handleSwapRoute}
          onChangeDays={handleUpdateDaysCount}
          onChangeVibe={(nextVibe) => {
            setTripVibe(nextVibe);
            regenerateSchedule({ vibe: nextVibe });
          }}
          onRegenerateTrip={() => regenerateSchedule()}
          onOpenAddMember={handleOpenAddMember}
          onRemoveMember={handleRemoveMember}
        />

        {addingMember && (
          <form
            onSubmit={handleConfirmAddMember}
            className="rounded-xl bg-[#FFFFFF] border border-[#14453D]/40 p-3 flex flex-wrap items-center gap-2"
          >
            <label htmlFor="new-member-name" className="sr-only">
              Nama anggota baru
            </label>
            <input
              id="new-member-name"
              type="text"
              autoFocus
              value={newMemberName}
              onChange={(event) => setNewMemberName(event.target.value)}
              placeholder="Nama teman (mis. Nisa)"
              className="min-h-[40px] flex-1 min-w-[180px] rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
            />
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center rounded-full bg-[#14453D] px-4 text-[13px] font-semibold text-white"
            >
              Simpan
            </button>
            <button
              type="button"
              onClick={() => setAddingMember(false)}
              className="inline-flex min-h-[40px] items-center rounded-full border border-[#E6E2DA] px-4 text-[13px] font-medium text-[#6B6B6B]"
            >
              Batal
            </button>
          </form>
        )}

        {/* Prominent Instant Budget Summary + 1-Click Mode Comparison */}
        <TripBudgetSummaryCard
          trip={trip}
          selectedTransportMode={selectedTransportMode}
          onSelectTransportMode={handleSelectTransportMode}
          onChangeStayStyle={handleChangeStayStyle}
          onCopyToSplitBill={handleCopyBudgetToSplitBill}
          onJumpToSplitBill={() => setActiveTab("budget")}
        />

        {/* Desktop tab navigation */}
        <div
          role="tablist"
          aria-label="Bagian ruang kerja perjalanan"
          className="hidden md:flex items-center gap-2 border-b border-[#E6E2DA] pb-3"
        >
          {tabMeta.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(id)}
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-[14px] font-semibold transition-colors ${
                  isActive
                    ? "bg-[#181818] text-white"
                    : "bg-transparent text-[#6B6B6B] hover:bg-[#E6E2DA]/50 hover:text-[#181818]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Active tab panel */}
        <div role="tabpanel" className="min-w-0 max-w-full">
          {activeTab === "itinerary" && (
            <ItineraryTab
              trip={trip}
              onUpdateItems={handleUpdateItems}
              onUpdateDaysCount={handleUpdateDaysCount}
              quickAddSignal={quickAddSignal}
            />
          )}

          {activeTab === "budget" && (
            <BudgetTab
              trip={trip}
              capabilities={adapter.capabilities}
              onUpdateTrip={updateTrip}
              onTriggerUpgrade={setUpgradeReason}
            />
          )}

          {activeTab === "map" && <MapTab trip={trip} />}

          {activeTab === "checklist" && (
            <ChecklistTab
              trip={trip}
              onUpdate={(checklist) =>
                updateTrip((prev) => ({ ...prev, checklist }))
              }
            />
          )}
        </div>
      </main>

      {/* Mobile Bottom Floating Glass Dock synced to workspace tabs */}
      <nav
        aria-label="Navigasi tab ruang kerja"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 md:hidden pointer-events-none"
        style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
      >
        <div className="pointer-events-auto flex w-full max-w-[380px] items-center justify-between rounded-full bg-[#F8F7F4]/92 backdrop-blur-xl border border-black/10 px-2 py-1.5 shadow-lg text-[#181818]">
          {[tabMeta[0], tabMeta[2]].map(({ id, short, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-pressed={isActive}
                className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors ${
                  isActive
                    ? "text-[#14453D] font-bold"
                    : "text-[#6B6B6B] hover:text-[#181818]"
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span>{short}</span>
              </button>
            );
          })}

          <button
            type="button"
            aria-label="Tambah agenda baru"
            onClick={() => {
              setActiveTab("itinerary");
              setQuickAddSignal((n) => n + 1);
            }}
            className="mx-1 inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full bg-[#14453D] text-white shadow-sm hover:bg-[#0E332D] active:scale-95 transition-transform"
          >
            <PlusGlyph className="w-5 h-5" />
          </button>

          {[tabMeta[1], tabMeta[3]].map(({ id, short, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-pressed={isActive}
                className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium transition-colors ${
                  isActive
                    ? "text-[#14453D] font-bold"
                    : "text-[#6B6B6B] hover:text-[#181818]"
                }`}
              >
                <Icon className="w-[18px] h-[18px]" />
                <span>{short}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <UpgradeModal
        reason={upgradeReason}
        onClose={() => setUpgradeReason(null)}
      />
    </div>
  );
}
