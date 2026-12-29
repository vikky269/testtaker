
"use client";

import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { useParams } from "next/navigation";

import quizData from "@/app/data/quizdata";
import standardsData from "@/app/data/statetestdata";
import { useQuiz } from "@/app/context/QuizContext";

import { calculateScore, calculateSectionScore } from "@/app/utils/ScoreUtils";
import { useQuizTimer } from "@/app/hooks/useQuizTimer";
import { useLiveEvaluation } from "@/app/hooks/useLiveEvaluation";
import QuizBody from "@/app/quizBody/quizBody";
import ResultsScreen from "@/app/modals/resultScreen";
import { downloadReport } from "@/app/utils/downloadReport";
import { getFormattedTimeData } from "@/app/utils/reviewUtils";
import { supabase, withTimeout } from "@/lib/supabaseClient";
import toast from "react-hot-toast";
import { buildUkTimingPayload, type QuestionTimings } from "@/app/utils/ukTiming";
import {
  generateGradeAssessment,
  generateUkGradeAssessment,
  hasUkBanksReady,
  isEarlyPictureGrade,
  questionsForSection,
  saveGeneratedAssessment,
  loadGeneratedAssessment,
  clearGeneratedAssessment,
} from "@/app/utils/gradeAssessmentGenerator";

type QuizSection = "math" | "ela" | "science";
type SatSection  = "reading" | "math";

