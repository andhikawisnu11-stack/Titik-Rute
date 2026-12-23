"use client";

import { useState } from "react";
import type { TripVibe } from "@/lib/itinerary-generator";
import type { TripDraft, TripOrigin } from "@/lib/types/trip";
import {
  CloseGlyph,
  CompassRouteGlyph,
  MinusGlyph,
  PlusGlyph,
  SwapGlyph,
} from "../Icons";
import { LocationPicker, type PickerHub } from "../OriginSelector";
import { HorizontalPillScroller } from "../HorizontalPillScroller";

const VIBE_PILLS: { value: TripVibe; label: string }[] = [
  { value: "rekomendasi", label: "Rekomendasi" },
  { value: "kekinian", label: "Kekinian / Gen Z" },
  { value: "santai", label: "Santai" },
  { value: "padat", label: "Padat" },
  { value: "kuliner", label: "Kuliner" },
  { value: "keluarga", label: "Keluarga" },
  { value: "hemat", label: "Hemat" },
];

interface SmartTripControlsBarProps {
  trip: TripDraft;
  destinationHub: TripOrigin;
  tripVibe: TripVibe;
  enableRemoteSearch: boolean;
  subtitleText: string;
  canEditTitle?: boolean;
  isRegenerating?: boolean;
  onChangeTitle?: (title: string) => void;
  onChangeOrigin: (origin: TripOrigin | null) => void;
  onChangeDestination: (dest: PickerHub) => void;
  onSwapRoute: () => void;
  onChangeDays: (days: number) => void;
  onChangeVibe: (vibe: TripVibe) => void;
  onRegenerateTrip: () => void;
  onOpenAddMember: () => void;
  onRemoveMember: (memberId: string) => void;
}

