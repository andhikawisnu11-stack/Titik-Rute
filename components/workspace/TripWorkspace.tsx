"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createDraftFromParams } from "@/lib/data/demo-seed";
import { loadSavedOrigin } from "@/lib/storage/origin-preference";
import { getShortTimezone } from "@/lib/timezone";
import type {
  TripDraft,
  TripItem,
  TripMember,
  TripOrigin,
  TripStorageAdapter,
} from "@/lib/types/trip";
import { OriginSelector } from "../OriginSelector";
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
  date?: string;
}

interface TripWorkspaceProps {
  adapter: TripStorageAdapter;
  initialQuery?: DemoQuerySeed;
}

export function TripWorkspace({ adapter, initialQuery }: TripWorkspaceProps) {
  const [trip, setTrip] = useState<TripDraft | null>(null);
  const [previousDraft, setPreviousDraft] = useState<TripDraft | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("itinerary");
  const [upgradeReason, setUpgradeReason] = useState<UpgradeReason | null>(null);
  const [quickAddSignal, setQuickAddSignal] = useState(0);
  const [addingMember, setAddingMember] = useState(false);
  const [newMemberName, setNewMemberName] = useState("");
  const [savedNotice, setSavedNotice] = useState<string>("Tersimpan otomatis di browser");

  const hasExplicitQuery = Boolean(
    initialQuery?.templateSlug ||
      initialQuery?.to ||
      initialQuery?.days ||
      initialQuery?.pax ||
      initialQuery?.stay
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
        });
        if (existing && existing.destination !== fromQuery.destination) {
          setPreviousDraft(existing);
        }
        setTrip(fromQuery);
        adapter.save(fromQuery);
        return;
      }

      if (existing) {
        setTrip(existing.origin ? existing : { ...existing, origin: savedOrigin });
        return;
      }

      const fallback = createDraftFromParams({
        templateSlug: "labuan-bajo-4h3m",
        origin: savedOrigin,
      });
      setTrip(fallback);
      adapter.save(fallback);
    });

    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateTrip = (updater: (prev: TripDraft) => TripDraft) => {
    setTrip((prev) => {
      if (!prev) return prev;
      const next: TripDraft = {
        ...updater(prev),
        updatedAtIso: new Date().toISOString(),
      };
      adapter.save(next);
      setSavedNotice("Draft disimpan ke browser");
      return next;
    });
  };

  const handleUpdateItems = (items: TripItem[]) => {
    updateTrip((prev) => ({ ...prev, items }));
  };

  const handleUpdateDaysCount = (daysCount: number) => {
    updateTrip((prev) => ({ ...prev, daysCount }));
  };

  const handleOriginChange = (nextOrigin: TripOrigin | null) => {
    updateTrip((prev) => {
      const items = prev.items.map((item, idx) => {
        if (idx === 0 && item.category === "transport" && item.transport) {
          return {
            ...item,
            title: nextOrigin
              ? `Perjalanan ${nextOrigin.name} ke ${prev.destination}`
              : `Perjalanan menuju ${prev.destination}`,
            transport: {
              ...item.transport,
              originLabel: nextOrigin
                ? `${nextOrigin.name}${nextOrigin.nearest_airport_iata ? ` (${nextOrigin.nearest_airport_iata})` : ""}`
                : "Pilih kota asal",
              originTimezone: nextOrigin?.timezone ?? item.transport.originTimezone,
              originLat:
                nextOrigin && nextOrigin.lat !== 0 ? nextOrigin.lat : undefined,
              originLng:
                nextOrigin && nextOrigin.lng !== 0 ? nextOrigin.lng : undefined,
            },
          };
        }
        return item;
      });
      return {
        ...prev,
        origin: nextOrigin,
        fuelRegion: nextOrigin?.fuel_region_key ?? prev.fuelRegion,
        items,
      };
    });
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
    adapter.save(previousDraft);
    setPreviousDraft(null);
    setSavedNotice("Draft sebelumnya dipulihkan");
  };

  const handleResetDemo = () => {
    adapter.clear();
    const fresh = createDraftFromParams({ templateSlug: "labuan-bajo-4h3m" });
    setTrip(fresh);
    adapter.save(fresh);
    setPreviousDraft(null);
    setSavedNotice("Draft direset ke contoh awal");
  };

  const tabMeta = useMemo(
    () => [
      { id: "itinerary" as const, label: "Itinerary", short: "Jadwal", Icon: ScheduleGlyph },
      { id: "budget" as const, label: "Estimasi & Budget", short: "Budget", Icon: SplitBillGlyph },
      { id: "map" as const, label: "Peta", short: "Peta", Icon: MapRouteGlyph },
      { id: "checklist" as const, label: "Ceklis", short: "Ceklis", Icon: ChecklistGlyph },
    ],
    []
  );

  if (!trip) {
    return (
      <div className="min-h-screen bg-[#F8F7F4] px-4 py-10 max-w-[1160px] mx-auto">
        <div className="h-10 w-48 rounded-full bg-[#E6E2DA] animate-pulse" />
        <div className="mt-6 h-24 w-full rounded-2xl bg-[#E6E2DA]/70 animate-pulse" />
        <div className="mt-6 h-64 w-full rounded-2xl bg-[#E6E2DA]/60 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      {/* Workspace top bar */}
      <header className="sticky top-0 z-40 bg-[#F8F7F4]/92 backdrop-blur-xl border-b border-[#E6E2DA]">
        <div className="w-full max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-bold tracking-tight text-[15px] text-[#181818] shrink-0"
              aria-label="Kembali ke beranda TitikRute"
            >
              <BrandRouteIcon className="w-5 h-5" />
              <span className="hidden sm:inline">TitikRute</span>
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-[#E6E2DA] shrink-0" />
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[#181818] truncate">
                {trip.title}
              </p>
              <p className="text-[11px] text-[#6B6B6B] tabular-nums truncate">
                {trip.daysCount}H{Math.max(1, trip.daysCount - 1)}M ·{" "}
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
        className="w-full max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-28 md:pb-16 space-y-6"
      >
        {previousDraft && (
          <div className="rounded-xl bg-[#FFFFFF] border border-[#E6E2DA] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
            <span className="text-[#6B6B6B]">
              Kamu membuka rute baru. Draft sebelumnya ({previousDraft.title}) masih bisa dipulihkan.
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

        {/* Trip title & member bar */}
        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex-1 min-w-0">
              <label htmlFor="workspace-trip-title" className="sr-only">
                Nama perjalanan
              </label>
              <input
                id="workspace-trip-title"
                type="text"
                value={trip.title}
                onChange={(event) =>
                  updateTrip((prev) => ({ ...prev, title: event.target.value }))
                }
                className="w-full bg-transparent text-[22px] sm:text-[26px] font-extrabold tracking-[-0.025em] text-[#181818] rounded px-1 -ml-1"
              />
              <p className="mt-1 text-[13px] text-[#6B6B6B]">
                {adapter.capabilities.mode === "local"
                  ? `Mode coba lokal (maks. ${adapter.capabilities.maxMembers} anggota · tersimpan di browser ini).`
                  : "Tersimpan di cloud."}
              </p>
            </div>

            <div className="w-full lg:w-[270px] shrink-0">
              <OriginSelector
                id="workspace-origin"
                mode="origin"
                label="Berangkat dari"
                value={trip.origin ?? null}
                onChange={handleOriginChange}
                enableRemoteSearch={adapter.capabilities.mode === "server"}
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
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#F8F7F4] border border-[#E6E2DA] pl-3 pr-2 text-[13px] font-medium text-[#181818]"
              >
                <span>{member.name}</span>
                {trip.members.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(member.id)}
                    aria-label={`Hapus anggota ${member.name}`}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#6B6B6B] hover:bg-[#E6E2DA] hover:text-[#181818]"
                  >
                    <CloseGlyph className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}

            <button
              type="button"
              onClick={handleOpenAddMember}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-full border border-dashed border-[#14453D] px-3.5 text-[13px] font-semibold text-[#14453D] hover:bg-[#14453D]/10 transition-colors"
            >
              <PlusGlyph className="w-3.5 h-3.5" />
              <span>Anggota</span>
            </button>
          </div>
        </section>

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
        <div role="tabpanel">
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
              onUpdate={(checklist) => updateTrip((prev) => ({ ...prev, checklist }))}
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
