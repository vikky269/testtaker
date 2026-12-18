import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { requireUser } from "@/lib/ssat/auth";
import {
  assembleDiagnosticForm,
  assembleMockForm,
  assemblePracticeForm,
} from "@/lib/ssat/assembleForm";
import { loadFormQuestions, loadWritingTaskForStudent } from "@/lib/ssat/formPayload";
import {
  DIAGNOSTIC_TIMER_SECONDS,
  ELEMENTARY_FULL_TIMER_SECONDS,
  MIDDLE_UPPER_FULL_TIMER_SECONDS,
  SINGLE_MOCK_TIMER_SECONDS,
  WRITING_MINUTES,
  isElementaryLevel,
  type SsatLevel,
  type SsatMode,
  type SsatSectionKey,
  type SsatStartResponse,
  type SsatSubjectKey,
} from "@/lib/ssat/types";

const EMPTY_DURATIONS = {
  quant1: 0,
  quant2: 0,
  quantitative: 0,
  reading: 0,
  verbal: 0,
  writing: 0,
};

function practiceTimerSeconds(count: number, timed: boolean): number {
  if (!timed) return 0;
  return Math.max(600, count * 90);
}

const VALID_LEVELS: SsatLevel[] = [
  "elementary_3",
  "elementary_4",
  "middle",
  "upper",
];

function parseLevel(raw: unknown): SsatLevel {
  return VALID_LEVELS.includes(raw as SsatLevel)
    ? (raw as SsatLevel)
    : "middle";
}

