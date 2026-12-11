"use client";

// SmartMathz GED — Phase 2: diagnostic / practice / mock (MCQ-only).

import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase, withTimeout } from "@/lib/supabaseClient";
import toast from "react-hot-toast";

import { type GEDSectionKey, GED_SECTION_LABELS } from "@/app/data/geddata";
import type {
  GedFormQuestion,
  GedGradeScores,
  GedMode,
  GedTopicBreakdown,
} from "@/lib/ged/types";
import { DIAGNOSTIC_TIMER_SECONDS } from "@/lib/ged/types";
import QuizBody from "@/app/quizBody/quizBody";
import ResultsScreen from "@/app/modals/resultScreen";
import { useLiveEvaluation } from "@/app/hooks/useLiveEvaluation";
import { useBankFigureRefresh } from "@/app/hooks/useBankFigureRefresh";
import { pickFigureResource } from "@/app/components/BankFigure";

const SECTION_ORDER: GEDSectionKey[] = ["math", "rla", "science", "social"];

const SESSION_ID =
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);

type SectionDurations = Record<GEDSectionKey, number>;
const EMPTY_DURATIONS: SectionDurations = { math: 0, rla: 0, science: 0, social: 0 };

type GedDraft = {
  attemptId: string | null;
  formId: string | null;
  section: GEDSectionKey;
  current_question_index: number;
  answers: Record<string, string>;
  section_durations: SectionDurations;
  updatedAt: number;
};

function draftKey(userId: string) {
  return `ged-draft-v2:${userId}`;
}

function readGedDraft(userId: string): GedDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GedDraft;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      attemptId: parsed.attemptId ?? null,
      formId: parsed.formId ?? null,
      section: (parsed.section as GEDSectionKey) || "math",
      current_question_index: Number(parsed.current_question_index) || 0,
      answers: parsed.answers && typeof parsed.answers === "object" ? parsed.answers : {},
      section_durations: { ...EMPTY_DURATIONS, ...(parsed.section_durations ?? {}) },
      updatedAt: Number(parsed.updatedAt) || 0,
    };
  } catch {
    return null;
  }
}

function writeGedDraft(
  userId: string,
  draft: Omit<GedDraft, "updatedAt"> & { updatedAt?: number }
) {
  try {
    const payload: GedDraft = { ...draft, updatedAt: draft.updatedAt ?? Date.now() };
    localStorage.setItem(draftKey(userId), JSON.stringify(payload));
  } catch (e) {
    console.error("GED draft write failed:", e);
  }
}

function clearGedDraft(userId: string) {
  try {
    localStorage.removeItem(draftKey(userId));
    localStorage.removeItem(`ged-draft-v1:${userId}`);
  } catch {}
}

function clearGedTimerKeys() {
  const modes: GedMode[] = ["diagnostic", "practice", "mock"];
  for (const sec of SECTION_ORDER) {
    localStorage.removeItem(`quiz-end-time-ged-${sec}`);
    localStorage.removeItem(`quiz-timer-budget-ged-${sec}`);
    localStorage.removeItem(`quiz-timer-paused-ged-${sec}`);
    for (const mode of modes) {
      const id = `ged-${mode}-${sec}`;
      localStorage.removeItem(`quiz-end-time-${id}`);
      localStorage.removeItem(`quiz-timer-budget-${id}`);
      localStorage.removeItem(`quiz-timer-paused-${id}`);
    }
  }
}

