"use client";

import { useEffect, useState } from "react";

type BankFigureProps = {
  src?: string | null;
  alt?: string | null;
  className?: string;
  /** Called once when the image fails to load (e.g. expired signed URL). */
  onLoadError?: () => void;
};

/**
 * Renders a bank exam figure. On load failure (expired signed URL, etc.),
 * falls back to the alt/text description so the student can still answer.
 */
export default function BankFigure({
  src,
  alt,
  className = "w-full max-w-2xl mb-5 rounded-lg border border-gray-100",
  onLoadError,
}: BankFigureProps) {
  const [failed, setFailed] = useState(false);
  const [currentSrc, setCurrentSrc] = useState(src || "");

  useEffect(() => {
    setCurrentSrc(src || "");
    setFailed(false);
  }, [src]);

  const altText = (alt || "").trim();

  if (!currentSrc || failed) {
    if (!altText) return null;
    return (
      <div className="mb-5 w-full max-w-2xl rounded-xl border border-[#d7e4c0] bg-[#f7fbe9] px-4 py-3 text-left">
        <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1">
          Figure description
        </p>
        <p className="text-sm font-medium leading-relaxed text-[#1a2e05] whitespace-pre-wrap">
          {altText}
        </p>
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={currentSrc}
      alt={altText || "Figure"}
      className={className}
      onError={() => {
        setFailed(true);
        onLoadError?.();
      }}
    />
  );
}

/** Prefer an explicit figure resource; otherwise any resource with a signed URL. */
export function pickFigureResource<
  T extends { type?: string; signed_url?: string | null; alt_text?: string | null }
>(resources: T[] | null | undefined): T | undefined {
  if (!resources?.length) return undefined;
  return (
    resources.find((r) => r.type === "figure" && r.signed_url) ||
    resources.find((r) => r.type === "figure") ||
    resources.find((r) => r.signed_url)
  );
}
