import { createClient } from "@/lib/supabase/server";

export async function GET() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_SUPABASE_URL !== "http://127.0.0.1:54321"
  )
    return new Response(null, { status: 404 });

  const client = await createClient();
  const { data, error } = await client
    .from("profiles")
    .select("user_id")
    .limit(3);
  const { data: identity } = await client.auth.getClaims();
  const authenticated = Boolean(identity?.claims.sub);
  const ok = authenticated
    ? !error && data.every((row) => row.user_id === identity?.claims.sub)
    : error?.code === "42501";
  return Response.json(
    { ok, authenticated, rows: data?.length ?? 0 },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
