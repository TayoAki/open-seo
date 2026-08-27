import { useCallback } from "react";
import type { Editor } from "@tiptap/react";
import { toast } from "sonner";
import {
  imageRejectionMessage,
  rejectImage,
  type ImageRejection,
} from "@/shared/content/media";

type UploadResult = { id: string; url: string };

/**
 * Paste- and drop-to-upload for editor images.
 *
 * Files are validated client-side against the same rules the server enforces,
 * so an oversized image is refused before it is uploaded rather than after.
 */
export function useImageUpload(projectId: string, articleId: string) {
  const upload = useCallback(
    async (file: File): Promise<UploadResult | null> => {
      const rejection: ImageRejection = rejectImage(file);
      if (rejection) {
        toast.error(imageRejectionMessage(rejection));
        return null;
      }

      const form = new FormData();
      form.append("projectId", projectId);
      form.append("articleId", articleId);
      form.append("file", file);

      const response = await fetch("/api/media/upload", {
        method: "POST",
        body: form,
      });
      if (!response.ok) {
        toast.error("That image could not be uploaded.");
        return null;
      }
      return response.json();
    },
    [projectId, articleId],
  );

  /** Insert every image among the given files at the current selection. */
  const insertFiles = useCallback(
    async (editor: Editor, files: FileList | File[]) => {
      const images = [...files].filter((file) =>
        file.type.startsWith("image/"),
      );
      if (images.length === 0) return false;

      for (const file of images) {
        const result = await upload(file);
        if (!result) continue;
        editor
          .chain()
          .focus()
          // Alt is intentionally empty: the SEO panel then FAILS its alt-text
          // check, which is how the user is told to write one. Inventing alt
          // text from a filename would silently pass a check it should not.
          .setImage({ src: result.url, alt: "" })
          .run();
      }
      return true;
    },
    [upload],
  );

  return { insertFiles };
}
