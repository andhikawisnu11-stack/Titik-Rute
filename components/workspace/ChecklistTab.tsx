"use client";

import { useState } from "react";
import { PlusGlyph, TrashGlyph } from "../Icons";
import type { ChecklistCategory, ChecklistItem, TripDraft } from "@/lib/types/trip";

const CATEGORIES: { key: ChecklistCategory; label: string }[] = [
  { key: "dokumen", label: "Dokumen" },
  { key: "tiket", label: "Tiket" },
  { key: "packing", label: "Packing" },
  { key: "obat", label: "Obat & P3K" },
];

interface ChecklistTabProps {
  trip: TripDraft;
  onUpdate: (next: ChecklistItem[]) => void;
}

export function ChecklistTab({ trip, onUpdate }: ChecklistTabProps) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ChecklistCategory>("packing");
  const [assigneeId, setAssigneeId] = useState(trip.members[0]?.id ?? "");

  const doneCount = trip.checklist.filter((item) => item.done).length;
  const totalCount = trip.checklist.length;
  const percent = totalCount === 0 ? 0 : Math.round((doneCount / totalCount) * 100);

  const handleAdd = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    const newItem: ChecklistItem = {
      id: `chk-${Date.now()}`,
      title: trimmed,
      category,
      assigneeId: assigneeId || undefined,
      done: false,
    };

    onUpdate([...trip.checklist, newItem]);
    setTitle("");
  };

  const toggleItem = (id: string) => {
    onUpdate(
      trip.checklist.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item
      )
    );
  };

  const updateAssignee = (id: string, memberId: string) => {
    onUpdate(
      trip.checklist.map((item) =>
        item.id === id ? { ...item, assigneeId: memberId || undefined } : item
      )
    );
  };

  const removeItem = (id: string) => {
    onUpdate(trip.checklist.filter((item) => item.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] font-bold text-[#181818] tracking-[-0.015em]">
            Ceklis keberangkatan
          </h2>
          <p className="mt-1 text-[14px] text-[#6B6B6B]">
            Bagi tugas bawaan dan dokumen agar tidak ada yang tertinggal saat hari berangkat.
          </p>
        </div>

        <div className="w-full sm:w-[220px]">
          <div className="flex items-center justify-between text-[13px] font-medium tabular-nums">
            <span className="text-[#6B6B6B]">Selesai</span>
            <span className="text-[#14453D] font-bold">
              {doneCount}/{totalCount} ({percent}%)
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full rounded-full bg-[#E6E2DA] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#14453D] transition-all duration-200"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Add form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-[1.5fr_0.85fr_0.85fr_auto] gap-3 md:items-end">
          <div>
            <label
              htmlFor="chk-title"
              className="block text-[12px] font-semibold text-[#181818]"
            >
              Item baru
            </label>
            <input
              id="chk-title"
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Contoh: Powerbank & kabel cadangan"
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[14px] text-[#181818] placeholder:text-[#6B6B6B]"
            />
          </div>

          <div>
            <label
              htmlFor="chk-category"
              className="block text-[12px] font-semibold text-[#181818]"
            >
              Kategori
            </label>
            <select
              id="chk-category"
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as ChecklistCategory)
              }
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px] text-[#181818]"
            >
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="chk-assignee"
              className="block text-[12px] font-semibold text-[#181818]"
            >
              Penanggung jawab
            </label>
            <select
              id="chk-assignee"
              value={assigneeId}
              onChange={(event) => setAssigneeId(event.target.value)}
              className="mt-1 min-h-[44px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3 text-[14px] text-[#181818]"
            >
              <option value="">Semua anggota</option>
              {trip.members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#181818] px-5 text-[14px] font-semibold text-white hover:bg-[#14453D] transition-colors whitespace-nowrap"
          >
            <PlusGlyph className="w-4 h-4" />
            <span>Tambah</span>
          </button>
        </div>
      </form>

      {/* Grouped lists */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {CATEGORIES.map((cat) => {
          const items = trip.checklist.filter((item) => item.category === cat.key);
          return (
            <section
              key={cat.key}
              className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-5"
            >
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E6E2DA]">
                <h3 className="text-[15px] font-bold text-[#181818]">
                  {cat.label}
                </h3>
                <span className="text-[12px] font-medium text-[#6B6B6B] tabular-nums">
                  {items.filter((i) => i.done).length}/{items.length}
                </span>
              </div>

              {items.length === 0 ? (
                <p className="py-5 text-[13px] text-[#6B6B6B]">
                  Belum ada item di kategori {cat.label.toLowerCase()}.
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-[#E6E2DA]">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2.5 py-2.5"
                    >
                      <label className="flex min-w-0 flex-1 items-start gap-2.5 py-1">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => toggleItem(item.id)}
                          className="mt-1 h-4 w-4 rounded border-[#181818]/30 accent-[#14453D]"
                        />
                        <span
                          className={`text-[14px] leading-snug ${
                            item.done
                              ? "line-through text-[#6B6B6B]"
                              : "text-[#181818]"
                          }`}
                        >
                          {item.title}
                        </span>
                      </label>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          aria-label={`Penanggung jawab untuk ${item.title}`}
                          value={item.assigneeId ?? ""}
                          onChange={(event) =>
                            updateAssignee(item.id, event.target.value)
                          }
                          className="min-h-[34px] max-w-[104px] rounded-lg border border-[#E6E2DA] bg-[#F8F7F4] px-2 text-[12px] text-[#181818]"
                        >
                          <option value="">Semua</option>
                          {trip.members.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Hapus ${item.title}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6B6B6B] hover:text-[#B14D31] hover:bg-[#F8F7F4]"
                        >
                          <TrashGlyph className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
