"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { getAllDestinations } from "@/lib/data/destinations";
import type { BestTimeSlot, SpotCategory } from "@/lib/data/destinations/types";
import { formatRupiah } from "@/lib/split-bill";
import { ArrowRightGlyph, PinGlyph, SearchGlyph } from "./Icons";
import { HorizontalPillScroller } from "./HorizontalPillScroller";

const CATEGORIES: { key: SpotCategory; label: string; blurb: string }[] = [
  { key: "kuliner", label: "Kuliner", blurb: "Makanan legendaris, pasar malam & kopi lokal" },
  { key: "alam", label: "Alam", blurb: "Pantai, kawah vulkanik, danau & perbukitan" },
  { key: "wisata", label: "Wisata", blurb: "Taman rekreasi, tur perahu & ikon kota" },
  { key: "budaya", label: "Budaya", blurb: "Candi, keraton, desa adat & museum" },
  { key: "foto", label: "Foto", blurb: "Spot sunset, gardu pandang & arsitektur unik" },
  { key: "oleh_oleh", label: "Oleh-oleh", blurb: "Jajanan khas, kopi & kerajinan tangan" },
];

const BEST_TIME_LABELS: Record<BestTimeSlot, string> = {
  pagi: "Pagi",
  siang: "Siang",
  sore: "Sore",
  malam: "Malam",
};

