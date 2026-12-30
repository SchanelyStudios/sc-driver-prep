import "server-only";
import postgres from "postgres";
import { supabaseRoot } from "@/lib/supabase/root-ca";
import { score } from "../lib/engine";
import type { Attempt, Profile, SectionMilestones } from "../types";
import { transition, type Change } from "./transition";

type Tx = postgres.TransactionSql;
type Identity = { id: string; email: string };
let pool: ReturnType<typeof postgres> | undefined;
function database() {
  const local = process.env.STUDY_LOCAL_DATABASE_URL;
  if (
    local &&
    process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321"
  )
    throw Error("Local database requires local authentication");
  const url = local ?? process.env.STUDY_DATABASE_URL;
  if (!url) throw Error("Study database unavailable");
  return (pool ??= postgres(url, {
    ssl: local ? false : { ca: supabaseRoot, rejectUnauthorized: true },
    max: 4,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 5,
  }));
}

async function load(tx: Tx, user: Identity, attemptId?: string) {
  const uid = user.id;
  const [p] =
    await tx`select created_at,revision,last_request,current_view,last_section_id from public.profiles where user_id=${uid} for update`;
  if (!p) throw Error("Missing profile");
  const rows =
    await tx`select a.*,items.questions,items.answers,items.checked,items.taught
 from public.study_attempts a cross join lateral (
 select jsonb_agg(q.question_snapshot order by q.position) questions,
 coalesce(jsonb_object_agg(q.question_id,r.selected_choice_id) filter(where r.selected_choice_id is not null),'{}') answers,
 coalesce(jsonb_agg(q.question_id order by q.position) filter(where r.checked_at is not null),'[]') checked,
 coalesce(jsonb_agg(q.question_id order by q.position) filter(where r.taught),'[]') taught
 from public.attempt_questions q left join public.attempt_answers r using(user_id,attempt_id,question_id)
 where q.user_id=a.user_id and q.attempt_id=a.id) items
 where a.user_id=${uid} ${attemptId ? tx`and a.id=${attemptId}` : tx``} order by a.started_at,a.id`;
  const attempts: Attempt[] = rows.map((r) => ({
    id: r.id,
    mode: r.mode,
    sectionId: r.section_id,
    status: r.status,
    startedAt: r.started_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
    completedAt:
      r.status === "completed" ? r.ended_at.toISOString() : undefined,
    cancelledAt:
      r.status === "cancelled" ? r.ended_at.toISOString() : undefined,
    bankVersion: r.bank_version,
    sourceVersion: r.source_version,
    cursor: r.cursor_index,
    questions: r.questions,
    answers: r.answers,
    checked: r.mode === "practice" ? r.checked : [],
    taught: r.taught,
    timing: r.timing ?? undefined,
  }));
  const milestones: Record<string, SectionMilestones> = {};
  for (const row of await tx`select * from public.section_progress where user_id=${uid}`) {
    milestones[row.section_id] = {
      firstAccessedAt: row.first_accessed_at?.toISOString(),
      lastAccessedAt: row.last_accessed_at?.toISOString(),
      practiceCompletedAt: row.practice_completed_at?.toISOString(),
      reviewStartedAt: row.review_started_at?.toISOString(),
      reviewCompletedAt: row.review_completed_at?.toISOString(),
    };
  }
  const profile: Profile = {
    ...user,
    createdAt: p.created_at.toISOString(),
    attempts,
    view: p.current_view,
    lastSectionId: p.last_section_id ?? undefined,
    sectionMilestones: milestones,
  };
  return { profile, revision: Number(p.revision), lastRequest: p.last_request };
}

