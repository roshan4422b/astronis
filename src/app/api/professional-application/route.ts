import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  consumeEmailVerification,
  isHoneypotFilled,
  publicFormRateLimit,
  verifyFormVerification,
  verificationFailure,
} from "@/lib/form-verification.server";
import {
  SupabaseServiceConfigurationError,
  createSupabaseServiceClient,
} from "@/lib/supabase/service";
import {
  persistProfessionalApplication,
  type ProfessionalApplicationRecord,
} from "@/lib/professional-applications.server";
import { sendMailtrapTransactionalEmail } from "@/lib/form-verification.server";
import { professionalApplicationEmailMessages } from "@/lib/professional-application-email.templates";
import {
  backgrounds, categories, countries, engagementOptions, experienceBands, hierarchiesFor,
  isSeniorReview, positionDisplayLabel, positionsFor, specialisationsFor, subdivisionCountryCodes, indianStates,
  type CategoryCode,
} from "@/data/professional-application-taxonomy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_FILE_LIMIT = 8 * 1024 * 1024;
const MAX_FILE_LIMIT = 20 * 1024 * 1024;
const MAX_APPLICATION_JSON_BYTES = 64 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SubmissionMode = "supabase" | "webhook";

function fileLimit() {
  const value = Number(process.env.PROFESSIONAL_APPLICATION_MAX_FILE_BYTES || DEFAULT_FILE_LIMIT);
  return Number.isSafeInteger(value) && value > 0 ? Math.min(value, MAX_FILE_LIMIT) : DEFAULT_FILE_LIMIT;
}

function response(message: string, status: number, code?: string) {
  return NextResponse.json(
    { message, ...(code ? { code } : {}) },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function validText(value: unknown, max = 500) {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function trimStrings(value: unknown): unknown {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.map(trimStrings);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, trimStrings(entry)]));
  }
  return value;
}

function submissionMode(): SubmissionMode | null {
  const configured = process.env.PROFESSIONAL_APPLICATION_SUBMISSION_MODE?.trim().toLowerCase();
  if (configured === "supabase" || configured === "webhook") return configured;
  if (configured) return null;
  return process.env.PROFESSIONAL_APPLICATION_WEBHOOK_URL?.trim() ||
    process.env.PROFESSIONAL_APPLICATION_WEBHOOK_TOKEN?.trim()
    ? "webhook"
    : "supabase";
}

function safeFilename(filename: string, fallback: string) {
  return filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || fallback;
}

function cvContentType(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension === "pdf") return "application/pdf";
  if (extension === "doc") return "application/msword";
  return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
}

