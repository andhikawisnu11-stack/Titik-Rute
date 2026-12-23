"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface HorizontalPillScrollerProps {
  children: React.ReactNode;
  /** Optional className for the outer relative wrapper. */
  className?: string;
  /** Optional className for the inner horizontal scroll track. */
  trackClassName?: string;
  /** ARIA role for the inner pill list (e.g. "tablist" or "group"). */
  role?: React.AriaRole;
  /** Accessible label for the pill list. */
  ariaLabel?: string;
  /** Background hex color used for the left/right fade gradients. */
  fadeColor?: string;
  /** Changing value representing the active pill; triggers scrollIntoView on updates. */
  activeKey?: string | number | boolean;
  /** Horizontal distance in pixels scrolled per arrow click. */
  scrollStepPx?: number;
}

export function HorizontalPillScroller({
  children,
  className = "",
  trackClassName = "",
  role,
  ariaLabel,
  fadeColor = "#FFFFFF",
  activeKey,
  scrollStepPx = 220,
}: HorizontalPillScrollerProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const suppressClickRef = useRef(false);
  const hasMountedRef = useRef(false);

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(maxScroll > 2 && el.scrollLeft < maxScroll - 2);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;

    updateScrollState();
    const raf = window.requestAnimationFrame(updateScrollState);

    const onScroll = () => updateScrollState();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", updateScrollState, { passive: true });

    const resizeObserver = new ResizeObserver(() => updateScrollState());
    resizeObserver.observe(el);

    const mutationObserver = new MutationObserver(() => {
      window.requestAnimationFrame(updateScrollState);
    });
    mutationObserver.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return;
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && e.deltaY !== 0) {
        e.preventDefault();
        el.scrollBy({ left: e.deltaY, behavior: "auto" });
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      window.cancelAnimationFrame(raf);
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", updateScrollState);
      el.removeEventListener("wheel", onWheel);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [updateScrollState]);

  useEffect(() => {
    updateScrollState();
  }, [children, updateScrollState]);

  // Smoothly keep the selected pill visible when activeKey changes after mount
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const el = scrollerRef.current;
    if (!el) return;
    const activeEl = el.querySelector<HTMLElement>(
      '[aria-pressed="true"], [aria-selected="true"], [data-active="true"]'
    );
    if (activeEl) {
      window.requestAnimationFrame(() => {
        activeEl.scrollIntoView({
          behavior: "smooth",
          inline: "nearest",
          block: "nearest",
        });
      });
    }
  }, [activeKey]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 2) return;

    const startX = e.clientX;
    const startScrollLeft = el.scrollLeft;
    let dragged = false;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      if (!dragged && Math.abs(dx) > 6) {
        dragged = true;
        suppressClickRef.current = true;
        setIsDragging(true);
      }
      if (dragged) {
        el.scrollLeft = startScrollLeft - dx;
      }
    };

    const onPointerEnd = () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerEnd);
      window.removeEventListener("pointercancel", onPointerEnd);
      setIsDragging(false);
      if (dragged) {
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 60);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerEnd);
    window.addEventListener("pointercancel", onPointerEnd);
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el) return;
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      "button, a"
    );
    if (target && el.contains(target)) {
      window.requestAnimationFrame(() => {
        target.scrollIntoView({
          behavior: "smooth",
          inline: "nearest",
          block: "nearest",
        });
      });
    }
  };

  const scrollByOffset = (delta: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: "smooth" });
  };

  const canScroll = canScrollLeft || canScrollRight;

  return (
    <div className={`relative min-w-0 w-full max-w-full ${className}`}>
      {canScrollLeft && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-9"
            style={{
              background: `linear-gradient(to right, ${fadeColor} 45%, transparent)`,
            }}
          />
          <button
            type="button"
            onClick={() => scrollByOffset(-scrollStepPx)}
            aria-label="Geser pilihan ke kiri"
            className="absolute left-0.5 top-1/2 z-20 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/95 border border-[#E6E2DA] shadow-sm text-[#181818] text-[15px] font-bold leading-none hover:border-[#14453D] hover:text-[#14453D] transition-colors"
          >
            <span aria-hidden="true" className="-mt-0.5">
              ‹
            </span>
          </button>
        </>
      )}

      <div
        ref={scrollerRef}
        role={role}
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onClickCapture={handleClickCapture}
        onClick={handleClick}
        className={`flex flex-nowrap items-center gap-2 overflow-x-auto touch-pan-x scroll-px-9 py-0.5 select-none no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden ${
          canScroll
            ? isDragging
              ? "scroll-auto cursor-grabbing"
              : "scroll-smooth cursor-grab"
            : "scroll-smooth"
        } ${trackClassName}`}
      >
        {children}
      </div>

      {canScrollRight && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 z-10 w-9"
            style={{
              background: `linear-gradient(to left, ${fadeColor} 45%, transparent)`,
            }}
          />
          <button
            type="button"
            onClick={() => scrollByOffset(scrollStepPx)}
            aria-label="Geser pilihan ke kanan"
            className="absolute right-0.5 top-1/2 z-20 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/95 border border-[#E6E2DA] shadow-sm text-[#181818] text-[15px] font-bold leading-none hover:border-[#14453D] hover:text-[#14453D] transition-colors"
          >
            <span aria-hidden="true" className="-mt-0.5">
              ›
            </span>
          </button>
        </>
      )}
    </div>
  );
}
