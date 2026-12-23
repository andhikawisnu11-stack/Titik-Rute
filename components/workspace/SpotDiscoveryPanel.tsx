"use client";

import { useMemo, useState } from "react";
import type {
  BestTimeSlot,
  CuratedDestination,
  CuratedSpot,
} from "@/lib/data/destinations/types";
import { formatRupiah } from "@/lib/split-bill";
import type { TripItem } from "@/lib/types/trip";
import {
  CheckGlyph,
  CloseGlyph,
  CompassRouteGlyph,
  PinGlyph,
  PlusGlyph,
  SearchGlyph,
} from "../Icons";

type SpotFilterKey =
  | "semua"
  | "wisata"
  | "kuliner"
  | "alam"
  | "budaya"
  | "foto"
  | "oleh_oleh";

const CATEGORY_FILTERS: { key: SpotFilterKey; label: string }[] = [
  { key: "semua", label: "Semua" },
  { key: "wisata", label: "Wisata" },
  { key: "kuliner", label: "Kuliner" },
  { key: "alam", label: "Alam" },
  { key: "budaya", label: "Budaya" },
  { key: "foto", label: "Foto" },
  { key: "oleh_oleh", label: "Oleh-oleh" },
];

const BEST_TIME_LABELS: Record<BestTimeSlot, string> = {
  pagi: "Pagi",
  siang: "Siang",
  sore: "Sore",
  malam: "Malam",
};

const SPOT_CAT_LABELS: Record<CuratedSpot["category"], string> = {
  wisata: "Wisata",
  kuliner: "Kuliner",
  alam: "Alam",
  budaya: "Budaya",
  foto: "Spot Foto",
  oleh_oleh: "Oleh-oleh",
};

