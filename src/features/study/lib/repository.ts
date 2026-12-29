"use client";
import { studyAnalytics } from "../analytics/client";
import type { StudyEvent } from "../analytics/types";
import type { Action, Change } from "../server/transition";
import type { Profile, Mode, View, Attempt } from "../types";

type Snapshot = {
  profile: Profile | null;
  pending: boolean;
  error: string | null;
  reload: boolean;
};
const initial: Snapshot = {
  profile: null,
  pending: false,
  error: null,
  reload: false,
};
let state = initial;
let owner: string | undefined;
let revision = 0;
let running = false;
const queue: Change[] = [];
const listeners = new Set<() => void>();
function set(patch: Partial<Snapshot>) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}
export const progressRepository = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  getSnapshot: () => state,
  getServerSnapshot: () => initial,
};

async function sync() {
  if (running || !owner || state.reload) return;
  running = true;
  set({ pending: true, error: null });
  try {
    do {
      const change = queue[0];
      if (change) change.revision = revision;
      const response = await fetch("/api/study", {
        method: change ? "POST" : "GET",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Study-Request": "1" },
        body: change ? JSON.stringify(change) : undefined,
        signal: AbortSignal.timeout(15000),
        keepalive: !!change,
      });
      if (
        response.status >= 400 &&
        response.status < 500 &&
        response.status !== 429 &&
        response.status !== 408
      ) {
        set({
          reload: true,
          profile: response.status === 401 ? null : state.profile,
          error:
            response.status === 409
              ? "Progress changed in another session. Reload to see the latest saved work. Pending changes may be lost."
              : response.status === 401
                ? "Your session ended. Reload to sign in again. Only confirmed changes were saved."
                : "This change could not be applied. Reload your saved progress.",
        });
        return;
      }
      if (!response.ok) throw Error();
      const result: { revision: number; events: StudyEvent[] } & (
        | {
            partial: true;
            profile: Omit<Profile, "attempts"> & {
              attempts: Omit<Attempt, "questions">[];
            };
          }
        | { partial?: false; profile: Profile }
      ) = await response.json();
      if (result.profile.id !== owner) {
        set({
          reload: true,
          profile: null,
          error: "Account changed. Reload to continue.",
        });
        return;
      }
      let profile: Profile;
      if (result.partial) {
        const update = result.profile.attempts[0];
        if (
          !state.profile ||
          !update ||
          !state.profile.attempts.some((a) => a.id === update.id)
        ) {
          set({
            reload: true,
            error: "Your session changed. Reload your progress.",
          });
          return;
        }
        profile = {
          ...result.profile,
          attempts: state.profile.attempts.map((a) =>
            a.id === update.id ? { ...update, questions: a.questions } : a,
          ),
        };
      } else profile = result.profile;
      revision = result.revision;
      if (change) {
        queue.shift();
        if (change.action.kind === "clearProfile")
          studyAnalytics.clearProfile(owner);
        for (const event of result.events)
          studyAnalytics.record(
            event.name,
            event,
            event.data,
            event.occurredAt,
          );
      }
      set({ profile });
    } while (queue.length);
  } catch {
    set({
      error: state.profile
        ? "Changes haven’t been confirmed. Keep this tab open and retry."
        : "Could not load your progress. Check your connection and retry.",
    });
  } finally {
    running = false;
    set({ pending: false });
  }
}

function send(action: Action) {
  if (!owner || !state.profile || state.error) return;
  queue.push({
    requestId: crypto.randomUUID(),
    owner,
    sessionId: studyAnalytics.getSessionId(),
    revision,
    action,
  });
  void sync();
}
export const studyActions = {
  activateLearner(id: string) {
    if (owner === id) return;
    owner = id;
    void sync();
  },
  retry() {
    void sync();
  },
  hasPending() {
    return (
      !state.reload &&
      queue.some(
        ({ action }) =>
          action.kind !== "pause" && action.kind !== "viewQuestion",
      )
    );
  },
  navigate(view: View) {
    send({ kind: "navigate", view });
  },
  start(mode: Mode, sectionId: string | null) {
    send({ kind: "start", mode, sectionId });
  },
  viewQuestion(id: string, questionId: string, visitId: string) {
    send({ kind: "viewQuestion", id, questionId, visitId });
  },
  pause(id: string, reason: "visibility" | "pagehide") {
    send({ kind: "pause", id, reason });
  },
  answer(id: string, questionId: string, choiceId: string) {
    send({ kind: "answer", id, questionId, choiceId });
  },
  teach(id: string) {
    send({ kind: "teach", id });
  },
  check(id: string) {
    send({ kind: "check", id });
  },
  complete(id: string) {
    send({ kind: "complete", id });
  },
  cancel(id: string) {
    send({ kind: "cancel", id });
  },
  cursor(
    id: string,
    cursor: number,
    direction: "jump" | "previous" | "next" = "jump",
  ) {
    send({ kind: "cursor", id, cursor, direction });
  },
  clearProfile() {
    send({ kind: "clearProfile" });
  },
};
