"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addTripMemberAction,
  batchCreateExpensesAction,
  createExpenseAction,
  deleteExpenseAction,
  deleteTripItemAction,
  removeTripMemberAction,
  reorderTripItemsAction,
  replaceTripItemsAction,
  syncChecklistAction,
  updateTripMetaAction,
  upsertTripItemAction,
} from "@/app/actions/trip-actions";
import { findOriginHubByCodeOrName } from "@/lib/data/origin-hubs";
import {
  generateSmartTrip,
  type TripVibe,
} from "@/lib/itinerary-generator";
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
  TripOrigin,
  TripStorageCapabilities,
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
import type { WorkspaceTab } from "./TripWorkspace";
import { UpgradeModal, type UpgradeReason } from "./UpgradeModal";

interface CloudTripClientProps {
  initialDraft: TripDraft;
  tier: "trial" | "trip_pass" | "jelajah_pass";
  maxMembers: number;
}

function detectInitialMode(draft: TripDraft): TransportMode {
  const firstTransport = draft.items.find(
    (item) => item.category === "transport" && item.transport?.mode
  );
  if (firstTransport?.transport?.mode) return firstTransport.transport.mode;
  const origin = draft.origin ?? findOriginHubByCodeOrName("31.71")!;
  const { originLike: dest } = destinationToTripOrigin(
    draft.templateSlug || draft.destination
  );
  return evaluateTransportOptions({
    origin,
    destination: dest,
    pax: draft.members.length,
  }).recommendedMode;
}

