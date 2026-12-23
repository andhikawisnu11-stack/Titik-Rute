"use client";

import { useState, type ReactNode } from "react";

export interface DestinationCoverImageProps {
  src?: string | null;
  alt: string;
  fallbackGradient: string;
  aspectClassName?: string;
  className?: string;
  imgClassName?: string;
  overlayClassName?: string;
  loading?: "lazy" | "eager";
  priority?: boolean;
  /** Optional region / timezone label shown cleanly on fallback gradient */
  fallbackLabel?: string;
  fallbackBadge?: string;
  children?: ReactNode;
}

export function DestinationCoverImage({
  src,
  alt,
  fallbackGradient,
  aspectClassName = "aspect-[16/10]",
  className = "",
  imgClassName = "",
  overlayClassName = "",
  loading = "lazy",
  priority = false,
  fallbackLabel,
  fallbackBadge,
  children,
}: DestinationCoverImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cleanSrc = src?.trim() || "";
  const showImage = Boolean(cleanSrc && failedSrc !== cleanSrc);

  return (
    <div
      className={`relative w-full overflow-hidden ${aspectClassName} ${className}`}
      style={{ backgroundImage: fallbackGradient }}
    >
      {showImage ? (
        <img
          src={cleanSrc}
          alt={alt}
          width={1200}
          height={750}
          loading={priority ? "eager" : loading}
          fetchPriority={priority ? "high" : "auto"}
          decoding={priority ? "sync" : "async"}
          onError={() => setFailedSrc(cleanSrc)}
          className={`h-full w-full object-cover object-center ${imgClassName}`}
        />
      ) : (
        <div className="relative h-full w-full" aria-hidden="true">
          <svg
            viewBox="0 0 400 250"
            preserveAspectRatio="none"
            className="absolute inset-x-0 bottom-0 h-[56%] w-full opacity-35"
          >
            <path
              d="M0 165 C75 120 140 95 210 125 C285 155 335 80 400 112 L400 250 L0 250 Z"
              fill="#0e1a18"
            />
          </svg>
          {(fallbackLabel || fallbackBadge) && (
            <div className="absolute inset-x-4 bottom-3 flex items-center justify-between text-[12px] font-medium text-white/90">
              <span className="truncate">{fallbackLabel}</span>
              {fallbackBadge && (
                <span className="tabular-nums font-semibold shrink-0 ml-2">
                  {fallbackBadge}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Subtle gradient overlay so overlaid white text stays legible */}
      <div
        aria-hidden="true"
        className={`absolute inset-0 pointer-events-none ${overlayClassName}`}
        style={{
          background:
            "linear-gradient(180deg, rgba(16,18,17,0.24) 0%, rgba(16,18,17,0.02) 44%, rgba(16,18,17,0.56) 100%)",
        }}
      />

      {children}
    </div>
  );
}
