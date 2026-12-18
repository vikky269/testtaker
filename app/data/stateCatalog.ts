import catalogJson from "./state_catalog.json";

export type StateCode = "NY" | "NJ" | "MD" | "OH" | "GA" | "TX";
export type SelectionType = "grade" | "course" | "graduation";

export type StateBank = {
  bank: string;
  state: StateCode;
  exam: string;
  selection_type: SelectionType;
  grade: number | null;
  subject: string;
  label: string;
  cycle: string;
  target: number;
  easy: number;
  intermediate: number;
  hard: number;
  status: "planned" | "published" | string;
};

export const STATE_LABELS: Record<StateCode, string> = {
  NY: "New York",
  NJ: "New Jersey",
  MD: "Maryland",
  OH: "Ohio",
  GA: "Georgia",
  TX: "Texas",
};

export const STATE_CODES: StateCode[] = ["NY", "NJ", "MD", "OH", "GA", "TX"];

export const STATE_BANKS: StateBank[] = catalogJson as StateBank[];

export function parseStateCode(raw: string | undefined | null): StateCode | null {
  const u = (raw || "").toUpperCase();
  if (
    u === "NY" ||
    u === "NJ" ||
    u === "MD" ||
    u === "OH" ||
    u === "GA" ||
    u === "TX"
  ) {
    return u;
  }
  return null;
}

/** Bank id → URL slug: OH_G05_SCI → oh-g05-sci */
export function bankToSlug(bankId: string): string {
  return bankId.trim().toLowerCase().replace(/_/g, "-");
}

/** URL slug → bank id: oh-g05-sci → OH_G05_SCI */
export function slugToBankId(slug: string): string {
  return slug.trim().toLowerCase().replace(/-/g, "_").toUpperCase();
}

export function lookupBankBySlug(slug: string): StateBank | undefined {
  const id = slugToBankId(slug);
  return lookupBank(id) || STATE_BANKS.find((b) => bankToSlug(b.bank) === slug.toLowerCase());
}

/** Canonical setup path for a catalog bank (path-based, matches route preview). */
export function bankSetupHref(bank: StateBank): string {
  const base = `/assessments/state/${bank.state.toLowerCase()}`;
  const slug = bankToSlug(bank.bank);
  if (bank.selection_type === "grade" && bank.grade != null) {
    return `${base}/grade/${bank.grade}/${slug}`;
  }
  if (bank.selection_type === "course") {
    return `${base}/course/${slug}`;
  }
  if (bank.selection_type === "graduation") {
    return `${base}/graduation/${slug}`;
  }
  return `/assessments/state/setup?bank=${encodeURIComponent(bank.bank)}`;
}

export function pathTitle(state: StateCode, path: SelectionType): string {
  if (path === "grade") {
    if (state === "MD") return "Grades 3–8 and 10";
    if (state === "NJ") return "Grades 3–9 and 11";
    return "Grades 3–8";
  }
  if (path === "graduation") return "NJGPA – Graduation Proficiency";
  if (state === "NY") return "Regents exams";
  if (state === "NJ") return "High school math";
  if (state === "OH" || state === "GA" || state === "TX") return "End-of-course tests";
  return "High school courses";
}

export function stateBlurb(state: StateCode): string {
  if (state === "NY") return "Grades 3–8 · Regents exams";
  if (state === "NJ") return "Grade tests · High school math · NJGPA";
  if (state === "MD") return "Grade tests · High school courses";
  if (state === "OH") return "OST · Grades 3–8 · End-of-course";
  if (state === "GA") return "Milestones · Grades 3–8 · End-of-course";
  return "STAAR · Grades 3–8 · End-of-course";
}

export function banksForState(state: StateCode): StateBank[] {
  return STATE_BANKS.filter((b) => b.state === state);
}

export function pathsForState(state: StateCode): SelectionType[] {
  const set = new Set(banksForState(state).map((b) => b.selection_type));
  return (["grade", "course", "graduation"] as SelectionType[]).filter((p) =>
    set.has(p)
  );
}

export function banksForPath(state: StateCode, path: SelectionType): StateBank[] {
  return banksForState(state).filter((b) => b.selection_type === path);
}

export function gradesForState(state: StateCode): number[] {
  const grades = banksForPath(state, "grade")
    .map((b) => b.grade)
    .filter((g): g is number => g != null);
  return Array.from(new Set(grades)).sort((a, b) => a - b);
}

export function banksForGrade(state: StateCode, grade: number): StateBank[] {
  return banksForPath(state, "grade").filter((b) => b.grade === grade);
}

