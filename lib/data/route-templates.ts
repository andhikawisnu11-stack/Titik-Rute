export type TripStyle =
  | "Pulau & Kapal"
  | "KAI & Kuliner"
  | "Bahari & Pulau"
  | "Santai & Alam"
  | "Weekend Singkat";

export type BudgetTier = "hemat" | "menengah" | "nyaman";

export interface RouteTemplate {
  slug: string;
  title: string;
  regionLabel: string;
  durationLabel: string;
  days: number;
  nights: number;
  timezone: "WIB" | "WITA" | "WIT";
  estimateIdrMin: number;
  estimateIdrMax: number;
  estimateShort: string;
  style: TripStyle;
  budgetTier: BudgetTier;
  highlights: string[];
  recommendedMonths: number[];
  seasonHint: string;
  imageSrc: string;
  imageAlt: string;
  fallbackGradient: string;
  stayDefault: "backpacker" | "budget" | "mid" | "resort";
}

// Keep aligned with db/seed.sql route templates for zero-DB static rendering on /.
export const ROUTE_TEMPLATES: RouteTemplate[] = [
  {
    slug: "labuan-bajo-4h3m",
    title: "Labuan Bajo",
    regionLabel: "NTT",
    durationLabel: "4H3M",
    days: 4,
    nights: 3,
    timezone: "WITA",
    estimateIdrMin: 4200000,
    estimateIdrMax: 5400000,
    estimateShort: "Rp4,2–5,4 jt",
    style: "Pulau & Kapal",
    budgetTier: "menengah",
    highlights: ["Pulau Padar", "Pink Beach", "Rinca", "Sunset Bukit Sylvia"],
    recommendedMonths: [4, 5, 6, 7, 8, 9, 10],
    seasonHint: "Apr–Okt (cerah)",
    imageSrc: "/hero/padar.jpg",
    imageAlt: "Pemandangan teluk Pulau Padar di Labuan Bajo saat sore",
    fallbackGradient:
      "linear-gradient(160deg, #1b3f4a 0%, #2a5f68 46%, #7d5a47 100%)",
    stayDefault: "mid",
  },
  {
    slug: "yogyakarta-solo-3h2m",
    title: "Yogyakarta–Solo",
    regionLabel: "Jawa",
    durationLabel: "3H2M",
    days: 3,
    nights: 2,
    timezone: "WIB",
    estimateIdrMin: 1400000,
    estimateIdrMax: 1900000,
    estimateShort: "Rp1,4–1,9 jt",
    style: "KAI & Kuliner",
    budgetTier: "hemat",
    highlights: ["Candi Prambanan", "Kereta Bandara & KRL Solo", "Pasar Gede"],
    recommendedMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    seasonHint: "Sepanjang tahun",
    imageSrc: "/hero/prambanan.jpg",
    imageAlt: "Kompleks Candi Prambanan di Yogyakarta pada pagi hari",
    fallbackGradient:
      "linear-gradient(160deg, #3b352f 0%, #5c4938 48%, #8f6342 100%)",
    stayDefault: "budget",
  },
  {
    slug: "raja-ampat-5h4m",
    title: "Raja Ampat",
    regionLabel: "Papua",
    durationLabel: "5H4M",
    days: 5,
    nights: 4,
    timezone: "WIT",
    estimateIdrMin: 6800000,
    estimateIdrMax: 8500000,
    estimateShort: "Rp6,8–8,5 jt",
    style: "Bahari & Pulau",
    budgetTier: "nyaman",
    highlights: ["Wayag", "Piaynemo", "Arborek", "Laguna Misool / Waisai"],
    recommendedMonths: [10, 11, 12, 1, 2, 3, 4],
    seasonHint: "Okt–Apr (laut tenang)",
    imageSrc: "/hero/wayag.jpg",
    imageAlt: "Gugusan pulau karst hijau di Wayag, Raja Ampat",
    fallbackGradient:
      "linear-gradient(160deg, #0d3a3c 0%, #145452 46%, #1f6d6c 100%)",
    stayDefault: "mid",
  },
  {
    slug: "bali-nusa-penida-4h3m",
    title: "Bali & Nusa Penida",
    regionLabel: "Bali",
    durationLabel: "4H3M",
    days: 4,
    nights: 3,
    timezone: "WITA",
    estimateIdrMin: 2600000,
    estimateIdrMax: 3600000,
    estimateShort: "Rp2,6–3,6 jt",
    style: "Santai & Alam",
    budgetTier: "menengah",
    highlights: ["Kelingking Cliff", "Crystal Bay", "Ubud", "Sanur Fastboat"],
    recommendedMonths: [4, 5, 6, 7, 8, 9, 10],
    seasonHint: "Apr–Okt (musim kemarau)",
    imageSrc: "/routes/nusa-penida.jpg",
    imageAlt: "Tebing pesisir dan laut biru di Nusa Penida, Bali",
    fallbackGradient:
      "linear-gradient(160deg, #133e47 0%, #1b5c58 48%, #476c52 100%)",
    stayDefault: "mid",
  },
  {
    slug: "bandung-weekend-2h1m",
    title: "Bandung Weekend",
    regionLabel: "Jawa",
    durationLabel: "2H1M",
    days: 2,
    nights: 1,
    timezone: "WIB",
    estimateIdrMin: 850000,
    estimateIdrMax: 1350000,
    estimateShort: "Rp850 rb–1,35 jt",
    style: "Weekend Singkat",
    budgetTier: "hemat",
    highlights: ["Kebun Teh Ciwidey", "Kopi Lembang", "Jalan Braga"],
    recommendedMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    seasonHint: "Sepanjang tahun",
    imageSrc: "/routes/bandung.jpg",
    imageAlt: "Perkebunan teh berkabut di dataran tinggi Bandung",
    fallbackGradient:
      "linear-gradient(160deg, #14453d 0%, #24574a 52%, #4a6b59 100%)",
    stayDefault: "budget",
  },
];

