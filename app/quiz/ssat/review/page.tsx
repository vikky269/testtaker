"use client";

// SSAT student review — full mock / practice from test_submissions.
// Shows every question from the attempt, grouped by section.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, withTimeout } from "@/lib/supabaseClient";
import SectionBlock from "@/app/components/SectionBlock/SectionBlock";
import {
  bankReviewSections,
  isReviewAnswerCorrect,
  type ReviewQuestion,
} from "@/app/utils/bankReviewSections";

interface SsatSubmission {
  id: string;
  created_at: string;
  full_name: string | null;
  email: string | null;
  questions: ReviewQuestion[];
  answers: Record<string, string>;
  math_score: number | null;
  ela_score: number | null;
  science_score: number | null;
  overall_score: number | null;
  durations: {
    totalDuration?: number;
    mathDuration?: number;
    elaDuration?: number;
    scienceDuration?: number;
    assessment_mode?: string;
    mode?: string;
    mock_scope?: string;
    level?: string;
    rawScore?: number | null;
  } | null;
}

const fmtSec = (s?: number) => {
  if (!s || s <= 0) return "—";
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}m ${sec}s`;
};

const SECTION_COLOR: Record<string, "green" | "emerald" | "indigo" | "amber"> = {
  quant1: "green",
  quant2: "green",
  quantitative: "green",
  reading: "emerald",
  verbal: "indigo",
  writing: "amber",
  all: "green",
};

const SECTION_EMOJI: Record<string, string> = {
  quant1: "🔢",
  quant2: "🔢",
  quantitative: "🔢",
  reading: "📖",
  verbal: "💬",
  writing: "✍️",
  all: "📝",
};

function titleFor(sub: SsatSubmission) {
  const mode = sub.durations?.assessment_mode || sub.durations?.mode || "mock";
  const scope = sub.durations?.mock_scope;
  if (mode === "practice") return "SSAT Practice Review";
  if (mode === "mock" && scope === "full") return "SSAT Full Mock Review";
  if (mode === "mock") return "SSAT Mock Review";
  return "SSAT Assessment Review";
}

export default function SsatReviewPage() {
  const router = useRouter();
  const [sub, setSub] = useState<SsatSubmission | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const result = await withTimeout(supabase.auth.getSession());
      const user = result?.data?.session?.user;
      if (!user) {
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("test_submissions")
        .select("*")
        .eq("user_id", user.id)
        .eq("test_type", "ssat")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) console.error("Could not load SSAT review data:", error);
      setSub((data as SsatSubmission) ?? null);
      setLoading(false);
    };
    void load();
  }, []);

  if (loading) {
    return (
      <p className="text-center mt-20 text-gray-400">Loading your SSAT review...</p>
    );
  }

  if (!sub) {
    return (
      <div className="text-center mt-20">
        <p className="text-red-500 mb-4">No SSAT review data found.</p>
        <button
          type="button"
          onClick={() => router.push("/")}
          className="px-6 py-2.5 bg-[#7FB509] hover:bg-[#6a9a07] text-white font-bold text-sm rounded-full cursor-pointer transition-colors"
        >
          Back to Home
        </button>
      </div>
    );
  }

  const allQs = (sub.questions ?? []) as ReviewQuestion[];
  const sectionResults = bankReviewSections("ssat", allQs).map((sec) => {
    const correct = sec.qs.filter((q) =>
      isReviewAnswerCorrect(q, sub.answers ?? {})
    ).length;
    return { ...sec, correct, total: sec.qs.length };
  });

  const totalCorrect = sectionResults.reduce((s, r) => s + r.correct, 0);
  const totalQs = allQs.length;
  const overall =
    sub.overall_score != null
      ? Math.round(sub.overall_score)
      : totalQs
        ? Math.round((totalCorrect / totalQs) * 100)
        : 0;
  const rawScore =
    typeof sub.durations?.rawScore === "number" ? sub.durations.rawScore : null;

  const scoreCards = [
    { key: "quant", label: "Quantitative", value: sub.math_score, emoji: "🔢" },
    { key: "reading", label: "Reading", value: sub.ela_score, emoji: "📖" },
    { key: "verbal", label: "Verbal", value: sub.science_score, emoji: "💬" },
  ];

  return (
    <div className="min-h-screen bg-gray-50 pb-16 mt-12">
      <div className="bg-white border-b border-gray-100 shadow-sm px-4 py-6 text-center">
        <span className="inline-block bg-[#7FB509] text-white text-lg font-bold uppercase tracking-widest px-4 py-1 rounded-full mb-3">
          Test Review
        </span>
        <h1 className="text-2xl font-extrabold text-gray-900">{titleFor(sub)}</h1>
        <p className="text-sm text-gray-400 italic mt-1">
          Full Review · {totalCorrect} / {totalQs} correct
        </p>
      </div>

      <div className="max-w-6xl mx-auto px-4 pt-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">
          {scoreCards.map((card) => {
            const taken = card.value != null;
            const score = taken ? Math.round(card.value!) : null;
            return (
              <div
                key={card.key}
                className={`bg-white rounded-2xl border shadow-sm p-5 text-center ${
                  taken ? "border-gray-100" : "border-dashed border-gray-200 bg-gray-50/80"
                }`}
              >
                <div className="text-xl mb-2">{card.emoji}</div>
                <p className="text-xs font-extrabold uppercase tracking-widest text-[#5a8508] mb-1">
                  {card.label}
                </p>
                {taken ? (
                  <p className="text-3xl font-extrabold text-[#5a8508] leading-none">{score}%</p>
                ) : (
                  <p className="text-sm font-bold text-gray-400 mt-1">Not selected</p>
                )}
              </div>
            );
          })}
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center mb-8">
          <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-2">
            Overall Score
          </p>
          <p className="text-5xl font-extrabold text-gray-900">{overall}%</p>
          {rawScore != null && (
            <p className="text-sm text-gray-500 mt-2">
              Raw score {Number.isInteger(rawScore) ? rawScore : rawScore.toFixed(2)}
            </p>
          )}
          <p className="text-xs text-gray-400 mt-2">
            Time {fmtSec(sub.durations?.totalDuration)}
          </p>
        </div>

        {sectionResults.map((r) => (
          <SectionBlock
            key={r.key}
            label={r.label}
            emoji={SECTION_EMOJI[r.key] || "📝"}
            color={SECTION_COLOR[r.key] || "green"}
            questions={r.qs}
            allQuestions={allQs}
            answers={sub.answers ?? {}}
          />
        ))}

        <div className="flex justify-center gap-4 flex-wrap mt-4">
          <button
            type="button"
            onClick={() => {
              localStorage.removeItem("activeStudent");
              router.push("/");
            }}
            className="px-6 py-3 bg-[#7FB509] hover:bg-[#6a9a07] text-white font-bold rounded-full shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer"
          >
            Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}