/**
 * Georgia Grade 8: Science has two enrollment options (G8 Sci vs HS Physical Science).
 * Those banks are reached via /grade/8/science — not listed as flat subject tiles.
 */
export function isGaGrade8ScienceBank(bank: StateBank): boolean {
  return (
    bank.state === "GA" &&
    bank.grade === 8 &&
    bank.selection_type === "grade" &&
    (/_(SCI|HPS)$/.test(bank.bank) || /science|physical science/i.test(bank.label))
  );
}

export function banksForGradeDisplay(state: StateCode, grade: number): {
  visible: StateBank[];
  scienceFork: StateBank[];
} {
  const all = banksForGrade(state, grade);
  if (state === "GA" && grade === 8) {
    const scienceFork = all.filter(isGaGrade8ScienceBank);
    const visible = all.filter((b) => !isGaGrade8ScienceBank(b));
    return { visible, scienceFork };
  }
  return { visible: all, scienceFork: [] };
}

export function lookupBank(bankId: string): StateBank | undefined {
  return STATE_BANKS.find((b) => b.bank === bankId);
}

/** Banks currently have no published inventory — always blocked until imports land. */
export function bankHasInventory(_bank: StateBank): boolean {
  return false;
}

export function normalizeSearch(t: string): string {
  return t
    .toLowerCase()
    .replace(/algebra ii\b/g, "algebra 2")
    .replace(/algebra i\b/g, "algebra 1")
    .replace(/mathematics|maths/g, "math")
    .replace(/njgpa-a/g, "njgpa")
    .replace(/reading language arts/g, "rla")
    .trim();
}

export function searchStateBanks(query: string): StateBank[] {
  const t = normalizeSearch(query);
  if (!t) return [];
  const keys = t.split(/\s+/).filter(Boolean);
  return STATE_BANKS.filter((b) => {
    const hay = normalizeSearch(
      [
        STATE_LABELS[b.state],
        b.state,
        b.exam,
        b.label,
        b.subject,
        b.subject.startsWith("English") ? "ela" : "",
        b.subject.includes("Reading Language") ? "rla ela" : "",
        b.bank,
        b.selection_type === "graduation" ? "njgpa njgpa-a graduation" : "",
      ].join(" ")
    );
    return keys.every((k) => hay.includes(k));
  });
}

export function isNjgpaQuery(query: string): boolean {
  const t = normalizeSearch(query);
  return /^njgpa(-a)?$/.test(t) || t.includes("njgpa");
}

export function catalogCounts(): {
  total: number;
  byState: Record<StateCode, number>;
} {
  const byState = {
    NY: 0,
    NJ: 0,
    MD: 0,
    OH: 0,
    GA: 0,
    TX: 0,
  } as Record<StateCode, number>;
  for (const b of STATE_BANKS) byState[b.state] += 1;
  return { total: STATE_BANKS.length, byState };
}

export function groupCoursesBySubject(
  banks: StateBank[]
): { subject: string; banks: StateBank[] }[] {
  const order = [
    "Mathematics",
    "English Language Arts",
    "Reading Language Arts",
    "Science",
    "Social Studies",
  ];
  const map = new Map<string, StateBank[]>();
  for (const b of banks) {
    const list = map.get(b.subject) || [];
    list.push(b);
    map.set(b.subject, list);
  }
  const out: { subject: string; banks: StateBank[] }[] = [];
  for (const subject of order) {
    const rows = map.get(subject);
    if (rows?.length) {
      out.push({ subject, banks: rows });
      map.delete(subject);
    }
  }
  for (const [subject, rows] of map) {
    out.push({ subject, banks: rows });
  }
  return out;
}

/** Ohio EOC math pathway tags for course picker. */
export function ohioCoursePathway(bank: StateBank): "traditional" | "integrated" | "shared" {
  if (bank.state !== "OH" || bank.selection_type !== "course") return "shared";
  if (/IM[12]$/.test(bank.bank)) return "integrated";
  if (/ALG1|GEO$/.test(bank.bank)) return "traditional";
  return "shared";
}

export function groupOhioCourses(banks: StateBank[]): {
  traditional: StateBank[];
  integrated: StateBank[];
  shared: StateBank[];
} {
  const traditional: StateBank[] = [];
  const integrated: StateBank[] = [];
  const shared: StateBank[] = [];
  for (const b of banks) {
    const p = ohioCoursePathway(b);
    if (p === "traditional") traditional.push(b);
    else if (p === "integrated") integrated.push(b);
    else shared.push(b);
  }
  return { traditional, integrated, shared };
}
