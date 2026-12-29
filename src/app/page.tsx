import { io } from "next/cache";
import { Suspense } from "react";
import { StudyApp } from "@/features/study/components/study-app";
import { createClient } from "@/lib/supabase/server";

async function Session() {
  await io();
  const client = await createClient();
  const {
    data: { user },
  } = await client.auth.getUser();
  const learner =
    user?.email && user.email_confirmed_at
      ? { id: user.id, email: user.email }
      : null;
  return <StudyApp key={learner?.id ?? "guest"} learner={learner} />;
}
export default function Home() {
  return (
    <Suspense fallback={<main role="status">Checking your session…</main>}>
      <Session />
    </Suspense>
  );
}
