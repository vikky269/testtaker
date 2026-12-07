import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/ssat/auth";
import { loadFormQuestions } from "@/lib/ssat/formPayload";
import {
  isElementaryLevel,
  type SsatGradeScores,
  type SsatLevel,
  type SsatSectionKey,
  type SsatTopicBreakdown,
} from "@/lib/ssat/types";

function pct(correct: number, total: number): string {
  if (!total) return "0.00";
  return ((correct / total) * 100).toFixed(2);
}

function isQuantSection(s: SsatSectionKey | string) {
  return s === "quantitative" || s === "quant1" || s === "quant2";
}

function isReadingSection(s: SsatSectionKey | string) {
  return s === "reading";
}

function isVerbalSection(s: SsatSectionKey | string) {
  return s === "verbal";
}

/** Official Middle/Upper style: +1 correct, −0.25 wrong, 0 blank. */
function emaRawScore(
  questions: { id: string; correctAnswer?: string }[],
  answers: Record<string, string>
): number {
  let raw = 0;
  for (const q of questions) {
    const letter = answers[q.id];
    if (!letter) continue;
    if (letter === q.correctAnswer) raw += 1;
    else raw -= 0.25;
  }
  return Math.round(raw * 100) / 100;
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
          quantitative?: number | null;
          reading?: number | null;
          verbal?: number | null;
        }
      | undefined;
    const writingResponse =
      typeof body?.writingResponse === "string" ? body.writingResponse : null;
    const profile = body?.profile as
      | { fullName?: string; email?: string; gender?: string }
      | undefined;

    if (!attemptId) {
      return NextResponse.json({ error: "attemptId required" }, { status: 400 });
    }

    const admin = getSupabaseAdmin();

    const { data: attempt, error: attErr } = await admin
      .from("ssat_attempts")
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

    const quantQs = questions.filter((q) => isQuantSection(q.section));
    const readingQs = questions.filter((q) => isReadingSection(q.section));
    const verbalQs = questions.filter((q) => isVerbalSection(q.section));

    const scores: SsatGradeScores = {
      quantitative: pct(
        quantQs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer).length,
        quantQs.length
      ),
      reading: pct(
        readingQs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer)
          .length,
        readingQs.length
      ),
      verbal: pct(
        verbalQs.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer)
          .length,
        verbalQs.length
      ),
      overall: pct(
        questions.filter((q) => answers[q.id] && answers[q.id] === q.correctAnswer)
          .length,
        questions.length
      ),
    };

    const { data: form } = await admin
      .from("ssat_assessment_forms")
      .select("mode, blueprint")
      .eq("id", attempt.form_id)
      .maybeSingle();
    const mode = form?.mode || "mock";
    const level = (form?.blueprint?.level || null) as SsatLevel | null;
    const mockScope =
      form?.blueprint?.scope === "full"
        ? "full"
        : form?.blueprint?.scope === "single" ||
            form?.blueprint?.subject
          ? "single"
          : mode === "mock"
            ? questions.length >= 80
              ? "full"
              : "single"
            : null;

    if (
      mode === "mock" &&
      mockScope === "full" &&
      level &&
      !isElementaryLevel(level)
    ) {
      scores.rawScore = emaRawScore(questions, answers);
    } else {
      scores.rawScore = null;
    }

    const topicMap = new Map<string, SsatTopicBreakdown>();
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
      quant1: Number(sectionDurations.quant1) || 0,
      quant2: Number(sectionDurations.quant2) || 0,
      quantitative: Number(sectionDurations.quantitative) || 0,
      reading: Number(sectionDurations.reading) || 0,
      verbal: Number(sectionDurations.verbal) || 0,
      writing: Number(sectionDurations.writing) || 0,
    };
    const quantDuration =
      durations.quant1 + durations.quant2 + durations.quantitative;
    const readingDuration = durations.reading;
    const verbalDuration = durations.verbal;
    const totalTime =
      quantDuration + readingDuration + verbalDuration + durations.writing;

    await admin
      .from("ssat_attempts")
      .update({
        status: "submitted",
        answers,
        module_durations: durations,
        writing_response: writingResponse ?? attempt.writing_response,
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
          grade: "SSAT",
          math_score: Number(scores.quantitative),
          ela_score: Number(scores.reading),
          science_score: Number(scores.verbal),
          overall_score: Number(scores.overall),
          total_time: totalTime,
          math_duration: quantDuration,
          ela_duration: readingDuration,
          science_duration: verbalDuration,
          test_type: "ssat",
          gender,
          created_at: new Date().toISOString(),
        },
      ]);
      if (lbErr) console.error("SSAT leaderboard insert:", lbErr);
    }

    const { error: subErr } = await admin.from("test_submissions").insert([
      {
        user_id: user.id,
        full_name: fullName,
        email,
        grade: "SSAT",
        test_type: "ssat",
        questions: reviewQuestions,
        answers: displayAnswers,
        math_score: quantQs.length ? Number(scores.quantitative) : null,
        ela_score: readingQs.length ? Number(scores.reading) : null,
        science_score: verbalQs.length ? Number(scores.verbal) : null,
        overall_score: Number(scores.overall),
        durations: {
          totalDuration: totalTime,
          mathDuration: quantDuration,
          elaDuration: readingDuration,
          scienceDuration: verbalDuration,
          writingDuration: durations.writing,
          quant1Duration: durations.quant1,
          quant2Duration: durations.quant2,
          mode,
          assessment_mode: mode,
          mock_scope: mockScope,
          level,
          topicBreakdown,
          questionTimings,
          avgSecondsPerQuestion: avgSecondsPerQuestion || null,
          rawScore: scores.rawScore,
          writingResponse: writingResponse ?? attempt.writing_response ?? null,
          writingTaskId: attempt.writing_task_id ?? null,
        },
      },
    ]);
    if (subErr) console.error("SSAT submission insert:", subErr);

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
      writingResponse: writingResponse ?? attempt.writing_response ?? null,
    });
  } catch (e: any) {
    console.error("POST /api/ssat/grade", e);
    return NextResponse.json(
      { error: e?.message || "Failed to grade SSAT assessment" },
      { status: 500 }
    );
  }
}
