"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ORIGIN_HUBS,
  createCustomOrigin,
  findNearestOriginHub,
  type IslandGroup,
} from "@/lib/data/origin-hubs";
import { saveOriginPreference } from "@/lib/storage/origin-preference";
import { TIMEZONE_OPTIONS, getShortTimezone } from "@/lib/timezone";
import type { FuelRegionKey, IanaTimezone, TripOrigin } from "@/lib/types/trip";
import { CloseGlyph, PinGlyph } from "./Icons";

interface OriginSelectorProps {
  label?: string;
  value: TripOrigin | null;
  onChange: (origin: TripOrigin | null) => void;
  mode?: "local" | "db";
  variant?: "light" | "hero";
  placeholder?: string;
  id?: string;
}

function guessFuelRegion(tz: IanaTimezone): FuelRegionKey {
  if (tz === "Asia/Jayapura") return "maluku_papua";
  return "jawa_bali_nusa";
}

function guessIslandFromProvince(province: string, tz: IanaTimezone): IslandGroup {
  const lower = province.toLowerCase();
  if (lower.includes("bali")) return "bali";
  if (lower.includes("nusa tenggara")) return "nusa_tenggara";
  if (lower.includes("kalimantan")) return "kalimantan";
  if (lower.includes("sulawesi") || lower.includes("gorontalo")) return "sulawesi";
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

export function OriginSelector({
  label = "Berangkat dari",
  value,
  onChange,
  mode = "local",
  variant = "light",
  placeholder = "Pilih kota asal...",
  id,
}: OriginSelectorProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState(value?.name ?? "");
  const [open, setOpen] = useState(false);
  const [dbResults, setDbResults] = useState<TripOrigin[]>([]);
  const [loadingDb, setLoadingDb] = useState(false);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [manualTz, setManualTz] = useState<IanaTimezone>("Asia/Jakarta");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      setQuery(value?.name ?? "");
    });
    return () => window.cancelAnimationFrame(frame);
  }, [value?.name]);

  useEffect(() => {
    const onOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
        setManualMode(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ORIGIN_HUBS.slice(0, 12);
    return ORIGIN_HUBS.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        h.province.toLowerCase().includes(q) ||
        h.island_group.toLowerCase().includes(q) ||
        (h.nearest_airport_iata?.toLowerCase().includes(q) ?? false)
    ).slice(0, 15);
  }, [query]);

  // DB mode search with debounce and seamless fallback to curated hubs.
  useEffect(() => {
    if (mode !== "db") return;
    const trimmed = query.trim();
    if (trimmed.length < 2 || !open) return;

    const timer = window.setTimeout(async () => {
      setLoadingDb(true);
      try {
        const res = await fetch(
          `/api/regions/search?type=kab&q=${encodeURIComponent(trimmed)}`
        );
        if (!res.ok) {
          setDbResults([]);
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

        const mapped: TripOrigin[] = (json.results ?? []).map((r) => {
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
          };
        });
        setDbResults(mapped);
      } catch {
        setDbResults([]);
      } finally {
        setLoadingDb(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [mode, query, open]);

  const displayedOptions =
    mode === "db" && dbResults.length > 0 ? dbResults : localMatches;

  const commitOrigin = (next: TripOrigin | null) => {
    saveOriginPreference(next);
    onChange(next);
    setQuery(next?.name ?? "");
    setOpen(false);
    setManualMode(false);
    setGeoStatus(null);
  };

  const handleUseLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("Browser tidak mendukung deteksi lokasi otomatis.");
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
        commitOrigin(nearest);
        setGeoBusy(false);
      },
      (err) => {
        setGeoBusy(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoStatus("Izin lokasi ditolak. Pilih kota asal secara manual.");
        } else {
          setGeoStatus("Lokasi belum bisa dideteksi. Coba ketik nama kota.");
        }
      },
      { enableHighAccuracy: false, timeout: 7000 }
    );
  };

  const isHero = variant === "hero";

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className={`block text-[12px] font-semibold ${
            isHero ? "text-white/90" : "text-[#181818]"
          }`}
        >
          {label}
        </label>
        {value && (
          <button
            type="button"
            onClick={() => commitOrigin(null)}
            aria-label="Hapus pilihan kota asal"
            className={`text-[11px] font-medium hover:underline ${
              isHero ? "text-white/80" : "text-[#6B6B6B]"
            }`}
          >
            Hapus
          </button>
        )}
      </div>

      <div className="relative mt-0.5 flex items-center">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-autocomplete="list"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setManualMode(false);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              setManualMode(false);
            }
          }}
          placeholder={placeholder}
          className={
            isHero
              ? "w-full bg-transparent text-[14px] font-medium text-white placeholder:text-white/70 focus-visible:outline-white rounded pr-6"
              : "min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 pr-8 text-[14px] text-[#181818] placeholder:text-[#6B6B6B]"
          }
        />
        {value && !isHero && (
          <button
            type="button"
            aria-label="Kosongkan kota asal"
            onClick={() => commitOrigin(null)}
            className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-full text-[#6B6B6B] hover:bg-[#E6E2DA]"
          >
            <CloseGlyph className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 sm:min-w-[290px] z-50 mt-2 rounded-2xl border border-[#E6E2DA] bg-[#FFFFFF] p-2 shadow-xl text-[#181818]"
        >
          <button
            type="button"
            onClick={handleUseLocation}
            disabled={geoBusy}
            className="flex min-h-[40px] w-full items-center gap-2 rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] px-3 text-[13px] font-semibold text-[#14453D] hover:bg-[#14453D]/10 disabled:opacity-60"
          >
            <PinGlyph className="w-3.5 h-3.5 shrink-0" />
            <span>{geoBusy ? "Mencari kota terdekat..." : "Gunakan lokasiku"}</span>
          </button>

          {geoStatus && (
            <p className="mt-1.5 px-2 text-[12px] text-[#B14D31]">{geoStatus}</p>
          )}

          {loadingDb && (
            <p className="px-3 py-2 text-[12px] text-[#6B6B6B]">
              Mencari di daftar kabupaten/kota...
            </p>
          )}

          <ul className="mt-1.5 max-h-56 overflow-y-auto divide-y divide-[#E6E2DA]/60">
            {displayedOptions.map((hub) => (
              <li key={hub.code} role="option" aria-selected={value?.code === hub.code}>
                <button
                  type="button"
                  onClick={() => commitOrigin(hub)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-[#F8F7F4]"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#181818] truncate">
                      {hub.name}
                    </p>
                    <p className="text-[11px] text-[#6B6B6B] truncate">
                      {hub.province}
                      {hub.nearest_airport_iata ? ` · ${hub.nearest_airport_iata}` : ""}
                      {hub.nearest_station_name ? " · KAI" : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11px] font-medium text-[#6B6B6B] tabular-nums">
                    {getShortTimezone(hub.timezone)}
                  </span>
                </button>
              </li>
            ))}

            {displayedOptions.length === 0 && !loadingDb && (
              <li className="px-3 py-3 text-[12px] text-[#6B6B6B]">
                Kota belum ditemukan di daftar.
              </li>
            )}
          </ul>

          <div className="mt-1.5 pt-1.5 border-t border-[#E6E2DA]">
            {!manualMode ? (
              <button
                type="button"
                onClick={() => setManualMode(true)}
                className="flex min-h-[38px] w-full items-center justify-center rounded-xl text-[12px] font-semibold text-[#14453D] hover:bg-[#F8F7F4]"
              >
                + Input kota manual
              </button>
            ) : (
              <div className="space-y-2 p-1">
                <p className="text-[12px] font-semibold text-[#181818]">
                  Pakai nama kota: &ldquo;{query.trim() || "..."}&rdquo;
                </p>
                <div className="flex gap-2">
                  <select
                    aria-label="Zona waktu kota manual"
                    value={manualTz}
                    onChange={(event) =>
                      setManualTz(event.target.value as IanaTimezone)
                    }
                    className="min-h-[36px] flex-1 rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-2 text-[12px]"
                  >
                    {TIMEZONE_OPTIONS.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.short}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!query.trim()}
                    onClick={() =>
                      commitOrigin(createCustomOrigin(query.trim(), manualTz))
                    }
                    className="min-h-[36px] rounded-lg bg-[#14453D] px-3 text-[12px] font-semibold text-white disabled:opacity-50"
                  >
                    Pakai
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
