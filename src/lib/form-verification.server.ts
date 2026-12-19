import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { MailtrapClient } from "mailtrap";
import type { Attachment } from "mailtrap";

const OTP_TTL_SECONDS = 300;
const OTP_COOLDOWN_SECONDS = 60;
const PROOF_TTL_SECONDS = 600;
const MAX_OTP_ATTEMPTS = 5;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TURNSTILE_TEST_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

export function isTurnstileTestMode() {
  return process.env.VERCEL_ENV === "preview" ||
    (process.env.VERCEL_ENV !== "production" && process.env.NODE_ENV !== "production");
}

type RedisResponse = { result?: unknown; error?: string };
type VerificationResult = { ok: true } | { ok: false; status: number; message: string; retryable?: boolean };
type TurnstileResult = { valid: true } | { valid: false; retryable: boolean };
type EmailOtpFailureStage = "configuration" | "storage" | "provider";

class RedisStorageError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "RedisStorageError";
    this.status = status;
  }
}

export class EmailOtpFailure extends Error {
  readonly stage: EmailOtpFailureStage;

  constructor(
    stage: EmailOtpFailureStage,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "EmailOtpFailure";
    this.stage = stage;
  }
}

function redactEmailOtpDiagnostic(message: string) {
  let safeMessage = message
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/\b\d{6}\b/g, "[redacted]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/\b(authorization|token|secret|password)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[redacted]");

  for (const secret of [
    process.env.MAILTRAP_API_KEY,
    process.env.UPSTASH_REDIS_REST_TOKEN,
    process.env.EMAIL_OTP_SECRET,
    process.env.TURNSTILE_SECRET_KEY,
  ]) {
    if (secret) safeMessage = safeMessage.replaceAll(secret, "[redacted]");
  }

  return safeMessage.slice(0, 500);
}

function getFailureStatus(error: unknown) {
  if (typeof error !== "object" || error === null) return undefined;
  const value = error as { status?: unknown; statusCode?: unknown; response?: { status?: unknown } };
  const status = value.response?.status ?? value.status ?? value.statusCode;
  return typeof status === "number" ? status : undefined;
}

export function logEmailOtpFailure(error: unknown) {
  const details = error instanceof EmailOtpFailure
    ? error
    : new EmailOtpFailure("storage", "Unexpected OTP service failure.", { cause: error });
  const causes: Array<{ name: string; reason: string; providerStatus?: number }> = [];
  const collectCauses = (cause: unknown, depth = 0) => {
    if (cause === undefined || cause === null || depth >= 4 || causes.length >= 6) return;
    if (cause instanceof AggregateError) {
      causes.push({
        name: cause.name,
        reason: redactEmailOtpDiagnostic(cause.message),
      });
      for (const nested of cause.errors) collectCauses(nested, depth + 1);
      return;
    }
    if (cause instanceof Error) {
      causes.push({
        name: cause.name,
        reason: redactEmailOtpDiagnostic(cause.message),
        providerStatus: getFailureStatus(cause),
      });
      collectCauses(cause.cause, depth + 1);
      return;
    }
    causes.push({
      name: typeof cause,
      reason: redactEmailOtpDiagnostic(String(cause)),
      providerStatus: getFailureStatus(cause),
    });
  };
  collectCauses(details.cause);
  console.error("Email OTP request failed:", {
    stage: details.stage,
    error: redactEmailOtpDiagnostic(details.message),
    causes,
  });
}

export function emailOtpFailureResponse(error: unknown) {
  if (error instanceof EmailOtpFailure) {
    if (error.stage === "configuration") {
      const missingConfiguration = error.message.startsWith("Required server configuration is missing:")
        ? error.message.slice("Required server configuration is missing:".length).trim()
        : "";
      return {
        status: 503,
        message: [
          "Email verification is not configured.",
          missingConfiguration ? `Missing server configuration: ${missingConfiguration}` : "",
          "Required server-only variables: MAILTRAP_API_KEY, MAILTRAP_FROM_EMAIL, UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN, EMAIL_OTP_SECRET.",
        ].filter(Boolean).join(" "),
      };
    }
    if (error.stage === "storage") {
      return {
        status: 503,
        message: "Email verification is temporarily unavailable. Please try again later.",
      };
    }
    return {
      status: 502,
      message: "We couldn't deliver the code through our email provider. Please try again later.",
    };
  }
  return {
    status: 503,
    message: "Email verification is temporarily unavailable. Please try again later.",
  };
}

