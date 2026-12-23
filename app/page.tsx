import Link from "next/link";
import { EditorialDivider } from "@/components/EditorialDivider";
import { FaqAccordion } from "@/components/FaqAccordion";
import { FloatingNavbar } from "@/components/FloatingNavbar";
import { HeroSlider } from "@/components/HeroSlider";
import {
  ArrowRightGlyph,
  BrandRouteIcon,
  CheckGlyph,
  ClockZoneGlyph,
  SplitBillGlyph,
  WeatherMapGlyph,
} from "@/components/Icons";
import { RouteTemplatesSection } from "@/components/RouteTemplatesSection";
import { SpotCategoryExplorer } from "@/components/SpotCategoryExplorer";
import { getAvailablePublicAssets } from "@/lib/assets";
import { PRICING_PLANS } from "@/lib/config/pricing";
import { getAllDestinations } from "@/lib/data/destinations";
import {
  EDITORIAL_PILLARS,
  HERO_SLIDES,
  ROUTE_TEMPLATES,
} from "@/lib/data/route-templates";

export const dynamic = "force-static";

const ALL_ASSET_PATHS = Array.from(
  new Set([
    ...HERO_SLIDES.map((s) => s.imageSrc),
    ...EDITORIAL_PILLARS.map((p) => p.imageSrc),
    ...ROUTE_TEMPLATES.map((t) => t.imageSrc),
    ...getAllDestinations()
      .map((d) => d.hero_image)
      .filter((img): img is string => Boolean(img)),
  ])
);

const TRUST_ITEMS = [
  {
    id: "zona",
    label: "Multi-zona waktu",
    detail: "WIB · WITA · WIT",
    Icon: ClockZoneGlyph,
  },
  {
    id: "split",
    label: "Split bill Rupiah",
    detail: "Hitung patungan otomatis",
    Icon: SplitBillGlyph,
  },
  {
    id: "cuaca",
    label: "Peta & cuaca BMKG",
    detail: "Rute visual & prakiraan desa",
    Icon: WeatherMapGlyph,
  },
];

