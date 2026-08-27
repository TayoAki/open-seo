import { queryOptions } from "@tanstack/react-query";
import { queryClient } from "@/client/tanstack-db";
import {
  getArticle,
  getArticleScore,
  listArticleProposals,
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

export const articleScoreQueryOptions = (
  projectId: string,
  articleId: string,
) =>
  queryOptions({
    queryKey: ["articleScore", projectId, articleId],
    queryFn: () => getArticleScore({ data: { projectId, articleId } }),
  });

export const articleProposalsQueryOptions = (
  projectId: string,
  articleId: string,
) =>
  queryOptions({
    queryKey: ["articleProposals", projectId, articleId],
    queryFn: () => listArticleProposals({ data: { projectId, articleId } }),
  });

export function invalidateArticleProposals(
  projectId: string,
  articleId: string,
) {
  void queryClient.invalidateQueries({
    queryKey: ["articleProposals", projectId, articleId],
  });
}

export function invalidateArticles(projectId: string) {
  void queryClient.invalidateQueries({ queryKey: ["articles", projectId] });
}

/** Re-score after a save; the panel reflects the document that was persisted. */
export function invalidateArticleScore(projectId: string, articleId: string) {
  void queryClient.invalidateQueries({
    queryKey: ["articleScore", projectId, articleId],
  });
}
