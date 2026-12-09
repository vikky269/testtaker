import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/shsat/auth";

/** Practice mode: reveal key + explanation for one committed answer. */
export async function POST(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const attemptId = body?.attemptId as string | undefined;
    const questionId = body?.questionId as string | undefined;
    const selected = body?.selected as string | undefined;

    if (!attemptId || !questionId || !selected) {
      return NextResponse.json(
        { error: "attemptId, questionId, and selected are required" },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();

    const { data: attempt } = await admin
      .from("shsat_attempts")
      .select("id, user_id, form_id, status")
      .eq("id", attemptId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!attempt?.form_id) {
      return NextResponse.json({ error: "Attempt not found" }, { status: 404 });
    }

    const { data: form } = await admin
      .from("shsat_assessment_forms")
      .select("mode")
      .eq("id", attempt.form_id)
      .maybeSingle();

    if (form?.mode !== "practice") {
      return NextResponse.json(
        { error: "Reveal is only available in practice mode" },
        { status: 403 }
      );
    }

    const { data: item } = await admin
      .from("shsat_assessment_form_items")
      .select("question_id, version")
      .eq("form_id", attempt.form_id)
      .eq("question_id", questionId)
      .maybeSingle();

    if (!item) {
      return NextResponse.json({ error: "Question not on this form" }, { status: 404 });
    }

    const { data: answer } = await admin
      .from("shsat_question_answers")
      .select("correct_answer, explanation")
      .eq("question_id", item.question_id)
      .eq("version", item.version)
      .maybeSingle();

    if (!answer) {
      return NextResponse.json({ error: "Answer key missing" }, { status: 404 });
    }

    const correct = answer.correct_answer === selected;

    return NextResponse.json({
      correct,
      correctAnswer: answer.correct_answer,
      explanation: answer.explanation || null,
      selected,
    });
  } catch (e: any) {
    console.error("POST /api/shsat/reveal", e);
    return NextResponse.json(
      { error: e?.message || "Failed to reveal answer" },
      { status: 500 }
    );
  }
}
