"use client";

import Link from "next/link";

export default function TripError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6">
      <div className="max-w-[460px] w-full rounded-2xl bg-white border border-[#E6E2DA] p-7 text-center">
        <h1 className="text-[22px] font-extrabold text-[#181818]">
          Gagal memuat perjalanan
        </h1>
        <p className="mt-2 text-[14px] text-[#6B6B6B]">
          Terjadi kendala saat mengambil data dari server. Coba muat ulang halaman atau kembali ke dashboard.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="min-h-[44px] rounded-full bg-[#14453D] px-5 text-[14px] font-semibold text-white"
          >
            Coba lagi
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center rounded-full border border-[#E6E2DA] px-5 text-[14px] font-semibold text-[#181818]"
          >
            Ke Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
