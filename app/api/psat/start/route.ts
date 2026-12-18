import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/psat/auth";
import {
  assembleDiagnosticForm,
  assembleMockForm,
  assemblePracticeForm,
} from "@/lib/psat/assembleForm";
import { loadFormQuestions } from "@/lib/psat/formPayload";
import {
  DIAGNOSTIC_TIMER_SECONDS,
  FULL_MOCK_TIMER_SECONDS,
  SINGLE_MOCK_TIMER_SECONDS,
  type PsatLevel,
  type PsatMode,
  type PsatSectionKey,
  type PsatStartResponse,
  type PsatSubjectKey,
} from "@/lib/psat/types";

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
    const mode: PsatMode =
      body?.mode === "practice"
        ? "practice"
        : body?.mode === "diagnostic"
          ? "diagnostic"
          : "mock";
    const level = (body?.level ||
      body?.practice?.level ||
      body?.mock?.level ||
      body?.diagnostic?.level ||
      "psat_10") as PsatLevel;

    const admin = getSupabaseAdmin();

    const { data: inProgressRows } = await admin
      .from("psat_attempts")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "in_progress")
      .order("updated_at", { ascending: false });

    const rows = inProgressRows ?? [];
    let attempt = rows[0] ?? null;

    if (rows.length > 1) {
      const extraIds = rows.slice(1).map((r) => r.id);
      await admin
        .from("psat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .in("id", extraIds);
    }

    let formMeta: { mode?: string; blueprint?: any } | null = null;
    if (attempt?.form_id) {
      const { data: form } = await admin
        .from("psat_assessment_forms")
        .select("id, mode, blueprint")
        .eq("id", attempt.form_id)
        .maybeSingle();
      formMeta = form;
    }

    if (forceFresh && attempt?.id) {
      await admin
        .from("psat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .eq("id", attempt.id);
      attempt = null;
      formMeta = null;
    }

    let resumed = false;
    let formId: string | null = attempt?.form_id ?? null;
    let startSection: PsatSectionKey =
      (attempt?.module as PsatSectionKey) || "rw1";
    let practiceTimed = false;
    let resolvedMode: PsatMode = mode;
    let resolvedLevel: PsatLevel = level;

    if (attempt && formId) {
      resumed = true;
      practiceTimed = !!(formMeta?.blueprint?.timed);
      resolvedMode = (formMeta?.mode as PsatMode) || mode;
      resolvedLevel = (formMeta?.blueprint?.level as PsatLevel) || level;
    } else {
      if (attempt?.id && !formId) {
        await admin
          .from("psat_attempts")
          .update({ status: "submitted", updated_at: new Date().toISOString() })
          .eq("id", attempt.id);
        attempt = null;
      }

      let assembled: { formId: string; startSection: PsatSectionKey };
      resolvedMode = mode;

      if (mode === "practice") {
        const subject = (body?.practice?.subject || "math") as PsatSubjectKey;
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
        .from("psat_attempts")
        .insert({
          user_id: user.id,
          status: "in_progress",
          form_id: formId,
          module: startSection,
          current_question_index: 0,
          answers: {},
          module_durations: EMPTY_DURATIONS,
        })
        .select("*")
        .single();

      if (createErr || !created) {
        console.error("PSAT attempt create failed:", createErr);
        return NextResponse.json(
          { error: createErr?.message || "Could not start attempt" },
          { status: 500 }
        );
      }
      attempt = created;
      resumed = false;

      const { data: form } = await admin
        .from("psat_assessment_forms")
        .select("mode, blueprint")
        .eq("id", formId)
        .maybeSingle();
      formMeta = form;
      practiceTimed = !!(form?.blueprint?.timed);
      resolvedLevel = (form?.blueprint?.level as PsatLevel) || level;
    }

    const questions = await loadFormQuestions(admin, formId!, { includeKeys: false });
    if (!questions.length) {
      return NextResponse.json(
        { error: "Form has no questions. Import the PSAT bank and retry." },
        { status: 503 }
      );
    }

    const blueprintScope = formMeta?.blueprint?.scope;
    const isFullMock = resolvedMode === "mock" && blueprintScope === "full";
    if (isFullMock && questions.length < 98) {
      return NextResponse.json(
        {
          error: `Full mock incomplete (${questions.length}/98). Import the PSAT question bank and retry.`,
        },
        { status: 503 }
      );
    }

    const sections = Array.from(
      new Set(questions.map((q) => q.section))
    ) as PsatSectionKey[];

    let timerSecondsBySection: Record<string, number> = {};
    if (resolvedMode === "mock") {
      if (isFullMock) {
        timerSecondsBySection = { ...FULL_MOCK_TIMER_SECONDS };
      } else {
        const subject = (formMeta?.blueprint?.subject || sections[0]) as PsatSubjectKey;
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

    const payload: PsatStartResponse = {
      attemptId: attempt.id,
      formId: formId!,
      mode: resolvedMode,
      level: resolvedLevel,
      scope: scopeOut === "math" || scopeOut === "rw" || scopeOut === "full" ? scopeOut : isFullMock ? "full" : undefined,
      section: (attempt.module as PsatSectionKey) || startSection,
      sections,
      currentQuestionIndex: attempt.current_question_index ?? 0,
      answers: (attempt.answers as Record<string, string>) || {},
      sectionDurations: {
        ...EMPTY_DURATIONS,
        ...(attempt.module_durations || {}),
      },
      questions,
      resumed,
      timerSecondsBySection,
      practiceTimed,
    };

    return NextResponse.json(payload);
  } catch (e: any) {
    console.error("POST /api/psat/start", e);
    return NextResponse.json(
      { error: e?.message || "Failed to start PSAT assessment" },
      { status: 500 }
    );
  }
}
