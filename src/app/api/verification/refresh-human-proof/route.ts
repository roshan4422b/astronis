import {
  issueHumanVerificationToken,
  isHoneypotFilled,
  isValidVerificationEmail,
  publicFormRateLimit,
  turnstileFailureResponse,
  verifyTurnstileResult,
} from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return Response.json({ message: "This request is not permitted." }, { status: 403 });
  }
  const rateLimitResponse = await publicFormRateLimit(request, "verification-refresh-human-proof");
  if (rateLimitResponse) return rateLimitResponse;

  let body: { email?: unknown; website?: unknown; captchaToken?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return Response.json({ message: "Something went wrong, please try again in a moment." }, { status: 400 });
  }
  if (isHoneypotFilled(body.website)) {
    return Response.json({ success: true, humanVerificationToken: "honeypot" });
  }
  const email = String(body.email ?? "").trim().toLowerCase();
  if (!isValidVerificationEmail(email)) {
    return Response.json({ message: "Please enter a valid email address." }, { status: 400 });
  }

  const captchaResult = await verifyTurnstileResult(
    typeof body.captchaToken === "string" ? body.captchaToken : "",
    request,
    { allowTestToken: true, allowProxyHostnames: true },
  );
  const captchaFailure = turnstileFailureResponse(captchaResult);
  if (captchaFailure) return captchaFailure;

  try {
    return Response.json({
      success: true,
      humanVerificationToken: issueHumanVerificationToken(request, email),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[human-verification] Proof signing failed.", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return Response.json({ message: "Something went wrong, please try again in a moment." }, { status: 503 });
  }
}
