"use client";

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useMemo, useState } from "react";
import { formatRupiah } from "@/lib/split-bill";
import {
  TIMEZONE_OPTIONS,
  addDaysToYmd,
  calculateDurationMinutes,
  formatDurationLabel,
  formatLocalTime,
  formatShortDateId,
  getTimezoneShiftLabel,
  localWallTimeToUtcIso,
  utcIsoToLocalParts,
} from "@/lib/timezone";
import type {
  IanaTimezone,
  ItemCategory,
  TransportMode,
  TripDraft,
  TripItem,
} from "@/lib/types/trip";
import {
  CloseGlyph,
  ExternalGlyph,
  GripGlyph,
  PlusGlyph,
  TrashGlyph,
} from "../Icons";

const CATEGORY_META: Record<
  ItemCategory,
  { label: string; badgeClass: string }
> = {
  wisata: { label: "Wisata", badgeClass: "bg-[#14453D]/10 text-[#14453D]" },
  kuliner: { label: "Kuliner", badgeClass: "bg-[#C45C3E]/15 text-[#B14D31]" },
  hotel: { label: "Hotel", badgeClass: "bg-[#181818]/10 text-[#181818]" },
  transport: { label: "Transport", badgeClass: "bg-[#14453D] text-white" },
  bebas: { label: "Bebas", badgeClass: "bg-[#E6E2DA] text-[#181818]" },
};

const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  pesawat: "Pesawat",
  kai: "Kereta (KAI)",
  kapal: "Kapal / Fastboat",
  bus: "Bus / Shuttle",
  darat: "Mobil / Motor",
};

const OFFICIAL_URLS: Record<TransportMode, string> = {
  pesawat: "https://www.traveloka.com/id-id/flight",
  kai: "https://booking.kai.id",
  kapal: "https://www.ferizy.com",
  bus: "https://www.traveloka.com/id-id/bus-and-shuttle",
  darat: "https://bpjt.pu.go.id/cek-tarif-tol",
};

function reindexDayItems(items: TripItem[]): TripItem[] {
  const byDay = new Map<number, TripItem[]>();
  for (const item of items) {
    const list = byDay.get(item.dayNumber) ?? [];
    list.push(item);
    byDay.set(item.dayNumber, list);
  }
  const result: TripItem[] = [];
  for (const list of byDay.values()) {
    list
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .forEach((item, index) => {
        result.push({ ...item, sortOrder: index });
      });
  }
  return result.sort((a, b) => a.dayNumber - b.dayNumber || a.sortOrder - b.sortOrder);
}

interface SortableItemCardProps {
  item: TripItem;
  daysCount: number;
  onEdit: (item: TripItem) => void;
  onDelete: (id: string) => void;
  onMoveDay: (id: string, nextDay: number) => void;
}

