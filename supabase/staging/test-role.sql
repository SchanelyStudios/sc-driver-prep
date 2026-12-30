-- Local only. Run through psql from this directory with ON_ERROR_STOP.
begin;
\ir provision.sql
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000011'), ('00000000-0000-4000-8000-000000000012');
grant sc_driver_staging to postgres with inherit false, set true;
set local role sc_driver_staging;
set local app.learner_id = '00000000-0000-4000-8000-000000000011';
insert into public.profiles(user_id) values ('00000000-0000-4000-8000-000000000011') on conflict do nothing;
do $$
begin
 if (select count(*) from public.profiles) <> 1 then raise exception 'own row unavailable'; end if;
 begin
  update public.profiles set user_id='00000000-0000-4000-8000-000000000012';
  raise exception 'ownership reassignment allowed';
 exception when insufficient_privilege then null;
 end;
end $$;
set local app.learner_id = '00000000-0000-4000-8000-000000000012';
do $$
begin
 if exists(select from public.profiles) then raise exception 'other learner visible'; end if;
end $$;
reset app.learner_id;
do $$
begin
 if exists(select from public.profiles) then raise exception 'missing identity allowed'; end if;
end $$;
rollback;
