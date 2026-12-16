import {
  emailOtpFailureResponse,
  isValidVerificationEmail,
  logEmailOtpFailure,
  sendEmailOtp,
  verifyTurnstileResult,
} from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ message: "This request is not permitted." }, { status: 403 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 4096) {
    return Response.json({ message: "Please enter a valid email address." }, { status: 413 });
  }

  let body: { email?: unknown; captchaToken?: unknown };
  try {
    body = (await request.json()) as { email?: unknown; captchaToken?: unknown };
  } catch {
    return Response.json({ message: "Please enter a valid email address." }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const captchaToken = typeof body.captchaToken === "string" ? body.captchaToken.trim() : "";
  if (!isValidVerificationEmail(email)) {
    return Response.json({ message: "Please enter a valid email address." }, { status: 400 });
  }
  if (!captchaToken) {
    return Response.json({ message: "Complete the security verification and try again." }, { status: 400 });
  }

  let captchaResult: Awaited<ReturnType<typeof verifyTurnstileResult>>;
  try {
    captchaResult = await verifyTurnstileResult(captchaToken, request, {
      allowTestToken: true,
      allowProxyHostnames: true,
    });
  } catch {
    return Response.json({ message: "Security verification is temporarily unavailable. Please retry." }, { status: 503 });
  }
  if (!captchaResult.valid) {
    return Response.json({
      message: "Security verification failed. Please retry.",
      ...(captchaResult.retryable ? { retryable: true } : {}),
    }, { status: captchaResult.retryable ? 409 : 403 });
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
