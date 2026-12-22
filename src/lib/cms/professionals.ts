import { professionals, type ProfessionalRecord } from "@/app/professionals/leadership";
import { getPublishedContent, getUnpublishedSourceContentSlugs } from "@/lib/supabase/server";

function text(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function phones(data: Record<string, unknown>, fallback: string[]) {
  if (Array.isArray(data.phones)) {
    const values = data.phones.filter((value): value is string => typeof value === "string" && Boolean(value.trim()));
    if (values.length) return values;
  }
  if (typeof data.phone === "string" && data.phone.trim()) {
    return data.phone.split(/[;,]/).map((value) => value.trim()).filter(Boolean);
  }
  return fallback;
}

export function mergeProfessionalRecord(
  slug: string,
  data: Record<string, unknown>,
  source?: ProfessionalRecord,
): ProfessionalRecord {
  return {
    name: text(data.title, source?.name || slug),
    slug,
    image: text(data.featuredImage, text(data.image, source?.image)),
    code: text(data.code, source?.code),
    hierarchy: text(data.hierarchy, source?.hierarchy),
    role: text(data.designation, text(data.category, source?.role || "Professional")),
    location: [text(data.state), text(data.country)].filter(Boolean).join(", ")
      || text(data.location, text(data.jurisdiction, source?.location)),
    phones: phones(data, source?.phones ?? []),
    email: text(data.email, source?.email),
    linkedinProfile: text(data.linkedinProfile, source?.linkedinProfile),
    twitterProfile: text(data.twitterProfile, source?.twitterProfile),
    expertise: text(data.expertise, source?.expertise),
    description: text(data.content, text(data.description, source?.description)),
    education: text(data.education, source?.education),
    enrolment: text(data.enrolment, source?.enrolment),
    credentials: text(data.credentials, source?.credentials),
  };
}

export async function getPublicProfessionals(): Promise<ProfessionalRecord[]> {
  const [cmsProfessionals, suppressedSlugs] = await Promise.all([
    getPublishedContent("professionals"),
    getUnpublishedSourceContentSlugs("professionals"),
  ]);
  const cmsBySlug = new Map(
    cmsProfessionals.map((record) => [
      record.slug,
      mergeProfessionalRecord(
        record.slug,
        record.data,
        professionals.find((source) => source.slug === record.slug),
      ),
    ]),
  );

  return [
    ...cmsBySlug.values(),
    ...professionals
      .filter((person) =>
        !suppressedSlugs.has(person.slug) &&
        !cmsBySlug.has(person.slug),
      )
      .map((person) => ({ ...person })),
  ];
}

export async function getFeaturedPublicProfessionals(limit = 2): Promise<ProfessionalRecord[]> {
  const publishedProfessionals = await getPublicProfessionals();
  const publishedBySlug = new Map(publishedProfessionals.map((person) => [person.slug, person]));

  return professionals
    .slice(0, limit)
    .flatMap((person) => {
      const published = publishedBySlug.get(person.slug);
      return published ? [published] : [];
    });
}
