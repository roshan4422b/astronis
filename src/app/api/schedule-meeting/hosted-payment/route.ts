import { scheduleMeetingCategories } from "@/data/schedule-meeting-options";
import {
  consumeFormVerification,
  isHoneypotFilled,
  publicFormRateLimit,
  verificationFailure,
} from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { readRequestText } from "@/lib/request-body.server";
import { getPublicRazorpayConfig, RazorpayConfigurationError } from "@/lib/razorpay.server";
import { parsePaymentCurrency } from "@/lib/razorpay-config";
import { parseScheduleMeetingData } from "@/lib/schedule-meeting-payment.server";

export const runtime = "nodejs";

const error = (message: string, status = 400) => Response.json({ success: false, message }, { status });

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return error("Request could not be processed.", 403);
  const rateLimitResponse = await publicFormRateLimit(request, "schedule-meeting-hosted-payment");
  if (rateLimitResponse) return rateLimitResponse;
  if (Number(request.headers.get("content-length") || 0) > 12_000) return error("Request is too large.", 413);

  let raw: Record<string, unknown>;
  try {
    if (!request.headers.get("content-type")?.includes("application/json")) throw new Error();
    const text = await readRequestText(request, 12_000);
    if (text === null) return error("Request is too large.", 413);
    const body: unknown = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    raw = body as Record<string, unknown>;
  } catch {
    return error("Please review the form and try again.");
  }
  if (isHoneypotFilled(raw.website)) {
    return Response.json({ success: true, message: "Your meeting request has been received." });
  }

  const data = parseScheduleMeetingData(raw, scheduleMeetingCategories);
  const currency = parsePaymentCurrency(raw.currency ?? "INR");
  if (!data || !currency) return error("Please review the meeting details and try again.");
  if (raw.consent !== true || raw.enquiryAgreementAccepted !== "yes" ||
      raw.enquiryAgreementId !== "enquiry-communication-consultation-consent") {
    return error("Please accept the consultation consent before continuing.");
  }

  let config;
  try {
    config = getPublicRazorpayConfig(currency);
  } catch (reason) {
    if (reason instanceof RazorpayConfigurationError) {
      return error("The hosted payment page is not available yet. Please try again later.", 503);
    }
    throw reason;
  }
  if (!config.paymentPageUrl) {
    return error("The hosted payment page is not available yet. Please try again later.", 503);
  }

  const verificationResponse = verificationFailure(
    await consumeFormVerification(
      request,
      data.email,
      String(raw.captchaToken || "").slice(0, 2048),
      String(raw.emailVerificationToken || "").slice(0, 128),
      {
        allowTestToken: true,
        allowProxyHostnames: true,
        exposeRetryableCaptchaFailure: true,
        humanVerificationToken: String(raw.humanVerificationToken || "").slice(0, 2048),
      },
    ),
  );
  if (verificationResponse) return verificationResponse;

  return Response.json({
    success: true,
    paymentPageUrl: config.paymentPageUrl,
    amount: config.amount,
    currency: config.currency,
  }, { headers: { "Cache-Control": "no-store" } });
}
