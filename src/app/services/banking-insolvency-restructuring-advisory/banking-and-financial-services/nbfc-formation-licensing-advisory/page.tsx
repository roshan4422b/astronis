import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EntityFormationPage from "../../../corporate-commercial-advisory/entity-formation/_components/entity-formation-page";
import { financialRegulatoryAdvisoryPages } from "@/data/financial-regulatory-advisory-pages";

const data = financialRegulatoryAdvisoryPages.find(
  (page) => page.slug === "nbfc-formation-licensing-advisory",
);

export const metadata: Metadata = {
  title: "NBFC Formation / Licensing Advisory | Banking & Financial Services | Astronis",
  description: "Support for NBFC formation and RBI registration: classification, registration application, governance and post-licensing readiness.",
  alternates: { canonical: "/services/banking-insolvency-restructuring-advisory/banking-and-financial-services/nbfc-formation-licensing-advisory" },
};

export default function NbfcFormationPage() {
  if (!data) notFound();
  return <EntityFormationPage data={data} />;
}