function formatDurationCompact(minutes: number): string {
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

interface SpotDiscoveryPanelProps {
  destination: CuratedDestination | null;
  destinationName: string;
  daysCount: number;
  items: TripItem[];
  onAddSpotToDay: (spot: CuratedSpot, dayNumber: number) => void;
  /** Render mode: "sidebar" for desktop right panel, "sheet" for mobile drawer. */
  variant?: "sidebar" | "sheet";
  onCloseSheet?: () => void;
}

export function SpotDiscoveryPanel({
  destination,
  destinationName,
  daysCount,
  items,
  onAddSpotToDay,
  variant = "sidebar",
  onCloseSheet,
}: SpotDiscoveryPanelProps) {
  const [catFilter, setCatFilter] = useState<SpotFilterKey>("semua");
  const [clusterFilter, setClusterFilter] = useState<string>("semua");
  const [search, setSearch] = useState("");
  const [targetDay, setTargetDay] = useState<number>(Math.min(2, daysCount));
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  const safeTargetDay = Math.min(Math.max(1, targetDay), daysCount);

  // Track which spots are already in the active itinerary by normalized title
  const scheduledDayBySpotTitle = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.title.trim().toLowerCase(), item.dayNumber);
    }
    return map;
  }, [items]);

  const clusters = useMemo(() => {
    if (!destination) return [];
    return Array.from(new Set(destination.spots.map((s) => s.area_cluster)));
  }, [destination]);

  const categoryCounts = useMemo(() => {
    const counts: Record<SpotFilterKey, number> = {
      semua: destination?.spots.length ?? 0,
      wisata: 0,
      kuliner: 0,
      alam: 0,
      budaya: 0,
      foto: 0,
      oleh_oleh: 0,
    };
    if (!destination) return counts;
    for (const spot of destination.spots) {
      counts[spot.category] += 1;
    }
    return counts;
  }, [destination]);

  const filteredSpots = useMemo(() => {
    if (!destination) return [];
    const q = search.trim().toLowerCase();
    return destination.spots
      .filter((spot) => {
        if (clusterFilter !== "semua" && spot.area_cluster !== clusterFilter) {
          return false;
        }
        if (catFilter !== "semua" && spot.category !== catFilter) {
          return false;
        }
        if (q) {
          const freeTag = spot.ticket_idr === 0 ? "gratis free" : "";
          const hay =
            `${spot.name} ${spot.area_cluster} ${spot.short_desc} ${spot.insider_tip} ${spot.best_time} ${spot.vibe_tags.join(" ")} ${freeTag}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aScheduled = scheduledDayBySpotTitle.has(
          a.name.trim().toLowerCase()
        )
          ? 1
          : 0;
        const bScheduled = scheduledDayBySpotTitle.has(
          b.name.trim().toLowerCase()
        )
          ? 1
          : 0;
        return aScheduled - bScheduled;
      });
  }, [destination, clusterFilter, catFilter, search, scheduledDayBySpotTitle]);

  const handleAdd = (spot: CuratedSpot) => {
    onAddSpotToDay(spot, safeTargetDay);
    setJustAddedId(spot.id);
    window.setTimeout(() => setJustAddedId(null), 1600);
  };

  if (!destination) {
    return (
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 space-y-2">
        <div className="flex items-center gap-2 text-[#14453D]">
          <CompassRouteGlyph className="w-4 h-4" />
          <p className="text-[13px] font-bold">
            Spot Kustom di {destinationName}
          </p>
        </div>
        <p className="text-[13px] text-[#6B6B6B] leading-relaxed">
          Kota ini belum masuk daftar 20 kota kurasi utama, tapi jadwal dasarnya sudah otomatis disusun. Kamu bisa bebas klik <strong>Tambah agenda</strong> di hari mana saja untuk mengisi tempat favoritmu.
        </p>
      </div>
    );
  }

  const unscheduledCount = destination.spots.filter(
    (s) => !scheduledDayBySpotTitle.has(s.name.trim().toLowerCase())
  ).length;

  const content = (
    <div className="flex flex-col h-full">
      {/* Panel Header */}
      <div className="shrink-0 p-4 sm:p-5 border-b border-[#E6E2DA] space-y-3 bg-[#FFFFFF]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#14453D] tabular-nums">
              {destination.spots.length} Spot Pilihan · {unscheduledCount} Belum Masuk Jadwal
            </p>
            <h3 className="mt-0.5 text-[17px] font-bold text-[#181818] tracking-[-0.015em]">
              Rekomendasi Spot di {destination.name}
            </h3>
          </div>
          {variant === "sheet" && onCloseSheet && (
            <button
              type="button"
              onClick={onCloseSheet}
              aria-label="Tutup rekomendasi spot"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F8F7F4] text-[#181818]"
            >
              <CloseGlyph className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Target Day Quick Selector + Search */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <SearchGlyph className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#6B6B6B]" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder='Cari "sunset", "bakso", "gratis"...'
              className="min-h-[38px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] pl-8 pr-3 text-[13px] text-[#181818] placeholder:text-[#6B6B6B]"
            />
          </div>

          <label className="flex items-center gap-1.5 shrink-0 text-[12px] font-semibold text-[#6B6B6B]">
            <span className="hidden sm:inline">Masukkan ke:</span>
            <select
              aria-label="Pilih hari tujuan untuk menambah spot"
              value={safeTargetDay}
              onChange={(event) =>
                setTargetDay(Number.parseInt(event.target.value, 10))
              }
              className="min-h-[38px] rounded-xl border border-[#14453D]/35 bg-[#14453D]/[0.06] px-2.5 text-[12px] font-bold text-[#14453D]"
            >
              {Array.from({ length: daysCount }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  Hari {d}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Category Filter Pills with Counts */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {CATEGORY_FILTERS.map((cat) => {
            const active = catFilter === cat.key;
            const count = categoryCounts[cat.key];
            return (
              <button
                key={cat.key}
                type="button"
                aria-pressed={active}
                onClick={() => setCatFilter(cat.key)}
                className={`inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
                  active
                    ? "border-[#181818] bg-[#181818] text-white"
                    : "border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#181818]/40"
                }`}
              >
                <span>{cat.label}</span>
                <span
                  className={
                    active ? "text-white/75" : "text-[#6B6B6B]"
                  }
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Area Cluster Filter Pills */}
        {clusters.length > 1 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
            <button
              type="button"
              onClick={() => setClusterFilter("semua")}
              className={`min-h-[28px] shrink-0 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                clusterFilter === "semua"
                  ? "bg-[#14453D] text-white"
                  : "bg-[#F8F7F4] text-[#6B6B6B] hover:text-[#181818]"
              }`}
            >
              Semua Kawasan
            </button>
            {clusters.map((cluster) => {
              const active = clusterFilter === cluster;
              return (
                <button
                  key={cluster}
                  type="button"
                  onClick={() => setClusterFilter(cluster)}
                  className={`min-h-[28px] shrink-0 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "bg-[#14453D] text-white"
                      : "bg-[#F8F7F4] text-[#6B6B6B] hover:text-[#181818]"
                  }`}
                >
                  {cluster}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Spot List */}
      <div
        className={
          variant === "sheet"
            ? "flex-1 overflow-y-auto p-4 pb-10 space-y-3 bg-[#F8F7F4]"
            : "max-h-[760px] overflow-y-auto p-4 space-y-3 bg-[#F8F7F4]/60"
        }
      >
        {filteredSpots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E6E2DA] bg-[#FFFFFF] p-6 text-center text-[13px] text-[#6B6B6B]">
            Tidak ada spot yang cocok dengan filter ini.
          </div>
        ) : (
          filteredSpots.map((spot) => {
            const scheduledDay = scheduledDayBySpotTitle.get(
              spot.name.trim().toLowerCase()
            );
            const isJustAdded = justAddedId === spot.id;

            return (
              <article
                key={spot.id}
                className="rounded-xl bg-[#FFFFFF] border border-[#E6E2DA] p-3.5 space-y-2 hover:border-[#14453D]/40 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-md bg-[#14453D]/10 px-2 py-0.5 text-[10px] font-semibold text-[#14453D]">
                        {SPOT_CAT_LABELS[spot.category]}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#6B6B6B]">
                        <PinGlyph className="w-3 h-3" />
                        <span>{spot.area_cluster}</span>
                      </span>
                    </div>
                    <h4 className="mt-1.5 text-[14px] font-bold text-[#181818] leading-snug">
                      {spot.name}
                    </h4>
                  </div>

                  {scheduledDay !== undefined && (
                    <span className="shrink-0 rounded-full bg-[#14453D]/12 px-2.5 py-0.5 text-[10px] font-bold text-[#14453D] tabular-nums whitespace-nowrap">
                      Di Hari {scheduledDay}
                    </span>
                  )}
                </div>

                <p className="text-[12px] text-[#6B6B6B] leading-relaxed">
                  {spot.short_desc}
                </p>

                <p className="rounded-lg bg-[#F8F7F4] px-2.5 py-1.5 text-[11px] text-[#181818] leading-snug">
                  <strong className="text-[#B14D31]">Tips lokal:</strong>{" "}
                  {spot.insider_tip}
                </p>

                <div className="pt-2 border-t border-[#E6E2DA] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-semibold text-[#181818] tabular-nums">
                    <span className="text-[#14453D]">
                      {spot.ticket_idr === 0
                        ? "Gratis"
                        : formatRupiah(spot.ticket_idr)}
                    </span>
                    <span className="text-[#6B6B6B]">·</span>
                    <span className="text-[#6B6B6B]">
                      {formatDurationCompact(spot.duration_min)}
                    </span>
                    <span className="text-[#6B6B6B]">·</span>
                    <span className="text-[#6B6B6B]">
                      {BEST_TIME_LABELS[spot.best_time]}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleAdd(spot)}
                    className={`inline-flex min-h-[34px] items-center gap-1 rounded-full px-3 text-[12px] font-semibold transition-colors whitespace-nowrap ${
                      isJustAdded
                        ? "bg-[#14453D] text-white"
                        : scheduledDay !== undefined
                        ? "border border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:bg-[#181818] hover:text-white"
                        : "bg-[#181818] text-white hover:bg-[#14453D]"
                    }`}
                  >
                    {isJustAdded ? (
                      <>
                        <CheckGlyph className="w-3.5 h-3.5" />
                        <span>Masuk Hari {safeTargetDay}</span>
                      </>
                    ) : (
                      <>
                        <PlusGlyph className="w-3.5 h-3.5" />
                        <span>Tambah ke Hari {safeTargetDay}</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );

  if (variant === "sheet") {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Rekomendasi Spot di ${destination.name}`}
        className="fixed inset-0 z-[95] flex flex-col bg-[#FFFFFF] h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      >
        {content}
      </div>
    );
  }

  return (
    <aside
      aria-label={`Rekomendasi spot di ${destination.name}`}
      className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] overflow-hidden lg:sticky lg:top-20"
    >
      {content}
    </aside>
  );
}
