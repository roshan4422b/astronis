import type { Metadata } from "next";
import ExpertisePage from "./expertise-page";
import professionalsStyles from "../professionals/professional-scope.module.css";
import { getPublicProfessionals } from "@/lib/cms/professionals";

export const metadata: Metadata = {
  title: "Expertise Across Practice Areas",
  description:
    "Find multidisciplinary legal, regulatory, financial and business expertise for your requirements.",
};

export default async function Page() {
  const professionals = await getPublicProfessionals();
  return <div className={professionalsStyles.scope}><ExpertisePage initialProfessionals={professionals} /></div>;
}