import fs from "fs";

const B = JSON.parse(
  fs.readFileSync(new URL("../app/data/state_catalog.json", import.meta.url), "utf8")
);

const esc = (s) => String(s).replace(/'/g, "''");

const rows = B.map((b) => {
  const grade = b.grade == null ? "NULL" : String(b.grade);
  return `  ('${esc(b.bank)}', '${esc(b.state)}', '${esc(b.exam)}', '${esc(b.selection_type)}', ${grade}, '${esc(b.subject)}', '${esc(b.label)}', '${esc(b.cycle)}', ${b.target}, ${b.easy}, ${b.intermediate}, ${b.hard}, '${esc(b.status)}')`;
}).join(",\n");

const sql = `-- SmartMathz State Assessments catalog (66 planned banks, 2026-27)
-- Seed metadata only. Publication / inventory stay empty until question imports.
-- See supabase/STATE_ASSESSMENT_SETUP.md

create table if not exists public.state_assessment_banks (
  bank text not null,
  cycle text not null default '2026-27',
  state text not null check (state in ('NY','NJ','MD')),
  exam text not null,
  selection_type text not null check (selection_type in ('grade','course','graduation')),
  grade int,
  subject text not null,
  label text not null,
  target int not null default 1000,
  easy int not null default 300,
  intermediate int not null default 300,
  hard int not null default 400,
  status text not null default 'planned',
  published_count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (bank, cycle)
);

create index if not exists state_assessment_banks_state_path_idx
  on public.state_assessment_banks (state, selection_type, grade);

insert into public.state_assessment_banks
  (bank, state, exam, selection_type, grade, subject, label, cycle, target, easy, intermediate, hard, status)
values
${rows}
on conflict (bank, cycle) do update set
  state = excluded.state,
  exam = excluded.exam,
  selection_type = excluded.selection_type,
  grade = excluded.grade,
  subject = excluded.subject,
  label = excluded.label,
  target = excluded.target,
  easy = excluded.easy,
  intermediate = excluded.intermediate,
  hard = excluded.hard,
  updated_at = now()
where public.state_assessment_banks.status = 'planned';

-- Expected: 24 NY, 21 NJ, 21 MD
-- select state, count(*) from state_assessment_banks group by state;
`;

fs.writeFileSync(
  new URL("../supabase/state_assessment_catalog.sql", import.meta.url),
  sql
);
console.log("Wrote SQL for", B.length, "banks");
