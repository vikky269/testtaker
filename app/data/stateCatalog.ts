import catalogJson from "./state_catalog.json";

export type StateCode = "NY" | "NJ" | "MD";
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
};

export const STATE_CODES: StateCode[] = ["NY", "NJ", "MD"];

export const STATE_BANKS: StateBank[] = catalogJson as StateBank[];

export function pathTitle(state: StateCode, path: SelectionType): string {
  if (path === "grade") return "By grade";
  if (path === "graduation") return "NJGPA – Graduation Proficiency";
  if (state === "NY") return "Regents exams";
  if (state === "NJ") return "High school math";
  return "High school courses";
}

export function stateBlurb(state: StateCode): string {
  if (state === "NY") return "Grades 3–8 · Regents exams";
  if (state === "NJ") return "Grade tests · High school math · NJGPA";
  return "Grade tests · High school courses";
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

export function catalogCounts(): { total: number; byState: Record<StateCode, number> } {
  const byState = { NY: 0, NJ: 0, MD: 0 } as Record<StateCode, number>;
  for (const b of STATE_BANKS) byState[b.state] += 1;
  return { total: STATE_BANKS.length, byState };
}

export function groupCoursesBySubject(banks: StateBank[]): { subject: string; banks: StateBank[] }[] {
  const order = [
    "Mathematics",
    "English Language Arts",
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
