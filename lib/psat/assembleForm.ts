import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DIAGNOSTIC_COUNTS,
  FULL_MOCK_MODULES,
  SINGLE_MOCK,
  splitDifficultyQuota,
  type PsatDiagnosticOptions,
  type PsatDifficulty,
  type PsatLevel,
  type PsatMode,
  type PsatMockOptions,
  type PsatPracticeOptions,
  type PsatSectionKey,
  type PsatSubjectKey,
} from "@/lib/psat/types";

type PoolRow = {
  question_id: string;
  version: number;
  difficulty: string;
  marks: number;
  topic?: string | null;
};

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function takeByDifficulty(
  pool: PoolRow[],
  difficulty: string,
  n: number,
  used: Set<string>
): PoolRow[] {
  const candidates = shuffle(
    pool.filter((p) => p.difficulty === difficulty && !used.has(p.question_id))
  );
  const picked = candidates.slice(0, n);
  for (const p of picked) used.add(p.question_id);
  return picked;
}

async function linkedQuestionIds(
  admin: SupabaseClient,
  questionId: string,
  version: number
): Promise<string[]> {
  const { data: links } = await admin
    .from("psat_question_resource_links")
    .select("resource_id")
    .eq("question_id", questionId)
    .eq("version", version);

  if (!links?.length) return [];

  const resourceIds = links.map((l) => l.resource_id);
  const { data: siblings } = await admin
    .from("psat_question_resource_links")
    .select("question_id, version")
    .in("resource_id", resourceIds);

  return Array.from(new Set((siblings ?? []).map((s) => s.question_id)));
}

async function loadSubjectPool(
  admin: SupabaseClient,
  level: PsatLevel,
  subject: PsatSubjectKey,
  filters?: { difficulties?: PsatDifficulty[] }
): Promise<PoolRow[]> {
  let q = admin
    .from("psat_questions")
    .select("question_id, version, difficulty, marks, topic")
    .eq("level", level)
    .eq("subject_key", subject)
    .eq("status", "published")
    .eq("question_type", "single_choice");

  if (filters?.difficulties?.length) {
    q = q.in("difficulty", filters.difficulties);
  }

  const { data, error } = await q;
  if (error) throw error;

  const latest = new Map<string, PoolRow>();
  for (const row of (data ?? []) as PoolRow[]) {
    const prev = latest.get(row.question_id);
    if (!prev || row.version > prev.version) latest.set(row.question_id, row);
  }
  return Array.from(latest.values());
}

async function pickWithQuota(
  admin: SupabaseClient,
  pool: PoolRow[],
  quota: { easy: number; intermediate: number; hard: number; total: number },
  excludeIds: Set<string>
): Promise<PoolRow[]> {
  if (pool.length < quota.total) {
    throw new Error(
      `Insufficient questions: need ${quota.total}, have ${pool.length} after filters`
    );
  }

  const used = new Set<string>(excludeIds);
  const selected: PoolRow[] = [];

  const pickQuota = async (difficulty: string, n: number) => {
    if (n <= 0) return;
    let need = n;
    for (const sel of [...selected]) {
      if (need <= 0) break;
      const siblings = await linkedQuestionIds(admin, sel.question_id, sel.version);
      const siblingRows = shuffle(
        pool.filter(
          (p) =>
            siblings.includes(p.question_id) &&
            p.difficulty === difficulty &&
            !used.has(p.question_id)
        )
      );
      for (const row of siblingRows) {
        if (need <= 0) break;
        selected.push(row);
        used.add(row.question_id);
        need--;
      }
    }
    if (need > 0) {
      const more = takeByDifficulty(pool, difficulty, need, used);
      if (more.length < need) {
        const fallback = shuffle(pool.filter((p) => !used.has(p.question_id))).slice(
          0,
          need - more.length
        );
        for (const f of fallback) used.add(f.question_id);
        selected.push(...more, ...fallback);
      } else {
        selected.push(...more);
      }
    }
  };

  await pickQuota("easy", quota.easy);
  await pickQuota("intermediate", quota.intermediate);
  await pickQuota("hard", quota.hard);

  if (selected.length < quota.total) {
    const fill = shuffle(pool.filter((p) => !used.has(p.question_id))).slice(
      0,
      quota.total - selected.length
    );
    selected.push(...fill);
  }

  return selected.slice(0, quota.total);
}

