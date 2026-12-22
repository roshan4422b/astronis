const TEST_TURNSTILE_SITE_KEY = "1x00000000000000000000AA";

export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const testMode = process.env.VERCEL_ENV === "preview" ||
    (process.env.VERCEL_ENV !== "production" && process.env.NODE_ENV !== "production");
  const requiredVariables = [
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "EMAIL_OTP_SECRET",
    "MAILTRAP_API_KEY",
    "MAILTRAP_FROM_EMAIL",
  ];

  if (!siteKey || siteKey === "your-turnstile-site-key") {
    requiredVariables.push("NEXT_PUBLIC_TURNSTILE_SITE_KEY");
  }
  if (!testMode || (siteKey && siteKey !== TEST_TURNSTILE_SITE_KEY)) {
    requiredVariables.push("TURNSTILE_SECRET_KEY");
  }

  for (const variable of requiredVariables) {
    if (!process.env[variable]?.trim()) {
      console.error(`[verification-config] missing_env:${variable}`);
    }
  }

  if ((process.env.EMAIL_OTP_SECRET?.trim().length ?? 0) < 32) {
    console.error("[verification-config] invalid_env:EMAIL_OTP_SECRET");
  }
}