export default function Quiz() {
  const pathname     = usePathname();
  const searchParams = useSearchParams();
  const router       = useRouter();
   const params = useParams();
   const testId = params.testId as string;

  const testid          = pathname.split("/").pop();
  const stateParam      = searchParams.get("state")?.toLowerCase();
  const gradeParam      = searchParams.get("grade");
  const normalizedGrade = gradeParam?.toLowerCase().replace(/\s+/g, "") ?? "";
  const isSATQuiz       = ["sat", "ssat"].includes(normalizedGrade) && testid !== "state-test";
  const { answers, setAnswers } = useQuiz();

  const [quizQuestions, setQuizQuestions]               = useState<any[]>([]);
  const [submitted, setSubmitted]                       = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [quizSection, setQuizSection]                   = useState<QuizSection>("math");
  const [satSection, setSatSection]                     = useState<SatSection>("reading");
  const [isSatReading, setIsSatReading]                 = useState(true);

  // SAT section scores
  const [satReadingScore, setSatReadingScore] = useState<number | null>(null);
  const [satMathScore, setSatMathScore]       = useState<number | null>(null);

  const [showConfirmModal, setShowConfirmModal]                     = useState(false);
  const [showConfirmElaModal, setShowConfirmElaModal]               = useState(false);
  const [showConfirmSubmissionModal, setShowConfirmSubmissionModal] = useState(false);
  const [showGradeModal, setShowGradeModal]                         = useState(false);
  const [showScienceModal, setShowScienceModal]                     = useState(false);
  const [showSatModal, setShowSatModal]                             = useState(false);
  const [unansweredCount, setUnansweredCount]                       = useState(0);
  const [isGenerating, setIsGenerating]                             = useState(false);
  const [generateStatus, setGenerateStatus]                         = useState("");
  const [ukComingSoon, setUkComingSoon]                             = useState(false);

  const [timerResumeFrom, setTimerResumeFrom] = useState<number | null>(null);
  const [timerResumeToken, setTimerResumeToken] = useState<number | null>(null);
  const questionRef = useRef<HTMLDivElement | null>(null);
  const hasSavedRef = useRef(false);
  const liveEndRef = useRef<(() => Promise<void>) | null>(null);
  // UK-only: accumulate seconds spent on each question stem
  const questionTimingsRef = useRef<QuestionTimings>({});
  const questionEnteredAtRef = useRef<number | null>(null);
  const currentQuestionKeyRef = useRef<string | null>(null);

  const isSat = ["sat", "ssat"].includes(normalizedGrade);
  const isEarlyPicture = isEarlyPictureGrade(gradeParam);
  const isUkAssessment = testid === "uk-quiz-assessment";
  const isUsAssessment = testid === "quiz-assessment";
  const isGrade9Or10 = isUkAssessment || [
    "9th-grade","10th-grade","8th-grade","7th-grade","6th-grade",
    "5th-grade","4th-grade","3rd-grade","11th-grade","12th-grade",
    "2nd-grade","1st-grade","pre-k","kindergarten",
  ].includes(normalizedGrade);

  const mathSectionQuestions    = isGrade9Or10 ? questionsForSection(quizQuestions, "math") : [];
  const elaSectionQuestions     = isGrade9Or10 ? questionsForSection(quizQuestions, "ela") : [];
  const scienceSectionQuestions = isGrade9Or10 ? questionsForSection(quizQuestions, "science") : [];
  const readingQuestions        = isSat        ? quizQuestions.slice(0, 10)  : [];
  const satMathQuestions        = isSat        ? quizQuestions.slice(10)     : [];

  const activeQuestions = isSat
    ? (satSection === "reading" ? readingQuestions : satMathQuestions)
    : isGrade9Or10
    ? (quizSection === "math"  ? mathSectionQuestions
       : quizSection === "ela" ? elaSectionQuestions
       : scienceSectionQuestions)
    : quizQuestions;

  const {
    timeState, getDurations,
    setMathStartTime, setMathEndTime,
    setElaStartTime,  setElaEndTime,
    setScienceStartTime, setScienceEndTime, setTotalTestEndTime,
  } = useQuizTimer({ testid, gradeParam, isGrade9Or10, isSat, quizSection, submitted });

  const {
    mathStartTime, mathEndTime,
    elaStartTime,  elaEndTime,
    scienceStartTime, scienceEndTime,
    totalTestStartTime, totalTestEndTime,
  } = timeState;

  useEffect(() => {
    if (questionRef.current)
      questionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [currentQuestionIndex]);

  // ── Restore state from localStorage on mount ──────────────────────────────
  useEffect(() => {
    const saved = localStorage.getItem("quizState");
    if (saved) {
      const p = JSON.parse(saved);
      if (p.testid === testid && p.gradeParam === gradeParam) {
        setAnswers(p.answers || {});
        setCurrentQuestionIndex(p.currentQuestionIndex || 0);
        setSubmitted(p.submitted || false);
        setSatSection(p.satSection || "reading");
        setQuizSection(p.quizSection || "math");
        setIsSatReading(p.isSatReading ?? true); // restore SAT section on refresh
        if (p.questionTimings && typeof p.questionTimings === "object") {
          questionTimingsRef.current = p.questionTimings as QuestionTimings;
        }
      }
    }
  }, [testid, gradeParam, setAnswers]);

// Snapshot of the logged-in student, captured ONCE at quiz start.
  // Written to localStorage so the review page can read it without
  // ever needing a live auth call.
  const studentInfoRef = useRef<{
    id: string; fullName: string; email: string; gender: string;
  } | null>(null);

  useEffect(() => {
    const captureStudent = async () => {
      const result = await withTimeout(supabase.auth.getSession());
      const user = result?.data?.session?.user;
      if (!user) return;
      const { data: profile } = await supabase
        .from("student_profile").select("full_name, gender").eq("id", user.id).maybeSingle();
      studentInfoRef.current = {
        id:       user.id,
        fullName: profile?.full_name || user.email || "Student",
        email:    user.email ?? "",
        gender:   profile?.gender || "N/A",
      };
      localStorage.setItem("activeStudent", JSON.stringify(studentInfoRef.current));
    };
    captureStudent();
  }, []);


  // ── Load quiz questions (grade assessment = pool from question banks) ─────
  useEffect(() => {
    let cancelled = false;
    const runId = Symbol('assessment-load');
    const saved  = localStorage.getItem("quizState");
    let parsed: any = {};
    try { parsed = saved ? JSON.parse(saved) : {}; } catch { parsed = {}; }

    const sameAttempt =
      parsed.testid === testid &&
      parsed.gradeParam === gradeParam &&
      !parsed.submitted;

    const load = async () => {
      if (testid === "state-test" && stateParam && gradeParam) {
        setQuizQuestions(
          standardsData[`${stateParam}-${gradeParam.toLowerCase().replace(/\s+/g, "")}`] || []
        );
        setIsGenerating(false);
      } else if ((isUsAssessment || isUkAssessment) && gradeParam) {
        if (isUkAssessment && !hasUkBanksReady(gradeParam)) {
          if (!cancelled) {
            setUkComingSoon(true);
            setQuizQuestions([]);
            setIsGenerating(false);
            setGenerateStatus("");
          }
          return;
        }

        // Resume mid-attempt with the same drawn set (refresh during a test)
        if (sameAttempt) {
          const existing = loadGeneratedAssessment(gradeParam);
          const earlyCountOk =
            isUkAssessment || !isEarlyPictureGrade(gradeParam) || existing?.questions?.length === 20;
          if (existing?.questions?.length && earlyCountOk) {
            if (!cancelled) {
              setUkComingSoon(false);
              setQuizQuestions(existing.questions);
              setIsGenerating(false);
              setGenerateStatus("");
            }
            return;
          }
        }

        // Fresh attempt — pool & shuffle from the question banks
        if (!cancelled) {
          setUkComingSoon(false);
          setIsGenerating(true);
          setGenerateStatus("Pooling questions from the question bank...");
        }

        try {
          const generated = isUkAssessment
            ? await generateUkGradeAssessment(gradeParam, {
                delayMs: 350,
                onProgress: (msg) => {
                  if (!cancelled) setGenerateStatus(msg);
                },
              })
            : await generateGradeAssessment(gradeParam, {
                delayMs: 350,
                onProgress: (msg) => {
                  if (!cancelled) setGenerateStatus(msg);
                },
              });
          // Ignore stale results from a cancelled Strict-Mode / re-run effect
          if (cancelled) return;
          saveGeneratedAssessment(generated);
          setQuizQuestions(generated.questions);
          setAnswers({});
          localStorage.removeItem("quiz-end-time");
          localStorage.removeItem(`quiz-end-time-grade-${normalizedGrade}-math`);
          localStorage.removeItem(`quiz-end-time-grade-${normalizedGrade}-ela`);
          localStorage.removeItem(`quiz-end-time-grade-${normalizedGrade}-science`);
          localStorage.removeItem("elaSkipped");
        } catch (err) {
          console.error("Failed to generate assessment:", err);
          const msg = String(err);
          if (isUkAssessment && (msg.includes("UK_BANKS_UNAVAILABLE") || msg.includes("UK_BANKS_INCOMPLETE"))) {
            if (!cancelled) setUkComingSoon(true);
          } else {
            toast.error("Could not generate questions. Please try again.");
          }
          if (!cancelled) setQuizQuestions([]);
        } finally {
          // Always clear the spinner for this run's UI state when still mounted
          if (!cancelled) {
            setIsGenerating(false);
            setGenerateStatus("");
          }
        }
        return;
      } else {
        setQuizQuestions(quizData[testid as string] || []);
        setIsGenerating(false);
      }

      if (!parsed.answers || parsed.submitted) {
        setAnswers({});
        localStorage.removeItem("quiz-end-time");
      }
    };

    load();
    return () => { cancelled = true; void runId; };
  }, [testid, stateParam, gradeParam, setAnswers]);

  // ── Persist state to localStorage on every change ────────────────────────
  useEffect(() => {
    // Don't write a half-baked quizState while banks are still loading —
    // that made Strict Mode remounts think a prior attempt existed and
    // left the generating spinner stuck.
    if (isGenerating) return;
    if (!quizQuestions.length && (isUsAssessment || isUkAssessment)) return;
    localStorage.setItem("quizState", JSON.stringify({
      testid, gradeParam, answers, currentQuestionIndex,
      submitted, satSection, quizSection,
      isSatReading, // persist so refresh mid-SAT-math restores correctly
      ...(isUkAssessment ? { questionTimings: questionTimingsRef.current } : {}),
    }));
  }, [testid, gradeParam, answers, currentQuestionIndex, submitted, satSection, quizSection, isSatReading, isGenerating, quizQuestions.length, isUkAssessment]);

  const flushUkQuestionTime = () => {
    if (!isUkAssessment) return;
    const key = currentQuestionKeyRef.current;
    const entered = questionEnteredAtRef.current;
    if (!key || entered == null) return;
    const elapsed = Math.max(0, Math.round((Date.now() - entered) / 1000));
    if (elapsed > 0) {
      questionTimingsRef.current[key] = (questionTimingsRef.current[key] || 0) + elapsed;
    }
    questionEnteredAtRef.current = Date.now();
  };

  // UK: start/accumulate dwell time whenever the active question changes
  useEffect(() => {
    if (!isUkAssessment || submitted || !activeQuestions.length) return;
    const q = activeQuestions[currentQuestionIndex];
    const nextKey = q?.question ?? null;

    // Close out previous question before switching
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
    }

    currentQuestionKeyRef.current = nextKey;
    questionEnteredAtRef.current = nextKey ? Date.now() : null;
  }, [
    isUkAssessment,
    submitted,
    currentQuestionIndex,
    quizSection,
    activeQuestions.length,
    activeQuestions[currentQuestionIndex]?.question,
  ]);

  // ── Answer selection ──────────────────────────────────────────────────────
  const handleSelect = (question: string, option: string) => {
    if (answers[question] === option) { const u = { ...answers }; delete u[question]; setAnswers(u); }
    else setAnswers({ ...answers, [question]: option });
  };

  const handleNext = () => {
    if (currentQuestionIndex < activeQuestions.length - 1) {
      flushUkQuestionTime();
      setCurrentQuestionIndex((p) => p + 1);
    }
  };
  const handlePrev = () => {
    if (currentQuestionIndex > 0) {
      flushUkQuestionTime();
      setCurrentQuestionIndex((p) => p - 1);
    }
  };

  // ── Submit logic ──────────────────────────────────────────────────────────
  const handleSubmit = () => {
    const now = Date.now();
    if (isGrade9Or10) {
      if (quizSection === "math" && !mathEndTime) setMathEndTime(now);
      else if (quizSection === "ela" && !elaEndTime) setElaEndTime(now);
    } else if (isSat) {
      if (satSection === "reading" && !elaEndTime) setElaEndTime(now);
      else if (satSection === "math" && !mathEndTime) setMathEndTime(now);
    }
    const unanswered = activeQuestions.filter((q) => !answers[q.question]);
    if (isGrade9Or10 && quizSection === "math") {
      if (unanswered.length > 0) { setUnansweredCount(unanswered.length); setShowConfirmModal(true); return; }
      setShowGradeModal(true); return;
    }
    if (isGrade9Or10 && quizSection === "ela") {
      if (isEarlyPicture) {
        if (unanswered.length > 0) { setUnansweredCount(unanswered.length); setShowConfirmSubmissionModal(true); return; }
        finalizeSubmit(); return;
      }
      if (unanswered.length > 0) { setUnansweredCount(unanswered.length); setShowConfirmElaModal(true); return; }
      setShowScienceModal(true); return;
    }
    if (isGrade9Or10 && quizSection === "science") {
      if (unanswered.length > 0) { setUnansweredCount(unanswered.length); setShowConfirmSubmissionModal(true); return; }
      finalizeSubmit(); return;
    }
    if (isSat && satSection === "reading") {
      if (unanswered.length > 0) { setUnansweredCount(unanswered.length); setShowConfirmModal(true); return; }
      setShowSatModal(true); return;
    }
    if (isSat && satSection === "math") {
      if (unanswered.length > 0) { setUnansweredCount(unanswered.length); setShowConfirmSubmissionModal(true); return; }
      finalizeSubmit(); return;
    }
    finalizeSubmit();
  };

  const handleSubmitAfterConfirm2 = () => {
    setShowConfirmModal(false);
    if (isGrade9Or10 && quizSection === "math") { setShowGradeModal(true); return; }
    if (isSat && satSection === "reading") { setShowSatModal(true); return; }
    finalizeSubmit();
  };
  const handleSubmitAfterConfirm3 = () => {
    setShowConfirmElaModal(false);
    if (isGrade9Or10 && quizSection === "ela") { setShowScienceModal(true); return; }
    finalizeSubmit();
  };

  const handleTakeEla = () => {
    const now = Date.now();
    flushUkQuestionTime();
    if (!mathEndTime) setMathEndTime(now);
    setShowGradeModal(false); setShowConfirmModal(false);
    setQuizSection("ela"); setCurrentQuestionIndex(0);
    setElaStartTime(Date.now());
  };
  const handleSkipEla = () => {
    const now = Date.now();
    if (!mathEndTime) setMathEndTime(now);
    setShowGradeModal(false); setTotalTestEndTime(now);
    localStorage.setItem("elaSkipped", "true"); finalizeSubmit();
  };
  const handleTakeScience = () => {
    flushUkQuestionTime();
    if (quizSection === "ela" && !elaEndTime) setElaEndTime(Date.now());
    setShowScienceModal(false); setQuizSection("science"); setCurrentQuestionIndex(0);
    setScienceStartTime(Date.now());
  };
  const handleContinueMath = () => {
    const now = Date.now();
    if (!elaEndTime && isSat) setElaEndTime(now);
    setShowSatModal(false); setIsSatReading(false); setSatSection("math"); setCurrentQuestionIndex(0);
    setMathStartTime(now);
  };

  const handletimeupSubmit = () => {
    const now = Date.now();
    if (isGrade9Or10) {
      if (quizSection === "math") {
        setMathEndTime(now);
        setShowGradeModal(true);
      } else if (quizSection === "ela") {
        setElaEndTime(now);
        // Early picture grades have no Science section
        if (isEarlyPicture) {
          setTotalTestEndTime(now);
          finalizeSubmit();
        } else {
          setShowScienceModal(true);
        }
      } else {
        setScienceEndTime(now);
        setTotalTestEndTime(now);
        finalizeSubmit();
      }
    } else if (isSat) {
      if (satSection === "reading") { setElaEndTime(now); setShowSatModal(true); }
      else { setMathEndTime(now); setTotalTestEndTime(now); finalizeSubmit(); }
    } else { setTotalTestEndTime(now); finalizeSubmit(); }
  };


// ── Save results to leaderboard (runs once, at final submission) ──────────
  const saveToLeaderboard = async (durations: any) => {
    if (hasSavedRef.current) return;
    hasSavedRef.current = true;

    // Fetch the logged-in student's profile at submit time
    // const { data: { session } } = await supabase.auth.getSession();
    // const user = session?.user;
    // if (!user) return; // guests aren't saved — same behaviour as before

    // const { data: profile } = await supabase
    //   .from("student_profile").select("full_name, gender").eq("id", user.id).single();

    // const fullName = profile?.full_name || user.email || "Student";
    // const gender   = profile?.gender || "N/A";




    // Prefer the snapshot from quiz start; fall back to live auth (with timeout)
    let student = studentInfoRef.current;
    if (!student) {
      const saved = localStorage.getItem("activeStudent");
      if (saved) { try { student = JSON.parse(saved); } catch {} }
    }
    if (!student) {
      const result = await withTimeout(supabase.auth.getSession());
      const user = result?.data?.session?.user;
      if (user) {
        const { data: profile } = await supabase
          .from("student_profile").select("full_name, gender").eq("id", user.id).maybeSingle();
        student = {
          id:       user.id,
          fullName: profile?.full_name || user.email || "Student",
          email:    user.email ?? "",
          gender:   profile?.gender || "N/A",
        };
      }
    }
    if (!student) {
      toast.error("You're not logged in — this result will NOT be saved!", { duration: 8000 });
      hasSavedRef.current = false;
      return;
    }

    const fullName = student.fullName;
    const gender   = student.gender;

    // Section scores
    const mathScore    = calculateSectionScore("math",    quizQuestions, answers);
    const elaScore     = calculateSectionScore("ela",     quizQuestions, answers);
    const scienceScore = calculateSectionScore("science", quizQuestions, answers);

    // SAT: reading maps to the "ela" slot, math to "math"
    const satReading = isSat ? Number(calculateSectionScore("ela",  quizQuestions, answers) ?? 0) : null;
    const satMath    = isSat ? Number(calculateSectionScore("math", quizQuestions, answers) ?? 0) : null;

    // Overall score — mirror the review page: if ELA was skipped (grade flow),
    // score only the math questions the student actually attempted
    const elaSkipped = localStorage.getItem("elaSkipped") === "true";
    const scoredQs   = isGrade9Or10 && elaSkipped ? quizQuestions.slice(0, 10) : quizQuestions;
    const correct    = scoredQs.filter(
      (q) => answers[q.question] === (q.correctAnswer || q.answer)
    ).length;
    const overall = scoredQs.length > 0 ? (correct / scoredQs.length) * 100 : 0;

    // const { error } = await supabase.from("leaderboard").insert([{
    //   full_name:        fullName,
    //   email:            student.email ?? "",
    //   grade:            normalizedGrade,
    //   math_score:       isSat ? (satMath    ?? 0) : (mathScore    != null ? Number(mathScore)    : 0),
    //   ela_score:        isSat ? (satReading ?? 0) : (elaScore     != null ? Number(elaScore)     : 0),
    //   science_score:    isSat ? 0                 : (scienceScore != null ? Number(scienceScore) : 0),
    //   overall_score:    parseFloat(overall.toFixed(2)),
    //   total_time:       durations?.totalDuration ?? 0,
    //   math_duration:    durations?.mathDuration    ?? null,
    //   ela_duration:     durations?.elaDuration     ?? null,
    //   science_duration: durations?.scienceDuration ?? null,
    //   test_type:        testid,
    //   gender,
    //   created_at:       new Date().toISOString(),
    // }]);

    // Build the payload once — used for BOTH the leaderboard and the test sheet
    const payload = {
      full_name:        fullName,
      email:            student.email ?? "",
      grade:            normalizedGrade,
      math_score:       isSat ? (satMath    ?? 0) : (mathScore    != null ? Number(mathScore)    : 0),
      ela_score:        isSat ? (satReading ?? 0) : (elaScore     != null ? Number(elaScore)     : 0),
      science_score:    isSat ? 0                 : (scienceScore != null ? Number(scienceScore) : 0),
      overall_score:    parseFloat(overall.toFixed(2)),
      total_time:       durations?.totalDuration ?? 0,
      math_duration:    durations?.mathDuration    ?? null,
      ela_duration:     durations?.elaDuration     ?? null,
      science_duration: durations?.scienceDuration ?? null,
      test_type:        testid,
      gender,
      created_at:       new Date().toISOString(),
    };

    const { error } = await supabase.from("leaderboard").insert([payload]);

    if (error) {
      console.error("Leaderboard save error:", error);
      hasSavedRef.current = false; // allow retry if it failed
    } else {
      toast.success("Result saved ✓");

      // ── Persist the full test sheet (questions + answers) for "My Tests" ──
      const { error: subError } = await supabase.from("test_submissions").insert([{
        user_id:       student.id,
        full_name:     fullName,
        email:         student.email ?? "",
        grade:         normalizedGrade,
        test_type:     testid,
        questions:     quizQuestions,   // the exact randomized set this student saw
        answers:       answers,         // their chosen options, keyed by question text
        math_score:    payload.math_score,
        ela_score:     payload.ela_score,
        science_score: payload.science_score,
        overall_score: payload.overall_score,
        durations,
      }]);
      if (subError) console.error("Test sheet save error:", subError);
    }
    };

    // if (error) {
    //   console.error("Leaderboard save error:", error);
    //   hasSavedRef.current = false; // allow retry if it failed
    // }
    
  
 // ── Finalize and compute all scores ──────────────────────────────────────
  const finalizeSubmit = () => {
    const now = Date.now();
    flushUkQuestionTime();
    if (!mathEndTime && mathStartTime)           setMathEndTime(now);
    if (!elaEndTime && elaStartTime)             setElaEndTime(now);
    if (scienceStartTime && !scienceEndTime)     setScienceEndTime(now);
    if (!totalTestEndTime && totalTestStartTime) setTotalTestEndTime(now);
    setTimeout(() => {
      const durations = getDurations();
      if (isUkAssessment) {
        const ukTiming = buildUkTimingPayload(quizQuestions, questionTimingsRef.current);
        Object.assign(durations, ukTiming);
        localStorage.setItem("ukQuestionTimings", JSON.stringify(ukTiming));
      }
      localStorage.setItem("quizDurations", JSON.stringify(durations));
      localStorage.setItem("testDurations", JSON.stringify(durations));
      saveToLeaderboard(durations)

      // ── SAT: compute and persist section scores ───────────────────────
      if (isSat) {
        // Q 0–9 = Reading & Writing (mapped to "ela" slot in calculateSectionScore)
        // Q 10–19 = Math (mapped to "math" slot)
        const rScore = calculateSectionScore("ela",  quizQuestions, answers);
        const mScore = calculateSectionScore("math", quizQuestions, answers);
        const rNum   = rScore != null ? Number(rScore) : 0;
        const mNum   = mScore != null ? Number(mScore) : 0;
        setSatReadingScore(rNum);
        setSatMathScore(mNum);
        localStorage.setItem("satReadingScore", rNum.toString());
        localStorage.setItem("satMathScore",    mNum.toString());
        // Raw correct count out of 20 — used for readiness band
        const totalCorrect = quizQuestions.filter(
          (q) => answers[q.question] === (q.correctAnswer || q.answer)
        ).length;
        localStorage.setItem("satCorrectCount", totalCorrect.toString());
      }
      // ─────────────────────────────────────────────────────────────────

      setSubmitted(true);
      void liveEndRef.current?.();
      localStorage.removeItem("quizState");
      localStorage.removeItem("quiz-end-time");
      localStorage.removeItem("quiz-end-time-sat-reading");
      localStorage.removeItem("quiz-end-time-sat-math");
      // Clear per-section grade/UK timer keys so the next attempt starts fresh
      const gradeKeys = ["math", "ela", "science"].flatMap((sec) => [
        `quiz-end-time-grade-${normalizedGrade}-${sec}`,
        `quiz-timer-budget-grade-${normalizedGrade}-${sec}`,
        `quiz-timer-paused-grade-${normalizedGrade}-${sec}`,
      ]);
      gradeKeys.forEach((k) => localStorage.removeItem(k));
    }, 100);
  };





  const handleGoHome = () => {
    localStorage.removeItem("quizState"); localStorage.removeItem("quiz-end-time");
    clearGeneratedAssessment();
    setAnswers({}); setCurrentQuestionIndex(0); setSubmitted(false); router.push("/");
  };

  // Same evaluation report the review page downloads.
  const handleDownloadReport = () => {
    let student = studentInfoRef.current;
    if (!student) {
      try { student = JSON.parse(localStorage.getItem("activeStudent") || "null"); } catch { student = null; }
    }
    let dur: any = {};
    try { dur = JSON.parse(localStorage.getItem("testDurations") || "{}"); } catch { dur = {}; }

    const toNum = (v: string | null) => (v != null ? parseFloat(v) : null);
    const mathScore    = toNum(calculateSectionScore("math",    quizQuestions, answers));
    const elaScore     = toNum(calculateSectionScore("ela",     quizQuestions, answers));
    const scienceScore = toNum(calculateSectionScore("science", quizQuestions, answers));

    const mathQs = quizQuestions.slice(0, 10);
    const scoredQs = elaScore !== null
      ? (elaScore === 0 ? mathQs : quizQuestions)
      : (quizQuestions.slice(10).some((q) => answers[q.question]?.trim()) ? quizQuestions : mathQs);
    const correctAnswersCount = scoredQs.filter(
      (q) => answers[q.question] === (q.correctAnswer || q.answer)
    ).length;

    const secs = (v: unknown) => (v ? parseInt(String(v)) : undefined);
    const durations = {
      mathDuration: secs(dur.mathDuration),
      elaDuration: secs(dur.elaDuration),
      scienceDuration: secs(dur.scienceDuration),
      totalDuration: secs(dur.totalDuration),
    };

    downloadReport({
      userName: student?.fullName || "Student",
      userEmail: student?.email || "",
      gradeParam: gradeParam?.toLowerCase().replace(/\s+/g, ""),
      testId: testid ?? "",
      score: ((correctAnswersCount / scoredQs.length) * 100).toFixed(2),
      correctAnswersCount,
      totalQuestions: scoredQs.length,
      mathScore, elaScore, scienceScore,
      elaSkipped: localStorage.getItem("elaSkipped") === "true",
      isGrade9Or10,
      isSat: false,
      ...durations,
      times: getFormattedTimeData(new URLSearchParams(), durations),
    });
  };

  // ── Build review URL with all section scores ──────────────────────────────
  const handleReview = () => {
    const url = new URLSearchParams();
    if (testid === "state-test" && stateParam && gradeParam) { url.append("state", stateParam); url.append("grade", gradeParam); }
    else if ((isUsAssessment || isUkAssessment) && gradeParam) url.append("grade", gradeParam);

    const mathScore    = calculateSectionScore("math",    quizQuestions, answers);
    const elaScore     = calculateSectionScore("ela",     quizQuestions, answers);
    const scienceScore = calculateSectionScore("science", quizQuestions, answers);

    // Read durations from localStorage (avoids stale React state)
    const savedDurations = localStorage.getItem("testDurations");
    const dur = savedDurations ? JSON.parse(savedDurations) : {};

    if (dur.mathDuration)    url.append("mathTime",    dur.mathDuration.toString());
    if (dur.elaDuration)     url.append("elaTime",     dur.elaDuration.toString());
    if (dur.scienceDuration) url.append("scienceTime", dur.scienceDuration.toString());
    if (dur.totalDuration)   url.append("totalTime",   dur.totalDuration.toString());

    // Grade 1–10 section scores
    if (isGrade9Or10) {
      if (mathScore    != null) url.append("mathScore",    mathScore.toString());
      if (elaScore     != null) url.append("elaScore",     elaScore.toString());
      if (scienceScore != null) url.append("scienceScore", scienceScore.toString());
    }
    if (mathScore    != null) localStorage.setItem("mathScore",    mathScore.toString());
    if (elaScore     != null) localStorage.setItem("elaScore",     elaScore.toString());
    if (scienceScore != null) localStorage.setItem("scienceScore", scienceScore.toString());

    // ── SAT section scores ────────────────────────────────────────────────
    if (isSat) {
      // Prefer fresh React state; fall back to localStorage if state hasn't settled
      const rScore = satReadingScore ?? Number(localStorage.getItem("satReadingScore") ?? 0);
      const mScore = satMathScore    ?? Number(localStorage.getItem("satMathScore")    ?? 0);
      const count  = Number(localStorage.getItem("satCorrectCount") ?? 0);
      url.append("satReadingScore", rScore.toString());
      url.append("satMathScore",    mScore.toString());
      url.append("satCorrectCount", count.toString());
      // elaTime = reading time, mathTime = math time (already appended above from durations)
    }
    // ─────────────────────────────────────────────────────────────────────

    router.push(`/quiz/${testid}/review?${url.toString()}`);
  };

  const totalQuestions = (submitted && isSATQuiz) || (submitted && isGrade9Or10)
    ? quizQuestions.length : activeQuestions.length;
  const answeredCount  = (submitted && isSATQuiz) || (submitted && isGrade9Or10)
    ? Object.keys(answers).filter((k) => quizQuestions.find((q) => q.question === k)).length
    : Object.keys(answers).filter((k) => activeQuestions.find((q) => q.question === k)).length;

  // UK: 20 min per section (Math / ELA / Science). US multi-section grades keep prior allotments.
  const timerDuration = isSATQuiz
    ? (isSatReading ? 960 : 720)
    : isUkAssessment
    ? 1200
    : isGrade9Or10
    ? (quizSection === "math" ? 960 : quizSection === "ela" ? 720 : 900)
    : 1200;

  const timerIdentifier = isSATQuiz
    ? (isSatReading ? "sat-reading" : "sat-math")
    : isGrade9Or10
    ? `grade-${normalizedGrade}-${quizSection}`
    : "regular";

  const answeredForLive = Object.keys(answers).filter((k) =>
    activeQuestions.find((q) => q.question === k)
  ).length;

  const live = useLiveEvaluation({
    enabled: !submitted && quizQuestions.length > 0 && !isGenerating,
    assessmentType: isSat ? "sat" : testid === "state-test" ? "state-test" : "grade",
    assessmentLabel: isSat
      ? `${normalizedGrade.toUpperCase()} Assessment`
      : testid === "state-test"
        ? `${(stateParam || "").toUpperCase()} ${gradeParam || ""} Practice Test`
        : isUkAssessment
        ? `UK Assessment — ${(gradeParam || "").replace(/-/g, " ")}`
        : `Grade Assessment — ${(gradeParam || "").replace(/-/g, " ")}`,
    grade: gradeParam,
    section: isSATQuiz ? satSection : quizSection,
    testId: testid,
    totalQuestions: activeQuestions.length || quizQuestions.length,
    timerTotalSeconds: timerDuration,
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

  if (isGenerating) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full text-center rounded-2xl border border-[#d9e8b8] bg-gradient-to-b from-[#f7fbe9] to-white shadow-sm px-8 py-10">
          <div className="mx-auto mb-5 h-12 w-12 rounded-full border-4 border-[#7FB509] border-t-transparent animate-spin" />
          <p className="text-lg font-semibold text-[#1a2e05]">Generating your assessment</p>
          <p className="mt-2 text-sm text-[#3a5a09]">
            {generateStatus || 'Pooling questions from the question bank...'}
          </p>
          <p className="mt-4 text-xs text-gray-500">
            {isEarlyPicture
              ? `Drawing picture-based Math and ELA for ${gradeParam?.replace(/-/g, ' ')}.`
              : `Drawing a balanced mix of Math, ELA, and Science for ${gradeParam?.replace(/-/g, ' ')}.`}
          </p>
        </div>
      </div>
    );
  }

  if (ukComingSoon) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full text-center rounded-2xl border border-[#d9e8b8] bg-gradient-to-b from-[#f7fbe9] to-white shadow-sm px-8 py-10">
          <p className="text-xs font-bold uppercase tracking-widest text-[#7FB509] mb-2">SmartMathz UK</p>
          <p className="text-2xl font-bold text-[#1a2e05]">Coming soon</p>
          <p className="mt-3 text-sm text-gray-600">
            Question banks for {(gradeParam || "this year").replace(/-/g, " ")} are still being prepared.
            The UK assessment will use the same Maths → ELA → Science flow as the US evaluation.
          </p>
          <button
            onClick={() => router.push("/")}
            className="mt-6 w-full py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors"
          >
            Back to home
          </button>
        </div>
      </div>
    );
  }

  if (!quizQuestions || quizQuestions.length === 0)
    return <div className="text-center text-red-500 my-20 text-4xl">No quiz found for this test.</div>;

  // ── Derive SAT correct count for ResultsScreen readiness band ─────────────
  const satCorrectCount = isSat
    ? quizQuestions.filter((q) => answers[q.question] === (q.correctAnswer || q.answer)).length
    : 0;

  return (
    <div ref={questionRef}>
      {!submitted ? (
        <QuizBody
          testid={testid}
          stateParam={stateParam}
          gradeParam={gradeParam}
          normalizedGrade={normalizedGrade}
          isSATQuiz={isSATQuiz}
          isGrade9Or10={isGrade9Or10}
          includeScience={!isEarlyPicture}
          isSat={isSat}
          quizSection={quizSection}
          satSection={satSection}
          isSatReading={isSatReading}
          activeQuestions={activeQuestions}
          currentQuestionIndex={currentQuestionIndex}
          setCurrentQuestionIndex={setCurrentQuestionIndex}
          answers={answers}
          timerDuration={timerDuration}
          timerIdentifier={timerIdentifier}
          onTimeUp={handletimeupSubmit}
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
          onSelect={handleSelect}
          onNext={handleNext}
          onPrev={handlePrev}
          onSubmit={handleSubmit}
          unansweredCount={unansweredCount}
          showConfirmModal={showConfirmModal}
          showConfirmElaModal={showConfirmElaModal}
          showConfirmSubmissionModal={showConfirmSubmissionModal}
          showGradeModal={showGradeModal}
          showScienceModal={showScienceModal}
          showSatModal={showSatModal}
          onCancelConfirm={() => setShowConfirmModal(false)}
          onConfirmMathSubmit={handleSubmitAfterConfirm2}
          onCancelElaConfirm={() => setShowConfirmElaModal(false)}
          onConfirmElaSubmit={handleSubmitAfterConfirm3}
          onCancelSubmission={() => setShowConfirmSubmissionModal(false)}
          onConfirmFinalSubmit={finalizeSubmit}
          onSkipEla={handleSkipEla}
          onTakeEla={handleTakeEla}
          onTakeScience={handleTakeScience}
          onContinueMath={handleContinueMath}
        />
      ) : (
        <ResultsScreen
          isGrade9Or10={isGrade9Or10}
          isSat={isSat}
          examLabel={isSat ? "SAT" : undefined}
          satReadingScore={satReadingScore}
          satMathScore={satMathScore}
          satCorrectCount={satCorrectCount}
          calculateSectionScore={(s) => calculateSectionScore(s, quizQuestions, answers)}
          calculateScore={() => calculateScore(quizQuestions, answers, gradeParam)}
          totalQuestions={totalQuestions}
          answeredCount={answeredCount}
          onGoHome={handleGoHome}
          onReview={handleReview}
          gradeLabel={`${(gradeParam || normalizedGrade || "Grade").replace(/-/g, " ")} assessment`}
          gradeRegion={isUkAssessment ? "uk" : isUsAssessment ? "us" : undefined}
          onDownloadReport={handleDownloadReport}
          studentName={
            studentInfoRef.current?.fullName ||
            (() => {
              try {
                const saved = localStorage.getItem("activeStudent");
                return saved ? JSON.parse(saved)?.fullName : undefined;
              } catch {
                return undefined;
              }
            })()
          }
          quizQuestions={quizQuestions}
          answers={answers}
        />
      )}
    </div>
  );
}