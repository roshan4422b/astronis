import {
  consumeFormVerification,
  isHoneypotFilled,
  publicFormRateLimit,
  verificationFailure,
} from "@/lib/form-verification.server";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return Response.json({ message: "This request is not permitted." }, { status: 403 });
  }
  const rateLimitResponse = await publicFormRateLimit(request, "technology-insights-subscribe");
  if (rateLimitResponse) return rateLimitResponse;
  if (Number(request.headers.get("content-length") || 0) > 5000) {
    return Response.json({ message: "Your request is too long." }, { status: 413 });
  }

  let data: FormData;
  try {
    data = await request.formData();
  } catch {
    return Response.json({ message: "Please check your details and try again." }, { status: 400 });
  }
  if (isHoneypotFilled(data.get("website"))) {
    return Response.json({ success: true, message: "Your subscription request has been received." });
  }

  const name = String(data.get("name") || "").trim();
  const email = String(data.get("email") || "").trim();
  const interest = String(data.get("interest") || "").trim();
  const consent = String(data.get("consent") || "");
  const allowedInterests = [
    "AI & Automation",
    "RegTech & Compliance",
    "LegalTech",
    "Cloud & Digital Infrastructure",
    "Cybersecurity & Data Protection",
    "Data & Information Governance",
    "Digital Transformation",
    "Emerging Technologies",
  ];

  if (
    !name ||
    name.length > 120 ||
    email.length > 180 ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    (interest && !allowedInterests.includes(interest)) ||
    consent !== "yes"
  ) {
    return Response.json({ message: "Please check your details and confirm your subscription." }, { status: 400 });
  }

  const verificationResponse = verificationFailure(
    await consumeFormVerification(
      request,
      email,
      String(data.get("captchaToken") || ""),
      String(data.get("emailVerificationToken") || ""),
      {
        allowProxyHostnames: true,
        exposeRetryableCaptchaFailure: true,
        humanVerificationToken: String(data.get("humanVerificationToken") || ""),
      },
    ),
  );
  if (verificationResponse) return verificationResponse;

  const webhook = process.env.ENQUIRY_WEBHOOK_URL;
  if (!webhook) {
    return Response.json({
      message: "Online update requests are not available yet. Please email advisory@astronisglobal.com. Your request has not been sent.",
    }, { status: 503 });
  }

  try {
    const url = new URL(webhook);
    if (url.protocol !== "https:") throw new Error("HTTPS required");
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.ENQUIRY_WEBHOOK_TOKEN ? { Authorization: `Bearer ${process.env.ENQUIRY_WEBHOOK_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        type: "technology-insights-subscribe",
        name,
        email,
        interest,
        consent,
        submittedAt: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("Delivery failed");
    return Response.json({ message: "Thank you. Your subscription request has been received." });
  } catch {
    return Response.json({ message: "We could not send your request. Please try again or email our team." }, { status: 502 });
  }
}
