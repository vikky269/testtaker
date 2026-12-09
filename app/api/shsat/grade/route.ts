import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/shsat/auth";
import { loadFormQuestions } from "@/lib/shsat/formPayload";
import type {
  ShsatGradeScores,
  ShsatLevel,
  ShsatTopicBreakdown,
} from "@/lib/shsat/types";

function pct(correct: number, total: number): string {
  if (!total) return "0.00";
  return ((correct / total) * 100).toFixed(2);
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
      | {
          overall?: number | null;
          ela?: number | null;
          math?: number | null;
        }
      | undefined;
    const profile = body?.profile as
      | { fullName?: string; email?: string; gender?: string }
      | undefined;

    if (!attemptId) {
      return NextResponse.json({ error: "attemptId required" }, { status: 400 });
    }

    const admin = getSupabaseAdmin();

    const { data: attempt, error: attErr } = await admin
      .from("shsat_attempts")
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

    const elaQs = questions.filter((q) => q.section === "ela");
    const mathQs = questions.filter((q) => q.section === "math");

    const scores: ShsatGradeScores = {
      ela: pct(
        elaQs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer).length,
        elaQs.length
      ),
      math: pct(
        mathQs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer).length,
        mathQs.length
      ),
      overall: pct(
        questions.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer)
          .length,
        questions.length
      ),
    };

    const { data: form } = await admin
      .from("shsat_assessment_forms")
      .select("mode, blueprint")
      .eq("id", attempt.form_id)
      .maybeSingle();
    const mode = form?.mode || "mock";
    const level = (form?.blueprint?.level || null) as ShsatLevel | null;
    const mockScope =
      form?.blueprint?.scope === "full"
        ? "full"
        : form?.blueprint?.scope === "single" || form?.blueprint?.subject
          ? "single"
          : mode === "mock"
            ? questions.length >= 80
              ? "full"
              : "single"
            : null;

    const topicMap = new Map<string, ShsatTopicBreakdown>();
    for (const q of questions) {
      const topic = q.topic || q.domain || "General";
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
      ela: Number(sectionDurations.ela) || 0,
      math: Number(sectionDurations.math) || 0,
    };
    const totalTime = durations.ela + durations.math;

    await admin
      .from("shsat_attempts")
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
      if ((stemCounts.get(q.question) || 0) === 1) {
        displayAnswers[q.question] = label;
      }
    }

    if (mode === "mock" && mockScope === "full") {
      const { error: lbErr } = await admin.from("leaderboard").insert([
        {
          full_name: fullName,
          email,
          grade: "SHSAT",
          math_score: Number(scores.math),
          ela_score: Number(scores.ela),
          science_score: null,
          overall_score: Number(scores.overall),
          total_time: totalTime,
          math_duration: durations.math,
          ela_duration: durations.ela,
          science_duration: null,
          test_type: "shsat",
          gender,
          created_at: new Date().toISOString(),
        },
      ]);
      if (lbErr) console.error("SHSAT leaderboard insert:", lbErr);
    }

    const { error: subErr } = await admin.from("test_submissions").insert([
      {
        user_id: user.id,
        full_name: fullName,
        email,
        grade: "SHSAT",
        test_type: "shsat",
        questions: reviewQuestions,
        answers: displayAnswers,
        math_score: mathQs.length ? Number(scores.math) : null,
        ela_score: elaQs.length ? Number(scores.ela) : null,
        science_score: null,
        overall_score: Number(scores.overall),
        durations: {
          totalDuration: totalTime,
          mathDuration: durations.math,
          elaDuration: durations.ela,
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
    if (subErr) console.error("SHSAT submission insert:", subErr);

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
    console.error("POST /api/shsat/grade", e);
    return NextResponse.json(
      { error: e?.message || "Failed to grade SHSAT assessment" },
      { status: 500 }
    );
  }
}
