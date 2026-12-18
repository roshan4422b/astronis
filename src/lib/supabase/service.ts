import "server-only";

import { createClient } from "@supabase/supabase-js";

export class SupabaseServiceConfigurationError extends Error {
  constructor(readonly variableName: "NEXT_PUBLIC_SUPABASE_URL" | "SUPABASE_SERVICE_ROLE_KEY") {
    super(`Invalid server configuration: ${variableName}.`);
    this.name = "SupabaseServiceConfigurationError";
  }
}

function isValidServiceRoleJwt(value: string) {
  const segments = value.split(".");
  if (segments.length !== 3) return false;
  try {
    const payload = segments[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = payload.padEnd(payload.length + ((4 - (payload.length % 4)) % 4), "=");
    const parsed = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as { role?: unknown };
    return parsed.role === "service_role";
  } catch {
    return false;
  }
}

export function createSupabaseServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) return null;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw new SupabaseServiceConfigurationError("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new SupabaseServiceConfigurationError("NEXT_PUBLIC_SUPABASE_URL");
  }
  if (!isValidServiceRoleJwt(serviceRoleKey)) {
    throw new SupabaseServiceConfigurationError("SUPABASE_SERVICE_ROLE_KEY");
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
