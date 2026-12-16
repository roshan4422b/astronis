import { isTurnstileTestMode } from "@/lib/form-verification.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    { testMode: isTurnstileTestMode() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
