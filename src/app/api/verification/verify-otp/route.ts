import {
  isHoneypotFilled,
  isValidVerificationEmail,
  publicFormRateLimit,
  verificationFailure,
  verifyEmailOtp,
  verifyTurnstileResult,
} from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ message: "This request is not permitted." }, { status: 403 });
  }
  const rateLimitResponse = await publicFormRateLimit(request, "verification-verify-otp");
  if (rateLimitResponse) return rateLimitResponse;
  let body: { email?: unknown; code?: unknown; website?: unknown; captchaToken?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ message: "Please enter the 6-digit verification code." }, { status: 400 });
  }

  if (isHoneypotFilled(body.website)) {
    return Response.json({
      message: "Your email address is verified.",
      verificationToken: "honeypot",
    });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const code = String(body.code ?? "").trim();
  if (!isValidVerificationEmail(email) || !/^\d{6}$/.test(code)) {
    return Response.json({ message: "Please enter a valid email address and 6-digit code." }, { status: 400 });
  }

  if (typeof body.captchaToken === "string" && body.captchaToken.trim()) {
    const captchaResult = await verifyTurnstileResult(
      body.captchaToken.trim(),
      request,
      { allowTestToken: true, allowProxyHostnames: true },
    );
    const captchaResponse = verificationFailure(
      captchaResult.valid
        ? { ok: true as const }
        : { ok: false as const, status: captchaResult.retryable ? 409 : 400, message: "Please complete the CAPTCHA verification and try again.", retryable: captchaResult.retryable },
    );
    if (captchaResponse) return captchaResponse;
  }

  try {
    const result = await verifyEmailOtp(email, code);
    if (!result.ok) {
      const messages = {
        invalid: "That code is incorrect. You have a maximum of 5 attempts.",
        locked: "The maximum number of attempts has been reached. Request a new code after the resend cooldown.",
        expired: "That code has expired. Please request a new code.",
        used: "That code has already been used. Request a new code.",
      };
      return Response.json({ message: messages[result.reason] }, { status: 400 });
    }
    return Response.json({ message: "Your email address is verified.", verificationToken: result.proof });
  } catch {
    console.error("Email OTP verification failed.");
    return Response.json({ message: "Email verification is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
