"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FloatingNavbar } from "@/components/FloatingNavbar";
import { LocalTripAdapter } from "@/lib/storage/trip-adapter";
import type { TripDraft } from "@/lib/types/trip";

const CODE_PATTERN = /^TR-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export default function RedeemPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [demoDraft, setDemoDraft] = useState<TripDraft | null>(null);
  const [importDemo, setImportDemo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const adapter = new LocalTripAdapter();
      const draft = adapter.load();
      if (draft) {
        setDemoDraft(draft);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (!CODE_PATTERN.test(normalized)) {
      setFeedback({
        kind: "error",
        text: "Format kode belum sesuai. Gunakan format TR-XXXX-XXXX dari email checkout.",
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    try {
      const response = await fetch("/api/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalized,
          importDemo: Boolean(demoDraft && importDemo),
          demoDraft: demoDraft && importDemo ? demoDraft : undefined,
        }),
      });

      const payload = (await response.json()) as {
        ok?: boolean;
        error?: string;
        importedTripId?: string | null;
        tier?: string;
      };

      if (response.status === 401) {
        setFeedback({
          kind: "error",
          text: "Silakan masuk ke akun terlebih dahulu sebelum menukarkan kode akses.",
        });
        return;
      }

      if (!response.ok || !payload.ok) {
        setFeedback({
          kind: "error",
          text: payload.error ?? "Kode akses belum dapat digunakan.",
        });
        return;
      }

      if (payload.importedTripId) {
        new LocalTripAdapter().clear();
        setFeedback({
          kind: "success",
          text: "Kode berhasil diaktifkan dan draft Mode Coba sudah dipindahkan ke akunmu.",
        });
        router.push(`/trip/${payload.importedTripId}`);
        return;
      }

      setFeedback({
        kind: "success",
        text: "Kode akses berhasil diaktifkan. Mengalihkan ke dashboard...",
      });
      router.push("/dashboard");
    } catch {
      setFeedback({
        kind: "error",
        text: "Koneksi bermasalah saat memverifikasi kode. Coba lagi.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <FloatingNavbar isHome={false} />

      <main
        id="konten-utama"
        className="w-full max-w-[540px] mx-auto px-4 sm:px-6 pt-28 md:pt-32 pb-28 md:pb-20"
      >
        <h1 className="text-[28px] sm:text-[34px] font-extrabold tracking-[-0.03em] leading-[1.12]">
          Klaim kode Trip Pass
        </h1>
        <p className="mt-3 text-[15px] leading-[1.6] text-[#6B6B6B]">
          Masukkan kode akses dari checkout Mayar.id atau Lynk.id untuk membuka simpan ke cloud, kolaborasi teman, dan PDF A4 bersih.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-8 rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-6"
          noValidate
        >
          <label
            htmlFor="redeem-code"
            className="block text-[13px] font-semibold text-[#181818]"
          >
            Kode akses
          </label>
          <input
            id="redeem-code"
            type="text"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="TR-XXXX-XXXX"
            autoComplete="off"
            className="mt-2 min-h-[48px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-4 text-[16px] font-semibold tracking-wider text-[#181818] placeholder:text-[#6B6B6B] tabular-nums"
          />

          {demoDraft && (
            <label className="mt-4 flex items-start gap-2.5 rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] p-3.5 text-[13px]">
              <input
                type="checkbox"
                checked={importDemo}
                onChange={(event) => setImportDemo(event.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#14453D]"
              />
              <span>
                <strong className="text-[#181818]">
                  Impor draft Mode Coba ({demoDraft.title})
                </strong>
                <span className="block text-[#6B6B6B] mt-0.5">
                  Jadwal, pengeluaran, dan ceklis lokal langsung dipindahkan ke akunmu setelah kode aktif.
                </span>
              </span>
            </label>
          )}

          {feedback && (
            <p
              role="status"
              className={`mt-3 text-[13px] leading-relaxed font-medium ${
                feedback.kind === "error"
                  ? "text-[#B14D31]"
                  : "text-[#14453D]"
              }`}
            >
              {feedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#14453D] px-5 text-[14px] font-semibold text-white hover:bg-[#0E332D] disabled:opacity-60 transition-colors"
          >
            {submitting ? "Memverifikasi kode..." : "Aktifkan kode akses"}
          </button>

          <p className="mt-3 text-[12px] text-[#6B6B6B]">
            Belum masuk akun?{" "}
            <Link
              href="/auth/sign-in?next=/redeem"
              className="font-semibold text-[#14453D] underline underline-offset-4"
            >
              Masuk sekarang
            </Link>
          </p>
        </form>

        <div className="mt-6 flex flex-wrap gap-4 text-[14px]">
          <Link
            href="/#harga"
            className="font-semibold text-[#14453D] underline underline-offset-4 hover:text-[#181818]"
          >
            Lihat detail paket
          </Link>
          <Link
            href="/demo"
            className="font-medium text-[#6B6B6B] hover:text-[#181818]"
          >
            Coba gratis dulu
          </Link>
        </div>
      </main>
    </div>
  );
}
