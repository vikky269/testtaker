import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/ged/auth";
import {
  assembleDiagnosticForm,
  assembleMockForm,
  assemblePracticeForm,
} from "@/lib/ged/assembleForm";
import { loadFormQuestions } from "@/lib/ged/formPayload";
import {
  DIAGNOSTIC_TIMER_SECONDS,
  MOCK_TIMER_SECONDS,
  type GedMode,
  type GedSectionKey,
  type GedStartResponse,
} from "@/lib/ged/types";

const EMPTY_DURATIONS = { math: 0, rla: 0, science: 0, social: 0 };

function practiceTimerSeconds(count: number, timed: boolean): number {
  if (!timed) return 0;
  // ~90s per item, min 10 min
  return Math.max(600, count * 90);
}

export async function POST(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const forceFresh = body?.fresh === true;
    const mode: GedMode = body?.mode || "diagnostic";

    const admin = getSupabaseAdmin();

    const { data: inProgressRows } = await admin
      .from("ged_attempts")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "in_progress")
      .order("updated_at", { ascending: false });

    const rows = inProgressRows ?? [];
    let attempt = rows[0] ?? null;

    if (rows.length > 1) {
      const extraIds = rows.slice(1).map((r) => r.id);
      await admin
        .from("ged_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .in("id", extraIds);
    }

    let formMeta: { mode?: string; blueprint?: any } | null = null;
    if (attempt?.form_id) {
      const { data: form } = await admin
        .from("ged_assessment_forms")
        .select("id, mode, blueprint")
        .eq("id", attempt.form_id)
        .maybeSingle();
      formMeta = form;
    }

    // Fresh start (from mode picker) abandons in-progress. Refresh/resume always continues
    // the open attempt — do not treat a missing/default mode as a mismatch.
    if (forceFresh && attempt?.id) {
      await admin
        .from("ged_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .eq("id", attempt.id);
      attempt = null;
      formMeta = null;
    }

    let resumed = false;
    let formId: string | null = attempt?.form_id ?? null;
    let startSection: GedSectionKey = (attempt?.section as GedSectionKey) || "math";
    let practiceTimed = false;
    let resolvedMode: GedMode = mode;

    if (attempt && formId) {
      resumed = true;
      practiceTimed = !!(formMeta?.blueprint?.timed);
      resolvedMode = (formMeta?.mode as GedMode) || mode;
    } else {
      if (attempt?.id && !formId) {
        await admin
          .from("ged_attempts")
          .update({ status: "submitted", updated_at: new Date().toISOString() })
          .eq("id", attempt.id);
        attempt = null;
      }

      let assembled: { formId: string; startSection: GedSectionKey };

      resolvedMode = mode;
      if (mode === "practice") {
        const section = (body?.practice?.section || "math") as GedSectionKey;
        const count = Number(body?.practice?.count) || 20;
        practiceTimed = !!body?.practice?.timed;
        assembled = await assemblePracticeForm(admin, user.id, {
          section,
          count,
          topics: body?.practice?.topics || [],
          difficulties: body?.practice?.difficulties || [],
          timed: practiceTimed,
        });
      } else if (mode === "mock") {
        const rawSection = body?.mock?.section || "math";
        const section =
          rawSection === "all" ? "all" : (rawSection as GedSectionKey);
        assembled = await assembleMockForm(admin, user.id, { section });
      } else {
        assembled = await assembleDiagnosticForm(admin, user.id);
      }

      formId = assembled.formId;
      startSection = assembled.startSection;

      const { data: created, error: createErr } = await admin
        .from("ged_attempts")
        .insert({
          user_id: user.id,
          status: "in_progress",
          form_id: formId,
          section: startSection,
          current_question_index: 0,
          answers: {},
          section_durations: EMPTY_DURATIONS,
        })
        .select("*")
        .single();

      if (createErr || !created) {
        console.error("GED attempt create failed:", createErr);
        return NextResponse.json(
          { error: createErr?.message || "Could not start attempt" },
          { status: 500 }
        );
      }
      attempt = created;
      resumed = false;

      const { data: form } = await admin
        .from("ged_assessment_forms")
        .select("mode, blueprint")
        .eq("id", formId)
        .maybeSingle();
      formMeta = form;
      practiceTimed = !!(form?.blueprint?.timed);
    }

    const questions = await loadFormQuestions(admin, formId!, { includeKeys: false });
    if (!questions.length) {
      return NextResponse.json(
        { error: "Form has no questions. Import the GED bank and retry." },
        { status: 503 }
      );
    }

    if (resolvedMode === "diagnostic" && questions.length < 80) {
      return NextResponse.json(
        {
          error: `Diagnostic form incomplete (${questions.length}/80). Import the GED question bank and retry.`,
        },
        { status: 503 }
      );
    }

    const mockScope = formMeta?.blueprint?.scope || formMeta?.blueprint?.section;
    const isFullMock =
      resolvedMode === "mock" &&
      (mockScope === "full" || mockScope === "all" || questions.length >= 160);
    if (isFullMock && questions.length < 161) {
      return NextResponse.json(
        {
          error: `Full mock incomplete (${questions.length}/161). Import the GED question bank and retry.`,
        },
        { status: 503 }
      );
    }

    const sections = Array.from(new Set(questions.map((q) => q.section))) as GedSectionKey[];

    let timerSecondsBySection: Record<string, number> = {};
    if (resolvedMode === "diagnostic") {
      timerSecondsBySection = { ...DIAGNOSTIC_TIMER_SECONDS };
    } else if (resolvedMode === "mock") {
      for (const s of sections) timerSecondsBySection[s] = MOCK_TIMER_SECONDS[s];
    } else {
      const count = questions.length;
      const secs = practiceTimerSeconds(count, practiceTimed);
      for (const s of sections) timerSecondsBySection[s] = secs;
    }

    const payload: GedStartResponse = {
      attemptId: attempt.id,
      formId: formId!,
      mode: resolvedMode,
      section: (attempt.section as GedSectionKey) || startSection,
      sections,
      currentQuestionIndex: attempt.current_question_index ?? 0,
      answers: (attempt.answers as Record<string, string>) || {},
      sectionDurations: {
        ...EMPTY_DURATIONS,
        ...(attempt.section_durations || {}),
      },
      questions,
      resumed,
      timerSecondsBySection,
      practiceTimed,
    };

    return NextResponse.json(payload);
  } catch (e: any) {
    console.error("POST /api/ged/start", e);
    return NextResponse.json(
      { error: e?.message || "Failed to start GED assessment" },
      { status: 500 }
    );
  }
}
