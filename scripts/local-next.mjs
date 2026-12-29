// Resolve only the local database URL at startup. Never write it to disk.
import { execFileSync } from "node:child_process";
const { DB_URL, API_URL } = JSON.parse(
  execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8" }),
);
if (
  API_URL !== "http://127.0.0.1:54321" ||
  new URL(DB_URL).host !== "127.0.0.1:54322"
)
  throw Error("Expected local Supabase. Run npx supabase start.");
process.env.STUDY_LOCAL_DATABASE_URL = DB_URL;
process.argv.splice(1, 1, "next");
await import("next/dist/bin/next");
