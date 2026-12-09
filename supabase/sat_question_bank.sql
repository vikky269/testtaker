-- SmartMathz SAT question bank (Digital SAT)
-- Apply in the Supabase SQL Editor (staging first).
-- Rollback notes at bottom.

-- ── Attempts (create if missing; then extend with form_id) ───────────────────
create table if not exists public.sat_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'submitted')),
  form_id uuid,
  module text,
  current_question_index int not null default 0,
  answers jsonb not null default '{}'::jsonb,
  section_durations jsonb not null default '{}'::jsonb,
  active_session_id text,
  session_claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists sat_attempts_user_status_idx
  on public.sat_attempts (user_id, status, updated_at desc);

-- ── Question stems (no answer keys) ─────────────────────────────────────────
create table if not exists public.sat_questions (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null default 1,
  bank text,
  exam text not null default 'SAT',
  level text not null check (level in ('digital_sat')),
  level_name text,
  subject text not null,
  -- App subject key: math | rw
  subject_key text not null check (subject_key in ('math', 'rw')),
  domain text,
  topic text,
  subtopic text,
  difficulty text not null check (difficulty in ('easy', 'intermediate', 'hard')),
  question_type text not null default 'single_choice',
  native_format text,
  native_variant_id text,
  question text not null,
  options jsonb not null default '[]'::jsonb,
  marks numeric not null default 1,
  calculator_allowed boolean,
  graphing_tool_helpful boolean,
  estimated_time_seconds int,
  skill text,
  assessment_target text,
  subject_area text,
  passage_id text,
  group_id text,
  content_hash text not null,
  status text not null default 'published'
    check (status in ('draft', 'published', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (question_id, version)
);

create index if not exists sat_questions_level_subject_diff_idx
  on public.sat_questions (level, subject_key, difficulty, status);

create index if not exists sat_questions_question_id_idx
  on public.sat_questions (question_id);

create index if not exists sat_questions_group_idx
  on public.sat_questions (group_id)
  where group_id is not null;

create index if not exists sat_questions_passage_idx
  on public.sat_questions (passage_id)
  where passage_id is not null;

-- ── Answer keys (service-role only) ─────────────────────────────────────────
create table if not exists public.sat_question_answers (
  question_id text not null,
  version int not null,
  correct_answer text not null,
  explanation text,
  misconception text,
  distractor_notes jsonb,
  primary key (question_id, version),
  foreign key (question_id, version)
    references public.sat_questions (question_id, version)
    on delete cascade
);

-- ── Shared passages / figures ───────────────────────────────────────────────
create table if not exists public.sat_resources (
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

create table if not exists public.sat_question_resource_links (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null,
  resource_id text not null references public.sat_resources (resource_id) on delete cascade,
  sort_order int not null default 0,
  foreign key (question_id, version)
    references public.sat_questions (question_id, version)
    on delete cascade,
  unique (question_id, version, resource_id)
);

create index if not exists sat_qrl_resource_idx
  on public.sat_question_resource_links (resource_id);

-- ── Frozen assessment forms ─────────────────────────────────────────────────
create table if not exists public.sat_assessment_forms (
  id uuid primary key default gen_random_uuid(),
  mode text not null default 'mock',
  blueprint jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  created_by uuid,
  created_at timestamptz not null default now()
);

-- section: rw1 | rw2 | math1 | math2 | math | rw
create table if not exists public.sat_assessment_form_items (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.sat_assessment_forms (id) on delete cascade,
  question_id text not null,
  version int not null,
  section text not null,
  position int not null,
  marks numeric not null default 1,
  foreign key (question_id, version)
    references public.sat_questions (question_id, version),
  unique (form_id, position),
  unique (form_id, question_id)
);

create index if not exists sat_form_items_form_idx
  on public.sat_assessment_form_items (form_id, section, position);

-- ── Extend attempts (existing diagnostic table may predate bank forms) ──────
alter table public.sat_attempts
  add column if not exists form_id uuid;

alter table public.sat_attempts
  add column if not exists module text;

alter table public.sat_attempts
  add column if not exists section_durations jsonb not null default '{}'::jsonb;

alter table public.sat_attempts
  add column if not exists current_question_index int not null default 0;

alter table public.sat_attempts
  add column if not exists answers jsonb not null default '{}'::jsonb;

alter table public.sat_attempts
  add column if not exists active_session_id text;

alter table public.sat_attempts
  add column if not exists session_claimed_at timestamptz;

alter table public.sat_attempts
  drop constraint if exists sat_attempts_form_id_fkey;

alter table public.sat_attempts
  add constraint sat_attempts_form_id_fkey
  foreign key (form_id) references public.sat_assessment_forms (id);

create index if not exists sat_attempts_form_idx
  on public.sat_attempts (form_id);

-- ── Storage bucket (private; signed URLs via service role) ───────────────────
insert into storage.buckets (id, name, public)
values ('sat-assets', 'sat-assets', false)
on conflict (id) do nothing;

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.sat_questions enable row level security;
alter table public.sat_question_answers enable row level security;
alter table public.sat_resources enable row level security;
alter table public.sat_question_resource_links enable row level security;
alter table public.sat_assessment_forms enable row level security;
alter table public.sat_assessment_form_items enable row level security;
alter table public.sat_attempts enable row level security;

drop policy if exists sat_attempts_select_own on public.sat_attempts;
create policy sat_attempts_select_own on public.sat_attempts
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists sat_attempts_update_own on public.sat_attempts;
create policy sat_attempts_update_own on public.sat_attempts
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- No policies on bank tables for anon/authenticated → service_role only.

-- ── Rollback (run manually if needed) ───────────────────────────────────────
-- drop table if exists public.sat_question_resource_links;
-- drop table if exists public.sat_question_answers;
-- drop table if exists public.sat_assessment_form_items;
-- drop table if exists public.sat_assessment_forms;
-- alter table public.sat_attempts drop column if exists form_id;
-- drop table if exists public.sat_resources;
-- drop table if exists public.sat_questions;
-- -- keep sat_attempts if used historically
-- delete from storage.objects where bucket_id = 'sat-assets';
-- delete from storage.buckets where id = 'sat-assets';
