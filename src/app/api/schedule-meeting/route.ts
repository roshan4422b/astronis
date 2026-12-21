import { scheduleMeetingCategories } from "@/data/schedule-meeting-options";
import {
  consumeFormVerification,
  isHoneypotFilled,
  publicFormRateLimit,
  verificationFailure,
} from "@/lib/form-verification.server";
import { sendMailtrapTransactionalEmail } from "@/lib/form-verification.server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { readRequestText } from "@/lib/request-body.server";
import { getPublicRazorpayConfig, RazorpayConfigurationError } from "@/lib/razorpay.server";
import { parsePaymentCurrency } from "@/lib/razorpay-config";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { parseScheduleMeetingData } from "@/lib/schedule-meeting-payment.server";
import { companyMeetingEmailTemplate, visitorMeetingEmailTemplate } from "@/lib/schedule-meeting-email.templates";

export const runtime = "nodejs";

const error = (message: string, status = 400) => Response.json({ success: false, message }, { status });
const validIdempotencyKey = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function formatConsultationFee(amount: number, currency: string) {
  const formatter = new Intl.NumberFormat("en-IN", { style: "currency", currency });
  const fractionDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / (10 ** fractionDigits));
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return error("Request could not be processed.", 403);
  const rateLimitResponse = await publicFormRateLimit(request, "schedule-meeting");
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
  const idempotencyKey = String(raw.idempotencyKey || "").trim();
  const currency = parsePaymentCurrency(raw.currency ?? "INR");
  if (!data || !validIdempotencyKey(idempotencyKey) || !currency) return error("Please review the meeting details and try again.");
  if (raw.consent !== true || raw.enquiryAgreementAccepted !== "yes" ||
      raw.enquiryAgreementId !== "enquiry-communication-consultation-consent") {
    return error("Please accept the consultation consent before continuing.");
  }

  let paymentConfig;
  try {
    paymentConfig = getPublicRazorpayConfig(currency);
  } catch (reason) {
    if (reason instanceof RazorpayConfigurationError) {
      return error("The selected payment option is not available yet. Please try again later.", 503);
    }
    throw reason;
  }
  if (!paymentConfig.paymentPageUrl) {
    return error("The selected payment option is not available yet. Please try again later.", 503);
  }

  const supabase = createSupabaseServiceClient();
  if (!supabase) return error("Meeting storage is not configured. Please try again later.", 503);

  const existing = await supabase.from("cms_enquiries")
    .select("data")
    .eq("form_type", "Schedule Meeting")
    .contains("data", { idempotencyKey })
    .maybeSingle();
  if (existing.error) {
    console.error("[schedule-meeting] Duplicate lookup failed.", { code: existing.error.code || "unknown" });
    return error("We couldn't save your meeting request. Please try again.", 503);
  }
  if (existing.data) {
    const storedData = existing.data.data;
    const matchesSubmission = storedData && typeof storedData === "object" &&
      "name" in storedData && storedData.name === data.name &&
      "email" in storedData && storedData.email === data.email &&
      "phone" in storedData && storedData.phone === data.phone &&
      "organisation" in storedData && storedData.organisation === data.organisation &&
      "requiredCategory" in storedData && storedData.requiredCategory === data.category &&
      "service" in storedData && storedData.service === data.service &&
      "team" in storedData && storedData.team === data.team &&
      "turnover" in storedData && storedData.turnover === data.turnover &&
      "preferredDate" in storedData && storedData.preferredDate === data.date &&
      "preferredTime" in storedData && storedData.preferredTime === data.time &&
      "timezone" in storedData && storedData.timezone === data.timezone &&
      "meetingMode" in storedData && storedData.meetingMode === data.mode &&
      "additionalRequirements" in storedData &&
      storedData.additionalRequirements === data.additionalRequirements &&
      ("currency" in storedData ? storedData.currency === currency : currency === "INR");
    if (!matchesSubmission) return error("This booking reference is already associated with different details.", 409);
    const meetingReference = storedData && typeof storedData === "object" &&
        "meetingReference" in storedData && typeof storedData.meetingReference === "string"
      ? storedData.meetingReference
      : "";
    return Response.json({
      success: true,
      duplicate: true,
      meetingReference,
      paymentPageUrl: paymentConfig.paymentPageUrl,
      message: "Your meeting request has already been received.",
    });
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

  const meetingReference = `AGM-${crypto.randomUUID().replace(/-/g, "").slice(0, 24).toUpperCase()}`;
  const dayOfWeek = new Intl.DateTimeFormat("en-IN", { weekday: "long", timeZone: "UTC" })
    .format(new Date(`${data.date}T12:00:00Z`));
  const submitted = {
    idempotencyKey,
    meetingReference,
    name: data.name,
    email: data.email,
    phone: data.phone,
    organisation: data.organisation,
    requiredCategory: data.category,
    service: data.service,
    team: data.team,
    turnover: data.turnover,
    preferredDate: data.date,
    dayOfWeek,
    preferredTime: data.time,
    timezone: data.timezone,
    meetingMode: data.mode,
    additionalRequirements: data.additionalRequirements,
    currency,
    consultationAmount: paymentConfig.amount,
    consultationFee: formatConsultationFee(paymentConfig.amount, currency),
    appointmentStatus: "Request received - appointment pending confirmation",
  };

  const { error: saveError } = await supabase.from("cms_enquiries").insert({
    id: crypto.randomUUID(),
    name: data.name,
    email: data.email,
    company: data.organisation,
    subject: "Schedule Meeting Request",
    message: data.additionalRequirements || "Schedule meeting request",
    form_type: "Schedule Meeting",
    status: "New",
    internal_notes: "",
    data: submitted,
  });
  if (saveError) {
    if (saveError.code === "23505") return Response.json({ success: true, duplicate: true, message: "Your meeting request has already been received." });
    console.error("[schedule-meeting] Enquiry persistence failed.", { code: saveError.code || "unknown" });
    return error("We couldn't save your meeting request. Please try again.", 503);
  }

  const details = {
    customerName: data.name,
    customerEmail: data.email,
    phone: data.phone,
    companyName: data.organisation,
    category: data.category,
    service: data.service,
    teamSize: data.team,
    annualTurnover: data.turnover,
    meetingDate: data.date,
    meetingTime: data.time,
    meetingMode: data.mode,
    timezone: data.timezone,
    fee: "To be confirmed",
    currency,
    bookingReference: meetingReference,
    bookingStatus: "Request received - appointment pending confirmation",
    additionalRequirements: data.additionalRequirements,
    dayOfWeek,
  };
  const textDetails = [
    `Meeting reference: ${meetingReference}`,
    "Appointment status: Request received - appointment pending confirmation",
    `Full name: ${data.name}`,
    `Mobile number: ${data.phone}`,
    `Email address: ${data.email}`,
    `Organisation: ${data.organisation}`,
    `Required category: ${data.category}`,
    `Selected service: ${data.service}`,
    `Selected team: ${data.team}`,
    `Company turnover: ${data.turnover}`,
    `Preferred date: ${data.date}`,
    `Day of the week: ${dayOfWeek}`,
    `Preferred time: ${data.time}`,
    `Timezone: ${data.timezone}`,
    `Meeting mode: ${data.mode}`,
    `Additional information: ${data.additionalRequirements || "Not provided"}`,
  ];
  try {
    await sendMailtrapTransactionalEmail(data.email, "Schedule Meeting Request – Astronis Global",
      [`Hello ${data.name},`, "", "Thank you for contacting Astronis Global. We have received your meeting request. Our team will confirm availability separately.", "", ...textDetails].join("\n"),
      [], visitorMeetingEmailTemplate(details));
  } catch (emailError) {
    console.error("[schedule-meeting] User email delivery failed.", { error: emailError instanceof Error ? emailError.name : "UnknownError" });
  }
  try {
    for (const recipient of ["astronisglobal@gmail.com", "advisory@astronisglobal.com"]) {
      await sendMailtrapTransactionalEmail(recipient, "New Schedule Meeting Request Received – Astronis Global",
        ["A new Schedule Meeting request has been received.", "", ...textDetails].join("\n"),
        [], companyMeetingEmailTemplate(details), data.email);
    }
  } catch (emailError) {
    console.error("[schedule-meeting] Owner email delivery failed.", { error: emailError instanceof Error ? emailError.name : "UnknownError" });
  }

  return Response.json({
    success: true,
    duplicate: false,
    meetingReference,
    paymentPageUrl: paymentConfig.paymentPageUrl,
    amount: paymentConfig.amount,
    currency,
    message: "Thank you! Your meeting request has been received. Our team will contact you to confirm availability.",
  });
}