export const BUDGET_FILTER_OPTIONS: { value: "" | BudgetTier; label: string }[] = [
  { value: "", label: "Semua budget" },
  { value: "hemat", label: "Di bawah Rp2 jt" },
  { value: "menengah", label: "Rp2 jt – Rp5,5 jt" },
  { value: "nyaman", label: "Di atas Rp5,5 jt" },
];

export const STYLE_FILTER_OPTIONS: TripStyle[] = [
  "Pulau & Kapal",
  "KAI & Kuliner",
  "Bahari & Pulau",
  "Santai & Alam",
  "Weekend Singkat",
];

export interface HeroSlide {
  id: string;
  location: string;
  localTime: string;
  timezone: "WIB" | "WITA" | "WIT";
  imageSrc: string;
  imageAlt: string;
  fallbackGradient: string;
  ridgeColorBack: string;
  ridgeColorFront: string;
  defaultDestination: string;
}

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: "bromo",
    location: "Gunung Bromo",
    localTime: "05:38",
    timezone: "WIB",
    imageSrc: "/hero/bromo.jpg",
    imageAlt: "Sunrise berkabut di kaldera Gunung Bromo, Jawa Timur",
    fallbackGradient:
      "linear-gradient(180deg, #3a4a55 0%, #5c6363 32%, #8e6c52 62%, #3a3129 100%)",
    ridgeColorBack: "rgba(37, 46, 51, 0.55)",
    ridgeColorFront: "rgba(24, 24, 24, 0.72)",
    defaultDestination: "Bromo",
  },
  {
    id: "padar",
    location: "Pulau Padar, Labuan Bajo",
    localTime: "17:42",
    timezone: "WITA",
    imageSrc: "/hero/padar.jpg",
    imageAlt: "Panorama teluk Pulau Padar di Labuan Bajo saat senja",
    fallbackGradient:
      "linear-gradient(180deg, #274452 0%, #2f606b 36%, #996a4b 72%, #232a2c 100%)",
    ridgeColorBack: "rgba(20, 69, 61, 0.45)",
    ridgeColorFront: "rgba(24, 34, 34, 0.74)",
    defaultDestination: "Labuan Bajo",
  },
  {
    id: "wayag",
    location: "Wayag, Raja Ampat",
    localTime: "14:15",
    timezone: "WIT",
    imageSrc: "/hero/wayag.jpg",
    imageAlt: "Kepulauan karst hijau dan laut toska di Wayag, Raja Ampat",
    fallbackGradient:
      "linear-gradient(180deg, #295968 0%, #14453d 42%, #1d5d5e 70%, #0f2c2a 100%)",
    ridgeColorBack: "rgba(20, 69, 61, 0.52)",
    ridgeColorFront: "rgba(13, 37, 34, 0.78)",
    defaultDestination: "Raja Ampat",
  },
  {
    id: "prambanan",
    location: "Candi Prambanan, Yogyakarta",
    localTime: "06:10",
    timezone: "WIB",
    imageSrc: "/hero/prambanan.jpg",
    imageAlt: "Siluet candi batu vulkanik Prambanan di Yogyakarta pada pagi hari",
    fallbackGradient:
      "linear-gradient(180deg, #4b4744 0%, #7d6751 40%, #a07651 68%, #26211c 100%)",
    ridgeColorBack: "rgba(56, 42, 32, 0.52)",
    ridgeColorFront: "rgba(24, 21, 18, 0.78)",
    defaultDestination: "Yogyakarta",
  },
];

