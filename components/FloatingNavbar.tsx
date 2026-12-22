"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  BrandRouteIcon,
  ChecklistGlyph,
  CloseGlyph,
  MapRouteGlyph,
  MenuGlyph,
  PlusGlyph,
  ScheduleGlyph,
  SearchGlyph,
  SplitBillGlyph,
} from "./Icons";

const NAV_LINKS = [
  { label: "Itinerary", href: "/#editorial" },
  { label: "Split Bill", href: "/#fitur" },
  { label: "Peta", href: "/#rute-siap-pakai" },
  { label: "Harga", href: "/#harga" },
];

export function FloatingNavbar({ isHome = true }: { isHome?: boolean }) {
  const [scrolled, setScrolled] = useState(!isHome);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const firstMenuLinkRef = useRef<HTMLAnchorElement>(null);

  const isScrolled = !isHome || scrolled;

  useEffect(() => {
    if (!isHome) return;

    const onScroll = () => {
      setScrolled(window.scrollY >= 80);
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isHome]);

  useEffect(() => {
    if (!menuOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    const frame = window.requestAnimationFrame(() => {
      firstMenuLinkRef.current?.focus();
    });

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.cancelAnimationFrame(frame);
    };
  }, [menuOpen]);

  const handleFindRoute = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (!isHome) return;
    const section = document.getElementById("rute-siap-pakai");
    if (!section) return;
    event.preventDefault();
    section.scrollIntoView({ behavior: "smooth" });
    window.setTimeout(() => {
      const input = document.getElementById("filter-destinasi");
      if (input instanceof HTMLInputElement) {
        input.focus({ preventScroll: true });
      }
    }, 350);
  };

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-50 pointer-events-none">
        {/* Desktop floating glass pill */}
        <div className="hidden md:flex justify-center px-4 lg:px-6 pt-5">
          <nav
            aria-label="Navigasi utama"
            className={`pointer-events-auto flex items-center justify-between gap-3 rounded-full transition-all duration-[250ms] ease-out ${
              isScrolled
                ? "w-full max-w-[920px] px-4 py-2 bg-[#F8F7F4]/88 backdrop-blur-xl border border-black/10 shadow-md text-[#181818]"
                : "w-full max-w-[1140px] px-5 py-2.5 bg-[#181818]/30 backdrop-blur-xl border border-white/30 text-white"
            }`}
          >
            <div className="flex items-center gap-3 lg:gap-5 min-w-0">
              <Link
                href="/"
                className="flex items-center gap-2 font-bold tracking-tight text-[15px] whitespace-nowrap shrink-0 rounded-full px-1 py-1"
              >
                <BrandRouteIcon className="w-5 h-5 shrink-0" />
                <span>TitikRute</span>
              </Link>

              <Link
                href="/#rute-siap-pakai"
                onClick={handleFindRoute}
                className={`hidden lg:inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isScrolled
                    ? "bg-[#FFFFFF] border border-[#E6E2DA] text-[#595959] hover:text-[#181818] hover:border-[#181818]/30"
                    : "bg-white/15 border border-white/25 text-white hover:bg-white/25"
                }`}
              >
                <SearchGlyph className="w-3.5 h-3.5 shrink-0" />
                <span>Cari rute</span>
              </Link>
            </div>

            <div className="flex items-center gap-1 lg:gap-2">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-2.5 lg:px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isScrolled
                      ? "text-[#181818]/85 hover:text-[#181818] hover:bg-black/5"
                      : "text-white/95 hover:text-white hover:bg-white/15"
                  }`}
                >
                  {item.label}
                </Link>
              ))}

              <span
                aria-hidden="true"
                className={`mx-1 h-4 w-px shrink-0 ${
                  isScrolled ? "bg-[#181818]/15" : "bg-white/30"
                }`}
              />

              <Link
                href="/demo"
                className={`px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  isScrolled
                    ? "bg-[#181818] text-white hover:bg-[#14453D]"
                    : "bg-white text-[#181818] hover:bg-[#F8F7F4]"
                }`}
              >
                Coba Gratis
              </Link>

              <Link
                href="/auth/sign-in"
                className={`px-3 py-1.5 rounded-full text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isScrolled
                    ? "text-[#181818] hover:bg-black/5"
                    : "text-white border border-white/35 hover:bg-white/20"
                }`}
              >
                Masuk
              </Link>
            </div>
          </nav>
        </div>

        {/* Mobile compact header (< 768px) */}
        <div className="flex md:hidden items-center justify-between px-4 pt-3">
          <div
            className={`pointer-events-auto flex w-full items-center justify-between rounded-full px-3.5 py-2 transition-all duration-[250ms] ${
              isScrolled
                ? "bg-[#F8F7F4]/92 backdrop-blur-xl border border-black/10 shadow-md text-[#181818]"
                : "bg-[#181818]/35 backdrop-blur-xl border border-white/25 text-white"
            }`}
          >
            <Link
              href="/"
              className="flex items-center gap-2 font-bold tracking-tight text-[15px] min-h-[36px] px-1"
            >
              <BrandRouteIcon className="w-5 h-5 shrink-0" />
              <span>TitikRute</span>
            </Link>

            <div className="flex items-center gap-1.5">
              <Link
                href="/auth/sign-in"
                className={`inline-flex items-center justify-center rounded-full px-3.5 min-h-[36px] text-[13px] font-semibold transition-colors ${
                  isScrolled
                    ? "bg-[#181818] text-white"
                    : "bg-white text-[#181818]"
                }`}
              >
                Masuk
              </Link>
              <button
                ref={menuButtonRef}
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-controls="mobile-menu-drawer"
                aria-label={menuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
                className={`inline-flex items-center justify-center gap-1.5 rounded-full px-3 min-h-[36px] text-[13px] font-medium transition-colors ${
                  isScrolled
                    ? "border border-[#E6E2DA] bg-white text-[#181818]"
                    : "border border-white/30 bg-white/15 text-white"
                }`}
              >
                {menuOpen ? (
                  <CloseGlyph className="w-4 h-4 shrink-0" />
                ) : (
                  <MenuGlyph className="w-4 h-4 shrink-0" />
                )}
                <span>Menu</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile slide-down menu drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-[60] md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi TitikRute"
        >
          <button
            type="button"
            className="fixed inset-0 bg-[#181818]/45"
            aria-label="Tutup menu"
            onClick={() => {
              setMenuOpen(false);
              menuButtonRef.current?.focus();
            }}
          />
          <div
            id="mobile-menu-drawer"
            className="relative z-10 mx-4 mt-20 rounded-2xl bg-[#F8F7F4] border border-[#E6E2DA] p-5 shadow-xl text-[#181818]"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#E6E2DA]">
              <span className="text-sm font-semibold text-[#595959]">
                Navigasi
              </span>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  menuButtonRef.current?.focus();
                }}
                aria-label="Tutup menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#E6E2DA] bg-white text-[#181818]"
              >
                <CloseGlyph className="w-4 h-4" />
              </button>
            </div>
            <nav aria-label="Menu mobile" className="mt-3 flex flex-col gap-1">
              {NAV_LINKS.map((item, idx) => (
                <Link
                  key={item.href}
                  ref={idx === 0 ? firstMenuLinkRef : undefined}
                  href={item.href}
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-medium text-[#181818] hover:bg-[#E6E2DA]/50"
                >
                  {item.label}
                </Link>
              ))}
              <Link
                href="/#faq"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-medium text-[#181818] hover:bg-[#E6E2DA]/50"
              >
                Pertanyaan Umum
              </Link>
              <Link
                href="/redeem"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3 text-[15px] font-medium text-[#181818] hover:bg-[#E6E2DA]/50"
              >
                Klaim Kode Trip Pass
              </Link>
            </nav>
            <div className="mt-4 grid grid-cols-2 gap-2.5 pt-3 border-t border-[#E6E2DA]">
              <Link
                href="/demo"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#181818] px-4 text-sm font-semibold text-white"
              >
                Coba Gratis
              </Link>
              <Link
                href="/auth/sign-in"
                onClick={() => setMenuOpen(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#181818]/20 bg-white px-4 text-sm font-semibold text-[#181818]"
              >
                Masuk
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Mobile bottom floating glass dock (< 768px) */}
      <nav
        aria-label="Navigasi bawah cepat"
        className="fixed inset-x-0 bottom-0 z-40 flex justify-center px-3 md:hidden pointer-events-none"
        style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom))" }}
      >
        <div className="pointer-events-auto flex w-full max-w-[380px] items-center justify-between rounded-full bg-[#F8F7F4]/92 backdrop-blur-xl border border-black/10 px-2 py-1.5 shadow-lg text-[#181818]">
          <Link
            href="/#rute-siap-pakai"
            className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium text-[#181818]/85 hover:text-[#14453D] active:bg-black/5"
          >
            <ScheduleGlyph className="w-[18px] h-[18px]" />
            <span>Jadwal</span>
          </Link>
          <Link
            href="/#fitur"
            className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium text-[#181818]/85 hover:text-[#14453D] active:bg-black/5"
          >
            <MapRouteGlyph className="w-[18px] h-[18px]" />
            <span>Peta</span>
          </Link>
          <Link
            href="/demo"
            aria-label="Buat trip baru di mode coba"
            className="mx-1 inline-flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-full bg-[#14453D] text-white shadow-sm hover:bg-[#0E332D] active:scale-95 transition-transform"
          >
            <PlusGlyph className="w-5 h-5" />
          </Link>
          <Link
            href="/#harga"
            className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium text-[#181818]/85 hover:text-[#14453D] active:bg-black/5"
          >
            <SplitBillGlyph className="w-[18px] h-[18px]" />
            <span>Budget</span>
          </Link>
          <Link
            href="/#faq"
            className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium text-[#181818]/85 hover:text-[#14453D] active:bg-black/5"
          >
            <ChecklistGlyph className="w-[18px] h-[18px]" />
            <span>Ceklis</span>
          </Link>
        </div>
      </nav>
    </>
  );
}
