import { createClient } from "@/lib/supabase/server";
import { progress, Conflict } from "@/features/study/server/database";
import { change, InvalidAction } from "@/features/study/server/transition";

const headers = { "Cache-Control": "private, no-store" };
function failure(status: number) {
  return new Response(null, { status, headers });
}
const limit = 4096;
async function readCommand(request: Request) {
  if (Number(request.headers.get("content-length")) > limit)
    return failure(413);
  const reader = request.body?.getReader();
  if (!reader) return failure(400);
  const buffer = new Uint8Array(limit);
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (size + value.length > limit) {
      await reader.cancel();
      return failure(413);
    }
    buffer.set(value, size);
    size += value.length;
  }
  try {
    const result = change.safeParse(
      JSON.parse(new TextDecoder().decode(buffer.subarray(0, size))),
    );
    return result.success ? result.data : failure(400);
  } catch {
    return failure(400);
  }
}
async function handle(request: Request) {
  try {
    const client = await createClient();
    const {
      data: { user },
      error,
    } = await client.auth.getUser();
    if (error && (error.status ?? 0) >= 500) return failure(503);
    if (!user?.email || !user.email_confirmed_at) return failure(401);
    const command =
      request.method === "POST" ? await readCommand(request) : undefined;
    if (command instanceof Response) return command;
    const result = await progress({ id: user.id, email: user.email }, command);
    // Question snapshots never change after assignment. The client already has them.
    const action = command?.action;
    if (action && "id" in action) {
      return Response.json(
        {
          ...result,
          partial: true,
          profile: {
            ...result.profile,
            attempts: result.profile.attempts.map((a) => ({
              ...a,
              questions: undefined,
            })),
          },
        },
        { headers },
      );
    }
    return Response.json(result, {
      headers,
    });
  } catch (e) {
    if (e instanceof Conflict) return failure(409);
    if (e instanceof InvalidAction) return failure(400);
    console.error(
      "Study database request failed",
      e instanceof Error ? e.name : "unknown",
    );
    return failure(503);
  }
}
export const GET = handle;
export function POST(request: Request) {
  if (
    request.headers.get("content-type") !== "application/json" ||
    request.headers.get("x-study-request") !== "1" ||
    (request.headers.has("sec-fetch-site") &&
      request.headers.get("sec-fetch-site") !== "same-origin")
  )
    return failure(403);
  return handle(request);
}
