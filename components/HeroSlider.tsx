"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { findDestinationByKabOrName } from "@/lib/data/destinations";
import { resolveDestinationHub, type OriginHub } from "@/lib/data/origin-hubs";
import { HERO_SLIDES } from "@/lib/data/route-templates";
import type { TripVibe } from "@/lib/itinerary-generator";
import {
  loadSavedOrigin,
  pushRecentLocation,
  saveOriginPreference,
} from "@/lib/storage/origin-preference";
import type { StayStyle, TripOrigin } from "@/lib/types/trip";
import {
  ArrowRightGlyph,
  ChevronDownGlyph,
  MinusGlyph,
  PauseGlyph,
  PinGlyph,
  PlayGlyph,
  PlusGlyph,
  SwapGlyph,
} from "./Icons";
import { LocationPicker, type PickerHub } from "./OriginSelector";

const SLIDE_INTERVAL_MS = 6500;

const DURATION_CHIPS = [
  { days: 1, label: "1H" },
  { days: 2, label: "2H1M" },
  { days: 3, label: "3H2M" },
  { days: 4, label: "4H3M" },
  { days: 5, label: "5H4M" },
  { days: 7, label: "7H6M" },
];

const STAY_OPTIONS: { value: StayStyle; label: string; hint: string }[] = [
  { value: "backpacker", label: "Hemat / Hostel", hint: "Penginapan super hemat" },
  { value: "budget", label: "Budget", hint: "Hotel bintang 2–3 pilihan" },
  { value: "mid", label: "Nyaman", hint: "Hotel bintang 3–4 strategis" },
  { value: "resort", label: "Sultan / Resort", hint: "Villa & resort terbaik" },
];

const VIBE_OPTIONS: { value: TripVibe; label: string }[] = [
  { value: "rekomendasi", label: "Rekomendasi" },
  { value: "kekinian", label: "Kekinian / Gen Z" },
  { value: "santai", label: "Santai" },
  { value: "kuliner", label: "Kuliner" },
  { value: "keluarga", label: "Keluarga" },
  { value: "padat", label: "Padat" },
  { value: "hemat", label: "Hemat" },
];

type HeroPopoverKey = "origin" | "dest" | "days" | "pax" | "style" | null;

