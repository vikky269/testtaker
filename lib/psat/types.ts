export type PsatLevel = "psat_8_9" | "psat_10" | "psat_nmsqt";
export type PsatSubjectKey = "math" | "rw";
export type PsatMode = "practice" | "mock" | "diagnostic";
export type PsatDifficulty = "easy" | "intermediate" | "hard";

/** Form sections: modules for full mock, or single-block subjects. */
export type PsatSectionKey = "rw1" | "rw2" | "math1" | "math2" | "math" | "rw";

export type PsatOption = { id: string; text: string };

export type PsatResourcePayload = {
  resource_id: string;
  type: string;
  title: string | null;
  body: string | null;
  alt_text: string | null;
  signed_url: string | null;
};

export type PsatFormQuestion = {
  id: string;
  version: number;
  section: PsatSectionKey;
  question: string;
  options: PsatOption[];
  calculator_allowed: boolean | null;
  position: number;
  marks: number;
  domain?: string | null;
  topic?: string | null;
  difficulty?: string | null;
  resources: PsatResourcePayload[];
  correctAnswer?: string;
  solution?: string;
};

export type PsatPracticeOptions = {
  level: PsatLevel;
  subject: PsatSubjectKey;
  count: number;
  difficulties?: PsatDifficulty[];
  timed?: boolean;
};

export type PsatMockOptions = {
  level: PsatLevel;
  /** full = 98Q official; math/rw = single-subject mock */
  scope: "full" | "math" | "rw";
};

export const PSAT_LEVEL_LABELS: Record<PsatLevel, string> = {
  psat_8_9: "PSAT 8/9",
  psat_10: "PSAT 10",
  psat_nmsqt: "PSAT/NMSQT",
};

export const PSAT_SUBJECT_LABELS: Record<PsatSubjectKey, string> = {
  math: "Math",
  rw: "Reading & Writing",
};

/** Official digital PSAT module blueprint (same counts across levels). */
export const FULL_MOCK_MODULES: Record<
  "rw1" | "rw2" | "math1" | "math2",
  { subject: PsatSubjectKey; easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  rw1: { subject: "rw", easy: 9, intermediate: 9, hard: 9, total: 27, minutes: 32 },
  rw2: { subject: "rw", easy: 9, intermediate: 9, hard: 9, total: 27, minutes: 32 },
  math1: { subject: "math", easy: 7, intermediate: 7, hard: 8, total: 22, minutes: 35 },
  math2: { subject: "math", easy: 7, intermediate: 7, hard: 8, total: 22, minutes: 35 },
};

export const SINGLE_MOCK: Record<
  PsatSubjectKey,
  { easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  rw: { easy: 16, intermediate: 16, hard: 22, total: 54, minutes: 64 },
  math: { easy: 13, intermediate: 13, hard: 18, total: 44, minutes: 70 },
};

export const FULL_MOCK_TIMER_SECONDS: Record<"rw1" | "rw2" | "math1" | "math2", number> = {
  rw1: FULL_MOCK_MODULES.rw1.minutes * 60,
  rw2: FULL_MOCK_MODULES.rw2.minutes * 60,
  math1: FULL_MOCK_MODULES.math1.minutes * 60,
  math2: FULL_MOCK_MODULES.math2.minutes * 60,
};

export const SINGLE_MOCK_TIMER_SECONDS: Record<PsatSubjectKey, number> = {
  rw: SINGLE_MOCK.rw.minutes * 60,
  math: SINGLE_MOCK.math.minutes * 60,
};

/** Shorter cross-subject readiness (collapsed modules). */
export const DIAGNOSTIC_COUNTS: Record<
  "rw" | "math",
  { subject: PsatSubjectKey; easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  rw: { subject: "rw", easy: 5, intermediate: 5, hard: 6, total: 16, minutes: 20 },
  math: { subject: "math", easy: 4, intermediate: 5, hard: 5, total: 14, minutes: 22 },
};

export const DIAGNOSTIC_TIMER_SECONDS: Record<"rw" | "math", number> = {
  rw: DIAGNOSTIC_COUNTS.rw.minutes * 60,
  math: DIAGNOSTIC_COUNTS.math.minutes * 60,
};

export type PsatDiagnosticOptions = {
  level: PsatLevel;
};

export const SECTION_LABELS: Record<PsatSectionKey, string> = {
  rw1: "Reading & Writing — Module 1",
  rw2: "Reading & Writing — Module 2",
  math1: "Math — Module 1",
  math2: "Math — Module 2",
  math: "Math",
  rw: "Reading & Writing",
};

export function splitDifficultyQuota(total: number): {
  easy: number;
  intermediate: number;
  hard: number;
} {
  const easy = Math.round(total * 0.3);
  const intermediate = Math.round(total * 0.3);
  let hard = total - easy - intermediate;
  if (hard < 0) {
    const t = Math.floor(total / 3);
    return { easy: t, intermediate: t, hard: total - 2 * t };
  }
  return { easy, intermediate, hard };
}

export type PsatStartResponse = {
  attemptId: string;
  formId: string;
  mode: PsatMode;
  level: PsatLevel;
  scope?: "full" | "math" | "rw";
  section: PsatSectionKey;
  sections: PsatSectionKey[];
  currentQuestionIndex: number;
  answers: Record<string, string>;
  sectionDurations: Record<string, number>;
  questions: PsatFormQuestion[];
  resumed: boolean;
  timerSecondsBySection: Record<string, number>;
  practiceTimed?: boolean;
};

export type PsatGradeScores = {
  math: string;
  rw: string;
  overall: string;
};

export type PsatTopicBreakdown = {
  section: string;
  topic: string;
  correct: number;
  total: number;
  percent: number;
};
