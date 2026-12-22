import { redirect } from "next/navigation";
import { getAuthorizedAdmin } from "@/lib/supabase/server";
import { professionalApplicationBucket } from "@/lib/professional-applications.server";
import styles from "./professional-applications.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Professional Applications" };

type ProfessionalApplication = {
  id: string;
  application_reference: string;
  applicant_name: string;
  applicant_email: string;
  category_code: string;
  hierarchy_code: string;
  position_code: string;
  experience_code: string;
  preferred_location: string;
  status: string;
  application_data: Record<string, unknown>;
  cv_storage_path: string;
  cv_filename: string;
  profile_photo_storage_path: string | null;
  profile_photo_filename: string | null;
  created_at: string;
};

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date);
}

export default async function AdminProfessionalApplicationsPage() {
  const auth = await getAuthorizedAdmin();
  if (!auth.configured || !auth.user || !auth.supabase) redirect("/admin/login");
  const adminSupabase = auth.supabase;

  const { data, error } = await adminSupabase
    .from("professional_applications")
    .select("id, application_reference, applicant_name, applicant_email, category_code, hierarchy_code, position_code, experience_code, preferred_location, status, application_data, cv_storage_path, cv_filename, profile_photo_storage_path, profile_photo_filename, created_at")
    .order("created_at", { ascending: false })
    .limit(250);

  if (error) {
    console.error("[admin-professional-applications] Application query failed.", {
      code: error.code || "unknown",
    });
    return (
      <section className={styles.page} aria-labelledby="applications-title">
        <h1 id="applications-title">Professional Applications</h1>
        <p className={styles.error} role="alert">
          Applications could not be loaded. Confirm the professional applications migration is applied.
        </p>
      </section>
    );
  }

  const applications = (data ?? []) as ProfessionalApplication[];
  const records = await Promise.all(applications.map(async (application) => {
    const cvResult = await adminSupabase.storage
      .from(professionalApplicationBucket)
      .createSignedUrl(application.cv_storage_path, 5 * 60);
    if (cvResult.error) {
      console.error("[admin-professional-applications] CV signing failed.", {
        code: cvResult.error.name || "unknown",
      });
    }
    let photoUrl = "";
    if (application.profile_photo_storage_path) {
      const photoResult = await adminSupabase.storage
        .from(professionalApplicationBucket)
        .createSignedUrl(application.profile_photo_storage_path, 5 * 60);
      if (photoResult.error) {
        console.error("[admin-professional-applications] Profile photo signing failed.", {
          code: photoResult.error.name || "unknown",
        });
      }
      photoUrl = photoResult.data?.signedUrl ?? "";
    }
    return {
      application,
      cvUrl: cvResult.data?.signedUrl ?? "",
      photoUrl,
    };
  }));

  return (
    <main className={styles.page} aria-labelledby="applications-title">
      <header className={styles.heading}>
        <div>
          <span className={styles.eyebrow}>Restricted administrator view</span>
          <h1 id="applications-title">Professional Applications</h1>
          <p>Applications are stored privately for review and are not published as professional profiles.</p>
        </div>
        <span className={styles.count}>{records.length} shown</span>
      </header>
      {records.length ? (
        <div className={styles.tableWrap}>
          <table>
            <thead>
              <tr>
                <th scope="col">Reference</th>
                <th scope="col">Applicant</th>
                <th scope="col">Pathway</th>
                <th scope="col">Location / experience</th>
                <th scope="col">Submitted</th>
                <th scope="col">Review details</th>
              </tr>
            </thead>
            <tbody>
              {records.map(({ application, cvUrl, photoUrl }) => (
                <tr key={application.id}>
                  <td><strong>{application.application_reference}</strong><span className={styles.status}>{application.status.replaceAll("_", " ")}</span></td>
                  <td>{application.applicant_name}<a href={`mailto:${application.applicant_email}`}>{application.applicant_email}</a></td>
                  <td>{application.category_code} / {application.hierarchy_code}<span>{application.position_code}</span></td>
                  <td>{application.preferred_location}<span>{application.experience_code}</span></td>
                  <td>{formatDate(application.created_at)}</td>
                  <td>
                    <div className={styles.files}>
                      {cvUrl ? <a href={cvUrl} target="_blank" rel="noopener noreferrer">{application.cv_filename}</a> : <span>CV unavailable</span>}
                      {application.profile_photo_storage_path
                        ? photoUrl
                          ? <a href={photoUrl} target="_blank" rel="noopener noreferrer">{application.profile_photo_filename || "Profile photo"}</a>
                          : <span>Profile photo unavailable</span>
                        : null}
                    </div>
                    <details className={styles.details}>
                      <summary>Full application</summary>
                      <pre>{JSON.stringify(application.application_data, null, 2)}</pre>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={styles.empty}>No professional applications have been submitted.</p>
      )}
    </main>
  );
}
