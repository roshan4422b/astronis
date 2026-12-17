import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EntityFormationPage from "../../../corporate-commercial-advisory/entity-formation/_components/entity-formation-page";
import { financialRegulatoryAdvisoryPages } from "@/data/financial-regulatory-advisory-pages";

const data = financialRegulatoryAdvisoryPages.find(
  (page) => page.slug === "nbfc-compliance",
);

export const metadata: Metadata = {
  title: "NBFC Compliance | Banking & Financial Services | Astronis",
  description: "Ongoing RBI & NBFC compliance advisory: regulatory returns, governance, KYC/AML, and prudential obligations.",
  alternates: { canonical: "/services/banking-insolvency-restructuring-advisory/banking-and-financial-services/nbfc-compliance" },
};

export default function NbfcCompliancePage() {
  if (!data) notFound();
  return <EntityFormationPage data={data} />;
}
