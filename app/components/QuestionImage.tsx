"use client";

import { useEffect, useRef, useState } from "react";

/** Returns the image when a question stem is a single <img> tag or a bare image URL. */
export function questionImage(question: unknown): { src: string; alt: string } | null {
  if (typeof question !== "string") return null;
  const text = question.trim();
  if (/^https:\/\/\S+$/.test(text)) return { src: text, alt: "" };
  if (!/^<img\b[^>]*\/?>$/i.test(text)) return null;
  const src = text.match(/\bsrc=(["'])(.*?)\1/i)?.[2];
  if (!src) return null;
  const alt = text.match(/\balt=(["'])(.*?)\1/i)?.[2] ?? "";
  return { src, alt };
}

/** Fetches upcoming question images in the background. */
export function usePreloadQuestionImages(srcs: string[]) {
  const key = srcs.join("\n");
  useEffect(() => {
    if (!key) return;
    for (const src of key.split("\n")) {
      const img = new window.Image();
      img.src = src;
    }
  }, [key]);
}

export default function QuestionImage({ src, alt }: { src: string; alt: string }) {
  const ref = useRef<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const img = ref.current;
    if (img?.complete) setStatus(img.naturalWidth > 0 ? "loaded" : "error");
  }, [attempt]);

  return (
    <div className="mb-4" aria-busy={status === "loading"}>
      {status === "loading" && (
        <div
          role="status"
          className="flex h-40 w-full max-w-2xl flex-col items-center justify-center gap-2 rounded-2xl border border-neutral-100 bg-neutral-50 text-sm font-medium text-neutral-500"
        >
          <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#7FB509] border-t-transparent" />
          Loading question image…
        </div>
      )}
      {status === "error" ? (
        <div className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">
          <p>The question image couldn’t load.</p>
          {alt && <p className="mt-1 font-semibold text-neutral-800">{alt}</p>}
          <button
            type="button"
            onClick={() => {
              setStatus("loading");
              setAttempt((n) => n + 1);
            }}
            className="mt-2 cursor-pointer rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-semibold hover:bg-red-100"
          >
            Try again
          </button>
        </div>
      ) : (
        <img
          key={attempt}
          ref={ref}
          src={src}
          alt={alt}
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("error")}
          className={status === "loaded" ? "max-w-full" : "pointer-events-none absolute h-px w-px opacity-0"}
        />
      )}
    </div>
  );
}
