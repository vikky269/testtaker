export type SsatLevel = "elementary_3" | "elementary_4" | "middle" | "upper";
export type SsatSubjectKey = "quantitative" | "reading" | "verbal";
export type SsatMode = "practice" | "mock" | "diagnostic";
export type SsatDifficulty = "easy" | "intermediate" | "hard";

/** Form sections: full mock modules or single-block subjects. */
export type SsatSectionKey =
  | "quant1"
  | "quant2"
  | "quantitative"
  | "reading"
  | "verbal"
  | "writing";

export type SsatOption = { id: string; text: string };

export type SsatResourcePayload = {
  resource_id: string;
  type: string;
  title: string | null;
  body: string | null;
  alt_text: string | null;
  signed_url: string | null;
};

export type SsatFormQuestion = {
  id: string;
  version: number;
  section: SsatSectionKey;
  question: string;
  options: SsatOption[];
  calculator_allowed: boolean | null;
  position: number;
  marks: number;
  domain?: string | null;
  topic?: string | null;
  difficulty?: string | null;
  group_id?: string | null;
  resources: SsatResourcePayload[];
  correctAnswer?: string;
  solution?: string;
};

export type SsatWritingPrompt = {
  type?: string;
  text: string;
};

export type SsatWritingTaskPayload = {
  task_id: string;
  title: string | null;
  level: SsatLevel;
  minutes: number;
  choose: number;
  prompts: SsatWritingPrompt[];
  prompt: string | null;
  planning: string | null;
  alt_text: string | null;
  signed_url: string | null;
};

export type SsatPracticeOptions = {
  level: SsatLevel;
  subject: SsatSubjectKey;
  count: number;
  difficulties?: SsatDifficulty[];
  timed?: boolean;
};

export type SsatMockOptions = {
  level: SsatLevel;
  /** full = official scored MCQ; or single subject */
  scope: "full" | SsatSubjectKey;
  includeWriting?: boolean;
};

export const SSAT_LEVEL_LABELS: Record<SsatLevel, string> = {
  elementary_3: "Elementary Grade 3",
  elementary_4: "Elementary Grade 4",
  middle: "Middle Level",
  upper: "Upper Level",
};

export const SSAT_SUBJECT_LABELS: Record<SsatSubjectKey, string> = {
  quantitative: "Quantitative",
  reading: "Reading",
  verbal: "Verbal",
};

export const SECTION_LABELS: Record<SsatSectionKey, string> = {
  quant1: "Quantitative — Section 1",
  quant2: "Quantitative — Section 2",
  quantitative: "Quantitative",
  reading: "Reading",
  verbal: "Verbal",
  writing: "Writing Sample",
};

/** Elementary scored MCQ blueprint (no experimental). */
export const ELEMENTARY_FULL_MOCK: Record<
  "quantitative" | "verbal" | "reading",
  { subject: SsatSubjectKey; easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  quantitative: {
    subject: "quantitative",
    easy: 9,
    intermediate: 9,
    hard: 12,
    total: 30,
    minutes: 30,
  },
  verbal: {
    subject: "verbal",
    easy: 9,
    intermediate: 9,
    hard: 12,
    total: 30,
    minutes: 20,
  },
  reading: {
    subject: "reading",
    easy: 8,
    intermediate: 8,
    hard: 12,
    total: 28,
    minutes: 30,
  },
};

/** Middle / Upper scored MCQ blueprint (no experimental). */
export const MIDDLE_UPPER_FULL_MOCK: Record<
  "quant1" | "reading" | "verbal" | "quant2",
  { subject: SsatSubjectKey; easy: number; intermediate: number; hard: number; total: number; minutes: number; verbalSynonyms?: number; verbalAnalogies?: number }
> = {
  quant1: {
    subject: "quantitative",
    easy: 7,
    intermediate: 8,
    hard: 10,
    total: 25,
    minutes: 30,
  },
  reading: {
    subject: "reading",
    easy: 12,
    intermediate: 12,
    hard: 16,
    total: 40,
    minutes: 40,
  },
  verbal: {
    subject: "verbal",
    easy: 18,
    intermediate: 18,
    hard: 24,
    total: 60,
    minutes: 30,
    verbalSynonyms: 30,
    verbalAnalogies: 30,
  },
  quant2: {
    subject: "quantitative",
    easy: 7,
    intermediate: 8,
    hard: 10,
    total: 25,
    minutes: 30,
  },
};