export async function POST(req: NextRequest) {
  try {
    const { user, error: authError } = await requireUser(req);
    if (!user) {
      return NextResponse.json({ error: authError || "Unauthorized" }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const forceFresh = body?.fresh === true;
    const mode: SsatMode =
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
      .from("ssat_attempts")
      .select("*")
      .eq("user_id", user.id)
      .eq("status", "in_progress")
      .order("updated_at", { ascending: false });

    const rows = inProgressRows ?? [];
    let attempt = rows[0] ?? null;

    if (rows.length > 1) {
      const extraIds = rows.slice(1).map((r) => r.id);
      await admin
        .from("ssat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .in("id", extraIds);
    }

    let formMeta: { mode?: string; blueprint?: any } | null = null;
    if (attempt?.form_id) {
      const { data: form } = await admin
        .from("ssat_assessment_forms")
        .select("id, mode, blueprint")
        .eq("id", attempt.form_id)
        .maybeSingle();
      formMeta = form;
    }

    if (forceFresh && attempt?.id) {
      await admin
        .from("ssat_attempts")
        .update({ status: "submitted", updated_at: new Date().toISOString() })
        .eq("id", attempt.id);
      attempt = null;
      formMeta = null;
    }

    let resumed = false;
    let formId: string | null = attempt?.form_id ?? null;
    let startSection: SsatSectionKey =
      (attempt?.module as SsatSectionKey) || "quantitative";
    let practiceTimed = false;
    let resolvedMode: SsatMode = mode;
    let resolvedLevel: SsatLevel = level;
    let writingTaskId: string | null = attempt?.writing_task_id ?? null;

    if (attempt && formId) {
      resumed = true;
      practiceTimed = !!(formMeta?.blueprint?.timed);
      resolvedMode = (formMeta?.mode as SsatMode) || mode;
      resolvedLevel = parseLevel(formMeta?.blueprint?.level || level);
    } else {
      if (attempt?.id && !formId) {
        await admin
          .from("ssat_attempts")
          .update({ status: "submitted", updated_at: new Date().toISOString() })
          .eq("id", attempt.id);
        attempt = null;
      }

      let assembled: { formId: string; startSection: SsatSectionKey };
      resolvedMode = mode;

      if (mode === "practice") {
        const subjectRaw = body?.practice?.subject || "quantitative";
        const subject = (
          ["quantitative", "reading", "verbal"].includes(subjectRaw)
            ? subjectRaw
            : "quantitative"
        ) as SsatSubjectKey;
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
        writingTaskId = null;
        assembled = await assembleDiagnosticForm(admin, user.id, { level });
      } else {
        const scopeRaw = body?.mock?.scope || "full";
        const scope = (
          ["quantitative", "reading", "verbal"].includes(scopeRaw)
            ? scopeRaw
            : "full"
        ) as "full" | SsatSubjectKey;
        // Prefer explicit writing / includeWriting flags from the client (URL writing=1).
        const writingFlag = body?.mock?.writing ?? body?.mock?.includeWriting;
        const includeWriting =
          scope === "full" &&
          (writingFlag === true ||
            writingFlag === 1 ||
            writingFlag === "1" ||
            writingFlag === undefined);
        assembled = await assembleMockForm(admin, user.id, {
          level,
          scope,
          includeWriting,
        });

        if (includeWriting) {
          const task = await loadWritingTaskForStudent(admin, level);
          writingTaskId = task?.task_id ?? null;
        }
      }

      formId = assembled.formId;
      startSection = assembled.startSection;

      const { data: created, error: createErr } = await admin
        .from("ssat_attempts")
        .insert({
          user_id: user.id,
          status: "in_progress",
          form_id: formId,
          module: startSection,
          current_question_index: 0,
          answers: {},
          module_durations: EMPTY_DURATIONS,
          writing_task_id: writingTaskId,
          writing_response: null,
        })
        .select("*")
        .single();

      if (createErr || !created) {
        console.error("SSAT attempt create failed:", createErr);
        return NextResponse.json(
          { error: createErr?.message || "Could not start attempt" },
          { status: 500 }
        );
      }
      attempt = created;
      resumed = false;

      const { data: form } = await admin
        .from("ssat_assessment_forms")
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
        { error: "Form has no questions. Import the SSAT bank and retry." },
        { status: 503 }
      );
    }

    const blueprintScope = formMeta?.blueprint?.scope;
    const isFullMock = resolvedMode === "mock" && blueprintScope === "full";
    const expected = Number(formMeta?.blueprint?.expectedCount) || 0;
    if (isFullMock && expected && questions.length < expected) {
      return NextResponse.json(
        {
          error: `Full mock incomplete (${questions.length}/${expected}). Import the SSAT question bank and retry.`,
        },
        { status: 503 }
      );
    }

    const sections = Array.from(
      new Set(questions.map((q) => q.section))
    ) as SsatSectionKey[];

    let timerSecondsBySection: Record<string, number> = {};
    if (resolvedMode === "mock") {
      if (isFullMock) {
        timerSecondsBySection = isElementaryLevel(resolvedLevel)
          ? { ...ELEMENTARY_FULL_TIMER_SECONDS }
          : { ...MIDDLE_UPPER_FULL_TIMER_SECONDS };
      } else {
        const subject = (formMeta?.blueprint?.subject || sections[0]) as SsatSubjectKey;
        const secs = SINGLE_MOCK_TIMER_SECONDS[subject] || 0;
        for (const s of sections) timerSecondsBySection[s] = secs;
      }
      if (formMeta?.blueprint?.includeWriting !== false && writingTaskId) {
        timerSecondsBySection.writing =
          (isElementaryLevel(resolvedLevel)
            ? WRITING_MINUTES.elementary
            : WRITING_MINUTES.middle_upper) * 60;
      }
    } else if (resolvedMode === "diagnostic") {
      timerSecondsBySection = { ...DIAGNOSTIC_TIMER_SECONDS };
    } else {
      const count = questions.length;
      const secs = practiceTimerSeconds(count, practiceTimed);
      for (const s of sections) timerSecondsBySection[s] = secs;
    }

    const writingTask =
      resolvedMode !== "diagnostic" &&
      (writingTaskId || formMeta?.blueprint?.includeWriting)
        ? await loadWritingTaskForStudent(
            admin,
            resolvedLevel,
            writingTaskId || undefined
          )
        : null;

    const scopeOut =
      blueprintScope === "full"
        ? "full"
        : blueprintScope === "single"
          ? ((formMeta?.blueprint?.subject as SsatSubjectKey) || "quantitative")
          : ["quantitative", "reading", "verbal"].includes(blueprintScope)
            ? (blueprintScope as SsatSubjectKey)
            : undefined;

    const payload: SsatStartResponse = {
      attemptId: attempt.id,
      formId: formId!,
      mode: resolvedMode,
      level: resolvedLevel,
      scope:
        scopeOut === "full" ||
        scopeOut === "quantitative" ||
        scopeOut === "reading" ||
        scopeOut === "verbal"
          ? scopeOut
          : isFullMock
            ? "full"
            : undefined,
      section: (attempt.module as SsatSectionKey) || startSection,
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
      writingTask,
      writingResponse: attempt.writing_response ?? null,
    };

    return NextResponse.json(payload);
  } catch (e: any) {
    console.error("POST /api/ssat/start", e);
    return NextResponse.json(
      { error: e?.message || "Failed to start SSAT assessment" },
      { status: 500 }
    );
  }
}
