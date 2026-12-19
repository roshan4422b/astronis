export type ProfessionalEnquiryFields = Record<string, string>;

export type ProfessionalEnquiryValidationError = {
  field: string;
  message: string;
};

type ProfessionalEnquiryValidationOptions = {
  locationOptional: boolean;
  collaborationEnquiry: boolean;
  collaborateWithUs: boolean;
  validFootprints: readonly string[];
  consent: string;
};

export function getProfessionalEnquiryValidationError(
  fields: ProfessionalEnquiryFields,
  options: ProfessionalEnquiryValidationOptions,
): ProfessionalEnquiryValidationError | null {
  if (!["specific", "practice", "jurisdiction", "general"].includes(fields.connectWith)) {
    return { field: "connectWith", message: "Select how you would like to connect." };
  }
  if (fields.connectWith === "specific" && !fields.professional) {
    return { field: "professional", message: "Select a professional." };
  }
  if (fields.connectWith === "practice" && !fields.service) {
    return { field: "service", message: "Select a practice area or service." };
  }
  if (fields.connectWith === "jurisdiction" && !fields.location && !options.locationOptional) {
    return { field: "location", message: "Provide a jurisdiction or location." };
  }
  if (fields.footprint && !options.validFootprints.includes(fields.footprint)) {
    return { field: "footprint", message: "Select a valid footprint." };
  }
  if (options.collaborationEnquiry && !fields.company) {
    return { field: "company", message: "Enter your organisation or firm." };
  }
  if ((options.collaborationEnquiry || options.collaborateWithUs) && !fields.professionalType) {
    return { field: "professionalType", message: "Select a professional type." };
  }
  if ((options.collaborationEnquiry || options.collaborateWithUs) && !fields.service) {
    return { field: "service", message: "Select a practice area or service." };
  }
  if (options.collaborationEnquiry && !fields.location) {
    return { field: "location", message: "Provide your jurisdiction or location." };
  }
  if (options.collaborateWithUs && !fields.company) {
    return { field: "company", message: "Enter your organisation or firm." };
  }
  if (options.collaborateWithUs && !fields.collaborationInterest) {
    return { field: "collaborationInterest", message: "Select a collaboration interest." };
  }
  if (fields.name.length < 2 || fields.name.length > 120) {
    return { field: "name", message: "Enter a name between 2 and 120 characters." };
  }
  if (!/^\S+@\S+\.\S+$/.test(fields.email) || fields.email.length > 254) {
    return { field: "email", message: "Enter a valid email address." };
  }
  if (fields.phone.length < 7) {
    return { field: "phone", message: "Enter a phone number with at least 7 characters." };
  }
  if (fields.message.length < 10 || fields.message.length > 1000) {
    return { field: "message", message: "Enter a message between 10 and 1,000 characters." };
  }
  if (options.consent !== "yes") {
    return { field: "consent", message: "Please confirm your consent before submitting." };
  }

  const oversizedField = Object.entries(fields).find(([, value]) => value.length > 1000);
  if (oversizedField) {
    return { field: oversizedField[0], message: "This field must be 1,000 characters or fewer." };
  }

  return null;
}
