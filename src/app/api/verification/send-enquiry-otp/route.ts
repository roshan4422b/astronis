import {
  emailOtpFailureResponse,
  isHoneypotFilled,
  isValidVerificationEmail,
  logEmailOtpFailure,
  publicFormRateLimit,
  sendEmailOtp,
  verifyTurnstileResult,
} from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ message: "This request is not permitted." }, { status: 403 });
  }
  const rateLimitResponse = await publicFormRateLimit(request, "verification-send-enquiry-otp");
  if (rateLimitResponse) return rateLimitResponse;

  let body: { email?: unknown; website?: unknown; captchaToken?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ message: "Please enter a valid email address." }, { status: 400 });
  }

  if (isHoneypotFilled(body.website)) {
    return Response.json({
      message: "A 6-digit verification code has been sent to your email address.",
      retryAfter: 60,
    });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!isValidVerificationEmail(email)) {
    return Response.json({ message: "Please enter a valid email address." }, { status: 400 });
  }

  if (typeof body.captchaToken === "string" && body.captchaToken.trim()) {
    const captchaResult = await verifyTurnstileResult(
      body.captchaToken.trim(),
      request,
      { allowTestToken: true, allowProxyHostnames: true },
    );
    if (!captchaResult.valid) {
      return Response.json(
        {
          message: "Please complete the CAPTCHA verification and try again.",
          retryable: captchaResult.retryable,
        },
        { status: captchaResult.retryable ? 409 : 400 },
      );
    }
  }

  try {
    const result = await sendEmailOtp(email);
    if (!result.ok) {
      return Response.json(
        { message: "Please wait before requesting another code.", retryAfter: result.retryAfter },
        { status: 429 },
      );
    }
    return Response.json({
      message: "A 6-digit verification code has been sent to your email address.",
      retryAfter: result.retryAfter,
    });
  } catch (error) {
    logEmailOtpFailure(error);
    const failure = emailOtpFailureResponse(error);
    return Response.json({ message: failure.message }, { status: failure.status });
  }
}
