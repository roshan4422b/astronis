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
    return Response.json({
      ...config,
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