function ItemCardVisual({
  item,
  daysCount,
  onEdit,
  onDelete,
  onMoveDay,
  dragHandleProps,
  isOverlay = false,
}: SortableItemCardProps & {
  dragHandleProps?: React.HTMLAttributes<HTMLButtonElement>;
  isOverlay?: boolean;
}) {
  const catMeta = CATEGORY_META[item.category];
  const durationMin = calculateDurationMinutes(item.startUtcIso, item.endUtcIso);
  const durationText = formatDurationLabel(durationMin);

  const isTransport = item.category === "transport" && item.transport;
  const originTz = isTransport ? item.transport!.originTimezone : item.timezone;
  const destTz = isTransport ? item.transport!.destinationTimezone : item.timezone;
  const shiftLabel = isTransport ? getTimezoneShiftLabel(originTz, destTz) : null;

  return (
    <article
      className={`rounded-xl bg-[#FFFFFF] border p-4 transition-colors ${
        isOverlay
          ? "border-[#14453D] shadow-xl rotate-[0.5deg]"
          : "border-[#E6E2DA] hover:border-[#181818]/30"
      }`}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          aria-label={`Seret untuk memindahkan ${item.title}`}
          className="mt-0.5 inline-flex h-9 w-7 shrink-0 items-center justify-center rounded-lg text-[#6B6B6B] hover:bg-[#F8F7F4] hover:text-[#181818] touch-none cursor-grab active:cursor-grabbing"
          {...dragHandleProps}
        >
          <GripGlyph className="w-4 h-4" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${catMeta.badgeClass}`}
            >
              {catMeta.label}
              {isTransport
                ? ` · ${TRANSPORT_MODE_LABELS[item.transport!.mode]}`
                : ""}
            </span>

            <span className="text-[12px] font-semibold text-[#181818] tabular-nums">
              {formatLocalTime(item.startUtcIso, originTz)} →{" "}
              {formatLocalTime(item.endUtcIso, destTz)}
            </span>

            <span className="text-[12px] font-medium text-[#6B6B6B] tabular-nums">
              ({durationText})
            </span>

            {shiftLabel && (
              <span className="rounded-md bg-[#C45C3E]/15 px-2 py-0.5 text-[11px] font-semibold text-[#B14D31] tabular-nums">
                {shiftLabel}
              </span>
            )}
          </div>

          <h4 className="mt-2 text-[15px] font-bold text-[#181818] leading-snug">
            {item.title}
          </h4>

          {isTransport ? (
            <div className="mt-2 rounded-lg bg-[#F8F7F4] border border-[#E6E2DA] px-3 py-2.5 text-[13px] space-y-1">
              <p className="font-semibold text-[#181818]">
                {item.transport!.originLabel} → {item.transport!.destinationLabel}
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[#6B6B6B]">
                {item.transport!.carrierName && (
                  <span>Operator: {item.transport!.carrierName}</span>
                )}
                {item.transport!.seatInfo && (
                  <span className="tabular-nums">
                    Kursi/Gerbong: {item.transport!.seatInfo}
                  </span>
                )}
                {item.transport!.bookingRef && (
                  <span className="font-semibold text-[#181818] tabular-nums">
                    Kode: {item.transport!.bookingRef}
                  </span>
                )}
              </div>
              {item.transport!.officialUrl && (
                <a
                  href={item.transport!.officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 pt-0.5 text-[12px] font-semibold text-[#14453D] hover:underline"
                >
                  <span>Cek jadwal resmi</span>
                  <ExternalGlyph className="w-3 h-3" />
                </a>
              )}
            </div>
          ) : (
            <p className="mt-1 text-[13px] text-[#6B6B6B]">{item.locationLabel}</p>
          )}

          {item.notes && (
            <p className="mt-2 text-[13px] text-[#6B6B6B] leading-relaxed">
              {item.notes}
            </p>
          )}

          <div className="mt-3 pt-2.5 border-t border-[#E6E2DA] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {typeof item.estimateIdr === "number" && item.estimateIdr > 0 ? (
                <span className="text-[13px] font-semibold text-[#181818] tabular-nums">
                  Estimasi {formatRupiah(item.estimateIdr)}
                </span>
              ) : (
                <span className="text-[12px] text-[#6B6B6B]">
                  Tanpa estimasi biaya
                </span>
              )}
            </div>

            {!isOverlay && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label={`Pindahkan ${item.title} ke hari lain`}
                  value={item.dayNumber}
                  onChange={(event) =>
                    onMoveDay(item.id, Number.parseInt(event.target.value, 10))
                  }
                  className="min-h-[36px] rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-2 text-[12px] font-medium text-[#181818]"
                >
                  {Array.from({ length: daysCount }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={d}>
                      Hari {d}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => onEdit(item)}
                  className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-[#E6E2DA] bg-[#FFFFFF] px-3 text-[12px] font-semibold text-[#181818] hover:bg-[#F8F7F4]"
                >
                  Ubah
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  aria-label={`Hapus ${item.title}`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6B6B6B] hover:text-[#B14D31] hover:bg-[#F8F7F4]"
                >
                  <TrashGlyph className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

function SortableItemCard(props: SortableItemCardProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: props.item.id,
      data: { type: "item", dayNumber: props.item.dayNumber },
    });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  return (
    <div ref={setNodeRef} style={style}>
      <ItemCardVisual
        {...props}
        dragHandleProps={{ ...attributes, ...listeners }}
      />
    </div>
  );
}

function DayDropContainer({
  dayNumber,
  dateLabel,
  items,
  daysCount,
  onAddItem,
  onEditItem,
  onDeleteItem,
  onMoveDay,
}: {
  dayNumber: number;
  dateLabel: string;
  items: TripItem[];
  daysCount: number;
  onAddItem: (dayNumber: number) => void;
  onEditItem: (item: TripItem) => void;
  onDeleteItem: (id: string) => void;
  onMoveDay: (id: string, nextDay: number) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `day-${dayNumber}`,
    data: { type: "day", dayNumber },
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={`Jadwal Hari ${dayNumber}`}
      className={`rounded-2xl border p-4 sm:p-5 transition-colors ${
        isOver
          ? "bg-[#14453D]/5 border-[#14453D]"
          : "bg-[#F3F1EC]/65 border-[#E6E2DA]"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-[#E6E2DA]">
        <div>
          <h3 className="text-[17px] font-bold text-[#181818] tracking-[-0.015em]">
            Hari {dayNumber}
          </h3>
          <p className="text-[13px] text-[#6B6B6B] tabular-nums">{dateLabel}</p>
        </div>

        <button
          type="button"
          onClick={() => onAddItem(dayNumber)}
          className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[#FFFFFF] border border-[#E6E2DA] px-4 text-[13px] font-semibold text-[#181818] hover:bg-[#181818] hover:text-white hover:border-[#181818] transition-colors"
        >
          <PlusGlyph className="w-3.5 h-3.5" />
          <span>Tambah agenda</span>
        </button>
      </div>

      <SortableContext
        items={items.map((i) => i.id)}
        strategy={verticalListSortingStrategy}
      >
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#181818]/20 bg-[#FFFFFF]/70 px-4 py-7 text-center text-[13px] text-[#6B6B6B]">
            Belum ada agenda. Seret kartu ke sini atau tekan Tambah agenda.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((item) => (
              <SortableItemCard
                key={item.id}
                item={item}
                daysCount={daysCount}
                onEdit={onEditItem}
                onDelete={onDeleteItem}
                onMoveDay={onMoveDay}
              />
            ))}
          </div>
        )}
      </SortableContext>
    </section>
  );
}

