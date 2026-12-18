import "server-only";

import { Resend } from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { MeetingBookingRow } from "@/lib/schedule-meeting-payment.server";
import {
  deliverMeetingConfirmationEmails,
  hasVerifiedMeetingPayment,
} from "@/lib/schedule-meeting-confirmation.workflow";

export async function sendMeetingConfirmationEmail(
  supabase: SupabaseClient,
  booking: MeetingBookingRow,
  paymentId: string,
) {
  if (!hasVerifiedMeetingPayment(booking, paymentId)) {
    console.warn("[schedule-meeting] Booking emails skipped: payment is not verified.");
    return;
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) {
    console.error("[schedule-meeting] Booking emails skipped: Resend is not configured.");
    for (const column of ["confirmation_email_status", "internal_notification_status"] as const) {
      const { error } = await supabase.from("cms_meeting_bookings")
        .update({ [column]: "skipped" })
        .eq("id", booking.id)
        .in(column, ["pending", "failed"]);
      if (error) console.error("[schedule-meeting] Could not record skipped booking email.", {
        delivery: column,
        code: error.code || "unknown",
      });
    }
    return;
  }

  const resend = new Resend(apiKey);
  await deliverMeetingConfirmationEmails(supabase, booking, paymentId, {
    from,
    sendEmail: async (message) => {
      const { idempotencyKey, ...email } = message;
      const result = await resend.emails.send(email, { idempotencyKey });
      if (result.error) throw new Error(result.error.message);
    },
  });
}
