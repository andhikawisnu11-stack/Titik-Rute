"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  getAllDestinations,
  searchDestinations,
  type CuratedDestination,
} from "@/lib/data/destinations";
import {
  ORIGIN_HUBS,
  findNearestOriginHub,
  getPopularOriginHubs,
  searchOriginHubs,
  type IslandGroup,
  type OriginHub,
} from "@/lib/data/origin-hubs";
import {
  loadRecentLocations,
  pushRecentLocation,
  saveOriginPreference,
} from "@/lib/storage/origin-preference";
import { getShortTimezone } from "@/lib/timezone";
import type { FuelRegionKey, IanaTimezone, TripOrigin } from "@/lib/types/trip";
import {
  CloseGlyph,
  CompassRouteGlyph,
  GpsTargetGlyph,
  PinGlyph,
  PlaneGlyph,
  SearchGlyph,
  TrainGlyph,
} from "./Icons";

export interface PickerHub extends OriginHub {
  curatedSlug?: string;
  spotCount?: number;
}

export interface LocationPickerProps {
  mode?: "origin" | "destination";
  label?: string;
  value: TripOrigin | null;
  onChange: (location: TripOrigin | null) => void;
  /** Keep false on `/` so the landing page makes zero database requests. */
  enableRemoteSearch?: boolean;
  variant?: "light" | "hero";
  placeholder?: string;
  id?: string;
  align?: "left" | "right";
  allowClear?: boolean;
  /** Optional controlled open state for auto-advance flows (e.g. Hero bar). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Called immediately after a user picks an item (not on clear). */
  onPick?: (location: PickerHub) => void;
  /** Optional compact helper shown when value is selected (e.g. airport code / TZ). */
  showSubBadge?: boolean;
}

function curatedToPickerHub(dest: CuratedDestination): PickerHub {
  return {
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
    aliases: dest.aliases,
    is_popular: true,
    curatedSlug: dest.slug,
    spotCount: dest.spots.length,
  };
}

function guessFuelRegion(tz: IanaTimezone): FuelRegionKey {
  if (tz === "Asia/Jayapura") return "maluku_papua";
  return "jawa_bali_nusa";
}

function guessIslandFromProvince(
  province: string,
  tz: IanaTimezone
): IslandGroup {
  const lower = province.toLowerCase();
  if (lower.includes("bali")) return "bali";
  if (lower.includes("nusa tenggara")) return "nusa_tenggara";
  if (lower.includes("kalimantan")) return "kalimantan";
  if (lower.includes("sulawesi") || lower.includes("gorontalo"))
    return "sulawesi";
  if (lower.includes("maluku")) return "maluku";
  if (lower.includes("papua")) return "papua";
  if (
    lower.includes("aceh") ||
    lower.includes("sumatera") ||
    lower.includes("riau") ||
    lower.includes("jambi") ||
    lower.includes("bengkulu") ||
    lower.includes("lampung") ||
    lower.includes("bangka")
  ) {
    return "sumatera";
  }
  if (tz === "Asia/Jayapura") return "papua";
  if (tz === "Asia/Makassar") return "sulawesi";
  return "jawa";
}

function formatSubtitle(hub: PickerHub): string {
  const parts: string[] = [hub.province];
  if (typeof hub.spotCount === "number" && hub.spotCount > 0) {
    parts.push(`${hub.spotCount} spot siap pilih`);
  } else if (hub.nearest_airport_iata) {
    parts.push(`Bandara ${hub.nearest_airport_iata}`);
  } else if (hub.nearest_station_name) {
    parts.push(`Stasiun ${hub.nearest_station_name}`);
  }
  return parts.join(" · ");
}

function formatRightBadge(hub: PickerHub): string {
  const tz = getShortTimezone(hub.timezone);
  if (hub.nearest_airport_iata) {
    return `${hub.nearest_airport_iata} · ${tz}`;
  }
  return tz;
}

function renderModeIcon(hub: PickerHub, className = "w-4 h-4") {
  if (hub.curatedSlug) {
    return <CompassRouteGlyph className={className} />;
  }
  if (hub.nearest_airport_iata) {
    return <PlaneGlyph className={className} />;
  }
  if (hub.nearest_station_name) {
    return <TrainGlyph className={className} />;
  }
  return <PinGlyph className={className} />;
}

function HighlightMatch({
  text,
  query,
}: {
  text: string;
  query: string;
}): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQ);
  if (idx === -1) return text;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + q.length);
  const after = text.slice(idx + q.length);

  return (
    <>
      {before}
      <strong className="font-bold text-[#14453D]">{match}</strong>
      {after}
    </>
  );
}

