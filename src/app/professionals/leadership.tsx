import Link from "next/link";
import Image from "../_components/asset-image";
import Icon from "../_components/icon";
import styles from "./professionals-page.module.css";

export const founderRole = "Founder / Managing Partner / Global Head";

export function isFounderRole(role: string) {
  return role === founderRole;
}

export function getProfessionalLocation(state: unknown, country: unknown, fallback = "") {
  const location = [state, country]
    .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
    .map((value) => value.trim())
    .join(", ");
  return location || fallback.trim();
}

export type ProfessionalRecord = {
  name: string;
  slug: string;
  image: string;
  code: string;
  hierarchy: string;
  role: string;
  location: string;
  phones: string[];
  email: string;
  linkedinProfile?: string;
  twitterProfile?: string;
  expertise: string;
  description: string;
  education?: string;
  enrolment?: string;
  credentials?: string;
};

export const professionals: ProfessionalRecord[] = [
  {
    name: "Krishna Kumar Mishra",
    slug: "krishna-kumar-mishra",
    image: "/Professionals/krishna_kumar_mishra_full.png",
    code: "AG01",
    hierarchy: "Global Leadership",
    role: founderRole,
    location: "Delhi, India",
    phones: ["011 4657 4455", "93116 64455"],
    email: "advisory@astronisglobal.com",
    linkedinProfile: "Krishna mishra36",
    expertise:
      "Legal strategy, Regulatory, Business Advisory, Litigation-Corporate, Civil, White Colour Crime, IPR Attorney, Banking & Industrial Law",
    description:
      "Leads Astronis Global and advises on legal strategy, regulatory matters, business advisory, litigation, intellectual property, banking and industrial law.",
    education: "B.Com, M.Com, LL.B",
    enrolment: "Bar Council of Delhi · Since 2014",
  },
  {
    name: "KM Priti Pandey",
    slug: "priti-mishra",
    image: "/Professionals/pritimishra_full.png",
    code: "AG03",
    hierarchy: "Practice Leadership",
    role: "Managing Partner / Practice Head",
    location: "Delhi, India",
    phones: ["011 4657 4455", "81783 64443"],
    email: "astronisglobal@gmail.com",
    linkedinProfile: "Pritimishra36",
    expertise:
      "Litigation – Civil Law, Family law, Matrimonial Law, Commercial law, Employment & Labour law",
    description:
      "Provides practice leadership and advises on civil litigation, family and matrimonial matters, commercial law, employment and labour law.",
    education: "B.A., LL.B",
    enrolment: "Bar Council of Delhi · Since 2022",
  },
  {
    name: "K. N. Mishra",
    slug: "krishna-nand-mishra",
    image: "/Professionals/Krishna_nand.jpeg",
    code: "AG04",
    hierarchy: "Director",
    role: "Regulatory / Licensing",
    location: "Delhi, India",
    phones: ["011 4657 4455", "80108 91388"],
    email: "regulatory@astronisglobal.com",
    expertise:
      "Regulatory, Licensing, Consultant, IPR Advisory and Prosecution, and Corporate Re-structuring",
    description:
      "Advises on regulatory and licensing matters, IPR advisory and prosecution, and corporate restructuring.",
  },
  {
    name: "Puneet Verma",
    slug: "puneet-kumar-verma",
    image: "/Professionals/Puneet_kumar.jpeg",
    code: "AG09",
    hierarchy: "Associate",
    role: "Legal Advisory",
    location: "Delhi, India",
    phones: ["011 4657 4455", "80108 91388"],
    email: "legal@astronisglobal.com",
    expertise:
      "Litigation – Criminal, Cheque Bounce, Debt Recovery, Banking Law",
    description:
      "Provides legal advisory on criminal litigation, cheque bounce matters, debt recovery and banking law.",
  },
  {
    name: "Arun Kumar Mishra",
    slug: "arun-kumar-mishra",
    image: "/Professionals/arun Kumar Mishra .png.jpeg",
    code: "AG04",
    hierarchy: "Director",
    role: "Business Advisory",
    location: "UP, India",
    phones: ["011 4657 4455", "95694 95136"],
    email: "business@astronisglobal.com",
    expertise:
      "Business Advisory, Acquisition, Corporate Group structuring, Financing, Startup and MSME Advisory",
    description:
      "Advises on business matters including acquisitions, corporate group structuring, financing, startups and MSMEs.",
  },
  {
    name: "Raj Kumar",
    slug: "raj-kumar",
    image: "/Professionals/Raj Kumar Pictures .png",
    code: "AG09",
    hierarchy: "Senior Associate",
    role: "Business Advisory",
    location: "Delhi, India",
    phones: ["011 4657 4455", "81783 64443"],
    email: "contact@astronisglobal.com",
    expertise:
      "Licensing Advisory, Business acquisition and support, Corporate Due-Diligence, BIS and ISI compliances",
    description:
      "Supports clients with licensing, business acquisitions, corporate due diligence, and BIS and ISI compliance.",
  },
];
type CmsProfessional = { slug: string; name: string; role: string; expertise: string; image?: string; description?: string; location?: string };
type LeadershipProps = {
  limit?: number;
  cmsProfessionals?: CmsProfessional[];
  suppressedSlugs?: string[];
  variant?: "default" | "premium";
  people?: ProfessionalRecord[];
};

export default function Leadership({
  limit,
  cmsProfessionals = [],
  suppressedSlugs = [],
  variant = "default",
  people,
}: LeadershipProps) {
  const sourceProfessionals = people ?? professionals;
  const suppressed = new Set(suppressedSlugs);
  const merged = [
    ...cmsProfessionals,
    ...sourceProfessionals.filter((person) =>
      !suppressed.has(person.slug) &&
      !cmsProfessionals.some((item) => item.slug === person.slug),
    ),
  ];
  const visibleProfessionals = limit ? merged.slice(0, limit) : merged;

  return (
    <div className={variant === "premium" ? styles.peopleGrid : "leadership-grid"}>
      {visibleProfessionals.map((p) => (
        <article className={variant === "premium" ? styles.personCard : "leader-card"} key={p.slug}>
          <div className={variant === "premium" ? styles.portrait : `leader-avatar ${p.slug === "k-n-mishra" ? styles.knPortrait : ""}`}>
            {p.image ? <Image
              src={p.image}
              alt={p.name}
              fill
              sizes="(max-width: 600px) 92vw, (max-width: 900px) 46vw, 31vw"
            /> : <span aria-hidden="true">{p.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")}</span>}
          </div>
          <div className={variant === "premium" ? styles.personBody : undefined}>
            <h3>{p.name}</h3>
            <span className={`${variant === "premium" ? styles.role : "eyebrow"} ${isFounderRole(p.role) ? styles.founderRole : ""}`}>{p.role}</span>
            {p.location && <small className={styles.professionalLocation}><Icon name="pin" />{p.location}</small>}
            <p>{variant === "premium" ? p.description || p.expertise : p.expertise}</p>
            {variant === "premium" && <span className={styles.expertise}>{p.expertise}</span>}
            <Link className="profile-card-action" href={"/professionals/" + p.slug}>View Profile <Icon name="arrow" /></Link>
          </div>
        </article>
      ))}
    </div>
  );
}