function getRedisConfig() {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  const secret = process.env.EMAIL_OTP_SECRET?.trim();
  if (!url || !token || !secret || secret.length < 32) {
    const missingConfiguration = [
      !url ? "UPSTASH_REDIS_REST_URL" : "",
      !token ? "UPSTASH_REDIS_REST_TOKEN" : "",
      !secret || secret.length < 32 ? "EMAIL_OTP_SECRET (at least 32 characters)" : "",
    ].filter(Boolean);
    throw new EmailOtpFailure(
      "configuration",
      `Required server configuration is missing: ${missingConfiguration.join(", ")}.`,
    );
  }
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch (error) {
    throw new EmailOtpFailure("configuration", "Upstash Redis REST URL is invalid.", { cause: error });
  }
  if (parsedUrl.protocol !== "https:") {
    throw new EmailOtpFailure("configuration", "Upstash Redis REST URL must use HTTPS.");
  }
  return { url: parsedUrl.toString().replace(/\/$/, ""), token, secret };
}

async function redisCommand<T>(command: unknown[]): Promise<T> {
  const { url, token } = getRedisConfig();
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    const responseText = await response.text();
    let providerReason = "";
    try {
      const payload = JSON.parse(responseText) as { error?: unknown };
      if (typeof payload.error === "string") providerReason = payload.error;
    } catch {
      providerReason = "";
    }
    throw new RedisStorageError(
      providerReason || "Upstash Redis REST request failed.",
      response.status,
    );
  }
  const payload = (await response.json()) as RedisResponse;
  if (payload.error) throw new RedisStorageError(payload.error);
  return payload.result as T;
}

