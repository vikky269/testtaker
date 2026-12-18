import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/sat/auth";
import {
  assembleDiagnosticForm,
  assembleMockForm,
  assemblePracticeForm,
} from "@/lib/sat/assembleForm";
import { loadFormQuestions } from "@/lib/sat/formPayload";
import {
  DIAGNOSTIC_TIMER_SECONDS,
  FULL_MOCK_TIMER_SECONDS,
  SINGLE_MOCK_TIMER_SECONDS,
  type SatLevel,
  type SatMode,
  type SatSectionKey,
  type SatStartResponse,
  type SatSubjectKey,
} from "@/lib/sat/types";

const EMPTY_DURATIONS = { rw1: 0, rw2: 0, math1: 0, math2: 0, math: 0, rw: 0 };

function practiceTimerSeconds(count: number, timed: boolean): number {
  if (!timed) return 0;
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
    const mode: SatMode =
      body?.mode === "practice"
        ? "practice"
        : body?.mode === "diagnostic"
          ? "diagnostic"
          : "mock";
    const level = (body?.level ||
      body?.practice?.level ||
      body?.mock?.level ||
      body?.diagnostic?.level ||
      "digital_sat") as SatLevel;

    const admin = getSupabaseAdmin();

    const { data: inProgressRows } = await admin
      .from("sat_attempts")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "in_progress")
      .order("updated_at", { ascending: false });

    const rows = inProgressRows ?? [];
    let attempt = rows[0] ?? null;

    if (rows.length > 1) {
      const extraIds = rows.slice(1).map((r) => r.id);
      await admin
        .from("sat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .in("id", extraIds);
    }

    let formMeta: { mode?: string; blueprint?: any } | null = null;
    if (attempt?.form_id) {
      const { data: form } = await admin
        .from("sat_assessment_forms")
        .select("id, mode, blueprint")
        .eq("id", attempt.form_id)
        .maybeSingle();
      formMeta = form;
    }

    if (forceFresh && attempt?.id) {
      await admin
        .from("sat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .eq("id", attempt.id);
      attempt = null;
      formMeta = null;
    }

    let resumed = false;
    let formId: string | null = attempt?.form_id ?? null;
    let startSection: SatSectionKey =
      (attempt?.module as SatSectionKey) || "rw1";
    let practiceTimed = false;
    let resolvedMode: SatMode = mode;
    let resolvedLevel: SatLevel = level;

    if (attempt && formId) {
      resumed = true;
      practiceTimed = !!(formMeta?.blueprint?.timed);
      resolvedMode = (formMeta?.mode as SatMode) || mode;
      resolvedLevel = (formMeta?.blueprint?.level as SatLevel) || level;
    } else {
      if (attempt?.id && !formId) {
        await admin
          .from("sat_attempts")
          .update({ status: "submitted", updated_at: new Date().toISOString() })
          .eq("id", attempt.id);
        attempt = null;
      }

      let assembled: { formId: string; startSection: SatSectionKey };
      resolvedMode = mode;

      if (mode === "practice") {
        const subject = (body?.practice?.subject || "math") as SatSubjectKey;
        const count = Number(body?.practice?.count) || 20;
        practiceTimed = !!body?.practice?.timed;
        assembled = await assemblePracticeForm(admin, user.id, {
          level,
          subject,
          count,
          difficulties: body?.practice?.difficulties || [],
          timed: practiceTimed,
        });
      } else if (mode === "diagnostic") {
        assembled = await assembleDiagnosticForm(admin, user.id, { level });
      } else {
        const scopeRaw = body?.mock?.scope || "full";
        const scope =
          scopeRaw === "math" || scopeRaw === "rw" ? scopeRaw : "full";
        assembled = await assembleMockForm(admin, user.id, { level, scope });
      }

      formId = assembled.formId;
      startSection = assembled.startSection;

      const { data: created, error: createErr } = await admin
        .from("sat_attempts")
        .insert({
          user_id: user.id,
          status: "in_progress",
          form_id: formId,
          module: startSection,
          current_question_index: 0,
          answers: {},
          section_durations: EMPTY_DURATIONS,
        })
        .select("*")
        .single();

      if (createErr || !created) {
        console.error("SAT attempt create failed:", createErr);
        return NextResponse.json(
          { error: createErr?.message || "Could not start attempt" },
          { status: 500 }
        );
      }
      attempt = created;
      resumed = false;

      const { data: form } = await admin
        .from("sat_assessment_forms")
        .select("mode, blueprint")
        .eq("id", formId)
        .maybeSingle();
      formMeta = form;
      practiceTimed = !!(form?.blueprint?.timed);
      resolvedLevel = (form?.blueprint?.level as SatLevel) || level;
    }

    const questions = await loadFormQuestions(admin, formId!, { includeKeys: false });
    if (!questions.length) {
      return NextResponse.json(
        { error: "Form has no questions. Import the SAT bank and retry." },
        { status: 503 }
      );
    }

    const blueprintScope = formMeta?.blueprint?.scope;
    const isFullMock = resolvedMode === "mock" && blueprintScope === "full";
    if (isFullMock && questions.length < 98) {
      return NextResponse.json(
        {
          error: `Full mock incomplete (${questions.length}/98). Import the SAT question bank and retry.`,
        },
        { status: 503 }
      );
    }

    const sections = Array.from(
      new Set(questions.map((q) => q.section))
    ) as SatSectionKey[];

    let timerSecondsBySection: Record<string, number> = {};
    if (resolvedMode === "mock") {
      if (isFullMock) {
        timerSecondsBySection = { ...FULL_MOCK_TIMER_SECONDS };
      } else {
        const subject = (formMeta?.blueprint?.subject || sections[0]) as SatSubjectKey;
        const secs = SINGLE_MOCK_TIMER_SECONDS[subject] || 0;
        for (const s of sections) timerSecondsBySection[s] = secs;
      }
    } else if (resolvedMode === "diagnostic") {
      timerSecondsBySection = { ...DIAGNOSTIC_TIMER_SECONDS };
    } else {
      const count = questions.length;
      const secs = practiceTimerSeconds(count, practiceTimed);
      for (const s of sections) timerSecondsBySection[s] = secs;
    }

    const scopeOut =
      blueprintScope === "full"
        ? "full"
        : blueprintScope === "single"
          ? ((formMeta?.blueprint?.subject as "math" | "rw") || "math")
          : blueprintScope === "math" || blueprintScope === "rw"
            ? blueprintScope
            : undefined;

    const payload: SatStartResponse = {
      attemptId: attempt.id,
      formId: formId!,
      mode: resolvedMode,
      level: resolvedLevel,
      scope: scopeOut === "math" || scopeOut === "rw" || scopeOut === "full" ? scopeOut : isFullMock ? "full" : undefined,
      section: (attempt.module as SatSectionKey) || startSection,
      sections,
      currentQuestionIndex: attempt.current_question_index ?? 0,
      answers: (attempt.answers as Record<string, string>) || {},
      sectionDurations: {
        ...EMPTY_DURATIONS,
        ...(attempt.section_durations || attempt.module_durations || {}),
      },
      questions,
      resumed,
      timerSecondsBySection,
      practiceTimed,
    };

    return NextResponse.json(payload);
  } catch (e: any) {
    console.error("POST /api/sat/start", e);
    return NextResponse.json(
      { error: e?.message || "Failed to start SAT assessment" },
      { status: 500 }
    );
  }
}
