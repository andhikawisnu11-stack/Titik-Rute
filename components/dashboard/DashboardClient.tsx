"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createCloudTripAction } from "@/app/actions/trip-actions";
import { findDestinationByKabOrName } from "@/lib/data/destinations";
import { loadSavedOrigin } from "@/lib/storage/origin-preference";
import { LocalTripAdapter } from "@/lib/storage/trip-adapter";
import type { TripDraft, TripOrigin } from "@/lib/types/trip";
import { DestinationCoverImage } from "../DestinationCoverImage";
import { CloseGlyph, PlayGlyph, PlusGlyph } from "../Icons";
import { OriginSelector } from "../OriginSelector";

interface DashboardTrip {
  id: string;
  title: string;
  destination: string;
  days_count: number;
  start_date: string | Date;
  timezone: string;
  tier: string;
  max_members: number;
  role: string;
  member_count: number;
}

interface DashboardEntitlement {
  id: string;
  tier: "trip_pass" | "jelajah_pass";
  max_trips: number;
  used_trips: number;
  max_members_per_trip: number;
  expires_at: string | Date | null;
}

interface DashboardTemplate {
  slug: string;
  title: string;
  regionLabel: string;
  durationLabel: string;
  days: number;
  timezone: string;
  style: string;
}

interface DashboardClientProps {
  userName: string;
  isAdmin: boolean;
  trips: DashboardTrip[];
  entitlements: DashboardEntitlement[];
  templates: DashboardTemplate[];
}

