// Public checkout URLs from Mayar.id or Lynk.id. Override via env when live.
export const MAYAR_TRIP_PASS_URL =
  process.env.NEXT_PUBLIC_MAYAR_TRIP_PASS_URL?.trim() || "";

export const MAYAR_JELAJAH_PASS_URL =
  process.env.NEXT_PUBLIC_MAYAR_JELAJAH_PASS_URL?.trim() || "";

export interface PricingPlan {
  id: "gratis" | "trip-pass" | "jelajah-pass";
  name: string;
  priceLabel: string;
  periodLabel: string;
  summary: string;
  quotaLabel: string;
  features: string[];
  highlighted: boolean;
  badgeLabel?: string;
  ctaLabel: string;
  ctaHref: string;
  isExternal: boolean;
  secondaryLinkLabel?: string;
  secondaryLinkHref?: string;
}

export const PRICING_PLANS: PricingPlan[] = [
  {
    id: "gratis",
    name: "Gratis (Trial)",
    priceLabel: "Rp0",
    periodLabel: "selamanya di browser",
    summary: "Coba susun rencana pertama langsung tanpa buat akun.",
    quotaLabel: "1 trip lokal · maks. 4 teman",
    features: [
      "Timeline itinerary lintas hari",
      "Kalkulator estimasi biaya dasar",
      "Hitung patungan (split bill) Rupiah",
      "Cetak ringkasan PDF ber-watermark",
    ],
    highlighted: false,
    ctaLabel: "Mulai di Mode Coba",
    ctaHref: "/demo",
    isExternal: false,
  },
  {
    id: "trip-pass",
    name: "Trip Pass",
    priceLabel: "Rp59.000",
    periodLabel: "per trip",
    summary: "Untuk satu perjalanan rombongan yang ingin rapi di satu tautan.",
    quotaLabel: "1 trip cloud · maks. 8 teman",
    features: [
      "Simpan ke cloud & edit bersama teman",
      "Tautan bagikan baca-saja untuk grup",
      "Unggah foto struk & tiket (maks. 5 MB)",
      "Pantau prakiraan cuaca BMKG per desa",
      "Ekspor PDF A4 bersih tanpa watermark",
    ],
    highlighted: true,
    badgeLabel: "Paling pas untuk 1 trip",
    ctaLabel: MAYAR_TRIP_PASS_URL ? "Beli Trip Pass" : "Klaim Kode Trip Pass",
    ctaHref: MAYAR_TRIP_PASS_URL || "/redeem?plan=trip-pass",
    isExternal: Boolean(MAYAR_TRIP_PASS_URL),
    secondaryLinkLabel: MAYAR_TRIP_PASS_URL ? "Sudah punya kode? Redeem" : undefined,
    secondaryLinkHref: MAYAR_TRIP_PASS_URL ? "/redeem?plan=trip-pass" : undefined,
  },
  {
    id: "jelajah-pass",
    name: "Jelajah Pass",
    priceLabel: "Rp129.000",
    periodLabel: "per 6 bulan",
    summary: "Cocok bagi traveler yang menyusun beberapa trip dalam setengah tahun.",
    quotaLabel: "Hingga 5 trip cloud · maks. 12 teman/trip",
    features: [
      "Semua fitur Trip Pass di setiap perjalanan",
      "Multi-trip aktif hingga 5 rencana sekaligus",
      "Cocok untuk keluarga besar & tim kecil",
      "PDF A4 bersih siap cetak semua trip",
    ],
    highlighted: false,
    ctaLabel: MAYAR_JELAJAH_PASS_URL ? "Beli Jelajah Pass" : "Klaim Kode Jelajah Pass",
    ctaHref: MAYAR_JELAJAH_PASS_URL || "/redeem?plan=jelajah-pass",
    isExternal: Boolean(MAYAR_JELAJAH_PASS_URL),
    secondaryLinkLabel: MAYAR_JELAJAH_PASS_URL
      ? "Sudah punya kode? Redeem"
      : undefined,
    secondaryLinkHref: MAYAR_JELAJAH_PASS_URL
      ? "/redeem?plan=jelajah-pass"
      : undefined,
  },
];