export function CloudTripClient({
  initialDraft,
  tier,
  maxMembers,
}: CloudTripClientProps) {
  const [trip, setTrip] = useState<TripDraft>(initialDraft);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("itinerary");
  const [quickAddSignal, setQuickAddSignal] = useState(0);
  const [syncStatus, setSyncStatus] = useState("Tersinkron ke cloud");
  const [refreshing, setRefreshing] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<UpgradeReason | null>(null);
  const [addingMember, setAddingMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tripVibe, setTripVibe] = useState<TripVibe>("rekomendasi");
  const [selectedTransportMode, setSelectedTransportMode] =
    useState<TransportMode>(() => detectInitialMode(initialDraft));

  const capabilities: TripStorageCapabilities = useMemo(
    () => ({
      mode: "server",
      maxMembers,
      canUploadReceipt: tier !== "trial",
      canExportCleanPdf: tier !== "trial",
      canCollaborateCloud: true,
    }),
    [maxMembers, tier]
  );

  const resolvedDest = useMemo(
    () => destinationToTripOrigin(trip.templateSlug || trip.destination),
    [trip.templateSlug, trip.destination]
  );

  const effectiveOrigin = useMemo<TripOrigin>(() => {
    if (trip.origin) return trip.origin;
    const isJkt =
      resolvedDest.originLike.code === "31.71" ||
      trip.destination.toLowerCase().includes("jakarta");
    return isJkt
      ? findOriginHubByCodeOrName("32.73")!
      : findOriginHubByCodeOrName("31.71")!;
  }, [trip.origin, trip.destination, resolvedDest]);

  const refreshFromServer = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(`/api/trips/${trip.id}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { draft?: TripDraft };
      if (data.draft) {
        setTrip(data.draft);
        setSyncStatus("Diperbarui dari cloud");
      }
    } catch {
      // Keep local view intact if transient network error occurs.
    } finally {
      setRefreshing(false);
    }
  }, [trip.id]);

  // Keep collaborative trips fresh when returning to the browser tab.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshFromServer();
      }
    };
    window.addEventListener("focus", refreshFromServer);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshFromServer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refreshFromServer]);

  const persistReplaceItems = async (
    nextItems: TripItem[],
    nextDaysCount?: number
  ) => {
    await replaceTripItemsAction({
      tripId: trip.id,
      daysCount: nextDaysCount,
      items: nextItems.map((i) => ({
        dayNumber: i.dayNumber,
        sortOrder: i.sortOrder,
        title: i.title,
        category: i.category,
        startUtcIso: i.startUtcIso,
        endUtcIso: i.endUtcIso,
        timezone: i.timezone,
        locationLabel: i.locationLabel,
        lat: i.lat,
        lng: i.lng,
        estimateIdr: i.estimateIdr,
        notes: i.notes,
        transport: i.transport,
      })),
    });
  };

  const handleUpdateItems = async (nextItems: TripItem[]) => {
    const prevItems = trip.items;
    setTrip((prev) => ({ ...prev, items: nextItems }));
    setSyncStatus("Menyimpan...");
    setErrorMsg(null);

    try {
      if (nextItems.length === prevItems.length) {
        const prevMap = new Map(prevItems.map((i) => [i.id, i]));
        const changedItems = nextItems.filter((item) => {
          const old = prevMap.get(item.id);
          return (
            !old ||
            old.title !== item.title ||
            old.startUtcIso !== item.startUtcIso ||
            old.endUtcIso !== item.endUtcIso ||
            old.notes !== item.notes ||
            old.category !== item.category ||
            old.estimateIdr !== item.estimateIdr ||
            old.locationLabel !== item.locationLabel
          );
        });

        if (changedItems.length === 0) {
          const uuidUpdates = nextItems
            .filter((i) => /^[0-9a-f-]{36}$/i.test(i.id))
            .map((i) => ({
              id: i.id,
              dayNumber: i.dayNumber,
              sortOrder: i.sortOrder,
            }));
          if (uuidUpdates.length > 0) {
            await reorderTripItemsAction({
              tripId: trip.id,
              updates: uuidUpdates,
            });
          }
          setSyncStatus("Tersinkron ke cloud");
          return;
        }

        if (changedItems.length === 1) {
          const changed = changedItems[0];
          await upsertTripItemAction({
            tripId: trip.id,
            itemId: /^[0-9a-f-]{36}$/i.test(changed.id)
              ? changed.id
              : undefined,
            dayNumber: changed.dayNumber,
            sortOrder: changed.sortOrder,
            title: changed.title,
            category: changed.category,
            startUtcIso: changed.startUtcIso,
            endUtcIso: changed.endUtcIso,
            timezone: changed.timezone,
            locationLabel: changed.locationLabel,
            lat: changed.lat,
            lng: changed.lng,
            estimateIdr: changed.estimateIdr,
            notes: changed.notes,
            transport: changed.transport,
          });
        } else {
          await persistReplaceItems(nextItems);
        }
      } else if (nextItems.length < prevItems.length) {
        const nextIds = new Set(nextItems.map((i) => i.id));
        const removed = prevItems.find((i) => !nextIds.has(i.id));
        if (removed && /^[0-9a-f-]{36}$/i.test(removed.id)) {
          await deleteTripItemAction({ tripId: trip.id, itemId: removed.id });
        }
      } else {
        const prevIds = new Set(prevItems.map((i) => i.id));
        const added = nextItems.find((i) => !prevIds.has(i.id));
        if (added) {
          await upsertTripItemAction({
            tripId: trip.id,
            dayNumber: added.dayNumber,
            sortOrder: added.sortOrder,
            title: added.title,
            category: added.category,
            startUtcIso: added.startUtcIso,
            endUtcIso: added.endUtcIso,
            timezone: added.timezone,
            locationLabel: added.locationLabel,
            lat: added.lat,
            lng: added.lng,
            estimateIdr: added.estimateIdr,
            notes: added.notes,
            transport: added.transport,
          });
        }
      }
      await refreshFromServer();
    } catch (err) {
      setTrip((prev) => ({ ...prev, items: prevItems }));
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan perubahan jadwal."
      );
      setSyncStatus("Gagal menyinkronkan");
    }
  };

  const handleRegenerateCloud = async (overrides?: {
    origin?: TripOrigin;
    destination?: string | TripOrigin;
    destinationSlug?: string;
    days?: number;
    vibe?: TripVibe;
  }) => {
    const prevTrip = trip;
    const nextOrigin = overrides?.origin ?? effectiveOrigin;
    const nextDestArg =
      overrides?.destination ?? trip.templateSlug ?? trip.destination;
    const nextDays = overrides?.days ?? trip.daysCount;
    const nextVibe = overrides?.vibe ?? tripVibe;

    setRegenerating(true);
    setErrorMsg(null);
    setSyncStatus("Menyusun & menyimpan ke cloud...");

    try {
      const smart = generateSmartTrip({
        origin: nextOrigin,
        destination: nextDestArg,
        days: nextDays,
        pax: trip.members.length,
        stayStyle: trip.stayStyle,
        tripVibe: nextVibe,
        startDate: trip.startDate,
        season: trip.season,
      });

      setSelectedTransportMode(smart.transportMode);
      const destName = smart.curatedDestination?.name ?? smart.destination.name;
      const nextTitle =
        overrides?.destination !== undefined
          ? `Liburan ${destName}`
          : trip.title;

      setTrip((prev) => ({
        ...prev,
        title: nextTitle,
        destination: destName,
        templateSlug:
          smart.curatedDestination?.slug ?? overrides?.destinationSlug,
        origin: nextOrigin,
        daysCount: smart.days,
        timezone: smart.destination.timezone,
        costTier: smart.curatedDestination?.cost_tier ?? prev.costTier,
        fuelRegion: nextOrigin.fuel_region_key,
        items: smart.items,
      }));

      await updateTripMetaAction({
        tripId: trip.id,
        title: nextTitle,
        destination: destName,
        timezone: smart.destination.timezone,
        daysCount: smart.days,
        costTier: smart.curatedDestination?.cost_tier ?? trip.costTier,
        fuelRegion: nextOrigin.fuel_region_key,
        origin: nextOrigin,
      });
      await persistReplaceItems(smart.items, smart.days);
      await refreshFromServer();
    } catch (err) {
      setTrip(prevTrip);
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyusun ulang jadwal."
      );
      setSyncStatus("Gagal menyinkronkan");
    } finally {
      setRegenerating(false);
    }
  };

  const handleSelectTransportMode = async (
    mode: TransportMode,
    option: TransportOptionComparison
  ) => {
    setSelectedTransportMode(mode);
    const updatedItems = applyTransportModeToItems({
      items: trip.items,
      origin: effectiveOrigin,
      destination: resolvedDest.originLike,
      startDate: trip.startDate,
      daysCount: trip.daysCount,
      mode,
      option,
    });
    const prevItems = trip.items;
    setTrip((prev) => ({ ...prev, items: updatedItems }));
    setSyncStatus("Menyimpan moda transport...");
    try {
      await persistReplaceItems(updatedItems);
      await refreshFromServer();
    } catch (err) {
      setTrip((prev) => ({ ...prev, items: prevItems }));
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mengubah moda transport."
      );
    }
  };

  const handleCopyBudgetToSplitBill = async (expenses: TripExpense[]) => {
    const validMembers = trip.members.filter((m) =>
      /^[0-9a-f-]{36}$/i.test(m.id)
    );
    if (validMembers.length === 0) return;

    const payerId = validMembers[0].id;
    const participantIds = validMembers.map((m) => m.id);
    setSyncStatus("Menyalin 6 pos ke Split Bill...");
    try {
      await batchCreateExpensesAction({
        tripId: trip.id,
        expenses: expenses.map((e) => ({
          title: e.title,
          category: e.category,
          payerMemberId: payerId,
          amountIdr: e.amountIdr,
          participantIds,
          isEstimateLocked: true,
        })),
      });
      await refreshFromServer();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyalin estimasi ke Split Bill."
      );
    }
  };

  const handleUpdateDaysCount = async (daysCount: number) => {
    await handleRegenerateCloud({ days: Math.max(1, Math.min(7, daysCount)) });
  };

  const handleUpdateTrip = async (updater: (prev: TripDraft) => TripDraft) => {
    const prevTrip = trip;
    const nextTrip = updater(trip);
    setTrip(nextTrip);
    setErrorMsg(null);
    setSyncStatus("Menyimpan...");

    try {
      if (
        nextTrip.stayStyle !== prevTrip.stayStyle ||
        nextTrip.season !== prevTrip.season ||
        nextTrip.costTier !== prevTrip.costTier ||
        nextTrip.fuelRegion !== prevTrip.fuelRegion ||
        nextTrip.title !== prevTrip.title ||
        nextTrip.origin?.code !== prevTrip.origin?.code ||
        nextTrip.origin?.name !== prevTrip.origin?.name
      ) {
        await updateTripMetaAction({
          tripId: trip.id,
          title: nextTrip.title,
          stayStyle: nextTrip.stayStyle,
          season: nextTrip.season,
          costTier: nextTrip.costTier,
          fuelRegion: nextTrip.fuelRegion,
          origin: nextTrip.origin,
        });
      }

      if (nextTrip.expenses.length > prevTrip.expenses.length) {
        const prevIds = new Set(prevTrip.expenses.map((e) => e.id));
        const added = nextTrip.expenses.find((e) => !prevIds.has(e.id));
        if (added) {
          await createExpenseAction({
            tripId: trip.id,
            title: added.title,
            category: added.category,
            payerMemberId: added.payerId,
            amountIdr: added.amountIdr,
            splitMode: added.splitMode,
            participantIds: added.participantIds,
            splits: added.splits,
            isEstimateLocked: added.isEstimateLocked,
          });
          await refreshFromServer();
          return;
        }
      } else if (nextTrip.expenses.length < prevTrip.expenses.length) {
        const nextIds = new Set(nextTrip.expenses.map((e) => e.id));
        const removed = prevTrip.expenses.find((e) => !nextIds.has(e.id));
        if (removed && /^[0-9a-f-]{36}$/i.test(removed.id)) {
          await deleteExpenseAction({ tripId: trip.id, expenseId: removed.id });
        }
      }

      setSyncStatus("Tersinkron ke cloud");
    } catch (err) {
      setTrip(prevTrip);
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menyimpan perubahan."
      );
      setSyncStatus("Gagal menyinkronkan");
    }
  };

  const handleConfirmAddMember = async (
    event: React.FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    const name = newMemberName.trim();
    if (!name) return;
    setErrorMsg(null);
    try {
      await addTripMemberAction({ tripId: trip.id, displayName: name });
      setAddingMember(false);
      setNewMemberName("");
      await refreshFromServer();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menambah anggota."
      );
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setErrorMsg(null);
    try {
      await removeTripMemberAction({ tripId: trip.id, memberId });
      await refreshFromServer();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menghapus anggota."
      );
    }
  };

  const tabMeta = [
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
  ];

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <header className="sticky top-0 z-40 bg-[#F8F7F4]/92 backdrop-blur-xl border-b border-[#E6E2DA]">
        <div className="w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 font-bold tracking-tight text-[15px] text-[#181818] shrink-0"
            >
              <BrandRouteIcon className="w-5 h-5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <span
              aria-hidden="true"
              className="h-4 w-px bg-[#E6E2DA] shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[14px] font-bold truncate">{trip.title}</p>
              <p className="text-[11px] text-[#6B6B6B] tabular-nums truncate">
                {trip.daysCount}H{Math.max(0, trip.daysCount - 1)}M ·{" "}
                {getShortTimezone(trip.timezone)} · {syncStatus}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {trip.shareSlug && (
              <Link
                href={`/s/${trip.shareSlug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex min-h-[38px] items-center justify-center rounded-full border border-[#E6E2DA] bg-white px-3.5 text-[12px] font-semibold text-[#181818] hover:border-[#181818]/35"
              >
                Bagikan
              </Link>
            )}
            <Link
              href={`/trip/${trip.id}/print`}
              className="hidden sm:inline-flex min-h-[38px] items-center justify-center rounded-full border border-[#E6E2DA] bg-white px-3.5 text-[12px] font-semibold text-[#181818] hover:border-[#181818]/35"
            >
              PDF A4
            </Link>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void refreshFromServer()}
              className="inline-flex min-h-[38px] items-center justify-center rounded-full border border-[#E6E2DA] bg-white px-4 text-[13px] font-semibold text-[#181818] hover:border-[#181818]/35 disabled:opacity-60"
            >
              {refreshing ? "Menyegarkan..." : "Refresh"}
            </button>
          </div>
        </div>
      </header>

      <main
        id="konten-utama"
        className="w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-32 md:pb-16 space-y-5"
      >
        {errorMsg && (
          <div className="rounded-xl border border-[#B14D31]/30 bg-white px-4 py-3 text-[13px] font-medium text-[#B14D31]">
            {errorMsg}
          </div>
        )}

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
              {trip.daysCount}H{Math.max(0, trip.daysCount - 1)}M · {trip.members.length}/{maxMembers} org
            </span>
          </div>
        </DestinationCoverImage>

        <SmartTripControlsBar
          trip={trip}
          destinationHub={resolvedDest.originLike}
          tripVibe={tripVibe}
          enableRemoteSearch={true}
          canEditTitle={false}
          isRegenerating={regenerating}
          subtitleText={`Paket ${tier.replace("_", " ")} · ${trip.members.length}/${maxMembers} anggota · Tersimpan di cloud`}
          onChangeOrigin={(nextOrigin) => {
            if (!nextOrigin) {
              void handleUpdateTrip((prev) => ({ ...prev, origin: null }));
              return;
            }
            void handleUpdateTrip((prev) => ({
              ...prev,
              origin: nextOrigin,
              fuelRegion: nextOrigin.fuel_region_key,
            }));
          }}
          onChangeDestination={(picked: PickerHub) => {
            void handleRegenerateCloud({
              destination: picked.curatedSlug ?? picked,
              destinationSlug: picked.curatedSlug,
            });
          }}
          onSwapRoute={() => {
            if (!trip.origin) return;
            void handleRegenerateCloud({
              origin: resolvedDest.originLike,
              destination: trip.origin,
            });
          }}
          onChangeDays={(days) => void handleUpdateDaysCount(days)}
          onChangeVibe={(nextVibe) => {
            setTripVibe(nextVibe);
            void handleRegenerateCloud({ vibe: nextVibe });
          }}
          onRegenerateTrip={() => void handleRegenerateCloud()}
          onOpenAddMember={() => {
            if (trip.members.length >= maxMembers) {
              setUpgradeReason("member-limit");
            } else {
              setAddingMember(true);
            }
          }}
          onRemoveMember={(memberId) => void handleRemoveMember(memberId)}
        />

        {addingMember && (
          <form
            onSubmit={handleConfirmAddMember}
            className="rounded-xl bg-white border border-[#14453D]/40 p-3 flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              autoFocus
              value={newMemberName}
              onChange={(event) => setNewMemberName(event.target.value)}
              placeholder="Nama teman"
              className="min-h-[40px] flex-1 min-w-[180px] rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
            />
            <button
              type="submit"
              className="min-h-[40px] rounded-full bg-[#14453D] px-4 text-[13px] font-semibold text-white"
            >
              Simpan
            </button>
            <button
              type="button"
              onClick={() => setAddingMember(false)}
              className="min-h-[40px] rounded-full border border-[#E6E2DA] px-4 text-[13px]"
            >
              Batal
            </button>
          </form>
        )}

        <TripBudgetSummaryCard
          trip={trip}
          selectedTransportMode={selectedTransportMode}
          onSelectTransportMode={(mode, opt) =>
            void handleSelectTransportMode(mode, opt)
          }
          onChangeStayStyle={(stayStyle: StayStyle) =>
            void handleUpdateTrip((prev) => ({ ...prev, stayStyle }))
          }
          onCopyToSplitBill={(expenses) =>
            void handleCopyBudgetToSplitBill(expenses)
          }
          onJumpToSplitBill={() => setActiveTab("budget")}
        />

        <div
          role="tablist"
          aria-label="Bagian ruang kerja"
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
                className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-[14px] font-semibold ${
                  isActive
                    ? "bg-[#181818] text-white"
                    : "text-[#6B6B6B] hover:bg-[#E6E2DA]/50 hover:text-[#181818]"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <div role="tabpanel" className="min-w-0 max-w-full">
          {activeTab === "itinerary" && (
            <ItineraryTab
              trip={trip}
              onUpdateItems={(items) => void handleUpdateItems(items)}
              onUpdateDaysCount={(days) => void handleUpdateDaysCount(days)}
              quickAddSignal={quickAddSignal}
            />
          )}

          {activeTab === "budget" && (
            <BudgetTab
              trip={trip}
              capabilities={capabilities}
              onUpdateTrip={(fn) => void handleUpdateTrip(fn)}
              onTriggerUpgrade={setUpgradeReason}
            />
          )}

          {activeTab === "map" && <MapTab trip={trip} />}

          {activeTab === "checklist" && (
            <ChecklistTab
              trip={trip}
              onUpdate={(checklist) => {
                setTrip((prev) => ({ ...prev, checklist }));
                void syncChecklistAction({
                  tripId: trip.id,
                  items: checklist.map((c) => ({
                    title: c.title,
                    category: c.category,
                    assigneeId:
                      c.assigneeId && /^[0-9a-f-]{36}$/i.test(c.assigneeId)
                        ? c.assigneeId
                        : undefined,
                    done: c.done,
                  })),
                });
              }}
            />
          )}
        </div>
      </main>

      <nav
        aria-label="Navigasi tab ruang kerja"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 md:hidden pointer-events-none"
        style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
      >
        <div className="pointer-events-auto flex w-full max-w-[380px] items-center justify-between rounded-full bg-[#F8F7F4]/92 backdrop-blur-xl border border-black/10 px-2 py-1.5 shadow-lg">
          {[tabMeta[0], tabMeta[2]].map(({ id, short, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
                activeTab === id ? "text-[#14453D] font-bold" : "text-[#6B6B6B]"
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{short}</span>
            </button>
          ))}
          <button
            type="button"
            aria-label="Tambah agenda baru"
            onClick={() => {
              setActiveTab("itinerary");
              setQuickAddSignal((n) => n + 1);
            }}
            className="mx-1 inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full bg-[#14453D] text-white"
          >
            <PlusGlyph className="w-5 h-5" />
          </button>
          {[tabMeta[1], tabMeta[3]].map(({ id, short, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
                activeTab === id ? "text-[#14453D] font-bold" : "text-[#6B6B6B]"
              }`}
            >
              <Icon className="w-[18px] h-[18px]" />
              <span>{short}</span>
            </button>
          ))}
        </div>
      </nav>

      <UpgradeModal
        reason={upgradeReason}
        onClose={() => setUpgradeReason(null)}
      />
    </div>
  );
}
