import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/ged/auth";
import { BANK_ASSET_TTL_ARCHIVE_SECONDS } from "@/lib/bankAssets";
import { loadFormQuestions } from "@/lib/ged/formPayload";
import type { GedGradeScores, GedSectionKey, GedTopicBreakdown } from "@/lib/ged/types";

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
    const profile = body?.profile as
      | { fullName?: string; email?: string; gender?: string }
      | undefined;

    if (!attemptId) {
      return NextResponse.json({ error: "attemptId required" }, { status: 400 });
    }

    const admin = getSupabaseAdmin();

    const { data: attempt, error: attErr } = await admin
      .from("ged_attempts")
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
      assetExpiresIn: BANK_ASSET_TTL_ARCHIVE_SECONDS,
    });

    const bySection: Record<GedSectionKey, typeof questions> = {
      math: [],
      rla: [],
      science: [],
      social: [],
    };
    for (const q of questions) bySection[q.section].push(q);

    const scoreSection = (key: GedSectionKey) => {
      const qs = bySection[key];
      const correct = qs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer)
        .length;
      return pct(correct, qs.length);
    };

    const scores: GedGradeScores = {
      math: scoreSection("math"),
      rla: scoreSection("rla"),
      science: scoreSection("science"),
      social: scoreSection("social"),
      overall: pct(
        questions.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer).length,
        questions.length
      ),
    };

    const { data: form } = await admin
      .from("ged_assessment_forms")
      .select("mode, blueprint")
      .eq("id", attempt.form_id)
      .maybeSingle();
    const mode = form?.mode || "diagnostic";
    const mockScope =
      form?.blueprint?.scope === "full" ||
      form?.blueprint?.section === "all"
        ? "full"
        : form?.blueprint?.scope === "single"
          ? "single"
          : mode === "mock"
            ? questions.length >= 100
              ? "full"
              : "single"
            : null;

    const topicMap = new Map<string, GedTopicBreakdown>();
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
      math: Number(sectionDurations.math) || 0,
      rla: Number(sectionDurations.rla) || 0,
      science: Number(sectionDurations.science) || 0,
      social: Number(sectionDurations.social) || 0,
    };
    const totalTime =
      durations.math + durations.rla + durations.science + durations.social;

    await admin
      .from("ged_attempts")
      .update({
        status: "submitted",
        answers,
        section_durations: durations,
        updated_at: new Date().toISOString(),
      })
      .eq("id", attemptId);

    const fullName =
      profile?.fullName || user.user_metadata?.full_name || user.email || "Student";
    const email = profile?.email || user.email || "";
    const gender = profile?.gender || "N/A";

    // Review payload uses display strings so existing QuestionCard matching keeps working
    const reviewQuestions = questions.map((q) => {
      const correctOpt = q.options.find((o) => o.id === q.correctAnswer);
      const correctLabel = correctOpt
        ? `${correctOpt.id}. ${correctOpt.text}`
        : q.correctAnswer;
      const passage = q.resources.find((r) => r.type === "passage" && r.body);
      const figure =
        q.resources.find((r) => r.type === "figure" && r.signed_url) ||
        q.resources.find((r) => r.type === "figure") ||
        q.resources.find((r) => r.signed_url);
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
    for (const q of questions) {
      const letter = answers[q.id];
      if (!letter) continue;
      const opt = q.options.find((o) => o.id === letter);
      const label = opt ? `${opt.id}. ${opt.text}` : letter;
      displayAnswers[q.question] = label;
      displayAnswers[q.id] = letter;
    }

    // Only diagnostics enter Pending Evaluations (leaderboard → recommendation queue).
    // Practice + mock are archived under GED Assessments via test_submissions only.
    if (mode === "diagnostic") {
      const { error: lbErr } = await admin.from("leaderboard").insert([
        {
          full_name: fullName,
          email,
          grade: "GED",
          math_score: Number(scores.math),
          ela_score: Number(scores.rla),
          science_score: Number(scores.science),
          social_studies_score: Number(scores.social),
          overall_score: Number(scores.overall),
          total_time: totalTime,
          math_duration: durations.math,
          ela_duration: durations.rla,
          science_duration: durations.science,
          test_type: "ged",
          gender,
          created_at: new Date().toISOString(),
        },
      ]);
      if (lbErr) console.error("GED leaderboard insert:", lbErr);
    }

    const { error: subErr } = await admin.from("test_submissions").insert([
      {
        user_id: user.id,
        full_name: fullName,
        email,
        grade: "GED",
        test_type: "ged",
        questions: reviewQuestions,
        answers: displayAnswers,
        math_score: Number(scores.math),
        ela_score: Number(scores.rla),
        science_score: Number(scores.science),
        social_studies_score: Number(scores.social),
        overall_score: Number(scores.overall),
        durations: {
          totalDuration: totalTime,
          mathDuration: durations.math,
          elaDuration: durations.rla,
          scienceDuration: durations.science,
          socialDuration: durations.social,
          mode,
          assessment_mode: mode,
          mock_scope: mockScope,
          topicBreakdown,
        },
      },
    ]);
    if (subErr) console.error("GED submission insert:", subErr);

    return NextResponse.json({
      scores,
      mode,
      questions: reviewQuestions,
      answers: displayAnswers,
      letterAnswers: answers,
      topicBreakdown,
    });
  } catch (e: any) {
    console.error("POST /api/ged/grade", e);
    return NextResponse.json(
      { error: e?.message || "Failed to grade GED assessment" },
      { status: 500 }
    );
  }
}
