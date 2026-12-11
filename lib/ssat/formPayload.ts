import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BANK_ASSET_TTL_LIVE_SECONDS,
  normalizeBankAssetPath,
} from "@/lib/bankAssets";
import type {
  SsatFormQuestion,
  SsatResourcePayload,
  SsatSectionKey,
  SsatWritingTaskPayload,
  SsatLevel,
} from "@/lib/ssat/types";

export async function signedAssetUrl(
  admin: SupabaseClient,
  assetPath: string | null | undefined,
  expiresIn = BANK_ASSET_TTL_LIVE_SECONDS
): Promise<string | null> {
  const path = normalizeBankAssetPath(assetPath);
  if (!path) return null;
  const { data, error } = await admin.storage
    .from("ssat-assets")
    .createSignedUrl(path, expiresIn);
  if (error) {
    console.error("ssat-assets signed URL failed:", path, error.message);
    return null;
  }
  return data?.signedUrl ?? null;
}

export async function loadFormQuestions(
  admin: SupabaseClient,
  formId: string,
  opts?: { includeKeys?: boolean; assetExpiresIn?: number }
): Promise<SsatFormQuestion[]> {
  const { data: items, error: itemsErr } = await admin
    .from("ssat_assessment_form_items")
    .select("question_id, version, section, position, marks")
    .eq("form_id", formId)
    .order("position", { ascending: true });

  if (itemsErr) throw itemsErr;
  if (!items?.length) return [];

  const pairs = items.map((i) => ({ question_id: i.question_id, version: i.version }));
  const questionIds = Array.from(new Set(pairs.map((p) => p.question_id)));

  const { data: questions, error: qErr } = await admin
    .from("ssat_questions")
    .select(
      "question_id, version, question, options, calculator_allowed, domain, topic, difficulty, subject_key, group_id"
    )
    .in("question_id", questionIds);

  if (qErr) throw qErr;

  const qMap = new Map(
    (questions ?? []).map((q) => [`${q.question_id}::${q.version}`, q])
  );

  const { data: links } = await admin
    .from("ssat_question_resource_links")
    .select("question_id, version, resource_id, sort_order")
    .in("question_id", questionIds);

  const relevantLinks = (links ?? []).filter((l) =>
    pairs.some((p) => p.question_id === l.question_id && p.version === l.version)
  );

  const resourceIds = Array.from(new Set(relevantLinks.map((l) => l.resource_id)));
  const { data: resources } = resourceIds.length
    ? await admin.from("ssat_resources").select("*").in("resource_id", resourceIds)
    : { data: [] as any[] };

  const resMap = new Map((resources ?? []).map((r) => [r.resource_id, r]));

  let answerMap = new Map<string, { correct_answer: string; explanation: string | null }>();
  if (opts?.includeKeys) {
    const { data: answers } = await admin
      .from("ssat_question_answers")
      .select("question_id, version, correct_answer, explanation")
      .in("question_id", questionIds);
    answerMap = new Map(
      (answers ?? [])
        .filter((a) =>
          pairs.some((p) => p.question_id === a.question_id && p.version === a.version)
        )
        .map((a) => [`${a.question_id}::${a.version}`, a])
    );
  }

  const out: SsatFormQuestion[] = [];

  for (const item of items) {
    const key = `${item.question_id}::${item.version}`;
    const q = qMap.get(key);
    if (!q || q.version !== item.version) continue;

    const itemLinks = relevantLinks
      .filter((l) => l.question_id === item.question_id && l.version === item.version)
      .sort((a, b) => a.sort_order - b.sort_order);

    const resourcesPayload: SsatResourcePayload[] = [];
    for (const link of itemLinks) {
      const r = resMap.get(link.resource_id);
      if (!r) continue;
      const signed = await signedAssetUrl(
        admin,
        r.asset_path,
        opts?.assetExpiresIn ?? BANK_ASSET_TTL_LIVE_SECONDS
      );
      resourcesPayload.push({
        resource_id: r.resource_id,
        type: r.type,
        title: r.title ?? null,
        body: r.body ?? null,
        alt_text: r.alt_text ?? null,
        signed_url: signed,
      });
    }

    const ans = answerMap.get(key);
    out.push({
      id: item.question_id,
      version: item.version,
      section: item.section as SsatSectionKey,
      question: q.question,
      options: Array.isArray(q.options) ? q.options : [],
      calculator_allowed: q.calculator_allowed ?? null,
      position: item.position,
      marks: Number(item.marks) || 1,
      domain: q.domain,
      topic: q.topic,
      difficulty: q.difficulty,
      group_id: q.group_id,
      resources: resourcesPayload,
      ...(ans
        ? { correctAnswer: ans.correct_answer, solution: ans.explanation ?? undefined }
        : {}),
    });
  }

  return out;
}

export async function loadWritingTaskForStudent(
  admin: SupabaseClient,
  level: SsatLevel,
  preferredTaskId?: string | null
): Promise<SsatWritingTaskPayload | null> {
  let query = admin
    .from("ssat_writing_tasks")
    .select(
      "task_id, title, level, minutes, choose, prompts, prompt, planning, asset_path, alt_text, resource_ids"
    )
    .eq("level", level)
    .eq("status", "published");

  if (preferredTaskId) {
    query = query.eq("task_id", preferredTaskId);
  }

  const { data, error } = await query.limit(preferredTaskId ? 1 : 20);
  if (error) throw error;
  const rows = data ?? [];
  if (!rows.length) return null;

  const row = preferredTaskId
    ? rows[0]
    : rows[Math.floor(Math.random() * rows.length)];

  const signed = await signedAssetUrl(admin, row.asset_path);
  const prompts = Array.isArray(row.prompts)
    ? row.prompts.map((p: any) => ({
        type: p?.type,
        text: String(p?.text || p || ""),
      }))
    : row.prompt
      ? [{ text: row.prompt }]
      : [];

  return {
    task_id: row.task_id,
    title: row.title ?? null,
    level: row.level as SsatLevel,
    minutes: Number(row.minutes) || 25,
    choose: Number(row.choose) || 1,
    prompts,
    prompt: row.prompt ?? null,
    planning: row.planning ?? null,
    alt_text: row.alt_text ?? null,
    signed_url: signed,
  };
}
