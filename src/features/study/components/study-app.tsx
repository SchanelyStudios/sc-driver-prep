"use client";
import { useEffect, useState } from "react";
import { Box } from "@/components/ui/box";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { Sidebar } from "./sidebar";
import { Dashboard } from "./dashboard";
import { Welcome } from "./welcome";
import { SectionOverview } from "./section-overview";
import { QuizSession } from "./quiz-session";
import { Results } from "./results";
import { useStudy } from "../hooks/use-study";
import { sections } from "../data";
import { studyActions } from "../lib/repository";
import type { Mode } from "../types";
const styles = {
  shell: "min-h-dvh lg:flex",
  mainColumn: "min-w-0 flex-1",
  main: "mx-auto min-h-[80vh] w-full max-w-6xl px-5 pb-12 pt-7 sm:px-9 sm:pt-10 xl:px-12",
  footer:
    "mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-6 sm:px-9 xl:px-12",
  loading: "flex min-h-dvh items-center justify-center text-muted",
  alert:
    "sticky top-0 z-50 border-b border-danger/20 bg-danger-soft px-5 py-4 text-sm text-danger",
  modalBody: "pt-4",
};
export function StudyApp({
  learner,
}: {
  learner: { id: string; email: string } | null;
}) {
  const { profile: stored, error: issue, pending: saving, reload } = useStudy();
  const [reset, setReset] = useState(false);
  const [startReviewOpen, setStartReviewOpen] = useState(false);
  const [active, setActive] = useState(true);
  const profile =
    active && learner && stored?.id === learner.id ? stored : null;
  useEffect(() => {
    const {
      data: { subscription },
    } = createClient().auth.onAuthStateChange((event, session) => {
      if (
        (event === "SIGNED_OUT" && learner) ||
        (event === "SIGNED_IN" && session?.user.id !== learner?.id)
      ) {
        setActive(false);
        window.location.reload();
      }
    });
    return () => subscription.unsubscribe();
  }, [learner]);
  useEffect(() => {
    if (learner) studyActions.activateLearner(learner.id);
    const warn = (event: BeforeUnloadEvent) => {
      if (studyActions.hasPending()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [learner]);
  const view = profile?.view;
  const attempt =
    view?.screen === "attempt"
      ? profile?.attempts.find((a) => a.id === view.attemptId)
      : undefined;
  const focusKey = `${profile?.id}:${JSON.stringify(view)}:${attempt?.status}`;
  useEffect(() => {
    document.querySelector<HTMLElement>("[data-page-heading]")?.focus();
  }, [focusKey]);
  function begin(mode: Mode, sectionId: string | null) {
    studyActions.start(mode, sectionId);
  }
  function start(mode: Mode, sectionId: string | null) {
    const pending = profile?.attempts.find(
      (a) =>
        a.mode === mode &&
        a.sectionId === sectionId &&
        a.status === "in-progress",
    );
    if (pending) {
      studyActions.navigate({ screen: "attempt", attemptId: pending.id });
      return;
    }
    if (mode === "comprehensive") setStartReviewOpen(true);
    else begin(mode, sectionId);
  }
  if (!learner) return <Welcome />;
  const alerts = issue && (
    <Box
      role="alert"
      className={styles.alert}
      direction="row"
      align="center"
      justify="between"
      wrap
    >
      <Text>{issue}</Text>
      <Button
        variant="secondary"
        onClick={() =>
          reload ? window.location.reload() : studyActions.retry()
        }
      >
        {reload ? "Reload" : "Retry"}
      </Button>
    </Box>
  );
  if (!active || !profile)
    return (
      <main id="main-content" className={styles.loading}>
        {alerts ?? "Loading your progress…"}
      </main>
    );
  const confirm = (
    <Dialog
      open={reset}
      onClose={() => setReset(false)}
      title="Clear this account’s progress?"
    >
      <Box className={styles.modalBody}>
        <Text variant="small" tone="muted">
          This permanently removes your practice sessions, reviews, and scores
          across all devices. Other learners keep their progress.
        </Text>
        <Box direction="row" wrap justify="end">
          <Button variant="secondary" onClick={() => setReset(false)}>
            Keep my progress
          </Button>
          <Button
            variant="danger"
            disabled={saving || !!issue}
            onClick={() => {
              studyActions.clearProfile();
              setReset(false);
            }}
          >
            Clear saved data
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
  const section =
    view?.screen === "section"
      ? sections.find((s) => s.id === view.sectionId)
      : undefined;
  return (
    <>
      {alerts}
      <div className={styles.shell} inert={!!issue}>
        <Sidebar profile={profile} />
        <div className={styles.mainColumn}>
          <main className={styles.main} id="main-content">
            {attempt && attempt.status !== "cancelled" ? (
              attempt.status === "completed" ? (
                <Results
                  key={attempt.id}
                  attempt={attempt}
                  profile={profile}
                  onStart={start}
                />
              ) : (
                <QuizSession key={attempt.id} attempt={attempt} />
              )
            ) : section ? (
              <SectionOverview
                key={section.id}
                section={section}
                profile={profile}
                onStart={start}
              />
            ) : (
              <Dashboard profile={profile} onStart={start} />
            )}
          </main>
          <footer className={styles.footer}>
            <Text variant="caption" tone="muted">
              {saving ? "Saving…" : "Saved to your account"} · Independent SCDMV
              manual practice
            </Text>
            <Box direction="row" gap="sm" wrap>
              <Button variant="quiet" size="sm" onClick={() => setReset(true)}>
                Clear progress
              </Button>
            </Box>
          </footer>
        </div>
      </div>
      {startReviewOpen && (
        <Dialog
          open
          onClose={() => setStartReviewOpen(false)}
          title="Start a new comprehensive review?"
        >
          <Box className={styles.modalBody}>
            <Text variant="small" tone="muted">
              You’ll get 40 questions from across the manual. There’s no time
              limit, and you can leave and resume whenever you need. Your
              previous completed scores will stay saved.
            </Text>
            <Box direction="row" wrap justify="end">
              <Button
                variant="secondary"
                onClick={() => setStartReviewOpen(false)}
              >
                Not now
              </Button>
              <Button
                onClick={() => {
                  setStartReviewOpen(false);
                  begin("comprehensive", null);
                }}
              >
                Start comprehensive review
              </Button>
            </Box>
          </Box>
        </Dialog>
      )}
      {confirm}
    </>
  );
}
