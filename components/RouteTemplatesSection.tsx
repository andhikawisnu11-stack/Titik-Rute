"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { resolveDestinationHub } from "@/lib/data/origin-hubs";
import {
  BUDGET_FILTER_OPTIONS,
  ROUTE_TEMPLATES,
  STYLE_FILTER_OPTIONS,
  type BudgetTier,
  type RouteTemplate,
  type TripStyle,
} from "@/lib/data/route-templates";
import {
  analyzeRouteCorridor,
  calculateOriginAwareTransportEstimate,
} from "@/lib/estimator-core";
import { loadSavedOrigin } from "@/lib/storage/origin-preference";
import type { TripOrigin } from "@/lib/types/trip";
import { CompassRouteGlyph } from "./Icons";
import { OriginSelector } from "./OriginSelector";

interface RouteTemplatesSectionProps {
  availableAssets: Record<string, boolean>;
}

function getMonthFromDate(dateStr: string): number | null {
  if (!dateStr) return null;
  const parts = dateStr.split("-");
  if (parts.length !== 3) return null;
  const month = Number.parseInt(parts[1], 10);
  if (Number.isNaN(month) || month < 1 || month > 12) return null;
  return month;
}

function buildTemplateHref(
  template: RouteTemplate,
  dateStr: string,
  origin: TripOrigin | null
): string {
  const params = new URLSearchParams();
  params.set("template", template.slug);
  if (dateStr) {
    params.set("date", dateStr);
  }
  if (origin) {
    params.set("from", origin.code);
    params.set("fromName", origin.name);
    params.set("fromTz", origin.timezone);
  }
  return `/demo?${params.toString()}`;
}

function formatCompactRange(minIdr: number, maxIdr: number): string {
  const fmt = (val: number) => {
    if (val >= 1000000) {
      return `${(val / 1000000).toFixed(1).replace(".", ",")} jt`;
    }
    return `${Math.round(val / 1000)} rb`;
  };
  return `Rp${fmt(minIdr)}–${fmt(maxIdr)}`;
}

