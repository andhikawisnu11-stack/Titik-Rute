"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { haversineDistanceKm } from "@/lib/estimator-core";
import { formatLocalTime } from "@/lib/timezone";
import type { TripDraft } from "@/lib/types/trip";
import type { GeoTripItem } from "./RouteMap";

const RouteMap = dynamic(
  () => import("./RouteMap").then((mod) => mod.RouteMap),
  {
    ssr: false,
    loading: () => (
      <div className="aspect-[16/9] w-full rounded-xl bg-[#E6E2DA]/60 border border-[#E6E2DA] flex items-center justify-center text-[13px] text-[#6B6B6B] animate-pulse">
        Memuat peta interaktif...
      </div>
    ),
  }
);

interface MapTabProps {
  trip: TripDraft;
}

const DAY_PIN_COLORS = ["#14453D", "#B14D31", "#181818", "#2B5B64", "#6B4E3D"];

export function MapTab({ trip }: MapTabProps) {
  const geoItems = useMemo(() => {
    const destPoints = trip.items
      .filter(
        (item): item is GeoTripItem =>
          typeof item.lat === "number" && typeof item.lng === "number"
      )
      .sort((a, b) => a.dayNumber - b.dayNumber || a.sortOrder - b.sortOrder);

    if (
      trip.origin &&
      (trip.origin.lat !== 0 || trip.origin.lng !== 0) &&
      destPoints.length > 0
    ) {
      const originPoint: GeoTripItem = {
        id: "origin-hub-pin",
        dayNumber: 1,
        sortOrder: -1,
        title: `Berangkat dari ${trip.origin.name}`,
        category: "transport",
        startUtcIso: destPoints[0].startUtcIso,
        endUtcIso: destPoints[0].startUtcIso,
        timezone: trip.origin.timezone,
        locationLabel: `${trip.origin.name}, ${trip.origin.province}`,
        lat: trip.origin.lat,
        lng: trip.origin.lng,
      };
      return [originPoint, ...destPoints];
    }

    return destPoints;
  }, [trip.items, trip.origin]);

  const [selectedId, setSelectedId] = useState<string | null>(
    geoItems[0]?.id ?? null
  );

  const selectedItem =
    geoItems.find((item) => item.id === selectedId) ?? geoItems[0] ?? null;

  const totalStraightKm = useMemo(() => {
    let total = 0;
    for (let i = 1; i < geoItems.length; i += 1) {
      total += haversineDistanceKm(
        geoItems[i - 1].lat,
        geoItems[i - 1].lng,
        geoItems[i].lat,
        geoItems[i].lng
      );
    }
    return Math.round(total * 10) / 10;
  }, [geoItems]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="text-[20px] font-bold text-[#181818] tracking-[-0.015em]">
            Peta rute perjalanan
          </h2>
          <p className="mt-1 text-[14px] text-[#6B6B6B]">
            Pin bernomor mengikuti urutan hari dan jadwal. Klik titik untuk melihat jam lokal.
          </p>
        </div>
        {geoItems.length >= 2 && (
          <p className="text-[13px] font-medium text-[#14453D] tabular-nums">
            Total jarak lurus antar-titik: {totalStraightKm} km
          </p>
        )}
      </div>

      {geoItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#E6E2DA] bg-[#FFFFFF] px-6 py-12 text-center">
          <p className="text-[15px] font-semibold text-[#181818]">
            Belum ada titik berkoordinat di jadwal ini.
          </p>
          <p className="mt-1.5 text-[14px] text-[#6B6B6B] max-w-[440px] mx-auto">
            Pilih template rute seperti Labuan Bajo, Yogyakarta–Solo, atau Raja Ampat untuk langsung melihat sebaran titik di peta.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1.55fr_1fr] gap-5">
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-4 sm:p-5 overflow-hidden">
            <RouteMap
              items={geoItems}
              selectedId={selectedItem?.id ?? null}
              onSelect={setSelectedId}
            />

            {selectedItem && (
              <div className="mt-4 rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-[12px] font-semibold text-[#14453D] tabular-nums">
                    Hari {selectedItem.dayNumber} ·{" "}
                    {formatLocalTime(selectedItem.startUtcIso, selectedItem.timezone)}
                  </p>
                  <p className="mt-0.5 text-[15px] font-bold text-[#181818]">
                    {selectedItem.title}
                  </p>
                  <p className="text-[13px] text-[#6B6B6B]">
                    {selectedItem.locationLabel}
                  </p>
                </div>
                <p className="text-[12px] text-[#6B6B6B] tabular-nums shrink-0">
                  {selectedItem.lat.toFixed(4)}, {selectedItem.lng.toFixed(4)}
                </p>
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-4 sm:p-5">
            <h3 className="text-[15px] font-bold text-[#181818]">
              Urutan titik ({geoItems.length})
            </h3>
            <ul className="mt-3 divide-y divide-[#E6E2DA]">
              {geoItems.map((item, idx) => {
                const isSelected = selectedItem?.id === item.id;
                const color =
                  DAY_PIN_COLORS[(item.dayNumber - 1) % DAY_PIN_COLORS.length];
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(item.id)}
                      className={`w-full flex items-start gap-3 py-3 text-left rounded-lg px-2 transition-colors ${
                        isSelected ? "bg-[#F8F7F4]" : "hover:bg-[#F8F7F4]/70"
                      }`}
                    >
                      <span
                        className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white tabular-nums"
                        style={{ backgroundColor: color }}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[14px] font-semibold text-[#181818] truncate">
                          {item.title}
                        </p>
                        <p className="text-[12px] text-[#6B6B6B] tabular-nums">
                          Hari {item.dayNumber} · {item.locationLabel}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
