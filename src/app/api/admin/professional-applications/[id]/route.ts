import { NextResponse } from "next/server";
import { getAuthorizedAdmin } from "@/lib/supabase/server";
import { createSupabaseServiceClient, SupabaseServiceConfigurationError } from "@/lib/supabase/service";
import { professionalApplicationBucket } from "@/lib/professional-applications.server";
import { isSameOriginRequest } from "@/lib/request-origin";

export const runtime = "nodejs";

const applicationStatuses = ["submitted", "in_review", "accepted", "rejected"] as const;

function validId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function serviceUnavailable() {
  try {
    const service = createSupabaseServiceClient();
    return service
      ? { service, error: null }
      : { service: null, error: NextResponse.json({ error: "Professional application storage is not configured." }, { status: 503 }) };
  } catch (error) {
    if (!(error instanceof SupabaseServiceConfigurationError)) throw error;
    console.error("[admin-professional-applications] Service configuration is invalid.", {
      variable: error.variableName,
    });
    return { service: null, error: NextResponse.json({ error: "Professional application storage is not configured correctly." }, { status: 503 }) };
  }
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await getAuthorizedAdmin();
  if (!auth.configured) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  if (!auth.user || !auth.supabase) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });

  const { data: application, error } = await auth.supabase
    .from("professional_applications")
    .select("cv_storage_path, profile_photo_storage_path")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("[admin-professional-applications] Could not load application files.", { code: error.code || "unknown" });
    return NextResponse.json({ error: "Could not load application files." }, { status: 500 });
  }
  if (!application) return NextResponse.json({ error: "Professional application not found." }, { status: 404 });

  const cvResult = await auth.supabase.storage
    .from(professionalApplicationBucket)
    .createSignedUrl(application.cv_storage_path, 5 * 60);
  if (cvResult.error) {
    console.error("[admin-professional-applications] CV signing failed.", { code: cvResult.error.name || "unknown" });
    return NextResponse.json({ error: "Could not prepare a secure CV link." }, { status: 500 });
  }

  let profilePhotoUrl = "";
  if (application.profile_photo_storage_path) {
    const photoResult = await auth.supabase.storage
      .from(professionalApplicationBucket)
      .createSignedUrl(application.profile_photo_storage_path, 5 * 60);
    if (photoResult.error) {
      console.error("[admin-professional-applications] Profile photo signing failed.", { code: photoResult.error.name || "unknown" });
      return NextResponse.json({ error: "Could not prepare a secure profile photo link." }, { status: 500 });
    }
    profilePhotoUrl = photoResult.data.signedUrl;
  }

  return NextResponse.json(
    { cvUrl: cvResult.data.signedUrl, profilePhotoUrl },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Request origin was not accepted." }, { status: 403 });
  const auth = await getAuthorizedAdmin();
  if (!auth.configured) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  if (!auth.user || !auth.supabase) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });

  let body: { status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const status = applicationStatuses.find((item) => item === body.status);
  if (!status) {
    return NextResponse.json({ error: "Choose a valid application status." }, { status: 400 });
  }

  const { service, error: configurationError } = serviceUnavailable();
  if (!service) return configurationError;
  const { data, error } = await service
    .from("professional_applications")
    .update({ status })
    .eq("id", id)
    .select("id, status")
    .maybeSingle();
  if (error) {
    console.error("[admin-professional-applications] Status update failed.", { code: error.code || "unknown" });
    return NextResponse.json({ error: "Could not update application status." }, { status: 500 });
  }
  return data
    ? NextResponse.json({ record: data }, { headers: { "Cache-Control": "private, no-store" } })
    : NextResponse.json({ error: "Professional application not found." }, { status: 404 });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Request origin was not accepted." }, { status: 403 });
  const auth = await getAuthorizedAdmin();
  if (!auth.configured) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  if (!auth.user || !auth.supabase) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  const { id } = await context.params;
  if (!validId(id)) return NextResponse.json({ error: "Invalid application ID." }, { status: 400 });

  const { service, error: configurationError } = serviceUnavailable();
  if (!service) return configurationError;
  const { data: application, error: loadError } = await service
    .from("professional_applications")
    .select("id, cv_storage_path, profile_photo_storage_path")
    .eq("id", id)
    .maybeSingle();
  if (loadError) {
    console.error("[admin-professional-applications] Delete lookup failed.", { code: loadError.code || "unknown" });
    return NextResponse.json({ error: "Could not load the application for deletion." }, { status: 500 });
  }
  if (!application) return NextResponse.json({ error: "Professional application not found." }, { status: 404 });

  const { data: deleted, error: deleteError } = await service
    .from("professional_applications")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (deleteError) {
    console.error("[admin-professional-applications] Delete failed.", { code: deleteError.code || "unknown" });
    return NextResponse.json({ error: "Could not delete the professional application." }, { status: 500 });
  }
  if (!deleted) return NextResponse.json({ error: "Professional application not found." }, { status: 404 });

  const paths = [application.cv_storage_path, application.profile_photo_storage_path].filter((path): path is string => Boolean(path));
  if (!paths.length) return NextResponse.json({ success: true });
  const { error: storageError } = await service.storage.from(professionalApplicationBucket).remove(paths);
  if (storageError) {
    console.error("[admin-professional-applications] Application deleted but private file cleanup failed.", {
      code: storageError.name || "unknown",
    });
    return NextResponse.json({
      success: true,
      warning: "Application deleted, but its private file cleanup needs administrator attention.",
    });
  }
  return NextResponse.json({ success: true });
}
