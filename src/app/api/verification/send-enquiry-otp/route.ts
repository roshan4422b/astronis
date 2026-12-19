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

  let body: { email?: unknown; website?: unknown; captchaToken?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return verificationErrorResponse(request, "invalid_request", "Please enter a valid email address.");
  }

  if (isHoneypotFilled(body.website)) {
    return Response.json({
      message: "A 6-digit verification code has been sent to your email address.",
      retryAfter: 60,
      humanVerificationToken: "honeypot",
    });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!isValidVerificationEmail(email)) {
    return verificationErrorResponse(request, "invalid_email", "Please enter a valid email address.");
  }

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

  try {
    const humanVerificationToken = issueHumanVerificationToken(request, email);
    const result = await sendEmailOtp(email);
    if (!result.ok) {
      logVerificationFailure(request, "rate_limited");
      return Response.json(
        { code: "rate_limited", message: "Please wait before requesting another code.", retryAfter: result.retryAfter },
        { status: 429 },
      );
    }
    return Response.json({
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
