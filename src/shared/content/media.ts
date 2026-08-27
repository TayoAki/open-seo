// Limits and types shared by the upload endpoint, the client, and the tests, so
// the browser rejects what the server would reject rather than uploading five
// megabytes to find out.

const ALLOWED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

/** Large enough for a real hero image, small enough to stay a Worker request. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageRejection = "type" | "size" | null;

export function rejectImage(file: {
  type: string;
  size: number;
}): ImageRejection {
  if (!ALLOWED_IMAGE_TYPES.some((allowed) => allowed === file.type)) {
    return "type";
  }
  if (file.size > MAX_IMAGE_BYTES) return "size";
  return null;
}

export function imageRejectionMessage(
  rejection: Exclude<ImageRejection, null>,
) {
  return rejection === "type"
    ? "Images must be PNG, JPEG, WebP, or GIF."
    : `Images must be under ${Math.round(MAX_IMAGE_BYTES / (1024 * 1024))} MB.`;
}

/** Public path an article image is served from. */
export function mediaUrl(mediaId: string) {
  return `/api/media/${mediaId}`;
}
