-- SmartMathz SSAT question bank (Phase 1–3)
-- Apply in the Supabase SQL Editor (staging first).
-- Rollback notes at bottom.

-- ── Attempts (ownership / resume / tab lock) ────────────────────────────────
create table if not exists public.ssat_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'submitted')),
  form_id uuid,
  module text,
  current_question_index int not null default 0,
  answers jsonb not null default '{}'::jsonb,
  module_durations jsonb not null default '{}'::jsonb,
  writing_response text,
  writing_task_id text,
  active_session_id text,
  session_claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ssat_attempts_user_status_idx
  on public.ssat_attempts (user_id, status, updated_at desc);

-- ── Question stems (no answer keys) ─────────────────────────────────────────
create table if not exists public.ssat_questions (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null default 1,
  bank text,
  exam text not null default 'SSAT',
  level text not null check (
    level in ('elementary_3', 'elementary_4', 'middle', 'upper')
  ),
  level_name text,
  grade_band text,
  subject text not null,
  -- App subject key
  subject_key text not null check (
    subject_key in ('quantitative', 'reading', 'verbal')
  ),
  domain text,
  topic text,
  subtopic text,
  difficulty text not null check (difficulty in ('easy', 'intermediate', 'hard')),
  question_type text not null default 'single_choice',
  native_format text,
  question text not null,
  options jsonb not null default '[]'::jsonb,
  marks numeric not null default 1,
  calculator_allowed boolean,
  estimated_time_seconds int,
  skill text,
  assessment_target text,
  group_id text,
  content_hash text not null,
  status text not null default 'published'
    check (status in ('draft', 'published', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (question_id, version)
);

create index if not exists ssat_questions_level_subject_diff_idx
  on public.ssat_questions (level, subject_key, difficulty, status);

create index if not exists ssat_questions_question_id_idx
  on public.ssat_questions (question_id);

create index if not exists ssat_questions_group_idx
  on public.ssat_questions (group_id)
  where group_id is not null;

-- ── Answer keys (service-role only) ─────────────────────────────────────────
create table if not exists public.ssat_question_answers (
  question_id text not null,
  version int not null,
  correct_answer text not null,
  explanation text,
  misconception text,
  distractor_notes jsonb,
  solution_value text,
  primary key (question_id, version),
  foreign key (question_id, version)
    references public.ssat_questions (question_id, version)
    on delete cascade
);

-- ── Shared passages / figures ───────────────────────────────────────────────
create table if not exists public.ssat_resources (
  resource_id text primary key,
  type text not null,
  subject text,
  title text,
  body text,
  asset_path text,
  asset_path_vector text,
  alt_text text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ssat_question_resource_links (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null,
  resource_id text not null references public.ssat_resources (resource_id) on delete cascade,
  sort_order int not null default 0,
  foreign key (question_id, version)
    references public.ssat_questions (question_id, version)
    on delete cascade,
  unique (question_id, version, resource_id)
);

create index if not exists ssat_qrl_resource_idx
  on public.ssat_question_resource_links (resource_id);

-- ── Writing tasks (unscored) ────────────────────────────────────────────────
create table if not exists public.ssat_writing_tasks (
  task_id text primary key,
  version int not null default 2,
  level text not null check (
    level in ('elementary_3', 'elementary_4', 'middle', 'upper')
  ),
  title text,
  minutes int not null default 25,
  choose int not null default 1,
  prompts jsonb not null default '[]'::jsonb,
  prompt text,
  planning text,
  asset_path text,
  alt_text text,
  resource_ids jsonb not null default '[]'::jsonb,
  -- Tutor-only (never send to student clients)
  rubric jsonb,
  teaching_note text,
  exemplar text,
  status text not null default 'published'
    check (status in ('draft', 'published', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ssat_writing_level_idx
  on public.ssat_writing_tasks (level, status);

-- ── Frozen assessment forms ─────────────────────────────────────────────────
create table if not exists public.ssat_assessment_forms (
  id uuid primary key default gen_random_uuid(),
  mode text not null default 'mock',
  blueprint jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  created_by uuid,
  created_at timestamptz not null default now()
);

-- section: quant1 | quant2 | quantitative | reading | verbal
create table if not exists public.ssat_assessment_form_items (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.ssat_assessment_forms (id) on delete cascade,
  question_id text not null,
  version int not null,
  section text not null,
  position int not null,
  marks numeric not null default 1,
  foreign key (question_id, version)
    references public.ssat_questions (question_id, version),
  unique (form_id, position),
  unique (form_id, question_id)
);

create index if not exists ssat_form_items_form_idx
  on public.ssat_assessment_form_items (form_id, section, position);

alter table public.ssat_attempts
  drop constraint if exists ssat_attempts_form_id_fkey;

alter table public.ssat_attempts
  add constraint ssat_attempts_form_id_fkey
  foreign key (form_id) references public.ssat_assessment_forms (id);

create index if not exists ssat_attempts_form_idx
  on public.ssat_attempts (form_id);

-- ── Storage bucket (private; signed URLs via service role) ───────────────────
insert into storage.buckets (id, name, public)
values ('ssat-assets', 'ssat-assets', false)
on conflict (id) do nothing;

-- ── RLS: bank + attempts are API/service-role (attempts also need client saves)
alter table public.ssat_questions enable row level security;
alter table public.ssat_question_answers enable row level security;
alter table public.ssat_resources enable row level security;
alter table public.ssat_question_resource_links enable row level security;
alter table public.ssat_writing_tasks enable row level security;
alter table public.ssat_assessment_forms enable row level security;
alter table public.ssat_assessment_form_items enable row level security;
alter table public.ssat_attempts enable row level security;

-- Students may update/select their own in-progress attempts (autosave / tab lock).
drop policy if exists ssat_attempts_select_own on public.ssat_attempts;
create policy ssat_attempts_select_own on public.ssat_attempts
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists ssat_attempts_update_own on public.ssat_attempts;
create policy ssat_attempts_update_own on public.ssat_attempts
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- No policies on bank tables for anon/authenticated → service_role only.

-- ── Rollback (run manually if needed) ───────────────────────────────────────
-- drop table if exists public.ssat_question_resource_links;
-- drop table if exists public.ssat_question_answers;
-- drop table if exists public.ssat_assessment_form_items;
-- drop table if exists public.ssat_assessment_forms;
-- drop table if exists public.ssat_writing_tasks;
-- drop table if exists public.ssat_resources;
-- drop table if exists public.ssat_questions;
-- drop table if exists public.ssat_attempts;
-- delete from storage.objects where bucket_id = 'ssat-assets';
-- delete from storage.buckets where id = 'ssat-assets';
