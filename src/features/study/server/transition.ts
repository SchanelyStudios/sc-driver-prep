import type {
  Attempt,
  Profile,
  Question,
  SectionMilestones,
  View,
} from "../types";
import {
  answerQuestion,
  checkPracticeAnswer,
  teachPracticeQuestion,
  completeAttempt,
  cancelAttempt,
  score,
} from "../lib/engine";
import { createAnalyticsClient } from "../analytics/client";
import type { EventContext } from "../analytics/types";
import {
  activateAttempt,
  pauseAttempt,
  millisecondsBetween,
} from "../lib/activity";

import { createAttempt, sections } from "../data";
import { z } from "zod";
const id = z.uuid();
const section = z
  .string()
  .refine((value) => sections.some((s) => s.id === value));
const key = z.string().min(1).max(120);
const action = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("navigate"),
    view: z.discriminatedUnion("screen", [
      z.strictObject({ screen: z.literal("dashboard") }),
      z.strictObject({ screen: z.literal("section"), sectionId: section }),
      z.strictObject({ screen: z.literal("attempt"), attemptId: id }),
    ]),
  }),
  z.strictObject({
    kind: z.literal("start"),
    mode: z.enum(["practice", "review", "comprehensive"]),
    sectionId: section.nullable(),
  }),
  z.strictObject({
    kind: z.literal("viewQuestion"),
    id,
    questionId: key,
    visitId: id,
  }),
  z.strictObject({
    kind: z.literal("pause"),
    id,
    reason: z.enum(["visibility", "pagehide"]),
  }),
  z.strictObject({
    kind: z.literal("answer"),
    id,
    questionId: key,
    choiceId: key,
  }),
  z.strictObject({
    kind: z.enum(["complete", "cancel", "teach", "check"]),
    id,
  }),
  z.strictObject({
    kind: z.literal("cursor"),
    id,
    cursor: z.int().nonnegative(),
    direction: z.enum(["next", "previous", "jump"]),
  }),
  z.strictObject({ kind: z.literal("clearProfile") }),
]);
export type Action = z.infer<typeof action>;
export const change = z.strictObject({
  owner: id,
  revision: z.int().nonnegative(),
  requestId: id,
  sessionId: id,
  action,
});
export type Change = z.infer<typeof change>;
export class InvalidAction extends Error {}
export function transition(initial: Profile, { action: c, sessionId }: Change) {
  let current = initial;
  const studyAnalytics = {
    ...createAnalyticsClient(),
    getSessionId: () => sessionId,
  };
  function updateProfile(fn: (p: Profile) => Profile) {
    current = fn(current);
  }
  function context(
    profile: Profile,
    attempt?: Attempt,
    question?: Question,
  ): EventContext {
    return {
      profileId: profile.id,
      attemptId: attempt?.id,
      sectionId: question?.sectionId ?? attempt?.sectionId ?? undefined,
      mode: attempt?.mode,
      bankVersion: attempt?.bankVersion,
      sourceVersion: attempt?.sourceVersion,
      questionId: question?.id,
      questionRevision: question?.revision,
    };
  }
  function withAttempt(profile: Profile, attempt: Attempt): Profile {
    return {
      ...profile,
      attempts: profile.attempts.map((a) =>
        a.id === attempt.id ? attempt : a,
      ),
    };
  }
  function mutateAttempt(
    id: string,
    transform: (profile: Profile, attempt: Attempt, now: string) => Profile,
  ) {
    updateProfile((p) => {
      const attempt = p.attempts.find((a) => a.id === id);
      return attempt ? transform(p, attempt, new Date().toISOString()) : p;
    });
  }
  function accessSection(
    profile: Profile,
    sectionId: string,
    now: string,
  ): Profile {
    const prior = profile.sectionMilestones?.[sectionId] ?? {};
    if (!prior.firstAccessedAt)
      studyAnalytics.record(
        "section_first_accessed",
        { profileId: profile.id, sectionId },
        {},
        now,
      );
    return {
      ...profile,
      lastSectionId: sectionId === "S12" ? profile.lastSectionId : sectionId,
      sectionMilestones: {
        ...profile.sectionMilestones,
        [sectionId]: {
          ...prior,
          firstAccessedAt: prior.firstAccessedAt ?? now,
          lastAccessedAt: now,
        },
      },
    };
  }
  function milestone(
    profile: Profile,
    sectionId: string,
    key: keyof SectionMilestones,
    now: string,
  ): Profile {
    const prior = profile.sectionMilestones?.[sectionId] ?? {};
    return {
      ...profile,
      sectionMilestones: {
        ...profile.sectionMilestones,
        [sectionId]: { ...prior, [key]: prior[key] ?? now },
      },
    };
  }
  function pause(
    profile: Profile,
    attempt: Attempt,
    reason: "navigation" | "visibility" | "pagehide" | "profile-switch",
    now: string,
  ): Attempt {
    if (attempt.status !== "in-progress" || !attempt.timing?.activeSince)
      return attempt;
    studyAnalytics.record(
      "session_paused",
      context(profile, attempt),
      { reason },
      now,
    );
    return pauseAttempt(attempt, now, studyAnalytics.getSessionId());
  }
  function continueQuestion(
    profile: Profile,
    attempt: Attempt,
    direction: "next" | "previous" | "jump" | "finish",
    nextQuestionId: string | null,
    now: string,
  ) {
    const q = attempt.questions[attempt.cursor];
    const timing = attempt.timing?.questions[q.id];
    studyAnalytics.record(
      "question_continued",
      context(profile, attempt, q),
      {
        nextQuestionId,
        direction,
        sinceViewMs: millisecondsBetween(timing?.lastViewedAt, now),
        sinceCheckMs: millisecondsBetween(timing?.checkedAt, now),
      },
      now,
    );
  }
  const studyActions = {
    navigate(view: View) {
      updateProfile((p) => {
        const now = new Date().toISOString();
        const currentId = p.view.screen === "attempt" ? p.view.attemptId : null;
        const current = p.attempts.find((a) => a.id === currentId);
        let next =
          current && (view.screen !== "attempt" || view.attemptId !== currentId)
            ? withAttempt(p, pause(p, current, "navigation", now))
            : p;
        if (view.screen === "section")
          next = accessSection(next, view.sectionId, now);
        return { ...next, view };
      });
    },
    start(attempt: Attempt) {
      updateProfile((profile) => {
        // Starting the same mode twice cannot create two simultaneous reviews.
        const existing = profile.attempts.find(
          (a) =>
            a.mode === attempt.mode &&
            a.sectionId === attempt.sectionId &&
            a.status === "in-progress",
        );
        if (existing)
          return {
            ...profile,
            view: { screen: "attempt", attemptId: existing.id },
          };
        let p = attempt.sectionId
          ? accessSection(profile, attempt.sectionId, attempt.startedAt)
          : profile;
        if (attempt.mode === "practice")
          studyAnalytics.record(
            "practice_started",
            context(p, attempt),
            { questionCount: attempt.questions.length },
            attempt.startedAt,
          );
        else
          studyAnalytics.record(
            "review_started",
            context(p, attempt),
            { questionCount: attempt.questions.length },
            attempt.startedAt,
          );
        if (attempt.mode === "review" && attempt.sectionId) {
          if (!p.sectionMilestones?.[attempt.sectionId]?.reviewStartedAt)
            studyAnalytics.record(
              "section_review_first_started",
              context(p, attempt),
              {},
              attempt.startedAt,
            );
          p = milestone(
            p,
            attempt.sectionId,
            "reviewStartedAt",
            attempt.startedAt,
          );
        }
        return {
          ...p,
          attempts: [...p.attempts, attempt],
          view: { screen: "attempt", attemptId: attempt.id },
        };
      });
    },
    viewQuestion(id: string, questionId: string, visitId: string) {
      mutateAttempt(id, (p, a, now) => {
        if (
          a.status !== "in-progress" ||
          a.questions[a.cursor].id !== questionId ||
          a.timing?.questions[questionId]?.lastVisitId === visitId
        )
          return p;
        const resumed =
          !!a.timing?.pausedAt ||
          (!!a.timing &&
            a.timing.activeSessionId !== studyAnalytics.getSessionId());
        const active = activateAttempt(a, now, studyAnalytics.getSessionId());
        const prior = active.timing!.questions[questionId];
        const next = {
          ...active,
          timing: {
            ...active.timing!,
            questions: {
              ...active.timing!.questions,
              [questionId]: {
                ...prior,
                firstViewedAt: prior?.firstViewedAt ?? now,
                lastViewedAt: now,
                lastVisitId: visitId,
              },
            },
          },
        };
        if (resumed)
          studyAnalytics.record(
            "session_resumed",
            context(p, a),
            { questionCount: a.questions.length },
            now,
          );
        studyAnalytics.record(
          "question_viewed",
          context(p, a, a.questions[a.cursor]),
          { visitId },
          now,
        );
        return withAttempt(p, next);
      });
    },
    pause(id: string, reason: "visibility" | "pagehide") {
      mutateAttempt(id, (p, a, now) =>
        withAttempt(p, pause(p, a, reason, now)),
      );
    },
    answer(id: string, questionId: string, choiceId: string) {
      mutateAttempt(id, (p, a, now) => {
        const next = answerQuestion(a, questionId, choiceId);
        if (next === a || a.answers[questionId] === choiceId) return p;
        const q = a.questions.find((q) => q.id === questionId)!;
        const prior = a.timing?.questions[questionId];
        studyAnalytics.record(
          "answer_selected",
          context(p, a, q),
          {
            answerId: choiceId,
            sinceViewMs: millisecondsBetween(prior?.lastViewedAt, now),
          },
          now,
        );
        if (prior)
          next.timing = {
            ...a.timing!,
            questions: {
              ...a.timing!.questions,
              [questionId]: { ...prior, lastSelectedAt: now },
            },
          };
        return withAttempt(p, { ...next, updatedAt: now });
      });
    },
    teach(id: string) {
      studyActions.check(id, true);
    },
    check(id: string, teach = false) {
      mutateAttempt(id, (profile, a, now) => {
        let p = profile;
        const next = teach ? teachPracticeQuestion(a) : checkPracticeAnswer(a);
        if (next === a) return p;
        const q = a.questions[a.cursor];
        const answerId = a.answers[q.id];
        const prior = a.timing?.questions[q.id];
        if (!teach)
          studyAnalytics.record(
            "answer_checked",
            context(p, a, q),
            {
              answerId,
              correct: answerId === q.correctChoiceId,
              sinceSelectionMs: millisecondsBetween(prior?.lastSelectedAt, now),
            },
            now,
          );
        studyAnalytics.record(
          "question_completed",
          context(p, a, q),
          {
            answerId: teach ? null : answerId,
            correct: teach ? null : answerId === q.correctChoiceId,
            completion: teach ? "practice-teach" : "practice-check",
          },
          now,
        );
        if (prior)
          next.timing = {
            ...a.timing!,
            questions: {
              ...a.timing!.questions,
              [q.id]: { ...prior, checkedAt: now },
            },
          };
        if (next.checked.length === next.questions.length && a.sectionId) {
          const first =
            !p.sectionMilestones?.[a.sectionId]?.practiceCompletedAt;
          studyAnalytics.record(
            "section_practice_completed",
            context(p, a),
            { first, questionCount: a.questions.length },
            now,
          );
          p = milestone(p, a.sectionId, "practiceCompletedAt", now);
        }
        return withAttempt(p, { ...next, updatedAt: now });
      });
    },
    cursor(
      id: string,
      cursor: number,
      direction: "next" | "previous" | "jump" = "jump",
    ) {
      mutateAttempt(id, (p, a, now) => {
        if (a.status !== "in-progress") return p;
        const nextCursor = Math.max(
          0,
          Math.min(cursor, a.questions.length - 1),
        );
        if (nextCursor === a.cursor) return p;
        continueQuestion(p, a, direction, a.questions[nextCursor].id, now);
        const prior = a.timing?.questions[a.questions[a.cursor].id];
        const next = { ...a, cursor: nextCursor, updatedAt: now };
        if (prior)
          next.timing = {
            ...a.timing!,
            questions: {
              ...a.timing!.questions,
              [a.questions[a.cursor].id]: { ...prior, lastContinuedAt: now },
            },
          };
        return withAttempt(p, next);
      });
    },
    complete(id: string) {
      mutateAttempt(id, (profile, a, now) => {
        if (a.status !== "in-progress") return profile;
        let p = profile;
        const completed = completeAttempt(a, now);
        const next = pauseAttempt(
          { ...completed, updatedAt: now },
          now,
          studyAnalytics.getSessionId(),
        );
        continueQuestion(p, a, "finish", null, now);
        const elapsedMs = millisecondsBetween(a.startedAt, now) ?? 0;
        const activeMs = next.timing!.activeMs;
        if (a.mode === "practice")
          studyAnalytics.record(
            "practice_finished",
            context(p, a),
            { elapsedMs, activeMs },
            now,
          );
        else {
          const result = score(a);
          studyAnalytics.record(
            "review_completed",
            context(p, a),
            {
              correct: result.correct,
              total: result.total,
              passed: result.passed,
              elapsedMs,
              activeMs,
            },
            now,
          );
          for (const q of a.questions)
            studyAnalytics.record(
              "question_completed",
              context(p, a, q),
              {
                answerId: a.answers[q.id] ?? null,
                correct: a.answers[q.id] === q.correctChoiceId,
                completion: "review-submit",
              },
              now,
            );
          if (a.mode === "review" && a.sectionId) {
            if (!p.sectionMilestones?.[a.sectionId]?.reviewCompletedAt)
              studyAnalytics.record(
                "section_review_first_completed",
                context(p, a),
                { passed: result.passed },
                now,
              );
            p = milestone(p, a.sectionId, "reviewCompletedAt", now);
          }
        }
        return withAttempt(p, next);
      });
    },
    cancel(id: string) {
      mutateAttempt(id, (p, a, now) => {
        if (a.status !== "in-progress" || a.mode !== "comprehensive") return p;
        const next = pauseAttempt(
          cancelAttempt(a, now),
          now,
          studyAnalytics.getSessionId(),
        );
        studyAnalytics.record(
          "review_cancelled",
          context(p, a),
          {
            elapsedMs: millisecondsBetween(a.startedAt, now) ?? 0,
            activeMs: next.timing!.activeMs,
          },
          now,
        );
        return { ...withAttempt(p, next), view: { screen: "dashboard" } };
      });
    },
    clearProfile() {
      updateProfile((p) => {
        studyAnalytics.clearProfile(p.id);
        return {
          ...p,
          attempts: [],
          sectionMilestones: {},
          lastSectionId: undefined,
          view: { screen: "dashboard" },
        };
      });
    },
  };
  if ("id" in c && !initial.attempts.some((a) => a.id === c.id))
    throw new InvalidAction();
  switch (c.kind) {
    case "navigate": {
      const v = c.view;
      if (
        v.screen === "attempt" &&
        !initial.attempts.some(
          (a) => a.id === v.attemptId && a.status !== "cancelled",
        )
      )
        throw new InvalidAction();
      studyActions.navigate(v);
      break;
    }
    case "start":
      if (
        c.mode === "comprehensive"
          ? c.sectionId !== null
          : !sections.some(
              (s) => s.id === c.sectionId && s.type === "instructional",
            )
      )
        throw new InvalidAction();
      studyActions.start(createAttempt(c.mode, c.sectionId));
      break;
    case "answer": {
      const attempt = initial.attempts.find((a) => a.id === c.id)!;
      const q = attempt.questions[attempt.cursor];
      if (
        q.id !== c.questionId ||
        !q.choices.some((choice) => choice.id === c.choiceId)
      )
        throw new InvalidAction();
      studyActions.answer(c.id, c.questionId, c.choiceId);
      break;
    }
    case "viewQuestion":
      studyActions.viewQuestion(c.id, c.questionId, c.visitId);
      break;
    case "pause":
      studyActions.pause(c.id, c.reason);
      break;
    case "cursor":
      studyActions.cursor(c.id, c.cursor, c.direction);
      break;
    case "clearProfile":
      studyActions.clearProfile();
      break;
    case "complete": {
      const a = initial.attempts.find((a) => a.id === c.id)!;
      if (a.mode === "practice" && a.checked.length !== a.questions.length)
        throw new InvalidAction();
      studyActions.complete(c.id);
      break;
    }
    default:
      studyActions[c.kind](c.id);
  }
  return { profile: current, events: studyAnalytics.read() };
}
