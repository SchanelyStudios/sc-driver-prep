"use client";
import { Button } from "@/components/ui/button";
const styles = {
  root: "mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 px-6",
  heading: "text-2xl font-bold",
};
export default function StudyError({ retry }: { retry: () => void }) {
  return (
    <main id="main-content" className={styles.root}>
      <h1 className={styles.heading}>We couldn’t open your study session.</h1>
      <p role="alert">
        Check your connection and try again. Your last confirmed save is still
        available.
      </p>
      <Button onClick={() => retry()}>Try again</Button>
    </main>
  );
}