interface ItemFormState {
  editingId: string | null;
  dayNumber: number;
  title: string;
  category: ItemCategory;
  locationLabel: string;
  startTime: string;
  endTime: string;
  timezone: IanaTimezone;
  estimateIdr: string;
  notes: string;
  transportMode: TransportMode;
  originLabel: string;
  originTimezone: IanaTimezone;
  destinationLabel: string;
  destinationTimezone: IanaTimezone;
  carrierName: string;
  seatInfo: string;
  bookingRef: string;
}

interface ItineraryTabProps {
  trip: TripDraft;
  onUpdateItems: (items: TripItem[]) => void;
  onUpdateDaysCount: (daysCount: number) => void;
  quickAddSignal: number;
}

export function ItineraryTab({
  trip,
  onUpdateItems,
  onUpdateDaysCount,
  quickAddSignal,
}: ItineraryTabProps) {
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [formState, setFormState] = useState<ItemFormState | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const openAddForm = (dayNumber: number) => {
    setFormError(null);
    setFormState({
      editingId: null,
      dayNumber,
      title: "",
      category: "wisata",
      locationLabel: trip.destination,
      startTime: "09:00",
      endTime: "11:00",
      timezone: trip.timezone,
      estimateIdr: "",
      notes: "",
      transportMode: "pesawat",
      originLabel: trip.origin
        ? `${trip.origin.name}${trip.origin.nearest_airport_iata ? ` (${trip.origin.nearest_airport_iata})` : ""}`
        : "",
      originTimezone: trip.origin?.timezone ?? trip.timezone,
      destinationLabel: trip.destination,
      destinationTimezone: trip.timezone,
      carrierName: "",
      seatInfo: "",
      bookingRef: "",
    });
  };

  useEffect(() => {
    if (quickAddSignal <= 0) return;
    const frame = window.requestAnimationFrame(() => {
      openAddForm(1);
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickAddSignal]);

  useEffect(() => {
    if (!formState) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFormState(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [formState]);

  const openEditForm = (item: TripItem) => {
    setFormError(null);
    const originTz = item.transport?.originTimezone ?? item.timezone;
    const destTz = item.transport?.destinationTimezone ?? item.timezone;
    const startParts = utcIsoToLocalParts(item.startUtcIso, originTz);
    const endParts = utcIsoToLocalParts(item.endUtcIso, destTz);

    setFormState({
      editingId: item.id,
      dayNumber: item.dayNumber,
      title: item.title,
      category: item.category,
      locationLabel: item.locationLabel,
      startTime: startParts.timeHm,
      endTime: endParts.timeHm,
      timezone: item.timezone,
      estimateIdr: item.estimateIdr ? String(item.estimateIdr) : "",
      notes: item.notes ?? "",
      transportMode: item.transport?.mode ?? "pesawat",
      originLabel: item.transport?.originLabel ?? "",
      originTimezone: originTz,
      destinationLabel: item.transport?.destinationLabel ?? item.locationLabel,
      destinationTimezone: destTz,
      carrierName: item.transport?.carrierName ?? "",
      seatInfo: item.transport?.seatInfo ?? "",
      bookingRef: item.transport?.bookingRef ?? "",
    });
  };

  const dayBuckets = useMemo(() => {
    const days = Array.from({ length: trip.daysCount }, (_, i) => i + 1);
    return days.map((dayNumber) => ({
      dayNumber,
      dateLabel: formatShortDateId(addDaysToYmd(trip.startDate, dayNumber - 1)),
      items: trip.items
        .filter((i) => i.dayNumber === dayNumber)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    }));
  }, [trip.daysCount, trip.startDate, trip.items]);

  const activeItem = activeDragId
    ? trip.items.find((i) => i.id === activeDragId) ?? null
    : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveDragId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragId(null);
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    if (activeId === overId) return;

    const dragged = trip.items.find((i) => i.id === activeId);
    if (!dragged) return;

    if (overId.startsWith("day-")) {
      const targetDay = Number.parseInt(overId.replace("day-", ""), 10);
      if (Number.isNaN(targetDay)) return;
      const targetCount = trip.items.filter(
        (i) => i.dayNumber === targetDay && i.id !== activeId
      ).length;
      const next = trip.items.map((item) =>
        item.id === activeId
          ? { ...item, dayNumber: targetDay, sortOrder: targetCount }
          : item
      );
      onUpdateItems(reindexDayItems(next));
      return;
    }

    const overItem = trip.items.find((i) => i.id === overId);
    if (!overItem) return;

    if (dragged.dayNumber === overItem.dayNumber) {
      const sameDay = trip.items
        .filter((i) => i.dayNumber === dragged.dayNumber)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const oldIndex = sameDay.findIndex((i) => i.id === activeId);
      const newIndex = sameDay.findIndex((i) => i.id === overId);
      if (oldIndex < 0 || newIndex < 0) return;

      const reordered = arrayMove(sameDay, oldIndex, newIndex).map((item, idx) => ({
        ...item,
        sortOrder: idx,
      }));
      const others = trip.items.filter((i) => i.dayNumber !== dragged.dayNumber);
      onUpdateItems(reindexDayItems([...others, ...reordered]));
    } else {
      const targetDay = overItem.dayNumber;
      const targetList = trip.items
        .filter((i) => i.dayNumber === targetDay)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      const insertAt = targetList.findIndex((i) => i.id === overId);
      const updatedDragged: TripItem = { ...dragged, dayNumber: targetDay };
      targetList.splice(insertAt < 0 ? targetList.length : insertAt, 0, updatedDragged);
      const reindexedTarget = targetList.map((item, idx) => ({
        ...item,
        sortOrder: idx,
      }));
      const others = trip.items.filter(
        (i) => i.id !== activeId && i.dayNumber !== targetDay
      );
      onUpdateItems(reindexDayItems([...others, ...reindexedTarget]));
    }
  };

  const handleMoveDay = (id: string, nextDay: number) => {
    const countInTarget = trip.items.filter(
      (i) => i.dayNumber === nextDay && i.id !== id
    ).length;
    const next = trip.items.map((item) =>
      item.id === id ? { ...item, dayNumber: nextDay, sortOrder: countInTarget } : item
    );
    onUpdateItems(reindexDayItems(next));
  };

  const handleDeleteItem = (id: string) => {
    onUpdateItems(reindexDayItems(trip.items.filter((i) => i.id !== id)));
  };

  const handleSaveForm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!formState) return;
    const title = formState.title.trim();
    if (!title) {
      setFormError("Nama agenda wajib diisi.");
      return;
    }

    const dayDate = addDaysToYmd(trip.startDate, formState.dayNumber - 1);
    const isTransport = formState.category === "transport";
    const startUtcIso = localWallTimeToUtcIso(
      dayDate,
      formState.startTime,
      isTransport ? formState.originTimezone : formState.timezone
    );
    const endUtcIso = localWallTimeToUtcIso(
      dayDate,
      formState.endTime,
      isTransport ? formState.destinationTimezone : formState.timezone
    );

    const parsedEstimate = Number.parseInt(
      formState.estimateIdr.replace(/[^\d]/g, ""),
      10
    );

    const existing = formState.editingId
      ? trip.items.find((i) => i.id === formState.editingId)
      : undefined;

    const newItem: TripItem = {
      id: formState.editingId ?? `item-${Date.now()}`,
      dayNumber: formState.dayNumber,
      sortOrder:
        existing && existing.dayNumber === formState.dayNumber
          ? existing.sortOrder
          : trip.items.filter((i) => i.dayNumber === formState.dayNumber).length,
      title,
      category: formState.category,
      startUtcIso,
      endUtcIso,
      timezone: isTransport ? formState.destinationTimezone : formState.timezone,
      locationLabel: isTransport
        ? formState.destinationLabel.trim() || trip.destination
        : formState.locationLabel.trim() || trip.destination,
      lat: existing?.lat,
      lng: existing?.lng,
      estimateIdr:
        Number.isFinite(parsedEstimate) && parsedEstimate > 0
          ? parsedEstimate
          : undefined,
      notes: formState.notes.trim() || undefined,
      transport: isTransport
        ? {
            mode: formState.transportMode,
            originLabel: formState.originLabel.trim() || "Asal",
            originTimezone: formState.originTimezone,
            destinationLabel: formState.destinationLabel.trim() || trip.destination,
            destinationTimezone: formState.destinationTimezone,
            carrierName: formState.carrierName.trim() || undefined,
            seatInfo: formState.seatInfo.trim() || undefined,
            bookingRef: formState.bookingRef.trim() || undefined,
            officialUrl: OFFICIAL_URLS[formState.transportMode],
          }
        : undefined,
    };

    const nextItems = formState.editingId
      ? trip.items.map((i) => (i.id === formState.editingId ? newItem : i))
      : [...trip.items, newItem];

    onUpdateItems(reindexDayItems(nextItems));
    setFormState(null);
  };

  const previewDuration = formState
    ? (() => {
        const dayDate = addDaysToYmd(trip.startDate, formState.dayNumber - 1);
        const startTz =
          formState.category === "transport"
            ? formState.originTimezone
            : formState.timezone;
        const endTz =
          formState.category === "transport"
            ? formState.destinationTimezone
            : formState.timezone;
        return formatDurationLabel(
          calculateDurationMinutes(
            localWallTimeToUtcIso(dayDate, formState.startTime, startTz),
            localWallTimeToUtcIso(dayDate, formState.endTime, endTz)
          )
        );
      })()
    : "";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold text-[#181818] tracking-[-0.015em]">
            Timeline perjalanan
          </h2>
          <p className="mt-1 text-[14px] text-[#6B6B6B]">
            Seret ikon pegangan di sisi kiri kartu untuk mengubah urutan atau pindah hari. Durasi lintas zona WIB, WITA, dan WIT dihitung otomatis.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onUpdateDaysCount(Math.min(14, trip.daysCount + 1))}
            className="inline-flex min-h-[42px] items-center justify-center rounded-full border border-[#E6E2DA] bg-[#FFFFFF] px-4 text-[13px] font-semibold text-[#181818] hover:border-[#181818]/35 transition-colors"
          >
            + Tambah hari
          </button>
          {trip.daysCount > 1 && (
            <button
              type="button"
              onClick={() => {
                const lastDay = trip.daysCount;
                const hasItemsOnLast = trip.items.some((i) => i.dayNumber === lastDay);
                if (hasItemsOnLast) {
                  const moved = trip.items.map((i) =>
                    i.dayNumber === lastDay ? { ...i, dayNumber: lastDay - 1 } : i
                  );
                  onUpdateItems(reindexDayItems(moved));
                }
                onUpdateDaysCount(lastDay - 1);
              }}
              className="inline-flex min-h-[42px] items-center justify-center rounded-full border border-[#E6E2DA] bg-[#FFFFFF] px-4 text-[13px] font-medium text-[#6B6B6B] hover:text-[#181818]"
            >
              Kurangi hari
            </button>
          )}
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="space-y-5">
          {dayBuckets.map((bucket) => (
            <DayDropContainer
              key={bucket.dayNumber}
              dayNumber={bucket.dayNumber}
              dateLabel={bucket.dateLabel}
              items={bucket.items}
              daysCount={trip.daysCount}
              onAddItem={openAddForm}
              onEditItem={openEditForm}
              onDeleteItem={handleDeleteItem}
              onMoveDay={handleMoveDay}
            />
          ))}
        </div>

        <DragOverlay>
          {activeItem ? (
            <ItemCardVisual
              item={activeItem}
              daysCount={trip.daysCount}
              onEdit={() => {}}
              onDelete={() => {}}
              onMoveDay={() => {}}
              isOverlay
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Add / edit modal */}
      {formState && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="item-form-title"
        >
          <button
            type="button"
            aria-label="Tutup form agenda"
            onClick={() => setFormState(null)}
            className="fixed inset-0 bg-[#181818]/50"
          />

          <form
            onSubmit={handleSaveForm}
            className="relative z-10 max-h-[90dvh] w-full sm:max-w-[560px] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5 sm:p-6 shadow-xl"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E6E2DA]">
              <h3
                id="item-form-title"
                className="text-[18px] font-bold text-[#181818]"
              >
                {formState.editingId ? "Ubah agenda" : "Tambah agenda baru"}
              </h3>
              <button
                type="button"
                onClick={() => setFormState(null)}
                aria-label="Tutup"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E6E2DA] text-[#181818]"
              >
                <CloseGlyph className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="item-category"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Kategori
                  </label>
                  <select
                    id="item-category"
                    value={formState.category}
                    onChange={(event) =>
                      setFormState({
                        ...formState,
                        category: event.target.value as ItemCategory,
                      })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                  >
                    {(Object.keys(CATEGORY_META) as ItemCategory[]).map((key) => (
                      <option key={key} value={key}>
                        {CATEGORY_META[key].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="item-day"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Hari ke-
                  </label>
                  <select
                    id="item-day"
                    value={formState.dayNumber}
                    onChange={(event) =>
                      setFormState({
                        ...formState,
                        dayNumber: Number.parseInt(event.target.value, 10),
                      })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                  >
                    {Array.from({ length: trip.daysCount }, (_, i) => i + 1).map(
                      (day) => (
                        <option key={day} value={day}>
                          Hari {day} (
                          {formatShortDateId(
                            addDaysToYmd(trip.startDate, day - 1)
                          )}
                          )
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="item-title"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Judul agenda
                </label>
                <input
                  id="item-title"
                  type="text"
                  value={formState.title}
                  onChange={(event) => {
                    setFormState({ ...formState, title: event.target.value });
                    if (formError) setFormError(null);
                  }}
                  placeholder={
                    formState.category === "transport"
                      ? "Contoh: Penerbangan ke tujuan"
                      : "Contoh: Trekking pagi Pulau Padar"
                  }
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[14px] placeholder:text-[#6B6B6B]"
                />
                {formError && (
                  <p className="mt-1 text-[12px] font-medium text-[#B14D31]">
                    {formError}
                  </p>
                )}
              </div>

              {formState.category === "transport" ? (
                <div className="rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="tr-mode"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Moda transportasi
                      </label>
                      <select
                        id="tr-mode"
                        value={formState.transportMode}
                        onChange={(event) =>
                          setFormState({
                            ...formState,
                            transportMode: event.target.value as TransportMode,
                          })
                        }
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px]"
                      >
                        {(Object.keys(TRANSPORT_MODE_LABELS) as TransportMode[]).map(
                          (m) => (
                            <option key={m} value={m}>
                              {TRANSPORT_MODE_LABELS[m]}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="tr-carrier"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Maskapai / Kereta / Operator
                      </label>
                      <input
                        id="tr-carrier"
                        type="text"
                        value={formState.carrierName}
                        onChange={(event) =>
                          setFormState({
                            ...formState,
                            carrierName: event.target.value,
                          })
                        }
                        placeholder="Contoh: KA Taksaka / Citilink"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="tr-origin"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Hub asal
                      </label>
                      <input
                        id="tr-origin"
                        type="text"
                        value={formState.originLabel}
                        onChange={(event) =>
                          setFormState({
                            ...formState,
                            originLabel: event.target.value,
                          })
                        }
                        placeholder="Bandara / Stasiun asal"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tr-origin-tz"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Zona waktu berangkat
                      </label>
                      <select
                        id="tr-origin-tz"
                        value={formState.originTimezone}
                        onChange={(event) =>
                          setFormState({
                            ...formState,
                            originTimezone: event.target.value as IanaTimezone,
                          })
                        }
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px]"
                      >
                        {TIMEZONE_OPTIONS.map((tz) => (
                          <option key={tz.value} value={tz.value}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="tr-dest"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Hub tujuan
                      </label>
                      <input
                        id="tr-dest"
                        type="text"
                        value={formState.destinationLabel}
                        onChange={(event) =>
                          setFormState({
                            ...formState,
                            destinationLabel: event.target.value,
                          })
                        }
                        placeholder="Bandara / Stasiun tujuan"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tr-dest-tz"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Zona waktu tiba
                      </label>
                      <select
                        id="tr-dest-tz"
                        value={formState.destinationTimezone}
                        onChange={(event) =>
                          setFormState({
                            ...formState,
                            destinationTimezone: event.target.value as IanaTimezone,
                          })
                        }
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px]"
                      >
                        {TIMEZONE_OPTIONS.map((tz) => (
                          <option key={tz.value} value={tz.value}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="tr-seat"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Gerbong / Kursi (opsional)
                      </label>
                      <input
                        id="tr-seat"
                        type="text"
                        value={formState.seatInfo}
                        onChange={(event) =>
                          setFormState({ ...formState, seatInfo: event.target.value })
                        }
                        placeholder="Contoh: Eks 4 / 7A"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tr-ref"
                        className="block text-[12px] font-semibold text-[#181818]"
                      >
                        Kode booking (opsional)
                      </label>
                      <input
                        id="tr-ref"
                        type="text"
                        value={formState.bookingRef}
                        onChange={(event) =>
                          setFormState({
                            ...formState,
                            bookingRef: event.target.value.toUpperCase(),
                          })
                        }
                        placeholder="Contoh: AB12CD"
                        className="mt-1 min-h-[42px] w-full rounded-xl border border-[#E6E2DA] bg-white px-3 text-[14px] tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="item-loc"
                      className="block text-[12px] font-semibold text-[#181818]"
                    >
                      Lokasi
                    </label>
                    <input
                      id="item-loc"
                      type="text"
                      value={formState.locationLabel}
                      onChange={(event) =>
                        setFormState({
                          ...formState,
                          locationLabel: event.target.value,
                        })
                      }
                      placeholder="Nama tempat atau area"
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[14px]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="item-tz"
                      className="block text-[12px] font-semibold text-[#181818]"
                    >
                      Zona waktu lokal
                    </label>
                    <select
                      id="item-tz"
                      value={formState.timezone}
                      onChange={(event) =>
                        setFormState({
                          ...formState,
                          timezone: event.target.value as IanaTimezone,
                        })
                      }
                      className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px]"
                    >
                      {TIMEZONE_OPTIONS.map((tz) => (
                        <option key={tz.value} value={tz.value}>
                          {tz.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="item-start"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Jam mulai / berangkat
                  </label>
                  <input
                    id="item-start"
                    type="time"
                    value={formState.startTime}
                    onChange={(event) =>
                      setFormState({ ...formState, startTime: event.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px] tabular-nums"
                  />
                </div>
                <div>
                  <label
                    htmlFor="item-end"
                    className="block text-[12px] font-semibold text-[#181818]"
                  >
                    Jam selesai / tiba
                  </label>
                  <input
                    id="item-end"
                    type="time"
                    value={formState.endTime}
                    onChange={(event) =>
                      setFormState({ ...formState, endTime: event.target.value })
                    }
                    className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px] tabular-nums"
                  />
                </div>
              </div>

              <p className="text-[12px] font-medium text-[#14453D] tabular-nums">
                Durasi tempuh aktual: {previewDuration}
              </p>

              <div>
                <label
                  htmlFor="item-estimate"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Estimasi biaya Rupiah (opsional)
                </label>
                <input
                  id="item-estimate"
                  type="text"
                  inputMode="numeric"
                  value={formState.estimateIdr}
                  onChange={(event) =>
                    setFormState({
                      ...formState,
                      estimateIdr: event.target.value.replace(/[^\d]/g, ""),
                    })
                  }
                  placeholder="Contoh: 250000"
                  className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[14px] tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="item-notes"
                  className="block text-[12px] font-semibold text-[#181818]"
                >
                  Catatan (opsional)
                </label>
                <textarea
                  id="item-notes"
                  rows={2}
                  value={formState.notes}
                  onChange={(event) =>
                    setFormState({ ...formState, notes: event.target.value })
                  }
                  placeholder="Tips waktu datang, barang yang perlu dibawa, dll."
                  className="mt-1 w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 py-2.5 text-[14px]"
                />
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5 pt-3 border-t border-[#E6E2DA]">
              <button
                type="button"
                onClick={() => setFormState(null)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#E6E2DA] px-5 text-[14px] font-semibold text-[#181818]"
              >
                Batal
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#14453D] px-6 text-[14px] font-semibold text-white hover:bg-[#0E332D]"
              >
                Simpan agenda
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