async function validCv(file: File, limit: number) {
  if (file.size < 1 || file.size > limit) return false;
  const bytes = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return new TextDecoder().decode(bytes.slice(0, 5)) === "%PDF-";
  if (ext === "doc") return [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].every((v, i) => bytes[i] === v);
  if (ext !== "docx" || bytes[0] !== 0x50 || bytes[1] !== 0x4b) return false;
  const full = new Uint8Array(await file.arrayBuffer());
  const sample = new TextDecoder("latin1").decode(full);
  return sample.includes("[Content_Types].xml") && sample.includes("word/");
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin) {
    try { if (new URL(origin).host !== new URL(request.url).host) return response("This request could not be verified.", 403); }
    catch { return response("This request could not be verified.", 403); }
  }
  const rateLimitResponse = await publicFormRateLimit(request, "professional-application");
  if (rateLimitResponse) return rateLimitResponse;

  const declaredLength = Number(request.headers.get("content-length") || 0);
  const limit = fileLimit();
  if (declaredLength > limit + 6 * 1024 * 1024) return response("The application upload is too large.", 413);
  let form: FormData;
  try { form = await request.formData(); } catch { return response("The application could not be read. Please try again.", 400); }
  if (isHoneypotFilled(form.get("website"))) {
    return NextResponse.json({ success: true }, { status: 202, headers: { "Cache-Control": "no-store" } });
  }
  const raw = form.get("application");
  const cv = form.get("cv");
  const profilePhoto = form.get("profilePhoto");
  if (typeof raw !== "string" || !(cv instanceof File)) return response("Complete the required application fields and attach your CV.", 400);
  if (raw.length > MAX_APPLICATION_JSON_BYTES) return response("The application details exceed the allowed size.", 413);
  if (profilePhoto !== null) {
    if (!(profilePhoto instanceof File) || profilePhoto.size < 1 || profilePhoto.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(profilePhoto.type)) return response("Upload a JPG, PNG or WEBP profile photo no larger than 5 MB.", 400);
    const signature = new Uint8Array(await profilePhoto.slice(0, 12).arrayBuffer());
    const validImage = profilePhoto.type === "image/jpeg" ? signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff
      : profilePhoto.type === "image/png" ? signature.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10"
      : new TextDecoder().decode(signature.slice(0, 4)) === "RIFF" && new TextDecoder().decode(signature.slice(8, 12)) === "WEBP";
    if (!validImage) return response("The profile photo is not a valid JPG, PNG or WEBP image.", 400);
  }

  let app: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return response("Application details are invalid.", 400);
    app = trimStrings(parsed) as Record<string, unknown>;
  } catch {
    return response("Application details are invalid.", 400);
  }
  const applicant = app.applicant as Record<string, unknown> | undefined;
  const categoryData = app.category as { code?: string } | undefined;
  const hierarchyData = app.hierarchy as { code?: string; label?: string } | undefined;
  const positionData = app.position as { code?: string } | undefined;
  const categoryCode = categoryData?.code as CategoryCode;
  const hierarchyCode = hierarchyData?.code || "";
  const category = categories.find((item) => item.code === categoryCode);
  const hierarchy = hierarchiesFor(categoryCode).find((item) => item.code === hierarchyCode && item.label === hierarchyData?.label);
  const position = hierarchy ? positionsFor(categoryCode, hierarchy.value).find((item) => item.code === positionData?.code) : undefined;
  if (!category || !hierarchy || !position) return response("Select a valid category, hierarchy and position.", 400);
  if (!validText(applicant?.fullName, 120) || !validText(applicant?.email, 180) || !/^\S+@\S+\.\S+$/.test(String(applicant?.email))) return response("Enter a valid name and email address.", 400);

  const backgroundsSelected = app.professionalBackgrounds;
  const specialisationsSelected = app.specialisations;
  if (!Array.isArray(backgroundsSelected) || !backgroundsSelected.length || backgroundsSelected.length > backgrounds.length || backgroundsSelected.some((entry) => !backgrounds.some((valid) => valid.code === (entry as { code?: string })?.code))) return response("Select at least one valid professional background.", 400);
  if (!Array.isArray(specialisationsSelected) || specialisationsSelected.some((entry) => !specialisationsFor(categoryCode).some((valid) => valid.code === (entry as { code?: string })?.code))) return response("One or more specialisations are invalid.", 400);
  if ((backgroundsSelected as Array<{ code: string }>).some((entry) => entry.code === "PQ-17") && !validText(app.otherProfessionalBackground, 180)) return response("Specify the other professional background.", 400);
  const registration = app.registration as Record<string, unknown> | undefined;
  const selectedBackgroundCodes = (backgroundsSelected as Array<{ code: string }>).map((entry) => entry.code);
  if (categoryCode === "LA" && selectedBackgroundCodes.includes("PQ-01") && (!validText(registration?.type, 140) || !validText(registration?.issuingBody, 180) || !validText(registration?.jurisdiction, 120))) return response("Provide the professional registration details required for this legal application.", 400);

  const experience = app.experience as { code?: string; exactYears?: number } | undefined;
  const experienceBand = experienceBands.find((entry) => entry.code === experience?.code);
  if (!experienceBand || (experience?.exactYears !== undefined && (!Number.isFinite(experience.exactYears) || experience.exactYears < 0 || experience.exactYears > 60))) return response("Select a valid experience range.", 400);
  const preferred = app.preferredLocation as { countryCode?: string; region?: string; stateOrProvince?: string; city?: string } | undefined;
  const preferredCountry = countries.find((entry) => entry.code === preferred?.countryCode);
  if (!preferredCountry || preferred?.region !== preferredCountry.region || !validText(preferred?.city, 120)) return response("Select a valid preferred country, region and city.", 400);
  if (subdivisionCountryCodes.has(preferredCountry.code) && !validText(preferred?.stateOrProvince, 120)) return response("Enter your state or province.", 400);
  if (preferredCountry.code === "IN" && !indianStates.includes(String(preferred?.stateOrProvince))) return response("Select a valid Indian state or union territory.", 400);

  const market = app.applicationMarket as { countryCode?: string } | undefined;
  const marketCountry = market?.countryCode ? countries.find((entry) => entry.code === market.countryCode) : undefined;
  if (categoryCode === "GN" && !marketCountry) return response("Select the market for this network application.", 400);
  const selectedEngagement = app.engagement as { code?: string } | undefined;
  const engagement = engagementOptions(process.env.PROFESSIONAL_INTERN_RECRUITMENT_OPEN === "true").find((entry) => entry.code === selectedEngagement?.code);
  if (!engagement) return response("Select a valid engagement type.", 400);
  const profileUrl = app.professionalProfileUrl;
  if (profileUrl !== undefined) {
    try { const url = new URL(String(profileUrl)); if (!validText(profileUrl, 500) || !["http:", "https:"].includes(url.protocol)) throw new Error(); }
    catch { return response("Enter a valid professional profile URL.", 400); }
  }
  if (app.declarationAccepted !== true || app.privacyConsentAccepted !== true) return response("Confirm the applicant declaration and privacy consent.", 400);
  if (!await validCv(cv, limit)) return response("The CV must be a valid PDF, DOC or DOCX file within the upload limit.", 400);
  const applicantName = String(applicant?.fullName).trim();
  const applicantEmail = String(applicant?.email).trim().toLowerCase();

  const rawSubmissionKey = form.get("submissionKey");
  const submissionKey = typeof rawSubmissionKey === "string" && rawSubmissionKey.trim()
    ? rawSubmissionKey.trim()
    : randomUUID();
  if (!UUID_PATTERN.test(submissionKey)) return response("This application could not be submitted. Please try again.", 400, "invalid_submission_key");

  const mode = submissionMode();
  if (!mode) {
    console.error("[professional-application] Submission mode is invalid.", {
      code: "application_submission_mode_invalid",
    });
    return response("The application service is not available right now. Please try again later.", 503, "application_submission_mode_invalid");
  }

  let webhookUrl: URL | null = null;
  const webhookToken = process.env.PROFESSIONAL_APPLICATION_WEBHOOK_TOKEN?.trim() || "";
  let serviceClient: ReturnType<typeof createSupabaseServiceClient> = null;
  if (mode === "webhook") {
    const webhook = process.env.PROFESSIONAL_APPLICATION_WEBHOOK_URL?.trim();
    const missingConfiguration = [
      !webhook ? "PROFESSIONAL_APPLICATION_WEBHOOK_URL" : "",
      !webhookToken ? "PROFESSIONAL_APPLICATION_WEBHOOK_TOKEN" : "",
    ].filter(Boolean);
    if (!webhook || !webhookToken) {
      console.error("[professional-application] Webhook mode is not configured.", {
        code: "application_webhook_not_configured",
        missingEnvironmentVariables: missingConfiguration,
      });
      return response("The application service is not available right now. Please try again later.", 503, "application_webhook_not_configured");
    }
    try {
      webhookUrl = new URL(webhook);
    } catch {
      console.error("[professional-application] Webhook URL is invalid.", {
        code: "application_webhook_url_invalid",
      });
      return response("The application service is not available right now.", 503, "application_webhook_url_invalid");
    }
    if (webhookUrl.protocol !== "https:") {
      console.error("[professional-application] Webhook URL must use HTTPS.", {
        code: "application_webhook_https_required",
      });
      return response("The application service is not available right now.", 503, "application_webhook_https_required");
    }
  } else {
    const missingConfiguration = [
      !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ? "NEXT_PUBLIC_SUPABASE_URL" : "",
      !process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ? "SUPABASE_SERVICE_ROLE_KEY" : "",
    ].filter(Boolean);
    try {
      serviceClient = createSupabaseServiceClient();
    } catch (error) {
      const variableName = error instanceof SupabaseServiceConfigurationError ? error.variableName : "";
      console.error("[professional-application] Supabase service client initialization failed.", {
        code: "application_storage_configuration_invalid",
        ...(variableName ? { invalidEnvironmentVariable: variableName } : {}),
      });
      return response("Secure application storage is not configured correctly. Please contact the website team.", 503, "application_storage_configuration_invalid");
    }
    if (!serviceClient) {
      console.error("[professional-application] Supabase service client is unavailable.", {
        code: "application_storage_not_configured",
        missingEnvironmentVariables: missingConfiguration,
      });
      return response("Secure application storage is not configured. Please contact the website team.", 503, "application_storage_not_configured");
    }

  }

  const emailVerificationToken = String(form.get("emailVerificationToken") || "").trim();
  const verification = await verifyFormVerification(
    request,
    String(applicant?.email),
    String(form.get("captchaToken") || "").trim(),
    emailVerificationToken,
    {
      allowTestToken: true,
      allowProxyHostnames: true,
      exposeRetryableCaptchaFailure: true,
      humanVerificationToken: String(form.get("humanVerificationToken") || "").trim(),
    },
  );
  const verificationResponse = verificationFailure(verification);
  if (verificationResponse) {
    console.warn("[professional-application] Verification failed.", {
      code: verification.ok ? "verification_failed" : verification.code || "verification_failed",
      status: verification.ok ? 500 : verification.status,
    });
    return verificationResponse;
  }

  if (mode === "supabase" && serviceClient) {
    let existingApplication: { application_reference: string; applicant_email: string } | null = null;
    try {
      const { data, error } = await serviceClient
        .from("professional_applications")
        .select("application_reference, applicant_email")
        .eq("submission_key", submissionKey)
        .maybeSingle();
      if (error) {
        console.error("[professional-application] Idempotency lookup failed.", {
          code: error.code || "unknown",
        });
        return response("We could not verify this application submission. Please try again later.", 503, "application_lookup_failed");
      }
      existingApplication = data;
    } catch (error) {
      console.error("[professional-application] Idempotency lookup failed.", {
        error: error instanceof Error ? error.name : "UnknownError",
      });
      return response("We could not verify this application submission. Please try again later.", 503, "application_lookup_failed");
    }
    if (existingApplication) {
      if (existingApplication.applicant_email !== applicantEmail) {
        return response("This application submission key has already been used.", 409, "submission_key_conflict");
      }
      return NextResponse.json(
        { applicationReference: existingApplication.application_reference },
        { status: 201, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const reference = `AG-${new Date().getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const submittedAt = new Date().toISOString();
  const cvFilename = safeFilename(cv.name, "professional-cv");
  const profilePhotoFilename = profilePhoto instanceof File
    ? safeFilename(profilePhoto.name, "profile-photo")
    : undefined;
  const applicationData: ProfessionalApplicationRecord = {
    ...app,
    applicationReference: reference,
    submittedAt,
    category: { code: category.code, label: category.label },
    hierarchy: { code: hierarchy.code, label: hierarchy.label },
    position: {
      code: position.code,
      label: positionDisplayLabel(position, marketCountry?.label),
      seniorReviewRequired: isSeniorReview(position),
    },
    applicationMarket: marketCountry ? { countryCode: marketCountry.code, country: marketCountry.label } : undefined,
    preferredLocation: {
      countryCode: preferredCountry.code,
      country: preferredCountry.label,
      region: preferredCountry.region,
      stateOrProvince: preferred?.stateOrProvince,
      city: preferred?.city,
    },
    professionalBackgrounds: (backgroundsSelected as Array<{ code: string }>).map(({ code }) => {
      const item = backgrounds.find((entry) => entry.code === code)!;
      return { code: item.code, label: item.label };
    }),
    specialisations: (specialisationsSelected as Array<{ code: string }>).map(({ code }) => {
      const item = specialisationsFor(categoryCode).find((entry) => entry.code === code)!;
      return { code: item.code, label: item.label };
    }),
    experience: { code: experienceBand.code, label: experienceBand.label, exactYears: experience?.exactYears },
    engagement: { code: engagement.code, label: engagement.label },
  };

  if (mode === "webhook") {
    const destination = webhookUrl;
    if (!destination) return response("The application service is not available right now.", 503, "application_webhook_not_configured");
    try {
      const payload = {
        applicationReference: reference,
        submittedAt,
        classification: {
          category: { code: category.code, label: category.label },
          hierarchy: { code: hierarchy.code, label: hierarchy.label },
          position: { code: position.code, label: positionDisplayLabel(position, marketCountry?.label) },
          seniorReviewRequired: isSeniorReview(position),
        },
        application: applicationData,
        cv: {
          filename: cvFilename,
          mediaType: cvContentType(cv),
          size: cv.size,
          base64: Buffer.from(await cv.arrayBuffer()).toString("base64"),
        },
        profilePhoto: profilePhoto instanceof File && profilePhotoFilename
          ? {
            filename: profilePhotoFilename,
            mediaType: profilePhoto.type,
            size: profilePhoto.size,
            base64: Buffer.from(await profilePhoto.arrayBuffer()).toString("base64"),
          }
          : undefined,
      };
      const upstream = await fetch(destination, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${webhookToken}`,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      if (!upstream.ok) {
        console.error("[professional-application] Webhook rejected the application.", {
          code: "application_webhook_rejected",
          status: upstream.status,
        });
        return response("The application service could not accept your submission. Your details remain in this form; please try again later.", 502, "application_webhook_rejected");
      }
    } catch (error) {
      console.error("[professional-application] Webhook request failed.", {
        code: "application_webhook_unreachable",
        error: error instanceof Error ? error.name : "UnknownError",
      });
      return response("The application service could not be reached. Your details remain in this form; please try again later.", 502, "application_webhook_unreachable");
    }
  } else {
    const storageClient = serviceClient;
    if (!storageClient) {
      return response("Secure application storage is not configured. Please contact the website team.", 503, "application_storage_not_configured");
    }
    const applicationId = randomUUID();
    const persisted = await persistProfessionalApplication(
      storageClient,
      applicationId,
      {
        id: applicationId,
        submission_key: submissionKey,
        application_reference: reference,
        applicant_name: applicantName,
        applicant_email: applicantEmail,
        category_code: category.code,
        hierarchy_code: hierarchy.code,
        position_code: position.code,
        experience_code: experienceBand.code,
        preferred_country_code: preferredCountry.code,
        preferred_region: preferredCountry.region,
        preferred_state_or_province: String(preferred?.stateOrProvince || ""),
        preferred_city: String(preferred?.city),
        preferred_location: [
          preferred?.city,
          preferred?.stateOrProvince,
          preferredCountry.label,
        ].filter(Boolean).join(", "),
        status: "submitted",
        application_data: applicationData,
      },
      {
        file: cv,
        filename: cvFilename,
        contentType: cvContentType(cv),
      },
      profilePhoto instanceof File && profilePhotoFilename
        ? { file: profilePhoto, filename: profilePhotoFilename, contentType: profilePhoto.type }
        : undefined,
    );
    if (!persisted.ok) {
      if (persisted.stage === "database" && persisted.code === "23505") {
        let duplicate: { application_reference: string; applicant_email: string } | null = null;
        try {
          const { data, error } = await storageClient
            .from("professional_applications")
            .select("application_reference, applicant_email")
            .eq("submission_key", submissionKey)
            .maybeSingle();
          if (error) {
            console.error("[professional-application] Duplicate submission lookup failed.", {
              code: error.code || "unknown",
            });
          } else {
            duplicate = data;
          }
        } catch (error) {
          console.error("[professional-application] Duplicate submission lookup failed.", {
            error: error instanceof Error ? error.name : "UnknownError",
          });
        }
        if (duplicate?.applicant_email === applicantEmail) {
          return NextResponse.json(
            { applicationReference: duplicate.application_reference },
            { status: 201, headers: { "Cache-Control": "no-store" } },
          );
        }
      }
      console.error("[professional-application] Secure application persistence failed.", {
        stage: persisted.stage,
        code: persisted.code,
      });
      return response("We could not securely store your application. Your details remain in this form; please try again later.", 503, "application_storage_failed");
    }
  }

  const proofConsumption = await consumeEmailVerification(applicantEmail, emailVerificationToken);
  if (!proofConsumption.ok) {
    console.error("[professional-application] Application was saved but email proof cleanup failed.", {
      code: proofConsumption.code || "email_verification_cleanup_failed",
    });
  }
  const emailMessages = professionalApplicationEmailMessages({
    applicantName,
    applicantEmail,
    phone: typeof applicant?.phone === "string" ? applicant.phone : "Not provided",
    applicationReference: reference,
    category: category.label,
    hierarchy: hierarchy.label,
    position: positionDisplayLabel(position, marketCountry?.label),
    preferredLocation: [
      preferred?.city,
      preferred?.stateOrProvince,
      preferredCountry.label,
    ].filter(Boolean).join(", "),
    experience: experienceBand.label,
    engagement: engagement.label,
    submittedAt,
  });
  for (const email of emailMessages) {
    try {
      await sendMailtrapTransactionalEmail(
        email.to,
        email.subject,
        email.text,
        [],
        email.html,
        email.replyTo,
      );
    } catch (error) {
      console.error("[professional-application] Application confirmation email delivery failed.", {
        recipient: email.to === applicantEmail ? "applicant" : "owner",
        error: error instanceof Error ? error.name : "UnknownError",
      });
    }
  }
  return NextResponse.json({ applicationReference: reference }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
