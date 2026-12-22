"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  getAllDestinations,
  type CuratedDestination,
} from "@/lib/data/destinations";
import { findOriginHubByCodeOrName } from "@/lib/data/origin-hubs";
import { loadSavedOrigin } from "@/lib/storage/origin-preference";
import { getShortTimezone } from "@/lib/timezone";
import { calculateDetailedTripBudget } from "@/lib/trip-budget-engine";
import type { TripOrigin } from "@/lib/types/trip";
import { ArrowRightGlyph, CompassRouteGlyph, SearchGlyph } from "./Icons";
import { OriginSelector } from "./OriginSelector";

interface RouteTemplatesSectionProps {
  availableAssets: Record<string, boolean>;
}

type RegionTabKey =
  | "semua"
  | "jawa"
  | "bali_nusra"
  | "sumatera"
  | "sulawesi_timur";

type StyleFilterKey = "semua" | "santai" | "kuliner" | "keluarga" | "bahari";

const REGION_TABS: { key: RegionTabKey; label: string }[] = [
  { key: "semua", label: "Semua (20)" },
  { key: "jawa", label: "Jawa" },
  { key: "bali_nusra", label: "Bali & Nusra" },
  { key: "sumatera", label: "Sumatera" },
  { key: "sulawesi_timur", label: "Sulawesi & Timur" },
];

const STYLE_FILTERS: { key: StyleFilterKey; label: string }[] = [
  { key: "semua", label: "Semua gaya" },
  { key: "santai", label: "Santai" },
  { key: "kuliner", label: "Kuliner" },
  { key: "keluarga", label: "Keluarga" },
  { key: "bahari", label: "Bahari" },
];

const BAHARI_SLUGS = new Set([
  "jakarta-kepulauan-seribu",
  "semarang-karimunjawa",
  "banyuwangi",
  "bali-nusa-penida",
  "lombok-gili",
  "labuan-bajo-komodo",
  "belitung",
  "lampung-pahawang",
  "manado-bunaken",
  "raja-ampat",
]);

function matchesRegion(dest: CuratedDestination, region: RegionTabKey): boolean {
  if (region === "semua") return true;
  if (region === "jawa") return dest.island_group === "jawa";
  if (region === "bali_nusra") {
    return (
      dest.island_group === "bali" || dest.island_group === "nusa_tenggara"
    );
  }
  if (region === "sumatera") return dest.island_group === "sumatera";
  return (
    dest.island_group === "sulawesi" ||
    dest.island_group === "kalimantan" ||
    dest.island_group === "maluku" ||
    dest.island_group === "papua"
  );
}

function matchesStyle(
  dest: CuratedDestination,
  style: StyleFilterKey
): boolean {
  if (style === "semua") return true;
  if (style === "bahari") return BAHARI_SLUGS.has(dest.slug);
  if (style === "kuliner") {
    return dest.spots.filter((s) => s.category === "kuliner").length >= 3;
  }
  return (
    dest.spots.filter((s) => s.vibe_tags.includes(style)).length >= 4
  );
}

function formatCompactRupiah(amount: number): string {
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000;
    return `Rp${jt.toFixed(1).replace(".", ",")} jt`;
  }
  return `Rp${Math.round(amount / 1000).toLocaleString("id-ID")} rb`;
}

function formatDurationShort(days: number): string {
  const nights = Math.max(0, days - 1);
  return nights > 0 ? `${days}H${nights}M` : "1H";
}

function buildDestinationHref(
  dest: CuratedDestination,
  origin: TripOrigin | null,
  styleFilter: StyleFilterKey
): string {
  const defaultDays = dest.recommended_days[0] ?? 3;
  const params = new URLSearchParams();
  params.set("to", dest.slug);
  params.set("days", String(defaultDays));
  params.set("pax", "2");
  params.set("stay", "budget");
  if (
    styleFilter === "santai" ||
    styleFilter === "kuliner" ||
    styleFilter === "keluarga"
  ) {
    params.set("vibe", styleFilter);
  } else {
    params.set("vibe", "rekomendasi");
  }
  if (origin && origin.code !== dest.kab_code) {
    params.set("from", origin.code);
    params.set("fromName", origin.name);
    params.set("fromTz", origin.timezone);
  }
  return `/demo?${params.toString()}`;
}

