-- SmartMathz GED question bank (Phase 1)
-- Apply in the Supabase SQL Editor (staging first).
-- Rollback notes at bottom.

-- ── Question stems (no answer keys) ─────────────────────────────────────────
create table if not exists public.ged_questions (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null default 1,
  subject text not null,
  section text not null check (section in ('math', 'rla', 'science', 'social')),
  domain text,
  topic text,
  subtopic text,
  difficulty text not null check (difficulty in ('easy', 'intermediate', 'hard')),
  question_type text not null default 'single_choice',
  question text not null,
  options jsonb not null default '[]'::jsonb,
  marks numeric not null default 1,
  calculator_allowed boolean,
  estimated_time_seconds int,
  skill text,
  assessment_target text,
  content_hash text not null,
  status text not null default 'published' check (status in ('draft', 'published', 'retired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (question_id, version)
);

create index if not exists ged_questions_section_diff_idx
  on public.ged_questions (section, difficulty, status);

create index if not exists ged_questions_question_id_idx
  on public.ged_questions (question_id);

-- ── Answer keys (service-role only; never expose to anon/authenticated) ─────
create table if not exists public.ged_question_answers (
  question_id text not null,
  version int not null,
  correct_answer text not null,
  explanation text,
  misconception text,
  primary key (question_id, version),
  foreign key (question_id, version)
    references public.ged_questions (question_id, version)
    on delete cascade
);

-- ── Shared passages / figures ───────────────────────────────────────────────
create table if not exists public.ged_resources (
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

create table if not exists public.ged_question_resource_links (
  id uuid primary key default gen_random_uuid(),
  question_id text not null,
  version int not null,
  resource_id text not null references public.ged_resources (resource_id) on delete cascade,
  sort_order int not null default 0,
  foreign key (question_id, version)
    references public.ged_questions (question_id, version)
    on delete cascade,
  unique (question_id, version, resource_id)
);

create index if not exists ged_qrl_resource_idx
  on public.ged_question_resource_links (resource_id);

-- ── Frozen diagnostic forms ─────────────────────────────────────────────────
create table if not exists public.ged_assessment_forms (
  id uuid primary key default gen_random_uuid(),
  mode text not null default 'diagnostic',
  blueprint jsonb not null default '{}'::jsonb,
  status text not null default 'active',
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.ged_assessment_form_items (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.ged_assessment_forms (id) on delete cascade,
  question_id text not null,
  version int not null,
  section text not null check (section in ('math', 'rla', 'science', 'social')),
  position int not null,
  marks numeric not null default 1,
  foreign key (question_id, version)
    references public.ged_questions (question_id, version),
  unique (form_id, position),
  unique (form_id, question_id)
);

create index if not exists ged_form_items_form_idx
  on public.ged_assessment_form_items (form_id, section, position);

-- ── Extend existing attempts (safe if column already exists) ────────────────
alter table public.ged_attempts
  add column if not exists form_id uuid references public.ged_assessment_forms (id);

create index if not exists ged_attempts_form_idx
  on public.ged_attempts (form_id);

-- ── Storage bucket for figures (private; signed URLs via service role) ──────
insert into storage.buckets (id, name, public)
values ('ged-assets', 'ged-assets', false)
on conflict (id) do nothing;

-- ── RLS: bank tables are API/service-role only ──────────────────────────────
alter table public.ged_questions enable row level security;
alter table public.ged_question_answers enable row level security;
alter table public.ged_resources enable row level security;
alter table public.ged_question_resource_links enable row level security;
alter table public.ged_assessment_forms enable row level security;
alter table public.ged_assessment_form_items enable row level security;

-- No policies for anon/authenticated → only service_role bypasses RLS.
-- Students receive sanitized payloads from Next.js API routes.

-- Storage: no public read policies; service role creates signed URLs.

-- ── Rollback (run manually if needed) ───────────────────────────────────────
-- drop table if exists public.ged_question_resource_links;
-- drop table if exists public.ged_question_answers;
-- drop table if exists public.ged_assessment_form_items;
-- drop table if exists public.ged_assessment_forms;
-- alter table public.ged_attempts drop column if exists form_id;
-- drop table if exists public.ged_resources;
-- drop table if exists public.ged_questions;
-- delete from storage.objects where bucket_id = 'ged-assets';
-- delete from storage.buckets where id = 'ged-assets';
