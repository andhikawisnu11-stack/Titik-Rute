"use client";

import { PrintGlyph } from "../Icons";

export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#14453D] px-5 text-[14px] font-semibold text-white hover:bg-[#0E332D] print:hidden"
    >
      <PrintGlyph className="w-4 h-4" />
      <span>Cetak / Simpan PDF</span>
    </button>
  );
}
