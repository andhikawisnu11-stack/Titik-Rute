"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";

interface AuthPanelProps {
  authReady: boolean;
  nextPath: string;
}

export function AuthPanel({ authReady, nextPath }: AuthPanelProps) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState<"google" | "email" | null>(null);
  const [message, setMessage] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);

  const safeCallback = nextPath.startsWith("/") ? nextPath : "/dashboard";

  const handleGoogleSignIn = async () => {
    if (!authReady) {
      setMessage({
        kind: "error",
        text: "Koneksi masuk akun belum dikonfigurasi pada server ini.",
      });
      return;
    }
    setLoading("google");
    setMessage(null);
    try {
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: safeCallback,
      });
      if (res?.error) {
        setMessage({
          kind: "error",
          text: res.error.message || "Gagal memulai login Google.",
        });
      }
    } catch {
      setMessage({
        kind: "error",
        text: "Terjadi kendala saat menghubungkan ke layanan Google. Coba lagi sebentar lagi.",
      });
    } finally {
      setLoading(null);
    }
  };

  const handleMagicLink = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setMessage({ kind: "error", text: "Masukkan alamat email yang valid." });
      return;
    }
    if (!authReady) {
      setMessage({
        kind: "error",
        text: "Koneksi masuk akun belum dikonfigurasi pada server ini.",
      });
      return;
    }

    setLoading("email");
    setMessage(null);
    try {
      const magicFn = (
        authClient.signIn as unknown as {
          magicLink?: (args: {
            email: string;
            callbackURL: string;
          }) => Promise<{ error?: { message?: string } }>;
        }
      ).magicLink;

      if (!magicFn) {
        setMessage({
          kind: "error",
          text: "Login tautan email belum diaktifkan. Gunakan tombol Masuk dengan Google.",
        });
        return;
      }

      const res = await magicFn({ email: trimmed, callbackURL: safeCallback });
      if (res?.error) {
        setMessage({
          kind: "error",
          text: res.error.message || "Gagal mengirim tautan masuk ke email.",
        });
        return;
      }
      setMessage({
        kind: "success",
        text: `Tautan masuk telah dikirim ke ${trimmed}. Periksa kotak masuk atau folder spam.`,
      });
    } catch {
      setMessage({
        kind: "error",
        text: "Gagal mengirim email tautan masuk. Coba gunakan Google.",
      });
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E2DA] p-7 shadow-sm">
      <p className="text-[12px] font-semibold text-[#14453D]">
        Akses Cloud TitikRute
      </p>
      <h1 className="mt-1.5 text-[26px] font-extrabold tracking-[-0.025em] leading-[1.15] text-[#181818]">
        Masuk ke akun perjalananmu
      </h1>
      <p className="mt-2.5 text-[14px] leading-[1.6] text-[#6B6B6B]">
        Simpan itinerary multi-kota, aktifkan kode Trip Pass, dan edit patungan bersama teman satu grup.
      </p>

      {!authReady && (
        <div className="mt-4 rounded-xl bg-[#F8F7F4] border border-[#E6E2DA] px-3.5 py-2.5 text-[12px] text-[#6B6B6B]">
          Catatan pengelola: variabel lingkungan autentikasi server belum dipasang di deployment ini.
        </div>
      )}

      <div className="mt-6 space-y-4">
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading !== null}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full bg-[#181818] px-5 text-[14px] font-semibold text-white hover:bg-[#14453D] disabled:opacity-60 transition-colors"
        >
          <span>
            {loading === "google"
              ? "Menghubungkan ke Google..."
              : "Masuk dengan Google"}
          </span>
        </button>

        <div className="flex items-center gap-3 text-[12px] text-[#6B6B6B]">
          <span className="h-px flex-1 bg-[#E6E2DA]" />
          <span>atau lewat tautan email</span>
          <span className="h-px flex-1 bg-[#E6E2DA]" />
        </div>

        <form onSubmit={handleMagicLink} className="space-y-3" noValidate>
          <div>
            <label
              htmlFor="auth-email"
              className="block text-[12px] font-semibold text-[#181818]"
            >
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="kamu@email.com"
              className="mt-1 min-h-[46px] w-full rounded-xl border border-[#E6E2DA] bg-[#F8F7F4] px-3.5 text-[14px] text-[#181818]"
            />
          </div>

          <button
            type="submit"
            disabled={loading !== null}
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-full border border-[#181818]/20 bg-[#FFFFFF] px-5 text-[14px] font-semibold text-[#181818] hover:border-[#181818]/45 disabled:opacity-60 transition-colors"
          >
            {loading === "email" ? "Mengirim tautan..." : "Kirim tautan masuk"}
          </button>
        </form>

        {message && (
          <p
            role="status"
            className={`text-[13px] font-medium leading-relaxed ${
              message.kind === "error" ? "text-[#B14D31]" : "text-[#14453D]"
            }`}
          >
            {message.text}
          </p>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-[#E6E2DA] flex flex-wrap justify-between gap-2 text-[13px] text-[#6B6B6B]">
        <Link href="/demo" className="hover:text-[#181818] font-medium">
          Coba tanpa login
        </Link>
        <Link
          href="/redeem"
          className="font-semibold text-[#14453D] hover:text-[#181818]"
        >
          Klaim kode akses
        </Link>
      </div>
    </div>
  );
}
