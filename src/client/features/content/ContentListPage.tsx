import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { FileText, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  articlesQueryOptions,
  invalidateArticles,
} from "@/client/features/content/contentQueries";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { createArticle, deleteArticle } from "@/serverFunctions/content";
import type { ArticleStatus } from "@/types/schemas/content";

const STATUS_LABELS: Record<ArticleStatus, string> = {
  draft: "Draft",
  in_review: "In review",
  published: "Published",
};

const STATUS_CLASSES: Record<ArticleStatus, string> = {
  draft: "badge-ghost",
  in_review: "badge-warning",
  published: "badge-success",
};

export function ContentListPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const { data, isPending } = useQuery(articlesQueryOptions(projectId));

  const create = useMutation({
    mutationFn: () => createArticle({ data: { projectId, type: "blog" } }),
    onSuccess: ({ id }) => {
      invalidateArticles(projectId);
      void navigate({
        to: "/p/$projectId/content/$articleId",
        params: { projectId, articleId: id },
      });
    },
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (articleId: string) =>
      deleteArticle({ data: { projectId, articleId } }),
    onSuccess: () => invalidateArticles(projectId),
    onError: (error) => toast.error(getStandardErrorMessage(error)),
  });

  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Content</h1>
          <p className="text-sm text-base-content/60">
            Articles for this project.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={create.isPending}
          onClick={() => create.mutate()}
        >
          <Plus className="size-4" />
          New article
        </button>
      </div>

      {isPending ? (
        <div className="flex h-40 items-center justify-center">
          <span className="loading loading-spinner" />
        </div>
      ) : !data || data.length === 0 ? (
        <div className="rounded-lg border border-dashed border-base-300 py-16 text-center">
          <FileText className="mx-auto mb-3 size-8 text-base-content/40" />
          <p className="font-medium">No articles yet</p>
          <p className="mt-1 text-sm text-base-content/60">
            Create one to start writing.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-base-300">
          <table className="table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Status</th>
                <th className="text-right">Words</th>
                <th>Updated</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {data.map((article) => (
                <tr key={article.id} className="hover">
                  <td>
                    <Link
                      to="/p/$projectId/content/$articleId"
                      params={{ projectId, articleId: article.id }}
                      className="link link-hover font-medium"
                    >
                      {article.title}
                    </Link>
                  </td>
                  <td>
                    <span
                      className={`badge badge-sm ${STATUS_CLASSES[article.status]}`}
                    >
                      {STATUS_LABELS[article.status]}
                    </span>
                  </td>
                  <td className="text-right tabular-nums">
                    {article.wordCount.toLocaleString()}
                  </td>
                  <td className="text-sm text-base-content/60">
                    {new Date(article.updatedAt).toLocaleDateString()}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs text-error"
                      aria-label={`Delete ${article.title}`}
                      disabled={remove.isPending}
                      onClick={() => {
                        // Deleting a document is not undoable here — version
                        // history (phase 2) covers edits, not the row itself.
                        if (
                          window.confirm(
                            `Delete "${article.title}"? This cannot be undone.`,
                          )
                        ) {
                          remove.mutate(article.id);
                        }
                      }}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
