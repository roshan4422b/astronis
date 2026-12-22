export type ProfessionalApplicationEmailDetails = {
  applicantName: string;
  applicantEmail: string;
  phone: string;
  applicationReference: string;
  category: string;
  hierarchy: string;
  position: string;
  preferredLocation: string;
  experience: string;
  engagement: string;
  submittedAt: string;
};

export type ProfessionalApplicationEmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
};

function plainText(value: string) {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

function escapeHtml(value: string) {
  return plainText(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function detailsRows(details: ProfessionalApplicationEmailDetails, owner: boolean) {
  const rows: Array<[string, string]> = [
    ["Application reference", details.applicationReference],
    ["Professional category", details.category],
    ["Hierarchy", details.hierarchy],
    ["Applied position", details.position],
    ["Preferred location", details.preferredLocation],
    ["Professional experience", details.experience],
    ["Engagement type", details.engagement],
    ...(owner ? [
      ["Applicant name", details.applicantName],
      ["Applicant email", details.applicantEmail],
      ["Phone number", details.phone],
      ["Submitted at (UTC)", details.submittedAt],
    ] as Array<[string, string]> : []),
  ];
  return rows.map(([label, value], index) => {
    const background = index % 2 === 0 ? "#f5f8fc" : "#ffffff";
    return `<tr><th scope="row" align="left" style="width:40%;padding:10px 12px;background:${background};border-bottom:1px solid #e3e9f1;color:#34465e;font-weight:bold">${escapeHtml(label)}</th><td style="padding:10px 12px;background:${background};border-bottom:1px solid #e3e9f1;color:#14243b;overflow-wrap:anywhere">${escapeHtml(value)}</td></tr>`;
  }).join("");
}

function emailLayout(title: string, intro: string, rows: string) {
  return `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
  <body style="margin:0;padding:0;background:#f2f5f9;font-family:Arial,Helvetica,sans-serif;color:#14243b">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f5f9">
      <tr><td align="center" style="padding:28px 12px">
        <table role="presentation" width="640" cellspacing="0" cellpadding="0" style="width:100%;max-width:640px;background:#ffffff;border:1px solid #dce3ed;border-radius:10px;overflow:hidden">
          <tr><td style="padding:24px 28px;background:#102a4c;color:#ffffff"><div style="font-size:13px;font-weight:bold;letter-spacing:1.2px;text-transform:uppercase">Astronis Global</div><h1 style="margin:12px 0 0;font-size:23px;line-height:1.3;color:#ffffff">${escapeHtml(title)}</h1></td></tr>
          <tr><td style="padding:26px 28px 10px;font-size:15px;line-height:1.6">${intro}</td></tr>
          <tr><td style="padding:8px 20px 24px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:14px;line-height:1.5">${rows}</table></td></tr>
          <tr><td style="padding:18px 28px;background:#edf2f8;color:#40516a;font-size:12px;line-height:1.7"><strong style="color:#102a4c">Astronis Global</strong><br><a href="mailto:advisory@astronisglobal.com" style="color:#174f87">advisory@astronisglobal.com</a> &nbsp;|&nbsp; +91 9311664455<br><a href="https://www.astronisglobal.com/" style="color:#174f87">www.astronisglobal.com</a></td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
}

export function professionalApplicationEmailMessages(
  details: ProfessionalApplicationEmailDetails,
): ProfessionalApplicationEmailMessage[] {
  const applicantSubject = "We received your professional application – Astronis Global";
  const ownerSubject = `New Professional Network Application – ${plainText(details.applicationReference)}`;
  const applicantIntro = `<p style="margin:0 0 12px">Dear ${escapeHtml(details.applicantName)},</p><p style="margin:0">Thank you for sharing your profile with Astronis Global. We have received your application and our team will review it. Your application reference and a summary of your submission are below. Submission does not constitute an offer, appointment, partnership or professional designation.</p>`;
  const ownerIntro = `<p style="margin:0">A new Professional Network application has been submitted and saved for review. Summary details are below. Please open the application in the admin dashboard using its reference.</p>`;
  const applicantRows = detailsRows(details, false);
  const ownerRows = detailsRows(details, true);
  const applicantText = [
    `Dear ${plainText(details.applicantName)},`,
    "",
    "Thank you for sharing your profile with Astronis Global. We have received your application and our team will review it.",
    "Submission does not constitute an offer, appointment, partnership or professional designation.",
    "",
    `Application reference: ${plainText(details.applicationReference)}`,
    `Professional category: ${plainText(details.category)}`,
    `Hierarchy: ${plainText(details.hierarchy)}`,
    `Applied position: ${plainText(details.position)}`,
    `Preferred location: ${plainText(details.preferredLocation)}`,
    `Professional experience: ${plainText(details.experience)}`,
    `Engagement type: ${plainText(details.engagement)}`,
    "",
    "Regards,",
    "Team Astronis Global",
    "advisory@astronisglobal.com",
  ].join("\n");
  const ownerText = [
    "A new Professional Network application has been submitted and saved for review.",
    "",
    `Application reference: ${plainText(details.applicationReference)}`,
    `Applicant name: ${plainText(details.applicantName)}`,
    `Applicant email: ${plainText(details.applicantEmail)}`,
    `Phone number: ${plainText(details.phone)}`,
    `Professional category: ${plainText(details.category)}`,
    `Hierarchy: ${plainText(details.hierarchy)}`,
    `Applied position: ${plainText(details.position)}`,
    `Preferred location: ${plainText(details.preferredLocation)}`,
    `Professional experience: ${plainText(details.experience)}`,
    `Engagement type: ${plainText(details.engagement)}`,
    `Submitted at (UTC): ${plainText(details.submittedAt)}`,
  ].join("\n");

  return [
    {
      to: details.applicantEmail,
      subject: applicantSubject,
      text: applicantText,
      html: emailLayout("Professional Application Received", applicantIntro, applicantRows),
    },
    ...["astronisglobal@gmail.com", "advisory@astronisglobal.com"].map((to) => ({
      to,
      subject: ownerSubject,
      text: ownerText,
      html: emailLayout("New Professional Application", ownerIntro, ownerRows),
      replyTo: details.applicantEmail,
    })),
  ];
}
