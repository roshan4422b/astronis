import {
  emailOtpFailureCode,
  isHoneypotFilled,
  issueHumanVerificationToken,
  isValidVerificationEmail,
  logEmailOtpFailure,
  logVerificationFailure,
  publicFormRateLimit,
  turnstileFailureResponse,
  verificationFailure,
  verifyEmailOtp,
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
    return verificationErrorResponse(request, "invalid_request", "Please enter the 6-digit verification code.");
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
    return verificationErrorResponse(request, "invalid_input", "Please enter a valid email address and 6-digit code.");
  }

  let humanVerificationToken = typeof body.humanVerificationToken === "string"
    ? body.humanVerificationToken
    : "";
  if (humanVerificationToken) {
    const humanProof = verifyHumanVerificationToken(request, email, humanVerificationToken);
    const humanProofFailure = verificationFailure(humanProof);
    if (humanProofFailure) {
      logVerificationFailure(request, humanProof.ok ? "unknown_error" : humanProof.code || "captcha_invalid_token");
      return humanProofFailure;
    }
  } else {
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
      const errorCodes = {
        invalid: "otp_invalid",
        locked: "otp_locked",
        expired: "otp_expired",
        used: "otp_used",
      };
      logVerificationFailure(request, errorCodes[result.reason]);
      return Response.json({ code: errorCodes[result.reason], message: messages[result.reason] }, { status: 400 });
    }
    return Response.json({
      message: "Your email address is verified.",
      verificationToken: result.proof,
      humanVerificationToken,
    });
  } catch (error) {
    logEmailOtpFailure(error);
    const code = emailOtpFailureCode(error);
    logVerificationFailure(request, code);
    return Response.json({ code, message: "Email verification is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