export default function HomePage() {
  const availableAssets = getAvailablePublicAssets(ALL_ASSET_PATHS);

  return (
    <div className="min-h-screen bg-[#F8F7F4] text-[#181818]">
      <FloatingNavbar isHome />

      <main id="konten-utama">
        <HeroSlider availableAssets={availableAssets} />

        {/* Thin white trust strip */}
        <section
          aria-label="Fitur inti TitikRute"
          className="bg-[#FFFFFF] border-b border-[#E6E2DA]"
        >
          <div className="w-full max-w-[1140px] mx-auto px-4 sm:px-6 lg:px-8 py-4 md:py-5">
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-0 sm:divide-x sm:divide-[#E6E2DA]">
              {TRUST_ITEMS.map(({ id, label, detail, Icon }) => (
                <li
                  key={id}
                  className="flex items-center justify-start sm:justify-center gap-2.5 sm:px-4 text-[14px]"
                >
                  <Icon className="w-[18px] h-[18px] text-[#14453D] shrink-0" />
                  <span className="font-semibold text-[#181818]">{label}</span>
                  <span className="hidden lg:inline text-[13px] text-[#6B6B6B]">
                    {detail}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Editorial statement + asymmetric pillar cards */}
        <section
          id="editorial"
          aria-labelledby="heading-editorial"
          className="bg-[#F8F7F4] py-14 md:py-22"
        >
          <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center">
              <h2
                id="heading-editorial"
                className="font-extrabold tracking-[-0.03em] text-[#181818] leading-[1.1]"
                style={{ fontSize: "clamp(1.85rem, 3.6vw, 2.85rem)" }}
              >
                Rencana rapi. Jalan lebih santai.
              </h2>
              <EditorialDivider className="mt-6 md:mt-8" />
            </div>

            <div className="mt-10 md:mt-14 grid grid-cols-1 lg:grid-cols-[0.82fr_1.48fr] gap-8 lg:gap-12 items-center">
              <div>
                <h3
                  className="font-bold tracking-[-0.025em] text-[#181818] leading-[1.16]"
                  style={{ fontSize: "clamp(1.5rem, 2.4vw, 2rem)" }}
                >
                  Bukan sekadar daftar destinasi
                </h3>
                <p className="mt-4 text-[15px] leading-[1.65] text-[#6B6B6B] max-w-[400px]">
                  Susun urutan kota, estimasi tiket HTM dan transportasi, hingga pembagian patungan Rupiah satu rombongan dalam satu tautan yang nyaman dibuka di HP.
                </p>
                <div className="mt-6">
                  <Link
                    href="/demo"
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[#181818] px-6 text-[14px] font-semibold text-white hover:bg-[#14453D] active:scale-[0.98] transition-all"
                  >
                    <span>Buat trip</span>
                    <ArrowRightGlyph className="w-4 h-4 shrink-0" />
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-5">
                {EDITORIAL_PILLARS.map((pillar) => {
                  const hasImage = Boolean(availableAssets[pillar.imageSrc]);
                  return (
                    <a
                      key={pillar.id}
                      href={pillar.href}
                      className="group relative block aspect-[4/3] sm:aspect-[3/4] overflow-hidden rounded-2xl border border-[#E6E2DA]"
                      style={{ backgroundImage: pillar.fallbackGradient }}
                    >
                      {hasImage ? (
                        <img
                          src={pillar.imageSrc}
                          alt={pillar.imageAlt}
                          width={420}
                          height={560}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                        />
                      ) : (
                        <div className="h-full w-full relative" aria-hidden="true">
                          <svg
                            viewBox="0 0 300 400"
                            preserveAspectRatio="none"
                            className="absolute inset-x-0 bottom-0 h-[48%] w-full opacity-40"
                          >
                            <path
                              d="M0 190 C65 130 120 90 175 135 C225 170 265 95 300 120 L300 400 L0 400 Z"
                              fill="#0e1615"
                            />
                          </svg>
                        </div>
                      )}
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            "linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(16,18,17,0.72) 100%)",
                        }}
                      />
                      <span className="absolute bottom-4 left-4 text-[16px] font-bold text-white tracking-[-0.01em]">
                        {pillar.label}
                      </span>
                    </a>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Functional capability band separated by subtle borders, no card stacking */}
        <section
          id="fitur"
          aria-labelledby="heading-fitur"
          className="bg-[#F8F7F4] border-t border-[#E6E2DA] py-12 md:py-16"
        >
          <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
              <div>
                <p className="text-[12px] font-semibold text-[#B14D31] tabular-nums">
                  01 · WIB, WITA, WIT
                </p>
                <h3
                  id="heading-fitur"
                  className="mt-2 text-[19px] font-bold text-[#181818] tracking-[-0.015em]"
                >
                  Jam transit otomatis akurat
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#6B6B6B]">
                  Setiap kabupaten memiliki zona waktunya sendiri. Jadwal kedatangan dari Jakarta ke Labuan Bajo atau Raja Ampat tidak lagi meleset satu atau dua jam.
                </p>
              </div>
              <div>
                <p className="text-[12px] font-semibold text-[#B14D31] tabular-nums">
                  02 · Rupiah rapi
                </p>
                <h3 className="mt-2 text-[19px] font-bold text-[#181818] tracking-[-0.015em]">
                  Split bill tanpa spreadsheet
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#6B6B6B]">
                  Catat biaya bensin, sewa kapal, hotel, atau makan bersama dengan nominal Rupiah sejajar. Ringkasan patungan langsung siap disalin ke grup WhatsApp.
                </p>
              </div>
              <div>
                <p className="text-[12px] font-semibold text-[#B14D31] tabular-nums">
                  03 · Transparansi harga
                </p>
                <h3 className="mt-2 text-[19px] font-bold text-[#181818] tracking-[-0.015em]">
                  Estimasi referensi terbuka
                </h3>
                <p className="mt-2 text-[14px] leading-[1.6] text-[#6B6B6B]">
                  Angka biaya ditampilkan sebagai rentang referensi, bukan tarif pasti. Setiap item mudah dicocokkan langsung ke Traveloka, Access by KAI, atau Ferizy.
                </p>
              </div>
            </div>
          </div>
        </section>

        <RouteTemplatesSection availableAssets={availableAssets} />

        <SpotCategoryExplorer />

        {/* Pricing: 3 plans specified by PRD */}
        <section
          id="harga"
          aria-labelledby="heading-harga"
          className="bg-[#F8F7F4] py-16 md:py-22"
        >
          <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="max-w-[600px]">
              <h2
                id="heading-harga"
                className="font-bold tracking-[-0.025em] text-[#181818] leading-[1.15]"
                style={{ fontSize: "clamp(1.65rem, 2.8vw, 2.25rem)" }}
              >
                Bayar saat berangkat saja
              </h2>
              <p className="mt-2.5 text-[15px] leading-[1.6] text-[#6B6B6B]">
                Coba susun trip pertama gratis di browser. Saat siap simpan ke cloud dan ajak teman satu grup, cukup aktifkan satu kode akses tanpa langganan bulanan otomatis.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-5 md:gap-6 items-stretch">
              {PRICING_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`flex flex-col rounded-2xl p-6 md:p-7 ${
                    plan.highlighted
                      ? "bg-[#FFFFFF] border-2 border-[#14453D]"
                      : "bg-[#FFFFFF] border border-[#E6E2DA]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[18px] font-bold text-[#181818]">
                      {plan.name}
                    </h3>
                    {plan.badgeLabel && (
                      <span className="rounded-md bg-[#14453D] px-2.5 py-1 text-[12px] font-semibold text-white whitespace-nowrap">
                        {plan.badgeLabel}
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="text-[32px] font-extrabold tracking-[-0.03em] text-[#181818] tabular-nums">
                      {plan.priceLabel}
                    </span>
                    <span className="text-[13px] text-[#6B6B6B]">
                      {plan.periodLabel}
                    </span>
                  </div>

                  <p className="mt-2 text-[14px] font-medium text-[#14453D] tabular-nums">
                    {plan.quotaLabel}
                  </p>
                  <p className="mt-2 text-[14px] leading-[1.55] text-[#6B6B6B]">
                    {plan.summary}
                  </p>

                  <ul className="mt-6 flex-1 space-y-3 border-t border-[#E6E2DA] pt-5">
                    {plan.features.map((feature) => (
                      <li
                        key={feature}
                        className="flex items-start gap-2.5 text-[14px] text-[#181818]"
                      >
                        <CheckGlyph className="w-4 h-4 mt-0.5 shrink-0 text-[#14453D]" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-7">
                    {plan.isExternal ? (
                      <a
                        href={plan.ctaHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex min-h-[48px] w-full items-center justify-center rounded-full px-5 text-[14px] font-semibold transition-colors ${
                          plan.highlighted
                            ? "bg-[#14453D] text-white hover:bg-[#0E332D]"
                            : "bg-[#181818] text-white hover:bg-[#14453D]"
                        }`}
                      >
                        {plan.ctaLabel}
                      </a>
                    ) : (
                      <Link
                        href={plan.ctaHref}
                        className={`inline-flex min-h-[48px] w-full items-center justify-center rounded-full px-5 text-[14px] font-semibold transition-colors ${
                          plan.highlighted
                            ? "bg-[#14453D] text-white hover:bg-[#0E332D]"
                            : "bg-[#F8F7F4] border border-[#181818]/20 text-[#181818] hover:bg-[#181818] hover:text-white hover:border-[#181818]"
                        }`}
                      >
                        {plan.ctaLabel}
                      </Link>
                    )}

                    {plan.secondaryLinkHref && plan.secondaryLinkLabel && (
                      <Link
                        href={plan.secondaryLinkHref}
                        className="mt-3 block text-center text-[13px] font-medium text-[#6B6B6B] underline underline-offset-4 hover:text-[#181818]"
                      >
                        {plan.secondaryLinkLabel}
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section
          id="faq"
          aria-labelledby="heading-faq"
          className="bg-[#FFFFFF] border-t border-[#E6E2DA] py-16 md:py-22"
        >
          <div className="w-full max-w-[820px] mx-auto px-4 sm:px-6 lg:px-8">
            <h2
              id="heading-faq"
              className="font-bold tracking-[-0.025em] text-[#181818] leading-[1.15]"
              style={{ fontSize: "clamp(1.65rem, 2.8vw, 2.15rem)" }}
            >
              Pertanyaan yang sering ditanyakan
            </h2>
            <p className="mt-2.5 text-[15px] text-[#6B6B6B]">
              Penjelasan singkat seputar cara pakai, kode akses, dan akurasi estimasi biaya.
            </p>
            <div className="mt-8">
              <FaqAccordion />
            </div>
          </div>
        </section>
      </main>

      {/* Clean editorial footer with extra mobile bottom padding for the glass dock */}
      <footer className="bg-[#F8F7F4] border-t border-[#E6E2DA] pt-12 pb-28 md:pb-12">
        <div className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-8">
            <div className="max-w-[340px]">
              <Link
                href="/"
                className="inline-flex items-center gap-2 font-bold text-[16px] tracking-tight text-[#181818]"
              >
                <BrandRouteIcon className="w-5 h-5" />
                <span>TitikRute</span>
              </Link>
              <p className="mt-3 text-[14px] leading-[1.6] text-[#6B6B6B]">
                Perencana perjalanan Indonesia untuk traveler individu dan rombongan teman lintas WIB, WITA, dan WIT.
              </p>
            </div>

            <div className="flex flex-wrap gap-12 sm:gap-16 text-[14px]">
              <div>
                <p className="font-semibold text-[#181818]">Halaman</p>
                <ul className="mt-3 space-y-2 text-[#6B6B6B]">
                  <li>
                    <a href="#editorial" className="hover:text-[#181818]">
                      Itinerary
                    </a>
                  </li>
                  <li>
                    <a href="#rute-siap-pakai" className="hover:text-[#181818]">
                      Rute siap pakai
                    </a>
                  </li>
                  <li>
                    <a href="#harga" className="hover:text-[#181818]">
                      Harga paket
                    </a>
                  </li>
                  <li>
                    <a href="#faq" className="hover:text-[#181818]">
                      FAQ
                    </a>
                  </li>
                </ul>
              </div>

              <div>
                <p className="font-semibold text-[#181818]">Akses</p>
                <ul className="mt-3 space-y-2 text-[#6B6B6B]">
                  <li>
                    <Link href="/demo" className="hover:text-[#181818]">
                      Mode Coba Gratis
                    </Link>
                  </li>
                  <li>
                    <Link href="/redeem" className="hover:text-[#181818]">
                      Klaim Kode Akses
                    </Link>
                  </li>
                  <li>
                    <Link href="/auth/sign-in" className="hover:text-[#181818]">
                      Masuk Akun
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <EditorialDivider className="my-8 max-w-none" />

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[13px] text-[#6B6B6B]">
            <p>© 2026 TitikRute. Estimasi biaya bersifat referensi dan dapat berubah mengikuti jadwal resmi.</p>
            <p className="tabular-nums">WIB · WITA · WIT</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