export default function GedQuizPage() {
  const router = useRouter();

  const [section, setSection] = useState<GEDSectionKey>("math");
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const [formQuestions, setFormQuestions] = useState<GedFormQuestion[]>([]);
  const [formId, setFormId] = useState<string | null>(null);
  const [gedScores, setGedScores] = useState<GedGradeScores | null>(null);
  const [gedMode, setGedMode] = useState<GedMode>("diagnostic");
  const [sectionOrder, setSectionOrder] = useState<GEDSectionKey[]>(SECTION_ORDER);
  const [timerBySection, setTimerBySection] = useState<Record<string, number>>({
    ...DIAGNOSTIC_TIMER_SECONDS,
  });
  const [topicBreakdown, setTopicBreakdown] = useState<GedTopicBreakdown[]>([]);
  const [practiceFeedback, setPracticeFeedback] = useState<{
    correct: boolean;
    correctAnswer: string;
    explanation: string | null;
  } | null>(null);
  const [revealing, setRevealing] = useState(false);

  const [transitionModal, setTransitionModal] = useState<{
    fromLabel: string;
    toLabel: string;
    next: GEDSectionKey;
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

  const sectionStartRef = useRef<Record<GEDSectionKey, number | null>>({
    math: null, rla: null, science: null, social: null,
  });
  const sectionDurationRef = useRef<SectionDurations>({ ...EMPTY_DURATIONS });

  const sectionRef = useRef(section);
  const indexRef = useRef(currentQuestionIndex);
  const answersRef = useRef(answers);
  sectionRef.current = section;
  indexRef.current = currentQuestionIndex;
  answersRef.current = answers;

  const persistDraft = useCallback(() => {
    const userId = studentInfoRef.current?.id;
    if (!userId || finalizingRef.current) return;
    writeGedDraft(userId, {
      attemptId: attemptIdRef.current,
      formId: formIdRef.current,
      section: sectionRef.current,
      current_question_index: indexRef.current,
      answers: answersRef.current,
      section_durations: sectionDurationRef.current,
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
          toast.error("Please log in to take the GED assessment.");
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
      const mode = (params.get("mode") || "diagnostic") as GedMode;
      const fresh = params.get("fresh") === "1";
      const sectionRaw = params.get("section") || "math";
      const sectionParam = sectionRaw as GEDSectionKey;
      const count = Number(params.get("count") || 20);
      const timed = params.get("timed") !== "0";
      const difficultiesRaw = params.get("difficulties");
      const difficulties = difficultiesRaw
        ? difficultiesRaw.split(",").filter(Boolean)
        : [];

      const startBody: Record<string, unknown> = {
        fresh,
        mode,
      };
      if (mode === "practice") {
        startBody.practice = {
          section: sectionParam,
          count,
          timed,
          difficulties,
          topics: [],
        };
      } else if (mode === "mock") {
        startBody.mock = {
          section: sectionRaw === "all" ? "all" : sectionParam,
        };
      }

      const res = await fetch("/api/ged/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(startBody),
      });

      const payload = await res.json();
      if (!res.ok) {
        console.error("GED start failed:", payload);
        toast.error(payload?.error || "Could not start the GED assessment.");
        if (!cancelled) setRestoring(false);
        return;
      }

      if (cancelled) return;

      // Drop fresh/mode noise from URL so refresh resumes same attempt
      if (fresh || params.has("mode")) {
        router.replace("/quiz/ged", { scroll: false });
      }

      attemptIdRef.current = payload.attemptId;
      formIdRef.current = payload.formId;
      setFormId(payload.formId);
      setFormQuestions(payload.questions || []);
      setGedMode(payload.mode || mode);
      setSectionOrder(
        (payload.sections?.length ? payload.sections : SECTION_ORDER) as GEDSectionKey[]
      );
      if (payload.timerSecondsBySection) {
        setTimerBySection(payload.timerSecondsBySection);
      }

      const draft = readGedDraft(user.id);
      let nextAnswers = (payload.answers || {}) as Record<string, string>;
      let nextSection = (payload.section || "math") as GEDSectionKey;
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
        nextDurations = { ...EMPTY_DURATIONS, ...draft.section_durations };
      }

      setAnswers(nextAnswers);
      setSection(nextSection);
      setCurrentQuestionIndex(nextIndex);
      sectionDurationRef.current = nextDurations;
      answersRef.current = nextAnswers;
      sectionRef.current = nextSection;
      indexRef.current = nextIndex;

      sectionStartRef.current = { math: null, rla: null, science: null, social: null };
      sectionStartRef.current[nextSection] = Date.now();

      // Claim tab ownership on the attempt row
      await supabase
        .from("ged_attempts")
        .update({
          active_session_id: SESSION_ID,
          session_claimed_at: new Date().toISOString(),
          section: nextSection,
          current_question_index: nextIndex,
          answers: nextAnswers,
          section_durations: nextDurations,
          updated_at: new Date().toISOString(),
        })
        .eq("id", payload.attemptId);

      writeGedDraft(user.id, {
        attemptId: payload.attemptId,
        formId: payload.formId,
        section: nextSection,
        current_question_index: nextIndex,
        answers: nextAnswers,
        section_durations: nextDurations,
      });

      if (payload.resumed) {
        toast.success("Resuming your GED assessment — picking up where you left off.");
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

  // QuizBody expects string options for most flows; map GED options for display helpers
  const activeQuestionsForBody = useMemo(
    () =>
      activeQuestions.map((q) => {
        const passage = q.resources.find((r) => r.type === "passage" && r.body);
        const figure = pickFigureResource(q.resources);
        return {
          ...q,
          // Answer key for GED is question id (not stem text)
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
    bank: "ged",
    attemptIdRef,
    setFormQuestions,
    section,
    restoring,
    submitted,
    formQuestionCount: formQuestions.length,
  });

  const handleSelect = async (questionKey: string, option: string) => {
    // questionKey is question id; option may be letter or text depending on QuizBody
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
        writeGedDraft(userId, {
          attemptId: attemptIdRef.current,
          formId: formIdRef.current,
          section: sectionRef.current,
          current_question_index: indexRef.current,
          answers: next,
          section_durations: sectionDurationRef.current,
        });
      }
      return next;
    });

    if (gedMode !== "practice" || clearing || !attemptIdRef.current) {
      setPracticeFeedback(null);
      return;
    }

    setRevealing(true);
    try {
      const result = await withTimeout(supabase.auth.getSession(), 8000);
      const token = result?.data?.session?.access_token;
      if (!token) return;
      const res = await fetch("/api/ged/reveal", {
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
      console.error("GED reveal failed:", e);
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

  /** Leave current question unanswered and move on (all GED modes). */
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
    if (gedMode === "practice") return "Practice";
    if (gedMode === "diagnostic") return "Diagnostic";
    return sectionOrder.length > 1 ? "Full Mock" : "Mock";
  };

  const requestFinalSubmit = (opts?: { skipConfirm?: boolean }) => {
    const unanswered = formQuestions.filter((q) => !answersRef.current[q.id]).length;
    if (opts?.skipConfirm) {
      void finalizeSubmit();
      return;
    }
    setFinalConfirmModal({
      examLabel: "GED",
      modeLabel: submitModeLabel(),
      unanswered,
    });
  };

  /** Submit the whole assessment from any question (with unanswered warning). */
  const handleEarlySubmit = () => {
    setPracticeFeedback(null);
    const unanswered = formQuestions.filter((q) => !answersRef.current[q.id]).length;
    setEarlySubmitModal({
      count: unanswered,
      examLabel: "GED",
      modeLabel: submitModeLabel(),
    });
  };

  const confirmEarlySubmit = () => {
    setEarlySubmitModal(null);
    void finalizeSubmit();
  };

  const recordSectionEnd = (key: GEDSectionKey) => {
    const start = sectionStartRef.current[key];
    if (start) {
      sectionDurationRef.current[key] += Math.round((Date.now() - start) / 1000);
      sectionStartRef.current[key] = null;
    }
  };

  const proceedToSection = (next: GEDSectionKey) => {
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
    recordSectionEnd(section);
    setTransitionModal(null);
    setUnansweredModal(null);
    setEarlySubmitModal(null);
    setFinalConfirmModal(null);

    try {
      await liveEndRef.current?.();
    } catch (e) {
      console.error("GED live session end error:", e);
    }

    const result = await withTimeout(supabase.auth.getSession(), 8000);
    const token = result?.data?.session?.access_token;
    if (!token || !attemptIdRef.current) {
      toast.error("Could not submit — missing session.");
      finalizingRef.current = false;
      setSubmitting(false);
      return;
    }

    const res = await fetch("/api/ged/grade", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        attemptId: attemptIdRef.current,
        answers: answersRef.current,
        sectionDurations: sectionDurationRef.current,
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
      console.error("GED grade failed:", payload);
      toast.error(payload?.error || "Could not grade your assessment.");
      finalizingRef.current = false;
      setSubmitting(false);
      return;
    }

    setGedScores(payload.scores);
    setTopicBreakdown(payload.topicBreakdown || []);
    setSubmitted(true);
    setSubmitting(false);
    const userId = studentInfoRef.current?.id;
    if (userId) clearGedDraft(userId);
    clearGedTimerKeys();
    toast.success("Result saved ✓");
  };

  const nextSectionInOrder = () => {
    const order = sectionOrder.length ? sectionOrder : SECTION_ORDER;
    const nextIndex = order.indexOf(section) + 1;
    return order[nextIndex] as GEDSectionKey | undefined;
  };

  const handleSectionSubmit = () => {
    const unanswered = activeQuestions.filter((q) => !answers[q.id]).length;
    const next = nextSectionInOrder();

    if (unanswered > 0) {
      setUnansweredModal({
        count: unanswered,
        toLabel: next ? GED_SECTION_LABELS[next] : "",
        isFinal: !next,
      });
      return;
    }
    if (next) {
      setTransitionModal({
        fromLabel: GED_SECTION_LABELS[section],
        toLabel: GED_SECTION_LABELS[next],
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
        section: sectionRef.current,
        current_question_index: indexRef.current,
        answers: answersRef.current,
        section_durations: sectionDurationRef.current,
        updated_at: new Date().toISOString(),
      };

      const { data: owner, error } = await supabase
        .from("ged_attempts")
        .select("active_session_id, status")
        .eq("id", attemptIdRef.current)
        .single();

      if (error) {
        console.error("GED ownership check failed:", error);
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
          "This GED assessment is open in another tab. Continue there — your answers are saving from that tab.",
          { id: "ged-tab-conflict", duration: 8000 }
        );
        return;
      }

      const { error: saveErr } = await supabase
        .from("ged_attempts")
        .update({
          ...payload,
          active_session_id: SESSION_ID,
          session_claimed_at: new Date().toISOString(),
        })
        .eq("id", attemptIdRef.current);

      if (saveErr) {
        console.error("GED autosave failed:", saveErr);
        toast.error(
          "Could not save progress to the server. Your answers are kept on this device.",
          { id: "ged-autosave-fail" }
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
  }, [flushAttempt, persistDraft, restoring, submitted]);

  const [timerResumeFrom, setTimerResumeFrom] = useState<number | null>(null);
  const [timerResumeToken, setTimerResumeToken] = useState<number | null>(null);
  const liveEndRef = useRef<(() => Promise<void>) | null>(null);

  const handleGoHome = () => {
    localStorage.removeItem("activeStudent");
    router.push("/");
  };

  const handleReview = () => {
    router.push("/quiz/ged/review");
  };

  const answeredCount = Object.keys(answers).filter((k) =>
    formQuestions.some((q) => q.id === k)
  ).length;

  const sectionBudget = timerBySection[section] ?? DIAGNOSTIC_TIMER_SECONDS[section] ?? 0;
  const gedTimerDuration =
    sectionBudget <= 0
      ? 24 * 60 * 60 // untimed practice: large budget
      : Math.max(30, sectionBudget - (sectionDurationRef.current[section] ?? 0));
  const answeredForLive = Object.keys(answers).filter((k) =>
    activeQuestions.some((q) => q.id === k)
  ).length;

  const sectionLabel = GED_SECTION_LABELS[section] || section;
  const isFullMock = gedMode === "mock" && sectionOrder.length > 1;
  const liveLabel =
    gedMode === "practice"
      ? `GED Practice · ${sectionLabel}`
      : gedMode === "mock"
        ? isFullMock
          ? `GED Full Mock · ${sectionLabel}`
          : `GED Mock · ${sectionLabel}`
        : "GED Readiness Diagnostic";

  const live = useLiveEvaluation({
    enabled: !restoring && !locked && !submitted && formQuestions.length > 0,
    assessmentType: "ged",
    assessmentLabel: liveLabel,
    grade: "ged",
    section,
    testId: `ged-${gedMode}`,
    totalQuestions: activeQuestions.length,
    timerTotalSeconds: gedTimerDuration,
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

  // Answers map for QuizBody: keyed by question id, value = option text for selection UI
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
            This GED assessment is currently open in a different tab or window. Please continue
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
          <p className="text-red-600 font-semibold mb-2">GED question bank not ready</p>
          <p className="text-sm text-gray-500 mb-4">
            Apply <code className="text-xs">supabase/ged_question_bank.sql</code> and run{" "}
            <code className="text-xs">npm run ged:import</code>, then retry.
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
          {gedMode === "practice" && (practiceFeedback || revealing) && (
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
                aria-labelledby="ged-practice-feedback-title"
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
                            id="ged-practice-feedback-title"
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
            testid="ged"
            stateParam={undefined}
            gradeParam="ged"
            normalizedGrade="ged"
            isSATQuiz={false}
            isGrade9Or10={false}
            isSat={false}
            isGed={true}
            quizSection={section}
            satSection="reading"
            isSatReading={false}
            activeQuestions={activeQuestionsForBody}
            currentQuestionIndex={currentQuestionIndex}
            setCurrentQuestionIndex={(i) => {
              setPracticeFeedback(null);
              setCurrentQuestionIndex(i);
            }}
            answers={bodyAnswers}
            timerDuration={gedTimerDuration}
            timerIdentifier={`ged-${gedMode}-${section}`}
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
                ? { examLabel: "GED", modeLabel: submitModeLabel() }
                : null
            }
          />
        </>
      ) : (
        <ResultsScreen
          isGrade9Or10={false}
          isSat={false}
          isGed={true}
          examLabel="GED"
          gedMode={gedMode}
          gedScores={
            gedScores || {
              math: "0.00",
              rla: "0.00",
              science: "0.00",
              social: "0.00",
              overall: "0.00",
            }
          }
          gedTopicBreakdown={topicBreakdown}
          calculateSectionScore={() => null}
          calculateScore={() => ({
            combined: gedScores?.overall || "0.00",
          })}
          totalQuestions={formQuestions.length || 80}
          answeredCount={answeredCount}
          onGoHome={handleGoHome}
          onReview={handleReview}
        />
      )}
    </div>
  );
}
