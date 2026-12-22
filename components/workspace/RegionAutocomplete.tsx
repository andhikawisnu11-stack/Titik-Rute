"use client";

import { useEffect, useId, useRef, useState } from "react";

export interface RegionSearchResult {
  code: string;
  label: string;
  sublabel: string;
  timezone?: string;
  lat?: number;
  lng?: number;
  kabCode?: string;
  airportIata?: string | null;
  costTierKey?: string;
  fuelRegionKey?: string;
  adm4Code?: string | null;
}

interface RegionAutocompleteProps {
  label: string;
  type: "kab" | "desa";
  kabCode?: string;
  placeholder?: string;
  initialValue?: string;
  onSelect: (result: RegionSearchResult) => void;
}

export function RegionAutocomplete({
  label,
  type,
  kabCode,
  placeholder,
  initialValue = "",
  onSelect,
}: RegionAutocompleteProps) {
  const inputId = useId();
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState(initialValue);
  const [results, setResults] = useState<RegionSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeIdx, setActiveIdx] = useState(-1);

  const minChars = type === "desa" ? 3 : 2;

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < minChars) return;

    const timer = window.setTimeout(async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const params = new URLSearchParams({ q: trimmed, type });
        if (kabCode) params.set("kabCode", kabCode);

        const res = await fetch(`/api/regions/search?${params.toString()}`);
        const json = (await res.json()) as {
          results?: RegionSearchResult[];
          error?: string;
        };

        if (!res.ok) {
          setResults([]);
          setErrorMsg(json.error ?? "Gagal mencari wilayah.");
          return;
        }
        setResults(json.results ?? []);
        setActiveIdx(-1);
        setOpen(true);
      } catch {
        setResults([]);
        setErrorMsg("Koneksi bermasalah saat mencari wilayah.");
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, type, kabCode, minChars]);

  useEffect(() => {
    const onOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const choose = (item: RegionSearchResult) => {
    setQuery(item.label);
    setOpen(false);
    onSelect(item);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && event.key === "ArrowDown" && results.length > 0) {
      setOpen(true);
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (event.key === "Enter" && activeIdx >= 0 && results[activeIdx]) {
      event.preventDefault();
      choose(results[activeIdx]);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={inputId}
        className="block text-[12px] font-semibold text-[#181818]"
      >
        {label}
      </label>
      <input
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-autocomplete="list"
        value={query}
        onChange={(event) => {
          const val = event.target.value;
          setQuery(val);
          if (val.trim().length < minChars) {
            setResults([]);
            setErrorMsg(null);
            setLoading(false);
          }
        }}
        onFocus={() => {
          if (results.length > 0) setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        placeholder={
          placeholder ??
          (type === "desa"
            ? "Ketik min. 3 huruf nama desa"
            : "Ketik min. 2 huruf kota/kab")
        }
        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[14px] text-[#181818] placeholder:text-[#6B6B6B]"
      />

      {open && (query.trim().length >= minChars || loading || errorMsg) && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-[#E6E2DA] bg-[#FFFFFF] p-1 shadow-lg"
        >
          {loading && (
            <li className="px-3 py-2.5 text-[13px] text-[#6B6B6B]">
              Mencari wilayah...
            </li>
          )}
          {!loading && errorMsg && (
            <li className="px-3 py-2.5 text-[13px] text-[#B14D31]">{errorMsg}</li>
          )}
          {!loading && !errorMsg && results.length === 0 && (
            <li className="px-3 py-2.5 text-[13px] text-[#6B6B6B]">
              Wilayah tidak ditemukan.
            </li>
          )}
          {!loading &&
            !errorMsg &&
            results.map((item, idx) => (
              <li
                key={item.code}
                role="option"
                aria-selected={idx === activeIdx}
              >
                <button
                  type="button"
                  onClick={() => choose(item)}
                  className={`w-full rounded-lg px-3 py-2 text-left transition-colors ${
                    idx === activeIdx ? "bg-[#F8F7F4]" : "hover:bg-[#F8F7F4]"
                  }`}
                >
                  <p className="text-[13px] font-semibold text-[#181818]">
                    {item.label}
                  </p>
                  <p className="text-[12px] text-[#6B6B6B]">{item.sublabel}</p>
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
