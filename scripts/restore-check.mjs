// Rehearse the application's migrations and logical backup in disposable databases.
// Never connect to the working database for data. Auth is represented by a minimal fixture.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const container = "supabase_db_sc-driver-prep-local";
function run(args, input) {
  return execFileSync("docker", ["exec", "-i", container, ...args], {
    input,
    stdio: ["pipe", "pipe", "inherit"],
  });
}
const temporary = [];
function create() {
  const db = "restore_test_" + randomUUID().replaceAll("-", "");
  run(["createdb", "-U", "postgres", "-T", "template0", db]);
  temporary.push(db);
  return db;
}
function query(db, sql) {
  assert(temporary.includes(db));
  return run(
    ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", db],
    sql,
  )
    .toString()
    .trim();
}
try {
  const source = create(),
    destination = create();
  const uid = randomUUID(),
    attempt = randomUUID();
  query(
    source,
    `
 create schema auth;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
 insert into auth.users values ('${uid}');
 `,
  );
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    query(source, readFileSync("supabase/migrations/" + file));
  }
  query(
    source,
    `
 insert into profiles(user_id,revision) values ('${uid}',3);
 insert into study_attempts(user_id,id,mode,bank_version,source_version) values ('${uid}','${attempt}','comprehensive','test','test');
 insert into attempt_questions(user_id,attempt_id,question_id,question_revision,position,choice_order,question_snapshot)
 values ('${uid}','${attempt}','Q1',1,0,array['B','A'],'{"prompt":"Example"}');
 insert into attempt_answers(user_id,attempt_id,question_id,selected_choice_id) values ('${uid}','${attempt}','Q1','B');
 insert into section_progress(user_id,section_id,first_passed_at) values ('${uid}','S01',now());
 `,
  );
  const dump = run(["pg_dump", "-U", "postgres", "-Fc", source]);
  run(
    ["pg_restore", "-U", "postgres", "--exit-on-error", "-d", destination],
    dump,
  );
  const tables = [
    "profiles",
    "study_attempts",
    "attempt_questions",
    "attempt_answers",
    "section_progress",
  ];
  for (const table of tables) {
    const select = "select to_jsonb(t) from public." + table + " t";
    const original = query(source, select);
    assert(original);
    assert.equal(query(destination, select), original);
    assert.equal(
      query(
        destination,
        `select relrowsecurity and not has_table_privilege('anon',oid,'select')
 and has_table_privilege('authenticated',oid,'select') and not has_table_privilege('authenticated',oid,'update')
 from pg_class where oid='public.${table}'::regclass`,
      ),
      "t",
    );
  }
  assert.equal(
    query(
      destination,
      "select count(*) from pg_policies where schemaname='public' and policyname='read_own'",
    ),
    "5",
  );
  console.log(
    "Restored five study tables, fixture records, access grants and ownership policies.",
  );
} finally {
  for (const db of temporary) run(["dropdb", "-U", "postgres", db]);
}
