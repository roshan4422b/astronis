import type { Metadata } from "next";
import InsightsByProfessional from "./page-content";
import { getPublicProfessionals } from "@/lib/cms/professionals";

export const metadata: Metadata = {
  title: { absolute: "Insights by Professional | ASTRONIS Global" },
  description:
    "Explore legal, regulatory, corporate and business insights from ASTRONIS professionals.",
};

export default async function InsightsByProfessionalPage() {
  return <InsightsByProfessional initialProfessionals={await getPublicProfessionals()} />;
}
