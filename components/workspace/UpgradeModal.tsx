"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CloseGlyph, LockGlyph } from "../Icons";

export type UpgradeReason =
  | "member-limit"
  | "receipt-upload"
  | "clean-pdf"
  | "save-cloud";

const REASON_COPY: Record<
  UpgradeReason,
  { title: string; body: string }
> = {
  "member-limit": {
    title: "Batas 4 anggota di Mode Coba",
    body: "Mode coba gratis mendukung hingga 4 teman di satu browser. Aktifkan Trip Pass untuk mengundang hingga 8 teman (atau 12 teman dengan Jelajah Pass) dan sinkronisasi cloud.",
  },
  "receipt-upload": {
    title: "Unggah foto struk butuh Trip Pass",
    body: "Simpan bukti pembayaran dan foto tiket dengan aman di satu tempat agar semua teman bisa mengecek nota asli sebelum patungan dilunasi.",
  },
  "clean-pdf": {
    title: "Cetak PDF A4 bersih tanpa watermark",
    body: "Mode coba hanya menampilkan ringkasan browser. Trip Pass membuka ekspor PDF A4 bergaya editorial yang rapi dan bebas watermark untuk dibagikan ke rombongan.",
  },
  "save-cloud": {
    title: "Simpan draft perjalanan ke akun",
    body: "Draft perjalananmu sudah aman tersimpan di browser ini. Masuk atau aktifkan kode Trip Pass untuk menyimpan ke cloud, membuat tautan bagikan, dan memantau cuaca BMKG.",
  },
};

interface UpgradeModalProps {
  reason: UpgradeReason | null;
  onClose: () => void;
}

export function UpgradeModal({ reason, onClose }: UpgradeModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!reason) return;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [reason, onClose]);

  if (!reason) return null;

  const copy = REASON_COPY[reason];

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
    >
      <button
        type="button"
        aria-label="Tutup jendela"
        onClick={onClose}
        className="fixed inset-0 bg-[#181818]/50"
      />

      <div className="relative z-10 w-full sm:max-w-[460px] rounded-t-3xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-6 shadow-xl text-[#181818]">
        <div className="flex items-start justify-between gap-4">
          <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#14453D]/10 text-[#14453D]">
            <LockGlyph className="w-5 h-5" />
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup modal Trip Pass"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#E6E2DA] text-[#181818] hover:bg-[#F8F7F4]"
          >
            <CloseGlyph className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-4 text-[12px] font-semibold text-[#14453D]">
          Trip Pass · Rp59.000 / trip
        </p>
        <h2
          id="upgrade-modal-title"
          className="mt-1 text-[21px] font-extrabold tracking-[-0.02em] leading-[1.2]"
        >
          {copy.title}
        </h2>
        <p className="mt-2.5 text-[14px] leading-[1.6] text-[#6B6B6B]">
          {copy.body}
        </p>

        <div className="mt-6 flex flex-col gap-2.5">
          <Link
            href="/auth/sign-in?from=demo"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#14453D] px-5 text-[14px] font-semibold text-white hover:bg-[#0E332D] transition-colors"
          >
            Simpan &amp; Lanjutkan (Login)
          </Link>
          <Link
            href="/redeem?plan=trip-pass"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full border border-[#181818]/20 bg-[#F8F7F4] px-5 text-[14px] font-semibold text-[#181818] hover:border-[#181818]/40 transition-colors"
          >
            Sudah Punya Kode Akses
          </Link>
        </div>

        <p className="mt-4 text-center text-[12px] text-[#6B6B6B]">
          Draft di browser ini tetap tersimpan selama kamu belum menghapus data situs.
        </p>
      </div>
    </div>
  );
}
