import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { persistProfessionalApplication, professionalApplicationBucket } from "../src/lib/professional-applications.server.ts";
import { professionalApplicationEmailMessages } from "../src/lib/professional-application-email.templates.ts";

function createSupabaseMock({ failUploadPath = "", insertError = null } = {}) {
  const uploads = [];
  const removals = [];
  const inserts = [];
  return {
    uploads,
    removals,
    inserts,
    client: {
      storage: {
        from(bucket) {
          assert.equal(bucket, professionalApplicationBucket);
          return {
            async upload(path, file, options) {
              uploads.push({ path, fileName: file.name, options });
              if (failUploadPath && path.includes(failUploadPath)) return { data: null, error: { code: "storage_failure" } };
              return { data: { path }, error: null };
            },
            async remove(paths) {
              removals.push([...paths]);
              return { data: paths, error: null };
            },
          };
        },
      },
      from(table) {
        assert.equal(table, "professional_applications");
        return {
          async insert(row) {
            inserts.push(row);
            return { error: insertError };
          },
        };
      },
    },
  };
}

const cv = () => new File(["%PDF-1.7"], "cv.pdf", { type: "application/pdf" });
const photo = () => new File(["photo"], "portrait.webp", { type: "image/webp" });

test("stores application files privately and inserts their paths with the full application record", async () => {
  const mock = createSupabaseMock();
  const record = {
    id: "4b9dbeed-cf19-411b-8058-17b55c351e1b",
    application_reference: "AG-2026-1234ABCD",
    applicant_name: "Test Applicant",
    applicant_email: "test@example.com",
    application_data: { category: { code: "LA" }, experience: { code: "EX-02" } },
  };

  const result = await persistProfessionalApplication(
    mock.client,
    record.id,
    record,
    { file: cv(), filename: "cv.pdf", contentType: "application/pdf" },
    { file: photo(), filename: "portrait.webp", contentType: "image/webp" },
  );

  assert.equal(result.ok, true);
  assert.equal(mock.uploads.length, 2);
  assert.deepEqual(mock.uploads.map(({ path }) => path), [
    `${record.id}/cv/cv.pdf`,
    `${record.id}/profile-photo/portrait.webp`,
  ]);
  assert.ok(mock.uploads.every(({ options }) => options.upsert === false));
  assert.equal(mock.inserts.length, 1);
  assert.equal(mock.inserts[0].application_data.experience.code, "EX-02");
  assert.equal(mock.inserts[0].cv_storage_path, `${record.id}/cv/cv.pdf`);
  assert.equal(mock.inserts[0].profile_photo_storage_path, `${record.id}/profile-photo/portrait.webp`);
  assert.deepEqual(mock.removals, []);
});

test("removes a previously uploaded CV when the optional photo upload fails", async () => {
  const mock = createSupabaseMock({ failUploadPath: "profile-photo" });
  const applicationId = "4b9dbeed-cf19-411b-8058-17b55c351e1b";

  const result = await persistProfessionalApplication(
    mock.client,
    applicationId,
    { id: applicationId },
    { file: cv(), filename: "cv.pdf", contentType: "application/pdf" },
    { file: photo(), filename: "portrait.webp", contentType: "image/webp" },
  );

  assert.deepEqual(result, { ok: false, stage: "upload", code: "storage_failure" });
  assert.deepEqual(mock.removals, [[
    `${applicationId}/cv/cv.pdf`,
    `${applicationId}/profile-photo/portrait.webp`,
  ]]);
  assert.equal(mock.inserts.length, 0);
});

test("removes uploaded files when the database insert fails", async () => {
  const mock = createSupabaseMock({ insertError: { code: "database_failure" } });
  const applicationId = "4b9dbeed-cf19-411b-8058-17b55c351e1b";

  const result = await persistProfessionalApplication(
    mock.client,
    applicationId,
    { id: applicationId },
    { file: cv(), filename: "cv.pdf", contentType: "application/pdf" },
  );

  assert.deepEqual(result, { ok: false, stage: "database", code: "database_failure" });
  assert.deepEqual(mock.removals, [[`${applicationId}/cv/cv.pdf`]]);
});

test("migration keeps applications and uploaded files private to authorized CMS administrators", async () => {
  const migration = await readFile(new URL("../supabase/migrations/202612190001_professional_applications.sql", import.meta.url), "utf8");
  assert.match(migration, /create table if not exists public\.professional_applications/);
  assert.match(migration, /submission_key uuid not null unique/);
  assert.match(migration, /status text not null default 'submitted'/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /for select to authenticated using \(\(select public\.is_cms_admin\(\)\)\)/);
  assert.match(migration, /'professional-applications',[\s\S]*?false/);
  assert.doesNotMatch(migration, /to anon|for select to public/i);
});

