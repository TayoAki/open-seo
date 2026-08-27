import { createFileRoute } from "@tanstack/react-router";
import { MediaService } from "@/server/features/content/services/MediaService";

// Serves an article image from R2.
//
// Deliberately unauthenticated: these bytes end up in published articles, and a
// signed-in-only image would break every page that embeds one. Ids are random
// UUIDs, so the URL is the capability — the same model as any CDN asset.
export const Route = createFileRoute("/api/media/$mediaId")({
  server: {
    handlers: {
      GET: async ({ params }: { params: { mediaId: string } }) => {
        const image = await MediaService.read(params.mediaId);
        if (!image) return new Response("Not found", { status: 404 });
        return new Response(image.body, {
          headers: {
            "content-type": image.mimeType,
            // Immutable: an image is never replaced in place, only superseded
            // by a new upload with a new id.
            "cache-control": "public, max-age=31536000, immutable",
          },
        });
      },
    },
  },
});