export function DashboardClient({
  userName,
  isAdmin,
  trips,
  entitlements,
  templates,
}: DashboardClientProps) {
  const router = useRouter();
  const [demoDraft, setDemoDraft] = useState<TripDraft | null>(null);
  const [origin, setOrigin] = useState<TripOrigin | null>(null);
  const [importing, setImporting] = useState(false);
  const [creatingSlug, setCreatingSlug] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const draft = new LocalTripAdapter().load();
      if (draft) setDemoDraft(draft);
      const savedOrigin = loadSavedOrigin();
      if (savedOrigin) setOrigin(savedOrigin);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!guideOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setGuideOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [guideOpen]);

  const remainingQuota = entitlements.reduce(
    (sum, e) => sum + Math.max(0, e.max_trips - e.used_trips),
    0
  );

  const handleImportDemo = async () => {
    if (!demoDraft) return;
    setImporting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/demo/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(demoDraft),
      });
      const payload = (await res.json()) as {
        ok?: boolean;
        tripId?: string;
        error?: string;
      };
      if (!res.ok || !payload.tripId) {
        setErrorMsg(payload.error ?? "Gagal mengimpor draft lokal.");
        return;
      }
      new LocalTripAdapter().clear();
      setDemoDraft(null);
      router.push(`/trip/${payload.tripId}`);
    } catch {
      setErrorMsg("Koneksi bermasalah saat mengimpor draft.");
    } finally {
      setImporting(false);
    }
  };

  const handleCreateTrip = async (templateSlug?: string, destination?: string) => {
    setCreatingSlug(templateSlug ?? "new");
    setErrorMsg(null);
    try {
      const res = await createCloudTripAction({
        templateSlug,
        destination,
        origin,
      });
      router.push(`/trip/${res.tripId}`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal membuat perjalanan baru."
      );
    } finally {
      setCreatingSlug(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold text-[#14453D]">
            Dashboard Perjalanan
          </p>
          <h1 className="mt-1 text-[28px] sm:text-[34px] font-extrabold tracking-[-0.03em] text-[#181818] leading-[1.12]">
            Halo, {userName}
          </h1>
          <p className="mt-2 text-[14px] text-[#6B6B6B] tabular-nums">
            Sisa kuota Trip Pass aktif:{" "}
            <strong className="text-[#181818]">{remainingQuota} trip</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#E6E2DA] bg-[#FFFFFF] px-4 text-[13px] font-semibold text-[#181818] hover:border-[#181818]/35"
          >
            <PlayGlyph className="w-3.5 h-3.5" />
            <span>Panduan 45 detik</span>
          </button>
          <Link
            href="/redeem"
            className="inline-flex min-h-[44px] items-center rounded-full border border-[#14453D] px-4 text-[13px] font-semibold text-[#14453D] hover:bg-[#14453D]/10"
          >
            Klaim Kode
          </Link>
          {isAdmin && (
            <Link
              href="/admin/codes"
              className="inline-flex min-h-[44px] items-center rounded-full border border-[#E6E2DA] bg-white px-4 text-[13px] font-semibold text-[#181818]"
            >
              Panel Admin
            </Link>
          )}
          <button
            type="button"
            disabled={creatingSlug !== null}
            onClick={() => handleCreateTrip(undefined, "Labuan Bajo")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#181818] px-5 text-[13px] font-semibold text-white hover:bg-[#14453D] disabled:opacity-60 transition-colors"
          >
            <PlusGlyph className="w-4 h-4" />
            <span>{creatingSlug === "new" ? "Membuat..." : "Trip Baru"}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#B14D31]/30 bg-[#FFFFFF] px-4 py-3 text-[13px] font-medium text-[#B14D31]">
          {errorMsg}
        </div>
      )}

      {demoDraft && (
        <section className="rounded-2xl bg-[#FFFFFF] border-2 border-[#14453D] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-[12px] font-semibold text-[#14453D]">
              Draft lokal terdeteksi
            </p>
            <h2 className="mt-1 text-[17px] font-bold text-[#181818]">
              Impor &ldquo;{demoDraft.title}&rdquo; dari Mode Coba?
            </h2>
            <p className="mt-1 text-[13px] text-[#6B6B6B]">
              {demoDraft.items.length} agenda, {demoDraft.expenses.length} pengeluaran, dan {demoDraft.checklist.length} ceklis siap disimpan ke akunmu.
            </p>
          </div>
          <button
            type="button"
            disabled={importing}
            onClick={handleImportDemo}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full bg-[#14453D] px-5 text-[13px] font-semibold text-white hover:bg-[#0E332D] disabled:opacity-60"
          >
            {importing ? "Mengimpor..." : "Impor sekarang"}
          </button>
        </section>
      )}

      {/* User trips */}
      <section aria-labelledby="heading-my-trips">
        <h2
          id="heading-my-trips"
          className="text-[19px] font-bold text-[#181818]"
        >
          Perjalanan kamu ({trips.length})
        </h2>

        {trips.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed border-[#E6E2DA] bg-[#FFFFFF] p-10 text-center">
            <p className="text-[15px] font-semibold text-[#181818]">
              Belum ada perjalanan tersimpan di akun ini.
            </p>
            <p className="mt-1.5 text-[14px] text-[#6B6B6B]">
              Klik Trip Baru atau duplikat salah satu rute siap pakai di bawah.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {trips.map((trip) => {
              const matched = findDestinationByKabOrName(trip.destination);
              return (
                <Link
                  key={trip.id}
                  href={`/trip/${trip.id}`}
                  className="group flex flex-col overflow-hidden rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] hover:border-[#14453D] transition-colors"
                >
                  <DestinationCoverImage
                    src={matched?.hero_image ?? null}
                    alt={`Pemandangan ${trip.destination}`}
                    fallbackGradient={
                      matched?.fallback_gradient ??
                      "linear-gradient(160deg, #14453D 0%, #24574a 52%, #3a5a40 100%)"
                    }
                    aspectClassName="aspect-[16/9]"
                    imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                    fallbackLabel={trip.destination}
                  >
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] z-10">
                      <span className="rounded-md bg-[#181818]/75 backdrop-blur-sm px-2 py-0.5 font-semibold text-white uppercase">
                        {trip.tier.replace("_", " ")}
                      </span>
                      <span className="rounded-md bg-white/90 backdrop-blur-sm px-2 py-0.5 font-semibold text-[#181818] tabular-nums">
                        {trip.member_count}/{trip.max_members} org
                      </span>
                    </div>
                  </DestinationCoverImage>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="text-[18px] font-bold text-[#181818] group-hover:text-[#14453D]">
                      {trip.title}
                    </h3>
                    <p className="mt-1 text-[13px] text-[#6B6B6B] tabular-nums">
                      {trip.destination} · {trip.days_count}H{Math.max(0, trip.days_count - 1)}M
                    </p>
                    <p className="mt-auto pt-3 mt-4 border-t border-[#E6E2DA] text-[12px] font-semibold text-[#14453D]">
                      Buka ruang kerja ({trip.role})
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Route templates duplication */}
      <section aria-labelledby="heading-dup-templates">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <h2
            id="heading-dup-templates"
            className="text-[19px] font-bold text-[#181818]"
          >
            Duplikat rute siap pakai
          </h2>
          <div className="w-full sm:w-[270px]">
            <OriginSelector
              id="dashboard-origin"
              mode="origin"
              label="Kota asal trip baru"
              value={origin}
              onChange={setOrigin}
              enableRemoteSearch={true}
              showSubBadge
              align="right"
              placeholder="Pilih kota asal..."
            />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {templates.map((tpl) => {
            const matched =
              findDestinationByKabOrName(tpl.title) ??
              findDestinationByKabOrName(tpl.slug);
            return (
              <div
                key={tpl.slug}
                className="group overflow-hidden rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] flex flex-col"
              >
                <DestinationCoverImage
                  src={matched?.hero_image ?? null}
                  alt={`Pemandangan ${tpl.title}`}
                  fallbackGradient={
                    matched?.fallback_gradient ??
                    "linear-gradient(160deg, #14453D 0%, #24574a 52%, #3a5a40 100%)"
                  }
                  aspectClassName="aspect-[16/9]"
                  imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                  fallbackLabel={tpl.regionLabel}
                  fallbackBadge={tpl.timezone}
                >
                  <span className="absolute top-2.5 right-2.5 z-10 rounded-md bg-[#181818]/75 backdrop-blur-sm px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums">
                    {tpl.durationLabel}
                  </span>
                </DestinationCoverImage>
                <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div>
                    <p className="text-[12px] font-medium text-[#6B6B6B] tabular-nums">
                      {tpl.regionLabel} · {tpl.timezone}
                    </p>
                    <h3 className="mt-1 text-[17px] font-bold text-[#181818]">
                      {tpl.title}
                    </h3>
                    <p className="mt-1 text-[13px] text-[#14453D]">{tpl.style}</p>
                  </div>
                  <button
                    type="button"
                    disabled={creatingSlug !== null}
                    onClick={() => handleCreateTrip(tpl.slug, tpl.title)}
                    className="inline-flex min-h-[42px] w-full items-center justify-center rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] px-4 text-[13px] font-semibold text-[#181818] hover:bg-[#181818] hover:text-white transition-colors disabled:opacity-60"
                  >
                    {creatingSlug === tpl.slug ? "Menyalin..." : "Duplikat Rute"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {guideOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guide-modal-title"
        >
          <button
            type="button"
            aria-label="Tutup panduan"
            onClick={() => setGuideOpen(false)}
            className="fixed inset-0 bg-[#181818]/55"
          />
          <div className="relative z-10 w-full max-w-[520px] rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-6 shadow-xl">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E6E2DA]">
              <h2 id="guide-modal-title" className="text-[18px] font-bold">
                Panduan singkat 45 detik
              </h2>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Tutup"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E6E2DA]"
              >
                <CloseGlyph className="w-4 h-4" />
              </button>
            </div>
            <div className="mt-4 space-y-3 text-[14px] leading-[1.6] text-[#6B6B6B]">
              <p>
                <strong className="text-[#181818]">1. Susun &amp; urutkan:</strong>{" "}
                Buka trip, tambah agenda wisata atau transport, lalu seret kartu antar hari. Jam WIB, WITA, dan WIT otomatis terhitung akurat.
              </p>
              <p>
                <strong className="text-[#181818]">2. Kunci estimasi:</strong>{" "}
                Pakai tab Estimasi &amp; Budget untuk menghitung hotel, makan, dan BBM lalu klik Kunci ke Anggaran.
              </p>
              <p>
                <strong className="text-[#181818]">3. Bagikan ke WhatsApp:</strong>{" "}
                Setelah semua nota dicatat, tekan Salin ke WhatsApp untuk mengirim ringkasan patungan minimal ke grup.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
