-- SmartMathz SHSAT question bank (Phase 1–3)
-- Apply in the Supabase SQL Editor (staging first).
-- Rollback notes at bottom.

-- ── Attempts (ownership / resume / tab lock) ────────────────────────────────
create table if not exists public.shsat_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'submitted')),
  form_id uuid,
  module text,
  current_question_index int not null default 0,
  answers jsonb not null default '{}'::jsonb,
  module_durations jsonb not null default '{}'::jsonb,
  active_session_id text,
  session_claimed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shsat_attempts_user_status_idx
  on public.shsat_attempts (user_id, status, updated_at desc);

-- ── Question stems (no answer keys) ─────────────────────────────────────────
create table if not exists public.shsat_questions (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null default 1,
  bank text,
  exam text not null default 'SHSAT',
  level text not null check (level in ('grade_8', 'grade_9')),
  level_name text,
  current_grade int,
  entry_grade int,
  subject text not null,
  -- App subject key: math | ela
  subject_key text not null check (subject_key in ('math', 'ela')),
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

create index if not exists shsat_questions_level_subject_diff_idx
  on public.shsat_questions (level, subject_key, difficulty, status);

create index if not exists shsat_questions_question_id_idx
  on public.shsat_questions (question_id);

create index if not exists shsat_questions_group_idx
  on public.shsat_questions (group_id)
  where group_id is not null;

-- ── Answer keys (service-role only) ─────────────────────────────────────────
create table if not exists public.shsat_question_answers (
  question_id text not null,
  version int not null,
  correct_answer text not null,
  explanation text,
  misconception text,
  distractor_notes jsonb,
  primary key (question_id, version),
  foreign key (question_id, version)
    references public.shsat_questions (question_id, version)
    on delete cascade
);

-- ── Shared passages / figures ───────────────────────────────────────────────
create table if not exists public.shsat_resources (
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

create table if not exists public.shsat_question_resource_links (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null,
  resource_id text not null references public.shsat_resources (resource_id) on delete cascade,
  sort_order int not null default 0,
  foreign key (question_id, version)
    references public.shsat_questions (question_id, version)
    on delete cascade,
  unique (question_id, version, resource_id)
);

create index if not exists shsat_qrl_resource_idx
  on public.shsat_question_resource_links (resource_id);

-- ── Frozen assessment forms ─────────────────────────────────────────────────
create table if not exists public.shsat_assessment_forms (
  id uuid primary key default gen_random_uuid(),
  mode text not null default 'mock',
  blueprint jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  created_by uuid,
  created_at timestamptz not null default now()
);

-- section: ela | math
create table if not exists public.shsat_assessment_form_items (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.shsat_assessment_forms (id) on delete cascade,
  question_id text not null,
  version int not null,
  section text not null,
  position int not null,
  marks numeric not null default 1,
  foreign key (question_id, version)
    references public.shsat_questions (question_id, version),
  unique (form_id, position),
  unique (form_id, question_id)
);

create index if not exists shsat_form_items_form_idx
  on public.shsat_assessment_form_items (form_id, section, position);

alter table public.shsat_attempts
  drop constraint if exists shsat_attempts_form_id_fkey;

alter table public.shsat_attempts
  add constraint shsat_attempts_form_id_fkey
  foreign key (form_id) references public.shsat_assessment_forms (id);

create index if not exists shsat_attempts_form_idx
  on public.shsat_attempts (form_id);

-- ── Storage bucket (private; signed URLs via service role) ───────────────────
insert into storage.buckets (id, name, public)
values ('shsat-assets', 'shsat-assets', false)
on conflict (id) do nothing;

-- ── RLS ─────────────────────────────────────────────────────────────────────
alter table public.shsat_questions enable row level security;
alter table public.shsat_question_answers enable row level security;
alter table public.shsat_resources enable row level security;
alter table public.shsat_question_resource_links enable row level security;
alter table public.shsat_assessment_forms enable row level security;
alter table public.shsat_assessment_form_items enable row level security;
alter table public.shsat_attempts enable row level security;

drop policy if exists shsat_attempts_select_own on public.shsat_attempts;
create policy shsat_attempts_select_own on public.shsat_attempts
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists shsat_attempts_update_own on public.shsat_attempts;
create policy shsat_attempts_update_own on public.shsat_attempts
  for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- No policies on bank tables for anon/authenticated → service_role only.

-- ── Rollback (run manually if needed) ───────────────────────────────────────
-- drop table if exists public.shsat_question_resource_links;
-- drop table if exists public.shsat_question_answers;
-- drop table if exists public.shsat_assessment_form_items;
-- drop table if exists public.shsat_assessment_forms;
-- drop table if exists public.shsat_resources;
-- drop table if exists public.shsat_questions;
-- drop table if exists public.shsat_attempts;
-- delete from storage.objects where bucket_id = 'shsat-assets';
-- delete from storage.buckets where id = 'shsat-assets';