export const SINGLE_MOCK: Record<
  SsatSubjectKey,
  { easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  quantitative: { easy: 9, intermediate: 9, hard: 12, total: 30, minutes: 30 },
  reading: { easy: 10, intermediate: 10, hard: 15, total: 35, minutes: 35 },
  verbal: { easy: 12, intermediate: 12, hard: 16, total: 40, minutes: 20 },
};

export const ELEMENTARY_FULL_TIMER_SECONDS: Record<
  "quantitative" | "verbal" | "reading",
  number
> = {
  quantitative: ELEMENTARY_FULL_MOCK.quantitative.minutes * 60,
  verbal: ELEMENTARY_FULL_MOCK.verbal.minutes * 60,
  reading: ELEMENTARY_FULL_MOCK.reading.minutes * 60,
};

export const MIDDLE_UPPER_FULL_TIMER_SECONDS: Record<
  "quant1" | "reading" | "verbal" | "quant2",
  number
> = {
  quant1: MIDDLE_UPPER_FULL_MOCK.quant1.minutes * 60,
  reading: MIDDLE_UPPER_FULL_MOCK.reading.minutes * 60,
  verbal: MIDDLE_UPPER_FULL_MOCK.verbal.minutes * 60,
  quant2: MIDDLE_UPPER_FULL_MOCK.quant2.minutes * 60,
};

export const SINGLE_MOCK_TIMER_SECONDS: Record<SsatSubjectKey, number> = {
  quantitative: SINGLE_MOCK.quantitative.minutes * 60,
  reading: SINGLE_MOCK.reading.minutes * 60,
  verbal: SINGLE_MOCK.verbal.minutes * 60,
};

/** Shorter cross-subject readiness (no writing). Same shape for all levels. */
export const DIAGNOSTIC_COUNTS: Record<
  SsatSubjectKey,
  { subject: SsatSubjectKey; easy: number; intermediate: number; hard: number; total: number; minutes: number }
> = {
  quantitative: {
    subject: "quantitative",
    easy: 4,
    intermediate: 4,
    hard: 4,
    total: 12,
    minutes: 15,
  },
  reading: {
    subject: "reading",
    easy: 5,
    intermediate: 5,
    hard: 6,
    total: 16,
    minutes: 16,
  },
  verbal: {
    subject: "verbal",
    easy: 6,
    intermediate: 6,
    hard: 8,
    total: 20,
    minutes: 12,
  },
};

export const DIAGNOSTIC_TIMER_SECONDS: Record<SsatSubjectKey, number> = {
  quantitative: DIAGNOSTIC_COUNTS.quantitative.minutes * 60,
  reading: DIAGNOSTIC_COUNTS.reading.minutes * 60,
  verbal: DIAGNOSTIC_COUNTS.verbal.minutes * 60,
};

export type SsatDiagnosticOptions = {
  level: SsatLevel;
};

export const WRITING_MINUTES: Record<"elementary" | "middle_upper", number> = {
  elementary: 15,
  middle_upper: 25,
};

export function isElementaryLevel(level: SsatLevel): boolean {
  return level === "elementary_3" || level === "elementary_4";
}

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

export type SsatStartResponse = {
  attemptId: string;
  formId: string;
  mode: SsatMode;
  level: SsatLevel;
  scope?: "full" | SsatSubjectKey;
  section: SsatSectionKey;
  sections: SsatSectionKey[];
  currentQuestionIndex: number;
  answers: Record<string, string>;
  sectionDurations: Record<string, number>;
  questions: SsatFormQuestion[];
  resumed: boolean;
  timerSecondsBySection: Record<string, number>;
  practiceTimed?: boolean;
  writingTask?: SsatWritingTaskPayload | null;
  writingResponse?: string | null;
};

export type SsatGradeScores = {
  quantitative: string;
  reading: string;
  verbal: string;
  overall: string;
  /** EMA-style raw score (+1 / −0.25 / 0) for Middle/Upper; null for Elementary / practice. */
  rawScore?: number | null;
};

export type SsatTopicBreakdown = {
  section: string;
  topic: string;
  correct: number;
  total: number;
  percent: number;
};