const publicFormRateLimitScript = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("EXPIRE", KEYS[1], ARGV[1]) end
return count
`;

export async function publicFormRateLimit(request: Request, scope: string) {
  const forwardedIp = request.headers.get("cf-connecting-ip")
    || request.headers.get("x-real-ip")
    || request.headers.get("x-forwarded-for")?.split(",")[0];
  const normalizedIp = forwardedIp?.trim() || "unknown";
  const ipDigest = createHash("sha256")
    .update(isIP(normalizedIp) ? normalizedIp : "unknown")
    .digest("hex");

  try {
    const count = await redisCommand<number>([
      "EVAL",
      publicFormRateLimitScript,
      "1",
      `astronis:public-form-rate-limit:${scope}:${ipDigest}`,
      "600",
    ]);
    if (count <= 5) return null;
    return Response.json(
      { success: false, message: "Too many requests. Please try again later.", retryAfter: 600 },
      { status: 429, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[public-form-rate-limit] Shared rate-limit storage failed.", {
      scope,
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return Response.json(
      { success: false, message: "This service is temporarily unavailable. Please try again later." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

export function isHoneypotFilled(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

function digestEmail(email: string) {
  return createHash("sha256").update(email).digest("hex");
}

function digestOtp(email: string, code: string) {
  const { secret } = getRedisConfig();
  return createHmac("sha256", secret).update(`${email}:${code}`).digest("hex");
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function createVerifiedTestimonialEmailProof(email: string, acceptedAt: string) {
  const secret = process.env.EMAIL_OTP_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new EmailOtpFailure("configuration", "Email verification signing is not configured.");
  }
  return createHmac("sha256", secret)
    .update(`${normalizeEmail(email)}:${acceptedAt}`)
    .digest("hex");
}

export function isVerifiedTestimonialEmail(
  email: unknown,
  acceptedAt: unknown,
  proof: unknown,
) {
  if (
    typeof email !== "string" ||
    typeof acceptedAt !== "string" ||
    typeof proof !== "string" ||
    !isValidVerificationEmail(email) ||
    !Number.isFinite(Date.parse(acceptedAt)) ||
    !/^[a-f0-9]{64}$/i.test(proof)
  ) return false;
  try {
    const expected = Buffer.from(createVerifiedTestimonialEmailProof(email, acceptedAt), "hex");
    const actual = Buffer.from(proof, "hex");
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function isValidVerificationEmail(email: string) {
  return email.length <= 254 && emailPattern.test(email);
}

export async function sendMailtrapTransactionalEmail(email: string, subject: string, text: string, attachments: Attachment[] = [], html?: string, replyTo?: string) {
  const apiKey = process.env.MAILTRAP_API_KEY?.trim();
  const from = process.env.MAILTRAP_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    const missingConfiguration = [
      !apiKey ? "MAILTRAP_API_KEY" : "",
      !from ? "MAILTRAP_FROM_EMAIL" : "",
    ].filter(Boolean);
    throw new Error(`Required server configuration is missing: ${missingConfiguration.join(", ")}.`);
  }
  const mailtrap = new MailtrapClient({ token: apiKey });
  await mailtrap.send({
    from: { name: "Astronis Global", email: from },
    to: [{ email }],
    subject,
    text,
    ...(replyTo ? { reply_to: { email: replyTo, name: "Astronis Global Visitor" } } : {}),
    ...(html ? { html } : {}),
    ...(attachments.length ? { attachments } : {}),
  });
}

async function sendOtpWithMailtrap(email: string, code: string) {
  try {
    await sendMailtrapTransactionalEmail(
      email,
      "Your Astronis Global verification code",
      `Your email verification code is ${code}. It expires in 5 minutes. If you did not request this code, you can ignore this email.`,
    );
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Required server configuration is missing:")) {
      throw new EmailOtpFailure("configuration", error.message, { cause: error });
    }
    throw error;
  }
}

export async function verifyTurnstileResult(
  token: string,
  request: Request,
  options: { allowTestToken?: boolean; allowProxyHostnames?: boolean } = {},
): Promise<TurnstileResult> {
  const usingTestToken = options.allowTestToken === true &&
    isTurnstileTestMode() &&
    token === TURNSTILE_TEST_TOKEN;
  const secret = (usingTestToken ? TURNSTILE_TEST_SECRET : process.env.TURNSTILE_SECRET_KEY)?.trim();
  if (!secret) {
    console.error("Cloudflare Turnstile verification unavailable: TURNSTILE_SECRET_KEY is missing.");
    throw new Error("Cloudflare Turnstile is not configured.");
  }
  const responseToken = token.trim();
  if (!responseToken || responseToken.length > 2048) {
    console.warn("[turnstile] Verification rejected.", {
      route: new URL(request.url).pathname,
      errorCodes: [responseToken ? "invalid-input-response" : "missing-input-response"],
      reason: responseToken ? "invalid-token-length" : "missing-token",
    });
    return { valid: false, retryable: false };
  }

  const body = new URLSearchParams({ secret, response: responseToken });
  const remoteIp = request.headers.get("cf-connecting-ip");
  if (remoteIp) body.set("remoteip", remoteIp);

  let response: Response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
  } catch (error) {
    console.error("Cloudflare Turnstile verification request failed.", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    throw new Error("Cloudflare Turnstile verification request failed.", { cause: error });
  }
  if (!response.ok) {
    console.error("Cloudflare Turnstile verification request failed.", { status: response.status });
    throw new Error("Cloudflare Turnstile verification request failed.");
  }
  const result = (await response.json()) as {
    success?: boolean;
    hostname?: string;
    "error-codes"?: unknown;
  };
  const hostnames = new Set<string>();
  const addHostname = (value: string | null | undefined, isUrl = false) => {
    if (!value) return;
    try {
      const url = new URL(isUrl || value.includes("://") ? value : `https://${value}`);
      if (!url.username && !url.password && (isUrl || url.pathname === "/") && !url.search && !url.hash) {
        hostnames.add(url.hostname.toLowerCase());
      }
    } catch {
      // Ignore malformed proxy headers and continue with other trusted host sources.
    }
  };
  if (options.allowProxyHostnames) {
    addHostname(request.url, true);
    addHostname(request.headers.get("host"));
    addHostname(request.headers.get("x-forwarded-host")?.split(",")[0]?.trim());
    addHostname("astronisglobal.com");
    addHostname("www.astronisglobal.com");
    for (const hostname of (process.env.TURNSTILE_ALLOWED_HOSTNAMES || "").split(",")) {
      addHostname(hostname.trim());
    }
  } else {
    const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
    addHostname(forwardedHost ? `https://${forwardedHost}` : request.url, true);
    addHostname("astronisglobal.com");
    addHostname("www.astronisglobal.com");
  }
  const hostname = typeof result.hostname === "string" ? result.hostname.toLowerCase() : "";
  const errorCodes = Array.isArray(result["error-codes"])
    ? result["error-codes"].filter(
        (code): code is string => typeof code === "string" && /^[a-z0-9-]{1,64}$/i.test(code),
      )
    : [];
  const validTestHostname = usingTestToken && hostname === "example.com";
  const hostnameMatches = hostnames.has(hostname) || validTestHostname;
  if (result.success !== true || !hostnameMatches) {
    console.warn("[turnstile] Verification rejected.", {
      route: new URL(request.url).pathname,
      errorCodes,
      hostname: hostname || null,
      expectedHostnames: [...hostnames],
      reason: result.success === true && !hostnameMatches ? "hostname-mismatch" : "provider-rejected",
    });
    return {
      valid: false,
      retryable: result.success !== true &&
        errorCodes.some((code) => code === "timeout-or-duplicate" || code === "internal-error"),
    };
  }
  return { valid: true };
}

