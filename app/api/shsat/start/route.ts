import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/shsat/auth";
import {
  assembleDiagnosticForm,
  assembleMockForm,
  assemblePracticeForm,
} from "@/lib/shsat/assembleForm";
import { loadFormQuestions } from "@/lib/shsat/formPayload";
import {
  DIAGNOSTIC_TIMER_SECONDS,
  FULL_MOCK_TIMER_SECONDS,
  SINGLE_MOCK_TIMER_SECONDS,
  type ShsatLevel,
  type ShsatMode,
  type ShsatSectionKey,
  type ShsatStartResponse,
  type ShsatSubjectKey,
} from "@/lib/shsat/types";

const EMPTY_DURATIONS = {
  ela: 0,
  math: 0,
};

function practiceTimerSeconds(count: number, timed: boolean): number {
  if (!timed) return 0;
  return Math.max(600, count * 90);
}

const VALID_LEVELS: ShsatLevel[] = ["grade_8", "grade_9"];

function parseLevel(raw: unknown): ShsatLevel {
  return VALID_LEVELS.includes(raw as ShsatLevel)
    ? (raw as ShsatLevel)
    : "grade_8";
}

export async function POST(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const forceFresh = body?.fresh === true;
    const mode: ShsatMode =
      body?.mode === "practice"
        ? "practice"
        : body?.mode === "diagnostic"
          ? "diagnostic"
          : "mock";
    const level = parseLevel(
      body?.level || body?.practice?.level || body?.mock?.level || body?.diagnostic?.level
    );

    const admin = getSupabaseAdmin();

    const { data: inProgressRows } = await admin
      .from("shsat_attempts")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "in_progress")
      .order("updated_at", { ascending: false });

    const rows = inProgressRows ?? [];
    let attempt = rows[0] ?? null;

    if (rows.length > 1) {
      const extraIds = rows.slice(1).map((r) => r.id);
      await admin
        .from("shsat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .in("id", extraIds);
    }

    let formMeta: { mode?: string; blueprint?: any } | null = null;
    if (attempt?.form_id) {
      const { data: form } = await admin
        .from("shsat_assessment_forms")
        .select("id, mode, blueprint")
        .eq("id", attempt.form_id)
        .maybeSingle();
      formMeta = form;
    }

    if (forceFresh && attempt?.id) {
      await admin
        .from("shsat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .eq("id", attempt.id);
      attempt = null;
      formMeta = null;
    }

    let resumed = false;
    let formId: string | null = attempt?.form_id ?? null;
    let startSection: ShsatSectionKey =
      (attempt?.module as ShsatSectionKey) || "ela";
    let practiceTimed = false;
    let resolvedMode: ShsatMode = mode;
    let resolvedLevel: ShsatLevel = level;

    if (attempt && formId) {
      resumed = true;
      practiceTimed = !!(formMeta?.blueprint?.timed);
      resolvedMode = (formMeta?.mode as ShsatMode) || mode;
      resolvedLevel = parseLevel(formMeta?.blueprint?.level || level);
    } else {
      if (attempt?.id && !formId) {
        await admin
          .from("shsat_attempts")
          .update({ status: "submitted", updated_at: new Date().toISOString() })
          .eq("id", attempt.id);
        attempt = null;
      }

      let assembled: { formId: string; startSection: ShsatSectionKey };
      resolvedMode = mode;

      if (mode === "practice") {
        const subjectRaw = body?.practice?.subject || "math";
        const subject = (
          ["math", "ela"].includes(subjectRaw) ? subjectRaw : "math"
        ) as ShsatSubjectKey;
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
        const scope = (
          ["math", "ela"].includes(scopeRaw) ? scopeRaw : "full"
        ) as "full" | ShsatSubjectKey;
        const startSubjectRaw = body?.mock?.startSubject || "ela";
        const startSubject = (
          ["math", "ela"].includes(startSubjectRaw) ? startSubjectRaw : "ela"
        ) as ShsatSubjectKey;
        assembled = await assembleMockForm(admin, user.id, {
          level,
          scope,
          startSubject: scope === "full" ? startSubject : undefined,
        });
      }

      formId = assembled.formId;
      startSection = assembled.startSection;

      const { data: created, error: createErr } = await admin
        .from("shsat_attempts")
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
        console.error("SHSAT attempt create failed:", createErr);
        return NextResponse.json(
          { error: createErr?.message || "Could not start attempt" },
          { status: 500 }
        );
      }
      attempt = created;
      resumed = false;

      const { data: form } = await admin
        .from("shsat_assessment_forms")
        .select("mode, blueprint")
        .eq("id", formId)
        .maybeSingle();
      formMeta = form;
      practiceTimed = !!(form?.blueprint?.timed);
      resolvedLevel = parseLevel(form?.blueprint?.level || level);
    }

    const questions = await loadFormQuestions(admin, formId!, { includeKeys: false });
    if (!questions.length) {
      return NextResponse.json(
        { error: "Form has no questions. Import the SHSAT bank and retry." },
        { status: 503 }
      );
    }

    const blueprintScope = formMeta?.blueprint?.scope;
    const isFullMock = resolvedMode === "mock" && blueprintScope === "full";
    const expected = Number(formMeta?.blueprint?.expectedCount) || 0;
    if (isFullMock && expected && questions.length < expected) {
      return NextResponse.json(
        {
          error: `Full mock incomplete (${questions.length}/${expected}). Import the SHSAT question bank and retry.`,
        },
        { status: 503 }
      );
    }

    const sections = Array.from(
      new Set(questions.map((q) => q.section))
    ) as ShsatSectionKey[];

    let timerSecondsBySection: Record<string, number> = {};
    if (resolvedMode === "mock") {
      if (isFullMock) {
        timerSecondsBySection = { ...FULL_MOCK_TIMER_SECONDS };
      } else {
        const subject = (formMeta?.blueprint?.subject || sections[0]) as ShsatSubjectKey;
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
          ? ((formMeta?.blueprint?.subject as ShsatSubjectKey) || "math")
          : ["math", "ela"].includes(blueprintScope)
            ? (blueprintScope as ShsatSubjectKey)
            : undefined;

    const payload: ShsatStartResponse = {
      attemptId: attempt.id,
      formId: formId!,
      mode: resolvedMode,
      level: resolvedLevel,
      scope:
        scopeOut === "full" || scopeOut === "math" || scopeOut === "ela"
          ? scopeOut
          : isFullMock
            ? "full"
            : undefined,
      section: (attempt.module as ShsatSectionKey) || startSection,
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
    console.error("POST /api/shsat/start", e);
    return NextResponse.json(
      { error: e?.message || "Failed to start SHSAT assessment" },
      { status: 500 }
    );
  }
}
