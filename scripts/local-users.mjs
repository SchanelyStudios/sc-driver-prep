import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

const { API_URL, SECRET_KEY } = JSON.parse(
  execFileSync("supabase", ["status", "-o", "json"], { encoding: "utf8" }),
);
if (API_URL !== "http://127.0.0.1:54321")
  throw new Error("Expected the local Supabase stack.");
const { auth } = createClient(API_URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
for (const email of ["learner@example.com", "other@example.com"]) {
  const { error } = await auth.admin.createUser({ email, email_confirm: true });
  if (error && error.code !== "email_exists") throw error;
  console.log("Local learner ready:", email);
}