export async function verifyTurnstile(
  token: string,
  request: Request,
  options: { allowTestToken?: boolean; allowProxyHostnames?: boolean } = {},
): Promise<boolean> {
  return (await verifyTurnstileResult(token, request, options)).valid;
}

export async function sendEmailOtp(
  emailValue: string,
  deliverOtp: (email: string, code: string) => Promise<void> = sendOtpWithMailtrap,
) {
  const email = normalizeEmail(emailValue);
  const emailDigest = digestEmail(email);
  const otpKey = `astronis:email-otp:${emailDigest}`;
  const cooldownKey = `astronis:email-otp-cooldown:${emailDigest}`;
  let cooldown: string | null;
  try {
    cooldown = await redisCommand<string | null>([
      "SET",
      cooldownKey,
      "1",
      "EX",
      OTP_COOLDOWN_SECONDS,
      "NX",
    ]);
  } catch (error) {
    if (error instanceof EmailOtpFailure) throw error;
    throw new EmailOtpFailure("storage", "Could not reserve an OTP request.", { cause: error });
  }
  if (cooldown !== "OK") {
    let remaining: number;
    try {
      remaining = await redisCommand<number>(["TTL", cooldownKey]);
    } catch (error) {
      throw new EmailOtpFailure("storage", "Could not read the OTP resend cooldown.", { cause: error });
    }
    return { ok: false as const, retryAfter: Math.max(1, remaining) };
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  try {
    await redisCommand<string>([
      "SET",
      otpKey,
      JSON.stringify({ digest: digestOtp(email, code), attempts: 0 }),
      "EX",
      OTP_TTL_SECONDS,
    ]);
  } catch (error) {
    throw new EmailOtpFailure("storage", "Could not persist the OTP challenge.", { cause: error });
  }

  try {
    await deliverOtp(email, code);
  } catch (error) {
    let deliveryError: unknown = error;
    try {
      await redisCommand<number>(["DEL", otpKey, cooldownKey]);
    } catch (cleanupError) {
      deliveryError = new AggregateError([error, cleanupError], "Email delivery and OTP cleanup failed.");
    }
    if (error instanceof EmailOtpFailure) throw error;
    throw new EmailOtpFailure("provider", "Mailtrap could not deliver the verification code.", { cause: deliveryError });
  }

  return { ok: true as const, retryAfter: OTP_COOLDOWN_SECONDS };
}

const verifyOtpScript = `
local current = redis.call("GET", KEYS[1])
if not current then
  if redis.call("GET", KEYS[3]) == ARGV[1] then return "used" end
  return "expired"
end
local record = cjson.decode(current)
if record.attempts >= tonumber(ARGV[2]) then return "locked" end
if record.digest ~= ARGV[1] then
  record.attempts = record.attempts + 1
  local ttl = redis.call("PTTL", KEYS[1])
  if ttl <= 0 then return "expired" end
  redis.call("SET", KEYS[1], cjson.encode(record), "PX", ttl)
  if record.attempts >= tonumber(ARGV[2]) then return "locked" end
  return "invalid"
end
redis.call("DEL", KEYS[1])
redis.call("SET", KEYS[2], ARGV[3], "EX", ARGV[4], "NX")
redis.call("SET", KEYS[3], ARGV[1], "EX", ARGV[5])
return "verified"
`;

type OtpVerificationResult =
  | { ok: true; proof: string }
  | { ok: false; reason: "invalid" | "locked" | "expired" | "used" };

export async function verifyEmailOtp(emailValue: string, code: string): Promise<OtpVerificationResult> {
  const email = normalizeEmail(emailValue);
  const emailDigest = digestEmail(email);
  const proof = randomBytes(32).toString("base64url");
  const result = await redisCommand<string>([
    "EVAL",
    verifyOtpScript,
    "3",
    `astronis:email-otp:${emailDigest}`,
    `astronis:email-proof:${digestEmail(proof)}`,
    `astronis:email-otp-used:${emailDigest}`,
    digestOtp(email, code),
    String(MAX_OTP_ATTEMPTS),
    email,
    String(PROOF_TTL_SECONDS),
    String(OTP_TTL_SECONDS),
  ]);
  if (result === "verified") return { ok: true as const, proof };
  if (result === "invalid") return { ok: false as const, reason: "invalid" };
  if (result === "locked") return { ok: false as const, reason: "locked" };
  if (result === "used") return { ok: false as const, reason: "used" };
  return { ok: false as const, reason: "expired" };
}

const consumeProofScript = `
local email = redis.call("GET", KEYS[1])
if not email or email ~= ARGV[1] then return 0 end
return redis.call("DEL", KEYS[1])
`;

export async function consumeEmailVerification(
  emailValue: string,
  verificationToken: string,
): Promise<VerificationResult> {
  if (!verificationToken || verificationToken.length > 128) {
    return { ok: false, status: 400, message: "Please verify your email address before submitting." };
  }

  try {
    const consumed = await redisCommand<number>([
      "EVAL",
      consumeProofScript,
      "1",
      `astronis:email-proof:${digestEmail(verificationToken)}`,
      normalizeEmail(emailValue),
    ]);
    if (consumed !== 1) {
      return { ok: false, status: 400, message: "Please verify this email address before submitting." };
    }
  } catch {
    return { ok: false, status: 503, message: "Email verification is temporarily unavailable. Please try again." };
  }
  return { ok: true };
}

export async function consumeFormVerification(
  request: Request,
  emailValue: string,
  captchaToken: string,
  verificationToken: string,
  options: { allowTestToken?: boolean; allowProxyHostnames?: boolean; exposeRetryableCaptchaFailure?: boolean } = {},
): Promise<VerificationResult> {
  let captchaResult: TurnstileResult;
  try {
    captchaResult = await verifyTurnstileResult(captchaToken, request, options);
  } catch {
    return { ok: false, status: 503, message: "Verification is temporarily unavailable. Please try again." };
  }
  if (!captchaResult.valid) {
    const retryable = Boolean(
      options.exposeRetryableCaptchaFailure && captchaResult.retryable,
    );
    return {
      ok: false,
      status: retryable ? 409 : 400,
      message: retryable
        ? "This CAPTCHA token expired or was already used. Please complete a new check and submit again."
        : "Please complete the CAPTCHA verification and try again.",
      ...(retryable ? { retryable: true } : {}),
    };
  }
  return consumeEmailVerification(emailValue, verificationToken);
}

export function verificationFailure(result: VerificationResult) {
  return result.ok ? null : Response.json({
    success: false,
    message: result.message,
    ...("retryable" in result && result.retryable ? { retryable: true } : {}),
  }, { status: result.status });
}
