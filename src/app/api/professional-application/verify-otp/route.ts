import {
  isValidVerificationEmail,
  verifyEmailOtp,
  verifyTurnstileResult,
} from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ message: "This request is not permitted." }, { status: 403 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > 4096) {
    return Response.json({ message: "Please enter the 6-digit verification code." }, { status: 413 });
  }

  let body: { email?: unknown; code?: unknown; captchaToken?: unknown };
  try {
    body = (await request.json()) as { email?: unknown; code?: unknown; captchaToken?: unknown };
  } catch {
    return Response.json({ message: "Please enter the 6-digit verification code." }, { status: 400 });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const code = String(body.code ?? "").trim();
  const captchaToken = typeof body.captchaToken === "string" ? body.captchaToken.trim() : "";
  if (!isValidVerificationEmail(email) || !/^\d{6}$/.test(code)) {
    return Response.json({ message: "Please enter a valid email address and 6-digit code." }, { status: 400 });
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
    console.error("Professional application email OTP verification failed.");
    return Response.json({ message: "Email verification is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
