import {
  emailOtpFailureResponse,
  emailOtpFailureCode,
  isHoneypotFilled,
  isValidVerificationEmail,
  logEmailOtpFailure,
  issueHumanVerificationToken,
  logVerificationFailure,
  publicFormRateLimit,
  sendEmailOtp,
  turnstileFailureResponse,
  verifyHumanVerificationToken,
  verifyTurnstileResult,
  verificationErrorResponse,
} from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return verificationErrorResponse(request, "request_not_permitted", "This request is not permitted.", 403);
  }
  const rateLimitResponse = await publicFormRateLimit(request, "verification-send-enquiry-otp");
  if (rateLimitResponse) return rateLimitResponse;

  let body: { email?: unknown; website?: unknown; captchaToken?: unknown; humanVerificationToken?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return verificationErrorResponse(request, "invalid_request", "Please enter a valid email address.");
  }

  if (isHoneypotFilled(body.website)) {
    return Response.json({
      code: "request_accepted",
      message: "A 6-digit verification code has been sent to your email address.",
      retryAfter: 60,
      humanVerificationToken: "honeypot",
    });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!isValidVerificationEmail(email)) {
    return verificationErrorResponse(request, "invalid_email", "Please enter a valid email address.");
  }

  const existingHumanProof = typeof body.humanVerificationToken === "string"
    ? verifyHumanVerificationToken(request, email, body.humanVerificationToken)
    : null;
  if (!existingHumanProof?.ok) {
    const captchaResult = await verifyTurnstileResult(
      typeof body.captchaToken === "string" ? body.captchaToken : "",
      request,
      { allowTestToken: true, allowProxyHostnames: true },
    );
    const captchaFailure = turnstileFailureResponse(captchaResult);
    if (captchaFailure) {
      if (!captchaResult.valid) logVerificationFailure(request, captchaResult.code);
      return captchaFailure;
    }
  }

  try {
    const humanVerificationToken = issueHumanVerificationToken(request, email);
    const result = await sendEmailOtp(email);
    if (!result.ok) {
      logVerificationFailure(request, "otp_cooldown");
      return Response.json(
        {
          code: "otp_cooldown",
          message: `Code already sent. Try again in ${result.retryAfter} seconds.`,
          retryable: false,
          retryAfter: result.retryAfter,
          humanVerificationToken,
        },
        { status: 429 },
      );
    }
    return Response.json({
      code: "otp_sent",
      message: "A 6-digit verification code has been sent to your email address.",
      retryAfter: result.retryAfter,
      humanVerificationToken,
    });
  } catch (error) {
    logEmailOtpFailure(error);
    const failure = emailOtpFailureResponse(error);
    const code = emailOtpFailureCode(error);
    logVerificationFailure(request, code);
    return Response.json({ code, message: failure.message }, { status: failure.status });
  }
}
