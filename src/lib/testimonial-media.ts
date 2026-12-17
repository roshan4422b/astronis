export const testimonialMediaBucket = "cms-private-assets";
export const testimonialImageMaxBytes = 3 * 1024 * 1024;
export const testimonialVideoMaxBytes = 20 * 1024 * 1024;

export const testimonialImageTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

export const testimonialVideoTypes = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

export function normalizeTestimonialImageType(type: string, fileName: string) {
  const normalizedType = type.split(";")[0].toLowerCase();
  if (testimonialImageTypes.has(normalizedType)) return normalizedType;
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "avif") return "image/avif";
  return normalizedType;
}

export function normalizeTestimonialVideoType(type: string, fileName: string) {
  const normalizedType = type.split(";")[0].toLowerCase();
  if (testimonialVideoTypes.has(normalizedType)) return normalizedType;
  const extension = fileName.split(".").pop()?.toLowerCase();
  if (extension === "mp4") return "video/mp4";
  if (extension === "webm") return "video/webm";
  if (extension === "mov") return "video/quicktime";
  return normalizedType;
}

export function isSupportedTestimonialVideoUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      /\.(mp4|webm|mov)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export async function createTestimonialVideoThumbnail(source: Blob): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const objectUrl = URL.createObjectURL(source);
  try {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("The video thumbnail could not be read."));
    });
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const seekTime = duration > 1 ? Math.min(1, duration * 0.25) : 0;
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      video.onseeked = finish;
      video.currentTime = duration > 0
        ? Math.min(seekTime, Math.max(0, duration - 0.01))
        : 0.01;
      window.setTimeout(finish, 1500);
    });
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) return null;
    const maxWidth = 1280;
    const scale = Math.min(1, maxWidth / width);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function isTestimonialMediaPath(value: unknown) {
  if (typeof value !== "string") return false;
  return /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/testimonials\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|avif|mp4|webm|mov)|testimonials\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpe?g|png|webp|avif|mp4|webm|mov))$/i.test(value);
}
