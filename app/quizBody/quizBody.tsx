"use client";

// ── QuizBody.tsx ─────────────────────────────────────────────
// UPDATED: adds support for a 4th quiz type (GED) alongside the
// existing grade-quiz (math/ela/science) and SAT (reading/math) flows.
// Every existing prop, branch, and behaviour for those two is unchanged —
// GED is handled through new optional props and additive lookups.

import { useState, useEffect, useMemo, useRef } from "react";
import { BookOpen, X } from "lucide-react";
import { buildElaPassageViews } from "@/app/utils/elaPassages";
import { Outfit } from "next/font/google";
import Timer from "@/app/components/Timer/Timer";
import QuizModals from "@/app/modals/quizModals";
import MathHtml from "@/app/components/MathHtml";
import QuestionDiagram, { diagramForQuestion } from "@/app/components/QuestionDiagram";
import PicturePrompt, {
  isPictureQuestion,
  looksLikeMathOption,
  optionImageSrc,
  pictureLabel,
  usesImageOptions,
  usesLargePictureChoices,
  usesVaPictureOptions,
} from "@/app/components/PicturePrompt";
import { ChoiceFace, isPictureChoice } from "@/app/components/KinderArt";
import VisualFigure from "@/app/components/VisualFigure";
import BankFigure from "@/app/components/BankFigure";
import QuestionImage, { questionImage, usePreloadQuestionImages } from "@/app/components/QuestionImage";

