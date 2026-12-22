"use client";

import { useState } from "react";
import { FAQ_ITEMS } from "@/lib/data/route-templates";
import { ChevronDownGlyph } from "./Icons";

export function FaqAccordion() {
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0]?.id ?? null);

  return (
    <div className="divide-y divide-[#E6E2DA] border-y border-[#E6E2DA]">
      {FAQ_ITEMS.map((item) => {
        const isOpen = openId === item.id;
        const panelId = `faq-panel-${item.id}`;
        const buttonId = `faq-trigger-${item.id}`;

        return (
          <div key={item.id}>
            <h3>
              <button
                id={buttonId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenId(isOpen ? null : item.id)}
                className="flex min-h-[56px] w-full items-center justify-between gap-4 py-4 text-left text-[15px] sm:text-[16px] font-semibold text-[#181818] hover:text-[#14453D] transition-colors"
              >
                <span>{item.question}</span>
                <ChevronDownGlyph
                  className={`w-4 h-4 shrink-0 text-[#6B6B6B] transition-transform duration-200 ${
                    isOpen ? "rotate-180 text-[#14453D]" : ""
                  }`}
                />
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              hidden={!isOpen}
              className="pb-5 pr-8 text-[14px] sm:text-[15px] leading-[1.65] text-[#6B6B6B]"
            >
              {item.answer}
            </div>
          </div>
        );
      })}
    </div>
  );
}
