type MeetingEmailDetails = {
  customerName: string;
  customerEmail: string;
  phone: string;
  category: string;
  service: string;
  meetingDate: string;
  meetingTime: string;
  meetingMode: string;
  timezone: string;
  fee: string;
  bookingReference: string;
  paymentStatus?: string;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function emailLayout(title: string, content: string) {
  return `<!doctype html><html><body style="margin:0;background:#f4f7f6;font-family:Arial,sans-serif;color:#17332d"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="620" cellspacing="0" cellpadding="0" style="max-width:620px;width:100%;background:#fff;border-radius:12px;overflow:hidden;border:1px solid #dbe5e2"><tr><td style="background:#123c34;padding:24px;color:#fff"><strong>Astronis Global</strong><div style="margin-top:6px;font-size:22px">${escapeHtml(title)}</div></td></tr><tr><td style="padding:28px">${content}</td></tr><tr><td style="padding:18px 28px;background:#eef4f2;font-size:12px;color:#52655f">Astronis Global · advisory@astronisglobal.com</td></tr></table></td></tr></table></body></html>`;
}

function rows(details: MeetingEmailDetails) {
  const values: Array<[string, string]> = [
    ["Customer name", details.customerName],
    ["Customer email", details.customerEmail],
    ["Phone number", details.phone],
    ["Required category", details.category],
    ["Service", details.service],
    ["Meeting", `${details.meetingDate} at ${details.meetingTime} (${details.timezone}) · ${details.meetingMode}`],
    ["Consultation fee", details.fee],
    ["Booking reference", details.bookingReference],
  ];
  if (details.paymentStatus) values.push(["Verified payment status", details.paymentStatus]);
  return values.map(([label, value]) =>
    `<tr><td style="padding:8px 12px;border-bottom:1px solid #edf1f0;width:42%;font-weight:bold">${escapeHtml(label)}</td><td style="padding:8px 12px;border-bottom:1px solid #edf1f0">${escapeHtml(value)}</td></tr>`,
  ).join("");
}

export function companyMeetingEmailTemplate(details: MeetingEmailDetails) {
  return emailLayout("New meeting enquiry", `<p>A meeting booking or enquiry has been received.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows(details)}</table>`);
}

export function visitorMeetingEmailTemplate(details: MeetingEmailDetails) {
  return emailLayout("Meeting enquiry received", `<p>Hello ${escapeHtml(details.customerName)},</p><p>Thank you for contacting Astronis Global. Our team has received your meeting details.</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${rows(details)}</table><p style="margin-top:24px">We will contact you to confirm the final schedule.</p>`);
}
