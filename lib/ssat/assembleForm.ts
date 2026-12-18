import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DIAGNOSTIC_COUNTS,
  ELEMENTARY_FULL_MOCK,
  MIDDLE_UPPER_FULL_MOCK,
  SINGLE_MOCK,
  isElementaryLevel,
  splitDifficultyQuota,
  type SsatDiagnosticOptions,
  type SsatDifficulty,
  type SsatLevel,
  type SsatMode,
  type SsatMockOptions,
  type SsatPracticeOptions,
  type SsatSectionKey,
  type SsatSubjectKey,
} from "@/lib/ssat/types";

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
  level: SsatLevel,
  subject: SsatSubjectKey,
  filters?: { difficulties?: SsatDifficulty[]; domain?: string }
): Promise<PoolRow[]> {
  let q = admin
    .from("ssat_questions")
    .select("question_id, version, difficulty, marks, topic, domain, group_id")
    .eq("level", level)
    .eq("subject_key", subject)
    .eq("status", "published")
    .eq("question_type", "single_choice");

  if (filters?.difficulties?.length) {
    q = q.in("difficulty", filters.difficulties);
  }
  if (filters?.domain) {
    q = q.eq("domain", filters.domain);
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

/** Prefer keeping reading passage groups intact when filling a quota. */
async function pickWithQuota(
  admin: SupabaseClient,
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
      if (opts?.keepGroups && need > 0 && bundle.length > need) {
        // Group may overshoot difficulty need; still keep intact for reading fidelity.
        need = Math.max(0, need);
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

  // If we overshot by taking full passage sets, trim lone non-group extras first.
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
    .from("ssat_attempts")
    .select("form_id")
    .eq("user_id", userId)
    .eq("status", "submitted")
    .not("form_id", "is", null);

  const priorFormIds = (priorAttempts ?? [])
    .map((a) => a.form_id)
    .filter(Boolean) as string[];

  if (priorFormIds.length) {
    const { data: priorItems } = await admin
      .from("ssat_assessment_form_items")
      .select("question_id")
      .in("form_id", priorFormIds);
    for (const row of priorItems ?? []) excludeIds.add(row.question_id);
  }
  return excludeIds;
}

async function insertForm(
  admin: SupabaseClient,
  userId: string,
  mode: SsatMode,
  blueprint: unknown,
  itemsBySection: Partial<Record<SsatSectionKey, PoolRow[]>>,
  sectionOrder: SsatSectionKey[]
): Promise<{ formId: string; startSection: SsatSectionKey }> {
  const { data: form, error: formErr } = await admin
    .from("ssat_assessment_forms")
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
    section: SsatSectionKey;
    position: number;
    marks: number;
  }[] = [];

  let position = 0;
  let startSection: SsatSectionKey = sectionOrder[0] || "quantitative";
  let first = true;
  for (const section of sectionOrder) {
    // Keep reading groups adjacent; shuffle groups as units for other sections.
    let rows = itemsBySection[section] || [];
    if (section === "reading") {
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
    } else if (section === "verbal") {
      const synonyms = rows.filter((r) => (r.domain || "").toLowerCase() === "synonyms");
      const analogies = rows.filter((r) => (r.domain || "").toLowerCase() === "analogies");
      const other = rows.filter(
        (r) =>
          (r.domain || "").toLowerCase() !== "synonyms" &&
          (r.domain || "").toLowerCase() !== "analogies"
      );
      rows = [...shuffle(synonyms), ...shuffle(analogies), ...shuffle(other)];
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

  const { error: itemsErr } = await admin.from("ssat_assessment_form_items").insert(items);
  if (itemsErr) throw itemsErr;

  return { formId: form.id, startSection };
}

function redistributeQuota(
  count: number,
  difficulties: SsatDifficulty[]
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

async function pickVerbalBalanced(
  admin: SupabaseClient,
  level: SsatLevel,
  total: number,
  excludeIds: Set<string>,
  split?: { synonyms: number; analogies: number }
) {
  const synN = split?.synonyms ?? Math.floor(total / 2);
  const anaN = split?.analogies ?? total - synN;
  const synPool = await loadSubjectPool(admin, level, "verbal", { domain: "Synonyms" });
  const anaPool = await loadSubjectPool(admin, level, "verbal", { domain: "Analogies" });
  const synQuota = { ...splitDifficultyQuota(synN), total: synN };
  const anaQuota = { ...splitDifficultyQuota(anaN), total: anaN };
  const syn = await pickWithQuota(admin, synPool, synQuota, excludeIds);
  for (const row of syn) excludeIds.add(row.question_id);
  const ana = await pickWithQuota(admin, anaPool, anaQuota, excludeIds);
  for (const row of ana) excludeIds.add(row.question_id);
  return [...syn, ...ana];
}

export async function assemblePracticeForm(
  admin: SupabaseClient,
  userId: string,
  opts: SsatPracticeOptions
) {
  const count = Math.min(50, Math.max(10, Math.round(Number(opts.count) || 20)));
  const subject = opts.subject;
  const level = opts.level;
  const difficulties =
    opts.difficulties?.length
      ? opts.difficulties
      : (["easy", "intermediate", "hard"] as SsatDifficulty[]);

  const excludeIds = await priorExcludeIds(admin, userId);
  const pool = await loadSubjectPool(admin, level, subject, { difficulties });
  const quota = redistributeQuota(count, difficulties);
  const picked = await pickWithQuota(admin, pool, quota, excludeIds, {
    keepGroups: subject === "reading",
  });
  const section: SsatSectionKey = subject;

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
  opts: SsatDiagnosticOptions
) {
  const excludeIds = await priorExcludeIds(admin, userId);
  const level = opts.level;
  const order = ["quantitative", "reading", "verbal"] as const;
  const bySection: Partial<Record<SsatSectionKey, PoolRow[]>> = {};

  for (const section of order) {
    const mod = DIAGNOSTIC_COUNTS[section];
    if (section === "verbal") {
      bySection[section] = await pickVerbalBalanced(
        admin,
        level,
        mod.total,
        excludeIds,
        { synonyms: 10, analogies: 10 }
      );
    } else {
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
        excludeIds,
        { keepGroups: section === "reading" }
      );
      for (const row of bySection[section]!) excludeIds.add(row.question_id);
    }
  }

  return insertForm(
    admin,
    userId,
    "diagnostic",
    {
      level,
      scope: "diagnostic",
      modules: DIAGNOSTIC_COUNTS,
      includeWriting: false,
      expectedCount: 48,
    },
    bySection,
    [...order]
  );
}

export async function assembleMockForm(
  admin: SupabaseClient,
  userId: string,
  opts: SsatMockOptions
) {
  const excludeIds = await priorExcludeIds(admin, userId);
  const level = opts.level;
  const includeWriting = opts.includeWriting !== false;

  if (opts.scope === "full") {
    if (isElementaryLevel(level)) {
      const bySection: Partial<Record<SsatSectionKey, PoolRow[]>> = {};
      const order = ["quantitative", "verbal", "reading"] as const;

      for (const section of order) {
        const mod = ELEMENTARY_FULL_MOCK[section];
        if (section === "verbal") {
          bySection[section] = await pickVerbalBalanced(
            admin,
            level,
            mod.total,
            excludeIds,
            { synonyms: 15, analogies: 15 }
          );
        } else {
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
            excludeIds,
            { keepGroups: section === "reading" }
          );
          for (const row of bySection[section]!) excludeIds.add(row.question_id);
        }
      }

      return insertForm(
        admin,
        userId,
        "mock",
        {
          level,
          scope: "full",
          modules: ELEMENTARY_FULL_MOCK,
          includeWriting,
          expectedCount: 88,
        },
        bySection,
        [...order]
      );
    }

    const bySection: Partial<Record<SsatSectionKey, PoolRow[]>> = {};
    const order: SsatSectionKey[] = ["quant1", "reading", "verbal", "quant2"];

    for (const section of ["quant1", "quant2"] as const) {
      const mod = MIDDLE_UPPER_FULL_MOCK[section];
      const pool = await loadSubjectPool(admin, level, "quantitative");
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

    {
      const mod = MIDDLE_UPPER_FULL_MOCK.reading;
      const pool = await loadSubjectPool(admin, level, "reading");
      bySection.reading = await pickWithQuota(
        admin,
        pool,
        {
          easy: mod.easy,
          intermediate: mod.intermediate,
          hard: mod.hard,
          total: mod.total,
        },
        excludeIds,
        { keepGroups: true }
      );
      for (const row of bySection.reading!) excludeIds.add(row.question_id);
    }

    {
      const mod = MIDDLE_UPPER_FULL_MOCK.verbal;
      bySection.verbal = await pickVerbalBalanced(
        admin,
        level,
        mod.total,
        excludeIds,
        {
          synonyms: mod.verbalSynonyms || 30,
          analogies: mod.verbalAnalogies || 30,
        }
      );
    }

    return insertForm(
      admin,
      userId,
      "mock",
      {
        level,
        scope: "full",
        modules: MIDDLE_UPPER_FULL_MOCK,
        includeWriting,
        expectedCount: 150,
      },
      bySection,
      order
    );
  }

  const subject = opts.scope;
  const quota = SINGLE_MOCK[subject];
  let picked: PoolRow[];
  if (subject === "verbal") {
    picked = await pickVerbalBalanced(admin, level, quota.total, excludeIds);
  } else {
    const pool = await loadSubjectPool(admin, level, subject);
    picked = await pickWithQuota(
      admin,
      pool,
      {
        easy: quota.easy,
        intermediate: quota.intermediate,
        hard: quota.hard,
        total: quota.total,
      },
      excludeIds,
      { keepGroups: subject === "reading" }
    );
  }
  const section: SsatSectionKey = subject;

  return insertForm(
    admin,
    userId,
    "mock",
    { level, scope: "single", subject, ...quota, includeWriting: false },
    { [section]: picked },
    [section]
  );
}
