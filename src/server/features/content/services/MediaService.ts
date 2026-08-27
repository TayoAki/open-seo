import { env } from "cloudflare:workers";
import { AppError } from "@/server/lib/errors";
import { ArticleRepository } from "@/server/features/content/repositories/ArticleRepository";
import { MediaRepository } from "@/server/features/content/repositories/MediaRepository";
import {
  mediaUrl,
  rejectImage,
  imageRejectionMessage,
} from "@/shared/content/media";

// Bytes live in R2; the row is the record. Both are written for every image, and
// the row is what authorizes serving it back — an object key alone is never
// enough to read someone else's image.

function keyFor(articleId: string, mediaId: string) {
  return `articles/${articleId}/media/${mediaId}`;
}

async function upload(
  projectId: string,
  articleId: string,
  file: { bytes: ArrayBuffer; type: string; size: number },
  source: "upload" | "ai",
  prompt?: string,
  // `crypto.randomUUID()` is typed as a UUID template literal; a media id is
  // just a string to every caller.
): Promise<{ id: string; url: string }> {
  const article = await ArticleRepository.getById(projectId, articleId);
  if (!article) throw new AppError("NOT_FOUND", "Article not found");

  const rejection = rejectImage({ type: file.type, size: file.size });
  if (rejection) {
    throw new AppError("VALIDATION_ERROR", imageRejectionMessage(rejection));
  }

  const id: string = crypto.randomUUID();
  const key = keyFor(articleId, id);
  await env.R2.put(key, file.bytes, {
    httpMetadata: { contentType: file.type },
  });

  await MediaRepository.insert({
    id,
    articleId,
    r2Key: key,
    mimeType: file.type,
    sizeBytes: file.size,
    alt: null,
    source,
    prompt: prompt ?? null,
    createdAt: new Date().toISOString(),
  });

  return { id, url: mediaUrl(id) };
}

/**
 * Read an image for serving. Returns null rather than throwing so the route can
 * answer 404 for both "no such image" and "no such object" — an attacker
 * probing ids learns nothing from the difference.
 */
async function read(mediaId: string) {
  const row = await MediaRepository.getById(mediaId);
  if (!row) return null;
  const object = await env.R2.get(row.r2Key);
  if (!object) return null;
  return { body: object.body, mimeType: row.mimeType };
}

export const MediaService = { upload, read };