test("professional application route preserves verification and offers a webhook compatibility mode", async () => {
  const route = await readFile(new URL("../src/app/api/professional-application/route.ts", import.meta.url), "utf8");
  assert.match(route, /await verifyFormVerification\(/);
  assert.match(route, /await consumeEmailVerification\(/);
  assert.match(route, /persistProfessionalApplication\(/);
  assert.match(route, /PROFESSIONAL_APPLICATION_SUBMISSION_MODE/);
  assert.match(route, /PROFESSIONAL_APPLICATION_WEBHOOK_URL/);
  assert.match(route, /PROFESSIONAL_APPLICATION_WEBHOOK_TOKEN/);
  assert.ok(route.indexOf("persistProfessionalApplication(") < route.indexOf("await consumeEmailVerification("));
  assert.ok(route.indexOf("await consumeEmailVerification(") < route.indexOf("professionalApplicationEmailMessages("));
  assert.match(route, /await sendMailtrapTransactionalEmail\(/);
  assert.ok(route.indexOf("await verifyFormVerification(") < route.indexOf('eq("submission_key", submissionKey)'));
  assert.match(route, /status: 201/);
});

test("builds applicant confirmation and owner notification emails without exposing file contents", () => {
  const messages = professionalApplicationEmailMessages({
    applicantName: "<Test Applicant>",
    applicantEmail: "test@example.com",
    phone: "+91 9999999999",
    applicationReference: "AG-2026-1234ABCD",
    category: "Legal Advisory",
    hierarchy: "Senior Professional",
    position: "Legal Advisor",
    preferredLocation: "Delhi, India",
    experience: "6–9 years",
    engagement: "Professional Network",
    submittedAt: "2026-12-22T10:00:00.000Z",
  });

  assert.equal(messages.length, 3);
  assert.equal(messages[0].to, "test@example.com");
  assert.equal(messages[0].subject, "We received your professional application – Astronis Global");
  assert.deepEqual(messages.slice(1).map(({ to }) => to), [
    "astronisglobal@gmail.com",
    "advisory@astronisglobal.com",
  ]);
  assert.ok(messages.slice(1).every(({ replyTo }) => replyTo === "test@example.com"));
  assert.match(messages[0].text, /application and our team will review it/);
  assert.match(messages[0].html, /&lt;Test Applicant&gt;/);
  assert.doesNotMatch(messages[0].html, /<Test Applicant>/);
  assert.match(messages[1].text, /AG-2026-1234ABCD/);
  assert.match(messages[1].html, /New Professional Application/);
  assert.doesNotMatch(messages.map(({ text, html }) => text + html).join(" "), /base64|cv_storage_path/i);
});

test("administrator application review uses the CMS allowlist and short-lived private file links", async () => {
  const page = await readFile(new URL("../src/app/admin/professional-applications/page.tsx", import.meta.url), "utf8");
  const filesRoute = await readFile(new URL("../src/app/api/admin/professional-applications/[id]/route.ts", import.meta.url), "utf8");
  assert.match(page, /getAuthorizedAdmin\(\)/);
  assert.match(page, /professional_applications/);
  assert.match(filesRoute, /getAuthorizedAdmin\(\)/);
  assert.match(filesRoute, /createSignedUrl\([^,]+, 5 \* 60\)/);
  const management = await readFile(new URL("../src/app/admin/professional-applications/professional-applications-management.tsx", import.meta.url), "utf8");
  assert.match(management, /not published as professional profiles/);
});

test("professional application actions use authenticated status, delete, and email APIs", async () => {
  const management = await readFile(new URL("../src/app/admin/professional-applications/professional-applications-management.tsx", import.meta.url), "utf8");
  const adminRoute = await readFile(new URL("../src/app/api/admin/professional-applications/[id]/route.ts", import.meta.url), "utf8");
  const emailRoute = await readFile(new URL("../src/app/api/admin/professional-applications/[id]/email/route.ts", import.meta.url), "utf8");

  assert.match(management, /title="Edit application status"/);
  assert.match(management, /title="Email applicant"/);
  assert.match(management, /title="Delete application"/);
  assert.match(management, /getWhatsAppUrl\(phone/);
  assert.match(management, /Full application details/);
  assert.match(adminRoute, /getAuthorizedAdmin\(\)/);
  assert.match(adminRoute, /applicationStatuses = \["submitted", "in_review", "accepted", "rejected"\]/);
  assert.match(adminRoute, /isSameOriginRequest\(request\)/);
  assert.match(adminRoute, /\.update\(\{ status \}\)/);
  assert.match(adminRoute, /\.storage\.from\(professionalApplicationBucket\)\.remove\(paths\)/);
  assert.match(emailRoute, /getAuthorizedAdmin\(\)/);
  assert.match(emailRoute, /sendMailtrapTransactionalEmail\(application\.applicant_email, subject, message, attachmentResult\.attachments\)/);
});
