import { average, formatSecondsShort, type QuestionTimings } from "@/app/utils/ukTiming";
import type { ShsatSectionKey } from "@/lib/shsat/types";

export type { QuestionTimings };
export { formatSecondsShort };

export type ShsatTimingAvgs = {
  overall: number | null;
  ela: number | null;
  math: number | null;
};

export type ShsatTimingPayload = {
  questionTimings: QuestionTimings;
  avgSecondsPerQuestion: ShsatTimingAvgs;
};

export function buildShsatTimingPayload(
  questions: Array<{ id: string; section?: ShsatSectionKey | string | null }>,
  timings: QuestionTimings
): ShsatTimingPayload {
  const secondsFor = (q: { id: string }) => Number(timings[q.id]) || 0;
  const elaSecs = questions.filter((q) => q.section === "ela").map(secondsFor);
  const mathSecs = questions.filter((q) => q.section === "math").map(secondsFor);
  const allSecs = questions.map(secondsFor);
  const positive = (secs: number[]) => secs.filter((s) => s > 0);

  return {
    questionTimings: { ...timings },
    avgSecondsPerQuestion: {
      overall: average(positive(allSecs)),
      ela: average(positive(elaSecs)),
      math: average(positive(mathSecs)),
    },
  };
}

export function questionTimeSeconds(
  timings: QuestionTimings | null | undefined,
  questionId?: string | null
): number | null {
  if (!timings || !questionId) return null;
  const s = Number(timings[questionId]);
  return Number.isFinite(s) && s > 0 ? s : null;
}
