import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import {
  companyMeetingEmailTemplate,
  visitorMeetingEmailTemplate,
} from "../src/lib/schedule-meeting-email.templates.ts";
import { deliverMeetingConfirmationEmails } from "../src/lib/schedule-meeting-confirmation.workflow.ts";

const details = {
  customerName: "Test Customer",
  customerEmail: "customer@example.com",
  phone: "+91 9999999999",
  companyName: "Test Company",
  category: "Corporate & Commercial",
  service: "Private Limited Company Incorporation",
  teamSize: "11–50",
  annualTurnover: "₹1 crore–₹10 crore",
  meetingDate: "2026-12-18",
  meetingTime: "10:00 AM",
  meetingMode: "Video Meeting",
  timezone: "Asia/Kolkata",
  fee: "₹500",
  currency: "INR",
  bookingReference: "AGM-MOCK",
  bookingStatus: "Confirmed (payment verified)",
  additionalRequirements: "Needs an accessible meeting room",
};

const booking = {
  id: "mock-booking-id",
  booking_reference: details.bookingReference,
  idempotency_key: "mock-idempotency-key",
  name: details.customerName,
  email: details.customerEmail,
  phone: details.phone,
  organisation: details.companyName,
  required_category: details.category,
  service: details.service,
  team: details.teamSize,
  turnover: details.annualTurnover,
  preferred_date: details.meetingDate,
  preferred_time: details.meetingTime,
  meeting_mode: details.meetingMode,
  timezone: details.timezone,
  booking_status: "confirmed",
  payment_status: "paid",
  amount: 50000,
  currency: details.currency,
  razorpay_order_id: "order_mock",
  razorpay_payment_id: "pay_mock_verified",
};

