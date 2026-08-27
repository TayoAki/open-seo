import { queryOptions } from "@tanstack/react-query";
import { queryClient } from "@/client/tanstack-db";
import {
  getArticle,
  listArticleRevisions,
  listArticles,
} from "@/serverFunctions/content";
import type { ArticleStatus } from "@/types/schemas/content";

export const articlesQueryOptions = (
  projectId: string,
  status?: ArticleStatus,
) =>
  queryOptions({
    queryKey: ["articles", projectId, status ?? "all"],
    queryFn: () => listArticles({ data: { projectId, status } }),
  });

export const articleQueryOptions = (projectId: string, articleId: string) =>
  queryOptions({
    queryKey: ["article", projectId, articleId],
    queryFn: () => getArticle({ data: { projectId, articleId } }),
    // The editor owns the document after load; refetching would clobber
    // in-progress edits with a server copy the user has already moved past.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const articleRevisionsQueryOptions = (
  projectId: string,
  articleId: string,
) =>
  queryOptions({
    queryKey: ["articleRevisions", projectId, articleId],
    queryFn: () => listArticleRevisions({ data: { projectId, articleId } }),
  });

export function invalidateArticles(projectId: string) {
  void queryClient.invalidateQueries({ queryKey: ["articles", projectId] });
}