const outfit = Outfit({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

interface QuizBodyProps {
  // Meta
  testid: string | undefined;
  stateParam: string | null | undefined;
  gradeParam: string | null | undefined;
  normalizedGrade: string;
  isSATQuiz: boolean;
  isGrade9Or10: boolean;
  includeScience?: boolean;
  isSat: boolean;
  isGed?: boolean; // NEW
  isPsat?: boolean;
  isSsat?: boolean;
  isShsat?: boolean;

  // Section state — GED / PSAT / SAT / SSAT / SHSAT module keys
  quizSection:
    | "math"
    | "ela"
    | "science"
    | "rla"
    | "social"
    | "rw"
    | "rw1"
    | "rw2"
    | "math1"
    | "math2"
    | "quant1"
    | "quant2"
    | "quantitative"
    | "verbal"
    | "reading";
  satSection: "reading" | "math";
  isSatReading: boolean;

  // Questions
  activeQuestions: any[];
  currentQuestionIndex: number;
  setCurrentQuestionIndex: (i: number) => void;
  answers: Record<string, string>;

  // Timer
  timerDuration: number;
  timerIdentifier: string;
  onTimeUp: () => void;
  timerPaused?: boolean;
  onTimerRemainingChange?: (seconds: number) => void;
  timerResumeFromSeconds?: number | null;
  timerResumeToken?: number | null;

  // Live evaluation pause controls (optional)
  livePauseStatus?: "active" | "pause_requested" | "paused" | null;
  onRequestPause?: () => void;
  onCancelPauseRequest?: () => void;

  // Handlers
  onSelect: (question: string, option: string) => void;
  onNext: () => void;
  onPrev: () => void;
  onSubmit: () => void;
  /** GED: skip current question (leave unanswered) and advance */
  onSkip?: () => void;
  /** GED: submit entire assessment early from any question */
  onEarlySubmit?: () => void;

  // Modal props
  unansweredCount: number;
  showConfirmModal: boolean;
  showConfirmElaModal: boolean;
  showConfirmSubmissionModal: boolean;
  showGradeModal: boolean;
  showScienceModal: boolean;
  showSatModal: boolean;
  onCancelConfirm: () => void;
  onConfirmMathSubmit: () => void;
  onCancelElaConfirm: () => void;
  onConfirmElaSubmit: () => void;
  onCancelSubmission: () => void;
  onConfirmFinalSubmit: () => void;
  onSkipEla: () => void;
  onTakeEla: () => void;
  onTakeScience: () => void;
  onContinueMath: () => void;

  // NEW — generic GED transition/unanswered modals, forwarded to QuizModals
  gedTransitionModal?: { fromLabel: string; toLabel: string } | null;
  onGedTransitionContinue?: () => void;
  gedUnansweredModal?: { count: number; toLabel: string; isFinal: boolean } | null;
  onGedUnansweredCancel?: () => void;
  onGedUnansweredConfirm?: () => void;
  /** Early full-assessment submit warning (GED/PSAT/SSAT) */
  gedEarlySubmitModal?: { count: number; examLabel?: string; modeLabel?: string } | null;
  onGedEarlySubmitCancel?: () => void;
  onGedEarlySubmitConfirm?: () => void;
  finalSubmitConfirmModal?: {
    examLabel: string;
    modeLabel: string;
    unanswered: number;
  } | null;
  onFinalSubmitCancel?: () => void;
  onFinalSubmitConfirm?: () => void;
  submittingOverlay?: { examLabel: string; modeLabel: string } | null;
  /** Bank exams: refresh signed figure URLs when an image fails to load. */
  onFigureLoadError?: (question: any) => void;
}

// Brand green — used for all GED sections (incl. Social Studies) and grade quizzes
const BRAND_GREEN = {
  bg: "bg-[#f0fce8]",
  border: "border-[#7FB509]",
  active: "bg-[#7FB509]",
  label: "text-[#5a8508]",
  dot: "bg-[#7FB509]",
} as const;

// Section colour tokens — "rla" and "social" added for GED, everything else unchanged
const SECTION_THEME = {
  math:    BRAND_GREEN,
  ela:     BRAND_GREEN,
  science: BRAND_GREEN,
  reading: { bg: "bg-teal-50",   border: "border-teal-300",  active: "bg-teal-600",  label: "text-teal-700",  dot: "bg-teal-500"  },
  // GED-only keys — same SmartMathz green (no violet)
  rla:     BRAND_GREEN,
  social:  BRAND_GREEN,

  //PSAT SECTIONS
  rw1:   { bg: "bg-emerald-50", border: "border-emerald-300", active: "bg-emerald-600", label: "text-emerald-700", dot: "bg-emerald-500" },
  rw2:   { bg: "bg-emerald-50", border: "border-emerald-300", active: "bg-emerald-600", label: "text-emerald-700", dot: "bg-emerald-500" },
  math1: { bg: "bg-indigo-50",  border: "border-indigo-300",  active: "bg-indigo-600",  label: "text-indigo-700",  dot: "bg-indigo-500"  },
  math2: { bg: "bg-indigo-50",  border: "border-indigo-300",  active: "bg-indigo-600",  label: "text-indigo-700",  dot: "bg-indigo-500"  },
  // SSAT SECTIONS
  quant1: BRAND_GREEN,
  quant2: BRAND_GREEN,
  quantitative: BRAND_GREEN,
  verbal: BRAND_GREEN,
};

const SECTION_NAME_MAP: Record<string, string> = {
  math: "Math", ela: "ELA", science: "Science", rla: "RLA", social: "Social Studies",
  rw: "Reading & Writing",
  rw1: "R&W Module 1", rw2: "R&W Module 2", math1: "Math Module 1", math2: "Math Module 2",
  quant1: "Quantitative 1", quant2: "Quantitative 2", quantitative: "Quantitative",
  reading: "Reading", verbal: "Verbal",
};

function getCurrentTheme(quizSection: string, satSection: string, isSat: boolean, isGed = false, isPsat = false, isSsat = false, isShsat = false) {
  // Entire GED / PSAT / SSAT / SHSAT / Digital SAT assessment stays on brand green
  if (isGed || isPsat || isSsat || isShsat || isSat) return BRAND_GREEN;
  return SECTION_THEME[quizSection as keyof typeof SECTION_THEME] || SECTION_THEME.ela;
}

function quizTitle({
  testid, stateParam, gradeParam,
}: {
  testid: string | undefined;
  stateParam: string | null | undefined;
  gradeParam: string | null | undefined;
}) {
  if (testid === "state-test" && stateParam && gradeParam) {
    return `${stateParam.toUpperCase()} ${gradeParam} Practice Test`;
  }
  if (testid === "quiz-assessment" && gradeParam) {
    return `Quiz Assessment — ${gradeParam.replace(/-/g, " ").toUpperCase()}`;
  }
  if (testid === "uk-quiz-assessment" && gradeParam) {
    return `UK Quiz Assessment — ${gradeParam.replace(/-/g, " ").toUpperCase()}`;
  }
  if (testid === "ged") return "SmartMathz GED Readiness Diagnostic";
  if (testid === "psat") return "SmartMathz PSAT Readiness Diagnostic";
  if (testid === "sat") return "SmartMathz Digital SAT Assessment";
  if (testid === "ssat") return "SmartMathz SSAT Practice Assessment";
  if (testid === "shsat") return "SmartMathz SHSAT Readiness Diagnostic";
  return `${testid} Practice Test`;
}

function SectionListItem({
  label,
  active,
  theme: t,
}: {
  label: string;
  active: boolean;
  theme: (typeof SECTION_THEME)[keyof typeof SECTION_THEME];
}) {
  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm font-semibold
        ${active ? `${t.bg} ${t.label} ring-1 ${t.border}` : "text-neutral-400"}`}
    >
      <span className={`h-2 w-2 rounded-full ${active ? t.dot : "bg-neutral-200"}`} />
      {label}
      {active && (
        <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white ${t.active}`}>
          Active
        </span>
      )}
    </div>
  );
}

