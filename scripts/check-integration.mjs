// Derive only public browser configuration from the local CLI. Never print its full output.
import { execFileSync } from "node:child_process";

const { API_URL, PUBLISHABLE_KEY } = JSON.parse(
  execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8" }),
);
if (
  API_URL !== "http://127.0.0.1:54321" ||
  !PUBLISHABLE_KEY?.startsWith("sb_publishable_")
) {
  throw new Error("Expected local Supabase. Run npx supabase start first.");
}
for (const script of ["db:test", "db:restore-check", "test:production"]) {
  execFileSync("npm", ["run", script], {
    stdio: "inherit",
    env: {
      ...process.env,
      NEXT_PUBLIC_SUPABASE_URL: API_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
    },
  });
}
