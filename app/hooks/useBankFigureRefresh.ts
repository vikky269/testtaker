"use client";

import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { supabase, withTimeout } from "@/lib/supabaseClient";

type Bank = "ssat" | "psat" | "sat" | "shsat" | "ged";

type ResourceLike = {
  resource_id: string;
  signed_url?: string | null;
  [key: string]: unknown;
};

type QuestionLike = {
  resources?: ResourceLike[];
  [key: string]: unknown;
};

/**
 * Re-signs private bank figure URLs mid-session (section change / load error).
 */
export function useBankFigureRefresh<T extends QuestionLike>(opts: {
  bank: Bank;
  attemptIdRef: { current: string | null };
  setFormQuestions: Dispatch<SetStateAction<T[]>>;
  section: string;
  restoring: boolean;
  submitted: boolean;
  formQuestionCount: number;
}) {
  const {
    bank,
    attemptIdRef,
    setFormQuestions,
    section,
    restoring,
    submitted,
    formQuestionCount,
  } = opts;

  const refreshingRef = useRef(false);

  const refreshFigureUrls = useCallback(async () => {
    const attemptId = attemptIdRef.current;
    if (!attemptId || submitted || refreshingRef.current) return;
    refreshingRef.current = true;
    try {
      const result = await withTimeout(supabase.auth.getSession(), 8000);
      const token = result?.data?.session?.access_token;
      if (!token) return;
      const res = await fetch("/api/bank/refresh-assets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ bank, attemptId }),
      });
      if (!res.ok) return;
      const payload = await res.json();
      const urls = (payload?.urls || {}) as Record<string, string>;
      if (!Object.keys(urls).length) return;
      setFormQuestions((prev) =>
        prev.map((q) => ({
          ...q,
          resources: (q.resources || []).map((r) =>
            urls[r.resource_id] ? { ...r, signed_url: urls[r.resource_id] } : r
          ),
        }))
      );
    } catch (e) {
      console.warn(`${bank} figure refresh failed`, e);
    } finally {
      refreshingRef.current = false;
    }
  }, [attemptIdRef, bank, setFormQuestions, submitted]);

  useEffect(() => {
    if (restoring || submitted || !formQuestionCount) return;
    void refreshFigureUrls();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh on section change
  }, [section]);

  return refreshFigureUrls;
}
