import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/psat/auth";
import { loadFormQuestions } from "@/lib/psat/formPayload";
import type { PsatGradeScores, PsatSectionKey, PsatTopicBreakdown } from "@/lib/psat/types";

function pct(correct: number, total: number): string {
  if (!total) return "0.00";
  return ((correct / total) * 100).toFixed(2);
}

function isMathSection(s: PsatSectionKey) {
  return s === "math" || s === "math1" || s === "math2";
}

function isRwSection(s: PsatSectionKey) {
  return s === "rw" || s === "rw1" || s === "rw2";
}

export async function POST(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const attemptId = body?.attemptId as string | undefined;
    const answers = (body?.answers || {}) as Record<string, string>;
    const sectionDurations = (body?.sectionDurations || {}) as Record<string, number>;
    const questionTimings = (body?.questionTimings || {}) as Record<string, number>;
    const avgSecondsPerQuestion = body?.avgSecondsPerQuestion as
      | { overall?: number | null; math?: number | null; rw?: number | null }
      | undefined;
    const profile = body?.profile as
      | { fullName?: string; email?: string; gender?: string }
      | undefined;

    if (!attemptId) {
      return NextResponse.json({ error: "attemptId required" }, { status: 400 });
    }

    const admin = getSupabaseAdmin();

    const { data: attempt, error: attErr } = await admin
      .from("psat_attempts")
      .select("*")
      .eq("id", attemptId)
      .eq("user_id", user.id)
      .single();

    if (attErr || !attempt) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }
    if (!attempt.form_id) {
      return NextResponse.json({ error: "Attempt has no form" }, { status: 400 });
    }

    const questions = await loadFormQuestions(admin, attempt.form_id, {
      includeKeys: true,
    });

    const mathQs = questions.filter((q) => isMathSection(q.section));
    const rwQs = questions.filter((q) => isRwSection(q.section));

    const scores: PsatGradeScores = {
      math: pct(
        mathQs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer).length,
        mathQs.length
      ),
      rw: pct(
        rwQs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer).length,
        rwQs.length
      ),
      overall: pct(
        questions.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer).length,
        questions.length
      ),
    };

    const { data: form } = await admin
      .from("psat_assessment_forms")
      .select("mode, blueprint")
      .eq("id", attempt.form_id)
      .maybeSingle();
    const mode = form?.mode || "mock";
    const level = form?.blueprint?.level || null;
    const mockScope =
      form?.blueprint?.scope === "full"
        ? "full"
        : form?.blueprint?.scope === "single" ||
            form?.blueprint?.scope === "math" ||
            form?.blueprint?.scope === "rw"
          ? "single"
          : mode === "mock"
            ? questions.length >= 90
              ? "full"
              : "single"
            : null;

    const topicMap = new Map<string, PsatTopicBreakdown>();
    for (const q of questions) {
      const topic = q.topic || "General";
      const key = `${q.section}::${topic}`;
      const row = topicMap.get(key) || {
        section: q.section,
        topic,
        correct: 0,
        total: 0,
        percent: 0,
      };
      row.total += 1;
      if (answers[q.id] && answers[q.id] === q.correctAnswer) row.correct += 1;
      topicMap.set(key, row);
    }
    const topicBreakdown = Array.from(topicMap.values())
      .map((t) => ({
        ...t,
        percent: t.total ? Math.round((t.correct / t.total) * 100) : 0,
      }))
      .sort((a, b) => a.percent - b.percent);

    const durations = {
      rw1: Number(sectionDurations.rw1) || 0,
      rw2: Number(sectionDurations.rw2) || 0,
      math1: Number(sectionDurations.math1) || 0,
      math2: Number(sectionDurations.math2) || 0,
      math: Number(sectionDurations.math) || 0,
      rw: Number(sectionDurations.rw) || 0,
    };
    const mathDuration =
      durations.math1 + durations.math2 + durations.math;
    const rwDuration = durations.rw1 + durations.rw2 + durations.rw;
    const totalTime = mathDuration + rwDuration;

    await admin
      .from("psat_attempts")
      .update({
        status: "submitted",
        answers,
        module_durations: durations,
        updated_at: new Date().toISOString(),
      })
      .eq("id", attemptId);

    const fullName =
      profile?.fullName || user.user_metadata?.full_name || user.email || "Student";
    const email = profile?.email || user.email || "";
    const gender = profile?.gender || "N/A";

    const reviewQuestions = questions.map((q) => {
      const correctOpt = q.options.find((o) => o.id === q.correctAnswer);
      const correctLabel = correctOpt
        ? `${correctOpt.id}. ${correctOpt.text}`
        : q.correctAnswer;
      const passage = q.resources.find((r) => r.type === "passage" && r.body);
      const figure = q.resources.find((r) => r.signed_url);
      return {
        id: q.id,
        question: q.question,
        options: q.options.map((o) => `${o.id}. ${o.text}`),
        optionObjects: q.options,
        correctAnswer: correctLabel,
        answer: correctLabel,
        solution: q.solution,
        section: q.section,
        domain: q.domain,
        topic: q.topic,
        resources: q.resources,
        passage: passage?.body || undefined,
        figureUrl: figure?.signed_url || undefined,
        figureAlt: figure?.alt_text || undefined,
      };
    });

    // Key primarily by question id — many R&W stems are identical and collide if keyed by text.
    const displayAnswers: Record<string, string> = {};
    const stemCounts = new Map<string, number>();
    for (const q of questions) {
      stemCounts.set(q.question, (stemCounts.get(q.question) || 0) + 1);
    }
    for (const q of questions) {
      const letter = answers[q.id];
      if (!letter) continue;
      const opt = q.options.find((o) => o.id === letter);
      const label = opt ? `${opt.id}. ${opt.text}` : letter;
      displayAnswers[q.id] = label;
      // Only mirror onto stem when unique on this form (legacy review helpers).
      if ((stemCounts.get(q.question) || 0) === 1) {
        displayAnswers[q.question] = label;
      }
    }

    // Full Mock enters Pending Evaluations (leaderboard). Practice + single mock archive only.
    if (mode === "mock" && mockScope === "full") {
      const { error: lbErr } = await admin.from("leaderboard").insert([
        {
          full_name: fullName,
          email,
          grade: "PSAT",
          math_score: Number(scores.math),
          ela_score: Number(scores.rw),
          science_score: 0,
          overall_score: Number(scores.overall),
          total_time: totalTime,
          math_duration: mathDuration,
          ela_duration: rwDuration,
          science_duration: null,
          test_type: "psat",
          gender,
          created_at: new Date().toISOString(),
        },
      ]);
      if (lbErr) console.error("PSAT leaderboard insert:", lbErr);
    }

    const { error: subErr } = await admin.from("test_submissions").insert([
      {
        user_id: user.id,
        full_name: fullName,
        email,
        grade: "PSAT",
        test_type: "psat",
        questions: reviewQuestions,
        answers: displayAnswers,
        math_score: mathQs.length ? Number(scores.math) : null,
        ela_score: rwQs.length ? Number(scores.rw) : null,
        science_score: null,
        overall_score: Number(scores.overall),
        durations: {
          totalDuration: totalTime,
          mathDuration,
          elaDuration: rwDuration,
          rw1Duration: durations.rw1,
          rw2Duration: durations.rw2,
          math1Duration: durations.math1,
          math2Duration: durations.math2,
          mode,
          assessment_mode: mode,
          mock_scope: mockScope,
          level,
          topicBreakdown,
          questionTimings,
          avgSecondsPerQuestion: avgSecondsPerQuestion || null,
        },
      },
    ]);
    if (subErr) console.error("PSAT submission insert:", subErr);

    return NextResponse.json({
      scores,
      mode,
      level,
      questions: reviewQuestions,
      answers: displayAnswers,
      letterAnswers: answers,
      topicBreakdown,
      questionTimings,
      avgSecondsPerQuestion: avgSecondsPerQuestion || null,
    });
  } catch (e: any) {
    console.error("POST /api/psat/grade", e);
    return NextResponse.json(
      { error: e?.message || "Failed to grade PSAT assessment" },
      { status: 500 }
    );
  }
}
