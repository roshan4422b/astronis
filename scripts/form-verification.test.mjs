import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { getSupabaseQueryErrorDiagnostics } from "../src/lib/supabase/query-diagnostics.ts";
import { formatPhoneNumber, splitPhoneNumber } from "../src/lib/phone-number.ts";

process.env.UPSTASH_REDIS_REST_URL = "https://redis.test";
process.env.UPSTASH_REDIS_REST_TOKEN = "test-token";
process.env.EMAIL_OTP_SECRET = "test-only-signing-secret-with-at-least-32-characters";
process.env.TURNSTILE_SECRET_KEY = "test-turnstile-secret";

test("keeps country calling codes attached to phone numbers", () => {
  assert.deepEqual(splitPhoneNumber("98765 43210", "+91"), {
    dialCode: "+91",
    nationalNumber: "98765 43210",
  });
  assert.deepEqual(splitPhoneNumber("+44 (0)20 1234", "+91"), {
    dialCode: "+44",
    nationalNumber: "20 1234",
  });
  assert.equal(formatPhoneNumber({ dialCode: "+1", nationalNumber: " 202 555 0184 " }), "+1 202 555 0184");
  assert.equal(formatPhoneNumber({ dialCode: "+91", nationalNumber: "" }), "");
});

test("classifies Supabase booking lookup failures without logging provider messages", () => {
  assert.deepEqual(getSupabaseQueryErrorDiagnostics("42P01"), {
    code: "42P01",
    missingTable: true,
    missingColumn: false,
    permissionDenied: false,
  });
  assert.deepEqual(getSupabaseQueryErrorDiagnostics("PGRST204"), {
    code: "PGRST204",
    missingTable: false,
    missingColumn: true,
    permissionDenied: false,
  });
  assert.deepEqual(getSupabaseQueryErrorDiagnostics("42501"), {
    code: "42501",
    missingTable: false,
    missingColumn: false,
    permissionDenied: true,
  });
  assert.deepEqual(getSupabaseQueryErrorDiagnostics("token=secret"), {
    code: "unknown",
    missingTable: false,
    missingColumn: false,
    permissionDenied: false,
  });
});

test("passes professional state and country through to the homepage team cards", async () => {
  const [homeProfessionals, professionalsPage, leadership, publicContentMigration] = await Promise.all([
    readFile(new URL("../src/app/home/professionals.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/professionals/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/professionals/leadership.tsx", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/202612150001_expose_professional_locations.sql", import.meta.url), "utf8"),
  ]);
  assert.match(homeProfessionals, /getProfessionalLocation\(item\.data\.state,\s*item\.data\.country,\s*sourceLocations\.get\(item\.slug\)\)/);
  assert.match(professionalsPage, /getProfessionalLocation\(item\.data\.state,\s*item\.data\.country,\s*sourceLocations\.get\(item\.slug\)\)/);
  assert.match(leadership, /export function getProfessionalLocation\(state: unknown, country: unknown, fallback = ""\)/);
  assert.match(leadership, /p\.location\s*&&\s*<small className=\{styles\.professionalLocation\}><Icon name="pin" \/>\{p\.location\}<\/small>/);
  const professionalProjection = publicContentMigration.split("when 'professionals' then")[1]?.split("when 'global-presence' then")[0] || "";
  assert.match(professionalProjection, /'state', case when pg_catalog\.jsonb_typeof\(content\.data->'state'\) = 'string'/);
  assert.match(professionalProjection, /'country', case when pg_catalog\.jsonb_typeof\(content\.data->'country'\) = 'string'/);
});

const entries = new Map();
const realNow = Date.now;

function entry(key) {
  const value = entries.get(key);
  if (value && value.expiresAt <= Date.now()) {
    entries.delete(key);
    return null;
  }
  return value ?? null;
}

function save(key, value, ttlSeconds, onlyIfMissing = false) {
  if (onlyIfMissing && entry(key)) return null;
  entries.set(key, { value, expiresAt: Date.now() + Number(ttlSeconds) * 1000 });
  return "OK";
}

globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  if (url.startsWith("https://redis.test")) {
    const command = JSON.parse(String(init.body));
    const name = String(command[0]).toUpperCase();
    let result;
    if (name === "SET") {
      result = save(command[1], command[2], command[4], command.includes("NX"));
    } else if (name === "GET") {
      result = entry(command[1])?.value ?? null;
    } else if (name === "TTL") {
      const value = entry(command[1]);
      result = value ? Math.max(0, Math.ceil((value.expiresAt - Date.now()) / 1000)) : -2;
    } else if (name === "DEL") {
      result = command.slice(1).reduce((deleted, key) => deleted + Number(entries.delete(key)), 0);
    } else if (name === "EVAL") {
      const keyCount = Number(command[2]);
      const keys = command.slice(3, 3 + keyCount);
      const args = command.slice(3 + keyCount);
      if (command[1].includes('redis.call("INCR"')) {
        const current = entry(keys[0]);
        const count = Number(current?.value || 0) + 1;
        if (current) entries.set(keys[0], { ...current, value: String(count) });
        else save(keys[0], String(count), args[0]);
        result = count;
      } else if (command[1].includes("record.digest")) {
        const otp = entry(keys[0]);
        if (!otp) result = entry(keys[2])?.value === args[0] ? "used" : "expired";
        else {
          const record = JSON.parse(otp.value);
          if (record.attempts >= Number(args[1])) result = "locked";
          else if (record.digest !== args[0]) {
            record.attempts += 1;
            const ttl = Math.max(1, (otp.expiresAt - Date.now()) / 1000);
            save(keys[0], JSON.stringify(record), ttl);
            result = record.attempts >= Number(args[1]) ? "locked" : "invalid";
          } else {
            entries.delete(keys[0]);
            save(keys[1], args[2], args[3], true);
            save(keys[2], args[0], args[4]);
            result = "verified";
          }
        }
      } else {
        const proof = entry(keys[0]);
        result = proof?.value === args[0] ? Number(entries.delete(keys[0])) : 0;
      }
    } else {
      throw new Error(`Unsupported fake Redis command: ${name}`);
    }
    return Response.json({ result });
  }
  if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
    const body = new URLSearchParams(String(init.body));
    const token = body.get("response");
    const secret = body.get("secret");
    const officialTestToken = token === "XXXX.DUMMY.TOKEN.XXXX" &&
      secret === "1x0000000000000000000000000000000AA";
    return Response.json({
      success: token === "valid-captcha" || token === "foreign-host-token" || officialTestToken,
      hostname: officialTestToken ? "example.com"
        : token === "foreign-host-token" ? "untrusted.example"
          : token === "production-host-captcha" ? "www.astronisglobal.com"
            : "astronis.test",
      "error-codes": token === "invalid-captcha"
        ? ["invalid-input-response"]
        : token === "expired-captcha"
          ? ["timeout-or-duplicate"]
          : [],
    });
  }
  throw new Error(`Unexpected network request: ${url}`);
};

const {
  emailOtpFailureResponse,
  emailOtpFailureCode,
  EmailOtpFailure,
  logEmailOtpFailure,
  consumeEmailVerification,
  consumeFormVerification,
  isHoneypotFilled,
  publicFormRateLimit,
  issueHumanVerificationToken,
  sendEmailOtp,
  verifyEmailOtp,
  verifyHumanVerificationToken,
  verifyTurnstile,
  turnstileFailureResponse,
  verifyTurnstileResult,
  verificationFailure,
  verifyFormVerification,
  isTurnstileTestMode,
  createVerifiedTestimonialEmailProof,
  isVerifiedTestimonialEmail,
} = await import("../src/lib/form-verification.server.ts");
const { getFormVerification } = await import("../src/lib/form-verification.client.ts");
const { isSameOriginRequest } = await import("../src/lib/request-origin.ts");
const {
  isSupportedTestimonialVideoUrl,
  isTestimonialMediaPath,
} = await import("../src/lib/testimonial-media.ts");
const { getCountryDisplayName } = await import("../src/lib/country-display-name.ts");

