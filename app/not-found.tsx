import Link from "next/link";
import { EditorialDivider } from "@/components/EditorialDivider";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center p-6 text-[#181818]">
      <div className="max-w-[460px] w-full text-center">
        <p className="text-[13px] font-semibold text-[#B14D31] tabular-nums">
          404 · Tidak ditemukan
        </p>
        <h1 className="mt-2 text-[28px] font-extrabold tracking-[-0.025em]">
          Halaman ini tidak ada
        </h1>
        <p className="mt-2.5 text-[14px] leading-[1.6] text-[#6B6B6B]">
          Tautan mungkin sudah berubah atau kamu belum memiliki akses ke perjalanan tersebut.
        </p>
        <EditorialDivider className="my-6" />
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[46px] items-center rounded-full bg-[#181818] px-6 text-[14px] font-semibold text-white hover:bg-[#14453D]"
          >
            Kembali ke beranda
          </Link>
          <Link
            href="/demo"
            className="inline-flex min-h-[46px] items-center rounded-full border border-[#E6E2DA] bg-white px-6 text-[14px] font-semibold text-[#181818]"
          >
            Coba Gratis
          </Link>
        </div>
      </div>
    </div>
  );
}