export function RouteTemplatesSection({
  availableAssets,
}: RouteTemplatesSectionProps) {
  const [origin, setOrigin] = useState<TripOrigin | null>(null);
  const [queryInput, setQueryInput] = useState("");
  const [styleInput, setStyleInput] = useState<"" | TripStyle>("");
  const [budgetInput, setBudgetInput] = useState<"" | BudgetTier>("");
  const [dateInput, setDateInput] = useState("");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const saved = loadSavedOrigin();
      if (saved) setOrigin(saved);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const [applied, setApplied] = useState({
    query: "",
    style: "" as "" | TripStyle,
    budget: "" as "" | BudgetTier,
    date: "",
  });

  const filteredRoutes = useMemo(() => {
    const q = applied.query.trim().toLowerCase();
    const chosenMonth = getMonthFromDate(applied.date);

    return ROUTE_TEMPLATES.filter((route) => {
      if (q) {
        const haystack = [
          route.title,
          route.regionLabel,
          route.style,
          route.timezone,
          ...route.highlights,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      if (applied.style && route.style !== applied.style) return false;
      if (applied.budget && route.budgetTier !== applied.budget) return false;
      if (chosenMonth !== null && !route.recommendedMonths.includes(chosenMonth)) {
        return false;
      }

      return true;
    });
  }, [applied]);

  const hasActiveFilter = Boolean(
    applied.query || applied.style || applied.budget || applied.date
  );

  const handleFilterSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApplied({
      query: queryInput,
      style: styleInput,
      budget: budgetInput,
      date: dateInput,
    });
  };

  const handleReset = () => {
    setQueryInput("");
    setStyleInput("");
    setBudgetInput("");
    setDateInput("");
    setApplied({ query: "", style: "", budget: "", date: "" });
  };

  return (
    <section
      id="rute-siap-pakai"
      aria-labelledby="heading-rute-siap-pakai"
      className="bg-[#FFFFFF] border-y border-[#E6E2DA] py-14 md:py-20"
    >
      <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div>
            <h2
              id="heading-rute-siap-pakai"
              className="font-bold text-[#181818] tracking-[-0.025em] leading-[1.15]"
              style={{ fontSize: "clamp(1.65rem, 2.8vw, 2.25rem)" }}
            >
              Pilih rute siap pakai
            </h2>
            <p className="mt-2 text-[15px] text-[#6B6B6B] max-w-[540px]">
              Lima contoh perjalanan lintas WIB, WITA, dan WIT sebagai titik awal. Pilih kota asalmu agar estimasi otomatis menyesuaikan rute berangkat.
            </p>
          </div>
          <div className="w-full md:w-[270px] shrink-0">
            <OriginSelector
              id="templates-origin"
              mode="origin"
              label="Kota asal (opsional)"
              value={origin}
              onChange={setOrigin}
              enableRemoteSearch={false}
              showSubBadge
              align="right"
              placeholder="Pilih kota asal..."
            />
          </div>
        </div>
        <p className="mt-3 text-[13px] font-medium text-[#6B6B6B] tabular-nums">
          Menampilkan {filteredRoutes.length} dari {ROUTE_TEMPLATES.length} rute
        </p>

        {/* Filter bar */}
        <form
          onSubmit={handleFilterSubmit}
          aria-label="Filter rute siap pakai"
          className="mt-7 rounded-2xl bg-[#F8F7F4] border border-[#E6E2DA] p-3 md:p-2"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1fr_auto] gap-2 lg:gap-0 lg:items-center">
            <div className="px-3 py-2 lg:border-r lg:border-[#E6E2DA]">
              <label
                htmlFor="filter-destinasi"
                className="block text-[12px] font-semibold text-[#181818]"
              >
                Destinasi
              </label>
              <input
                id="filter-destinasi"
                type="text"
                value={queryInput}
                onChange={(event) => {
                  const val = event.target.value;
                  setQueryInput(val);
                  setApplied((prev) => ({ ...prev, query: val }));
                }}
                placeholder="Pilih kota atau pulau"
                className="mt-0.5 w-full bg-transparent text-[14px] text-[#181818] placeholder:text-[#6B6B6B] rounded"
              />
            </div>

            <div className="px-3 py-2 lg:border-r lg:border-[#E6E2DA]">
              <label
                htmlFor="filter-gaya"
                className="block text-[12px] font-semibold text-[#181818]"
              >
                Gaya trip
              </label>
              <select
                id="filter-gaya"
                value={styleInput}
                onChange={(event) => {
                  const val = event.target.value as "" | TripStyle;
                  setStyleInput(val);
                  setApplied((prev) => ({ ...prev, style: val }));
                }}
                className="mt-0.5 w-full bg-transparent text-[14px] text-[#181818] rounded"
              >
                <option value="">Semua gaya</option>
                {STYLE_FILTER_OPTIONS.map((style) => (
                  <option key={style} value={style}>
                    {style}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-3 py-2 lg:border-r lg:border-[#E6E2DA]">
              <label
                htmlFor="filter-budget"
                className="block text-[12px] font-semibold text-[#181818]"
              >
                Budget
              </label>
              <select
                id="filter-budget"
                value={budgetInput}
                onChange={(event) => {
                  const val = event.target.value as "" | BudgetTier;
                  setBudgetInput(val);
                  setApplied((prev) => ({ ...prev, budget: val }));
                }}
                className="mt-0.5 w-full bg-transparent text-[14px] text-[#181818] rounded"
              >
                {BUDGET_FILTER_OPTIONS.map((option) => (
                  <option key={option.label} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="px-3 py-2">
              <label
                htmlFor="filter-tanggal"
                className="block text-[12px] font-semibold text-[#181818]"
              >
                Tanggal
              </label>
              <input
                id="filter-tanggal"
                type="date"
                value={dateInput}
                onChange={(event) => {
                  const val = event.target.value;
                  setDateInput(val);
                  setApplied((prev) => ({ ...prev, date: val }));
                }}
                className="mt-0.5 w-full bg-transparent text-[14px] text-[#181818] rounded tabular-nums"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-1 pt-1 lg:pt-0 lg:pl-2">
              <button
                type="submit"
                className="inline-flex w-full lg:w-auto min-h-[46px] items-center justify-center rounded-xl lg:rounded-full bg-[#181818] px-6 text-[14px] font-semibold text-white hover:bg-[#14453D] transition-colors whitespace-nowrap"
              >
                Jelajahi
              </button>
            </div>
          </div>
        </form>

        {hasActiveFilter && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-[#6B6B6B]">
            <span>Filter aktif:</span>
            {applied.query && (
              <span className="rounded-md bg-[#F8F7F4] border border-[#E6E2DA] px-2.5 py-0.5 text-[#181818]">
                {applied.query}
              </span>
            )}
            {applied.style && (
              <span className="rounded-md bg-[#F8F7F4] border border-[#E6E2DA] px-2.5 py-0.5 text-[#181818]">
                {applied.style}
              </span>
            )}
            {applied.budget && (
              <span className="rounded-md bg-[#F8F7F4] border border-[#E6E2DA] px-2.5 py-0.5 text-[#181818]">
                {BUDGET_FILTER_OPTIONS.find((o) => o.value === applied.budget)?.label}
              </span>
            )}
            {applied.date && (
              <span className="rounded-md bg-[#F8F7F4] border border-[#E6E2DA] px-2.5 py-0.5 text-[#181818] tabular-nums">
                {applied.date}
              </span>
            )}
            <button
              type="button"
              onClick={handleReset}
              className="ml-1 font-semibold text-[#14453D] underline underline-offset-4 hover:text-[#181818]"
            >
              Reset filter
            </button>
          </div>
        )}

        {/* Route grid or explicit empty state */}
        {filteredRoutes.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-[#E6E2DA] bg-[#F8F7F4] px-6 py-12 text-center">
            <p className="text-[16px] font-semibold text-[#181818]">
              Tidak ada rute yang cocok dengan filter ini.
            </p>
            <p className="mt-1.5 text-[14px] text-[#6B6B6B] max-w-[420px] mx-auto">
              Coba hapus kata kunci, pilih bulan lain, atau mulai langsung dari kanvas kosong di Mode Coba.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#181818] px-5 text-[14px] font-semibold text-white hover:bg-[#14453D] transition-colors"
              >
                Reset filter
              </button>
              <Link
                href="/demo"
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#181818]/20 bg-white px-5 text-[14px] font-semibold text-[#181818] hover:border-[#181818]/40 transition-colors"
              >
                Susun rute sendiri
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
            {filteredRoutes.map((route) => {
              const hasImage = Boolean(availableAssets[route.imageSrc]);
              const href = buildTemplateHref(route, applied.date, origin);

              const destHub = resolveDestinationHub(route.title);
              const originEst = origin
                ? (() => {
                    const corridor = analyzeRouteCorridor(origin, destHub);
                    return calculateOriginAwareTransportEstimate({
                      mode: corridor.recommendedMode,
                      origin,
                      destination: destHub,
                      pax: 1,
                      roundTrip: true,
                      fuelType: "pertamax",
                      efficiencyKmPerLiter: 12,
                      tollOneWayIdr: 0,
                    });
                  })()
                : null;

              const displayEstimate = originEst
                ? formatCompactRange(
                    route.estimateIdrMin + originEst.perPersonMinIdr,
                    route.estimateIdrMax + originEst.perPersonMaxIdr
                  )
                : route.estimateShort;
              const estimateCaption = origin
                ? `Termasuk est. berangkat dari ${origin.name}`
                : "Estimasi lokal di tujuan · belum termasuk tiket berangkat";

              return (
                <article
                  key={route.slug}
                  className="group flex flex-col overflow-hidden rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] transition-colors hover:border-[#181818]/30"
                >
                  <div
                    className="relative aspect-[16/10] w-full overflow-hidden"
                    style={{ backgroundImage: route.fallbackGradient }}
                  >
                    {hasImage ? (
                      <img
                        src={route.imageSrc}
                        alt={route.imageAlt}
                        width={640}
                        height={400}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="relative h-full w-full" aria-hidden="true">
                        <svg
                          viewBox="0 0 400 250"
                          preserveAspectRatio="none"
                          className="absolute inset-x-0 bottom-0 h-[55%] w-full opacity-35"
                        >
                          <path
                            d="M0 150 C80 120 140 80 215 110 C285 135 330 70 400 105 L400 250 L0 250 Z"
                            fill="#0e1a18"
                          />
                        </svg>
                        <div className="absolute inset-x-4 bottom-3 flex items-center justify-between text-[12px] font-medium text-white/90">
                          <span>{route.regionLabel}</span>
                          <span className="tabular-nums">{route.timezone}</span>
                        </div>
                      </div>
                    )}
                    <span className="absolute top-3 right-3 rounded-md bg-[#181818]/75 px-2.5 py-1 text-[12px] font-semibold text-white tabular-nums">
                      {route.durationLabel}
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-[18px] font-bold tracking-[-0.01em] text-[#181818]">
                          {route.title}
                        </h3>
                        <p className="mt-0.5 text-[13px] text-[#6B6B6B] tabular-nums">
                          {route.regionLabel} · {route.timezone} · {route.seasonHint}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3 text-[13px] text-[#6B6B6B] leading-relaxed">
                      {route.highlights.slice(0, 3).join(", ")}
                    </p>

                    <div className="mt-auto pt-4 border-t border-[#E6E2DA] flex items-end justify-between gap-3">
                      <div>
                        <p className="text-[16px] font-bold text-[#181818] tabular-nums">
                          {displayEstimate}
                        </p>
                        <p className="text-[11px] text-[#6B6B6B] leading-snug">
                          {estimateCaption}
                        </p>
                      </div>

                      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#14453D] whitespace-nowrap">
                        <CompassRouteGlyph className="w-3.5 h-3.5 shrink-0" />
                        <span>{route.style}</span>
                      </span>
                    </div>

                    <Link
                      href={href}
                      className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] px-4 text-[14px] font-semibold text-[#181818] hover:bg-[#181818] hover:text-white hover:border-[#181818] transition-colors"
                    >
                      Pakai rute ini
                    </Link>
                  </div>
                </article>
              );
            })}

            {/* Invite card to balance the 5-card layout on 3-column desktop */}
            {filteredRoutes.length === 5 && (
              <div className="flex flex-col justify-between rounded-2xl border border-dashed border-[#181818]/25 bg-[#F8F7F4] p-6">
                <div>
                  <span className="inline-block rounded-md bg-[#14453D]/10 px-2.5 py-1 text-[12px] font-semibold text-[#14453D]">
                    Rute kustom
                  </span>
                  <h3 className="mt-4 text-[19px] font-bold tracking-[-0.015em] text-[#181818]">
                    Punya tujuan lain di Indonesia?
                  </h3>
                  <p className="mt-2 text-[14px] text-[#6B6B6B] leading-relaxed">
                    Susun kota sendiri, pilih jumlah peserta, lalu hitung estimasi biaya dan patungan Rupiah langsung di browser.
                  </p>
                </div>
                <Link
                  href="/demo"
                  className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#181818] px-4 text-[14px] font-semibold text-white hover:bg-[#14453D] transition-colors"
                >
                  Susun dari awal
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
