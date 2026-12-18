import assert from "node:assert/strict";
import test from "node:test";
import {
  companyMeetingEmailTemplate,
  visitorMeetingEmailTemplate,
} from "../src/lib/schedule-meeting-email.templates.ts";

const details = {
  customerName: "Test Customer",
  customerEmail: "customer@example.com",
  phone: "+91 9999999999",
  category: "Corporate & Commercial",
  service: "Private Limited Company Incorporation",
  meetingDate: "2026-12-18",
  meetingTime: "10:00 AM",
  meetingMode: "Video Meeting",
  timezone: "Asia/Kolkata",
  fee: "₹500",
  bookingReference: "AGM-MOCK",
  paymentStatus: "Mock - not verified",
};

test("company and visitor meeting email templates render required data", () => {
  for (const html of [companyMeetingEmailTemplate(details), visitorMeetingEmailTemplate(details)]) {
    assert.match(html, /Test Customer/);
    assert.match(html, /customer@example\.com/);
    assert.match(html, /Corporate &amp; Commercial/);
    assert.match(html, /AGM-MOCK/);
  }
});
