begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id) values
 ('00000000-0000-4000-8000-000000000001'),
 ('00000000-0000-4000-8000-000000000002');
insert into public.profiles(user_id)
 select id from auth.users where id in ('00000000-0000-4000-8000-000000000001',
                                        '00000000-0000-4000-8000-000000000002');
insert into public.study_attempts(id,user_id,mode,bank_version,source_version)
 select user_id,user_id,'comprehensive','test','test' from public.profiles
 where user_id in ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');
insert into public.attempt_questions(user_id,attempt_id,question_id,question_revision,position,choice_order)
 select user_id,id,'Q1',1,0,array['A','B'] from public.study_attempts where id=user_id;
insert into public.attempt_answers(user_id,attempt_id,question_id)
 select user_id,id,'Q1' from public.study_attempts where id=user_id;
insert into public.section_progress(user_id,section_id)
 select user_id,'S01' from public.study_attempts where id=user_id;

select throws_ok($$
  insert into public.attempt_answers(user_id,attempt_id,question_id)
  values ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Q1')
$$,'23503',null,'cannot attach answers to another learner’s assignment');

create function pg_temp.check_access() returns setof text language plpgsql security invoker as $$
declare
  t text;
begin
  foreach t in array array['profiles','study_attempts','attempt_questions',
                            'attempt_answers','section_progress']
  loop
    if current_user = 'anon' then
      return next throws_ok(format('select * from public.%I',t),'42501',null,t || ' denies anonymous reads');
    else
      return next results_eq(format('select user_id from public.%I',t),
        'select auth.uid()',t || ' shows only the signed-in learner');
    end if;
    return next throws_ok(format('delete from public.%I',t),'42501',null,t || ' denies deletes');
    return next throws_ok(format('update public.%I set user_id = user_id',t),'42501',null,t || ' denies updates');
    return next throws_ok(format('insert into public.%I default values',t),'42501',null,t || ' denies inserts');
  end loop;
end $$;

set local role anon;
select * from pg_temp.check_access();
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000001';
select * from pg_temp.check_access();
select throws_ok('update public.study_attempts set correct_count=40, graded_count=40',
  '42501',null,'learner cannot forge a score');
set local request.jwt.claim.sub = '00000000-0000-4000-8000-000000000002';
select * from pg_temp.check_access();
reset role;
-- Only the fixture created in this transaction is removed. Roll back the entire test.
delete from auth.users where id='00000000-0000-4000-8000-000000000001';
select is_empty(format('select 1 from public.%I where user_id=%L', t, '00000000-0000-4000-8000-000000000001'),
                t || ' removes deleted account data')
from unnest(array['profiles','study_attempts','attempt_questions','attempt_answers','section_progress']) t;
select isnt_empty(format('select 1 from public.%I where user_id=%L', t, '00000000-0000-4000-8000-000000000002'),
                  t || ' preserves the other learner')
from unnest(array['profiles','study_attempts','attempt_questions','attempt_answers','section_progress']) t;
select * from finish();
rollback;
