"use client";

// SmartMathz SAT — Phase 2: practice / mock (level + subject, official Full Mock).

import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase, withTimeout } from "@/lib/supabaseClient";
import toast from "react-hot-toast";

import type {
  SatFormQuestion,
  SatGradeScores,
  SatLevel,
  SatMode,
  SatSectionKey,
  SatTopicBreakdown,
} from "@/lib/sat/types";
import {
  FULL_MOCK_TIMER_SECONDS,
  SECTION_LABELS,
} from "@/lib/sat/types";
import {
  buildSatTimingPayload,
  type QuestionTimings,
} from "@/lib/sat/timing";
import QuizBody from "@/app/quizBody/quizBody";
import ResultsScreen from "@/app/modals/resultScreen";
import { useLiveEvaluation } from "@/app/hooks/useLiveEvaluation";
import { useBankFigureRefresh } from "@/app/hooks/useBankFigureRefresh";
import { pickFigureResource } from "@/app/components/BankFigure";

const FULL_ORDER: SatSectionKey[] = ["rw1", "rw2", "math1", "math2"];

/** Percent correct for one or more form sections from topic breakdown rows. */
function sectionPctFromBreakdown(
  breakdown: SatTopicBreakdown[],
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

const SESSION_ID =
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

type ModuleDurations = Record<string, number>;
const EMPTY_DURATIONS: ModuleDurations = {
  rw1: 0,
  rw2: 0,
  math1: 0,
  math2: 0,
  math: 0,
  rw: 0,
};

type SatDraft = {
  attemptId: string | null;
  formId: string | null;
  section: SatSectionKey;
  current_question_index: number;
  answers: Record<string, string>;
  module_durations: ModuleDurations;
  questionTimings: QuestionTimings;
  updatedAt: number;
};

function draftKey(userId: string) {
  return `sat-draft-v2:${userId}`;
}

function readSatDraft(userId: string): SatDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SatDraft;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      attemptId: parsed.attemptId ?? null,
      formId: parsed.formId ?? null,
      section: (parsed.section as SatSectionKey) || "rw1",
      current_question_index: Number(parsed.current_question_index) || 0,
      answers: parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {},
      module_durations: { ...EMPTY_DURATIONS, ...(parsed.module_durations ?? {}) },
      questionTimings:
        parsed.questionTimings && typeof parsed.questionTimings === "object"
          ? parsed.questionTimings
          : {},
      updatedAt: Number(parsed.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

function writeSatDraft(
  userId: string,
  draft: Omit<SatDraft, "updatedAt"> & { updatedAt?: number }
) {
  try {
    const payload: SatDraft = { ...draft, updatedAt: draft.updatedAt ?? Date.now() };
    localStorage.setItem(draftKey(userId), JSON.stringify(payload));
  } catch (e) {
    console.error("SAT draft write failed:", e);
  }
}

function clearSatDraft(userId: string) {
  try {
    localStorage.removeItem(draftKey(userId));
  } catch {}
}

function clearSatTimerKeys() {
  const sections: SatSectionKey[] = ["rw1", "rw2", "math1", "math2", "math", "rw"];
  const modes: SatMode[] = ["practice", "mock", "diagnostic"];
  for (const sec of sections) {
    localStorage.removeItem(`quiz-end-time-sat-${sec}`);
    localStorage.removeItem(`quiz-timer-budget-sat-${sec}`);
    localStorage.removeItem(`quiz-timer-paused-sat-${sec}`);
    for (const mode of modes) {
      const id = `sat-${mode}-${sec}`;
      localStorage.removeItem(`quiz-end-time-${id}`);
      localStorage.removeItem(`quiz-timer-budget-${id}`);
      localStorage.removeItem(`quiz-timer-paused-${id}`);
    }
  }
}

export default function SatQuizPage() {
  const router = useRouter();

  const [section, setSection] = useState<SatSectionKey>("rw1");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [formQuestions, setFormQuestions] = useState<SatFormQuestion[]>([]);
  const [formId, setFormId] = useState<string | null>(null);
  const [satScores, setSatScores] = useState<SatGradeScores | null>(null);
  const [satMode, setSatMode] = useState<SatMode>("mock");
  const [satLevel, setSatLevel] = useState<SatLevel>("digital_sat");
  const [sectionOrder, setSectionOrder] = useState<SatSectionKey[]>(FULL_ORDER);
  const [timerBySection, setTimerBySection] = useState<Record<string, number>>({
    ...FULL_MOCK_TIMER_SECONDS,
  });
  const [topicBreakdown, setTopicBreakdown] = useState<SatTopicBreakdown[]>([]);
  const [practiceFeedback, setPracticeFeedback] = useState<{
    correct: boolean;
    correctAnswer: string;
    explanation: string | null;
  } | null>(null);
  const [revealing, setRevealing] = useState(false);

  const [transitionModal, setTransitionModal] = useState<{
    fromLabel: string;
    toLabel: string;
    next: SatSectionKey;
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
    rw1: null,
    rw2: null,
    math1: null,
    math2: null,
    math: null,
    rw: null,
  });
  const sectionDurationRef = useRef<ModuleDurations>({ ...EMPTY_DURATIONS });
  const questionTimingsRef = useRef<QuestionTimings>({});
  const currentQuestionKeyRef = useRef<string | null>(null);
  const questionEnteredAtRef = useRef<number | null>(null);

  const sectionRef = useRef(section);
  const indexRef = useRef(currentQuestionIndex);
  const answersRef = useRef(answers);
  sectionRef.current = section;
  indexRef.current = currentQuestionIndex;
  answersRef.current = answers;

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
    writeSatDraft(userId, {
      attemptId: attemptIdRef.current,
      formId: formIdRef.current,
      section: sectionRef.current,
      current_question_index: indexRef.current,
      answers: answersRef.current,
      module_durations: sectionDurationRef.current,
      questionTimings: questionTimingsRef.current,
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
          toast.error("Please log in to take the SAT assessment.");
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
      const mode = (params.get("mode") || "mock") as SatMode;
      const fresh = params.get("fresh") === "1";
      const level = (params.get("level") || "digital_sat") as SatLevel;
      const subject = params.get("subject") || "math";
      const count = Number(params.get("count") || 20);
      const timed = params.get("timed") !== "0";
      const scope = params.get("scope") || "full";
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
          subject: subject === "rw" ? "rw" : "math",
          count,
          timed,
          difficulties,
        };
      } else if (mode === "diagnostic") {
        startBody.diagnostic = { level };
      } else {
        startBody.mock = {
          level,
          scope: scope === "math" || scope === "rw" ? scope : "full",
        };
      }

      const res = await fetch("/api/sat/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(startBody),
      });

      const payload = await res.json();
      if (!res.ok) {
        console.error("SAT start failed:", payload);
        toast.error(payload?.error || "Could not start the SAT assessment.");
        if (!cancelled) setRestoring(false);
        return;
      }

      if (cancelled) return;

      if (fresh || params.has("mode")) {
        router.replace("/quiz/sat", { scroll: false });
      }

      attemptIdRef.current = payload.attemptId;
      formIdRef.current = payload.formId;
      setFormId(payload.formId);
      setFormQuestions(payload.questions || []);
      setSatMode(payload.mode || mode);
      setSatLevel(payload.level || level);
      setSectionOrder(
        (payload.sections?.length ? payload.sections : FULL_ORDER) as SatSectionKey[]
      );
      if (payload.timerSecondsBySection) {
        setTimerBySection(payload.timerSecondsBySection);
      }

      const draft = readSatDraft(user.id);
      let nextAnswers = (payload.answers || {}) as Record<string, string>;
      let nextSection = (payload.section || "rw1") as SatSectionKey;
      let nextIndex = payload.currentQuestionIndex ?? 0;
      let nextDurations = {
        ...EMPTY_DURATIONS,
        ...(payload.sectionDurations || {}),
      };

      if (
        draft &&
        draft.formId === payload.formId &&
        Object.keys(draft.answers || {}).length > Object.keys(nextAnswers).length
      ) {
        nextAnswers = draft.answers;
        nextSection = draft.section;
        nextIndex = draft.current_question_index;
        nextDurations = { ...EMPTY_DURATIONS, ...draft.module_durations };
      }

      setAnswers(nextAnswers);
      setSection(nextSection);
      setCurrentQuestionIndex(nextIndex);
      sectionDurationRef.current = nextDurations;
      answersRef.current = nextAnswers;
      sectionRef.current = nextSection;
      indexRef.current = nextIndex;

      if (draft && draft.formId === payload.formId && draft.questionTimings) {
        questionTimingsRef.current = { ...draft.questionTimings };
      }

      sectionStartRef.current = {
        rw1: null,
        rw2: null,
        math1: null,
        math2: null,
        math: null,
        rw: null,
      };
      sectionStartRef.current[nextSection] = Date.now();

      await supabase
        .from("sat_attempts")
        .update({
          active_session_id: SESSION_ID,
          session_claimed_at: new Date().toISOString(),
          module: nextSection,
          current_question_index: nextIndex,
          answers: nextAnswers,
          section_durations: nextDurations,
          updated_at: new Date().toISOString(),
        })
        .eq("id", payload.attemptId);

      writeSatDraft(user.id, {
        attemptId: payload.attemptId,
        formId: payload.formId,
        section: nextSection,
        current_question_index: nextIndex,
        answers: nextAnswers,
        module_durations: nextDurations,
        questionTimings: questionTimingsRef.current,
      });

      if (payload.resumed) {
        toast.success("Resuming your SAT assessment — picking up where you left off.");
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
        const passage = q.resources.find((r) => r.type === "passage" && r.body);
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
    bank: "sat",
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
    if (q && !["A", "B", "C", "D"].includes(option)) {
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
        writeSatDraft(userId, {
          attemptId: attemptIdRef.current,
          formId: formIdRef.current,
          section: sectionRef.current,
          current_question_index: indexRef.current,
          answers: next,
          module_durations: sectionDurationRef.current,
          questionTimings: questionTimingsRef.current,
        });
      }
      return next;
    });

    if (satMode !== "practice" || clearing || !attemptIdRef.current) {
      setPracticeFeedback(null);
      return;
    }

    setRevealing(true);
    try {
      const result = await withTimeout(supabase.auth.getSession(), 8000);
      const token = result?.data?.session?.access_token;
      if (!token) return;
      const res = await fetch("/api/sat/reveal", {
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
      console.error("SAT reveal failed:", e);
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
    toast("You're on the last question in this module — use Finish Module or Submit Assessment.", {
      icon: "ℹ️",
    });
  };

  const submitModeLabel = () => {
    if (satMode === "practice") return "Practice";
    if (satMode === "diagnostic") return "Diagnostic";
    return sectionOrder.length > 1 ? "Full Mock" : "Mock";
  };

  const requestFinalSubmit = (opts?: { skipConfirm?: boolean }) => {
    const unanswered = formQuestions.filter((q) => !answersRef.current[q.id]).length;
    if (opts?.skipConfirm) {
      void finalizeSubmit();
      return;
    }
    setFinalConfirmModal({
      examLabel: "SAT",
      modeLabel: submitModeLabel(),
      unanswered,
    });
  };

  const handleEarlySubmit = () => {
    setPracticeFeedback(null);
    const unanswered = formQuestions.filter((q) => !answersRef.current[q.id]).length;
    setEarlySubmitModal({
      count: unanswered,
      examLabel: "SAT",
      modeLabel: submitModeLabel(),
    });
  };

  const confirmEarlySubmit = () => {
    setEarlySubmitModal(null);
    void finalizeSubmit();
  };

  const recordSectionEnd = (key: SatSectionKey) => {
    const start = sectionStartRef.current[key];
    if (start) {
      sectionDurationRef.current[key] =
        (sectionDurationRef.current[key] || 0) + Math.round((Date.now() - start) / 1000);
      sectionStartRef.current[key] = null;
    }
  };

  const proceedToSection = (next: SatSectionKey) => {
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

    try {
      await liveEndRef.current?.();
    } catch (e) {
      console.error("SAT live session end error:", e);
    }

    const result = await withTimeout(supabase.auth.getSession(), 8000);
    const token = result?.data?.session?.access_token;
    if (!token || !attemptIdRef.current) {
      toast.error("Could not submit — missing session.");
      finalizingRef.current = false;
      setSubmitting(false);
      return;
    }

    const timingPayload = buildSatTimingPayload(
      formQuestions.map((q) => ({ id: q.id, section: q.section })),
      questionTimingsRef.current
    );

    const res = await fetch("/api/sat/grade", {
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
      console.error("SAT grade failed:", payload);
      toast.error(payload?.error || "Could not grade your assessment.");
      finalizingRef.current = false;
      setSubmitting(false);
      return;
    }

    setSatScores(payload.scores);
    setTopicBreakdown(payload.topicBreakdown || []);
    setSubmitted(true);
    setSubmitting(false);
    const userId = studentInfoRef.current?.id;
    if (userId) clearSatDraft(userId);
    clearSatTimerKeys();
    toast.success("Result saved ✓");
  };

  const nextSectionInOrder = () => {
    const order = sectionOrder.length ? sectionOrder : FULL_ORDER;
    const nextIndex = order.indexOf(section) + 1;
    return order[nextIndex] as SatSectionKey | undefined;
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
        section_durations: sectionDurationRef.current,
        updated_at: new Date().toISOString(),
      };

      const { data: owner, error } = await supabase
        .from("sat_attempts")
        .select("active_session_id, status, user_id")
        .eq("id", attemptIdRef.current)
        .single();

      if (error) {
        console.error("SAT ownership check failed:", error);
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
          "This SAT assessment is open in another tab. Continue there — your answers are saving from that tab.",
          { id: "sat-tab-conflict", duration: 8000 }
        );
        return;
      }

      const { error: saveErr } = await supabase
        .from("sat_attempts")
        .update({
          ...payload,
          active_session_id: SESSION_ID,
          session_claimed_at: new Date().toISOString(),
        })
        .eq("id", attemptIdRef.current)
        .eq("user_id", owner.user_id);

      if (saveErr) {
        console.error(
          "SAT autosave failed:",
          saveErr.message || saveErr.code || JSON.stringify(saveErr)
        );
        toast.error(
          "Could not save progress to the server. Your answers are kept on this device.",
          { id: "sat-autosave-fail" }
        );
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
    router.push("/quiz/sat/review");
  };

  const answeredCount = Object.keys(answers).filter((k) =>
    formQuestions.some((q) => q.id === k)
  ).length;

  const sectionBudget = timerBySection[section] ?? 0;
  const satTimerDuration =
    sectionBudget <= 0
      ? 24 * 60 * 60
      : Math.max(30, sectionBudget - (sectionDurationRef.current[section] ?? 0));
  const answeredForLive = Object.keys(answers).filter((k) =>
    activeQuestions.some((q) => q.id === k)
  ).length;

  const sectionLabel = SECTION_LABELS[section] || section;
  const isFullMock = satMode === "mock" && sectionOrder.length > 1;
  const liveLabel =
    satMode === "practice"
      ? `SAT Practice · ${sectionLabel}`
      : isFullMock
        ? `SAT Full Mock · ${sectionLabel}`
        : `SAT Mock · ${sectionLabel}`;

  const live = useLiveEvaluation({
    enabled: !restoring && !locked && !submitted && formQuestions.length > 0,
    assessmentType: "sat",
    assessmentLabel: liveLabel,
    grade: "sat",
    section,
    testId: `sat-${satMode}`,
    totalQuestions: activeQuestions.length,
    timerTotalSeconds: satTimerDuration,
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
            This SAT assessment is currently open in a different tab or window. Please continue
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
          <p className="text-red-600 font-semibold mb-2">SAT question bank not ready</p>
          <p className="text-sm text-gray-500 mb-4">
            Apply <code className="text-xs">supabase/sat_question_bank.sql</code> and run{" "}
            <code className="text-xs">npm run sat:import</code>, then retry.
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

  return (
    <div>
      {!submitted ? (
        <>
          {satMode === "practice" && (practiceFeedback || revealing) && (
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
                aria-labelledby="sat-practice-feedback-title"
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
                            id="sat-practice-feedback-title"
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
          <QuizBody
            testid="sat"
            stateParam={undefined}
            gradeParam="sat"
            normalizedGrade="sat"
            isSATQuiz={false}
            isGrade9Or10={false}
            isSat={true}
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
            timerDuration={satTimerDuration}
            timerIdentifier={`sat-${satMode}-${section}`}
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
                ? { examLabel: "SAT", modeLabel: submitModeLabel() }
                : null
            }
          />
        </>
      ) : (
        <ResultsScreen
          isGrade9Or10={false}
          isSat={false}
          isGed={true}
          examLabel="SAT"
          gedMode={
            satMode === "practice"
              ? "practice"
              : satMode === "diagnostic"
                ? "diagnostic"
                : "mock"
          }
          {...(satMode === "mock" && sectionOrder.length > 1
            ? {
                gedScores: {
                  math: sectionPctFromBreakdown(topicBreakdown, ["rw1"]),
                  rla: sectionPctFromBreakdown(topicBreakdown, ["rw2"]),
                  science: sectionPctFromBreakdown(topicBreakdown, ["math1"]),
                  social: sectionPctFromBreakdown(topicBreakdown, ["math2"]),
                  overall: String(satScores?.overall ?? "0"),
                },
                gedSectionLabels: {
                  math: "R&W Module 1",
                  rla: "R&W Module 2",
                  science: "Math Module 1",
                  social: "Math Module 2",
                },
                gedCardKeys: ["math", "rla", "science", "social"] as Array<
                  "math" | "rla" | "science" | "social"
                >,
                gedSectionKeys: {
                  math: ["rw1"],
                  rla: ["rw2"],
                  science: ["math1"],
                  social: ["math2"],
                },
              }
            : {
                gedScores: {
                  math: String(satScores?.math ?? "0"),
                  rla: String(satScores?.rw ?? "0"),
                  science: "0",
                  social: "0",
                  overall: String(satScores?.overall ?? "0"),
                },
                gedSectionLabels: {
                  math: "Mathematics",
                  rla: "Reading & Writing",
                },
                gedCardKeys: ["math", "rla"] as Array<
                  "math" | "rla" | "science" | "social"
                >,
                gedSectionKeys: {
                  math: ["math", "math1", "math2"],
                  rla: ["rw", "rw1", "rw2"],
                },
              })}
          gedResultsEyebrow={
            satMode === "practice"
              ? "Practice results"
              : sectionOrder.length > 1
                ? "Full Mock SAT results"
                : "Mock SAT results"
          }
          resultsSubtitle="Here's how you did across each SAT section"
          gedTopicBreakdown={topicBreakdown}
          calculateSectionScore={() => null}
          calculateScore={() => ({
            combined: satScores?.overall || "0.00",
          })}
          totalQuestions={formQuestions.length || 98}
          answeredCount={answeredCount}
          onGoHome={handleGoHome}
          onReview={handleReview}
        />
      )}
    </div>
  );
}
