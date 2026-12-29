import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseConfig } from "./config";

// Server Components read the session refreshed by Proxy.
export async function createClient() {
  const { url, key } = supabaseConfig();
  const store = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (updates) => {
        try {
          for (const { name, value, options } of updates)
            store.set(name, value, options);
        } catch (error) {
          if (!(
            error instanceof Error &&
            error.message.includes("Cookies can only be modified")
          ))
            throw error;
        }
      },
    },
  });
}
