import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { invalidateArticles } from "@/client/features/content/contentQueries";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { updateArticleMeta } from "@/serverFunctions/content";
import { ARTICLE_STATUSES } from "@/db/content.schema";
import {
  articleStatusSchema,
  type ArticleStatus,
} from "@/types/schemas/content";

const LABELS: Record<ArticleStatus, string> = {
  draft: "Draft",
  in_review: "In review",
  published: "Published",
};

export function ArticleStatusSelect({
  projectId,
  articleId,
  status,
}: {
  projectId: string;
  articleId: string;
  status: ArticleStatus;
}) {
  // Held locally so the select reflects the choice immediately; reverted if the
  // write fails, rather than leaving the control showing a value that was
  // never persisted.
  const [value, setValue] = useState<ArticleStatus>(status);

  const update = useMutation<void, Error, ArticleStatus, ArticleStatus>({
    mutationFn: (next: ArticleStatus) =>
      updateArticleMeta({ data: { projectId, articleId, status: next } }),
    onSuccess: () => invalidateArticles(projectId),
    onError: (error, _next, previous) => {
      setValue(previous ?? status);
      toast.error(getStandardErrorMessage(error));
    },
    onMutate: (next) => {
      const previous = value;
      setValue(next);
      return previous;
    },
  });

  return (
    <select
      className="select select-bordered select-sm"
      aria-label="Article status"
      value={value}
      disabled={update.isPending}
      onChange={(event) =>
        update.mutate(articleStatusSchema.parse(event.target.value))
      }
    >
      {ARTICLE_STATUSES.map((option) => (
        <option key={option} value={option}>
          {LABELS[option]}
        </option>
      ))}
    </select>
  );
}
