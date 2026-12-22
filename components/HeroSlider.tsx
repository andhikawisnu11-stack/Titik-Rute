"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { HERO_SLIDES } from "@/lib/data/route-templates";
import { loadSavedOrigin } from "@/lib/storage/origin-preference";
import type { TripOrigin } from "@/lib/types/trip";
import { ArrowRightGlyph, PauseGlyph, PinGlyph, PlayGlyph } from "./Icons";
import { OriginSelector } from "./OriginSelector";

const SLIDE_INTERVAL_MS = 6500;

function subscribeReducedMotion(callback: () => void) {
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  mediaQuery.addEventListener("change", callback);
  return () => mediaQuery.removeEventListener("change", callback);
}

function getReducedMotionSnapshot() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface HeroSliderProps {
  availableAssets: Record<string, boolean>;
}

export function HeroSlider({ availableAssets }: HeroSliderProps) {
  const router = useRouter();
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
  const [destination, setDestination] = useState("");
  const [days, setDays] = useState("4");
  const [pax, setPax] = useState("4");
  const [stay, setStay] = useState("mid");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const saved = loadSavedOrigin();
      if (saved) setOrigin(saved);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const isPaused = isHovered || isFocusInside || isUserPaused || prefersReducedMotion;

  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const activeSlide = HERO_SLIDES[activeIndex];

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const params = new URLSearchParams();
    if (origin) {
      params.set("from", origin.code);
      params.set("fromName", origin.name);
      params.set("fromTz", origin.timezone);
    }
    const chosenDestination = destination.trim() || activeSlide.defaultDestination;
    params.set("to", chosenDestination);
    params.set("days", days);
    params.set("pax", pax);
    params.set("stay", stay);
    router.push(`/demo?${params.toString()}`);
  };

  return (
    <section
      aria-label="Sorotan destinasi Nusantara"
      className="relative w-full min-h-[620px] md:min-h-[680px] lg:h-[86dvh] lg:max-h-[820px] flex flex-col justify-between overflow-x-clip bg-[#232524]"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocusInside(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocusInside(false);
        }
      }}
    >
      {/* Background slides with local photo or atmospheric landscape fallback */}
      <div className="absolute inset-0 z-0" aria-hidden="true">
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
      <div className="relative z-10 w-full max-w-[920px] mx-auto px-4 sm:px-6 text-center py-8 md:py-12">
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
          className="mt-4 mx-auto max-w-[560px] text-white/95 font-medium leading-[1.45]"
          style={{
            fontSize: "clamp(1rem, 1.65vw, 1.25rem)",
            textShadow: "0 1px 14px rgba(0, 0, 0, 0.45)",
          }}
        >
          Itinerary multi-kota, split bill Rupiah, dan peta Nusantara.
        </p>
      </div>

      {/* Bottom translucent glass quick-start bar */}
      <div className="relative z-10 w-full max-w-[1140px] mx-auto px-4 sm:px-6 lg:px-8 pb-6 md:pb-8 lg:pb-10">
        <form
          onSubmit={handleSubmit}
          aria-label="Mulai menyusun perjalanan cepat"
          className="rounded-2xl md:rounded-[20px] bg-[#181818]/45 backdrop-blur-xl border border-white/25 p-3 md:p-2.5 shadow-lg"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.15fr_1.15fr_0.75fr_0.7fr_0.85fr_auto] gap-2 lg:gap-0 lg:items-center">
            <div className="px-3 py-2 lg:px-4 lg:py-2 lg:border-r lg:border-white/20">
              <OriginSelector
                id="hero-from"
                label="Berangkat dari"
                value={origin}
                onChange={setOrigin}
                mode="local"
                variant="hero"
                placeholder="Pilih kota asal..."
              />
            </div>

            <div className="px-3 py-2 lg:px-4 lg:py-2 lg:border-r lg:border-white/20">
              <label
                htmlFor="hero-to"
                className="block text-[12px] font-semibold text-white/90"
              >
                Tujuan
              </label>
              <input
                id="hero-to"
                name="to"
                type="text"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                placeholder="Bajo / Bali / Jogja"
                className="mt-0.5 w-full bg-transparent text-[14px] font-medium text-white placeholder:text-white/70 focus-visible:outline-white rounded"
              />
            </div>

            <div className="px-3 py-2 lg:px-4 lg:py-2 lg:border-r lg:border-white/20">
              <label
                htmlFor="hero-days"
                className="block text-[12px] font-semibold text-white/90"
              >
                Durasi
              </label>
              <select
                id="hero-days"
                name="days"
                value={days}
                onChange={(event) => setDays(event.target.value)}
                className="mt-0.5 w-full bg-transparent text-[14px] font-medium text-white focus-visible:outline-white rounded"
              >
                <option value="2" className="text-[#181818] bg-white">
                  2 hari (Weekend)
                </option>
                <option value="3" className="text-[#181818] bg-white">
                  3 hari 2 malam
                </option>
                <option value="4" className="text-[#181818] bg-white">
                  4 hari 3 malam
                </option>
                <option value="5" className="text-[#181818] bg-white">
                  5 hari 4 malam
                </option>
                <option value="7" className="text-[#181818] bg-white">
                  7 hari 6 malam
                </option>
              </select>
            </div>

            <div className="px-3 py-2 lg:px-4 lg:py-2 lg:border-r lg:border-white/20">
              <label
                htmlFor="hero-pax"
                className="block text-[12px] font-semibold text-white/90"
              >
                Peserta
              </label>
              <select
                id="hero-pax"
                name="pax"
                value={pax}
                onChange={(event) => setPax(event.target.value)}
                className="mt-0.5 w-full bg-transparent text-[14px] font-medium text-white focus-visible:outline-white rounded"
              >
                <option value="1" className="text-[#181818] bg-white">
                  1 orang (Solo)
                </option>
                <option value="2" className="text-[#181818] bg-white">
                  2 orang
                </option>
                <option value="4" className="text-[#181818] bg-white">
                  4 teman
                </option>
                <option value="6" className="text-[#181818] bg-white">
                  6 teman
                </option>
                <option value="8" className="text-[#181818] bg-white">
                  8 teman
                </option>
              </select>
            </div>

            <div className="px-3 py-2 lg:px-4 lg:py-2">
              <label
                htmlFor="hero-stay"
                className="block text-[12px] font-semibold text-white/90"
              >
                Gaya Menginap
              </label>
              <select
                id="hero-stay"
                name="stay"
                value={stay}
                onChange={(event) => setStay(event.target.value)}
                className="mt-0.5 w-full bg-transparent text-[14px] font-medium text-white focus-visible:outline-white rounded"
              >
                <option value="backpacker" className="text-[#181818] bg-white">
                  Backpacker
                </option>
                <option value="budget" className="text-[#181818] bg-white">
                  Budget
                </option>
                <option value="mid" className="text-[#181818] bg-white">
                  Nyaman (Mid)
                </option>
                <option value="resort" className="text-[#181818] bg-white">
                  Resort
                </option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-1 pt-1 lg:pt-0 lg:pl-2">
              <button
                type="submit"
                className="inline-flex w-full lg:w-auto min-h-[48px] items-center justify-center gap-2 rounded-full bg-white px-6 text-[14px] font-bold text-[#181818] hover:bg-[#F8F7F4] active:scale-[0.98] transition-all whitespace-nowrap"
              >
                <span>Susun trip</span>
                <ArrowRightGlyph className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