export function LocationPicker({
  mode = "origin",
  label,
  value,
  onChange,
  enableRemoteSearch = false,
  variant = "light",
  placeholder,
  id,
  align = "left",
  allowClear = true,
  open: controlledOpen,
  onOpenChange,
  onPick,
  showSubBadge = false,
}: LocationPickerProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = controlledOpen ?? uncontrolledOpen;

  const setOpen = (next: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  const [query, setQuery] = useState("");
  const [recentItems, setRecentItems] = useState<PickerHub[]>([]);
  const [remoteResults, setRemoteResults] = useState<PickerHub[]>([]);
  const [loadingRemote, setLoadingRemote] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const effectiveLabel =
    label ?? (mode === "origin" ? "Berangkat dari" : "Tujuan");
  const effectivePlaceholder =
    placeholder ??
    (mode === "origin" ? "Pilih kota asal..." : "Pilih kota tujuan...");

  const popularHubs = useMemo<PickerHub[]>(() => getPopularOriginHubs(), []);
  const curatedDestHubs = useMemo<PickerHub[]>(
    () => getAllDestinations().map(curatedToPickerHub),
    []
  );

  // Load recents and focus the appropriate input whenever opened.
  useEffect(() => {
    if (!isOpen) return;
    const frame = window.requestAnimationFrame(() => {
      setRecentItems(loadRecentLocations(mode));
      setQuery("");
      setRemoteResults([]);
      setGeoStatus(null);
      setActiveIndex(-1);

      const isMobile = window.innerWidth < 768;
      if (isMobile) {
        mobileInputRef.current?.focus();
      } else {
        desktopInputRef.current?.focus();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen, mode]);

  // Close desktop dropdown on outside click.
  useEffect(() => {
    if (!isOpen) return;
    const onOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  });

  // Lock background scroll only while mobile full-screen sheet is open.
  useEffect(() => {
    if (!isOpen) return;
    if (typeof window === "undefined" || window.innerWidth >= 768) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Instant curated client search (20 curated destinations first in destination mode).
  const localMatches = useMemo<PickerHub[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const hubMatches: PickerHub[] = searchOriginHubs(trimmed, 16);
    if (mode !== "destination") {
      return hubMatches;
    }
    const destMatches = searchDestinations(trimmed, 20).map(curatedToPickerHub);
    const seen = new Set<string>();
    const combined: PickerHub[] = [];
    for (const item of [...destMatches, ...hubMatches]) {
      const key = `${item.code.toLowerCase()}::${item.curatedSlug ?? "hub"}`;
      if (seen.has(item.code.toLowerCase())) continue;
      seen.add(item.code.toLowerCase());
      seen.add(key);
      combined.push(item);
    }
    return combined.slice(0, 20);
  }, [query, mode]);

  // Optional debounced remote search across all 514 kab/kota when enabled.
  useEffect(() => {
    if (!enableRemoteSearch || !isOpen) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      const clearFrame = window.requestAnimationFrame(() => {
        setRemoteResults([]);
        setLoadingRemote(false);
      });
      return () => window.cancelAnimationFrame(clearFrame);
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingRemote(true);
      try {
        const res = await fetch(
          `/api/regions/search?type=kab&q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          setRemoteResults([]);
          return;
        }
        const json = (await res.json()) as {
          results?: {
            code: string;
            label: string;
            sublabel: string;
            timezone: string;
            lat: number;
            lng: number;
            airportIata: string | null;
            fuelRegionKey: string;
          }[];
        };

        const mapped: PickerHub[] = (json.results ?? []).map((r) => {
          const tz = (
            r.timezone === "Asia/Makassar" || r.timezone === "Asia/Jayapura"
              ? r.timezone
              : "Asia/Jakarta"
          ) as IanaTimezone;
          const matchingHub = ORIGIN_HUBS.find((h) => h.code === r.code);
          return {
            code: r.code,
            name: r.label.replace(/^(Kota|Kab\.)\s+/i, "").trim() || r.label,
            province: r.sublabel,
            island_group:
              matchingHub?.island_group ??
              guessIslandFromProvince(r.sublabel, tz),
            lat: r.lat,
            lng: r.lng,
            timezone: tz,
            fuel_region_key:
              (r.fuelRegionKey as FuelRegionKey) || guessFuelRegion(tz),
            nearest_airport_iata:
              r.airportIata ?? matchingHub?.nearest_airport_iata ?? null,
            nearest_station_name: matchingHub?.nearest_station_name ?? null,
            aliases: matchingHub?.aliases,
            is_popular: matchingHub?.is_popular,
          };
        });
        setRemoteResults(mapped);
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          setRemoteResults([]);
        }
      } finally {
        setLoadingRemote(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [enableRemoteSearch, isOpen, query]);

  const hasQuery = query.trim().length > 0;

  const mergedResults = useMemo(() => {
    if (!hasQuery) return [];
    const seen = new Set<string>();
    const out: PickerHub[] = [];
    for (const item of [...localMatches, ...remoteResults]) {
      const key = item.code.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(item);
    }
    return out.slice(0, 20);
  }, [hasQuery, localMatches, remoteResults]);

  // Flat list of keyboard-navigable rows depending on empty vs typing state.
  const navigableItems = useMemo(() => {
    if (hasQuery) return mergedResults;
    const seen = new Set<string>();
    const combined: PickerHub[] = [];
    const baseList =
      mode === "destination" ? curatedDestHubs : popularHubs;
    for (const item of [...recentItems, ...baseList]) {
      if (seen.has(item.code)) continue;
      seen.add(item.code);
      combined.push(item);
    }
    return combined;
  }, [hasQuery, mergedResults, recentItems, popularHubs, curatedDestHubs, mode]);

  const commitLocation = (hub: PickerHub | null) => {
    if (mode === "origin") {
      saveOriginPreference(hub);
    } else if (hub) {
      pushRecentLocation("destination", hub);
    }
    onChange(hub);
    setQuery("");
    setActiveIndex(-1);
    setGeoStatus(null);
    setOpen(false);
    if (hub) {
      onPick?.(hub);
    }
  };

  const handleUseLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("Perangkat belum mendukung deteksi lokasi.");
      return;
    }

    setGeoBusy(true);
    setGeoStatus(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nearest = findNearestOriginHub(
          pos.coords.latitude,
          pos.coords.longitude
        );
        setGeoBusy(false);
        commitLocation(nearest);
      },
      (err) => {
        setGeoBusy(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoStatus("Izin lokasi ditolak. Pilih kota langsung dari daftar.");
        } else {
          setGeoStatus("Lokasi belum bisa dibaca. Coba ketik nama kota.");
        }
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (!isOpen && (event.key === "ArrowDown" || event.key === "Enter")) {
      setOpen(true);
      return;
    }
    if (navigableItems.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % navigableItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        prev <= 0 ? navigableItems.length - 1 : prev - 1
      );
    } else if (event.key === "Enter") {
      if (activeIndex >= 0 && navigableItems[activeIndex]) {
        event.preventDefault();
        commitLocation(navigableItems[activeIndex]);
      } else if (hasQuery && mergedResults.length > 0) {
        event.preventDefault();
        commitLocation(mergedResults[0]);
      }
    }
  };

  const isHero = variant === "hero";
  const valueBadge = value ? formatRightBadge(value as PickerHub) : null;
  const desktopInputDisplay = isOpen ? query : value?.name ?? "";

  const renderResultRow = (
    hub: PickerHub,
    indexInNav: number,
    showHighlight: boolean
  ) => {
    const isSelected = value?.code === hub.code;
    const isHighlighted = indexInNav === activeIndex;
    return (
      <li
        key={`${showHighlight ? "s" : "r"}-${hub.code}-${hub.curatedSlug ?? "hub"}`}
        role="option"
        aria-selected={isSelected}
      >
        <button
          type="button"
          onMouseEnter={() => setActiveIndex(indexInNav)}
          onClick={() => commitLocation(hub)}
          className={`flex w-full min-h-[52px] items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
            isHighlighted
              ? "bg-[#F8F7F4]"
              : isSelected
              ? "bg-[#14453D]/[0.07]"
              : "hover:bg-[#F8F7F4]"
          }`}
        >
          <span
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              isSelected
                ? "border-[#14453D]/30 bg-[#14453D]/10 text-[#14453D]"
                : "border-[#E6E2DA] bg-[#F8F7F4] text-[#14453D]"
            }`}
          >
            {renderModeIcon(hub, "w-4 h-4")}
          </span>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-[#181818] leading-snug">
              {showHighlight ? (
                <HighlightMatch text={hub.name} query={query} />
              ) : (
                hub.name
              )}
            </p>
            <p className="truncate text-[12px] text-[#6B6B6B] leading-snug">
              {showHighlight ? (
                <HighlightMatch text={formatSubtitle(hub)} query={query} />
              ) : (
                formatSubtitle(hub)
              )}
            </p>
          </div>

          <span className="shrink-0 rounded-full border border-[#E6E2DA] bg-[#FFFFFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#181818] tabular-nums whitespace-nowrap">
            {formatRightBadge(hub)}
          </span>
        </button>
      </li>
    );
  };

  const renderPanelContent = (isMobileSheet: boolean) => (
    <div
      className={
        isMobileSheet
          ? "flex-1 overflow-y-auto px-4 pb-6 pt-3 space-y-4"
          : "max-h-[420px] overflow-y-auto p-2.5 space-y-3"
      }
    >
      {!hasQuery && (
        <>
          {mode === "origin" && (
            <div>
              <button
                type="button"
                onClick={handleUseLocation}
                disabled={geoBusy}
                className="flex min-h-[46px] w-full items-center gap-2.5 rounded-xl border border-[#14453D]/25 bg-[#14453D]/[0.06] px-3.5 text-[13px] font-semibold text-[#14453D] hover:bg-[#14453D]/[0.12] disabled:opacity-60 transition-colors"
              >
                <GpsTargetGlyph className="w-4 h-4 shrink-0" />
                <span>
                  {geoBusy
                    ? "Mencari kota terdekat..."
                    : "Gunakan lokasi saat ini"}
                </span>
              </button>
              {geoStatus && (
                <p className="mt-1.5 px-1 text-[12px] font-medium text-[#B14D31]">
                  {geoStatus}
                </p>
              )}
            </div>
          )}

          {recentItems.length > 0 && (
            <div>
              <p className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B6B6B]">
                Terakhir dipilih
              </p>
              <ul className="space-y-0.5">
                {recentItems.map((hub) => {
                  const navIdx = navigableItems.findIndex(
                    (item) => item.code === hub.code
                  );
                  return renderResultRow(hub, navIdx, false);
                })}
              </ul>
            </div>
          )}

          {mode === "destination" ? (
            <div>
              <div className="flex items-center justify-between px-2 pb-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B6B6B]">
                  20 Destinasi Pilihan (Lengkap dengan Spot)
                </p>
                <span className="text-[11px] text-[#6B6B6B]">
                  Ketik untuk kota lain
                </span>
              </div>
              <ul className="space-y-0.5">
                {curatedDestHubs.map((hub) => {
                  const navIdx = navigableItems.findIndex(
                    (item) => item.code === hub.code
                  );
                  return renderResultRow(hub, navIdx, false);
                })}
              </ul>
            </div>
          ) : (
            <div>
              <p className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6B6B6B]">
                Kota Populer di Indonesia
              </p>
              <div className="flex flex-wrap gap-1.5 px-1">
                {popularHubs.map((hub) => {
                  const isSelected = value?.code === hub.code;
                  return (
                    <button
                      key={`chip-${hub.code}`}
                      type="button"
                      onClick={() => commitLocation(hub)}
                      className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold transition-colors ${
                        isSelected
                          ? "border-[#14453D] bg-[#14453D] text-white"
                          : "border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#14453D]/45 hover:bg-[#FFFFFF]"
                      }`}
                    >
                      <span>{hub.name}</span>
                      {hub.nearest_airport_iata && (
                        <span
                          className={`text-[10px] font-medium tabular-nums ${
                            isSelected ? "text-white/80" : "text-[#6B6B6B]"
                          }`}
                        >
                          {hub.nearest_airport_iata}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {hasQuery && (
        <div>
          {loadingRemote && (
            <p className="px-3 pb-2 text-[12px] text-[#6B6B6B]">
              Mencari kota lain di Indonesia...
            </p>
          )}

          {mergedResults.length > 0 ? (
            <ul className="space-y-0.5" role="presentation">
              {mergedResults.map((hub, idx) => renderResultRow(hub, idx, true))}
            </ul>
          ) : (
            !loadingRemote && (
              <div className="px-4 py-8 text-center">
                <p className="text-[14px] font-semibold text-[#181818]">
                  Kota tidak ditemukan
                </p>
                <p className="mt-1 text-[12px] text-[#6B6B6B] max-w-[260px] mx-auto leading-relaxed">
                  Coba ketik nama kota, kabupaten, atau provinsi lain di Indonesia.
                </p>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className={`block text-[12px] font-semibold ${
            isHero ? "text-white/90" : "text-[#181818]"
          }`}
        >
          {effectiveLabel}
        </label>
        {showSubBadge && valueBadge && (
          <span
            className={`text-[11px] font-semibold tabular-nums ${
              isHero ? "text-white/80" : "text-[#14453D]"
            }`}
          >
            {valueBadge}
          </span>
        )}
      </div>

      {/* Desktop interactive combobox */}
      <div className="relative mt-0.5 hidden md:flex items-center">
        <input
          ref={desktopInputRef}
          id={inputId}
          type="text"
          role="combobox"
          autoComplete="off"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={desktopInputDisplay}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            if (!isOpen) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={isOpen && value ? value.name : effectivePlaceholder}
          className={
            isHero
              ? "w-full bg-transparent text-[14px] font-semibold text-white placeholder:font-normal placeholder:text-white/75 focus-visible:outline-white rounded pr-7 truncate"
              : "min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 pr-9 text-[14px] font-medium text-[#181818] placeholder:font-normal placeholder:text-[#6B6B6B] truncate"
          }
        />

        {allowClear && value && (
          <button
            type="button"
            aria-label={`Kosongkan ${effectiveLabel.toLowerCase()}`}
            onClick={(event) => {
              event.stopPropagation();
              commitLocation(null);
            }}
            className={`absolute right-1.5 inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
              isHero
                ? "text-white/80 hover:bg-white/20 hover:text-white"
                : "text-[#6B6B6B] hover:bg-[#E6E2DA] hover:text-[#181818]"
            }`}
          >
            <CloseGlyph className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Mobile trigger button opening full-screen sheet */}
      <div className="relative mt-0.5 flex md:hidden items-center">
        <button
          type="button"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onClick={() => setOpen(true)}
          className={
            isHero
              ? "flex w-full min-h-[34px] items-center justify-between gap-2 text-left rounded pr-7"
              : "flex w-full min-h-[44px] items-center justify-between gap-2 rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 pr-9 text-left"
          }
        >
          <span
            className={`truncate text-[14px] ${
              value
                ? isHero
                  ? "font-semibold text-white"
                  : "font-medium text-[#181818]"
                : isHero
                ? "font-normal text-white/75"
                : "font-normal text-[#6B6B6B]"
            }`}
          >
            {value ? value.name : effectivePlaceholder}
          </span>
        </button>

        {allowClear && value && (
          <button
            type="button"
            aria-label={`Kosongkan ${effectiveLabel.toLowerCase()}`}
            onClick={(event) => {
              event.stopPropagation();
              commitLocation(null);
            }}
            className={`absolute right-1 inline-flex h-7 w-7 items-center justify-center rounded-full ${
              isHero
                ? "text-white/80 hover:bg-white/20"
                : "text-[#6B6B6B] hover:bg-[#E6E2DA]"
            }`}
          >
            <CloseGlyph className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Desktop dropdown popover */}
      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          className={`hidden md:block absolute top-full mt-2.5 w-[370px] lg:w-[410px] z-[70] rounded-2xl border border-[#E6E2DA] bg-[#FFFFFF] text-[#181818] shadow-[0_20px_50px_rgba(24,24,24,0.18)] ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          {renderPanelContent(false)}
        </div>
      )}

      {/* Mobile full-screen sheet */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={mode === "origin" ? "Pilih Kota Asal" : "Pilih Tujuan"}
          className="md:hidden fixed inset-0 z-[100] flex flex-col h-[100dvh] bg-[#FFFFFF] text-[#181818] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
        >
          <div className="shrink-0 flex items-center justify-between gap-2 border-b border-[#E6E2DA] px-4 py-3">
            <h2 className="text-[16px] font-bold text-[#181818]">
              {mode === "origin" ? "Pilih Kota Asal" : "Pilih Tujuan"}
            </h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Tutup pencarian kota"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#F8F7F4] text-[#181818] hover:bg-[#E6E2DA]"
            >
              <CloseGlyph className="w-5 h-5" />
            </button>
          </div>

          <div className="shrink-0 px-4 pt-3 pb-2 border-b border-[#E6E2DA]/70">
            <div className="relative flex items-center">
              <SearchGlyph className="absolute left-3.5 w-4 h-4 text-[#6B6B6B] pointer-events-none" />
              <input
                ref={mobileInputRef}
                type="search"
                autoComplete="off"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder={
                  mode === "destination"
                    ? "Cari Bali, Jogja, Bromo, atau kota lain..."
                    : "Ketik kota, provinsi, atau kode bandara"
                }
                className="min-h-[46px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] pl-10 pr-10 text-[15px] text-[#181818] placeholder:text-[#6B6B6B]"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Hapus kata pencarian"
                  onClick={() => setQuery("")}
                  className="absolute right-2 inline-flex h-8 w-8 items-center justify-center rounded-full text-[#6B6B6B] hover:bg-[#E6E2DA]"
                >
                  <CloseGlyph className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {renderPanelContent(true)}
        </div>
      )}
    </div>
  );
}

export const OriginSelector = LocationPicker;