function createMockSupabase(record) {
  return {
    from(table) {
      assert.equal(table, "cms_meeting_bookings");
      const changes = {};
      let bookingId = "";
      let statusColumn = "";
      let statusValue;
      let allowedStatuses;
      const matches = () => record.id === bookingId &&
        (!statusColumn || statusValue === undefined || record[statusColumn] === statusValue) &&
        (!allowedStatuses || allowedStatuses.includes(record[statusColumn]));
      const query = {
        update(values) {
          Object.assign(changes, values);
          return query;
        },
        eq(column, value) {
          if (column === "id") bookingId = value;
          else {
            statusColumn = column;
            statusValue = value;
          }
          return query;
        },
        in(column, values) {
          statusColumn = column;
          allowedStatuses = values;
          return query;
        },
        select() {
          return query;
        },
        async maybeSingle() {
          if (!matches()) return { data: null, error: null };
          Object.assign(record, changes);
          return { data: { id: record.id }, error: null };
        },
        then(resolve, reject) {
          if (matches()) Object.assign(record, changes);
          return Promise.resolve({ error: null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

test("renders complete, responsive branded booking templates with escaped form values", () => {
  const companyHtml = companyMeetingEmailTemplate({
    ...details,
    customerName: "<Test Customer>",
  });
  const visitorHtml = visitorMeetingEmailTemplate(details);

  for (const html of [companyHtml, visitorHtml]) {
    for (const value of [
      "AGM-MOCK",
      "Confirmed (payment verified)",
      "customer@example.com",
      "+91 9999999999",
      "Test Company",
      "Corporate &amp; Commercial",
      "Private Limited Company Incorporation",
      "11–50",
      "₹1 crore–₹10 crore",
      "2026-12-18",
      "10:00 AM",
      "Asia/Kolkata",
      "Video Meeting",
      "₹500 (INR)",
      "Needs an accessible meeting room",
      "advisory@astronisglobal.com",
      "+91 9311664455",
      "https://www.astronisglobal.com/",
    ]) assert.ok(html.includes(value), `Expected template to include ${value}`);
    assert.match(html, /name="viewport"/);
    assert.match(html, /background:#102a4c/);
    assert.doesNotMatch(html, /<Test Customer>/);
  }
  assert.match(companyHtml, /New Meeting Booking Notification/);
  assert.match(visitorHtml, /Meeting Booking Confirmation/);
  assert.match(companyHtml, /&lt;Test Customer&gt;/);
});

test("Proceed to Payment saves the selected currency before opening its server-provided Razorpay link", async () => {
  const [modal, scheduleRoute] = await Promise.all([
    readFile(new URL("../src/app/_components/schedule-meeting-modal.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/app/api/schedule-meeting/route.ts", import.meta.url), "utf8"),
  ]);
  assert.match(modal, /fetchWithCaptchaRetry\(dialog\.current!, "\/api\/schedule-meeting"/);
  assert.match(modal, /result\.success !== true/);
  assert.match(modal, /currency,/);
  assert.match(modal, /window\.location\.assign\(paymentPageUrl\)/);
  assert.doesNotMatch(modal, /https:\/\/rzp\.io/);
  assert.match(scheduleRoute, /getPublicRazorpayConfig\(currency\)/);
  assert.match(scheduleRoute, /paymentPageUrl: paymentConfig\.paymentPageUrl/);
});

test("sends both notifications once for a verified booking and excludes payment identifiers", async () => {
  const record = { ...booking, confirmation_email_status: "pending", internal_notification_status: "pending" };
  const supabase = createMockSupabase(record);
  const sent = [];
  const sendEmail = async (message) => { sent.push(message); };
  const dependencies = { from: "Astronis Global <test@astronisglobal.com>", sendEmail };

  await deliverMeetingConfirmationEmails(supabase, record, record.razorpay_payment_id, dependencies);
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0].to, ["astronisglobal@gmail.com", "advisory@astronisglobal.com"]);
  assert.deepEqual(sent[1].to, [record.email]);
  assert.equal(sent[0].subject, "New Schedule Meeting Request Received – Astronis Global");
  assert.equal(sent[1].subject, "Schedule Meeting Request – Astronis Global");
  for (const message of sent) {
    assert.match(message.html, /Confirmed \(payment verified\)/);
    assert.match(message.text, /Consultation fee: ₹500\.00 \(INR\)/);
    assert.match(message.text, /https:\/\/www\.astronisglobal\.com\//);
    assert.doesNotMatch(message.text + message.html, /pay_mock_verified|captchaToken|\bOTP\b/i);
  }
  assert.notEqual(sent[0].idempotencyKey, sent[1].idempotencyKey);
  assert.equal(record.internal_notification_status, "sent");
  assert.equal(record.confirmation_email_status, "sent");

  await deliverMeetingConfirmationEmails(supabase, record, record.razorpay_payment_id, dependencies);
  assert.equal(sent.length, 2, "already-sent notifications must not be duplicated");

  const internalIdempotencyKey = sent[0].idempotencyKey;
  record.internal_notification_status = "failed";
  await deliverMeetingConfirmationEmails(supabase, record, record.razorpay_payment_id, dependencies);
  assert.equal(sent.length, 3, "a retry must not resend the already-sent visitor confirmation");
  assert.equal(sent[2].idempotencyKey, internalIdempotencyKey, "provider idempotency keys remain stable across retries");
});

test("never sends notifications for pending, failed, cancelled, or unmatched payments", async () => {
  const sent = [];
  const dependencies = {
    from: "Astronis Global <test@astronisglobal.com>",
    sendEmail: async (message) => { sent.push(message); },
  };
  const unverifiedBookings = [
    { ...booking, booking_status: "pending_payment", payment_status: "pending" },
    { ...booking, booking_status: "pending_payment", payment_status: "failed" },
    { ...booking, booking_status: "cancelled", payment_status: "failed" },
    { ...booking, razorpay_payment_id: null },
  ];

  for (const record of unverifiedBookings) {
    await deliverMeetingConfirmationEmails(
      createMockSupabase(record),
      record,
      booking.razorpay_payment_id,
      dependencies,
    );
  }
  assert.equal(sent.length, 0);
});
