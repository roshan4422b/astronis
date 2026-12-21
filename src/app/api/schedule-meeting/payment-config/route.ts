import {
  getPublicRazorpayConfig,
  getRazorpayConfigReadinessDiagnostics,
  RazorpayConfigurationError,
} from "@/lib/razorpay.server";
import { isTurnstileTestMode } from "@/lib/form-verification.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const config = getPublicRazorpayConfig();
    if (!config.configured) {
      console.warn("[schedule-meeting] Razorpay readiness checks failed", getRazorpayConfigReadinessDiagnostics());
    }
    const inr = getPublicRazorpayConfig("INR");
    const usd = getPublicRazorpayConfig("USD");
    return Response.json({
      ...config,
      paymentOptions: {
        INR: { amount: inr.amount, currency: inr.currency, configured: Boolean(inr.paymentPageUrl) },
        USD: { amount: usd.amount, currency: usd.currency, configured: Boolean(usd.paymentPageUrl) },
      },
      captchaTestMode: isTurnstileTestMode(),
    }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof RazorpayConfigurationError) {
      return Response.json({ configured: false, message: "Payment pricing is not configured." }, { status: 503 });
    }
    throw error;
  }
}
