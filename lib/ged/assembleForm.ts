import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DIAGNOSTIC_COUNTS,
  MOCK_COUNTS,
  splitDifficultyQuota,
  type GedDifficulty,
  type GedMode,
  type GedMockOptions,
  type GedPracticeOptions,
  type GedSectionKey,
} from "@/lib/ged/types";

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
    .from("ged_question_resource_links")
    .select("resource_id")
    .eq("question_id", questionId)
    .eq("version", version);

  if (!links?.length) return [];

  const resourceIds = links.map((l) => l.resource_id);
  const { data: siblings } = await admin
    .from("ged_question_resource_links")
    .select("question_id, version")
    .in("resource_id", resourceIds);

  return Array.from(new Set((siblings ?? []).map((s) => s.question_id)));
}

async function loadSectionPool(
  admin: SupabaseClient,
  section: GedSectionKey,
  filters?: { topics?: string[]; difficulties?: GedDifficulty[] }
): Promise<PoolRow[]> {
  let q = admin
    .from("ged_questions")
    .select("question_id, version, difficulty, marks, topic")
    .eq("section", section)
    .eq("status", "published")
    .eq("question_type", "single_choice");

  if (filters?.topics?.length) {
    q = q.in("topic", filters.topics);
  }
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
    .from("ged_attempts")
    .select("form_id")
    .eq("user_id", userId)
    .eq("status", "submitted")
    .not("form_id", "is", null);

  const priorFormIds = (priorAttempts ?? [])
    .map((a) => a.form_id)
    .filter(Boolean) as string[];

  if (priorFormIds.length) {
    const { data: priorItems } = await admin
      .from("ged_assessment_form_items")
      .select("question_id")
      .in("form_id", priorFormIds);
    for (const row of priorItems ?? []) excludeIds.add(row.question_id);
  }
  return excludeIds;
}

async function insertForm(
  admin: SupabaseClient,
  userId: string,
  mode: GedMode,
  blueprint: unknown,
  itemsBySection: Partial<Record<GedSectionKey, PoolRow[]>>
): Promise<{ formId: string; startSection: GedSectionKey }> {
  const { data: form, error: formErr } = await admin
    .from("ged_assessment_forms")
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
    section: GedSectionKey;
    position: number;
    marks: number;
  }[] = [];

  let position = 0;
  let startSection: GedSectionKey = "math";
  const order: GedSectionKey[] = ["math", "rla", "science", "social"];
  let first = true;
  for (const section of order) {
    // Random presentation order within each section (selection still respects difficulty quotas)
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

  const { error: itemsErr } = await admin.from("ged_assessment_form_items").insert(items);
  if (itemsErr) throw itemsErr;

  return { formId: form.id, startSection };
}

export async function assembleDiagnosticForm(admin: SupabaseClient, userId: string) {
  const excludeIds = await priorExcludeIds(admin, userId);
  const bySection: Partial<Record<GedSectionKey, PoolRow[]>> = {};
  for (const section of ["math", "rla", "science", "social"] as GedSectionKey[]) {
    const pool = await loadSectionPool(admin, section);
    bySection[section] = await pickWithQuota(
      admin,
      pool,
      DIAGNOSTIC_COUNTS[section],
      excludeIds
    );
    for (const row of bySection[section]!) excludeIds.add(row.question_id);
  }
  return insertForm(admin, userId, "diagnostic", DIAGNOSTIC_COUNTS, bySection);
}

export async function assemblePracticeForm(
  admin: SupabaseClient,
  userId: string,
  opts: GedPracticeOptions
) {
  const count = Math.min(50, Math.max(10, Math.round(Number(opts.count) || 20)));
  const section = opts.section;
  const difficulties =
    opts.difficulties?.length ? opts.difficulties : (["easy", "intermediate", "hard"] as GedDifficulty[]);

  const excludeIds = await priorExcludeIds(admin, userId);
  const pool = await loadSectionPool(admin, section, {
    topics: opts.topics?.length ? opts.topics : undefined,
    difficulties,
  });

  // If topic filter too tight, relax topics but keep section/difficulty
  let workingPool = pool;
  if (workingPool.length < count && opts.topics?.length) {
    workingPool = await loadSectionPool(admin, section, { difficulties });
  }

  const split = splitDifficultyQuota(count);
  // If user restricted difficulties, redistribute across allowed only
  let quota = { ...split, total: count };
  if (difficulties.length === 1) {
    quota = {
      easy: difficulties[0] === "easy" ? count : 0,
      intermediate: difficulties[0] === "intermediate" ? count : 0,
      hard: difficulties[0] === "hard" ? count : 0,
      total: count,
    };
  } else if (difficulties.length === 2) {
    const a = Math.floor(count / 2);
    const b = count - a;
    quota = {
      easy: difficulties.includes("easy") ? a : 0,
      intermediate: difficulties.includes("intermediate")
        ? difficulties.includes("easy")
          ? b
          : a
        : 0,
      hard: difficulties.includes("hard") ? b : 0,
      total: count,
    };
    // normalize
    const sum = quota.easy + quota.intermediate + quota.hard;
    if (sum !== count) quota.hard += count - sum;
  }

  const picked = await pickWithQuota(admin, workingPool, quota, excludeIds);
  return insertForm(
    admin,
    userId,
    "practice",
    { section, count, topics: opts.topics || [], difficulties, timed: !!opts.timed },
    { [section]: picked }
  );
}

export async function assembleMockForm(
  admin: SupabaseClient,
  userId: string,
  opts: GedMockOptions
) {
  const excludeIds = await priorExcludeIds(admin, userId);

  // Full mock: all 4 subjects, official counts, sequential sections
  if (opts.section === "all") {
    const bySection: Partial<Record<GedSectionKey, PoolRow[]>> = {};
    for (const section of ["math", "rla", "science", "social"] as GedSectionKey[]) {
      const pool = await loadSectionPool(admin, section);
      bySection[section] = await pickWithQuota(
        admin,
        pool,
        MOCK_COUNTS[section],
        excludeIds
      );
      for (const row of bySection[section]!) excludeIds.add(row.question_id);
    }
    return insertForm(
      admin,
      userId,
      "mock",
      { scope: "full", section: "all", counts: MOCK_COUNTS },
      bySection
    );
  }

  const section = opts.section;
  const quota = MOCK_COUNTS[section];
  const pool = await loadSectionPool(admin, section);
  const picked = await pickWithQuota(admin, pool, quota, excludeIds);
  return insertForm(
    admin,
    userId,
    "mock",
    { scope: "single", section, ...quota },
    { [section]: picked }
  );
}
