import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeetingBookingRow } from "./schedule-meeting-payment.server";
import {
  type MeetingEmailDetails,
  companyMeetingEmailTemplate,
  visitorMeetingEmailTemplate,
} from "./schedule-meeting-email.templates.ts";

type DeliveryStatusColumn = "confirmation_email_status" | "internal_notification_status";
type DeliveryTimestampColumn = "confirmation_email_sent_at" | "internal_notification_sent_at";

export type MeetingEmailMessage = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  idempotencyKey: string;
};

export type MeetingEmailSender = (message: MeetingEmailMessage) => Promise<void>;

export function hasVerifiedMeetingPayment(booking: MeetingBookingRow, paymentId: string) {
  return booking.booking_status === "confirmed" &&
    booking.payment_status === "paid" &&
    Boolean(booking.razorpay_payment_id) &&
    booking.razorpay_payment_id === paymentId;
}

async function sendBookingEmail(
  supabase: SupabaseClient,
  booking: MeetingBookingRow,
  sendEmail: MeetingEmailSender,
  from: string,
  delivery: {
    statusColumn: DeliveryStatusColumn;
    timestampColumn: DeliveryTimestampColumn;
    recipient: string | string[];
    subject: string;
    text: string;
    html: string;
    replyTo?: string;
  },
) {
  const { data: claim, error: claimError } = await supabase.from("cms_meeting_bookings")
    .update({ [delivery.statusColumn]: "sending" })
    .eq("id", booking.id)
    .in(delivery.statusColumn, ["pending", "failed"])
    .select("id")
    .maybeSingle();
  if (claimError) {
    console.error("[schedule-meeting] Could not claim booking email delivery.", {
      delivery: delivery.statusColumn,
      code: claimError.code || "unknown",
    });
    return;
  }
  if (!claim) return;

  try {
    await sendEmail({
      from,
      to: Array.isArray(delivery.recipient) ? delivery.recipient : [delivery.recipient],
      subject: delivery.subject,
      text: delivery.text,
      html: delivery.html,
      ...(delivery.replyTo ? { replyTo: delivery.replyTo } : {}),
      idempotencyKey: `meeting-booking-${booking.id}-${delivery.statusColumn}`,
    });
    const { error } = await supabase.from("cms_meeting_bookings")
      .update({
        [delivery.statusColumn]: "sent",
        [delivery.timestampColumn]: new Date().toISOString(),
      })
      .eq("id", booking.id)
      .eq(delivery.statusColumn, "sending");
    if (error) console.error("[schedule-meeting] Could not record booking email delivery.", { code: error.code || "unknown" });
  } catch (error) {
    console.error("[schedule-meeting] Booking email delivery failed.", {
      delivery: delivery.statusColumn,
      error: error instanceof Error ? error.name : "UnknownError",
    });
    const { error: updateError } = await supabase.from("cms_meeting_bookings")
      .update({ [delivery.statusColumn]: "failed" })
      .eq("id", booking.id)
      .eq(delivery.statusColumn, "sending");
    if (updateError) console.error("[schedule-meeting] Could not record booking email failure.", { code: updateError.code || "unknown" });
  }
}

export async function deliverMeetingConfirmationEmails(
  supabase: SupabaseClient,
  booking: MeetingBookingRow,
  paymentId: string,
  delivery: { from: string; sendEmail: MeetingEmailSender },
) {
  if (!hasVerifiedMeetingPayment(booking, paymentId)) {
    console.warn("[schedule-meeting] Booking emails skipped: payment is not verified.");
    return;
  }

  const amountFormat = new Intl.NumberFormat("en-IN", { style: "currency", currency: booking.currency });
  const fractionDigits = amountFormat.resolvedOptions().maximumFractionDigits ?? 2;
  const amount = amountFormat.format(booking.amount / (10 ** fractionDigits));
  const details: MeetingEmailDetails = {
    customerName: booking.name,
    customerEmail: booking.email,
    phone: booking.phone,
    companyName: booking.organisation,
    category: booking.required_category,
    service: booking.service,
    teamSize: booking.team,
    annualTurnover: booking.turnover,
    meetingDate: booking.preferred_date,
    meetingTime: booking.preferred_time,
    meetingMode: booking.meeting_mode,
    timezone: booking.timezone,
    fee: amount,
    currency: booking.currency,
    bookingReference: booking.booking_reference,
    bookingStatus: "Confirmed (payment verified)",
    dayOfWeek: new Intl.DateTimeFormat("en-IN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${booking.preferred_date}T12:00:00Z`)),
    additionalRequirements: (booking as MeetingBookingRow & { additional_requirements?: string }).additional_requirements,
  };
  const textDetails = [
    `Booking reference: ${booking.booking_reference}`,
    "Booking status: Confirmed (payment verified)",
    `Full name: ${booking.name}`,
    `Mobile number: ${booking.phone}`,
    `Email address: ${booking.email}`,
    `Company name: ${booking.organisation}`,
    `Required category: ${booking.required_category}`,
    `Selected service: ${booking.service}`,
    `Number of team members: ${booking.team}`,
    `Annual turnover: ${booking.turnover}`,
    `Scheduled meeting date: ${booking.preferred_date}`,
    `Day of the week: ${new Intl.DateTimeFormat("en-IN", { weekday: "long", timeZone: "UTC" }).format(new Date(`${booking.preferred_date}T12:00:00Z`))}`,
    `Scheduled meeting time: ${booking.preferred_time}`,
    `Time zone: ${booking.timezone}`,
    `Meeting mode: ${booking.meeting_mode}`,
    `Consultation fee: ${amount} (${booking.currency})`,
  ];
  const companyContact = [
    "",
    "Astronis Global",
    "advisory@astronisglobal.com",
    "+91 9311664455",
    "https://www.astronisglobal.com/",
  ];

  await sendBookingEmail(supabase, booking, delivery.sendEmail, delivery.from, {
    statusColumn: "internal_notification_status",
    timestampColumn: "internal_notification_sent_at",
    recipient: ["astronisglobal@gmail.com", "advisory@astronisglobal.com"],
    subject: `New Schedule Meeting Request Received – Astronis Global`,
    text: ["A consultation booking has been confirmed after payment verification.", "", ...textDetails, ...companyContact].join("\n"),
    html: companyMeetingEmailTemplate(details),
    replyTo: booking.email,
  });
  await sendBookingEmail(supabase, booking, delivery.sendEmail, delivery.from, {
    statusColumn: "confirmation_email_status",
    timestampColumn: "confirmation_email_sent_at",
    recipient: booking.email,
    subject: `Schedule Meeting Request – Astronis Global`,
    text: [
      `Hello ${booking.name},`,
      "",
      "Your consultation booking is confirmed. Your payment has been verified.",
      ...textDetails,
      "",
      "Our team will contact you if the preferred meeting time needs adjustment.",
      ...companyContact,
    ].join("\n"),
    html: visitorMeetingEmailTemplate(details),
  });
}
