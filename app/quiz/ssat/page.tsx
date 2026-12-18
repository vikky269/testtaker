"use client";

// SmartMathz SSAT — practice / mock (level + subject, full mock by level).

import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase, withTimeout } from "@/lib/supabaseClient";
import toast from "react-hot-toast";

import type {
  SsatFormQuestion,
  SsatGradeScores,
  SsatLevel,
  SsatMode,
  SsatSectionKey,
  SsatTopicBreakdown,
} from "@/lib/ssat/types";
import { SECTION_LABELS, SSAT_LEVEL_LABELS } from "@/lib/ssat/types";
import {
  buildSsatTimingPayload,
  type QuestionTimings,
} from "@/lib/ssat/timing";
import QuizBody from "@/app/quizBody/quizBody";
import ResultsScreen from "@/app/modals/resultScreen";
import { useLiveEvaluation } from "@/app/hooks/useLiveEvaluation";
import { useBankFigureRefresh } from "@/app/hooks/useBankFigureRefresh";
import { pickFigureResource } from "@/app/components/BankFigure";

const VALID_LEVELS: SsatLevel[] = ["elementary_3", "elementary_4", "middle", "upper"];
const VALID_SUBJECTS = ["quantitative", "reading", "verbal"] as const;
const VALID_SCOPES = ["full", "quantitative", "reading", "verbal"] as const;

const ELEMENTARY_ORDER: SsatSectionKey[] = ["quantitative", "verbal", "reading"];
const MIDDLE_UPPER_ORDER: SsatSectionKey[] = ["quant1", "reading", "verbal", "quant2"];

function isElementaryLevel(level: string) {
  return level === "elementary_3" || level === "elementary_4";
}

function defaultFullOrder(level: string): SsatSectionKey[] {
  return isElementaryLevel(level) ? ELEMENTARY_ORDER : MIDDLE_UPPER_ORDER;
}

const ALL_SECTION_KEYS: SsatSectionKey[] = [
  "quant1",
  "quant2",
  "quantitative",
  "reading",
  "verbal",
];

const SESSION_ID =
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

type ModuleDurations = Record<string, number>;
const EMPTY_DURATIONS: ModuleDurations = {
  quant1: 0,
  quant2: 0,
  quantitative: 0,
  reading: 0,
  verbal: 0,
  writing: 0,
};

type SsatDraft = {
  attemptId: string | null;
  formId: string | null;
  section: SsatSectionKey;
  current_question_index: number;
  answers: Record<string, string>;
  module_durations: ModuleDurations;
  questionTimings: QuestionTimings;
  writingResponse: string;
  updatedAt: number;
};

function draftKey(userId: string) {
  return `ssat-draft-v1:${userId}`;
}

