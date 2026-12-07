export type GedSectionKey = "math" | "rla" | "science" | "social";
export type GedMode = "diagnostic" | "practice" | "mock";
export type GedDifficulty = "easy" | "intermediate" | "hard";

export type GedOption = { id: string; text: string };

export type GedResourcePayload = {
  resource_id: string;
  type: string;
  title: string | null;
  body: string | null;
  alt_text: string | null;
  signed_url: string | null;
};

export type GedFormQuestion = {
  id: string;
  version: number;
  section: GedSectionKey;
  question: string;
  options: GedOption[];
  calculator_allowed: boolean | null;
  position: number;
  marks: number;
  domain?: string | null;
  topic?: string | null;
  difficulty?: string | null;
  resources: GedResourcePayload[];
  correctAnswer?: string;
  solution?: string;
};

export type GedPracticeOptions = {
  section: GedSectionKey;
  count: number; // 10–50
  topics?: string[];
  difficulties?: GedDifficulty[]; // empty = all
  timed?: boolean;
};

export type GedMockOptions = {
  /** Single subject, or `"all"` for full mock (math → rla → science → social). */
  section: GedSectionKey | "all";
};

export type GedStartRequest = {
  fresh?: boolean;
  mode?: GedMode;
  practice?: GedPracticeOptions;
  mock?: GedMockOptions;
};

export type GedStartResponse = {
  attemptId: string;
  formId: string;
  mode: GedMode;
  section: GedSectionKey;
  sections: GedSectionKey[];
  currentQuestionIndex: number;
  answers: Record<string, string>;
  sectionDurations: Record<GedSectionKey, number>;
  questions: GedFormQuestion[];
  resumed: boolean;
  timerSecondsBySection: Record<string, number>;
  practiceTimed?: boolean;
};

export type GedGradeScores = {
  math: string;
  rla: string;
  science: string;
  social: string;
  overall: string;
};

export type GedTopicBreakdown = {
  section: GedSectionKey;
  topic: string;
  correct: number;
  total: number;
  percent: number;
};

export const DIAGNOSTIC_COUNTS: Record<
  GedSectionKey,
  { easy: number; intermediate: number; hard: number; total: number }
> = {
  math: { easy: 7, intermediate: 7, hard: 10, total: 24 },
  rla: { easy: 7, intermediate: 7, hard: 8, total: 22 },
  science: { easy: 6, intermediate: 6, hard: 7, total: 19 },
  social: { easy: 5, intermediate: 5, hard: 5, total: 15 },
};

/** Mock GED MCQ-only (essay skipped). Minutes → seconds in timer map. */
export const MOCK_COUNTS: Record<
  GedSectionKey,
  { easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  math: { easy: 14, intermediate: 14, hard: 18, total: 46, minutes: 50 },
  rla: { easy: 14, intermediate: 14, hard: 18, total: 46, minutes: 60 },
  science: { easy: 10, intermediate: 10, hard: 14, total: 34, minutes: 45 },
  social: { easy: 10, intermediate: 11, hard: 14, total: 35, minutes: 45 },
};

export const DIAGNOSTIC_TIMER_SECONDS: Record<GedSectionKey, number> = {
  math: 2400,
  rla: 2100,
  science: 1500,
  social: 1200,
};

export const MOCK_TIMER_SECONDS: Record<GedSectionKey, number> = {
  math: MOCK_COUNTS.math.minutes * 60,
  rla: MOCK_COUNTS.rla.minutes * 60,
  science: MOCK_COUNTS.science.minutes * 60,
  social: MOCK_COUNTS.social.minutes * 60,
};

export const SECTION_SUBJECT: Record<GedSectionKey, string> = {
  math: "Mathematical Reasoning",
  rla: "Reasoning Through Language Arts",
  science: "Science",
  social: "Social Studies",
};

export const SECTION_LABELS: Record<GedSectionKey, string> = {
  math: "Mathematical Reasoning",
  rla: "Reasoning Through Language Arts",
  science: "Science",
  social: "Social Studies",
};

/** Split N into ~30% easy / 30% intermediate / 40% hard. */
export function splitDifficultyQuota(total: number): {
  easy: number;
  intermediate: number;
  hard: number;
} {
  const easy = Math.round(total * 0.3);
  const intermediate = Math.round(total * 0.3);
  let hard = total - easy - intermediate;
  if (hard < 0) {
    return { easy: Math.floor(total / 3), intermediate: Math.floor(total / 3), hard: total - 2 * Math.floor(total / 3) };
  }
  return { easy, intermediate, hard };
}
