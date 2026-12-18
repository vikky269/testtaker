export type ShsatLevel = "grade_8" | "grade_9";
export type ShsatSubjectKey = "math" | "ela";
export type ShsatMode = "practice" | "mock" | "diagnostic";
export type ShsatDifficulty = "easy" | "intermediate" | "hard";
export type ShsatSectionKey = "ela" | "math";

export type ShsatOption = { id: string; text: string };

export type ShsatResourcePayload = {
  resource_id: string;
  type: string;
  title: string | null;
  body: string | null;
  alt_text: string | null;
  signed_url: string | null;
};

export type ShsatFormQuestion = {
  id: string;
  version: number;
  section: ShsatSectionKey;
  question: string;
  options: ShsatOption[];
  calculator_allowed: boolean | null;
  position: number;
  marks: number;
  domain?: string | null;
  topic?: string | null;
  difficulty?: string | null;
  group_id?: string | null;
  resources: ShsatResourcePayload[];
  correctAnswer?: string;
  solution?: string;
};

export type ShsatPracticeOptions = {
  level: ShsatLevel;
  subject: ShsatSubjectKey;
  count: number;
  difficulties?: ShsatDifficulty[];
  timed?: boolean;
};

export type ShsatMockOptions = {
  level: ShsatLevel;
  scope: "full" | ShsatSubjectKey;
  /** Which section to start on for full mock */
  startSubject?: ShsatSubjectKey;
};

export const SHSAT_LEVEL_LABELS: Record<ShsatLevel, string> = {
  grade_8: "Grade 8 (entry to 9)",
  grade_9: "Grade 9 (entry to 10)",
};

export const SHSAT_SUBJECT_LABELS: Record<ShsatSubjectKey, string> = {
  math: "Mathematics",
  ela: "English Language Arts",
};

export const SECTION_LABELS: Record<ShsatSectionKey, string> = {
  ela: "English Language Arts",
  math: "Mathematics",
};

/** Full mock: 50 ELA + 50 Math (~15/15/20 difficulty mix each). */
export const FULL_MOCK_SECTION: Record<
  ShsatSectionKey,
  { subject: ShsatSubjectKey; easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  ela: { subject: "ela", easy: 15, intermediate: 15, hard: 20, total: 50, minutes: 90 },
  math: { subject: "math", easy: 15, intermediate: 15, hard: 20, total: 50, minutes: 90 },
};

export const SINGLE_MOCK: Record<
  ShsatSubjectKey,
  { easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  ela: { easy: 15, intermediate: 15, hard: 20, total: 50, minutes: 90 },
  math: { easy: 15, intermediate: 15, hard: 20, total: 50, minutes: 90 },
};

export const FULL_MOCK_TIMER_SECONDS: Record<ShsatSectionKey, number> = {
  ela: FULL_MOCK_SECTION.ela.minutes * 60,
  math: FULL_MOCK_SECTION.math.minutes * 60,
};

export const SINGLE_MOCK_TIMER_SECONDS: Record<ShsatSubjectKey, number> = {
  ela: SINGLE_MOCK.ela.minutes * 60,
  math: SINGLE_MOCK.math.minutes * 60,
};

/** Shorter cross-subject readiness (~40% of full mock). */
export const DIAGNOSTIC_COUNTS: Record<
  ShsatSectionKey,
  { subject: ShsatSubjectKey; easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  ela: { subject: "ela", easy: 6, intermediate: 6, hard: 8, total: 20, minutes: 36 },
  math: { subject: "math", easy: 6, intermediate: 6, hard: 8, total: 20, minutes: 36 },
};

export const DIAGNOSTIC_TIMER_SECONDS: Record<ShsatSectionKey, number> = {
  ela: DIAGNOSTIC_COUNTS.ela.minutes * 60,
  math: DIAGNOSTIC_COUNTS.math.minutes * 60,
};

export type ShsatDiagnosticOptions = {
  level: ShsatLevel;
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

export type ShsatStartResponse = {
  attemptId: string;
  formId: string;
  mode: ShsatMode;
  level: ShsatLevel;
  scope?: "full" | ShsatSubjectKey;
  section: ShsatSectionKey;
  sections: ShsatSectionKey[];
  currentQuestionIndex: number;
  answers: Record<string, string>;
  sectionDurations: Record<string, number>;
  questions: ShsatFormQuestion[];
  resumed: boolean;
  timerSecondsBySection: Record<string, number>;
  practiceTimed?: boolean;
};

export type ShsatGradeScores = {
  ela: string;
  math: string;
  overall: string;
};

export type ShsatTopicBreakdown = {
  section: string;
  topic: string;
  correct: number;
  total: number;
  percent: number;
};