function computeStartingEstimatePerPax(
  dest: CuratedDestination,
  origin: TripOrigin | null
): { perPaxIdr: number; includesOriginTransport: boolean } {
  const days = dest.recommended_days[0] ?? 3;
  const sampleSpots = dest.spots.slice(0, Math.min(days * 2, dest.spots.length));

  if (origin && origin.code !== dest.kab_code) {
    const budget = calculateDetailedTripBudget({
      origin,
      destination: dest,
      days,
      pax: 2,
      stayStyle: "budget",
      activeSpots: sampleSpots,
    });
    return {
      perPaxIdr: budget.per_pax_idr,
      includesOriginTransport: true,
    };
  }

  // Transparent local destination estimate (2 pax sharing 1 room, budget style, without intercity ticket)
  const fallbackOrigin = findOriginHubByCodeOrName(dest.kab_code) ?? {
    code: dest.kab_code,
    name: dest.name,
    province: dest.province,
    island_group: dest.island_group,
    lat: dest.lat,
    lng: dest.lng,
    timezone: dest.timezone,
    fuel_region_key: dest.fuel_region_key,
    nearest_airport_iata: dest.nearest_airport_iata,
    nearest_station_name: dest.nearest_station_name,
  };
  const localBudget = calculateDetailedTripBudget({
    origin: fallbackOrigin,
    destination: dest,
    days,
    pax: 2,
    stayStyle: "budget",
    activeSpots: sampleSpots,
  });
  const localOnlyGroup =
    localBudget.breakdown.accommodation.total_idr +
    localBudget.breakdown.tickets.total_idr +
    localBudget.breakdown.meals.total_idr +
    localBudget.breakdown.local_transport.total_idr;
  const withBuffer = Math.round(localOnlyGroup * 1.1);
  return {
    perPaxIdr: Math.round(withBuffer / 2),
    includesOriginTransport: false,
  };
}

