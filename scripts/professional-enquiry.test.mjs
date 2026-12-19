import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { getProfessionalEnquiryValidationError } from "../src/lib/professional-enquiry-validation.ts";

const validFootprints = ["India", "United States", "United Kingdom"];

function validFields(overrides = {}) {
  return {
    connectWith: "general",
    professional: "",
    service: "",
    footprint: "",
    name: "Riya Sharma",
    company: "",
    email: "riya@example.com",
    countryCode: "+91",
    phone: "9876543210",
    location: "New Delhi",
    professionalType: "",
    collaborationInterest: "",
    message: "Please contact me about professional advisory support.",
    ...overrides,
  };
}

function validate(fields, overrides = {}) {
  return getProfessionalEnquiryValidationError(fields, {
    locationOptional: false,
    collaborationEnquiry: false,
    collaborateWithUs: false,
    validFootprints,
    consent: "yes",
    ...overrides,
  });
}

test("accepts each connect-with choice when its conditional fields are present", () => {
  const variants = [
    validFields({ connectWith: "general" }),
    validFields({ connectWith: "specific", professional: "professional-slug" }),
    validFields({ connectWith: "practice", service: "corporate-commercial" }),
    validFields({ connectWith: "jurisdiction", footprint: "India", location: "India" }),
  ];

  for (const fields of variants) assert.equal(validate(fields), null, fields.connectWith);
});

test("allows a jurisdiction enquiry to omit location only when locationOptional is set", () => {
  const fields = validFields({ connectWith: "jurisdiction", location: "" });

  assert.deepEqual(validate(fields)?.field, "location");
  assert.equal(validate(fields, { locationOptional: true }), null);
});

test("validates professional collaboration enquiry requirements", () => {
  const fields = validFields({
    company: "Example Firm",
    professionalType: "Law Firm",
    service: "Corporate & Commercial",
    location: "Mumbai, India",
  });

  assert.equal(validate(fields, { collaborationEnquiry: true }), null);
  assert.equal(validate({ ...fields, company: "" }, { collaborationEnquiry: true })?.field, "company");
  assert.equal(validate({ ...fields, professionalType: "" }, { collaborationEnquiry: true })?.field, "professionalType");
  assert.equal(validate({ ...fields, service: "" }, { collaborationEnquiry: true })?.field, "service");
  assert.equal(validate({ ...fields, location: "" }, { collaborationEnquiry: true })?.field, "location");
});

test("validates collaborate-with-us requirements", () => {
  const fields = validFields({
    company: "Example Firm",
    professionalType: "Consultant",
    service: "Regulatory & Compliance",
    collaborationInterest: "Joint Assignments",
  });

  assert.equal(validate(fields, { collaborateWithUs: true }), null);
  assert.equal(validate({ ...fields, collaborationInterest: "" }, { collaborateWithUs: true })?.field, "collaborationInterest");
});

test("returns a field-specific error for consent and invalid values", () => {
  assert.equal(validate(validFields(), { consent: "" })?.field, "consent");
  assert.equal(validate(validFields({ connectWith: "invalid" }))?.field, "connectWith");
  assert.equal(validate(validFields({ footprint: "Not a country" }))?.field, "footprint");
  assert.equal(validate(validFields({ email: "not-an-email" }))?.field, "email");
  assert.equal(validate(validFields({ phone: "123" }))?.field, "phone");
  assert.equal(validate(validFields({ message: "short" }))?.field, "message");
  assert.equal(validate(validFields({ name: "" }))?.field, "name");
});

test("all professional enquiry submitters map checked agreement acceptance to consent=yes", async () => {
  const submitters = [
    "../src/app/professionals/professional-collaboration-form.tsx",
    "../src/app/professionals/enquiry/professional-enquiry-form.tsx",
    "../src/app/professionals/collaborate-with-us/collaborate-with-us-form.tsx",
    "../src/app/professionals/experts-by-jurisdiction/page-content.tsx",
  ];

  for (const path of submitters) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    const acceptanceCheck = source.indexOf('get("enquiryAgreementAccepted") !== "yes"');
    const consentAssignment = source.indexOf('data.set("consent", "yes")');
    assert.ok(acceptanceCheck >= 0 && consentAssignment > acceptanceCheck, path);
  }
});
