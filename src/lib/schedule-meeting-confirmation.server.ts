import "server-only";

import { sendMailtrapTransactionalEmail } from "@/lib/form-verification.server";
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

  if (!process.env.MAILTRAP_API_KEY?.trim() || !process.env.MAILTRAP_FROM_EMAIL?.trim()) {
    console.error("[schedule-meeting] Booking emails skipped: Mailtrap is not configured.");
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

  const from = process.env.MAILTRAP_FROM_EMAIL.trim();
  await deliverMeetingConfirmationEmails(supabase, booking, paymentId, {
    from,
    sendEmail: async (message) => {
      const { idempotencyKey: _idempotencyKey, ...email } = message;
      for (const recipient of email.to) {
        await sendMailtrapTransactionalEmail(
          recipient,
          email.subject,
          email.text,
          [],
          email.html,
          email.replyTo,
        );
      }
    },
  });
}
