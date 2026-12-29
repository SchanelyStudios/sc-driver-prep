-- Identity and email stay in Supabase Auth. Provision profiles explicitly on first login.
create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (length(trim(display_name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table public.study_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  mode text not null check (mode in ('practice', 'review', 'comprehensive')),
  section_id text,
  bank_version text not null,
  source_version text not null,
  status text not null default 'in-progress'
    check (status in ('in-progress', 'completed', 'cancelled')),
  cursor_index integer not null default 0 check (cursor_index >= 0),
  -- Future save operations must compare and increment this in one transaction.
  revision bigint not null default 0 check (revision >= 0),
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  ended_at timestamptz,
  correct_count integer,
  graded_count integer,
  unique (user_id, id),
  check ((mode = 'comprehensive') = (section_id is null)),
  check ((status = 'in-progress') = (ended_at is null)),
  check ((correct_count is null and graded_count is null) or
    (status = 'completed' and correct_count is not null and graded_count is not null
      and correct_count between 0 and graded_count))
);

-- Keep answer keys and explanations out of learner-readable assignments.
create table public.attempt_questions (
  user_id uuid not null,
  attempt_id uuid not null,
  question_id text not null,
  question_revision integer not null check (question_revision > 0),
  position integer not null check (position >= 0),
  choice_order text[] not null check (cardinality(choice_order) >= 2),
  primary key (user_id, attempt_id, question_id),
  unique (attempt_id, position),
  foreign key (user_id, attempt_id) references public.study_attempts(user_id, id) on delete cascade
);

create table public.attempt_answers (
  user_id uuid not null,
  attempt_id uuid not null,
  question_id text not null,
  selected_choice_id text,
  taught boolean not null default false,
  is_correct boolean,
  checked_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, attempt_id, question_id),
  foreign key (user_id, attempt_id, question_id)
    references public.attempt_questions on delete cascade,
  check (not taught or is_correct is null),
  check (is_correct is null or checked_at is not null)
);

create table public.section_progress (
  user_id uuid not null references public.profiles on delete cascade,
  section_id text not null,
  first_accessed_at timestamptz,
  last_accessed_at timestamptz,
  practice_completed_at timestamptz,
  review_started_at timestamptz,
  review_completed_at timestamptz,
  first_passed_at timestamptz,
  primary key (user_id, section_id)
);

-- Browsers may read their own data. Writes await trusted server operations.
do $$
declare
  t text;
begin
  foreach t in array array['profiles','study_attempts','attempt_questions',
                            'attempt_answers','section_progress']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy read_own on public.%I for select to authenticated
                    using ((select auth.uid()) = user_id)', t);
  end loop;
end $$;
