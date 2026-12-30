-- One-time hosted staging setup. The login starts without a password.
-- Never grant this role to PostgREST or use its connection in browser code.
create role sc_driver_staging login nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls connection limit 12;
grant usage on schema public to sc_driver_staging;
grant select, insert on public.profiles, public.study_attempts, public.attempt_questions, public.attempt_answers, public.section_progress to sc_driver_staging;
grant update on public.profiles, public.study_attempts, public.attempt_answers, public.section_progress to sc_driver_staging;
grant delete on public.study_attempts, public.section_progress to sc_driver_staging;

-- Deny access without a transaction-local learner ID. Check both old and new rows.
do $$
declare
  t text;
begin
  foreach t in array array['profiles','study_attempts','attempt_questions','attempt_answers','section_progress']
  loop
    execute format($policy$
      create policy study_server on public.%I for all to sc_driver_staging
      using (user_id = (select nullif(current_setting('app.learner_id', true), '')::uuid))
      with check (user_id = (select nullif(current_setting('app.learner_id', true), '')::uuid))
    $policy$,t);
  end loop;
end $$;
