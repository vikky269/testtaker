import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DIAGNOSTIC_COUNTS,
  FULL_MOCK_SECTION,
  SINGLE_MOCK,
  splitDifficultyQuota,
  type ShsatDiagnosticOptions,
  type ShsatDifficulty,
  type ShsatLevel,
  type ShsatMode,
  type ShsatMockOptions,
  type ShsatPracticeOptions,
  type ShsatSectionKey,
  type ShsatSubjectKey,
} from "@/lib/shsat/types";

type PoolRow = {
  question_id: string;
  version: number;
  difficulty: string;
  marks: number;
  topic?: string | null;
  domain?: string | null;
  group_id?: string | null;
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

async function loadSubjectPool(
  admin: SupabaseClient,
  level: ShsatLevel,
  subject: ShsatSubjectKey,
  filters?: { difficulties?: ShsatDifficulty[] }
): Promise<PoolRow[]> {
  let q = admin
    .from("shsat_questions")
    .select("question_id, version, difficulty, marks, topic, domain, group_id")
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

/** Prefer keeping reading/editing groups intact when filling a quota. */
async function pickWithQuota(
  pool: PoolRow[],
  quota: { easy: number; intermediate: number; hard: number; total: number },
  excludeIds: Set<string>,
  opts?: { keepGroups?: boolean }
): Promise<PoolRow[]> {
  if (pool.length < quota.total) {
    throw new Error(
      `Insufficient questions: need ${quota.total}, have ${pool.length} after filters`
    );
  }

  const used = new Set<string>(excludeIds);
  const selected: PoolRow[] = [];

  const takeGroupIfNeeded = (seed: PoolRow) => {
    if (!opts?.keepGroups || !seed.group_id) return [seed];
    const siblings = pool.filter(
      (p) => p.group_id === seed.group_id && !used.has(p.question_id)
    );
    return siblings.length ? siblings : [seed];
  };

  const pickQuota = (difficulty: string, n: number) => {
    if (n <= 0) return;
    let need = n;
    while (need > 0) {
      const candidates = shuffle(
        pool.filter((p) => p.difficulty === difficulty && !used.has(p.question_id))
      );
      if (!candidates.length) break;
      const seed = candidates[0];
      const bundle = takeGroupIfNeeded(seed);
      for (const row of bundle) {
        if (used.has(row.question_id)) continue;
        selected.push(row);
        used.add(row.question_id);
        if (row.difficulty === difficulty) need--;
        if (selected.length >= quota.total) return;
        if (need <= 0 && !opts?.keepGroups) break;
      }
      if (!bundle.length) break;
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

  pickQuota("easy", quota.easy);
  pickQuota("intermediate", quota.intermediate);
  pickQuota("hard", quota.hard);

  if (selected.length < quota.total) {
    const fill = shuffle(pool.filter((p) => !used.has(p.question_id))).slice(
      0,
      quota.total - selected.length
    );
    selected.push(...fill);
  }

  if (selected.length > quota.total) {
    const grouped = new Map<string, PoolRow[]>();
    const singles: PoolRow[] = [];
    for (const row of selected) {
      if (row.group_id) {
        const g = grouped.get(row.group_id) || [];
        g.push(row);
        grouped.set(row.group_id, g);
      } else {
        singles.push(row);
      }
    }
    const kept: PoolRow[] = [];
    for (const [, rows] of grouped) {
      if (kept.length + rows.length <= quota.total) kept.push(...rows);
    }
    for (const row of singles) {
      if (kept.length >= quota.total) break;
      kept.push(row);
    }
    if (kept.length < quota.total) {
      for (const [, rows] of grouped) {
        for (const row of rows) {
          if (kept.some((k) => k.question_id === row.question_id)) continue;
          if (kept.length >= quota.total) break;
          kept.push(row);
        }
      }
    }
    return kept.slice(0, quota.total);
  }

  return selected.slice(0, quota.total);
}

async function priorExcludeIds(admin: SupabaseClient, userId: string): Promise<Set<string>> {
  const excludeIds = new Set<string>();
  const { data: priorAttempts } = await admin
    .from("shsat_attempts")
    .select("form_id")
    .eq("user_id", userId)
    .eq("status", "submitted")
    .not("form_id", "is", null);

  const priorFormIds = (priorAttempts ?? [])
    .map((a) => a.form_id)
    .filter(Boolean) as string[];

  if (priorFormIds.length) {
    const { data: priorItems } = await admin
      .from("shsat_assessment_form_items")
      .select("question_id")
      .in("form_id", priorFormIds);
    for (const row of priorItems ?? []) excludeIds.add(row.question_id);
  }
  return excludeIds;
}

async function insertForm(
  admin: SupabaseClient,
  userId: string,
  mode: ShsatMode,
  blueprint: unknown,
  itemsBySection: Partial<Record<ShsatSectionKey, PoolRow[]>>,
  sectionOrder: ShsatSectionKey[]
): Promise<{ formId: string; startSection: ShsatSectionKey }> {
  const { data: form, error: formErr } = await admin
    .from("shsat_assessment_forms")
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
    section: ShsatSectionKey;
    position: number;
    marks: number;
  }[] = [];

  let position = 0;
  let startSection: ShsatSectionKey = sectionOrder[0] || "ela";
  let first = true;

  for (const section of sectionOrder) {
    let rows = itemsBySection[section] || [];
    if (section === "ela") {
      // Keep reading/editing groups adjacent; shuffle groups as units.
      const byGroup = new Map<string, PoolRow[]>();
      const ungrouped: PoolRow[] = [];
      for (const row of rows) {
        if (row.group_id) {
          const g = byGroup.get(row.group_id) || [];
          g.push(row);
          byGroup.set(row.group_id, g);
        } else {
          ungrouped.push(row);
        }
      }
      rows = [
        ...shuffle(Array.from(byGroup.values())).flat(),
        ...shuffle(ungrouped),
      ];
    } else {
      rows = shuffle(rows);
    }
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

  const { error: itemsErr } = await admin.from("shsat_assessment_form_items").insert(items);
  if (itemsErr) throw itemsErr;

  return { formId: form.id, startSection };
}

function redistributeQuota(
  count: number,
  difficulties: ShsatDifficulty[]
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
  opts: ShsatPracticeOptions
) {
  const count = Math.min(50, Math.max(10, Math.round(Number(opts.count) || 20)));
  const subject = opts.subject;
  const level = opts.level;
  const difficulties =
    opts.difficulties?.length
      ? opts.difficulties
      : (["easy", "intermediate", "hard"] as ShsatDifficulty[]);

  const excludeIds = await priorExcludeIds(admin, userId);
  const pool = await loadSubjectPool(admin, level, subject, { difficulties });
  const quota = redistributeQuota(count, difficulties);
  const picked = await pickWithQuota(pool, quota, excludeIds, {
    keepGroups: subject === "ela",
  });
  const section: ShsatSectionKey = subject;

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
  opts: ShsatDiagnosticOptions
) {
  const excludeIds = await priorExcludeIds(admin, userId);
  const level = opts.level;
  const order: ShsatSectionKey[] = ["ela", "math"];
  const bySection: Partial<Record<ShsatSectionKey, PoolRow[]>> = {};

  for (const section of order) {
    const mod = DIAGNOSTIC_COUNTS[section];
    const pool = await loadSubjectPool(admin, level, mod.subject);
    bySection[section] = await pickWithQuota(
      pool,
      {
        easy: mod.easy,
        intermediate: mod.intermediate,
        hard: mod.hard,
        total: mod.total,
      },
      excludeIds,
      { keepGroups: section === "ela" }
    );
    for (const row of bySection[section]!) excludeIds.add(row.question_id);
  }

  return insertForm(
    admin,
    userId,
    "diagnostic",
    { level, scope: "diagnostic", modules: DIAGNOSTIC_COUNTS, expectedCount: 40 },
    bySection,
    order
  );
}

export async function assembleMockForm(
  admin: SupabaseClient,
  userId: string,
  opts: ShsatMockOptions
) {
  const excludeIds = await priorExcludeIds(admin, userId);
  const level = opts.level;

  if (opts.scope === "full") {
    const start = opts.startSubject === "math" ? "math" : "ela";
    const order: ShsatSectionKey[] =
      start === "math" ? ["math", "ela"] : ["ela", "math"];

    const bySection: Partial<Record<ShsatSectionKey, PoolRow[]>> = {};

    for (const section of order) {
      const mod = FULL_MOCK_SECTION[section];
      const pool = await loadSubjectPool(admin, level, mod.subject);
      bySection[section] = await pickWithQuota(
        pool,
        {
          easy: mod.easy,
          intermediate: mod.intermediate,
          hard: mod.hard,
          total: mod.total,
        },
        excludeIds,
        { keepGroups: section === "ela" }
      );
      for (const row of bySection[section]!) excludeIds.add(row.question_id);
    }

    return insertForm(
      admin,
      userId,
      "mock",
      {
        level,
        scope: "full",
        startSubject: start,
        modules: FULL_MOCK_SECTION,
        expectedCount: 100,
      },
      bySection,
      order
    );
  }

  const subject = opts.scope;
  const quota = SINGLE_MOCK[subject];
  const pool = await loadSubjectPool(admin, level, subject);
  const picked = await pickWithQuota(
    pool,
    {
      easy: quota.easy,
      intermediate: quota.intermediate,
      hard: quota.hard,
      total: quota.total,
    },
    excludeIds,
    { keepGroups: subject === "ela" }
  );
  const section: ShsatSectionKey = subject;

  return insertForm(
    admin,
    userId,
    "mock",
    { level, scope: "single", subject, ...quota },
    { [section]: picked },
    [section]
  );
}
