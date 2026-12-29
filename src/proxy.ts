import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseConfig } from "@/lib/supabase/config";

export async function proxy(request: NextRequest) {
  if (
    !request.cookies
      .getAll()
      .some(
        ({ name }) => name.startsWith("sb-") && name.includes("-auth-token"),
      )
  )
    return NextResponse.next();
  const { url, key } = supabaseConfig();
  const pending = new Headers();
  const cookies = new NextResponse().cookies;
  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(updates, headers) {
        for (const { name, value, options } of updates) {
          request.cookies.set(name, value);
          cookies.set(name, value, options);
        }
        for (const [name, value] of Object.entries(headers))
          pending.set(name, value);
      },
    },
  });
  // Refresh only. Protected operations must verify the identity independently.
  await client.auth.getClaims();
  const response = NextResponse.next({ request });
  for (const cookie of cookies.getAll()) response.cookies.set(cookie);
  pending.forEach((value, name) => response.headers.set(name, value));
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manual-signs/).*)"],
};
