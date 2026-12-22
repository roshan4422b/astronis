import type { Metadata } from "next";
import TechnologyInsights from "./technology-insights";
import { getFeaturedPublicProfessionals } from "@/lib/cms/professionals";

export const metadata: Metadata = {
  title: "Technology Insights & Knowledge Hub",
  description:
    "Insights, analysis and practical perspectives at the intersection of law, regulation, business and technology.",
};

export default async function TechnologyInsightsPage() {
  const professionals = await getFeaturedPublicProfessionals(3);
  return <TechnologyInsights professionals={professionals} />;
}