function formatDurationShort(min: number): string {
  if (min < 60) return `${min} mnt`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h} jam` : `${h}j ${m}m`;
}

export function SpotCategoryExplorer() {
  const destinations = useMemo(() => getAllDestinations(), []);
  const [activeCat, setActiveCat] = useState<SpotCategory>("kuliner");
  const [genzOnly, setGenzOnly] = useState(false);
  const [citySlug, setCitySlug] = useState<string>("semua");
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);

  const flatSpots = useMemo(
    () =>
      destinations.flatMap((dest) =>
        dest.spots.map((spot) => ({
          ...spot,
          destSlug: dest.slug,
          destName: dest.name,
          destProvince: dest.province,
          recommendedDays: dest.recommended_days[0] ?? 3,
        }))
      ),
    [destinations]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<SpotCategory, number> = {
      wisata: 0,
      kuliner: 0,
      alam: 0,
      budaya: 0,
      foto: 0,
      oleh_oleh: 0,
    };
    for (const spot of flatSpots) {
      counts[spot.category] += 1;
    }
    return counts;
  }, [flatSpots]);

  const filteredSpots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flatSpots.filter((spot) => {
      if (spot.category !== activeCat) return false;
      if (genzOnly && !spot.is_genz_pick && !spot.vibe_tags.includes("kekinian")) {
        return false;
      }
      if (citySlug !== "semua" && spot.destSlug !== citySlug) return false;
      if (q) {
        const freeTag = spot.ticket_idr === 0 ? "gratis free" : "";
        const hay =
          `${spot.name} ${spot.destName} ${spot.area_cluster} ${spot.short_desc} ${spot.insider_tip} ${spot.price_note} ${spot.best_time} ${freeTag}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [flatSpots, activeCat, genzOnly, citySlug, search]);

  const genzTotalCount = useMemo(
    () =>
      flatSpots.filter(
        (s) => s.category === activeCat && (s.is_genz_pick || s.vibe_tags.includes("kekinian"))
      ).length,
    [flatSpots, activeCat]
  );

  const visibleSpots = showAll ? filteredSpots : filteredSpots.slice(0, 9);
  const activeMeta =
    CATEGORIES.find((c) => c.key === activeCat) ?? CATEGORIES[0];

  return (
    <section
      id="jelajah-spot"
      aria-labelledby="heading-jelajah-spot"
      className="bg-[#F8F7F4] border-b border-[#E6E2DA] py-14 md:py-20"
    >
      <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#B14D31] tabular-nums">
              {flatSpots.length} Spot Nyata Terkurasi · 6 Kategori Lengkap
            </p>
            <h2
              id="heading-jelajah-spot"
              className="mt-1.5 font-bold text-[#181818] tracking-[-0.025em] leading-[1.15]"
              style={{ fontSize: "clamp(1.6rem, 2.7vw, 2.15rem)" }}
            >
              Jelajah spot per kategori
            </h2>
            <p className="mt-2 text-[15px] text-[#6B6B6B] max-w-[580px]">
              Cari inspirasi kuliner, alam, spot foto sunset, hingga oleh-oleh sebelum menyusun jadwal. Klik satu tempat untuk langsung membuka rencananya.
            </p>
          </div>
          <div className="text-[13px] font-medium text-[#6B6B6B] tabular-nums shrink-0">
            Menampilkan{" "}
            <strong className="text-[#181818]">{visibleSpots.length}</strong>{" "}
            dari {filteredSpots.length} spot {activeMeta.label.toLowerCase()}
          </div>
        </div>

        {/* Category tabs with real counts + City filter + Search */}
        <div className="mt-7 rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-3.5 sm:p-4 space-y-3 min-w-0 max-w-full">
          <HorizontalPillScroller
            role="tablist"
            ariaLabel="Filter spot berdasarkan kategori"
            fadeColor="#FFFFFF"
            activeKey={`${genzOnly}-${activeCat}`}
            trackClassName="gap-1.5"
          >
            <button
              type="button"
              aria-pressed={genzOnly}
              onClick={() => {
                setGenzOnly((prev) => !prev);
                setShowAll(false);
              }}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13px] font-bold transition-colors whitespace-nowrap tabular-nums ${
                genzOnly
                  ? "border-[#C45C3E] bg-[#C45C3E] text-white"
                  : "border-[#C45C3E]/40 bg-[#C45C3E]/10 text-[#C45C3E] hover:bg-[#C45C3E]/20"
              }`}
            >
              <span>✨ Lagi Hits / Gen Z</span>
              <span>({genzTotalCount})</span>
            </button>

            {CATEGORIES.map((cat) => {
              const active = activeCat === cat.key;
              return (
                <button
                  key={cat.key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    setActiveCat(cat.key);
                    setShowAll(false);
                  }}
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-[13px] font-semibold transition-colors whitespace-nowrap tabular-nums ${
                    active
                      ? "border-[#14453D] bg-[#14453D] text-white"
                      : "border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#14453D]/40"
                  }`}
                >
                  <span>{cat.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-[#E6E2DA]/80 text-[#181818]"
                    }`}
                  >
                    {categoryCounts[cat.key]}
                  </span>
                </button>
              );
            })}
          </HorizontalPillScroller>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_260px] gap-2.5 pt-2 border-t border-[#E6E2DA]/80">
            <div className="relative">
              <SearchGlyph className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6B6B6B]" />
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setShowAll(false);
                }}
                placeholder='Cari spot, mis. "sunset", "bakso", "gratis"...'
                aria-label="Cari spot wisata"
                className="min-h-[40px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] pl-10 pr-4 text-[13px] text-[#181818] placeholder:text-[#6B6B6B]"
              />
            </div>

            <select
              aria-label="Filter berdasarkan kota tujuan"
              value={citySlug}
              onChange={(event) => {
                setCitySlug(event.target.value);
                setShowAll(false);
              }}
              className="min-h-[40px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[13px] font-medium text-[#181818]"
            >
              <option value="semua">Semua Kota (20 destinasi)</option>
              {destinations.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name} ({d.spots.filter((s) => s.category === activeCat).length})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Spots grid */}
        {visibleSpots.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#E6E2DA] bg-[#FFFFFF] px-6 py-10 text-center">
            <p className="text-[15px] font-semibold text-[#181818]">
              Spot tidak ditemukan untuk kombinasi filter ini.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setCitySlug("semua");
              }}
              className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#181818] px-5 text-[13px] font-semibold text-white hover:bg-[#14453D]"
            >
              Reset filter spot
            </button>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleSpots.map((spot) => {
              const vibeParam = spot.is_genz_pick
                ? "kekinian"
                : spot.category === "kuliner"
                ? "kuliner"
                : "rekomendasi";
              const href = `/demo?to=${encodeURIComponent(spot.destSlug)}&days=${spot.recommendedDays}&pax=2&stay=budget&vibe=${vibeParam}`;

              return (
                <article
                  key={spot.id}
                  className="flex flex-col rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-4 hover:border-[#14453D]/45 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#F8F7F4] border border-[#E6E2DA] px-2 py-0.5 text-[11px] font-semibold text-[#181818]">
                      <PinGlyph className="w-3 h-3 text-[#14453D]" />
                      <span className="truncate max-w-[140px]">{spot.destName}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {spot.is_genz_pick && (
                        <span className="rounded-md bg-[#181818] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                          Gen Z Pick
                        </span>
                      )}
                      <span className="shrink-0 text-[12px] font-bold text-[#14453D] tabular-nums">
                        {spot.ticket_idr + spot.activity_addon_idr + spot.avg_spend_idr === 0
                          ? "Gratis"
                          : `Est. ${formatRupiah(spot.ticket_idr + spot.activity_addon_idr + spot.avg_spend_idr)}`}
                      </span>
                    </div>
                  </div>

                  <h3 className="mt-2.5 text-[15px] font-bold text-[#181818] leading-snug">
                    {spot.name}
                  </h3>
                  <p className="mt-0.5 text-[11px] font-medium text-[#6B6B6B] tabular-nums">
                    {spot.area_cluster} · {BEST_TIME_LABELS[spot.best_time]} ·{" "}
                    {formatDurationShort(spot.duration_min)}
                  </p>

                  <p className="mt-2 text-[13px] text-[#6B6B6B] leading-relaxed line-clamp-2">
                    {spot.short_desc}
                  </p>

                  <p className="mt-2 text-[11px] font-semibold text-[#14453D] tabular-nums">
                    {spot.price_note}
                  </p>

                  <p className="mt-1.5 rounded-lg bg-[#F8F7F4] px-2.5 py-1.5 text-[11px] text-[#181818] leading-snug">
                    <strong className="text-[#B14D31]">Tips:</strong>{" "}
                    {spot.insider_tip}
                  </p>

                  <div className="mt-auto pt-3 mt-3 border-t border-[#E6E2DA] flex items-center justify-between gap-2">
                    <span className="text-[11px] text-[#6B6B6B]">
                      {spot.destProvince}
                    </span>
                    <Link
                      href={href}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-[#181818] px-3.5 text-[12px] font-semibold text-white hover:bg-[#14453D] transition-colors whitespace-nowrap"
                    >
                      <span>Susun di {spot.destName.split(" ")[0]}</span>
                      <ArrowRightGlyph className="w-3 h-3" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {filteredSpots.length > 9 && (
          <div className="mt-7 text-center">
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#181818]/25 bg-[#FFFFFF] px-6 text-[13px] font-semibold text-[#181818] hover:bg-[#181818] hover:text-white transition-colors"
            >
              {showAll
                ? "Tampilkan lebih ringkas"
                : `Lihat semua ${filteredSpots.length} spot ${activeMeta.label.toLowerCase()}`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
