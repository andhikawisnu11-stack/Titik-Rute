"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { formatLocalTime } from "@/lib/timezone";
import type { TripItem } from "@/lib/types/trip";

export type GeoTripItem = TripItem & { lat: number; lng: number };

const DAY_COLORS = ["#14453D", "#B14D31", "#181818", "#2B5B64", "#6B4E3D"];
const OPENFREEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

interface RouteMapProps {
  items: GeoTripItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function RouteMap({ items, selectedId, onSelect }: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [mapError, setMapError] = useState(false);

  useEffect(() => {
    if (!containerRef.current || items.length === 0) return;

    const first = items[0];
    let map: MapLibreMap;

    try {
      map = new MapLibreMap({
        container: containerRef.current,
        style: OPENFREEMAP_STYLE,
        center: [first.lng, first.lat],
        zoom: 9,
      });
    } catch {
      queueMicrotask(() => setMapError(true));
      return;
    }

    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");

    map.on("error", () => {
      setMapError(true);
    });

    map.on("load", () => {
      setMapError(false);

      if (items.length >= 2) {
        map.addSource("trip-route", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: {
              type: "LineString",
              coordinates: items.map((i) => [i.lng, i.lat]),
            },
          },
        });
        map.addLayer({
          id: "trip-route-line",
          type: "line",
          source: "trip-route",
          paint: {
            "line-color": "#14453D",
            "line-width": 3,
            "line-dasharray": [2, 1.5],
          },
        });
      }

      const bounds = new LngLatBounds();
      markersRef.current = items.map((item, idx) => {
        bounds.extend([item.lng, item.lat]);
        const el = document.createElement("button");
        el.type = "button";
        el.textContent = String(idx + 1);
        el.setAttribute("aria-label", `Titik ${idx + 1}: ${item.title}`);
        el.style.width = "30px";
        el.style.height = "30px";
        el.style.borderRadius = "9999px";
        el.style.border = "2px solid #FFFFFF";
        el.style.backgroundColor = DAY_COLORS[(item.dayNumber - 1) % DAY_COLORS.length];
        el.style.color = "#FFFFFF";
        el.style.fontWeight = "700";
        el.style.fontSize = "12px";
        el.style.cursor = "pointer";
        el.style.boxShadow = "0 2px 6px rgba(0,0,0,0.28)";
        el.addEventListener("click", () => onSelect(item.id));

        const popup = new Popup({ offset: 18 }).setHTML(
          `<div style="font-family:inherit;font-size:12px;color:#181818;">
            <strong style="display:block;margin-bottom:2px;">Hari ${item.dayNumber} · ${formatLocalTime(item.startUtcIso, item.timezone)}</strong>
            <span>${item.title.replace(/</g, "&lt;")}</span>
          </div>`
        );

        return new Marker({ element: el })
          .setLngLat([item.lng, item.lat])
          .setPopup(popup)
          .addTo(map);
      });

      if (items.length >= 2) {
        map.fitBounds(bounds, { padding: 56, maxZoom: 13 });
      }
    });

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
    // Re-init only when coordinate sequence changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.map((i) => `${i.id}:${i.lat}:${i.lng}:${i.dayNumber}`).join("|")]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedId) return;
    const target = items.find((i) => i.id === selectedId);
    if (!target) return;
    map.easeTo({ center: [target.lng, target.lat], zoom: Math.max(map.getZoom(), 11) });
  }, [selectedId, items]);

  if (mapError) {
    return (
      <div className="aspect-[16/9] w-full rounded-xl bg-[#F3F1EC] border border-[#E6E2DA] flex flex-col items-center justify-center p-6 text-center">
        <p className="text-[14px] font-semibold text-[#181818]">
          Peta dasar tidak dapat dimuat saat ini.
        </p>
        <p className="mt-1 text-[13px] text-[#6B6B6B] max-w-[360px]">
          Pastikan perangkat terhubung ke internet. Daftar titik dan koordinat di samping tetap bisa dibaca.
        </p>
      </div>
    );
  }

  return (
    <div className="relative aspect-[16/9] w-full rounded-xl overflow-hidden border border-[#E6E2DA] bg-[#F3F1EC]">
      <div ref={containerRef} className="h-full w-full" />
      <p className="pointer-events-none absolute bottom-1.5 left-2 rounded bg-white/85 px-2 py-0.5 text-[10px] text-[#595959]">
        Peta: OpenFreeMap · OpenStreetMap
      </p>
    </div>
  );
}
