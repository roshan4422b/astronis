import Hero from "./hero";
import Link from "next/link";
import Leadership from "./leadership";
import Consultation from "../home/consultation";
import { getPublishedPageMetadata } from "@/lib/supabase/server";
import { getPublicProfessionals } from "@/lib/cms/professionals";
import CmsPageRoute from "@/app/_components/cms-page-route";
import styles from "./professionals-page.module.css";
const fallbackMetadata = { title: "Our Professionals" };
export async function generateMetadata() {
  return { ...fallbackMetadata, ...(await getPublishedPageMetadata("/professionals")) };
}
export const dynamic = "force-dynamic";
export default async function ProfessionalsPage() {
  const directoryProfessionals = await getPublicProfessionals();
  return (
    <CmsPageRoute path="/professionals" eyebrow="Company">
      <Hero />
      <section className={styles.directory} id="leadership" aria-labelledby="directory-title">
        <div className="container">
          <div className={styles.directoryHeading}>
            <div><span className={styles.eyebrow}>Meet the team</span><h2 id="directory-title">Our professionals</h2><p>Get to know the people who can help you navigate your next business decision.</p></div>
            <Link className={styles.connectLink} href="/professionals/enquiry">Connect with a Professional</Link>
          </div>
          <Leadership people={directoryProfessionals} />
        </div>
      </section>
      <Consultation />
    </CmsPageRoute>
  );
}
