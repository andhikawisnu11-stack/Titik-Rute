"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  BestTimeSlot,
  CuratedDestination,
  CuratedSpot,
} from "@/lib/data/destinations/types";
import { formatRupiah } from "@/lib/split-bill";
import type {
  CatalogSpotDTO,
  SpotCategoryCounts,
  SpotCategoryFilter,
  SpotsApiResponse,
} from "@/lib/spots/types";
import type { TripItem } from "@/lib/types/trip";
import {
  CheckGlyph,
  CloseGlyph,
  CompassRouteGlyph,
  PinGlyph,
  PlusGlyph,
  SearchGlyph,
} from "../Icons";
import { HorizontalPillScroller } from "../HorizontalPillScroller";

const PAGE_LIMIT = 20;

const CATEGORY_FILTERS: { key: SpotCategoryFilter; label: string }[] = [
  { key: "all", label: "Semua" },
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

// Lightweight client-side response cache so revisiting a tab/cluster is instant
const spotsPageCache = new Map<string, SpotsApiResponse>();

function formatSpotCostLabel(spot: {
  ticket_idr: number;
  avg_spend_idr?: number;
  activity_addon_idr?: number;
  parking_idr?: number;
  price_note?: string;
}): string {
  const ticket = spot.ticket_idr ?? 0;
  const spend = spot.avg_spend_idr ?? 0;
  const addon = spot.activity_addon_idr ?? 0;
  const parking = spot.parking_idr ?? 0;

  if (ticket === 0 && spend === 0 && addon === 0) {
    return parking > 0
      ? `Masuk Gratis · Parkir ${formatRupiah(parking)}`
      : "Masuk Gratis";
  }

  const parts: string[] = [];
  if (ticket === 0) {
    parts.push("Masuk Gratis");
  } else {
    parts.push(`Tiket ${formatRupiah(ticket)}`);
  }
  if (addon > 0) {
    parts.push(`Aktivitas ${formatRupiah(addon)}`);
  }
  if (spend > 0) {
    parts.push(`Est. jajan ${formatRupiah(spend)}`);
  }
  if (parking > 0) {
    parts.push(`Parkir ${formatRupiah(parking)}`);
  }
  return parts.join(" · ");
}

function buildCacheKey(params: {
  slug: string;
  category: SpotCategoryFilter;
  genzOnly: boolean;
  cluster: string;
  q: string;
  page: number;
}): string {
  return `${params.slug}|${params.category}|${params.genzOnly ? "gz" : "all"}|${params.cluster}|${params.q.toLowerCase()}|${params.page}`;
}

function formatDurationCompact(minutes: number): string {
  if (minutes < 60) return `${minutes} mnt`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

function buildLocalFallbackCounts(
  destination: CuratedDestination | null
): SpotCategoryCounts {
  const counts: SpotCategoryCounts = {
    all: 0,
    wisata: 0,
    kuliner: 0,
    alam: 0,
    budaya: 0,
    foto: 0,
    oleh_oleh: 0,
  };
  if (!destination) return counts;
  for (const spot of destination.spots) {
    counts.all += 1;
    counts[spot.category] += 1;
  }
  return counts;
}

function SpotCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="rounded-xl bg-[#FFFFFF] border border-[#E6E2DA] p-3.5 space-y-2.5 animate-pulse"
    >
      <div className="flex items-center gap-2">
        <div className="h-4 w-16 rounded-md bg-[#E6E2DA]/80" />
        <div className="h-4 w-24 rounded-md bg-[#E6E2DA]/60" />
      </div>
      <div className="h-4 w-3/4 rounded bg-[#E6E2DA]/90" />
      <div className="space-y-1.5">
        <div className="h-3 w-full rounded bg-[#E6E2DA]/60" />
        <div className="h-3 w-5/6 rounded bg-[#E6E2DA]/50" />
      </div>
      <div className="h-8 w-full rounded-lg bg-[#F8F7F4]" />
      <div className="pt-2 border-t border-[#E6E2DA] flex items-center justify-between">
        <div className="h-3 w-28 rounded bg-[#E6E2DA]/70" />
        <div className="h-8 w-32 rounded-full bg-[#E6E2DA]/80" />
      </div>
    </div>
  );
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
  const [catFilter, setCatFilter] = useState<SpotCategoryFilter>("all");
  const [genzOnly, setGenzOnly] = useState<boolean>(false);
  const [clusterFilter, setClusterFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [targetDay, setTargetDay] = useState<number>(Math.min(2, daysCount));
  const [justAddedId, setJustAddedId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [apiState, setApiState] = useState<{
    slug: string;
    queryKey: string;
    items: CatalogSpotDTO[];
    total: number;
    genzCount: number;
    hasMore: boolean;
    page: number;
    countsByCategory: SpotCategoryCounts;
    clusters: string[];
  } | null>(null);
  const [failedQueryKey, setFailedQueryKey] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const safeTargetDay = Math.min(Math.max(1, targetDay), daysCount);

  // Debounce search input by 250ms
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const slug = destination?.slug ?? "";
  const availableClusters = useMemo(() => {
    if (apiState && apiState.slug === slug && apiState.clusters.length > 0) {
      return apiState.clusters;
    }
    if (!destination) return [];
    return Array.from(new Set(destination.spots.map((s) => s.area_cluster)));
  }, [apiState, slug, destination]);

  const activeCluster =
    clusterFilter !== "all" && availableClusters.includes(clusterFilter)
      ? clusterFilter
      : "all";

  const currentQueryKey = slug
    ? buildCacheKey({
        slug,
        category: catFilter,
        genzOnly,
        cluster: activeCluster,
        q: debouncedSearch,
        page: 1,
      })
    : "";

  const cachedFirstPage = currentQueryKey
    ? spotsPageCache.get(currentQueryKey) ?? null
    : null;

  // Fetch page 1 from /api/spots whenever destination/category/genz/cluster/search changes
  useEffect(() => {
    if (!slug || !currentQueryKey) return;
    if (spotsPageCache.has(currentQueryKey)) return;

    const seq = ++requestSeqRef.current;
    const controller = new AbortController();
    const params = new URLSearchParams({
      destination: slug,
      category: catFilter,
      page: "1",
      limit: String(PAGE_LIMIT),
    });
    if (genzOnly) params.set("vibe", "kekinian");
    if (activeCluster !== "all") params.set("cluster", activeCluster);
    if (debouncedSearch) params.set("q", debouncedSearch);

    fetch(`/api/spots?${params.toString()}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()) as SpotsApiResponse;
      })
      .then((data) => {
        if (seq !== requestSeqRef.current) return;
        spotsPageCache.set(currentQueryKey, data);
        setApiState({
          slug,
          queryKey: currentQueryKey,
          items: data.items,
          total: data.total,
          genzCount: data.genzCount ?? 0,
          hasMore: data.hasMore,
          page: data.page,
          countsByCategory: data.countsByCategory,
          clusters: data.clusters,
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (seq !== requestSeqRef.current) return;
        setFailedQueryKey(currentQueryKey);
      });

    return () => controller.abort();
  }, [slug, catFilter, genzOnly, activeCluster, debouncedSearch, currentQueryKey]);

  const activeResponse = useMemo(() => {
    if (!slug) return null;
    if (apiState && apiState.queryKey === currentQueryKey) {
      return apiState;
    }
    if (cachedFirstPage) {
      return {
        slug,
        queryKey: currentQueryKey,
        items: cachedFirstPage.items,
        total: cachedFirstPage.total,
        genzCount: cachedFirstPage.genzCount ?? 0,
        hasMore: cachedFirstPage.hasMore,
        page: cachedFirstPage.page,
        countsByCategory: cachedFirstPage.countsByCategory,
        clusters: cachedFirstPage.clusters,
      };
    }
    return null;
  }, [slug, apiState, currentQueryKey, cachedFirstPage]);

  const isLoading = Boolean(
    slug && !activeResponse && failedQueryKey !== currentQueryKey
  );

  const countsByCategory = useMemo<SpotCategoryCounts>(() => {
    if (apiState && apiState.slug === slug) return apiState.countsByCategory;
    if (cachedFirstPage) return cachedFirstPage.countsByCategory;
    return buildLocalFallbackCounts(destination);
  }, [apiState, slug, cachedFirstPage, destination]);

  // Track which spots are already in the active itinerary by normalized title
  const scheduledDayBySpotTitle = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) {
      map.set(item.title.trim().toLowerCase(), item.dayNumber);
    }
    return map;
  }, [items]);

  const localGenzCount = useMemo(() => {
    if (!destination) return 0;
    return destination.spots.filter(
      (s) =>
        s.is_genz_pick ||
        s.vibe_tags.includes("kekinian") ||
        s.vibe_tags.includes("ngopi_skena") ||
        s.vibe_tags.includes("aesthetic") ||
        s.vibe_tags.includes("viral")
    ).length;
  }, [destination]);

  const genzBadgeCount = activeResponse?.genzCount || apiState?.genzCount || localGenzCount;

  // Local fallback items while offline or if user clears destination cache
  const localFallbackItems = useMemo<CatalogSpotDTO[]>(() => {
    if (!destination) return [];
    const q = debouncedSearch.toLowerCase();
    return destination.spots
      .map((s) => ({
        ...s,
        destinationSlug: destination.slug,
        isFeatured: true,
        is_genz_pick: Boolean(s.is_genz_pick),
      }))
      .filter((s) => {
        if (
          genzOnly &&
          !s.is_genz_pick &&
          !s.vibe_tags.includes("kekinian") &&
          !s.vibe_tags.includes("ngopi_skena") &&
          !s.vibe_tags.includes("aesthetic") &&
          !s.vibe_tags.includes("viral")
        ) {
          return false;
        }
        if (catFilter !== "all" && s.category !== catFilter) return false;
        if (activeCluster !== "all" && s.area_cluster !== activeCluster) {
          return false;
        }
        if (q) {
          const isFree = q === "gratis" || q === "free";
          if (isFree && s.ticket_idr === 0) return true;
          const hay = `${s.name} ${s.area_cluster} ${s.short_desc} ${s.price_note}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [destination, genzOnly, catFilter, activeCluster, debouncedSearch]);

  const visibleSpots = useMemo(() => {
    const sourceItems = activeResponse ? activeResponse.items : localFallbackItems;
    // Keep featured spots at top while preserving API order
    return sourceItems;
  }, [activeResponse, localFallbackItems]);

  const totalMatching = activeResponse
    ? activeResponse.total
    : localFallbackItems.length;
  const hasMore = activeResponse ? activeResponse.hasMore : false;
  const remainingCount = Math.max(0, totalMatching - visibleSpots.length);

  const handleLoadMore = async () => {
    if (!slug || !activeResponse || !activeResponse.hasMore || loadingMore) return;
    const nextPage = activeResponse.page + 1;
    const queryKey = currentQueryKey;
    const params = new URLSearchParams({
      destination: slug,
      category: catFilter,
      page: String(nextPage),
      limit: String(PAGE_LIMIT),
    });
    if (genzOnly) params.set("vibe", "kekinian");
    if (activeCluster !== "all") params.set("cluster", activeCluster);
    if (debouncedSearch) params.set("q", debouncedSearch);

    setLoadingMore(true);
    try {
      const res = await fetch(`/api/spots?${params.toString()}`);
      if (!res.ok) return;
      const data = (await res.json()) as SpotsApiResponse;
      setApiState((prev) => {
        const base =
          prev && prev.queryKey === queryKey ? prev : activeResponse;
        const seen = new Set(base.items.map((s) => s.id));
        const merged = [
          ...base.items,
          ...data.items.filter((s) => !seen.has(s.id)),
        ];
        return {
          slug,
          queryKey,
          items: merged,
          total: data.total,
          genzCount: data.genzCount ?? base.genzCount,
          hasMore: data.hasMore,
          page: data.page,
          countsByCategory: data.countsByCategory,
          clusters: data.clusters,
        };
      });
    } finally {
      setLoadingMore(false);
    }
  };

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

  const content = (
    <div className="flex flex-col h-full min-w-0 max-w-full">
      {/* Panel Header */}
      <div className="shrink-0 min-w-0 max-w-full p-4 sm:p-5 border-b border-[#E6E2DA] space-y-3 bg-[#FFFFFF] rounded-t-2xl">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#14453D] tabular-nums">
              {countsByCategory.all.toLocaleString("id-ID")} Pilihan Tempat ·{" "}
              {availableClusters.length} Kawasan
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
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative flex-1 min-w-0">
            <SearchGlyph className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[#6B6B6B]" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder='Cari "sunset", "bakso", "gratis"...'
              aria-label={`Cari rekomendasi spot di ${destination.name}`}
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

        {/* Prominent Gen Z Toggle + Category Filter Pills with Real Counts */}
        <HorizontalPillScroller
          role="group"
          ariaLabel="Filter kategori spot"
          fadeColor="#FFFFFF"
          activeKey={`${genzOnly}-${catFilter}`}
          trackClassName="gap-1.5"
        >
          <button
            type="button"
            aria-pressed={genzOnly}
            onClick={() => setGenzOnly((prev) => !prev)}
            className={`inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-bold transition-colors whitespace-nowrap tabular-nums ${
              genzOnly
                ? "border-[#C45C3E] bg-[#C45C3E] text-white"
                : "border-[#C45C3E]/40 bg-[#C45C3E]/10 text-[#C45C3E] hover:bg-[#C45C3E]/20"
            }`}
          >
            <span>✨ Lagi Hits / Gen Z</span>
            <span>({genzBadgeCount})</span>
          </button>

          {CATEGORY_FILTERS.map((cat) => {
            const active = catFilter === cat.key;
            const count = countsByCategory[cat.key];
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
                <span className={active ? "text-white/75" : "text-[#6B6B6B]"}>
                  {count}
                </span>
              </button>
            );
          })}
        </HorizontalPillScroller>

        {/* Area Cluster Filter Pills */}
        {availableClusters.length > 1 && (
          <HorizontalPillScroller
            role="group"
            ariaLabel="Filter kawasan spot"
            fadeColor="#FFFFFF"
            activeKey={`${slug}-${activeCluster}`}
            trackClassName="gap-1.5"
          >
            <button
              type="button"
              aria-pressed={activeCluster === "all"}
              onClick={() => setClusterFilter("all")}
              className={`min-h-[28px] shrink-0 rounded-md px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                activeCluster === "all"
                  ? "bg-[#14453D] text-white"
                  : "bg-[#F8F7F4] text-[#6B6B6B] hover:text-[#181818]"
              }`}
            >
              Semua Kawasan
            </button>
            {availableClusters.map((cluster) => {
              const active = activeCluster === cluster;
              return (
                <button
                  key={cluster}
                  type="button"
                  aria-pressed={active}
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
          </HorizontalPillScroller>
        )}
      </div>

      {/* Spot List */}
      <div
        className={
          variant === "sheet"
            ? "flex-1 overflow-y-auto p-4 pb-10 space-y-3 bg-[#F8F7F4]"
            : "max-h-[760px] overflow-y-auto p-4 space-y-3 bg-[#F8F7F4]/60 rounded-b-2xl"
        }
      >
        {isLoading ? (
          <div aria-busy="true" aria-label="Memuat daftar rekomendasi tempat" className="space-y-3">
            <SpotCardSkeleton />
            <SpotCardSkeleton />
            <SpotCardSkeleton />
            <SpotCardSkeleton />
          </div>
        ) : visibleSpots.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#E6E2DA] bg-[#FFFFFF] p-6 text-center space-y-3">
            <p className="text-[13px] text-[#6B6B6B]">
              Tidak ada tempat yang cocok dengan pencarian ini.
            </p>
            {(search || catFilter !== "all" || activeCluster !== "all" || genzOnly) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setGenzOnly(false);
                  setCatFilter("all");
                  setClusterFilter("all");
                }}
                className="inline-flex min-h-[34px] items-center justify-center rounded-full border border-[#E6E2DA] bg-[#F8F7F4] px-4 text-[12px] font-semibold text-[#181818] hover:border-[#14453D]"
              >
                Reset filter
              </button>
            )}
          </div>
        ) : (
          <>
            {visibleSpots.map((spot) => {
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
                        {spot.is_genz_pick && (
                          <span className="rounded-md bg-[#181818] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            Gen Z Pick
                          </span>
                        )}
                        {spot.isFeatured && !spot.is_genz_pick && (
                          <span className="rounded-md bg-[#B14D31]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#B14D31]">
                            Pilihan Utama
                          </span>
                        )}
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

                  {spot.insider_tip && (
                    <p className="rounded-lg bg-[#F8F7F4] px-2.5 py-1.5 text-[11px] text-[#181818] leading-snug">
                      <strong className="text-[#B14D31]">Tips lokal:</strong>{" "}
                      {spot.insider_tip}
                    </p>
                  )}

                  <div className="pt-2 border-t border-[#E6E2DA] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[11px] font-semibold text-[#14453D] tabular-nums leading-snug">
                        {formatSpotCostLabel(spot)}
                      </p>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#6B6B6B] tabular-nums">
                        <span>{formatDurationCompact(spot.duration_min)}</span>
                        <span>·</span>
                        <span>{BEST_TIME_LABELS[spot.best_time]}</span>
                      </div>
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
            })}

            {hasMore && remainingCount > 0 && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={handleLoadMore}
                className="w-full min-h-[42px] rounded-xl border border-[#E6E2DA] bg-[#FFFFFF] px-4 text-[12px] font-semibold text-[#181818] hover:border-[#14453D] hover:text-[#14453D] transition-colors tabular-nums disabled:opacity-60"
              >
                {loadingMore
                  ? "Memuat tempat berikutnya..."
                  : `Muat lebih banyak (sisa ${remainingCount} spot)`}
              </button>
            )}
          </>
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
        className="fixed inset-0 z-[95] flex flex-col min-w-0 max-w-full bg-[#FFFFFF] h-[100dvh] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      >
        {content}
      </div>
    );
  }

  return (
    <aside
      aria-label={`Rekomendasi spot di ${destination.name}`}
      className="w-full min-w-0 max-w-full rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] lg:sticky lg:top-20"
    >
      {content}
    </aside>
  );
}