export default function QuizBody({
  testid, stateParam, gradeParam, normalizedGrade,
  isSATQuiz, isGrade9Or10, isSat, isPsat = false, isSsat = false, isShsat = false, isGed = false,
  includeScience = true,
  quizSection, satSection, isSatReading,
  activeQuestions, currentQuestionIndex, setCurrentQuestionIndex,
  answers,
  timerDuration, timerIdentifier, onTimeUp,
  timerPaused = false,
  onTimerRemainingChange,
  timerResumeFromSeconds = null,
  timerResumeToken = null,
  livePauseStatus = null,
  onRequestPause,
  onCancelPauseRequest,
  onSelect, onNext, onPrev, onSubmit,
  onSkip, onEarlySubmit,
  unansweredCount,
  showConfirmModal, showConfirmElaModal, showConfirmSubmissionModal,
  showGradeModal, showScienceModal, showSatModal,
  onCancelConfirm, onConfirmMathSubmit,
  onCancelElaConfirm, onConfirmElaSubmit,
  onCancelSubmission, onConfirmFinalSubmit,
  onSkipEla, onTakeEla, onTakeScience, onContinueMath,
  gedTransitionModal, onGedTransitionContinue,
  gedUnansweredModal, onGedUnansweredCancel, onGedUnansweredConfirm,
  gedEarlySubmitModal, onGedEarlySubmitCancel, onGedEarlySubmitConfirm,
  finalSubmitConfirmModal, onFinalSubmitCancel, onFinalSubmitConfirm,
  submittingOverlay,
  onFigureLoadError,
}: QuizBodyProps) {
  const [navOpen, setNavOpen] = useState(false);
  const [passageOpen, setPassageOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(56);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const isUsAssessment = testid === "quiz-assessment" && !isSat;
  const hasQuestion = Boolean(activeQuestions[currentQuestionIndex]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentQuestionIndex]);

  const passageViews = useMemo(
    () => (isUsAssessment && quizSection === "ela" ? buildElaPassageViews(activeQuestions) : []),
    [isUsAssessment, quizSection, activeQuestions]
  );
  const passageView = passageViews[currentQuestionIndex] ?? null;

  usePreloadQuestionImages(
    isUsAssessment
      ? activeQuestions.map((q) => questionImage(q.question)?.src).filter((src): src is string => Boolean(src))
      : []
  );

  useEffect(() => {
    setPassageOpen(false);
  }, [currentQuestionIndex, quizSection]);

  useEffect(() => {
    if (!passageOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPassageOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [passageOpen]);

  useEffect(() => {
    const el = headerRef.current;
    if (!isUsAssessment || !el) return;
    const update = () => setHeaderHeight(el.offsetHeight);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isUsAssessment, hasQuestion]);

  const theme = getCurrentTheme(quizSection, satSection, isSat, isGed, isPsat, isSsat, isShsat);
  // Inline fallback so GED (esp. Social Studies) never sticks on a stale violet class
  const brandActiveStyle =
    theme === BRAND_GREEN ? ({ backgroundColor: "#7FB509" } as const) : undefined;
  const currentQuestion = activeQuestions[currentQuestionIndex];

  const sectionLabel = isSATQuiz
    ? normalizedGrade === "2nd-grade"
      ? `${satSection === "reading" ? "ELA" : "Math"} Section`
      : `${normalizedGrade === "sat" ? "SAT" : "SSAT"} Section: ${satSection === "reading" ? "Reading & Verbal" : "Math"}`
    : `${SECTION_NAME_MAP[quizSection] ?? quizSection} Section`;

  const useIdAnswers = isGed || isPsat || isSsat || isShsat || isSat;
  const usesModuleNav = isGed || isPsat || isSsat || isShsat || isSat;

  const answeredCount = activeQuestions.filter((q) =>
    useIdAnswers && (q.id || q.answerKey)
      ? !!answers[q.id || q.answerKey]
      : !!answers[q.question]
  ).length;

  const isAnswered = (q: any) =>
    !!(answers[useIdAnswers && (q.id || q.answerKey) ? q.id || q.answerKey : q.question]);
  const progressPct = activeQuestions.length
    ? (answeredCount / activeQuestions.length) * 100
    : 0;
  const questionPct = activeQuestions.length
    ? ((currentQuestionIndex + 1) / activeQuestions.length) * 100
    : 0;

  const showSectionBadge = isSATQuiz || isGrade9Or10 || isGed || isPsat || isSsat || isShsat || isSat;
  const title = quizTitle({ testid, stateParam, gradeParam });

  if (!currentQuestion) return null;

  const diagram = diagramForQuestion(currentQuestion);
  const stemImage = isUsAssessment ? questionImage(currentQuestion.question) : null;
  const compact =
    isUsAssessment &&
    !isPictureQuestion(currentQuestion) &&
    currentQuestion.visualKind !== "va" &&
    !currentQuestion.options.some(isPictureChoice);
  const largeChoices = !compact && usesLargePictureChoices(currentQuestion.options);
  // The site navbar is sticky at the top (64px + 1px border).
  const belowHeader = 65 + headerHeight;

  return (
    <div
      className={`${outfit.className} ${isUsAssessment ? "min-h-[calc(100vh-65px)]" : "min-h-screen"}`}
      style={{
        background:
          "linear-gradient(180deg, #f4f6f3 0%, #eef1ec 45%, #f7f8f6 100%)",
      }}
    >
      {/* ── Slim sticky header ─────────────────────────────── */}
      <div ref={headerRef} className={isUsAssessment ? "sticky top-[65px] z-40 shadow-sm" : "contents"}>
      <header
        className={
          isUsAssessment
            ? "border-b border-black/5 bg-white/95 backdrop-blur-md"
            : "sticky top-0 z-40 border-b border-black/5 bg-white/80 backdrop-blur-md"
        }
      >
        <div
          className={`mx-auto flex max-w-[74rem] flex-col px-4 md:flex-row md:items-center md:justify-between md:px-6 ${
            isUsAssessment ? "gap-1.5 py-2 md:gap-3" : "gap-3 py-4"
          }`}
        >
          <div className="min-w-0 text-center md:text-left">
            {!isUsAssessment && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-neutral-400">
                SmartMathz Assessment
              </p>
            )}
            <h1
              className={`truncate font-bold tracking-tight text-neutral-900 capitalize ${
                isUsAssessment ? "text-sm md:text-base" : "text-lg md:text-xl"
              }`}
            >
              {title}
            </h1>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 md:justify-end">
            {showSectionBadge && (
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold text-white ${theme.active}`}
                style={brandActiveStyle}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-white/90" />
                {sectionLabel}
              </span>
            )}
            <span className="rounded-full bg-neutral-100 px-3 py-1.5 text-sm font-medium text-neutral-600">
              {answeredCount} / {activeQuestions.length} answered
            </span>
            {usesModuleNav && onEarlySubmit && (
              <button
                type="button"
                onClick={onEarlySubmit}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-red-50 px-3.5 py-1.5 text-sm font-bold text-red-700 hover:bg-red-100 cursor-pointer transition-colors"
              >
                Submit Assessment
              </button>
            )}
            {onRequestPause && livePauseStatus === "active" && (
              <button
                type="button"
                onClick={onRequestPause}
                className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                Request pause
              </button>
            )}
            {onCancelPauseRequest && livePauseStatus === "pause_requested" && (
              <button
                type="button"
                onClick={onCancelPauseRequest}
                className="inline-flex items-center gap-1.5 rounded-full border border-sky-300 bg-sky-50 px-3 py-1.5 text-sm font-semibold text-sky-800 hover:bg-sky-100 cursor-pointer"
              >
                Cancel pause request
              </button>
            )}
            <Timer
              key={timerIdentifier}
              duration={timerDuration}
              onTimeUp={onTimeUp}
              identifier={timerIdentifier}
              paused={timerPaused}
              onRemainingChange={onTimerRemainingChange}
              resumeFromSeconds={timerResumeFromSeconds}
              resumeToken={timerResumeToken}
            />
          </div>
        </div>
      </header>

      {(livePauseStatus === "pause_requested" || livePauseStatus === "paused") && (
        <div
          className={`${isUsAssessment ? "" : "sticky top-[73px] z-30"} border-b backdrop-blur-sm ${
            livePauseStatus === "paused"
              ? "border-amber-200 bg-amber-50/95"
              : "border-sky-200 bg-sky-50/95"
          }`}
        >
          <div className="mx-auto flex max-w-[74rem] flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between md:px-6">
            <div>
              <p
                className={`text-sm font-bold ${
                  livePauseStatus === "paused" ? "text-amber-900" : "text-sky-900"
                }`}
              >
                {livePauseStatus === "paused"
                  ? "Assessment paused by admin"
                  : "Pause requested — waiting for admin approval"}
              </p>
              <p
                className={`text-xs ${
                  livePauseStatus === "paused" ? "text-amber-800/80" : "text-sky-800/80"
                }`}
              >
                {livePauseStatus === "paused"
                  ? "Your timer is frozen. An admin will resume when you are ready — you will not lose time."
                  : "Your timer is still running until an admin grants the pause. You can keep answering or cancel the request."}
              </p>
            </div>
            {livePauseStatus === "pause_requested" && onCancelPauseRequest && (
              <button
                type="button"
                onClick={onCancelPauseRequest}
                className="self-start rounded-xl border border-sky-300 bg-white px-3 py-1.5 text-xs font-semibold text-sky-900 cursor-pointer"
              >
                Cancel request
              </button>
            )}
          </div>
        </div>
      )}
      </div>

      {/* ── MAIN LAYOUT ────────────────────────────────────── */}
      <main
        className={`mx-auto grid max-w-[74rem] gap-5 px-4 md:px-6 lg:grid-cols-[minmax(0,1fr)_260px] ${
          isUsAssessment ? "py-3 lg:py-4" : "py-6 lg:py-8"
        }`}
      >
        {/* ── LEFT: Question card ──────────────────────────── */}
        <section
          className={`relative min-w-0 rounded-3xl border border-black/[0.04] bg-white ${
            isUsAssessment ? "flex flex-col p-4 md:px-6 md:py-5" : "p-5 md:p-8"
          } ${
            timerPaused ? "pointer-events-none select-none opacity-60" : ""
          }`}
        >
          {timerPaused && (
            <div className="absolute inset-0 z-10 flex items-center justify-center rounded-3xl bg-white/50">
              <div className="rounded-2xl border border-amber-200 bg-white px-5 py-4 text-center shadow-sm">
                <p className="text-sm font-bold text-amber-900">Timer paused</p>
                <p className="mt-1 text-xs text-neutral-500">Waiting for admin to resume</p>
              </div>
            </div>
          )}
          <div className={`flex items-center gap-3 ${isUsAssessment ? "mb-3" : "mb-6"}`}>
            <span
              className={`flex shrink-0 items-center justify-center text-sm font-bold text-white ${
                isUsAssessment ? "h-8 w-8 rounded-xl" : "h-10 w-10 rounded-2xl"
              } ${theme.active}`}
              style={brandActiveStyle}
            >
              {currentQuestionIndex + 1}
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
                Question {currentQuestionIndex + 1} of {activeQuestions.length}
              </p>
              <div className="mt-1 h-1 w-28 overflow-hidden rounded-full bg-neutral-100">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${theme.active}`}
                  style={{ width: `${questionPct}%`, ...(brandActiveStyle ?? {}) }}
                />
              </div>
            </div>
            {passageView && (
              <span className="ml-auto hidden min-w-0 truncate text-xs font-medium text-neutral-500 sm:block">
                {passageView.title}
              </span>
            )}
          </div>

          {diagram && <QuestionDiagram spec={diagram} />}

          {isPictureQuestion(currentQuestion) ? (
            <PicturePrompt
              stimulus={currentQuestion.stimulus}
              prompt={currentQuestion.question}
              grade={currentQuestion.grade || gradeParam || undefined}
              visual={currentQuestion.visual}
              story={currentQuestion.story}
              passage={currentQuestion.passage}
              alt={currentQuestion.alt}
              speech={currentQuestion.speech}
            />
          ) : (
            <>
              {!passageView && (currentQuestion.passage || currentQuestion.story) && (
                <div className="mb-5 w-full rounded-2xl border border-[#d7e4c0] bg-[#f7fbe9] px-4 py-3 text-left text-sm font-medium leading-relaxed text-[#1a2e05] md:text-base">
                  {currentQuestion.resources?.find?.((r: any) => r.title)?.title ? (
                    <p className="mb-2 text-xs font-bold uppercase tracking-widest text-[#5a8508]">
                      {currentQuestion.resources.find((r: any) => r.title)?.title}
                    </p>
                  ) : null}
                  <MathHtml
                    as="div"
                    text={currentQuestion.passage || currentQuestion.story}
                    className="quiz-passage-block"
                  />
                </div>
              )}
              {(currentQuestion.figureUrl || currentQuestion.figureAlt) ? (
                <BankFigure
                  src={currentQuestion.figureUrl}
                  alt={
                    currentQuestion.figureAlt ||
                    `Figure for question ${currentQuestionIndex + 1}`
                  }
                  className="mb-6 w-full max-w-2xl rounded-2xl border border-neutral-100 bg-white"
                  onLoadError={() => onFigureLoadError?.(currentQuestion)}
                />
              ) : null}
              {stemImage ? (
                <QuestionImage
                  key={stemImage.src}
                  src={stemImage.src}
                  alt={stemImage.alt || `Question ${currentQuestionIndex + 1}`}
                />
              ) : typeof currentQuestion.question === "string" &&
              currentQuestion.question.startsWith("https://") ? (
                <img
                  src={currentQuestion.question}
                  alt={`Question ${currentQuestionIndex + 1}`}
                  className="mb-6 w-full max-w-2xl rounded-2xl"
                />
              ) : passageView ? (
                <div className="mb-4 flex flex-col items-start gap-2.5 sm:flex-row sm:justify-between sm:gap-4">
                  <MathHtml
                    as="div"
                    text={passageView.stem}
                    className="katex-question quiz-question-compact min-w-0 flex-1 text-lg font-semibold leading-snug tracking-tight text-neutral-900 md:text-xl lg:text-[22px]"
                  />
                  <button
                    type="button"
                    onClick={() => setPassageOpen((open) => !open)}
                    aria-expanded={passageOpen}
                    aria-controls="ela-passage-panel"
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#7FB509] bg-[#f0fce8] px-3.5 py-1.5 text-sm font-semibold text-[#4d7206] transition-colors hover:bg-[#7FB509] hover:text-white"
                  >
                    <BookOpen className="h-4 w-4" />
                    View Passage
                  </button>
                </div>
              ) : (
                <MathHtml
                  as="div"
                  text={currentQuestion.question}
                  className={`katex-question font-semibold leading-snug tracking-tight text-neutral-900 ${
                    compact ? "quiz-question-compact mb-4 text-lg md:text-xl lg:text-[22px]" : "mb-7 text-xl md:text-2xl"
                  }`}
                />
              )}
            </>
          )}

          <div
            className={`grid ${compact ? "gap-2.5 lg:flex-auto lg:auto-rows-[minmax(min-content,1fr)] lg:gap-3" : "gap-3"} ${
              currentQuestion.optionLayout === "stack"
                ? "grid-cols-1"
                : usesVaPictureOptions(currentQuestion)
                ? currentQuestion.options.length === 4
                  ? "grid-cols-2"
                  : "grid-cols-2 sm:grid-cols-3"
                : usesImageOptions(currentQuestion.options)
                ? "grid-cols-1 sm:grid-cols-2"
                : largeChoices
                ? "grid-cols-2"
                : "grid-cols-1 md:grid-cols-2"
            }`}
          >
            {currentQuestion.options.map((option: string, oi: number) => {
              // GED/PSAT banks key answers by question id; other flows use stem text
              const answerKey =
                useIdAnswers && (currentQuestion.id || currentQuestion.answerKey)
                  ? currentQuestion.id || currentQuestion.answerKey
                  : currentQuestion.question;
              const selected = answers[answerKey] === option;
              const optionVisual = currentQuestion.optionVisuals?.[oi] || null;
              const showOptLabel =
                currentQuestion.optionShowLabels?.[oi] ?? !optionVisual;
              const imageSrc = optionImageSrc(option);
              const largeChoice = usesVaPictureOptions(currentQuestion) || largeChoices;
              return (
                <button
                  key={oi}
                  type="button"
                  onClick={() => onSelect(answerKey, option)}
                  className={`group relative flex gap-3 border text-left transition-all duration-150 cursor-pointer
                    ${compact ? "rounded-xl px-3.5 py-2.5 lg:gap-3.5 lg:rounded-2xl lg:px-4 lg:py-2.5" : "rounded-2xl px-4 py-4 md:px-5 md:py-5"}
                    ${largeChoice || optionVisual || imageSrc ? "min-h-28 flex-col items-center justify-center text-center" : compact ? "items-center" : "items-start"}
                    ${selected
                      ? `${theme.active} border-transparent text-white`
                      : "border-neutral-200 bg-neutral-50 text-neutral-700 hover:border-[#7FB509] hover:bg-[#f0fce8]"
                    }`}
                  style={selected ? brandActiveStyle : undefined}
                >
                  <span
                    className={`${compact ? "lg:h-8 lg:w-8 lg:text-sm" : "mt-0.5"} flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold
                      ${selected ? "bg-white/20 text-white" : "bg-neutral-200 text-neutral-600"}`}
                  >
                    {String.fromCharCode(65 + oi)}
                  </span>
                  {optionVisual ? (
                    <>
                      <VisualFigure visual={optionVisual} compact alt={pictureLabel(option)} />
                      {showOptLabel ? (
                        <span className="mt-1 text-sm font-semibold leading-snug">
                          {pictureLabel(option)}
                        </span>
                      ) : null}
                    </>
                  ) : imageSrc ? (
                    <img
                      src={imageSrc}
                      alt={`Option ${String.fromCharCode(65 + oi)}`}
                      className="w-full max-h-40 object-contain rounded-lg bg-white"
                    />
                  ) : isPictureChoice(option) ? (
                    <ChoiceFace option={option} />
                  ) : largeChoice && !looksLikeMathOption(option) ? (
                    <span className="w-full text-center text-4xl leading-tight md:text-5xl">{pictureLabel(option)}</span>
                  ) : (
                    <MathHtml
                      as="span"
                      text={option}
                      className={`font-medium leading-snug ${
                        compact
                          ? `min-w-0 flex-1 ${looksLikeMathOption(option) ? "text-lg lg:text-xl" : "text-[15px] md:text-base lg:text-[17px]"}`
                          : looksLikeMathOption(option)
                          ? "text-2xl md:text-3xl"
                          : "text-base md:text-[17px]"
                      }`}
                    />
                  )}
                  {selected && (
                    <span
                      className={`${
                        compact && !imageSrc && !optionVisual ? "shrink-0" : "absolute right-3 top-3"
                      } text-[11px] font-semibold uppercase tracking-wide text-white/75`}
                    >
                      Selected
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {isUsAssessment && <div className={compact ? "h-4 shrink-0" : "min-h-4 flex-1"} aria-hidden />}
          <div className={`flex flex-col gap-3 border-t border-neutral-100 ${isUsAssessment ? "pt-3" : "mt-8 pt-5"}`}>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onPrev}
                disabled={currentQuestionIndex === 0}
                className={`rounded-full px-5 py-2.5 text-sm font-semibold transition-all duration-150
                  ${currentQuestionIndex === 0
                    ? "cursor-not-allowed bg-neutral-100 text-neutral-300"
                    : "cursor-pointer bg-[#7FB509] text-white hover:bg-[#6a9a07]"
                  }`}
              >
                ← Previous
              </button>

              {usesModuleNav && onSkip && (
                <button
                  type="button"
                  onClick={onSkip}
                  className="cursor-pointer rounded-full border-2 border-neutral-200 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-600 transition-all duration-150 hover:border-neutral-300 hover:bg-neutral-50"
                >
                  Skip
                </button>
              )}

              {currentQuestionIndex < activeQuestions.length - 1 ? (
                <button
                  type="button"
                  onClick={onNext}
                  className="cursor-pointer rounded-full bg-[#7FB509] px-5 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-[#6a9a07]"
                >
                  Next →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSubmit}
                  className="cursor-pointer rounded-full bg-red-500 px-6 py-2.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-red-600"
                >
                  {usesModuleNav ? "Finish Section" : "Submit Quiz"}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* ── RIGHT: Question navigator ────────────────────── */}
        <aside
          className={`lg:sticky lg:self-start ${isUsAssessment ? "" : "lg:top-24"}`}
          style={isUsAssessment ? { top: belowHeader + 16 } : undefined}
        >
          <button
            type="button"
            onClick={() => setNavOpen((p) => !p)}
            className={`mb-2 flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold text-white lg:hidden ${theme.active}`}
            style={brandActiveStyle}
          >
            <span>Question Navigator</span>
            <span>{navOpen ? "Hide" : "Show"}</span>
          </button>

          <div
            className={`rounded-3xl border border-black/[0.04] bg-white ${isUsAssessment ? "p-4" : "p-5"} ${
              navOpen ? "block" : "hidden lg:block"
            }`}
          >
            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
              Jump to Question
            </p>
            <div className="mb-4 flex flex-wrap gap-3 text-xs text-neutral-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                Current
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#7FB509]" />
                Answered
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-neutral-300 bg-white" />
                Unanswered
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {activeQuestions.map((q, i) => {
                const answered = isAnswered(q);
                const isCurrent = i === currentQuestionIndex;

                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setCurrentQuestionIndex(i);
                      setNavOpen(false);
                    }}
                    title={answered ? `Q${i + 1} — Answered` : `Q${i + 1} — Not answered`}
                    className={`
                      relative aspect-square rounded-xl text-xs font-bold
                      flex items-center justify-center transition-all duration-150 cursor-pointer
                      ${isCurrent
                        ? "z-10 bg-amber-500 text-white ring-2 ring-amber-500 ring-offset-2"
                        : answered
                        ? "bg-[#7FB509] text-white hover:bg-[#6a9a07]"
                        : "border border-neutral-200 bg-neutral-100 text-neutral-500 hover:border-[#7FB509] hover:text-[#7FB509]"
                      }
                    `}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>

            <div className="mt-5">
              <div className="mb-1.5 flex justify-between text-xs font-medium text-neutral-400">
                <span>Progress</span>
                <span>
                  {answeredCount}/{activeQuestions.length}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
                <div
                  className="h-full rounded-full bg-[#7FB509] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {isGrade9Or10 && (
              <div className="mt-5 border-t border-neutral-100 pt-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Sections
                </p>
                <div className="flex flex-col gap-1">
                  {[
                    { key: "math", label: "Math", theme: SECTION_THEME.math },
                    { key: "ela", label: "ELA", theme: SECTION_THEME.ela },
                    ...(includeScience
                      ? [{ key: "science", label: "Science", theme: SECTION_THEME.science }]
                      : []),
                  ].map(({ key, label, theme: t }) => (
                    <SectionListItem
                      key={key}
                      label={label}
                      active={quizSection === key}
                      theme={t}
                    />
                  ))}
                </div>
              </div>
            )}

            {isSat && (
              <div className="mt-5 border-t border-neutral-100 pt-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Modules
                </p>
                <div className="flex flex-col gap-1">
                  {(quizSection === "math" || quizSection === "rw"
                    ? [
                        { key: "rw", label: "Reading & Writing", theme: SECTION_THEME.rw1 },
                        { key: "math", label: "Math", theme: SECTION_THEME.math1 },
                      ]
                    : [
                        { key: "rw1", label: "R&W Module 1", theme: SECTION_THEME.rw1 },
                        { key: "rw2", label: "R&W Module 2", theme: SECTION_THEME.rw2 },
                        { key: "math1", label: "Math Module 1", theme: SECTION_THEME.math1 },
                        { key: "math2", label: "Math Module 2", theme: SECTION_THEME.math2 },
                      ]
                  ).map(({ key, label, theme: t }) => (
                    <SectionListItem
                      key={key}
                      label={label}
                      active={quizSection === key}
                      theme={t}
                    />
                  ))}
                </div>
              </div>
            )}

            {isGed && (
              <div className="mt-5 border-t border-neutral-100 pt-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Sections
                </p>
                <div className="flex flex-col gap-1">
                  {[
                    { key: "math", label: "Math", theme: SECTION_THEME.math },
                    { key: "rla", label: "RLA", theme: SECTION_THEME.rla },
                    { key: "science", label: "Science", theme: SECTION_THEME.science },
                    { key: "social", label: "Social Studies", theme: SECTION_THEME.social },
                  ].map(({ key, label, theme: t }) => (
                    <SectionListItem
                      key={key}
                      label={label}
                      active={quizSection === key}
                      theme={t}
                    />
                  ))}
                </div>
              </div>
            )}

            {isPsat && (
              <div className="mt-5 border-t border-neutral-100 pt-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Modules
                </p>
                <div className="flex flex-col gap-1">
                  {[
                    { key: "rw1", label: "R&W Module 1", theme: SECTION_THEME.rw1 },
                    { key: "rw2", label: "R&W Module 2", theme: SECTION_THEME.rw2 },
                    { key: "math1", label: "Math Module 1", theme: SECTION_THEME.math1 },
                    { key: "math2", label: "Math Module 2", theme: SECTION_THEME.math2 },
                  ].map(({ key, label, theme: t }) => (
                    <SectionListItem
                      key={key}
                      label={label}
                      active={quizSection === key}
                      theme={t}
                    />
                  ))}
                </div>
              </div>
            )}

            {isSsat && (
              <div className="mt-5 border-t border-neutral-100 pt-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Sections
                </p>
                <div className="flex flex-col gap-1">
                  {[
                    { key: "quant1", label: "Quantitative 1", theme: SECTION_THEME.quant1 },
                    { key: "quantitative", label: "Quantitative", theme: SECTION_THEME.quantitative },
                    { key: "reading", label: "Reading", theme: SECTION_THEME.reading },
                    { key: "verbal", label: "Verbal", theme: SECTION_THEME.verbal },
                    { key: "quant2", label: "Quantitative 2", theme: SECTION_THEME.quant2 },
                  ].map(({ key, label, theme: t }) => (
                    <SectionListItem
                      key={key}
                      label={label}
                      active={quizSection === key}
                      theme={t}
                    />
                  ))}
                </div>
              </div>
            )}

            {isShsat && (
              <div className="mt-5 border-t border-neutral-100 pt-4">
                <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">
                  Sections
                </p>
                <div className="flex flex-col gap-1">
                  {[
                    { key: "ela", label: "English Language Arts", theme: SECTION_THEME.ela },
                    { key: "math", label: "Mathematics", theme: SECTION_THEME.math },
                  ].map(({ key, label, theme: t }) => (
                    <SectionListItem
                      key={key}
                      label={label}
                      active={quizSection === key}
                      theme={t}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>

      {passageOpen && passageView && !timerPaused && (
        <div className="fixed inset-x-0 bottom-0 z-30" style={{ top: belowHeader }}>
          <button
            type="button"
            aria-label="Close passage"
            tabIndex={-1}
            onClick={() => setPassageOpen(false)}
            className="absolute inset-0 cursor-default bg-black/20"
          />
          <aside
            id="ela-passage-panel"
            role="dialog"
            aria-label={passageView.title}
            className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-black/10 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-neutral-100 px-5 py-4">
              <div className="min-w-0">
                {!/^passage/i.test(passageView.title) && (
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#5a8508]">Passage</p>
                )}
                <h2 className="mt-0.5 text-base font-bold text-neutral-900">{passageView.title}</h2>
              </div>
              <button
                type="button"
                autoFocus
                onClick={() => setPassageOpen(false)}
                aria-label="Close passage"
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <MathHtml
                as="div"
                text={passageView.body}
                className="quiz-passage-block text-[15px] leading-relaxed text-neutral-800"
              />
            </div>
            <div className="border-t border-neutral-100 px-5 py-3">
              <button
                type="button"
                onClick={() => setPassageOpen(false)}
                className="w-full cursor-pointer rounded-full bg-[#7FB509] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#6a9a07]"
              >
                Back to question
              </button>
            </div>
          </aside>
        </div>
      )}

      <QuizModals
        unansweredCount={unansweredCount}
        showConfirmModal={showConfirmModal}
        showConfirmElaModal={showConfirmElaModal}
        showConfirmSubmissionModal={showConfirmSubmissionModal}
        showGradeModal={showGradeModal}
        showScienceModal={showScienceModal}
        showSatModal={showSatModal}
        onCancelConfirm={onCancelConfirm}
        onConfirmMathSubmit={onConfirmMathSubmit}
        onCancelElaConfirm={onCancelElaConfirm}
        onConfirmElaSubmit={onConfirmElaSubmit}
        onCancelSubmission={onCancelSubmission}
        onConfirmFinalSubmit={onConfirmFinalSubmit}
        onSkipEla={onSkipEla}
        onTakeEla={onTakeEla}
        onTakeScience={onTakeScience}
        onContinueMath={onContinueMath}
        gedTransitionModal={gedTransitionModal}
        onGedTransitionContinue={onGedTransitionContinue}
        gedUnansweredModal={gedUnansweredModal}
        onGedUnansweredCancel={onGedUnansweredCancel}
        onGedUnansweredConfirm={onGedUnansweredConfirm}
        gedEarlySubmitModal={gedEarlySubmitModal}
        onGedEarlySubmitCancel={onGedEarlySubmitCancel}
        onGedEarlySubmitConfirm={onGedEarlySubmitConfirm}
        finalSubmitConfirmModal={finalSubmitConfirmModal}
        onFinalSubmitCancel={onFinalSubmitCancel}
        onFinalSubmitConfirm={onFinalSubmitConfirm}
        submittingOverlay={submittingOverlay}
      />
    </div>
  );
}