async function saveAttempt(tx: Tx, uid: string, a: Attempt, prior?: Attempt) {
  const result = a.status === "completed" ? score(a) : null;
  if (!prior) {
    await tx`insert into public.study_attempts (id,user_id,mode,section_id,bank_version,source_version,started_at)
 values (${a.id},${uid},${a.mode},${a.sectionId},${a.bankVersion},${a.sourceVersion},${a.startedAt})`;
    const questions = a.questions.map((q, position) => ({
      user_id: uid,
      attempt_id: a.id,
      question_id: q.id,
      question_revision: q.revision ?? 1,
      position,
      choice_order: q.choices.map((c) => c.id),
      question_snapshot: tx.json(q),
    }));
    await tx`insert into public.attempt_questions ${tx(questions)}`;
    return;
  }
  await tx`update public.study_attempts set revision=revision+1,status=${a.status},cursor_index=${a.cursor},updated_at=now(),ended_at=${a.completedAt ?? a.cancelledAt ?? null},correct_count=${result?.correct ?? null},graded_count=${result?.total ?? null},timing=${a.timing ? tx.json(a.timing) : null} where user_id=${uid} and id=${a.id}`;
  const answers = a.questions.flatMap((q) => {
    const selected = a.answers[q.id] ?? null;
    const taught = a.taught?.includes(q.id) ?? false;
    const resolved =
      a.mode === "practice" ? a.checked.includes(q.id) : !!result;
    if (
      a.answers[q.id] === prior.answers[q.id] &&
      resolved === prior.checked.includes(q.id)
    )
      return [];
    return [
      {
        user_id: uid,
        attempt_id: a.id,
        question_id: q.id,
        selected_choice_id: selected,
        taught,
        is_correct: resolved && !taught ? selected === q.correctChoiceId : null,
        checked_at: resolved ? new Date().toISOString() : null,
      },
    ];
  });
  if (answers.length)
    await tx`insert into public.attempt_answers ${tx(answers)}
 on conflict(user_id,attempt_id,question_id) do update set selected_choice_id=excluded.selected_choice_id,taught=excluded.taught,is_correct=excluded.is_correct,checked_at=excluded.checked_at,updated_at=now()`;
  if (a.mode === "review" && a.sectionId && result?.passed)
    await tx`update public.section_progress set first_passed_at=coalesce(first_passed_at,${a.completedAt!}) where user_id=${uid} and section_id=${a.sectionId}`;
}

export class Conflict extends Error {}
export async function progress(user: Identity, command?: Change) {
  const uid = user.id;
  return database().begin(async (tx) => {
    // Pooler connections are shared. Scope identity and timeouts to this transaction only.
    await tx`select set_config('app.learner_id', ${uid}, true),
      set_config('statement_timeout', '8s', true), set_config('lock_timeout', '3s', true)`;
    await tx`insert into public.profiles(user_id) values (${uid}) on conflict do nothing`;
    // A single attempt is sufficient for answers, timing, navigation within a quiz and scoring.
    const target =
      command && "id" in command.action ? command.action.id : undefined;
    const {
      profile: prior,
      revision,
      lastRequest,
    } = await load(tx, user, target);
    if (command && command.owner !== uid) throw new Conflict();
    if (!command || command.requestId === lastRequest)
      return { profile: prior, revision, events: [] };
    if (command.revision !== revision) throw new Conflict();
    const { profile, events } = transition(prior, command);
    if (profile === prior) return { profile, revision, events };
    if (command.action.kind === "clearProfile") {
      await tx`delete from public.study_attempts where user_id=${uid}`;
      await tx`delete from public.section_progress where user_id=${uid}`;
    }
    for (const [section, m] of Object.entries(
      profile.sectionMilestones ?? {},
    )) {
      if (m === prior.sectionMilestones?.[section]) continue;
      await tx`insert into public.section_progress(user_id,section_id,first_accessed_at,last_accessed_at,practice_completed_at,review_started_at,review_completed_at)
 values (${uid},${section},${m.firstAccessedAt ?? null},${m.lastAccessedAt ?? null},${m.practiceCompletedAt ?? null},${m.reviewStartedAt ?? null},${m.reviewCompletedAt ?? null})
 on conflict(user_id,section_id) do update set last_accessed_at=excluded.last_accessed_at,practice_completed_at=excluded.practice_completed_at,review_started_at=excluded.review_started_at,review_completed_at=excluded.review_completed_at`;
    }
    for (const [i, a] of profile.attempts.entries())
      if (prior.attempts[i] !== a)
        await saveAttempt(tx, uid, a, prior.attempts[i]);
    // Background instrumentation must not invalidate another tab's study actions.
    if (
      command.action.kind === "pause" ||
      command.action.kind === "viewQuestion"
    )
      return { profile, revision, events };
    await tx`update public.profiles set current_view=${tx.json(profile.view)},last_section_id=${profile.lastSectionId ?? null},revision=revision+1,last_request=${command.requestId} where user_id=${uid}`;
    return { profile, revision: revision + 1, events };
  });
}