export function RouteTemplatesSection({
  availableAssets,
}: RouteTemplatesSectionProps) {
  const allDestinations = useMemo(() => getAllDestinations(), []);
  const [origin, setOrigin] = useState<TripOrigin | null>(null);
  const [regionTab, setRegionTab] = useState<RegionTabKey>("semua");
  const [styleFilter, setStyleFilter] = useState<StyleFilterKey>("semua");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const saved = loadSavedOrigin();
      if (saved) setOrigin(saved);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const filteredDestinations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allDestinations.filter((dest) => {
      if (!matchesRegion(dest, regionTab)) return false;
      if (!matchesStyle(dest, styleFilter)) return false;
      if (q) {
        const haystack = [
          dest.name,
          dest.province,
          dest.tagline,
          ...(dest.aliases ?? []),
          ...dest.highlights,
          ...dest.spots.map((s) => `${s.name} ${s.area_cluster}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allDestinations, regionTab, styleFilter, searchQuery]);

  const totalCuratedSpots = useMemo(
    () => allDestinations.reduce((acc, d) => acc + d.spots.length, 0),
    [allDestinations]
  );

  const hasFilter =
    regionTab !== "semua" || styleFilter !== "semua" || searchQuery.trim() !== "";

  const handleReset = () => {
    setRegionTab("semua");
    setStyleFilter("semua");
    setSearchQuery("");
  };

  return (
    <section
      id="rute-siap-pakai"
      aria-labelledby="heading-rute-siap-pakai"
      className="bg-[#FFFFFF] border-y border-[#E6E2DA] py-14 md:py-20"
    >
      <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header + origin selector */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#14453D] tabular-nums">
              {allDestinations.length} Destinasi Indonesia · {totalCuratedSpots} Spot Pilihan
            </p>
            <h2
              id="heading-rute-siap-pakai"
              className="mt-1.5 font-bold text-[#181818] tracking-[-0.025em] leading-[1.15]"
              style={{ fontSize: "clamp(1.65rem, 2.8vw, 2.25rem)" }}
            >
              Mau liburan ke mana? Pilih langsung jadwalnya
            </h2>
            <p className="mt-2 text-[15px] text-[#6B6B6B] max-w-[580px]">
              Klik destinasi favorit untuk langsung membuka rencana harian yang searah, daftar tempat siap tambah, dan estimasi biaya rinci.
            </p>
          </div>
          <div className="w-full md:w-[270px] shrink-0">
            <OriginSelector
              id="catalog-origin"
              mode="origin"
              label="Berangkat dari (hitung otomatis)"
              value={origin}
              onChange={setOrigin}
              enableRemoteSearch={false}
              showSubBadge
              align="right"
              placeholder="Pilih kota asalmu..."
            />
          </div>
        </div>

        {/* Region tabs + Style pills + Quick search */}
        <div className="mt-7 space-y-3 rounded-2xl bg-[#F8F7F4] border border-[#E6E2DA] p-3.5 sm:p-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Region tabs */}
            <div
              role="tablist"
              aria-label="Filter wilayah Indonesia"
              className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 no-scrollbar"
            >
              {REGION_TABS.map((tab) => {
                const active = regionTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setRegionTab(tab.key)}
                    className={`min-h-[38px] shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? "bg-[#181818] text-white"
                        : "bg-[#FFFFFF] border border-[#E6E2DA] text-[#181818] hover:border-[#181818]/40"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Search input */}
            <div className="relative w-full lg:w-[260px] shrink-0">
              <SearchGlyph className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B6B6B]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Cari kota, pantai, kuliner..."
                aria-label="Cari destinasi wisata"
                className="min-h-[40px] w-full rounded-full border border-[#E6E2DA] bg-[#FFFFFF] pl-9 pr-4 text-[13px] text-[#181818] placeholder:text-[#6B6B6B]"
              />
            </div>
          </div>

          {/* Style pills */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E6E2DA]/80">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] font-semibold text-[#6B6B6B] mr-1">
                Cocok untuk:
              </span>
              {STYLE_FILTERS.map((opt) => {
                const active = styleFilter === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStyleFilter(opt.key)}
                    className={`min-h-[32px] rounded-full border px-3 text-[12px] font-semibold transition-colors ${
                      active
                        ? "border-[#14453D] bg-[#14453D] text-white"
                        : "border-[#E6E2DA] bg-[#FFFFFF] text-[#181818] hover:border-[#14453D]/40"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-[12px] text-[#6B6B6B] tabular-nums">
              <span>
                Menampilkan{" "}
                <strong className="text-[#181818]">
                  {filteredDestinations.length}
                </strong>{" "}
                dari {allDestinations.length} destinasi
              </span>
              {hasFilter && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="font-semibold text-[#14453D] underline underline-offset-4 hover:text-[#181818]"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Destination cards grid */}
        {filteredDestinations.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#E6E2DA] bg-[#F8F7F4] px-6 py-12 text-center">
            <p className="text-[16px] font-semibold text-[#181818]">
              Belum ada destinasi yang cocok dengan filter ini.
            </p>
            <p className="mt-1.5 text-[14px] text-[#6B6B6B] max-w-[420px] mx-auto">
              Coba hapus kata kunci pencarian atau pilih kota bebas langsung di ruang kerja.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#181818] px-5 text-[14px] font-semibold text-white hover:bg-[#14453D] transition-colors"
              >
                Tampilkan semua 20 destinasi
              </button>
              <Link
                href="/demo"
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#181818]/20 bg-white px-5 text-[14px] font-semibold text-[#181818] hover:border-[#181818]/40 transition-colors"
              >
                Susun kota lainnya
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
            {filteredDestinations.map((dest) => {
              const hasImage = Boolean(
                dest.hero_image && availableAssets[dest.hero_image]
              );
              const tzShort = getShortTimezone(dest.timezone);
              const idealDays = dest.recommended_days[0] ?? 3;
              const est = computeStartingEstimatePerPax(dest, origin);
              const href = buildDestinationHref(dest, origin, styleFilter);

              return (
                <article
                  key={dest.slug}
                  className="group flex flex-col overflow-hidden rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] transition-all hover:border-[#14453D]/45 hover:shadow-[0_12px_32px_rgba(24,24,24,0.06)]"
                >
                  <Link
                    href={href}
                    className="relative block aspect-[16/10] w-full overflow-hidden"
                    style={{ backgroundImage: dest.fallback_gradient }}
                  >
                    {hasImage ? (
                      <img
                        src={dest.hero_image}
                        alt={`Pemandangan ${dest.name}, ${dest.province}`}
                        width={640}
                        height={400}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    ) : (
                      <div className="relative h-full w-full" aria-hidden="true">
                        <svg
                          viewBox="0 0 400 250"
                          preserveAspectRatio="none"
                          className="absolute inset-x-0 bottom-0 h-[56%] w-full opacity-35"
                        >
                          <path
                            d="M0 165 C75 120 140 95 210 125 C285 155 335 80 400 112 L400 250 L0 250 Z"
                            fill="#0e1a18"
                          />
                        </svg>
                        <div className="absolute inset-x-4 bottom-3 flex items-center justify-between text-[12px] font-medium text-white/90">
                          <span className="truncate">{dest.province}</span>
                          <span className="tabular-nums font-semibold">
                            {tzShort}
                          </span>
                        </div>
                      </div>
                    )}

                    <div
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          "linear-gradient(180deg, rgba(16,18,17,0.22) 0%, rgba(16,18,17,0) 45%, rgba(16,18,17,0.48) 100%)",
                      }}
                    />

                    <div className="absolute top-3 left-3 flex items-center gap-1.5">
                      <span className="rounded-md bg-[#181818]/75 backdrop-blur-sm px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                        {tzShort}
                      </span>
                      <span className="rounded-md bg-white/90 backdrop-blur-sm px-2 py-0.5 text-[11px] font-semibold text-[#181818] tabular-nums">
                        {dest.spots.length} spot siap pilih
                      </span>
                    </div>

                    <span className="absolute top-3 right-3 rounded-md bg-[#14453D]/90 backdrop-blur-sm px-2.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                      Ideal {formatDurationShort(idealDays)}
                    </span>
                  </Link>

                  <div className="flex flex-1 flex-col p-5">
                    <div>
                      <h3 className="text-[18px] font-bold tracking-[-0.015em] text-[#181818] group-hover:text-[#14453D] transition-colors">
                        <Link href={href}>{dest.name}</Link>
                      </h3>
                      <p className="mt-0.5 text-[12px] font-medium text-[#6B6B6B]">
                        {dest.province}
                      </p>
                    </div>

                    <p className="mt-2.5 text-[13px] text-[#6B6B6B] leading-relaxed line-clamp-2">
                      {dest.highlights.slice(0, 3).join(" · ")}
                    </p>

                    <div className="mt-auto pt-4 mt-4 border-t border-[#E6E2DA] flex items-end justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-[#6B6B6B]">
                          Estimasi mulai ({formatDurationShort(idealDays)})
                        </p>
                        <p className="text-[16px] font-extrabold text-[#181818] tabular-nums">
                          {formatCompactRupiah(est.perPaxIdr)}
                          <span className="text-[12px] font-medium text-[#6B6B6B]">
                            /org
                          </span>
                        </p>
                        <p className="text-[11px] text-[#6B6B6B] leading-snug">
                          {est.includesOriginTransport && origin
                            ? `Termasuk transport dari ${origin.name}`
                            : "Biaya lokal di tujuan"}
                        </p>
                      </div>

                      <Link
                        href={href}
                        className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#F8F7F4] border border-[#E6E2DA] px-4 text-[13px] font-semibold text-[#181818] group-hover:bg-[#14453D] group-hover:text-white group-hover:border-[#14453D] transition-colors whitespace-nowrap"
                      >
                        <span>Lihat jadwal</span>
                        <ArrowRightGlyph className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Custom city invitation footer strip */}
        <div className="mt-8 rounded-2xl border border-dashed border-[#181818]/20 bg-[#F8F7F4] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#14453D]/10 text-[#14453D]">
              <CompassRouteGlyph className="w-4 h-4" />
            </span>
            <div>
              <p className="text-[14px] font-bold text-[#181818]">
                Mau ke kota lain di luar 20 daftar di atas?
              </p>
              <p className="text-[13px] text-[#6B6B6B]">
                Tetap bisa disusun otomatis untuk seluruh kabupaten &amp; kota di Indonesia.
              </p>
            </div>
          </div>
          <Link
            href="/demo"
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#181818] px-5 text-[13px] font-semibold text-white hover:bg-[#14453D] transition-colors whitespace-nowrap"
          >
            <span>Susun kota bebas</span>
            <ArrowRightGlyph className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