test("reports missing OTP service environment names at Node server startup", async () => {
  const variableNames = [
    "NEXT_RUNTIME",
    "NODE_ENV",
    "VERCEL_ENV",
    "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    "TURNSTILE_SECRET_KEY",
    "UPSTASH_REDIS_REST_URL",
    "UPSTASH_REDIS_REST_TOKEN",
    "EMAIL_OTP_SECRET",
    "MAILTRAP_API_KEY",
    "MAILTRAP_FROM_EMAIL",
  ];
  const saved = new Map(variableNames.map((name) => [name, process.env[name]]));
  const originalError = console.error;
  const output = [];
  for (const name of variableNames) delete process.env[name];
  process.env.NEXT_RUNTIME = "nodejs";
  process.env.NODE_ENV = "production";
  process.env.VERCEL_ENV = "production";
  console.error = (...args) => output.push(args);
  try {
    const { register } = await import("../src/instrumentation.ts");
    register();
    const diagnostics = JSON.stringify(output);
    for (const name of variableNames.slice(3)) {
      assert.match(diagnostics, new RegExp(`missing_env:${name}`));
    }
    assert.doesNotMatch(diagnostics, /secret-value|api-token/);
  } finally {
    console.error = originalError;
    for (const name of variableNames) {
      const value = saved.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("renders stable English calling-code country names", () => {
  assert.equal(getCountryDisplayName("Falkland Islands (Islas Malvinas)", "fk"), "Falkland Islands");
  assert.equal(
    getCountryDisplayName("Congo (DRC) (Jamhuri ya Kidemokrasia ya Kongo)", "cd"),
    "Congo (DRC)",
  );
  assert.equal(getCountryDisplayName("Congo (Republic) (Congo-Brazzaville)", "cg"), "Congo (Republic)");
});

test("same-origin validation accepts the public host behind local and forwarded hosts only", () => {
  const request = (url, origin, headers = {}) => new Request(url, {
    headers: { origin, ...headers },
  });

  assert.equal(isSameOriginRequest(request(
    "http://localhost:3000/api/verification/send-enquiry-otp",
    "http://localhost:3000",
  )), true);
  assert.equal(isSameOriginRequest(request(
    "http://localhost:3000/api/verification/send-enquiry-otp",
    "http://127.0.0.1:3000",
    { host: "127.0.0.1:3000" },
  )), true);
  assert.equal(isSameOriginRequest(request(
    "http://internal:3000/api/verification/send-enquiry-otp",
    "https://preview.example",
    { host: "internal:3000", "x-forwarded-host": "preview.example", "x-forwarded-proto": "https" },
  )), true);
  assert.equal(isSameOriginRequest(request(
    "http://localhost:3000/api/verification/send-enquiry-otp",
    "https://attacker.example",
    { host: "localhost:3000" },
  )), false);
  assert.equal(isSameOriginRequest(new Request("http://localhost:3000/api/verification/send-enquiry-otp")), true);
});

test("public testimonial persistence is OTP-gated and unavailable to anonymous database inserts", async () => {
  const [route, form, otpComponent, sendOtpRoute, verifyOtpRoute, migration] = await Promise.all([
    readFile(new URL("../src/app/api/testimonials/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/testimonials/testimonial-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/_components/email-otp-verification.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/send-enquiry-otp/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/verify-otp/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/202611020001_testimonial_media_notifications.sql", import.meta.url), "utf8"),
  ]);
  const verificationCheck = route.indexOf("await verifyFormVerification(");
  const insert = route.indexOf('serviceClient.from("cms_content").insert(');

  assert.ok(verificationCheck >= 0);
  assert.ok(insert > verificationCheck);
  assert.match(route, /serviceClient = getTestimonialMediaService\(\)/);
  assert.match(route, /await verifyFormVerification\(/);
  assert.match(route, /await consumeEmailVerification\(/);
  assert.match(route, /get\("emailVerificationToken"\)/);
  assert.match(route, /verifyFormVerification\(/);
  assert.match(route, /get\("humanVerificationToken"\)/);
  assert.match(form, /<EmailOtpVerification honeypot=\{false\} onVerificationChange=\{setEmailVerified\} \/>/);
  assert.match(form, /disabled=\{busy \|\| recording \|\| cameraStarting \|\| !emailVerified \|\| !formValid\}/);
  assert.match(form, /async function openRecorder\(\)/);
  assert.match(form, /function startRecording\(\)/);
  assert.match(form, /Start Recording/);
  assert.match(form, /Pause Recording/);
  assert.match(form, /Resume Recording/);
  assert.match(form, /Stop Recording/);
  const recorderOpening = form.slice(form.indexOf("async function openRecorder()"), form.indexOf("function startRecording()"));
  assert.doesNotMatch(recorderOpening, /\.start\(/);
  assert.match(route, /missingConfiguration/);
  assert.match(route, /"NEXT_PUBLIC_SUPABASE_URL"/);
  assert.match(route, /"SUPABASE_SERVICE_ROLE_KEY"/);
  assert.match(form, /submissionInFlight\.current/);
  assert.match(form, /getFormVerification\(form\)/);
  assert.match(form, /captcha_missing_token/);
  assert.match(form, /human_proof_expired/);
  assert.match(form, /new FormData\(form\)/);
  assert.match(form, /request\.open\("POST", new URL\("\/api\/testimonials", window\.location\.origin\)\.toString\(\)\)/);
  assert.match(otpComponent, /fetch\(new URL\(sendOtpEndpoint, window\.location\.origin\)/);
  assert.match(otpComponent, /fetch\(new URL\(verifyOtpEndpoint, window\.location\.origin\)/);
  assert.match(route, /isSameOriginRequest\(request\)/);
  assert.match(sendOtpRoute, /isSameOriginRequest\(request\)/);
  assert.match(verifyOtpRoute, /isSameOriginRequest\(request\)/);
  assert.match(route, /data\.set\("status", "pending-review"\)/);
  assert.match(route, /serviceClient\.from\("cms_content"\)\.insert\(\{\s*collection: "testimonials"/);
  assert.ok(route.indexOf("await verifyFormVerification(") < route.indexOf("await uploadTestimonialMedia("));
  assert.ok(route.indexOf('serviceClient.from("cms_content").insert(') < route.indexOf("await consumeEmailVerification("));
  assert.match(route, /emailVerified: true/);
  assert.doesNotMatch(route, /request\.json\(\)/);
  assert.match(migration, /drop policy if exists "Public testimonial submissions" on public\.cms_content;/i);
  assert.match(migration, /revoke insert on table public\.cms_content from public,\s*anon;/i);
  assert.match(migration, /grant insert on table public\.cms_content to service_role;/i);
  assert.doesNotMatch(migration, /grant insert on table public\.cms_content to (?:public|anon|authenticated)\b/i);
  assert.doesNotMatch(migration, /revoke\s+(?:all|insert)\s+on table public\.cms_content from[^;]*\bauthenticated\b/i);
  assert.doesNotMatch(migration, /drop policy[^;]*"Admins manage content"/i);
  assert.doesNotMatch(migration, /create policy "Public testimonial submissions"/i);
});

test("testimonial ratings and public approved-state projection stay aligned", async () => {
  const [form, submission, page, home, server, migration] = await Promise.all([
    readFile(new URL("../src/app/testimonials/testimonial-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/testimonials/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/testimonials/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/home/testimonials.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/supabase/server.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/202611030001_testimonial_approval_ratings.sql", import.meta.url), "utf8"),
  ]);
  assert.match(form, /<select name="rating" required defaultValue="5">/);
  assert.match(submission, /!\/\^\[1-5\]\$\/\.test\(get\("rating"\)\)/);
  assert.match(submission, /rating: Number\(get\("rating"\)\)/);
  assert.match(submission, /status: "pending"/);
  assert.match(submission, /Thank you for sharing your experience with Astronis Global\. Your testimonial has been submitted successfully and is awaiting review by our team\./);
  assert.match(page, /rating: item\.rating/);
  assert.match(home, /rating: item\.rating/);
  assert.match(server, /rating: typeof record\.rating === "number"/);
  assert.match(migration, /content\.status in \('approved', 'published'\)/);
  assert.match(migration, /rating integer/);
  assert.match(migration, /content\.data->'consent' = 'true'::jsonb/);
  assert.match(migration, /content\.data->'identityPublicationConsent' = 'true'::jsonb/);
});

test("public testimonial submissions preserve optional video details and profile image metadata", async () => {
  const [form, submission, adminUi] = await Promise.all([
    readFile(new URL("../src/app/testimonials/testimonial-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/testimonials/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/admin/_components/admin-engagement.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(form, /Testimonial Description \(optional\)/);
  assert.match(form, /name="photo"/);
  assert.match(form, /name="photoPublicationConsent"/);
  assert.match(submission, /phone: get\("phone"\)/);
  assert.match(submission, /title: get\("title"\)/);
  assert.match(submission, /submittedAt: consentAcceptedAt/);
  assert.match(submission, /imagePath,\s*videoPath,/);
  assert.match(submission, /status: "pending"/);
  assert.match(adminUi, /options=\{\["All testimonial types", "Text testimonials", "Video testimonials", "Image \/ media"\]\}/);
  assert.match(adminUi, /selectedVideoUrl = selected\?\.videoPath/);
  assert.match(adminUi, /selected\.imageUrl/);
});

test("testimonial decisions require authorized transitions and idempotent email notification", async () => {
  const [adminRoute, notifier, retryRoute, adminUi] = await Promise.all([
    readFile(new URL("../src/app/api/admin/data/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/testimonial-notifications.server.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/admin/testimonials/[id]/notification/retry/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/admin/_components/admin-engagement.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(adminRoute, /const auth = await getAuthorizedAdmin\(\)/);
  assert.match(adminRoute, /currentStatus === "pending" && \(nextStatus === "approved" \|\| nextStatus === "published" \|\| nextStatus === "rejected" \|\| nextStatus === "archived"\)/);
  assert.match(adminRoute, /currentStatus === "rejected" && \(nextStatus === "approved" \|\| nextStatus === "published" \|\| nextStatus === "archived"\)/);
  assert.match(adminUi, /pendingDecision\.status === "Approved" \? "published"/);
  assert.match(adminRoute, /if \(collection === "testimonials"\)/);
  assert.match(adminRoute, /revalidatePath\("\/testimonials"\)/);
  assert.match(adminRoute, /testimonials: "\/testimonials"/);
  assert.match(adminRoute, /A rejection reason between 3 and 1000 characters is required/);
  assert.match(adminRoute, /moderationDecisionAt: new Date\(\)\.toISOString\(\)/);
  assert.match(adminRoute, /moderationDecisionBy: auth\.user\.id/);
  assert.match(adminRoute, /\.eq\("status", existingRecord\.status\)/);
  assert.match(notifier, /isVerifiedTestimonialEmail\(email/);
  assert.match(notifier, /\.insert\(\{[\s\S]*delivery_status: "sending"/);
  assert.match(notifier, /\.eq\("delivery_status", "failed"\)/);
  assert.match(notifier, /Your Testimonial Has Been Approved – Astronis Global/);
  assert.match(notifier, /Update Regarding Your Testimonial – Astronis Global/);
  assert.match(retryRoute, /getAuthorizedAdmin\(\)/);
  assert.match(retryRoute, /This notification was already sent/);
  assert.match(retryRoute, /delivery\?\.delivery_status === "failed" \? \{ retry: true \} : \{\}/);
  assert.match(retryRoute, /if \(code === "42P01" \|\| code === "PGRST205"\)/);
  assert.match(retryRoute, /sendTestimonialModerationEmail/);
  assert.match(adminRoute, /email notification status is unavailable \(\$\{code\}\)/);
  assert.match(adminUi, /"Send email notification"/);
  assert.match(adminUi, /Reason for rejection/);
  assert.match(adminUi, /Retry email notification/);
});

test("admin testimonial records remain visible when notification status lookup fails", async () => {
  const [adminRoute, adminState, adminWorkspace] = await Promise.all([
    readFile(new URL("../src/app/api/admin/data/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/admin/_components/admin-state.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/admin/_components/admin-workspace.tsx", import.meta.url), "utf8"),
  ]);
  const notificationLookup = adminRoute.slice(
    adminRoute.indexOf('from("cms_testimonial_notification_deliveries")'),
    adminRoute.indexOf("return NextResponse.json({ records: hydratedRecords"),
  );
  assert.match(notificationLookup, /Notification status query failed/);
  assert.match(notificationLookup, /warning = `Testimonials loaded/);
  assert.doesNotMatch(notificationLookup, /return errorResponse/);
  assert.match(adminRoute, /return NextResponse\.json\(\{ records: hydratedRecords, \.\.\.\(warning \? \{ warning \} : \{\}\) \}\)/);
  assert.match(adminState, /loadWarning: text\(contentPayload\.warning\)/);
  assert.match(adminWorkspace, /loadState === "ready" && loadWarning/);
});

test("testimonial moderation email sends even when notification ledger storage is missing", async () => {
  const [notification, retryRoute, migration] = await Promise.all([
    readFile(new URL("../src/lib/testimonial-notifications.server.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/admin/testimonials/[id]/notification/retry/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../supabase/migrations/202611060002_ensure_testimonial_notification_storage.sql", import.meta.url), "utf8"),
  ]);

  assert.match(notification, /isMissingNotificationLedger/);
  assert.match(notification, /ledgerAvailable = false/);
  assert.match(notification, /if \(!ledgerAvailable\) return "sent-unrecorded"/);
  assert.match(retryRoute, /if \(code === "42P01" \|\| code === "PGRST205"\)/);
  assert.match(retryRoute, /sendTestimonialModerationEmail/);
  assert.match(migration, /create table if not exists public\.cms_testimonial_notification_deliveries/);
  assert.match(migration, /enable row level security/);
});

test("reports missing testimonial Supabase service configuration without exposing credentials", async () => {
  const [service, route] = await Promise.all([
    readFile(new URL("../src/lib/supabase/service.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/testimonials/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(service, /import "server-only"/);
  assert.match(service, /process\.env\.NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(service, /process\.env\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(service, /process\.env\.NEXT_PUBLIC_SUPABASE_URL\?\.trim\(\)/);
  assert.match(service, /process\.env\.SUPABASE_SERVICE_ROLE_KEY\?\.trim\(\)/);
  assert.match(service, /if \(!url \|\| !serviceRoleKey\) return null/);
  assert.match(service, /new SupabaseServiceConfigurationError\("NEXT_PUBLIC_SUPABASE_URL"\)/);
  assert.match(service, /new SupabaseServiceConfigurationError\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(service, /parsed\.role === "service_role"/);
  assert.doesNotMatch(service, /console\.(?:log|error|warn)\([^)]*serviceRoleKey/);
  assert.doesNotMatch(service, /NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(route, /Secure testimonial submission is not configured\. Please try again later\./);
  assert.match(route, /missingConfiguration/);
  assert.match(route, /"NEXT_PUBLIC_SUPABASE_URL"/);
  assert.match(route, /"SUPABASE_SERVICE_ROLE_KEY"/);
  assert.match(route, /invalidConfiguration: error\.variableName/);
  assert.match(route, /Missing server variable/);
  assert.match(route, /invalid Supabase URL configuration/);
  assert.doesNotMatch(route, /SUPABASE_SERVICE_ROLE_KEY[^\n]*process\.env/);
  assert.ok(route.indexOf("if (!serviceClient)") < route.indexOf("await verifyFormVerification("));
  assert.match(route, /await verifyFormVerification\(/);
});

test("keeps Turnstile visible without letting its status gate OTP controls", async () => {
  const [widget, form, sendRoute, verifyRoute] = await Promise.all([
    readFile(new URL("../src/components/TurnstileWidget.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/testimonials/testimonial-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/send-enquiry-otp/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/verify-otp/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(widget, /"expired-callback": \(\) => reportError\("expired"\)/);
  assert.match(widget, /window\.turnstile\?\.reset\(idRef\.current\)/);
  assert.match(form, /<EmailOtpVerification honeypot=\{false\} onVerificationChange=\{setEmailVerified\} \/>/);
  const verification = await readFile(new URL("../src/app/_components/email-otp-verification.tsx", import.meta.url), "utf8");
  assert.match(verification, /disabled=\{busy \|\| cooldownLeft > 0\}/);
  assert.match(verification, /await requestCaptchaToken\(\)/);
  assert.match(verification, /name="humanVerificationToken"/);
  assert.doesNotMatch(verification, /captchaDisplayOnly|captchaTokenMissing|Security verification is taking too long|Please complete the CAPTCHA verification/);
  assert.match(verification, /fetch\(new URL\(sendOtpEndpoint, window\.location\.origin\)/);
  assert.match(verification, /humanVerificationToken:\s*requestHumanVerificationToken/);
  assert.match(sendRoute, /await sendEmailOtp\(email\)/);
  assert.match(sendRoute, /verifyTurnstileResult/);
  assert.match(sendRoute, /captchaToken/);
  assert.match(sendRoute, /issueHumanVerificationToken\(request, email\)/);
  assert.match(sendRoute, /emailOtpFailureResponse\(error\)/);
  assert.match(verification, /Enter a valid email address before requesting a verification code/);
  assert.match(verification, /finally \{\s*requestInFlight\.current = false;\s*setBusy\(false\);/);
  assert.match(verification, /fetch\(new URL\(verifyOtpEndpoint, window\.location\.origin\)/);
  assert.match(verification, /JSON\.stringify\(\{ email, code, humanVerificationToken: humanToken, website \}\)/);
  assert.match(verifyRoute, /await verifyEmailOtp\(email, code\)/);
  assert.match(verifyRoute, /verifyHumanVerificationToken\(request, email, humanVerificationToken\)/);
  assert.match(verifyRoute, /verificationToken: result\.proof/);

  const [globalEnquiryRoute, applicationRoute, meetingRoute] = await Promise.all([
    readFile(new URL("../src/app/api/global-enquiry/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/professional-application/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/order/route.ts", import.meta.url), "utf8"),
  ]);
  for (const route of [globalEnquiryRoute, applicationRoute, meetingRoute]) {
    assert.match(route, /verificationFailure\(/);
  }
  for (const route of [globalEnquiryRoute, meetingRoute]) {
    assert.match(route, /consumeFormVerification\(/);
  }
  assert.match(applicationRoute, /verifyFormVerification\(/);
  const legacyMeetingRoute = await readFile(new URL("../src/app/api/schedule-meeting/route.ts", import.meta.url), "utf8");
  assert.match(legacyMeetingRoute, /consumeFormVerification\(/);
  assert.match(legacyMeetingRoute, /\.from\("cms_enquiries"\)/);
  assert.match(legacyMeetingRoute, /form_type: "Schedule Meeting"/);
});

test("retries application CAPTCHA failures using short-lived signed human proofs", async () => {
  const [widget, verification, form, applicationRoute, captchaConfigRoute, verificationServer, contactForm, sendOtpRoute, verifyOtpRoute] = await Promise.all([
    readFile(new URL("../src/components/TurnstileWidget.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/_components/email-otp-verification.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/professionals/submit-profile/professional-application-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/professional-application/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/professional-application/captcha-config/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/form-verification.server.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/components/forms/HomeEnquiryForm.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/send-enquiry-otp/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/verify-otp/route.ts", import.meta.url), "utf8"),
  ]);

  assert.match(widget, /mode = "visible"/);
  assert.match(widget, /testMode = false/);
  assert.match(widget, /1x00000000000000000000AA/);
  assert.match(widget, /autoRecover = false/);
  assert.match(widget, /retry: autoRecover \? "never" : "auto"/);
  assert.match(widget, /\[100, 300, 600\]\.includes\(errorFamily\)/);
  assert.match(widget, /automaticRecoveries\.current >= 2/);
  assert.match(widget, /window\.turnstile\.reset\(widgetId\)/);
  assert.match(widget, /window\.turnstile\.execute\(widgetId\)/);
  assert.match(widget, /pending\.resolve\(token\)/);
  assert.match(widget, /readyCb\.current\?\.\(requestToken\)/);
  assert.match(verification, /sendOtpEndpoint = "\/api\/verification\/send-enquiry-otp"/);
  assert.match(verification, /verifyOtpEndpoint = "\/api\/verification\/verify-otp"/);
  assert.match(verification, /const captcha = await requestCaptchaToken\(\)/);
  assert.match(verification, /captchaTestModeWidget/);
  assert.match(verification, /result\.retryable && attempt === 0/);
  assert.match(verificationServer, /TURNSTILE_SECRET_KEY\)\?\.trim\(\)/);
  assert.match(verificationServer, /expectedHostnames: \[\.\.\.hostnames\]/);
  assert.match(verificationServer, /astronisglobal\.com/);
  assert.match(verificationServer, /www\.astronisglobal\.com/);
  assert.match(verificationServer, /HUMAN_PROOF_TTL_SECONDS = 30 \* 60/);
  assert.match(verificationServer, /export function issueHumanVerificationToken/);
  assert.match(verificationServer, /export function verifyHumanVerificationToken/);
  assert.match(verificationServer, /proof\.ipDigest !== getClientIpDigest\(request\)/);
  assert.match(verification, /setCaptchaReset\(\(current\) => current \+ 1\)/);
  assert.match(form, /captchaTestModeCheck/);
  assert.match(form, /captchaTestModeWidget/);
  assert.match(form, /api\/professional-application\/captcha-config/);
  assert.doesNotMatch(form, /captchaOptional|sendOtpEndpoint=|verifyOtpEndpoint=/);
  assert.match(form, /resetCaptchaOnSubmit=\{false\}/);
  assert.match(form, /captchaMode="invisible"/);
  assert.doesNotMatch(form, /captchaForOtp=/);
  assert.match(form, /captchaStaticImage/);
  assert.match(verification, /captchaStaticImage \? \(/);
  assert.match(verification, /\/images\/captcha-success-static\.png/);
  assert.match(form, /const verification = getEmailVerification\(form\)/);
  assert.match(form, /data\.set\("humanVerificationToken", verification\.humanVerificationToken\)/);
  assert.match(verification, /resetCaptchaOnSubmit = true/);
  assert.match(verification, /resetCaptchaOnSubmit && captchaMode !== "invisible"/);
  assert.match(captchaConfigRoute, /testMode: isTurnstileTestMode\(\)/);
  assert.match(contactForm, /<EmailOtpVerification honeypot=\{false\} \/>/);
  assert.doesNotMatch(contactForm, /captchaTestModeCheck|captchaTestModeWidget/);
  assert.match(sendOtpRoute, /isSameOriginRequest\(request\)/);
  assert.match(sendOtpRoute, /await sendEmailOtp\(email\)/);
  assert.match(sendOtpRoute, /verifyTurnstileResult/);
  assert.match(sendOtpRoute, /captchaToken/);
  assert.match(verifyOtpRoute, /isSameOriginRequest\(request\)/);
  assert.match(verifyOtpRoute, /await verifyEmailOtp\(email, code\)/);
  assert.match(verifyOtpRoute, /verifyHumanVerificationToken\(request, email, humanVerificationToken\)/);
  assert.match(verifyOtpRoute, /verifyTurnstileResult/);
  assert.match(applicationRoute, /await verifyFormVerification\(/);
  assert.match(applicationRoute, /await consumeEmailVerification\(/);
  assert.match(applicationRoute, /persistProfessionalApplication\(/);
  assert.match(applicationRoute, /PROFESSIONAL_APPLICATION_SUBMISSION_MODE/);
  assert.match(applicationRoute, /PROFESSIONAL_APPLICATION_WEBHOOK_URL/);
  assert.match(applicationRoute, /PROFESSIONAL_APPLICATION_WEBHOOK_TOKEN/);
  assert.doesNotMatch(applicationRoute, /application_service_not_configured/);
  assert.ok(applicationRoute.indexOf("const mode = submissionMode()") < applicationRoute.indexOf("await verifyFormVerification("));
  assert.ok(applicationRoute.indexOf("persistProfessionalApplication(") < applicationRoute.indexOf("await consumeEmailVerification("));
  assert.ok(applicationRoute.indexOf("fetch(destination") < applicationRoute.indexOf("await consumeEmailVerification("));
  assert.match(applicationRoute, /allowTestToken: true/);
});

test("resets the widget and waits for readiness before retrying OTP requests", async () => {
  const [verification, widget, client, sendOtpRoute, sendEnquiryOtpRoute] = await Promise.all([
    readFile(new URL("../src/app/_components/email-otp-verification.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/TurnstileWidget.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/form-verification.client.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/send-otp/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/verification/send-enquiry-otp/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(verification, /captchaRequest\.current = null/);
  assert.match(verification, /captchaTokenRef\.current = token/);
  assert.match(verification, /onToken=\{captureCaptchaToken\}/);
  assert.match(verification, /await resetCaptchaAndWait\(Date\.now\(\) \+ 8000\)/);
  assert.match(widget, /readyCb\.current\?\.\(requestToken\)/);
  assert.match(widget, /tokenCb\.current\?\.\(value \|\| null\)/);
  assert.match(widget, /tokenRef\.current = value/);
  assert.match(client, /requestFormCaptchaToken\(scope, true\)/);
  assert.doesNotMatch(verification + client, /requestCaptchaTokenForSubmission|return "";/);
  assert.match(client, /REFRESHABLE_HUMAN_PROOF_CODES/);
  assert.match(verification, /result\.code === "human_proof_expired"/);
  for (const route of [sendOtpRoute, sendEnquiryOtpRoute]) {
    assert.match(route, /verifyHumanVerificationToken\(request, email, body\.humanVerificationToken\)/);
    assert.match(route, /if \(!existingHumanProof\?\.ok\)/);
    assert.match(route, /code: "otp_cooldown"/);
    assert.match(route, /retryable: false/);
    assert.match(route, /code: "otp_sent"/);
  }
});

test("renders readable UTF-8 punctuation in the Professional Application form", async () => {
  const form = await readFile(new URL("../src/app/professionals/submit-profile/professional-application-form.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(form, /Ã|Â|â‚¬/);
  assert.match(form, /\{item\.code\} · \{item\.label\}/);
  assert.match(form, /\{selectedExperience\?\.code\} · \{selectedExperience\?\.label\}/);
});

test("uses labelled Cloudflare test-mode CAPTCHA placeholders for Schedule Meeting outside Production", async () => {
  const [modal, emailVerification, paymentConfigRoute, professionalForm, verificationServer] = await Promise.all([
    readFile(new URL("../src/app/_components/schedule-meeting-modal.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/_components/email-otp-verification.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/payment-config/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/professionals/submit-profile/professional-application-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/form-verification.server.ts", import.meta.url), "utf8"),
  ]);
  assert.match(modal, /captchaTestModeCheck\s+captchaTestMode=\{paymentConfig\?\.captchaTestMode\}/);
  assert.match(modal, /typeof config\.captchaTestMode !== "boolean"/);
  assert.match(paymentConfigRoute, /captchaTestMode: isTurnstileTestMode\(\)/);
  assert.match(emailVerification, /CAPTCHA test mode/);
  assert.match(emailVerification, /TURNSTILE_TEST_TOKEN = "XXXX\.DUMMY\.TOKEN\.XXXX"/);
  assert.match(verificationServer, /TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA"/);
  assert.match(verificationServer, /process\.env\.VERCEL_ENV === "preview"/);
  assert.match(verificationServer, /hostname === "example\.com"/);
  assert.match(verificationServer, /options\.allowTestToken === true/);
  assert.match(professionalForm, /captchaTestModeCheck/);
  assert.match(professionalForm, /captchaTestMode=\{captchaTestMode\}/);
  assert.match(modal, /captchaTestModeCheck\s+captchaTestMode=\{paymentConfig\?\.captchaTestMode\}/);
});

test("validates Schedule Meeting proofs server-side before its currency-specific hosted payment redirect", async () => {
  const [orderRoute, verifyRoute, webhookRoute, hostedPaymentRoute, scheduleRoute, paymentConfigRoute, modal, config, razorpayServer, razorpayConfigPolicy, envExample] = await Promise.all([
    readFile(new URL("../src/app/api/schedule-meeting/order/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/verify/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/webhook/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/hosted-payment/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/payment-config/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/app/_components/schedule-meeting-modal.tsx", import.meta.url), "utf8"),
    readFile(new URL("../next.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/razorpay.server.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/razorpay-config.ts", import.meta.url), "utf8"),
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
  ]);
  assert.match(hostedPaymentRoute, /await consumeFormVerification\(/);
  assert.match(hostedPaymentRoute, /raw\.consent !== true/);
  assert.match(hostedPaymentRoute, /raw\.enquiryAgreementAccepted !== "yes"/);
  assert.match(hostedPaymentRoute, /paymentPageUrl: config\.paymentPageUrl/);
  assert.match(hostedPaymentRoute, /getPublicRazorpayConfig\(currency\)/);
  assert.doesNotMatch(hostedPaymentRoute, /createRazorpayOrder|createSupabaseServiceClient|cms_meeting_bookings/);
  assert.match(modal, /fetchWithCaptchaRetry\(dialog\.current!, "\/api\/schedule-meeting"/);
  assert.doesNotMatch(modal, /api\/schedule-meeting\/order|api\/schedule-meeting\/verify|loadRazorpayCheckout|window\.Razorpay/);
  assert.match(modal, /getFormVerification\(dialog\.current!\)/);
  assert.match(modal, /captchaPerRequest/);
  assert.match(modal, /India \(₹ INR\)/);
  assert.match(modal, /International \(\$ USD\)/);
  assert.match(modal, /currency,/);
  assert.match(modal, /window\.location\.assign\(paymentPageUrl\)/);
  assert.match(modal, /result\.success !== true/);
  assert.match(scheduleRoute, /getPublicRazorpayConfig\(currency\)/);
  assert.match(scheduleRoute, /paymentPageUrl: paymentConfig\.paymentPageUrl/);
  assert.match(scheduleRoute, /consultationFee: formatConsultationFee\(paymentConfig\.amount, currency\)/);
  assert.match(paymentConfigRoute, /paymentOptions:/);
  assert.doesNotMatch(modal, /if \(!config\.configured \|\| !config\.paymentPageUrl\) setMessage/);
  assert.match(orderRoute, /createRazorpayOrder\(config/);
  assert.match(orderRoute, /booking\.currency !== paymentConfig\.currency/);
  assert.match(verifyRoute, /verifyRazorpayCheckoutSignature\(/);
  assert.match(verifyRoute, /payment\.status === "captured" && order\.status === "paid"/);
  assert.match(verifyRoute, /booking_status: "confirmed"/);
  assert.match(webhookRoute, /verifyRazorpayWebhookSignature\(/);
  assert.match(webhookRoute, /cms_meeting_payment_events/);
  assert.match(razorpayServer, /getRazorpayConfigReadiness\(/);
  assert.match(razorpayServer, /process\.env\.RAZORPAY_MODE\?\.trim\(\)\.toLowerCase\(\) \|\| ""/);
  assert.doesNotMatch(razorpayServer, /RAZORPAY_MODE\s*\|\|\s*"test"/);
  assert.match(razorpayConfigPolicy, /normalizedMode !== "live" \|\| livePaymentsOptedIn/);
  assert.match(razorpayServer, /keyId: readiness\.configured \? readinessInput\.keyId \|\| null : null/);
  assert.match(razorpayServer, /CONSULTATION_FEE_SUBUNITS = 50_000/);
  assert.match(razorpayServer, /RAZORPAY_PAYMENT_PAGE_URL_USD/);
  assert.doesNotMatch(razorpayServer, /RAZORPAY_CONSULTATION_FEE_SUBUNITS/);
  assert.match(razorpayServer, /RAZORPAY_PAYMENT_PAGE_URL/);
  assert.match(razorpayServer, /configured: readiness\.configured \|\| Boolean\(paymentPageUrl\)/);
  assert.doesNotMatch(envExample, /RAZORPAY_CONSULTATION_FEE_SUBUNITS/);
  assert.match(envExample, /RAZORPAY_PAYMENT_PAGE_URL=https:\/\/rzp\.io\/rzp\/5Dxl1eTg/);
  assert.match(envExample, /RAZORPAY_PAYMENT_PAGE_URL_USD=https:\/\/rzp\.io\/rzp\/Hq7u57i/);
  assert.match(modal, /Proceed to Payment/);
  assert.match(config, /https:\/\/checkout\.razorpay\.com/);
});

test("protects source-defined CMS testimonials and shared media from deletion", async () => {
  const [adminRoute, mediaHelper] = await Promise.all([
    readFile(new URL("../src/app/api/admin/data/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../src/lib/testimonial-media.server.ts", import.meta.url), "utf8"),
  ]);
  assert.match(adminRoute, /existing\.data\?\.sourceDefined === true\s*\|\|\s*getSourceContentRecords\(existing\.collection\)\.some\(\(record\) => record\.slug === existing\.slug\)/);
  assert.match(adminRoute, /if \(references\.referenced\) continue;/);
  assert.match(mediaHelper, /\.contains\("data", \{ \[field\]: path \}\)/);
});

test("binds moderation-email eligibility to an OTP-secret proof for the verified address", () => {
  const acceptedAt = "2026-11-02T10:00:00.000Z";
  const proof = createVerifiedTestimonialEmailProof(email, acceptedAt);
  assert.equal(isVerifiedTestimonialEmail(email.toUpperCase(), acceptedAt, proof), true);
  assert.equal(isVerifiedTestimonialEmail("other@example.com", acceptedAt, proof), false);
  assert.equal(isVerifiedTestimonialEmail(email, "2026-11-02T10:00:01.000Z", proof), false);
  assert.equal(isVerifiedTestimonialEmail(email, acceptedAt, "untrusted"), false);
});

test("accepts only safe testimonial storage paths and direct HTTPS video URLs", () => {
  assert.equal(
    isTestimonialMediaPath("testimonials/10000000-0000-4000-8000-000000000001/10000000-0000-4000-8000-000000000002.mp4"),
    true,
  );
  assert.equal(isTestimonialMediaPath("../../other/video.mp4"), false);
  assert.equal(isSupportedTestimonialVideoUrl("https://media.example/video.webm"), true);
  assert.equal(isSupportedTestimonialVideoUrl("javascript:alert(1)"), false);
  assert.equal(isSupportedTestimonialVideoUrl("https://example.com/watch"), false);
});

test("classifies missing Upstash configuration without attempting a storage request", async () => {
  const saved = {
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
    secret: process.env.EMAIL_OTP_SECRET,
  };
  delete process.env.UPSTASH_REDIS_REST_URL;
  try {
    await assert.rejects(
      sendEmailOtp(email),
      (error) => {
        assert.ok(error instanceof EmailOtpFailure);
        assert.equal(error.stage, "configuration");
        assert.match(error.message, /UPSTASH_REDIS_REST_URL/);
        assert.equal(emailOtpFailureCode(error), "missing_env:UPSTASH_REDIS_REST_URL");
        assert.equal(emailOtpFailureResponse(error).code, "missing_env:UPSTASH_REDIS_REST_URL");
        assert.equal(emailOtpFailureResponse(error).status, 503);
        assert.match(emailOtpFailureResponse(error).message, /UPSTASH_REDIS_REST_URL/);
        assert.match(emailOtpFailureResponse(error).message, /MAILTRAP_API_KEY/);
        assert.match(emailOtpFailureResponse(error).message, /EMAIL_OTP_SECRET/);
        assert.doesNotMatch(emailOtpFailureResponse(error).message, /test-token|test-only-signing-secret/);
        return true;
      },
    );
  } finally {
    process.env.UPSTASH_REDIS_REST_URL = saved.url;
    process.env.UPSTASH_REDIS_REST_TOKEN = saved.token;
    process.env.EMAIL_OTP_SECRET = saved.secret;
  }
});

test("reports missing Mailtrap configuration without attempting delivery", async () => {
  const saved = {
    apiKey: process.env.MAILTRAP_API_KEY,
    from: process.env.MAILTRAP_FROM_EMAIL,
  };
  entries.clear();
  delete process.env.MAILTRAP_API_KEY;
  delete process.env.MAILTRAP_FROM_EMAIL;
  try {
    await assert.rejects(
      sendEmailOtp(email),
      (error) => {
        assert.ok(error instanceof EmailOtpFailure);
        assert.equal(error.stage, "configuration");
        assert.equal(emailOtpFailureCode(error), "missing_env:MAILTRAP_API_KEY");
        assert.match(emailOtpFailureResponse(error).message, /MAILTRAP_API_KEY, MAILTRAP_FROM_EMAIL/);
        return true;
      },
    );
  } finally {
    if (saved.apiKey === undefined) delete process.env.MAILTRAP_API_KEY;
    else process.env.MAILTRAP_API_KEY = saved.apiKey;
    if (saved.from === undefined) delete process.env.MAILTRAP_FROM_EMAIL;
    else process.env.MAILTRAP_FROM_EMAIL = saved.from;
  }
});

const deliver = async (_email, code) => {
  deliver.code = code;
};
const request = new Request("https://astronis.test/api/enquiry", { method: "POST" });
const email = "person@example.com";

test("sends a 6-digit OTP and consumes the email proof once with the signed human proof", async () => {
  entries.clear();
  deliver.code = "";
  const sent = await sendEmailOtp(email, deliver);
  assert.equal(sent.ok, true);
  assert.match(deliver.code, /^\d{6}$/);

  const verified = await verifyEmailOtp(email, deliver.code);
  assert.equal(verified.ok, true);

  const humanProof = issueHumanVerificationToken(request, email);
  const accepted = await consumeFormVerification(
    request,
    email,
    "",
    verified.proof,
    { humanVerificationToken: humanProof },
  );
  assert.equal(accepted.ok, true);
  const replay = await consumeFormVerification(
    request,
    email,
    "",
    verified.proof,
    { humanVerificationToken: humanProof },
  );
  assert.equal(replay.ok, false);
  if (!replay.ok) assert.equal(replay.message, "Please verify this email address before submitting.");
});

test("accepts email-bound OTP proof without CAPTCHA and rejects reuse or a different email", async () => {
  entries.clear();
  deliver.code = "";
  const sent = await sendEmailOtp(email, deliver);
  assert.equal(sent.ok, true);

  const verified = await verifyEmailOtp(email, deliver.code);
  assert.equal(verified.ok, true);
  if (!verified.ok) return;

  const wrongEmail = await consumeEmailVerification("other@example.com", verified.proof);
  assert.equal(wrongEmail.ok, false);
  const accepted = await consumeEmailVerification(email, verified.proof);
  assert.equal(accepted.ok, true);
  const replay = await consumeEmailVerification(email, verified.proof);
  assert.equal(replay.ok, false);

  const reusedCode = await verifyEmailOtp(email, deliver.code);
  assert.deepEqual(reusedCode, { ok: false, reason: "used" });
});

test("validates OTP proof before persistence without consuming it until the save succeeds", async () => {
  entries.clear();
  deliver.code = "";
  const sent = await sendEmailOtp(email, deliver);
  assert.equal(sent.ok, true);

  const verified = await verifyEmailOtp(email, deliver.code);
  assert.equal(verified.ok, true);
  if (!verified.ok) return;

  const proofKey = [...entries.keys()].find((key) => key.startsWith("astronis:email-proof:"));
  assert.ok(proofKey);
  const humanProof = issueHumanVerificationToken(request, email);
  const validation = await verifyFormVerification(
    request,
    email,
    "",
    verified.proof,
    { humanVerificationToken: humanProof },
  );
  assert.equal(validation.ok, true);
  assert.equal(entry(proofKey)?.value, email);

  const consumed = await consumeEmailVerification(email, verified.proof);
  assert.equal(consumed.ok, true);
  assert.equal(entry(proofKey), null);
});

test("rejects invalid CAPTCHA and missing email proof at the form submission boundary", async () => {
  entries.clear();
  assert.equal(await verifyTurnstile("invalid-captcha", request), false);
  assert.equal(await verifyTurnstile("expired-captcha", request), false);
  assert.equal(await verifyTurnstile("foreign-host-token", request), false);
  const invalidCaptcha = await consumeFormVerification(request, email, "invalid-captcha", "proof");
  assert.equal(invalidCaptcha.ok, false);
  if (!invalidCaptcha.ok) {
    assert.equal(invalidCaptcha.message, "Something went wrong, please try again in a moment.");
    assert.equal(invalidCaptcha.code, "captcha_invalid_token");
  }

  const missingProof = await consumeFormVerification(request, email, "valid-captcha", "");
  assert.equal(missingProof.ok, false);
});

test("returns a retryable safe error for expired CAPTCHA without consuming email proof", async () => {
  entries.clear();
  deliver.code = "";
  await sendEmailOtp(email, deliver);
  const verified = await verifyEmailOtp(email, deliver.code);
  assert.equal(verified.ok, true);
  if (!verified.ok) return;

  const expired = await consumeFormVerification(request, email, "expired-captcha", verified.proof);
  assert.deepEqual(expired, {
    ok: false,
    status: 409,
    message: "Something went wrong, please try again in a moment.",
    retryable: true,
    code: "captcha_timeout_or_duplicate",
  });
  const accepted = await consumeFormVerification(request, email, "valid-captcha", verified.proof);
  assert.equal(accepted.ok, true);
});

test("binds signed human proofs to email and IP, and expires them after 30 minutes", async () => {
  const humanProof = issueHumanVerificationToken(request, email);
  assert.deepEqual(verifyHumanVerificationToken(request, email, humanProof), { ok: true });
  assert.equal(verifyHumanVerificationToken(request, "other@example.com", humanProof).ok, false);
  assert.equal(verifyHumanVerificationToken(new Request("https://astronis.test/api/enquiry", {
    headers: { "cf-connecting-ip": "203.0.113.99" },
  }), email, humanProof).ok, false);

  const start = Date.now();
  Date.now = () => start + 30 * 60 * 1000 + 1000;
  try {
    const expired = verifyHumanVerificationToken(request, email, humanProof);
    assert.equal(expired.ok, false);
    if (!expired.ok) {
      assert.equal(expired.code, "human_proof_expired");
      assert.equal(expired.status, 400);
      assert.equal(expired.retryable, undefined);
      const response = verificationFailure(expired);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), {
        success: false,
        message: "Something went wrong, please try again in a moment.",
        code: "human_proof_expired",
        retryable: false,
      });
    }
  } finally {
    Date.now = realNow;
  }
});

test("checks Turnstile hostname against the forwarded public host", async () => {
  const proxiedRequest = new Request("https://internal.vercel.invalid/api/testimonials", {
    headers: { "x-forwarded-host": "astronis.test" },
  });
  assert.equal(await verifyTurnstile("valid-captcha", proxiedRequest), true);
});

test("normalizes the Turnstile secret and accepts a same-origin production host behind a proxy", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercelEnv = process.env.VERCEL_ENV;
  const previousSecret = process.env.TURNSTILE_SECRET_KEY;
  const previousFetch = globalThis.fetch;
  const usedSecrets = [];
  process.env.NODE_ENV = "production";
  process.env.VERCEL_ENV = "production";
  process.env.TURNSTILE_SECRET_KEY = " test-turnstile-secret ";
  globalThis.fetch = async (_input, init = {}) => {
    usedSecrets.push(new URLSearchParams(String(init.body)).get("secret"));
    return Response.json({
      success: true,
      hostname: "www.astronisglobal.com",
      "error-codes": [],
    });
  };
  try {
    const proxiedRequest = new Request("https://internal.vercel.invalid/api/professional-application", {
      method: "POST",
      headers: {
        host: "www.astronisglobal.com",
        "x-forwarded-host": "internal.vercel.invalid",
        origin: "https://www.astronisglobal.com",
      },
    });
    assert.deepEqual(
      await verifyTurnstileResult("production-host-captcha", proxiedRequest, { allowProxyHostnames: true }),
      { valid: true },
    );
    assert.deepEqual(usedSecrets, ["test-turnstile-secret"]);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousVercelEnv;
    if (previousSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = previousSecret;
  }
});

test("uses configured Turnstile credentials and checks hostnames in development", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousFetch = globalThis.fetch;
  const usedSecrets = [];
  process.env.NODE_ENV = "development";
  globalThis.fetch = async (_input, init = {}) => {
    usedSecrets.push(new URLSearchParams(String(init.body)).get("secret"));
    return Response.json({
      success: true,
      hostname: usedSecrets.length === 1 ? "astronis.test" : "example.com",
    });
  };
  try {
    assert.equal(await verifyTurnstile("valid-captcha", request), true);
    assert.equal(await verifyTurnstile("foreign-host-token", request), false);
    assert.deepEqual(usedSecrets, ["test-turnstile-secret", "test-turnstile-secret"]);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("retries one Turnstile provider failure and fails open only for provider outages", async () => {
  const previousFetch = globalThis.fetch;
  const previousError = console.error;
  let attempts = 0;
  console.error = () => {};
  globalThis.fetch = async () => {
    attempts += 1;
    return attempts === 1
      ? Response.json({ error: "temporary" }, { status: 503 })
      : Response.json({ success: true, hostname: "astronis.test", "error-codes": [] });
  };
  try {
    assert.deepEqual(await verifyTurnstileResult("valid-captcha", request), { valid: true });
    assert.equal(attempts, 2);

    attempts = 0;
    globalThis.fetch = async () => {
      attempts += 1;
      return Response.json({ error: "temporary" }, { status: 503 });
    };
    assert.deepEqual(await verifyTurnstileResult("valid-captcha", request), { valid: true });
    assert.equal(attempts, 2);

    attempts = 0;
    globalThis.fetch = async () => {
      attempts += 1;
      throw new TypeError("network unavailable");
    };
    assert.deepEqual(await verifyTurnstileResult("valid-captcha", request), { valid: true });
    assert.equal(attempts, 2);
  } finally {
    globalThis.fetch = previousFetch;
    console.error = previousError;
  }
});

test("logs Turnstile error codes and hostname without logging the token or secret", async () => {
  const previousFetch = globalThis.fetch;
  const previousWarn = console.warn;
  const logged = [];
  globalThis.fetch = async () => Response.json({
    success: false,
    hostname: "astronis.test",
    "error-codes": ["timeout-or-duplicate"],
  });
  console.warn = (...args) => logged.push(args);
  try {
    const result = await verifyTurnstileResult("private-turnstile-token", request);
    assert.equal(result.valid, false);
    assert.equal(result.code, "captcha_timeout_or_duplicate");
    assert.equal(result.status, 409);
    assert.equal(result.retryable, true);
    assert.deepEqual(await turnstileFailureResponse(result).json(), {
      success: false,
      message: "Something went wrong, please try again in a moment.",
      code: "captcha_timeout_or_duplicate",
      retryable: true,
    });
    const diagnostic = JSON.stringify(logged);
    assert.match(diagnostic, /timeout-or-duplicate/);
    assert.match(diagnostic, /astronis\.test/);
    assert.doesNotMatch(diagnostic, /private-turnstile-token|test-turnstile-secret/);
  } finally {
    globalThis.fetch = previousFetch;
    console.warn = previousWarn;
  }
});

test("does not mark a missing Turnstile token as retryable or return 409", async () => {
  const result = await verifyTurnstileResult("", request);
  assert.deepEqual(result, {
    valid: false,
    retryable: false,
    code: "captcha_missing_token",
    status: 400,
  });
  assert.deepEqual(await turnstileFailureResponse(result).json(), {
    success: false,
    message: "Something went wrong, please try again in a moment.",
    code: "captcha_missing_token",
    retryable: false,
  });
});

test("accepts Cloudflare's official dummy token only in local and Preview environments", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercelEnv = process.env.VERCEL_ENV;
  const previousFetch = globalThis.fetch;
  const usedSecrets = [];
  globalThis.fetch = async (_input, init = {}) => {
    const body = new URLSearchParams(String(init.body));
    usedSecrets.push(body.get("secret"));
    const isOfficialTestPair = body.get("response") === "XXXX.DUMMY.TOKEN.XXXX" &&
      body.get("secret") === "1x0000000000000000000000000000000AA";
    return Response.json({
      success: isOfficialTestPair,
      hostname: isOfficialTestPair ? "example.com" : "astronis.test",
    });
  };
  try {
    process.env.NODE_ENV = "development";
    delete process.env.VERCEL_ENV;
    assert.equal(isTurnstileTestMode(), true);
    assert.equal(await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", request, { allowTestToken: true }), true);

    process.env.NODE_ENV = "production";
    process.env.VERCEL_ENV = "preview";
    assert.equal(isTurnstileTestMode(), true);
    assert.equal(await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", request, { allowTestToken: true }), true);

    process.env.VERCEL_ENV = "production";
    assert.equal(isTurnstileTestMode(), false);
    assert.equal(await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", request, { allowTestToken: true }), false);
    assert.equal(await verifyTurnstile("XXXX.DUMMY.TOKEN.XXXX", request), false);
    assert.deepEqual(usedSecrets, [
      "1x0000000000000000000000000000000AA",
      "1x0000000000000000000000000000000AA",
      "test-turnstile-secret",
      "test-turnstile-secret",
    ]);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = previousVercelEnv;
  }
});

test("uses the freshly fetched CAPTCHA token instead of a cached hidden-field token", async () => {
  const form = {
    querySelector(selector) {
      if (selector === 'input[name="captchaToken"]') return { value: "stale-captcha" };
      if (selector === 'input[name="emailVerificationToken"]') return { value: "email-proof" };
      if (selector === 'input[name="humanVerificationToken"]') return { value: "human-proof" };
      return null;
    },
  };
  assert.deepEqual(await getFormVerification(form, "fresh-captcha"), {
    captchaToken: "fresh-captcha",
    emailVerificationToken: "email-proof",
    humanVerificationToken: "human-proof",
  });
});

test("applies a shared five-request IP limit per public form and identifies filled honeypots", async () => {
  entries.clear();
  const limitedRequest = new Request("https://astronis.test/api/enquiry", {
    headers: { "cf-connecting-ip": "203.0.113.12" },
  });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(await publicFormRateLimit(limitedRequest, "enquiry"), null);
  }
  const blocked = await publicFormRateLimit(limitedRequest, "enquiry");
  assert.equal(blocked?.status, 429);
  assert.equal((await blocked.json()).code, "rate_limited");
  assert.equal(await publicFormRateLimit(
    new Request("https://astronis.test/api/enquiry", {
      headers: { "cf-connecting-ip": "203.0.113.13" },
    }),
    "enquiry",
  ), null);
  assert.equal(await publicFormRateLimit(limitedRequest, "professional-enquiry"), null);
  assert.equal(isHoneypotFilled(" bot "), true);
  assert.equal(isHoneypotFilled(""), false);
});

test("passes CAPTCHA and honeypot fields on the jurisdiction enquiry request", async () => {
  const form = await readFile(
    new URL("../src/app/professionals/experts-by-jurisdiction/page-content.tsx", import.meta.url),
    "utf8",
  );
  assert.match(form, /data\.set\("captchaToken", verification\.captchaToken\)/);
  assert.match(form, /data\.set\("website", String\(values\.get\("website"\) \|\| ""\)\)/);
});

test("checks schedule-meeting idempotency before consuming single-use CAPTCHA and email proof", async () => {
  const route = await readFile(
    new URL("../src/app/api/schedule-meeting/route.ts", import.meta.url),
    "utf8",
  );
  assert.ok(route.indexOf(".contains(\"data\", { idempotencyKey })") < route.indexOf("consumeFormVerification("));
  assert.match(route, /storedData\.email === data\.email/);
});

test("expires the server-side email verification proof", async () => {
  entries.clear();
  deliver.code = "";
  await sendEmailOtp(email, deliver);
  const verified = await verifyEmailOtp(email, deliver.code);
  assert.equal(verified.ok, true);
  if (!verified.ok) return;

  const start = Date.now();
  Date.now = () => start + 600_001;
  try {
    const result = await consumeEmailVerification(email, verified.proof);
    assert.equal(result.ok, false);
  } finally {
    Date.now = realNow;
  }
});

test("locks OTP verification after five incorrect attempts", async () => {
  entries.clear();
  deliver.code = "";
  await sendEmailOtp(email, deliver);
  const wrongCode = deliver.code === "000000" ? "000001" : "000000";
  for (let attempt = 1; attempt < 5; attempt += 1) {
    const result = await verifyEmailOtp(email, wrongCode);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "invalid");
  }
  const fifth = await verifyEmailOtp(email, wrongCode);
  assert.equal(fifth.ok, false);
  if (!fifth.ok) assert.equal(fifth.reason, "locked");
  const locked = await verifyEmailOtp(email, deliver.code);
  assert.equal(locked.ok, false);
  if (!locked.ok) assert.equal(locked.reason, "locked");
});

test("expires the OTP after five minutes", async () => {
  entries.clear();
  deliver.code = "";
  await sendEmailOtp(email, deliver);
  const start = Date.now();
  Date.now = () => start + 300_001;
  try {
    const result = await verifyEmailOtp(email, deliver.code);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "expired");
  } finally {
    Date.now = realNow;
  }
});

test("enforces resend cooldown and clears the cooldown after delivery failure", async () => {
  entries.clear();
  deliver.code = "";
  const first = await sendEmailOtp(email, deliver);
  assert.equal(first.ok, true);
  const coolingDown = await sendEmailOtp(email, deliver);
  assert.equal(coolingDown.ok, false);
  if (!coolingDown.ok) assert.equal(coolingDown.retryAfter, 60);

  entries.clear();
  await assert.rejects(
    sendEmailOtp(email, async () => {
      throw new Error("simulated Mailtrap delivery failure");
    }),
    /could not deliver/i,
  );
  const retry = await sendEmailOtp(email, deliver);
  assert.equal(retry.ok, true);
});

test("logs useful provider failure diagnostics without exposing email, OTP, or credentials", () => {
  const originalError = console.error;
  const output = [];
  console.error = (...args) => output.push(args);
  try {
    const failure = new EmailOtpFailure(
      "provider",
      "Mailtrap could not deliver the verification code.",
      { cause: new Error(`Unauthorized for ${email}: code 123456 token=private-token ${process.env.MAILTRAP_API_KEY}`) },
    );
    logEmailOtpFailure(failure);
    const serialized = JSON.stringify(output);
    assert.match(serialized, /provider/);
    assert.match(serialized, /Unauthorized/);
    assert.doesNotMatch(serialized, /person@example\.com|123456|private-token|test-turnstile-secret/);
    assert.equal(emailOtpFailureResponse(failure).status, 502);
    assert.equal(emailOtpFailureCode(failure), "email_provider_error");
    assert.equal(emailOtpFailureResponse(failure).code, "email_provider_error");
    assert.match(emailOtpFailureResponse(failure).message, /email provider/i);
  } finally {
    console.error = originalError;
  }
});

test("retains Upstash HTTP status and a redacted provider error in server diagnostics", async () => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  const output = [];
  globalThis.fetch = async () => Response.json({ error: "permission denied for person@example.com" }, { status: 401 });
  console.error = (...args) => output.push(args);
  try {
    await assert.rejects(
      sendEmailOtp(email),
      (error) => {
        assert.ok(error instanceof EmailOtpFailure);
        assert.equal(error.stage, "storage");
        logEmailOtpFailure(error);
        return true;
      },
    );
    const serialized = JSON.stringify(output);
    assert.match(serialized, /401/);
    assert.match(serialized, /permission denied/);
    assert.doesNotMatch(serialized, /person@example\.com|123456|test-token/);
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  }
});
