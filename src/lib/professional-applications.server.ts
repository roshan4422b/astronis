import type { SupabaseClient } from "@supabase/supabase-js";

export const professionalApplicationBucket = "professional-applications";

export type ProfessionalApplicationFile = {
  file: File;
  filename: string;
  contentType: string;
};

export type ProfessionalApplicationRecord = {
  [key: string]: unknown;
};

type PersistResult =
  | { ok: true; cvPath: string; profilePhotoPath: string | null }
  | { ok: false; stage: "upload" | "database"; code: string };

class PersistenceError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function providerCode(error: unknown) {
  if (!error || typeof error !== "object") return "unknown";
  const value = error as { code?: unknown; name?: unknown };
  if (typeof value.code === "string" && value.code) return value.code;
  if (typeof value.name === "string" && value.name) return value.name;
  return "unknown";
}

export async function persistProfessionalApplication(
  client: SupabaseClient,
  applicationId: string,
  record: ProfessionalApplicationRecord,
  cv: ProfessionalApplicationFile,
  profilePhoto?: ProfessionalApplicationFile,
): Promise<PersistResult> {
  const uploadedPaths: string[] = [];
  let stage: "upload" | "database" = "upload";
  const removeUploadedFiles = async () => {
    if (!uploadedPaths.length) return;
    try {
      const { error } = await client.storage
        .from(professionalApplicationBucket)
        .remove(uploadedPaths);
      if (error) {
        console.error("[professional-application] Private file cleanup failed.", {
          code: providerCode(error),
        });
      }
    } catch (error) {
      console.error("[professional-application] Private file cleanup failed.", {
        code: providerCode(error),
      });
    }
  };

  try {
    const cvPath = `${applicationId}/cv/${cv.filename}`;
    uploadedPaths.push(cvPath);
    const cvUpload = await client.storage
      .from(professionalApplicationBucket)
      .upload(cvPath, cv.file, {
        contentType: cv.contentType,
        upsert: false,
      });
    if (cvUpload.error) throw new PersistenceError(providerCode(cvUpload.error));

    let profilePhotoPath: string | null = null;
    if (profilePhoto) {
      profilePhotoPath = `${applicationId}/profile-photo/${profilePhoto.filename}`;
      uploadedPaths.push(profilePhotoPath);
      const photoUpload = await client.storage
        .from(professionalApplicationBucket)
        .upload(profilePhotoPath, profilePhoto.file, {
          contentType: profilePhoto.contentType,
          upsert: false,
        });
      if (photoUpload.error) throw new PersistenceError(providerCode(photoUpload.error));
    }

    stage = "database";
    const { error } = await client
      .from("professional_applications")
      .insert({
        ...record,
        cv_storage_path: cvPath,
        cv_filename: cv.filename,
        cv_media_type: cv.contentType,
        cv_size: cv.file.size,
        profile_photo_storage_path: profilePhotoPath,
        profile_photo_filename: profilePhoto?.filename ?? null,
        profile_photo_media_type: profilePhoto?.contentType ?? null,
        profile_photo_size: profilePhoto?.file.size ?? null,
      });
    if (error) throw new PersistenceError(providerCode(error));

    return { ok: true, cvPath, profilePhotoPath };
  } catch (error) {
    const code = error instanceof PersistenceError ? error.code : providerCode(error);
    await removeUploadedFiles();
    return { ok: false, stage, code };
  }
}
