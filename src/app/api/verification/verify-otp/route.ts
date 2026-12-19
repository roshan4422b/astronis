import {
  isHoneypotFilled,
  issueHumanVerificationToken,
  isValidVerificationEmail,
  publicFormRateLimit,
  turnstileFailureResponse,
  verificationFailure,
  verifyEmailOtp,
  verifyHumanVerificationToken,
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
  let body: {
    email?: unknown;
    code?: unknown;
    website?: unknown;
    captchaToken?: unknown;
    humanVerificationToken?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ message: "Please enter the 6-digit verification code." }, { status: 400 });
  }

  if (isHoneypotFilled(body.website)) {
    return Response.json({
      message: "Your email address is verified.",
      verificationToken: "honeypot",
      humanVerificationToken: "honeypot",
    });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  const code = String(body.code ?? "").trim();
  if (!isValidVerificationEmail(email) || !/^\d{6}$/.test(code)) {
    return Response.json({ message: "Please enter a valid email address and 6-digit code." }, { status: 400 });
  }

  let humanVerificationToken = typeof body.humanVerificationToken === "string"
    ? body.humanVerificationToken
    : "";
  if (humanVerificationToken) {
    const humanProof = verifyHumanVerificationToken(request, email, humanVerificationToken);
    const humanProofFailure = verificationFailure(humanProof);
    if (humanProofFailure) return humanProofFailure;
  } else {
    const captchaResult = await verifyTurnstileResult(
      typeof body.captchaToken === "string" ? body.captchaToken : "",
      request,
      { allowTestToken: true, allowProxyHostnames: true },
    );
    const captchaFailure = turnstileFailureResponse(captchaResult);
    if (captchaFailure) return captchaFailure;
  }

  try {
    if (!humanVerificationToken) {
      humanVerificationToken = issueHumanVerificationToken(request, email);
    }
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
    return Response.json({
      message: "Your email address is verified.",
      verificationToken: result.proof,
      humanVerificationToken,
    });
  } catch {
    console.error("Email OTP verification failed.");
    return Response.json({ message: "Email verification is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