export function SmartTripControlsBar({
  trip,
  destinationHub,
  tripVibe,
  enableRemoteSearch,
  subtitleText,
  canEditTitle = true,
  isRegenerating = false,
  onChangeTitle,
  onChangeOrigin,
  onChangeDestination,
  onSwapRoute,
  onChangeDays,
  onChangeVibe,
  onRegenerateTrip,
  onOpenAddMember,
  onRemoveMember,
}: SmartTripControlsBarProps) {
  const [swapRotated, setSwapRotated] = useState(false);

  const handleSwap = () => {
    setSwapRotated((prev) => !prev);
    onSwapRoute();
  };

  return (
    <section
      aria-label="Pengaturan utama perjalanan"
      className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-4 sm:p-5 space-y-4"
    >
      {/* Row 1: Title + Quick Regenerate button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          {canEditTitle && onChangeTitle ? (
            <>
              <label htmlFor="workspace-trip-title" className="sr-only">
                Nama perjalanan
              </label>
              <input
                id="workspace-trip-title"
                type="text"
                value={trip.title}
                onChange={(event) => onChangeTitle(event.target.value)}
                className="w-full bg-transparent text-[22px] sm:text-[26px] font-extrabold tracking-[-0.025em] text-[#181818] rounded px-1 -ml-1"
              />
            </>
          ) : (
            <h1 className="text-[22px] sm:text-[26px] font-extrabold tracking-[-0.025em] text-[#181818] truncate">
              {trip.title}
            </h1>
          )}
          <p className="mt-0.5 text-[13px] text-[#6B6B6B]">{subtitleText}</p>
        </div>

        <button
          type="button"
          disabled={isRegenerating}
          onClick={onRegenerateTrip}
          className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#181818] px-4 text-[13px] font-semibold text-white hover:bg-[#14453D] active:scale-[0.98] disabled:opacity-60 transition-all whitespace-nowrap"
        >
          <CompassRouteGlyph className="w-4 h-4" />
          <span>
            {isRegenerating ? "Menyusun jadwal..." : "Susun Ulang Otomatis"}
          </span>
        </button>
      </div>

      {/* Row 2: Origin <-> Destination + Duration Stepper */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-3 pt-3 border-t border-[#E6E2DA] items-end">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] items-end gap-2">
          <LocationPicker
            id="ws-origin-picker"
            mode="origin"
            label="Berangkat dari"
            value={trip.origin ?? null}
            onChange={onChangeOrigin}
            enableRemoteSearch={enableRemoteSearch}
            showSubBadge
            placeholder="Pilih kota asal..."
          />

          <button
            type="button"
            onClick={handleSwap}
            disabled={!trip.origin}
            aria-label="Tukar kota asal dan tujuan"
            title="Tukar arah"
            className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#14453D] hover:bg-[#14453D] hover:text-white disabled:opacity-40 transition-colors justify-self-center"
          >
            <SwapGlyph
              className={`w-4 h-4 transition-transform duration-300 ${
                swapRotated ? "rotate-180" : "rotate-0"
              }`}
            />
          </button>

          <LocationPicker
            id="ws-dest-picker"
            mode="destination"
            label="Tujuan"
            value={destinationHub}
            onChange={(next) => {
              if (next) onChangeDestination(next as PickerHub);
            }}
            allowClear={false}
            enableRemoteSearch={enableRemoteSearch}
            showSubBadge
            align="right"
            placeholder="Pilih kota tujuan..."
          />
        </div>

        {/* Duration quick stepper (1-7 hari) */}
        <div className="flex items-center justify-between lg:justify-end gap-3 rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 py-2 min-h-[42px]">
          <div>
            <span className="block text-[11px] font-semibold text-[#6B6B6B] leading-none">
              Durasi
            </span>
            <span className="text-[13px] font-bold text-[#181818] tabular-nums">
              {trip.daysCount}H{Math.max(0, trip.daysCount - 1)}M
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Kurangi durasi hari"
              disabled={trip.daysCount <= 1}
              onClick={() => onChangeDays(Math.max(1, trip.daysCount - 1))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#FFFFFF] text-[#181818] hover:border-[#181818]/40 disabled:opacity-40"
            >
              <MinusGlyph className="w-3.5 h-3.5" />
            </button>
            <span className="w-5 text-center text-[13px] font-bold tabular-nums">
              {trip.daysCount}
            </span>
            <button
              type="button"
              aria-label="Tambah durasi hari"
              disabled={trip.daysCount >= 7}
              onClick={() => onChangeDays(Math.min(7, trip.daysCount + 1))}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#E6E2DA] bg-[#FFFFFF] text-[#181818] hover:border-[#181818]/40 disabled:opacity-40"
            >
              <PlusGlyph className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Row 3: Gaya Liburan pills + Members */}
      <div className="pt-3 border-t border-[#E6E2DA] flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
        {/* Vibe pills */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="text-[12px] font-semibold text-[#6B6B6B] shrink-0">
            Gaya:
          </span>
          <HorizontalPillScroller
            role="group"
            ariaLabel="Pilih gaya liburan"
            fadeColor="#FFFFFF"
            activeKey={tripVibe}
            trackClassName="gap-1.5"
          >
            {VIBE_PILLS.map((pill) => {
              const active = tripVibe === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeVibe(pill.value)}
                  className={`min-h-[34px] shrink-0 rounded-full border px-3 text-[12px] font-semibold transition-colors whitespace-nowrap ${
                    active
                      ? "border-[#14453D] bg-[#14453D] text-white"
                      : "border-[#E6E2DA] bg-[#F8F7F4] text-[#181818] hover:border-[#14453D]/40"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </HorizontalPillScroller>
        </div>

        {/* Members */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {trip.members.map((member) => (
            <span
              key={member.id}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-full bg-[#F8F7F4] border border-[#E6E2DA] pl-3 pr-2 text-[12px] font-medium text-[#181818]"
            >
              <span>{member.name}</span>
              {trip.members.length > 1 && member.role !== "owner" && (
                <button
                  type="button"
                  onClick={() => onRemoveMember(member.id)}
                  aria-label={`Hapus anggota ${member.name}`}
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#6B6B6B] hover:bg-[#E6E2DA] hover:text-[#181818]"
                >
                  <CloseGlyph className="w-2.5 h-2.5" />
                </button>
              )}
            </span>
          ))}

          <button
            type="button"
            onClick={onOpenAddMember}
            className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-dashed border-[#14453D] px-3 text-[12px] font-semibold text-[#14453D] hover:bg-[#14453D]/10 transition-colors whitespace-nowrap"
          >
            <PlusGlyph className="w-3 h-3" />
            <span>Peserta ({trip.members.length})</span>
          </button>
        </div>
      </div>
    </section>
  );
}