export interface EditorialPillar {
  id: string;
  label: string;
  imageSrc: string;
  imageAlt: string;
  fallbackGradient: string;
  href: string;
}

export const EDITORIAL_PILLARS: EditorialPillar[] = [
  {
    id: "gunung",
    label: "Jalur Gunung",
    imageSrc: "/hero/bromo.jpg",
    imageAlt: "Bukit dan kaldera gunung berapi berkabut di pagi hari",
    fallbackGradient:
      "linear-gradient(165deg, #2f4842 0%, #4c6452 45%, #1d2621 100%)",
    href: "#rute-siap-pakai",
  },
  {
    id: "budaya",
    label: "Budaya Lokal",
    imageSrc: "/hero/prambanan.jpg",
    imageAlt: "Arsitektur Candi Prambanan di bawah sinar matahari pagi",
    fallbackGradient:
      "linear-gradient(165deg, #5d4c3e 0%, #8f6b4b 48%, #2b2119 100%)",
    href: "/demo?template=yogyakarta-solo-3h2m",
  },
  {
    id: "bahari",
    label: "Bahari & Pulau",
    imageSrc: "/hero/wayag.jpg",
    imageAlt: "Gugusan pulau karst hijau di perairan jernih Raja Ampat",
    fallbackGradient:
      "linear-gradient(165deg, #14453d 0%, #1c6b6d 50%, #0d2b2b 100%)",
    href: "/demo?template=raja-ampat-5h4m",
  },
];

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: "install",
    question: "Apakah harus install aplikasi di HP?",
    answer:
      "Tidak perlu. TitikRute berjalan langsung di browser HP maupun laptop. Kamu cukup membuka tautan trip dari WhatsApp untuk melihat jadwal, peta, dan perhitungan patungan.",
  },
  {
    id: "teman-bayar",
    question: "Apakah teman satu rombongan harus ikut bayar?",
    answer:
      "Tidak perlu. Cukup satu orang di grup yang mengaktifkan Trip Pass (untuk 1 trip, maksimal 8 teman) atau Jelajah Pass (hingga 5 trip, maksimal 12 teman per trip). Teman yang diundang bisa ikut melihat atau mengedit sesuai peran yang diberikan.",
  },
  {
    id: "kode-akses",
    question: "Bagaimana cara kerja kode akses setelah checkout?",
    answer:
      "Setelah pembayaran di Mayar.id atau Lynk.id selesai, kamu akan menerima kode unik berformat TR-XXXX-XXXX. Masukkan kode tersebut di halaman Redeem untuk membuka fitur simpan ke cloud, unggah foto struk, cuaca BMKG, dan PDF A4 bersih.",
  },
  {
    id: "akurasi-harga",
    question: "Seberapa akurat estimasi harga Rupiah di dalam rencana?",
    answer:
      "Semua nominal biaya transportasi, penginapan, dan makan ditampilkan sebagai rentang estimasi referensi per kategori. Harga akhir tetap mengikuti tanggal keberangkatan dan promo aktual, sehingga setiap item disertai tautan untuk mengecek tarif resmi di Traveloka, Access by KAI, atau Ferizy.",
  },
  {
    id: "zona-waktu",
    question: "Bagaimana TitikRute menangani beda jam WIB, WITA, dan WIT?",
    answer:
      "Setiap kota dan kabupaten menyimpan zona waktu masing-masing (WIB, WITA, atau WIT). Saat menyusun perjalanan lintas pulau seperti Jakarta ke Labuan Bajo atau Sorong, jam kedatangan dan keberangkatan otomatis menyesuaikan zona waktu tujuan agar durasi transit tidak meleset.",
  },
];
