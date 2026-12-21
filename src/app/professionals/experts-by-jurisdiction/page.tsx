import type { Metadata } from "next";
import ExpertsByJurisdiction from "./page-content";
import { getPublicProfessionals } from "@/lib/cms/professionals";

export const metadata: Metadata = {
  title: { absolute: "Experts by Jurisdiction | ASTRONIS Global" },
  description:
    "Connect with legal, regulatory, corporate, financial and business advisory professionals across key global jurisdictions.",
};

export default async function ExpertsByJurisdictionPage() {
  return <ExpertsByJurisdiction initialProfessionals={await getPublicProfessionals()} />;
}
