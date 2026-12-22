export type MeetingEmailDetails = {
  customerName: string;
  customerEmail: string;
  phone: string;
  companyName: string;
  category: string;
  service: string;
  teamSize: string;
  annualTurnover: string;
  meetingDate: string;
  meetingTime: string;
  meetingMode: string;
  timezone: string;
  fee: string;
  currency: string;
  bookingReference: string;
  bookingStatus: string;
  additionalRequirements?: string;
  dayOfWeek?: string;
};

function displayValue(value: string | undefined) {
  return value?.trim() || "Not provided";
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function emailLayout(title: string, intro: string, content: string) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f2f5f9;font-family:Arial,Helvetica,sans-serif;color:#14243b">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f5f9">
      <tr><td align="center" style="padding:28px 12px">
        <table role="presentation" width="640" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;background:#ffffff;border:1px solid #dce3ed;border-radius:10px;overflow:hidden">
          <tr><td style="padding:24px 28px;background:#102a4c;color:#ffffff">
            <div style="font-size:13px;font-weight:bold;letter-spacing:1.2px;text-transform:uppercase">Astronis Global</div>
            <h1 style="margin:12px 0 0;font-size:23px;line-height:1.3;color:#ffffff">${escapeHtml(title)}</h1>
          </td></tr>
          <tr><td style="padding:26px 28px 10px;font-size:15px;line-height:1.6">${intro}</td></tr>
          <tr><td style="padding:8px 20px 24px">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:14px;line-height:1.5">${content}</table>
          </td></tr>
          <tr><td style="padding:18px 28px;background:#edf2f8;color:#40516a;font-size:12px;line-height:1.7">
            <strong style="color:#102a4c">Astronis Global</strong><br>
            <a href="mailto:advisory@astronisglobal.com" style="color:#174f87;text-decoration:underline">advisory@astronisglobal.com</a>
            &nbsp;|&nbsp; +91 9311664455<br>
            <a href="https://www.astronisglobal.com/" style="color:#174f87;text-decoration:underline">www.astronisglobal.com</a>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function meetingEmailFieldRows(details: MeetingEmailDetails): Array<[string, string]> {
  return [
    ["Booking reference", displayValue(details.bookingReference)],
    ["Booking status", displayValue(details.bookingStatus)],
    ["Full name", displayValue(details.customerName)],
    ["Email address", displayValue(details.customerEmail)],
    ["Mobile number", displayValue(details.phone)],
    ["Company name", displayValue(details.companyName)],
    ["Required category", displayValue(details.category)],
    ["Selected service", displayValue(details.service)],
    ["Number of team members", displayValue(details.teamSize)],
    ["Annual turnover", displayValue(details.annualTurnover)],
    ["Scheduled meeting date", displayValue(details.meetingDate)],
    ["Day of the week", displayValue(details.dayOfWeek)],
    ["Scheduled meeting time", displayValue(details.meetingTime)],
    ["Time zone", displayValue(details.timezone)],
    ["Meeting mode", displayValue(details.meetingMode)],
    ["Additional meeting requirements", displayValue(details.additionalRequirements)],
    ["Consultation fee", displayValue(details.fee)],
    ["Selected currency", displayValue(details.currency)],
  ];
}

function detailsRows(details: MeetingEmailDetails) {
  return meetingEmailFieldRows(details).map(([label, value], index) => {
    const background = index % 2 === 0 ? "#f5f8fc" : "#ffffff";
    const formattedValue = escapeHtml(value).replace(/\n/g, "<br>");
    return `<tr><th scope="row" align="left" style="width:42%;padding:10px 12px;background:${background};border-bottom:1px solid #e3e9f1;color:#34465e;font-weight:bold">${escapeHtml(label)}</th><td style="padding:10px 12px;background:${background};border-bottom:1px solid #e3e9f1;color:#14243b;overflow-wrap:anywhere">${formattedValue}</td></tr>`;
  }).join("");
}

export function companyMeetingEmailTemplate(details: MeetingEmailDetails) {
  const pending = !/confirmed/i.test(details.bookingStatus);
  return emailLayout(
    pending ? "New Schedule Meeting Request" : "New Meeting Booking Notification",
    `<p style="margin:0">${pending ? "A new schedule meeting request has been received. Appointment status is pending confirmation." : "A consultation booking has been confirmed after payment verification."} Booking details are below.</p>`,
    detailsRows(details),
  );
}

export function visitorMeetingEmailTemplate(details: MeetingEmailDetails) {
  const pending = !/confirmed/i.test(details.bookingStatus);
  return emailLayout(
    pending ? "Schedule Meeting Request Received" : "Meeting Booking Confirmation",
    `<p style="margin:0 0 12px">Hello ${escapeHtml(details.customerName)},</p><p style="margin:0">${pending ? "Thank you for your meeting request. Our team will confirm availability separately; no appointment is confirmed yet." : "Your consultation booking is confirmed. We have verified your payment and recorded your preferred meeting details below."}</p>`,
    detailsRows(details),
  );
}