async function priorExcludeIds(admin: SupabaseClient, userId: string): Promise<Set<string>> {
  const excludeIds = new Set<string>();
  const { data: priorAttempts } = await admin
    .from("psat_attempts")
    .select("form_id")
    .eq("user_id", userId)
    .eq("status", "submitted")
    .not("form_id", "is", null);

  const priorFormIds = (priorAttempts ?? [])
    .map((a) => a.form_id)
    .filter(Boolean) as string[];

  if (priorFormIds.length) {
    const { data: priorItems } = await admin
      .from("psat_assessment_form_items")
      .select("question_id")
      .in("form_id", priorFormIds);
    for (const row of priorItems ?? []) excludeIds.add(row.question_id);
  }
  return excludeIds;
}

async function insertForm(
  admin: SupabaseClient,
  userId: string,
  mode: PsatMode,
  blueprint: unknown,
  itemsBySection: Partial<Record<PsatSectionKey, PoolRow[]>>,
  sectionOrder: PsatSectionKey[]
): Promise<{ formId: string; startSection: PsatSectionKey }> {
  const { data: form, error: formErr } = await admin
    .from("psat_assessment_forms")
    .insert({
      mode,
      blueprint,
      status: "active",
      created_by: userId,
    })
    .select("id")
    .single();

  if (formErr || !form) throw formErr || new Error("Could not create form");

  const items: {
    form_id: string;
    question_id: string;
    version: number;
    section: PsatSectionKey;
    position: number;
    marks: number;
  }[] = [];

  let position = 0;
  let startSection: PsatSectionKey = sectionOrder[0] || "rw1";
  let first = true;
  for (const section of sectionOrder) {
    const rows = shuffle(itemsBySection[section] || []);
    if (!rows.length) continue;
    if (first) {
      startSection = section;
      first = false;
    }
    for (const row of rows) {
      items.push({
        form_id: form.id,
        question_id: row.question_id,
        version: row.version,
        section,
        position: position++,
        marks: Number(row.marks) || 1,
      });
    }
  }

  if (!items.length) throw new Error("No items assembled for form");

  const { error: itemsErr } = await admin.from("psat_assessment_form_items").insert(items);
  if (itemsErr) throw itemsErr;

  return { formId: form.id, startSection };
}

function redistributeQuota(
  count: number,
  difficulties: PsatDifficulty[]
): { easy: number; intermediate: number; hard: number; total: number } {
  const split = splitDifficultyQuota(count);
  if (difficulties.length === 1) {
    return {
      easy: difficulties[0] === "easy" ? count : 0,
      intermediate: difficulties[0] === "intermediate" ? count : 0,
      hard: difficulties[0] === "hard" ? count : 0,
      total: count,
    };
  }
  if (difficulties.length === 2) {
    const a = Math.floor(count / 2);
    const b = count - a;
    const quota = {
      easy: difficulties.includes("easy") ? a : 0,
      intermediate: difficulties.includes("intermediate")
        ? difficulties.includes("easy")
          ? b
          : a
        : 0,
      hard: difficulties.includes("hard") ? b : 0,
      total: count,
    };
    const sum = quota.easy + quota.intermediate + quota.hard;
    if (sum !== count) quota.hard += count - sum;
    return quota;
  }
  return { ...split, total: count };
}

