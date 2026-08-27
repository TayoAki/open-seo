import { createFileRoute } from "@tanstack/react-router";
import { MediaService } from "@/server/features/content/services/MediaService";
import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import { resolveUserContextFromHeaders } from "@/middleware/ensure-user/resolve";
import { asAppError } from "@/server/lib/errors";

// Multipart upload for editor images. A server function would base64 the bytes
// through JSON; this takes the file as-is.
async function handleUpload(request: Request): Promise<Response> {
  let context;
  try {
    context = await resolveUserContextFromHeaders(request.headers);
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  const form = await request.formData();
  const projectId = form.get("projectId");
  const articleId = form.get("articleId");
  const file = form.get("file");
  if (
    typeof projectId !== "string" ||
    typeof articleId !== "string" ||
    !(file instanceof File)
  ) {
    return new Response("Bad request", { status: 400 });
  }

  // Same gate as every project-scoped server function: the caller's org must
  // own the project before the article is touched.
  const project = await ProjectRepository.getProjectForOrganization(
    projectId,
    context.organizationId,
  );
  if (!project) return new Response("Forbidden", { status: 403 });

  try {
    const result = await MediaService.upload(
      projectId,
      articleId,
      { bytes: await file.arrayBuffer(), type: file.type, size: file.size },
      "upload",
    );
    return Response.json(result);
  } catch (error) {
    const appError = asAppError(error);
    if (appError?.code === "VALIDATION_ERROR") {
      return Response.json({ error: appError.message }, { status: 400 });
    }
    if (appError?.code === "NOT_FOUND") {
      return new Response("Not found", { status: 404 });
    }
    throw error;
  }
}

export const Route = createFileRoute("/api/media/upload")({
  server: {
    handlers: {
      POST: ({ request }: { request: Request }) => handleUpload(request),
    },
  },
});