function readSsatDraft(userId: string): SsatDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SsatDraft;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      attemptId: parsed.attemptId ?? null,
      formId: parsed.formId ?? null,
      section: (parsed.section as SsatSectionKey) || "quantitative",
      current_question_index: Number(parsed.current_question_index) || 0,
      answers: parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {},
      module_durations: { ...EMPTY_DURATIONS, ...(parsed.module_durations ?? {}) },
      questionTimings:
        parsed.questionTimings && typeof parsed.questionTimings === "object"
          ? parsed.questionTimings
          : {},
      writingResponse: typeof parsed.writingResponse === "string" ? parsed.writingResponse : "",
      updatedAt: Number(parsed.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

function writeSsatDraft(
  userId: string,
  draft: Omit<SsatDraft, "updatedAt"> & { updatedAt?: number }
) {
  try {
    const payload: SsatDraft = { ...draft, updatedAt: draft.updatedAt ?? Date.now() };
    localStorage.setItem(draftKey(userId), JSON.stringify(payload));
  } catch (e) {
    console.error("SSAT draft write failed:", e);
  }
}

function clearSsatDraft(userId: string) {
  try {
    localStorage.removeItem(draftKey(userId));
  } catch {}
}

function clearSsatTimerKeys() {
  const modes: SsatMode[] = ["practice", "mock", "diagnostic"];
  for (const sec of ALL_SECTION_KEYS) {
    localStorage.removeItem(`quiz-end-time-ssat-${sec}`);
    localStorage.removeItem(`quiz-timer-budget-ssat-${sec}`);
    localStorage.removeItem(`quiz-timer-paused-ssat-${sec}`);
    for (const mode of modes) {
      const id = `ssat-${mode}-${sec}`;
      localStorage.removeItem(`quiz-end-time-${id}`);
      localStorage.removeItem(`quiz-timer-budget-${id}`);
      localStorage.removeItem(`quiz-timer-paused-${id}`);
    }
  }
}

/** writingTask can arrive as a string or { title?, prompt, prompts[], ... } — normalise to display text. */
function writingPromptText(task: unknown): { title: string | null; prompt: string } | null {
  if (!task) return null;
  if (typeof task === "string") return { title: null, prompt: task };
  if (typeof task === "object") {
    const t = task as Record<string, unknown>;
    const fromPrompts = Array.isArray(t.prompts)
      ? (t.prompts as { text?: string }[])
          .map((p, i) => {
            const text = String(p?.text || "").trim();
            if (!text) return "";
            return (t.choose as number) > 1 ? `Option ${i + 1}: ${text}` : text;
          })
          .filter(Boolean)
          .join("\n\n")
      : "";
    const prompt =
      (typeof t.prompt === "string" && t.prompt.trim() ? t.prompt : "") ||
      fromPrompts ||
      (typeof t.body === "string" ? t.body : "") ||
      (typeof t.text === "string" ? t.text : "");
    if (!prompt) return null;
    return {
      title: typeof t.title === "string" ? t.title : null,
      prompt: String(prompt),
    };
  }
  return null;
}

function wordCount(text: string) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Percent correct for one or more form sections from topic breakdown rows. */
function sectionPctFromBreakdown(
  breakdown: SsatTopicBreakdown[],
  sections: string[]
): string {
  let correct = 0;
  let total = 0;
  for (const row of breakdown) {
    if (!sections.includes(row.section)) continue;
    correct += Number(row.correct) || 0;
    total += Number(row.total) || 0;
  }
  if (!total) return "0";
  return ((correct / total) * 100).toFixed(2);
}

export default function SsatQuizPage() {
  const router = useRouter();

  const [section, setSection] = useState<SsatSectionKey>("quantitative");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [formQuestions, setFormQuestions] = useState<SsatFormQuestion[]>([]);
  const [formId, setFormId] = useState<string | null>(null);
  const [ssatScores, setSsatScores] = useState<SsatGradeScores | null>(null);
  const [ssatMode, setSsatMode] = useState<SsatMode>("mock");
  const [ssatLevel, setSsatLevel] = useState<SsatLevel>("middle");
  const [sectionOrder, setSectionOrder] = useState<SsatSectionKey[]>(MIDDLE_UPPER_ORDER);
  const [timerBySection, setTimerBySection] = useState<Record<string, number>>({});
  const [topicBreakdown, setTopicBreakdown] = useState<SsatTopicBreakdown[]>([]);
  const [practiceFeedback, setPracticeFeedback] = useState<{
    correct: boolean;
    correctAnswer: string;
    explanation: string | null;
  } | null>(null);
  const [revealing, setRevealing] = useState(false);

  const [writingTask, setWritingTask] = useState<{ title: string | null; prompt: string } | null>(
    null
  );
  const [writingResponse, setWritingResponse] = useState("");
  const [writingOpen, setWritingOpen] = useState(false);

  const [transitionModal, setTransitionModal] = useState<{
    fromLabel: string;
    toLabel: string;
    next: SsatSectionKey;
  } | null>(null);
  const [unansweredModal, setUnansweredModal] = useState<{
    count: number;
    toLabel: string;
    isFinal: boolean;
  } | null>(null);
  const [earlySubmitModal, setEarlySubmitModal] = useState<{
    count: number;
    examLabel?: string;
    modeLabel?: string;
  } | null>(null);
  const [finalConfirmModal, setFinalConfirmModal] = useState<{
    examLabel: string;
    modeLabel: string;
    unanswered: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [restoring, setRestoring] = useState(true);
  const [locked, setLocked] = useState(false);
  const attemptIdRef = useRef<string | null>(null);
  const formIdRef = useRef<string | null>(null);
  const saveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const finalizingRef = useRef(false);

  const studentInfoRef = useRef<{
    id: string;
    fullName: string;
    email: string;
    gender: string;
  } | null>(null);

  const sectionStartRef = useRef<Record<string, number | null>>({
    quant1: null,
    quant2: null,
    quantitative: null,
    reading: null,
    verbal: null,
  });
  const sectionDurationRef = useRef<ModuleDurations>({ ...EMPTY_DURATIONS });
  const questionTimingsRef = useRef<QuestionTimings>({});
  const currentQuestionKeyRef = useRef<string | null>(null);
  const questionEnteredAtRef = useRef<number | null>(null);

  const sectionRef = useRef(section);
  const indexRef = useRef(currentQuestionIndex);
  const answersRef = useRef(answers);
  const writingRef = useRef(writingResponse);
  sectionRef.current = section;
  indexRef.current = currentQuestionIndex;
  answersRef.current = answers;
  writingRef.current = writingResponse;

  const flushCurrentQuestionTime = useCallback(() => {
    const key = currentQuestionKeyRef.current;
    const entered = questionEnteredAtRef.current;
    if (!key || entered == null) return;
    const elapsed = Math.max(0, Math.round((Date.now() - entered) / 1000));
    if (elapsed > 0) {
      questionTimingsRef.current[key] =
        (questionTimingsRef.current[key] || 0) + elapsed;
    }
    questionEnteredAtRef.current = Date.now();
  }, []);

  const persistDraft = useCallback(() => {
    const userId = studentInfoRef.current?.id;
    if (!userId || finalizingRef.current) return;
    writeSsatDraft(userId, {
      attemptId: attemptIdRef.current,
      formId: formIdRef.current,
      section: sectionRef.current,
      current_question_index: indexRef.current,
      answers: answersRef.current,
      module_durations: sectionDurationRef.current,
      questionTimings: questionTimingsRef.current,
      writingResponse: writingRef.current,
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      const result = await withTimeout(supabase.auth.getSession(), 8000);
      const session = result?.data?.session;
      const user = session?.user;
      if (!user || !session?.access_token) {
        if (!cancelled) {
          toast.error("Please log in to take the SSAT assessment.");
          setRestoring(false);
        }
        return;
      }

      const { data: profile } = await supabase
        .from("student_profile")
        .select("full_name, gender")
        .eq("id", user.id)
        .maybeSingle();

      studentInfoRef.current = {
        id: user.id,
        fullName: profile?.full_name || user.email || "Student",
        email: user.email ?? "",
        gender: profile?.gender || "N/A",
      };
      localStorage.setItem("activeStudent", JSON.stringify(studentInfoRef.current));

      const params = new URLSearchParams(window.location.search);
      const mode = (params.get("mode") || "mock") as SsatMode;
      const fresh = params.get("fresh") === "1";
      const levelParam = params.get("level") || "middle";
      const level = (
        VALID_LEVELS.includes(levelParam as SsatLevel) ? levelParam : "middle"
      ) as SsatLevel;
      const subjectParam = params.get("subject") || "quantitative";
      const subject = (VALID_SUBJECTS as readonly string[]).includes(subjectParam)
        ? subjectParam
        : "quantitative";
      const count = Number(params.get("count") || 20);
      const timed = params.get("timed") !== "0";
      const scopeParam = params.get("scope") || "full";
      const scope = (VALID_SCOPES as readonly string[]).includes(scopeParam)
        ? scopeParam
        : "full";
      const writing = params.get("writing") === "1";
      const difficultiesRaw = params.get("difficulties");
      const difficulties = difficultiesRaw
        ? difficultiesRaw.split(",").filter(Boolean)
        : [];

      const startBody: Record<string, unknown> = {
        fresh,
        mode:
          mode === "practice"
            ? "practice"
            : mode === "diagnostic"
              ? "diagnostic"
              : "mock",
        level,
      };
      if (mode === "practice") {
        startBody.practice = {
          level,
          subject,
          count,
          timed,
          difficulties,
        };
      } else if (mode === "diagnostic") {
        startBody.diagnostic = { level };
      } else {
        startBody.mock = {
          level,
          scope,
          writing,
        };
      }

      const res = await fetch("/api/ssat/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(startBody),
      });

      const payload = await res.json();
      if (!res.ok) {
        console.error("SSAT start failed:", payload);
        toast.error(payload?.error || "Could not start the SSAT assessment.");
        if (!cancelled) setRestoring(false);
        return;
      }

      if (cancelled) return;

      if (fresh || params.has("mode")) {
        router.replace("/quiz/ssat", { scroll: false });
      }

      const resolvedLevel = (payload.level || level) as SsatLevel;
      const resolvedOrder = (
        payload.sections?.length ? payload.sections : defaultFullOrder(resolvedLevel)
      ) as SsatSectionKey[];

      attemptIdRef.current = payload.attemptId;
      formIdRef.current = payload.formId;
      setFormId(payload.formId);
      setFormQuestions(payload.questions || []);
      setSsatMode(payload.mode || mode);
      setSsatLevel(resolvedLevel);
      setSectionOrder(resolvedOrder);
      if (payload.timerSecondsBySection) {
        setTimerBySection(payload.timerSecondsBySection);
      }
      setWritingTask(writingPromptText(payload.writingTask));

      const draft = readSsatDraft(user.id);
      const draftMatches = !!draft && draft.formId === payload.formId;
      let nextAnswers = (payload.answers || {}) as Record<string, string>;
      let nextSection = (payload.section || resolvedOrder[0] || "quantitative") as SsatSectionKey;
      let nextIndex = payload.currentQuestionIndex ?? 0;
      let nextDurations = {
        ...EMPTY_DURATIONS,
        ...(payload.sectionDurations || {}),
      };
      const serverWriting =
        typeof payload.writingResponse === "string"
          ? payload.writingResponse
          : typeof payload.writingResponse?.text === "string"
            ? payload.writingResponse.text
            : "";
      let nextWriting = serverWriting;

      if (
        draft &&
        draftMatches &&
        Object.keys(draft.answers || {}).length > Object.keys(nextAnswers).length
      ) {
        nextAnswers = draft.answers;
        nextSection = draft.section;
        nextIndex = draft.current_question_index;
        nextDurations = { ...EMPTY_DURATIONS, ...draft.module_durations };
      }
      if (draft && draftMatches && draft.writingResponse.length > nextWriting.length) {
        nextWriting = draft.writingResponse;
      }

      setAnswers(nextAnswers);
      setSection(nextSection);
      setCurrentQuestionIndex(nextIndex);
      setWritingResponse(nextWriting);
      sectionDurationRef.current = nextDurations;
      answersRef.current = nextAnswers;
      sectionRef.current = nextSection;
      indexRef.current = nextIndex;
      writingRef.current = nextWriting;

      if (draft && draftMatches && draft.questionTimings) {
        questionTimingsRef.current = { ...draft.questionTimings };
      }

      sectionStartRef.current = {
        quant1: null,
        quant2: null,
        quantitative: null,
        reading: null,
        verbal: null,
      };
      sectionStartRef.current[nextSection] = Date.now();

      await supabase
        .from("ssat_attempts")
        .update({
          active_session_id: SESSION_ID,
          session_claimed_at: new Date().toISOString(),
          module: nextSection,
          current_question_index: nextIndex,
          answers: nextAnswers,
          module_durations: nextDurations,
          updated_at: new Date().toISOString(),
        })
        .eq("id", payload.attemptId);

      writeSsatDraft(user.id, {
        attemptId: payload.attemptId,
        formId: payload.formId,
        section: nextSection,
        current_question_index: nextIndex,
        answers: nextAnswers,
        module_durations: nextDurations,
        questionTimings: questionTimingsRef.current,
        writingResponse: nextWriting,
      });

      if (payload.resumed) {
        toast.success("Resuming your SSAT assessment — picking up where you left off.");
      }

      setRestoring(false);
    };

    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const activeQuestions = useMemo(
    () => formQuestions.filter((q) => q.section === section),
    [formQuestions, section]
  );

  const activeQuestionsForBody = useMemo(
    () =>
      activeQuestions.map((q) => {
        const passage = q.resources?.find((r) => r.type === "passage" && r.body);
        const figure = pickFigureResource(q.resources);
        return {
          ...q,
          answerKey: q.id,
          passage: passage?.body || undefined,
          figureUrl: figure?.signed_url || undefined,
          figureAlt: figure?.alt_text || undefined,
          options: q.options.map((o) => o.text),
          optionIds: q.options.map((o) => o.id),
          gedLetterOptions: true,
        };
      }),
    [activeQuestions]
  );

  const refreshFigureUrls = useBankFigureRefresh({
    bank: "ssat",
    attemptIdRef,
    setFormQuestions,
    section,
    restoring,
    submitted,
    formQuestionCount: formQuestions.length,
  });

  // Accumulate dwell time whenever the active question changes
  useEffect(() => {
    if (restoring || submitted || locked || !activeQuestions.length) return;
    const q = activeQuestions[currentQuestionIndex];
    const nextKey = q?.id ?? null;

    if (
      currentQuestionKeyRef.current &&
      currentQuestionKeyRef.current !== nextKey &&
      questionEnteredAtRef.current != null
    ) {
      const elapsed = Math.max(
        0,
        Math.round((Date.now() - questionEnteredAtRef.current) / 1000)
      );
      if (elapsed > 0) {
        questionTimingsRef.current[currentQuestionKeyRef.current] =
          (questionTimingsRef.current[currentQuestionKeyRef.current] || 0) + elapsed;
      }
      persistDraft();
    }

    currentQuestionKeyRef.current = nextKey;
    questionEnteredAtRef.current = nextKey ? Date.now() : null;
  }, [
    restoring,
    submitted,
    locked,
    activeQuestions,
    currentQuestionIndex,
    section,
    persistDraft,
  ]);

  const handleSelect = async (questionKey: string, option: string) => {
    const q =
      activeQuestions.find((x) => x.id === questionKey) ||
      formQuestions.find((x) => x.id === questionKey);
    let letter = option;
    if (q && !q.options.some((o) => o.id === option)) {
      const match = q.options.find((o) => o.text === option || `${o.id}. ${o.text}` === option);
      letter = match?.id || option;
    }

    const clearing = answersRef.current[questionKey] === letter;
    setAnswers((prev) => {
      const next = { ...prev };
      if (next[questionKey] === letter) delete next[questionKey];
      else next[questionKey] = letter;
      answersRef.current = next;
      const userId = studentInfoRef.current?.id;
      if (userId) {
        writeSsatDraft(userId, {
          attemptId: attemptIdRef.current,
          formId: formIdRef.current,
          section: sectionRef.current,
          current_question_index: indexRef.current,
          answers: next,
          module_durations: sectionDurationRef.current,
          questionTimings: questionTimingsRef.current,
          writingResponse: writingRef.current,
        });
      }
      return next;
    });

    if (ssatMode !== "practice" || clearing || !attemptIdRef.current) {
      setPracticeFeedback(null);
      return;
    }

    setRevealing(true);
    try {
      const result = await withTimeout(supabase.auth.getSession(), 8000);
      const token = result?.data?.session?.access_token;
      if (!token) return;
      const res = await fetch("/api/ssat/reveal", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          attemptId: attemptIdRef.current,
          questionId: questionKey,
          selected: letter,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setPracticeFeedback({
          correct: !!data.correct,
          correctAnswer: data.correctAnswer,
          explanation: data.explanation,
        });
      }
    } catch (e) {
      console.error("SSAT reveal failed:", e);
    } finally {
      setRevealing(false);
    }
  };

  const handleNext = () => {
    if (currentQuestionIndex < activeQuestions.length - 1) {
      setCurrentQuestionIndex((p) => p + 1);
    }
  };
  const handlePrev = () => {
    if (currentQuestionIndex > 0) setCurrentQuestionIndex((p) => p - 1);
  };

  const handleSkip = () => {
    setPracticeFeedback(null);
    if (currentQuestionIndex < activeQuestions.length - 1) {
      setCurrentQuestionIndex((p) => p + 1);
      return;
    }
    toast("You're on the last question in this section — use Finish Section or Submit Assessment.", {
      icon: "ℹ️",
    });
  };

  const submitModeLabel = () => {
    if (ssatMode === "practice") return "Practice";
    if (ssatMode === "diagnostic") return "Diagnostic";
    return sectionOrder.length > 1 ? "Full Mock" : "Mock";
  };

  const requestFinalSubmit = (opts?: { skipConfirm?: boolean }) => {
    const unanswered = formQuestions.filter((q) => !answersRef.current[q.id]).length;
    if (opts?.skipConfirm) {
      void finalizeSubmit();
      return;
    }
    setFinalConfirmModal({
      examLabel: "SSAT",
      modeLabel: submitModeLabel(),
      unanswered,
    });
  };

  const handleEarlySubmit = () => {
    setPracticeFeedback(null);
    const unanswered = formQuestions.filter((q) => !answersRef.current[q.id]).length;
    setEarlySubmitModal({
      count: unanswered,
      examLabel: "SSAT",
      modeLabel: submitModeLabel(),
    });
  };

  const confirmEarlySubmit = () => {
    setEarlySubmitModal(null);
    void finalizeSubmit();
  };

  const recordSectionEnd = (key: SsatSectionKey) => {
    const start = sectionStartRef.current[key];
    if (start) {
      sectionDurationRef.current[key] =
        (sectionDurationRef.current[key] || 0) + Math.round((Date.now() - start) / 1000);
      sectionStartRef.current[key] = null;
    }
  };

  const proceedToSection = (next: SsatSectionKey) => {
    flushCurrentQuestionTime();
    recordSectionEnd(section);
    sectionStartRef.current[next] = Date.now();
    setSection(next);
    setCurrentQuestionIndex(0);
    setTransitionModal(null);
    setUnansweredModal(null);
  };

  const finalizeSubmit = async () => {
    if (finalizingRef.current || submitted) return;
    finalizingRef.current = true;
    setSubmitting(true);
    flushCurrentQuestionTime();
    recordSectionEnd(section);
    setTransitionModal(null);
    setUnansweredModal(null);
    setEarlySubmitModal(null);
    setFinalConfirmModal(null);
    setWritingOpen(false);

    try {
      await liveEndRef.current?.();
    } catch (e) {
      console.error("SSAT live session end error:", e);
    }

    const result = await withTimeout(supabase.auth.getSession(), 8000);
    const token = result?.data?.session?.access_token;
    if (!token || !attemptIdRef.current) {
      toast.error("Could not submit — missing session.");
      finalizingRef.current = false;
      setSubmitting(false);
      return;
    }

    const timingPayload = buildSsatTimingPayload(
      formQuestions.map((q) => ({ id: q.id, section: q.section })),
      questionTimingsRef.current
    );

    const res = await fetch("/api/ssat/grade", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        attemptId: attemptIdRef.current,
        answers: answersRef.current,
        sectionDurations: sectionDurationRef.current,
        questionTimings: timingPayload.questionTimings,
        avgSecondsPerQuestion: timingPayload.avgSecondsPerQuestion,
        writingResponse: writingRef.current.trim() ? writingRef.current : undefined,
        profile: studentInfoRef.current
          ? {
              fullName: studentInfoRef.current.fullName,
              email: studentInfoRef.current.email,
              gender: studentInfoRef.current.gender,
            }
          : undefined,
      }),
    });

    const payload = await res.json();
    if (!res.ok) {
      console.error("SSAT grade failed:", payload);
      toast.error(payload?.error || "Could not grade your assessment.");
      finalizingRef.current = false;
      setSubmitting(false);
      return;
    }

    setSsatScores(payload.scores);
    setTopicBreakdown(payload.topicBreakdown || []);
    setSubmitted(true);
    setSubmitting(false);
    const userId = studentInfoRef.current?.id;
    if (userId) clearSsatDraft(userId);
    clearSsatTimerKeys();
    toast.success("Result saved ✓");
  };

  const nextSectionInOrder = () => {
    const order = sectionOrder.length ? sectionOrder : defaultFullOrder(ssatLevel);
    const nextIndex = order.indexOf(section) + 1;
    return order[nextIndex] as SsatSectionKey | undefined;
  };

  const handleSectionSubmit = () => {
    const unanswered = activeQuestions.filter((q) => !answers[q.id]).length;
    const next = nextSectionInOrder();

    if (unanswered > 0) {
      setUnansweredModal({
        count: unanswered,
        toLabel: next ? SECTION_LABELS[next] : "",
        isFinal: !next,
      });
      return;
    }
    if (next) {
      setTransitionModal({
        fromLabel: SECTION_LABELS[section],
        toLabel: SECTION_LABELS[next],
        next,
      });
    } else {
      requestFinalSubmit();
    }
  };

  const confirmUnanswered = () => {
    const next = nextSectionInOrder();
    setUnansweredModal(null);
    if (next) proceedToSection(next);
    else requestFinalSubmit();
  };

  const confirmTransition = () => {
    if (transitionModal) proceedToSection(transitionModal.next);
  };

  const handleTimeUp = () => {
    const next = nextSectionInOrder();
    if (next) proceedToSection(next);
    else requestFinalSubmit({ skipConfirm: true });
  };

  const flushAttempt = useCallback(
    async (opts?: { ignoreSession?: boolean }) => {
      persistDraft();
      if (!attemptIdRef.current) return;

      const payload = {
        module: sectionRef.current,
        current_question_index: indexRef.current,
        answers: answersRef.current,
        module_durations: sectionDurationRef.current,
        updated_at: new Date().toISOString(),
      };

      const { data: owner, error } = await supabase
        .from("ssat_attempts")
        .select("active_session_id, status")
        .eq("id", attemptIdRef.current)
        .single();

      if (error) {
        console.error("SSAT ownership check failed:", error);
        return;
      }
      if (owner.status !== "in_progress") return;

      if (
        !opts?.ignoreSession &&
        owner.active_session_id &&
        owner.active_session_id !== SESSION_ID
      ) {
        setLocked(true);
        toast.error(
          "This SSAT assessment is open in another tab. Continue there — your answers are saving from that tab.",
          { id: "ssat-tab-conflict", duration: 8000 }
        );
        return;
      }

      const { error: saveErr } = await supabase
        .from("ssat_attempts")
        .update({
          ...payload,
          active_session_id: SESSION_ID,
          session_claimed_at: new Date().toISOString(),
        })
        .eq("id", attemptIdRef.current);

      if (saveErr) {
        console.error("SSAT autosave failed:", saveErr);
        toast.error(
          "Could not save progress to the server. Your answers are kept on this device.",
          { id: "ssat-autosave-fail" }
        );
        return;
      }

      // Writing is saved separately so a missing optional column never blocks answer autosave.
      const writingText = writingRef.current;
      if (writingText.trim()) {
        const { error: writingErr } = await supabase
          .from("ssat_attempts")
          .update({
            writing_response: writingText,
          })
          .eq("id", attemptIdRef.current);
        if (writingErr) {
          console.error("SSAT writing autosave failed:", writingErr);
        }
      }
    },
    [persistDraft]
  );

  useEffect(() => {
    if (restoring || submitted || locked) return;
    persistDraft();
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      void flushAttempt();
    }, 400);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [
    section,
    currentQuestionIndex,
    answers,
    writingResponse,
    restoring,
    submitted,
    locked,
    flushAttempt,
    persistDraft,
  ]);

  useEffect(() => {
    const onLeave = () => {
      if (restoring || submitted || finalizingRef.current) return;
      flushCurrentQuestionTime();
      persistDraft();
      if (!attemptIdRef.current) return;
      void flushAttempt({ ignoreSession: true });
    };
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [flushAttempt, flushCurrentQuestionTime, persistDraft, restoring, submitted]);

  const [timerResumeFrom, setTimerResumeFrom] = useState<number | null>(null);
  const [timerResumeToken, setTimerResumeToken] = useState<number | null>(null);
  const liveEndRef = useRef<(() => Promise<void>) | null>(null);

  const handleGoHome = () => {
    localStorage.removeItem("activeStudent");
    router.push("/");
  };

  const handleReview = () => {
    router.push("/quiz/ssat/review");
  };

  const answeredCount = Object.keys(answers).filter((k) =>
    formQuestions.some((q) => q.id === k)
  ).length;

  const sectionBudget = timerBySection[section] ?? 0;
  const ssatTimerDuration =
    sectionBudget <= 0
      ? 24 * 60 * 60
      : Math.max(30, sectionBudget - (sectionDurationRef.current[section] ?? 0));
  const answeredForLive = Object.keys(answers).filter((k) =>
    activeQuestions.some((q) => q.id === k)
  ).length;

  const sectionLabel = SECTION_LABELS[section] || section;
  const levelLabel = SSAT_LEVEL_LABELS[ssatLevel] || ssatLevel;
  const isFullMock = ssatMode === "mock" && sectionOrder.length > 1;
  const liveLabel =
    ssatMode === "practice"
      ? `SSAT Practice · ${levelLabel} · ${sectionLabel}`
      : isFullMock
        ? `SSAT Full Mock · ${levelLabel} · ${sectionLabel}`
        : `SSAT Mock · ${levelLabel} · ${sectionLabel}`;

  const live = useLiveEvaluation({
    enabled: !restoring && !locked && !submitted && formQuestions.length > 0,
    assessmentType: "ssat",
    assessmentLabel: liveLabel,
    grade: "ssat",
    section,
    testId: `ssat-${ssatMode}`,
    totalQuestions: activeQuestions.length,
    timerTotalSeconds: ssatTimerDuration,
    questionsAttempted: answeredForLive,
    currentQuestionIndex,
    answersCount: Object.keys(answers).length,
    student: studentInfoRef.current,
    onAdminResume: (secs) => {
      setTimerResumeFrom(secs);
      setTimerResumeToken(Date.now());
    },
  });
  liveEndRef.current = live.endSession;

  const bodyAnswers = useMemo(() => {
    const mapped: Record<string, string> = {};
    for (const q of activeQuestions) {
      const letter = answers[q.id];
      if (!letter) continue;
      const opt = q.options.find((o) => o.id === letter);
      mapped[q.id] = opt?.text ?? letter;
    }
    return mapped;
  }, [answers, activeQuestions]);

  if (restoring) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-[#7FB509] border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-gray-500">Loading your assessment...</p>
        </div>
      </div>
    );
  }

  if (locked) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-8 max-w-md w-full text-center">
          <h2 className="text-lg font-bold text-gray-900 mb-2">Open in another tab</h2>
          <p className="text-sm text-gray-500 mb-6">
            This SSAT assessment is currently open in a different tab or window. Please continue
            there.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="w-full py-3 bg-[#7FB509] hover:bg-[#6a9a07] text-white font-bold text-sm rounded-xl cursor-pointer transition-colors"
          >
            I&apos;ve closed the other tab — try again
          </button>
        </div>
      </div>
    );
  }

  if (!formQuestions.length && !submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="text-center max-w-md">
          <p className="text-red-600 font-semibold mb-2">SSAT question bank not ready</p>
          <p className="text-sm text-gray-500 mb-4">
            The SSAT question bank could not be loaded for this selection. Please try again, or
            choose a different level or section.
          </p>
          <button
            onClick={() => router.push("/")}
            className="px-6 py-2.5 bg-[#7FB509] text-white rounded-full font-bold text-sm"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ResultsScreen GED-style cards — keep native SSAT section keys in topicBreakdown
  // so sectionTaken() matches gedSectionKeys (quant1/reading/verbal/…).
  const isFullMockResults = ssatMode === "mock" && sectionOrder.length > 1;
  const isMiddleUpperFull =
    isFullMockResults &&
    (sectionOrder.includes("quant1") || sectionOrder.includes("quant2"));

  const ssatResultsProps = isMiddleUpperFull
    ? {
        gedScores: {
          math: sectionPctFromBreakdown(topicBreakdown, ["quant1"]),
          rla: sectionPctFromBreakdown(topicBreakdown, ["reading"]),
          science: sectionPctFromBreakdown(topicBreakdown, ["verbal"]),
          social: sectionPctFromBreakdown(topicBreakdown, ["quant2"]),
          overall: String(ssatScores?.overall ?? "0"),
        },
        gedSectionLabels: {
          math: "Quantitative 1",
          rla: "Reading",
          science: "Verbal",
          social: "Quantitative 2",
        },
        gedCardKeys: ["math", "rla", "science", "social"] as Array<
          "math" | "rla" | "science" | "social"
        >,
        gedSectionKeys: {
          math: ["quant1"],
          rla: ["reading"],
          science: ["verbal"],
          social: ["quant2"],
        },
      }
    : {
        gedScores: {
          math: String(
            ssatScores?.quantitative ??
              sectionPctFromBreakdown(topicBreakdown, [
                "quantitative",
                "quant1",
                "quant2",
              ])
          ),
          rla: String(
            ssatScores?.reading ??
              sectionPctFromBreakdown(topicBreakdown, ["reading"])
          ),
          science: String(
            ssatScores?.verbal ??
              sectionPctFromBreakdown(topicBreakdown, ["verbal"])
          ),
          social: "0",
          overall: String(ssatScores?.overall ?? "0"),
        },
        gedSectionLabels: {
          math: "Quantitative",
          rla: "Reading",
          science: "Verbal",
          social: "Writing",
        },
        gedCardKeys: ["math", "rla", "science"] as Array<
          "math" | "rla" | "science" | "social"
        >,
        gedSectionKeys: {
          math: ["quantitative", "quant1", "quant2"],
          rla: ["reading"],
          science: ["verbal"],
        },
      };

  return (
    <div>
      {!submitted ? (
        <>
          {ssatMode === "practice" && (practiceFeedback || revealing) && (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
              onClick={() => {
                if (!revealing) setPracticeFeedback(null);
              }}
            >
              <div
                className="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="ssat-practice-feedback-title"
              >
                {revealing ? (
                  <div className="px-6 py-10 text-center">
                    <div className="w-8 h-8 border-4 border-[#7FB509] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-sm text-gray-500 font-medium">Checking your answer…</p>
                  </div>
                ) : practiceFeedback ? (
                  <>
                    <div
                      className={`px-6 pt-6 pb-4 ${
                        practiceFeedback.correct ? "bg-emerald-50" : "bg-rose-50"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div
                          className={`w-11 h-11 rounded-2xl flex items-center justify-center text-xl font-bold text-white flex-shrink-0 ${
                            practiceFeedback.correct ? "bg-emerald-500" : "bg-rose-500"
                          }`}
                        >
                          {practiceFeedback.correct ? "✓" : "✗"}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400 mb-0.5">
                            Practice feedback
                          </p>
                          <h2
                            id="ssat-practice-feedback-title"
                            className={`text-xl font-extrabold ${
                              practiceFeedback.correct ? "text-emerald-800" : "text-rose-700"
                            }`}
                          >
                            {practiceFeedback.correct ? "Correct!" : "Incorrect"}
                          </h2>
                          {!practiceFeedback.correct && (
                            <p className="text-sm font-semibold text-rose-700/90 mt-1">
                              Correct answer:{" "}
                              <span className="font-extrabold">{practiceFeedback.correctAnswer}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="px-6 py-5">
                      {practiceFeedback.explanation ? (
                        <div className="rounded-2xl bg-[#f7faf5] border border-[#eef2ea] px-4 py-3">
                          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-1.5">
                            Explanation
                          </p>
                          <p className="text-sm leading-relaxed text-gray-700">
                            {practiceFeedback.explanation}
                          </p>
                        </div>
                      ) : (
                        <p className="text-sm text-gray-500">
                          {practiceFeedback.correct
                            ? "Nice work — keep going."
                            : "Review the correct option, then continue practicing."}
                        </p>
                      )}

                      <div className="mt-5 flex gap-3">
                        <button
                          type="button"
                          onClick={() => setPracticeFeedback(null)}
                          className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors"
                        >
                          Keep reviewing
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPracticeFeedback(null);
                            if (currentQuestionIndex < activeQuestions.length - 1) {
                              handleNext();
                            }
                          }}
                          className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors"
                        >
                          {currentQuestionIndex < activeQuestions.length - 1
                            ? "Next question →"
                            : "Got it"}
                        </button>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          )}

          {writingTask && (
            <>
              <button
                type="button"
                onClick={() => setWritingOpen(true)}
                className="fixed bottom-5 right-5 z-[55] flex items-center gap-2 px-4 py-2.5 rounded-full bg-white border border-[#7FB509] text-[#5a8508] text-sm font-bold shadow-lg hover:bg-[#f0fce8] cursor-pointer transition-colors"
              >
                ✍️ Writing sample
                {writingResponse.trim() && (
                  <span className="text-[11px] font-semibold text-gray-400">
                    {wordCount(writingResponse)} words
                  </span>
                )}
              </button>

              {writingOpen && (
                <div
                  className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm"
                  onClick={() => setWritingOpen(false)}
                >
                  <div
                    className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden"
                    onClick={(e) => e.stopPropagation()}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="ssat-writing-title"
                  >
                    <div className="px-6 pt-6 pb-3">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400 mb-1">
                        Writing sample · {levelLabel}
                      </p>
                      <h2 id="ssat-writing-title" className="text-lg font-extrabold text-gray-900">
                        {writingTask.title || "Writing prompt"}
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-gray-700 whitespace-pre-wrap">
                        {writingTask.prompt}
                      </p>
                    </div>
                    <div className="px-6 pb-6">
                      <textarea
                        value={writingResponse}
                        onChange={(e) => setWritingResponse(e.target.value)}
                        placeholder="Write your response here…"
                        rows={12}
                        className="w-full rounded-2xl border border-gray-200 p-4 text-sm leading-relaxed text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#7FB509]/40 focus:border-[#7FB509] resize-y"
                      />
                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-400">
                          {wordCount(writingResponse)} words · saved automatically
                        </span>
                        <button
                          type="button"
                          onClick={() => setWritingOpen(false)}
                          className="px-6 py-2.5 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          <QuizBody
            testid="ssat"
            stateParam={undefined}
            gradeParam="ssat"
            normalizedGrade="ssat"
            isSATQuiz={false}
            isGrade9Or10={false}
            isSat={false}
            isPsat={false}
            isSsat={true}
            quizSection={section as any}
            satSection="reading"
            isSatReading={false}
            activeQuestions={activeQuestionsForBody}
            currentQuestionIndex={currentQuestionIndex}
            setCurrentQuestionIndex={(i) => {
              setPracticeFeedback(null);
              setCurrentQuestionIndex(i);
            }}
            answers={bodyAnswers}
            timerDuration={ssatTimerDuration}
            timerIdentifier={`ssat-${ssatMode}-${section}`}
            onTimeUp={handleTimeUp}
            timerPaused={live.timerFrozen}
            onTimerRemainingChange={live.setRemaining}
            timerResumeFromSeconds={timerResumeFrom}
            timerResumeToken={timerResumeToken}
            livePauseStatus={
              live.status === "active" ||
              live.status === "pause_requested" ||
              live.status === "paused"
                ? live.status
                : null
            }
            onRequestPause={() => live.requestPause()}
            onCancelPauseRequest={() => live.cancelPauseRequest()}
            onFigureLoadError={() => {
              void refreshFigureUrls();
            }}
            onSelect={(qKey, option) => {
              const q = activeQuestionsForBody.find(
                (x) => x.question === qKey || x.id === qKey || x.answerKey === qKey
              );
              void handleSelect(q?.id || qKey, option);
            }}
            onNext={() => {
              setPracticeFeedback(null);
              handleNext();
            }}
            onPrev={() => {
              setPracticeFeedback(null);
              handlePrev();
            }}
            onSkip={handleSkip}
            onEarlySubmit={handleEarlySubmit}
            onSubmit={handleSectionSubmit}
            unansweredCount={0}
            showConfirmModal={false}
            showConfirmElaModal={false}
            showConfirmSubmissionModal={false}
            showGradeModal={false}
            showScienceModal={false}
            showSatModal={false}
            onCancelConfirm={() => {}}
            onConfirmMathSubmit={() => {}}
            onCancelElaConfirm={() => {}}
            onConfirmElaSubmit={() => {}}
            onCancelSubmission={() => {}}
            onConfirmFinalSubmit={() => {}}
            onSkipEla={() => {}}
            onTakeEla={() => {}}
            onTakeScience={() => {}}
            onContinueMath={() => {}}
            gedTransitionModal={
              transitionModal
                ? { fromLabel: transitionModal.fromLabel, toLabel: transitionModal.toLabel }
                : null
            }
            onGedTransitionContinue={confirmTransition}
            gedUnansweredModal={unansweredModal}
            onGedUnansweredCancel={() => setUnansweredModal(null)}
            onGedUnansweredConfirm={confirmUnanswered}
            gedEarlySubmitModal={earlySubmitModal}
            onGedEarlySubmitCancel={() => setEarlySubmitModal(null)}
            onGedEarlySubmitConfirm={confirmEarlySubmit}
            finalSubmitConfirmModal={finalConfirmModal}
            onFinalSubmitCancel={() => setFinalConfirmModal(null)}
            onFinalSubmitConfirm={() => {
              setFinalConfirmModal(null);
              void finalizeSubmit();
            }}
            submittingOverlay={
              submitting
                ? { examLabel: "SSAT", modeLabel: submitModeLabel() }
                : null
            }
          />
        </>
      ) : (
        <ResultsScreen
          isGrade9Or10={false}
          isGed={true}
          examLabel="SSAT"
          gedMode={
            ssatMode === "practice"
              ? "practice"
              : ssatMode === "diagnostic"
                ? "diagnostic"
                : "mock"
          }
          gedScores={ssatResultsProps.gedScores}
          gedSectionLabels={ssatResultsProps.gedSectionLabels}
          gedCardKeys={ssatResultsProps.gedCardKeys}
          gedSectionKeys={ssatResultsProps.gedSectionKeys}
          gedResultsEyebrow={
            ssatMode === "practice"
              ? "Practice results"
              : isFullMockResults
                ? "Full Mock SSAT results"
                : "Mock SSAT results"
          }
          resultsSubtitle="Here's how you did across each SSAT section"
          gedTopicBreakdown={topicBreakdown}
          calculateSectionScore={() => null}
          calculateScore={() => ({
            combined: String(ssatScores?.overall ?? "0"),
          })}
          totalQuestions={formQuestions.length}
          answeredCount={answeredCount}
          gradeLabel={levelLabel}
          studentName={studentInfoRef.current?.fullName}
          onGoHome={handleGoHome}
          onReview={handleReview}
        />
      )}
    </div>
  );
}