function subscribeReducedMotion(callback: () => void) {
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  mediaQuery.addEventListener("change", callback);
  return () => mediaQuery.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function formatDurationBadge(days: number): string {
  const nights = Math.max(0, days - 1);
  return nights > 0 ? `${days}H${nights}M` : "1 hari";
}

interface HeroSliderProps {
  availableAssets: Record<string, boolean>;
}

export function HeroSlider({ availableAssets }: HeroSliderProps) {
  const router = useRouter();
  const barRef = useRef<HTMLFormElement>(null);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocusInside, setIsFocusInside] = useState(false);
  const [isUserPaused, setIsUserPaused] = useState(false);
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    getReducedMotionSnapshot,
    () => false
  );

  const [origin, setOrigin] = useState<TripOrigin | null>(null);
  const [destHub, setDestHub] = useState<PickerHub | null>(null);
  const [days, setDays] = useState(3);
  const [pax, setPax] = useState(2);
  const [stay, setStay] = useState<StayStyle>("mid");
  const [vibe, setVibe] = useState<TripVibe>("rekomendasi");
  const [openPopover, setOpenPopover] = useState<HeroPopoverKey>(null);
  const [swapRotated, setSwapRotated] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const saved = loadSavedOrigin();
      if (saved) setOrigin(saved);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  // Close compact Hero popovers when clicking outside the search bar or pressing Escape.
  useEffect(() => {
    if (!openPopover || openPopover === "origin" || openPopover === "dest") {
      return;
    }
    const onOutside = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenPopover(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenPopover(null);
      }
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openPopover]);

  const isPaused =
    isHovered || isFocusInside || isUserPaused || prefersReducedMotion;

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const activeSlide = HERO_SLIDES[activeIndex];
  const isSameCity = Boolean(origin && destHub && origin.code === destHub.code);
  const activeStayOption =
    STAY_OPTIONS.find((item) => item.value === stay) ?? STAY_OPTIONS[2];
  const activeVibeOption =
    VIBE_OPTIONS.find((item) => item.value === vibe) ?? VIBE_OPTIONS[0];

  const handleSwap = () => {
    if (!origin && !destHub) return;
    const nextOrigin = destHub;
    const nextDest = origin as PickerHub | null;
    setOrigin(nextOrigin);
    setDestHub(nextDest);
    saveOriginPreference(nextOrigin as OriginHub | null);
    if (nextDest) {
      pushRecentLocation("destination", nextDest as OriginHub);
    }
    setSwapRotated((prev) => !prev);
    setValidationError(null);
  };

  const handleOriginPick = (picked: PickerHub) => {
    if (destHub && picked.code === destHub.code) {
      setValidationError("Kota asal dan tujuan tidak boleh sama.");
      return;
    }
    setValidationError(null);
    if (!destHub) {
      window.setTimeout(() => setOpenPopover("dest"), 120);
    }
  };

  const handleDestPick = (picked: PickerHub) => {
    if (origin && picked.code === origin.code) {
      setValidationError("Kota asal dan tujuan tidak boleh sama.");
      return;
    }
    setValidationError(null);
    const matched = findDestinationByKabOrName(picked.curatedSlug ?? picked.name);
    if (matched && matched.recommended_days.length > 0) {
      setDays(matched.recommended_days[0]);
    }
    window.setTimeout(() => setOpenPopover("days"), 120);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSameCity) {
      setValidationError("Pilih kota tujuan yang berbeda dari kota asal.");
      return;
    }

    const fallbackDest = resolveDestinationHub(activeSlide.defaultDestination);
    const chosenDestParam =
      destHub?.curatedSlug ?? destHub?.name ?? activeSlide.defaultDestination;

    if (origin && !destHub && origin.code === fallbackDest.code) {
      setValidationError("Pilih kota tujuan yang berbeda dari kota asal.");
      setOpenPopover("dest");
      return;
    }

    setValidationError(null);
    setOpenPopover(null);

    const params = new URLSearchParams();
    if (origin) {
      params.set("from", origin.code);
      params.set("fromName", origin.name);
      params.set("fromTz", origin.timezone);
    }
    params.set("to", chosenDestParam);
    params.set("days", String(days));
    params.set("pax", String(pax));
    params.set("stay", stay);
    params.set("vibe", vibe);
    router.push(`/demo?${params.toString()}`);
  };

  return (
    <section
      aria-label="Sorotan destinasi Nusantara"
      className="relative w-full min-h-[640px] md:min-h-[680px] lg:h-[86dvh] lg:max-h-[820px] flex flex-col justify-between bg-[#232524]"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocusInside(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocusInside(false);
        }
      }}
    >
      {/* Background slides — overflow-hidden isolated strictly here so dropdowns never clip */}
      <div className="absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        {HERO_SLIDES.map((slide, idx) => {
          const isActive = idx === activeIndex;
          const hasImage = Boolean(availableAssets[slide.imageSrc]);

          return (
            <div
              key={slide.id}
              className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                isActive ? "opacity-100 z-[1]" : "opacity-0 z-0"
              }`}
              style={{ backgroundImage: slide.fallbackGradient }}
            >
              {hasImage ? (
                <img
                  src={slide.imageSrc}
                  alt={slide.imageAlt}
                  width={1920}
                  height={1080}
                  loading={idx === 0 ? "eager" : "lazy"}
                  fetchPriority={idx === 0 ? "high" : "auto"}
                  decoding={idx === 0 ? "sync" : "async"}
                  className={`h-full w-full object-cover object-center ${
                    isActive && !prefersReducedMotion
                      ? "hero-slide-active-image"
                      : ""
                  } ${isPaused ? "hero-slide-paused" : ""}`}
                />
              ) : (
                <div
                  className={`relative h-full w-full overflow-hidden ${
                    isActive && !prefersReducedMotion
                      ? "hero-slide-active-image"
                      : ""
                  } ${isPaused ? "hero-slide-paused" : ""}`}
                >
                  <div
                    className="absolute inset-x-0 top-[14%] h-[42%] opacity-40"
                    style={{
                      background:
                        "radial-gradient(ellipse 68% 55% at 50% 42%, rgba(248, 244, 232, 0.34) 0%, rgba(248, 244, 232, 0) 72%)",
                    }}
                  />
                  <svg
                    viewBox="0 0 1440 420"
                    preserveAspectRatio="none"
                    className="absolute inset-x-0 bottom-0 h-[58%] w-full"
                  >
                    <path
                      d="M0 280 C180 230 290 190 460 220 C610 245 710 110 890 145 C1070 180 1200 125 1440 190 L1440 420 L0 420 Z"
                      fill={slide.ridgeColorBack}
                    />
                    <path
                      d="M0 320 C210 270 360 315 560 250 C760 185 880 275 1080 230 C1230 195 1350 255 1440 240 L1440 420 L0 420 Z"
                      fill={slide.ridgeColorFront}
                    />
                  </svg>
                </div>
              )}
            </div>
          );
        })}

        {/* Dark linear scrims top and bottom plus gentle center vignette for WCAG contrast */}
        <div
          className="absolute inset-0 z-[2]"
          style={{
            background:
              "linear-gradient(180deg, rgba(16,18,17,0.60) 0%, rgba(16,18,17,0.34) 38%, rgba(16,18,17,0.42) 66%, rgba(16,18,17,0.72) 100%)",
          }}
        />
      </div>

      {/* Top row: location badge + interactive pagination dots (under floating navbar) */}
      <div className="relative z-10 w-full max-w-[1220px] mx-auto px-4 sm:px-6 lg:px-8 pt-20 md:pt-24 flex justify-end">
        <div className="flex flex-col items-end gap-2">
          <div
            className="inline-flex items-center gap-1.5 rounded-full bg-[#181818]/45 backdrop-blur-md border border-white/25 px-3.5 py-1.5 text-[12px] sm:text-[13px] font-medium text-white"
            aria-live="polite"
          >
            <PinGlyph className="w-3.5 h-3.5 shrink-0 text-white/90" />
            <span>{activeSlide.location}</span>
            <span aria-hidden="true" className="text-white/60">
              ·
            </span>
            <span className="tabular-nums">
              {activeSlide.localTime} {activeSlide.timezone}
            </span>
          </div>

          <div className="flex items-center gap-2 pr-1">
            <div
              className="flex items-center gap-1"
              role="group"
              aria-label="Pilih slide lanskap"
            >
              {HERO_SLIDES.map((slide, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Tampilkan ${slide.location}`}
                    aria-pressed={isActive}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full hover:bg-white/15 transition-colors"
                  >
                    <span
                      className={`block rounded-full transition-all duration-200 ${
                        isActive
                          ? "h-2 w-5 bg-white"
                          : "h-2 w-2 bg-white/55 hover:bg-white/85"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setIsUserPaused((prev) => !prev)}
              aria-label={
                isUserPaused
                  ? "Lanjutkan pergantian slide otomatis"
                  : "Jeda pergantian slide otomatis"
              }
              aria-pressed={isUserPaused}
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#181818]/45 border border-white/25 text-white hover:bg-[#181818]/70 transition-colors"
            >
              {isUserPaused || prefersReducedMotion ? (
                <PlayGlyph className="w-3 h-3" />
              ) : (
                <PauseGlyph className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Center headline */}
      <div className="relative z-10 w-full max-w-[920px] mx-auto px-4 sm:px-6 text-center py-6 md:py-10">
        <h1
          className="font-extrabold text-white tracking-[-0.03em] leading-[1.06]"
          style={{
            fontSize: "clamp(2.35rem, 5.6vw, 4.45rem)",
            textShadow: "0 2px 24px rgba(0, 0, 0, 0.35)",
          }}
        >
          Jelajah, lebih terarah.
        </h1>
        <p
          className="mt-4 mx-auto max-w-[580px] text-white/95 font-medium leading-[1.45]"
          style={{
            fontSize: "clamp(1rem, 1.65vw, 1.25rem)",
            textShadow: "0 1px 14px rgba(0, 0, 0, 0.45)",
          }}
        >
          Pilih dari mana ke mana, langsung dapat jadwal harian searah, rekomendasi spot, dan estimasi biaya rinci.
        </p>
      </div>

      {/* Bottom translucent glass quick-start bar */}
      <div className="relative z-30 w-full max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 pb-6 md:pb-8 lg:pb-10">
        <form
          ref={barRef}
          onSubmit={handleSubmit}
          aria-label="Mulai menyusun perjalanan cepat"
          className="rounded-2xl md:rounded-[20px] bg-[#181818]/52 backdrop-blur-xl border border-white/25 p-3 md:p-2.5 shadow-xl"
        >
          <div className="grid grid-cols-1 lg:grid-cols-[2.2fr_0.65fr_0.65fr_0.95fr_auto] gap-2 lg:gap-0 lg:items-center">
            {/* Origin + Swap + Destination block */}
            <div className="relative grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-1 lg:border-r lg:border-white/20 lg:pr-2">
              <div className="px-3 py-2 lg:px-3.5 lg:py-2 rounded-xl bg-white/[0.06] sm:bg-transparent">
                <LocationPicker
                  id="hero-from"
                  mode="origin"
                  label="Berangkat dari"
                  value={origin}
                  onChange={(next) => {
                    setOrigin(next);
                    setValidationError(null);
                  }}
                  onPick={handleOriginPick}
                  enableRemoteSearch={false}
                  variant="hero"
                  placeholder="Pilih kota asal..."
                  showSubBadge
                  open={openPopover === "origin"}
                  onOpenChange={(nextOpen) =>
                    setOpenPopover(nextOpen ? "origin" : null)
                  }
                />
              </div>

              <div className="hidden sm:flex items-center justify-center">
                <button
                  type="button"
                  onClick={handleSwap}
                  aria-label="Tukar kota asal dan tujuan"
                  title="Tukar arah"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/15 text-white hover:bg-white hover:text-[#181818] active:scale-95 transition-all"
                >
                  <SwapGlyph
                    className={`w-4 h-4 transition-transform duration-300 ${
                      swapRotated ? "rotate-180" : "rotate-0"
                    }`}
                  />
                </button>
              </div>

              {/* Mobile floating swap button */}
              <button
                type="button"
                onClick={handleSwap}
                aria-label="Tukar kota asal dan tujuan"
                className="sm:hidden absolute right-3 top-1/2 -translate-y-1/2 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/35 bg-[#181818]/80 text-white shadow-md backdrop-blur-md active:scale-95 transition-all"
              >
                <SwapGlyph
                  className={`w-4 h-4 rotate-90 transition-transform duration-300 ${
                    swapRotated ? "rotate-[270deg]" : "rotate-90"
                  }`}
                />
              </button>

              <div className="px-3 py-2 lg:px-3.5 lg:py-2 rounded-xl bg-white/[0.06] sm:bg-transparent">
                <LocationPicker
                  id="hero-to"
                  mode="destination"
                  label="Tujuan"
                  value={destHub}
                  onChange={(next) => {
                    setDestHub(next as PickerHub | null);
                    setValidationError(null);
                  }}
                  onPick={handleDestPick}
                  enableRemoteSearch={false}
                  variant="hero"
                  placeholder={activeSlide.defaultDestination}
                  align="right"
                  showSubBadge
                  open={openPopover === "dest"}
                  onOpenChange={(nextOpen) =>
                    setOpenPopover(nextOpen ? "dest" : null)
                  }
                />
              </div>
            </div>

            {/* Secondary controls: Durasi, Peserta, Gaya */}
            <div className="grid grid-cols-3 lg:contents gap-2">
              {/* Durasi popover (1-7 hari) */}
              <div className="relative px-3 py-2 lg:px-3.5 lg:py-2 rounded-xl bg-white/[0.06] lg:bg-transparent lg:rounded-none lg:border-r lg:border-white/20">
                <span className="block text-[12px] font-semibold text-white/90">
                  Durasi
                </span>
                <button
                  type="button"
                  aria-expanded={openPopover === "days"}
                  onClick={() =>
                    setOpenPopover((prev) => (prev === "days" ? null : "days"))
                  }
                  className="mt-0.5 flex w-full items-center justify-between gap-1 text-left text-[14px] font-semibold text-white tabular-nums rounded"
                >
                  <span className="truncate">{formatDurationBadge(days)}</span>
                  <ChevronDownGlyph className="w-3.5 h-3.5 shrink-0 text-white/75" />
                </button>

                {openPopover === "days" && (
                  <div className="absolute left-0 top-full mt-2.5 w-[264px] z-[70] rounded-2xl border border-[#E6E2DA] bg-[#FFFFFF] p-4 text-[#181818] shadow-[0_20px_50px_rgba(24,24,24,0.18)]">
                    <p className="text-[12px] font-semibold text-[#6B6B6B]">
                      Pilih cepat (1–7 hari)
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {DURATION_CHIPS.map((chip) => {
                        const active = days === chip.days;
                        return (
                          <button
                            key={chip.days}
                            type="button"
                            onClick={() => {
                              setDays(chip.days);
                              setOpenPopover(null);
                            }}
                            className={`min-h-[34px] rounded-full border px-3 text-[12px] font-semibold tabular-nums transition-colors ${
                              active
                                ? "border-[#14453D] bg-[#14453D] text-white"
                                : "border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#14453D]/40"
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#E6E2DA] flex items-center justify-between">
                      <div>
                        <p className="text-[13px] font-semibold text-[#181818]">
                          Atur hari
                        </p>
                        <p className="text-[11px] text-[#6B6B6B] tabular-nums">
                          {formatDurationBadge(days)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Kurangi jumlah hari"
                          disabled={days <= 1}
                          onClick={() => setDays((d) => Math.max(1, d - 1))}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#181818]/40 disabled:opacity-40"
                        >
                          <MinusGlyph className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-[14px] font-bold tabular-nums">
                          {days}
                        </span>
                        <button
                          type="button"
                          aria-label="Tambah jumlah hari"
                          disabled={days >= 7}
                          onClick={() => setDays((d) => Math.min(7, d + 1))}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#181818]/40 disabled:opacity-40"
                        >
                          <PlusGlyph className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Peserta stepper popover */}
              <div className="relative px-3 py-2 lg:px-3.5 lg:py-2 rounded-xl bg-white/[0.06] lg:bg-transparent lg:rounded-none lg:border-r lg:border-white/20">
                <span className="block text-[12px] font-semibold text-white/90">
                  Peserta
                </span>
                <button
                  type="button"
                  aria-expanded={openPopover === "pax"}
                  onClick={() =>
                    setOpenPopover((prev) => (prev === "pax" ? null : "pax"))
                  }
                  className="mt-0.5 flex w-full items-center justify-between gap-1 text-left text-[14px] font-semibold text-white tabular-nums rounded"
                >
                  <span className="truncate">{pax} org</span>
                  <ChevronDownGlyph className="w-3.5 h-3.5 shrink-0 text-white/75" />
                </button>

                {openPopover === "pax" && (
                  <div className="absolute left-1/2 -translate-x-1/2 lg:left-0 lg:translate-x-0 top-full mt-2.5 w-[230px] z-[70] rounded-2xl border border-[#E6E2DA] bg-[#FFFFFF] p-4 text-[#181818] shadow-[0_20px_50px_rgba(24,24,24,0.18)]">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold text-[#181818]">
                          Jumlah peserta
                        </p>
                        <p className="text-[11px] text-[#6B6B6B]">
                          1 hingga 12 orang
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label="Kurangi peserta"
                          disabled={pax <= 1}
                          onClick={() => setPax((p) => Math.max(1, p - 1))}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#181818]/40 disabled:opacity-40"
                        >
                          <MinusGlyph className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center text-[14px] font-bold tabular-nums">
                          {pax}
                        </span>
                        <button
                          type="button"
                          aria-label="Tambah peserta"
                          disabled={pax >= 12}
                          onClick={() => setPax((p) => Math.min(12, p + 1))}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#181818]/40 disabled:opacity-40"
                        >
                          <PlusGlyph className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Gaya (Menginap + Ritme Liburan) popover */}
              <div className="relative px-3 py-2 lg:px-3.5 lg:py-2 rounded-xl bg-white/[0.06] lg:bg-transparent lg:rounded-none">
                <span className="block text-[12px] font-semibold text-white/90">
                  Gaya
                </span>
                <button
                  type="button"
                  aria-expanded={openPopover === "style"}
                  onClick={() =>
                    setOpenPopover((prev) => (prev === "style" ? null : "style"))
                  }
                  className="mt-0.5 flex w-full items-center justify-between gap-1 text-left text-[14px] font-semibold text-white rounded"
                >
                  <span className="truncate">
                    {activeStayOption.label.split(" /")[0]} ·{" "}
                    {activeVibeOption.label}
                  </span>
                  <ChevronDownGlyph className="w-3.5 h-3.5 shrink-0 text-white/75" />
                </button>

                {openPopover === "style" && (
                  <div className="absolute right-0 top-full mt-2.5 w-[290px] sm:w-[310px] z-[70] rounded-2xl border border-[#E6E2DA] bg-[#FFFFFF] p-4 text-[#181818] shadow-[0_20px_50px_rgba(24,24,24,0.18)] space-y-4">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B6B6B]">
                        Kelas Penginapan
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        {STAY_OPTIONS.map((opt) => {
                          const active = stay === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setStay(opt.value)}
                              className={`rounded-xl border px-2.5 py-2 text-left transition-colors ${
                                active
                                  ? "border-[#14453D] bg-[#14453D] text-white"
                                  : "border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#14453D]/40"
                              }`}
                            >
                              <span className="block text-[12px] font-semibold leading-snug">
                                {opt.label}
                              </span>
                              <span
                                className={`block text-[10px] leading-snug mt-0.5 ${
                                  active ? "text-white/80" : "text-[#6B6B6B]"
                                }`}
                              >
                                {opt.hint}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#E6E2DA]">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B6B6B]">
                        Gaya Liburan
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {VIBE_OPTIONS.map((opt) => {
                          const active = vibe === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setVibe(opt.value);
                                setOpenPopover(null);
                              }}
                              className={`min-h-[32px] rounded-full border px-3 text-[12px] font-semibold transition-colors ${
                                active
                                  ? "border-[#181818] bg-[#181818] text-white"
                                  : "border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#181818]/40"
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="pt-1 lg:pt-0 lg:pl-2">
              <button
                type="submit"
                disabled={isSameCity}
                className="inline-flex w-full lg:w-auto min-h-[48px] items-center justify-center gap-2 rounded-full bg-white px-5 text-[14px] font-bold text-[#181818] hover:bg-[#F8F7F4] active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all whitespace-nowrap"
              >
                <span>Buatkan Rencana &amp; Estimasi</span>
                <ArrowRightGlyph className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>

          {(isSameCity || validationError) && (
            <p
              role="alert"
              className="mt-2 rounded-xl bg-[#B14D31]/90 px-3.5 py-2 text-[12px] font-semibold text-white"
            >
              {validationError ?? "Kota asal dan tujuan tidak boleh sama."}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}
