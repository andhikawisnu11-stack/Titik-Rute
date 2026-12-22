"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  addTripMemberAction,
  createExpenseAction,
  deleteExpenseAction,
  deleteTripItemAction,
  removeTripMemberAction,
  reorderTripItemsAction,
  syncChecklistAction,
  updateTripMetaAction,
  upsertTripItemAction,
} from "@/app/actions/trip-actions";
import type {
  TripDraft,
  TripItem,
  TripOrigin,
  TripStorageCapabilities,
} from "@/lib/types/trip";
import { OriginSelector } from "../OriginSelector";
import { getShortTimezone } from "@/lib/timezone";
import {
  BrandRouteIcon,
  ChecklistGlyph,
  CloseGlyph,
  MapRouteGlyph,
  PlusGlyph,
  ScheduleGlyph,
  SplitBillGlyph,
} from "../Icons";
import { BudgetTab } from "./BudgetTab";
import { ChecklistTab } from "./ChecklistTab";
import { ItineraryTab } from "./ItineraryTab";
import { MapTab } from "./MapTab";
import { UpgradeModal, type UpgradeReason } from "./UpgradeModal";
import type { WorkspaceTab } from "./TripWorkspace";

interface CloudTripClientProps {
  initialDraft: TripDraft;
  tier: "trial" | "trip_pass" | "jelajah_pass";
  maxMembers: number;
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
  const [upgradeReason, setUpgradeReason] = useState<UpgradeReason | null>(null);
  const [addingMember, setAddingMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const handleUpdateItems = async (nextItems: TripItem[]) => {
    const prevItems = trip.items;
    setTrip((prev) => ({ ...prev, items: nextItems }));
    setSyncStatus("Menyimpan...");
    setErrorMsg(null);

    try {
      // Detect pure reorder/move vs add/edit/delete
      if (nextItems.length === prevItems.length) {
        const prevMap = new Map(prevItems.map((i) => [i.id, i]));
        const changedContent = nextItems.find((item) => {
          const old = prevMap.get(item.id);
          return (
            !old ||
            old.title !== item.title ||
            old.startUtcIso !== item.startUtcIso ||
            old.endUtcIso !== item.endUtcIso ||
            old.notes !== item.notes ||
            old.category !== item.category ||
            old.estimateIdr !== item.estimateIdr
          );
        });

        if (!changedContent) {
          const uuidUpdates = nextItems
            .filter((i) => /^[0-9a-f-]{36}$/i.test(i.id))
            .map((i) => ({
              id: i.id,
              dayNumber: i.dayNumber,
              sortOrder: i.sortOrder,
            }));
          if (uuidUpdates.length > 0) {
            await reorderTripItemsAction({ tripId: trip.id, updates: uuidUpdates });
          }
          setSyncStatus("Tersinkron ke cloud");
          return;
        }

        await upsertTripItemAction({
          tripId: trip.id,
          itemId: /^[0-9a-f-]{36}$/i.test(changedContent.id)
            ? changedContent.id
            : undefined,
          dayNumber: changedContent.dayNumber,
          sortOrder: changedContent.sortOrder,
          title: changedContent.title,
          category: changedContent.category,
          startUtcIso: changedContent.startUtcIso,
          endUtcIso: changedContent.endUtcIso,
          timezone: changedContent.timezone,
          locationLabel: changedContent.locationLabel,
          estimateIdr: changedContent.estimateIdr,
          notes: changedContent.notes,
          transport: changedContent.transport,
        });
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

  const handleUpdateDaysCount = async (daysCount: number) => {
    setTrip((prev) => ({ ...prev, daysCount }));
    try {
      await updateTripMetaAction({ tripId: trip.id, daysCount });
      setSyncStatus("Tersinkron ke cloud");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal mengubah jumlah hari.");
    }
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

  const handleConfirmAddMember = async (event: React.FormEvent<HTMLFormElement>) => {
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
      setErrorMsg(err instanceof Error ? err.message : "Gagal menambah anggota.");
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setErrorMsg(null);
    try {
      await removeTripMemberAction({ tripId: trip.id, memberId });
      await refreshFromServer();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal menghapus anggota.");
    }
  };

  const tabMeta = [
    { id: "itinerary" as const, label: "Itinerary", short: "Jadwal", Icon: ScheduleGlyph },
    { id: "budget" as const, label: "Estimasi & Budget", short: "Budget", Icon: SplitBillGlyph },
    { id: "map" as const, label: "Peta", short: "Peta", Icon: MapRouteGlyph },
    { id: "checklist" as const, label: "Ceklis", short: "Ceklis", Icon: ChecklistGlyph },
  ];

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <header className="sticky top-0 z-40 bg-[#F8F7F4]/92 backdrop-blur-xl border-b border-[#E6E2DA]">
        <div className="w-full max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 font-bold tracking-tight text-[15px] text-[#181818] shrink-0"
            >
              <BrandRouteIcon className="w-5 h-5" />
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-[#E6E2DA] shrink-0" />
            <div className="min-w-0">
              <p className="text-[14px] font-bold truncate">{trip.title}</p>
              <p className="text-[11px] text-[#6B6B6B] tabular-nums truncate">
                {trip.daysCount}H{Math.max(1, trip.daysCount - 1)}M ·{" "}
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
        className="w-full max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-16 space-y-6"
      >
        {errorMsg && (
          <div className="rounded-xl border border-[#B14D31]/30 bg-white px-4 py-3 text-[13px] font-medium text-[#B14D31]">
            {errorMsg}
          </div>
        )}

        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h1 className="text-[24px] sm:text-[28px] font-extrabold tracking-[-0.025em]">
                {trip.title}
              </h1>
              <p className="mt-1 text-[13px] text-[#6B6B6B] tabular-nums">
                Paket {tier.replace("_", " ")} · {trip.members.length}/{maxMembers} anggota
              </p>
            </div>
            <div className="w-full lg:w-[270px] shrink-0">
              <OriginSelector
                id="cloud-origin"
                mode="origin"
                label="Berangkat dari"
                value={trip.origin ?? null}
                onChange={(nextOrigin: TripOrigin | null) =>
                  void handleUpdateTrip((prev) => ({
                    ...prev,
                    origin: nextOrigin,
                    fuelRegion: nextOrigin?.fuel_region_key ?? prev.fuelRegion,
                  }))
                }
                enableRemoteSearch={true}
                showSubBadge
                align="right"
                placeholder="Pilih kota asal..."
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#E6E2DA] flex flex-wrap items-center gap-2">
            {trip.members.map((member) => (
              <span
                key={member.id}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#F8F7F4] border border-[#E6E2DA] pl-3 pr-2 text-[13px] font-medium"
              >
                <span>{member.name}</span>
                {member.role !== "owner" && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveMember(member.id)}
                    aria-label={`Hapus ${member.name}`}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#6B6B6B] hover:bg-[#E6E2DA]"
                  >
                    <CloseGlyph className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}

            <button
              type="button"
              onClick={() => {
                if (trip.members.length >= maxMembers) {
                  setUpgradeReason("member-limit");
                } else {
                  setAddingMember(true);
                }
              }}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-dashed border-[#14453D] px-3.5 text-[13px] font-semibold text-[#14453D]"
            >
              <PlusGlyph className="w-3.5 h-3.5" />
              <span>Anggota</span>
            </button>
          </div>
        </section>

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

        <div role="tabpanel">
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
            className="mx-1 inline-flex h-[48px] w-[48px] items-center justify-center rounded-full bg-[#14453D] text-white"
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
