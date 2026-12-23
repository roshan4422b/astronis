import { redirect } from "next/navigation";
import { getAuthorizedAdmin } from "@/lib/supabase/server";
import ProfessionalApplicationsManagement from "./professional-applications-management";
import type { ProfessionalApplication } from "./professional-applications-management";
import styles from "./professional-applications.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Professional Applications" };

export default async function AdminProfessionalApplicationsPage() {
  const auth = await getAuthorizedAdmin();
  if (!auth.configured || !auth.user || !auth.supabase) redirect("/admin/login");
  const adminSupabase = auth.supabase;

  const { data, error } = await adminSupabase
    .from("professional_applications")
    .select("id, application_reference, applicant_name, applicant_email, category_code, hierarchy_code, position_code, experience_code, preferred_location, status, application_data, cv_filename, profile_photo_filename, created_at")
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

  return <ProfessionalApplicationsManagement initialApplications={(data ?? []) as unknown as ProfessionalApplication[]} />;
}