export async function assemblePracticeForm(
  admin: SupabaseClient,
  userId: string,
  opts: PsatPracticeOptions
) {
  const count = Math.min(50, Math.max(10, Math.round(Number(opts.count) || 20)));
  const subject = opts.subject;
  const level = opts.level;
  const difficulties =
    opts.difficulties?.length
      ? opts.difficulties
      : (["easy", "intermediate", "hard"] as PsatDifficulty[]);

  const excludeIds = await priorExcludeIds(admin, userId);
  const pool = await loadSubjectPool(admin, level, subject, { difficulties });
  const quota = redistributeQuota(count, difficulties);
  const picked = await pickWithQuota(admin, pool, quota, excludeIds);
  const section: PsatSectionKey = subject;

  return insertForm(
    admin,
    userId,
    "practice",
    {
      level,
      subject,
      count,
      difficulties,
      timed: !!opts.timed,
      scope: "practice",
    },
    { [section]: picked },
    [section]
  );
}

export async function assembleDiagnosticForm(
  admin: SupabaseClient,
  userId: string,
  opts: PsatDiagnosticOptions
) {
  const excludeIds = await priorExcludeIds(admin, userId);
  const level = opts.level;
  const order = ["rw", "math"] as const;
  const bySection: Partial<Record<PsatSectionKey, PoolRow[]>> = {};

  for (const section of order) {
    const mod = DIAGNOSTIC_COUNTS[section];
    const pool = await loadSubjectPool(admin, level, mod.subject);
    bySection[section] = await pickWithQuota(
      admin,
      pool,
      {
        easy: mod.easy,
        intermediate: mod.intermediate,
        hard: mod.hard,
        total: mod.total,
      },
      excludeIds
    );
    for (const row of bySection[section]!) excludeIds.add(row.question_id);
  }

  return insertForm(
    admin,
    userId,
    "diagnostic",
    { level, scope: "diagnostic", modules: DIAGNOSTIC_COUNTS, expectedCount: 30 },
    bySection,
    [...order]
  );
}

export async function assembleMockForm(
  admin: SupabaseClient,
  userId: string,
  opts: PsatMockOptions
) {
  const excludeIds = await priorExcludeIds(admin, userId);
  const level = opts.level;

  if (opts.scope === "full") {
    const bySection: Partial<Record<PsatSectionKey, PoolRow[]>> = {};
    const order: PsatSectionKey[] = ["rw1", "rw2", "math1", "math2"];

    // Draw RW modules from the same RW pool without reuse across modules
    const rwPool = await loadSubjectPool(admin, level, "rw");
    for (const section of ["rw1", "rw2"] as const) {
      const mod = FULL_MOCK_MODULES[section];
      bySection[section] = await pickWithQuota(
        admin,
        rwPool,
        {
          easy: mod.easy,
          intermediate: mod.intermediate,
          hard: mod.hard,
          total: mod.total,
        },
        excludeIds
      );
      for (const row of bySection[section]!) excludeIds.add(row.question_id);
    }

    const mathPool = await loadSubjectPool(admin, level, "math");
    for (const section of ["math1", "math2"] as const) {
      const mod = FULL_MOCK_MODULES[section];
      bySection[section] = await pickWithQuota(
        admin,
        mathPool,
        {
          easy: mod.easy,
          intermediate: mod.intermediate,
          hard: mod.hard,
          total: mod.total,
        },
        excludeIds
      );
      for (const row of bySection[section]!) excludeIds.add(row.question_id);
    }

    return insertForm(
      admin,
      userId,
      "mock",
      { level, scope: "full", modules: FULL_MOCK_MODULES },
      bySection,
      order
    );
  }

  const subject = opts.scope;
  const quota = SINGLE_MOCK[subject];
  const pool = await loadSubjectPool(admin, level, subject);
  const picked = await pickWithQuota(
    admin,
    pool,
    {
      easy: quota.easy,
      intermediate: quota.intermediate,
      hard: quota.hard,
      total: quota.total,
    },
    excludeIds
  );
  const section: PsatSectionKey = subject;

  return insertForm(
    admin,
    userId,
    "mock",
    { level, scope: "single", subject, ...quota },
    { [section]: picked },
    [section]
  );
}
