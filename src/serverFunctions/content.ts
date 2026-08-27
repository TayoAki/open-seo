import { createServerFn } from "@tanstack/react-start";
import { ArticleService } from "@/server/features/content/services/ArticleService";
import { ContentScoreService } from "@/server/features/content/services/ContentScoreService";
import { ProposalService } from "@/server/features/content/services/ProposalService";
import { requireProjectContext } from "@/serverFunctions/middleware";
import {
  createArticleSchema,
  deleteArticleSchema,
  getArticleSchema,
  getArticleScoreSchema,
  listArticlesSchema,
  listProposalsSchema,
  listRevisionsSchema,
  resolveProposalSchema,
  restoreRevisionSchema,
  updateArticleDocSchema,
  updateArticleMetaSchema,
} from "@/types/schemas/content";

// Everything reaching these entry points is a person editing their own
// project's content, so the author is always "user"; the drafting agent and MCP
// tools call the same service with their own author.

export const listArticles = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(listArticlesSchema)
  .handler(async ({ data, context }) =>
    ArticleService.listArticles(context.projectId, data.status),
  );

export const getArticle = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getArticleSchema)
  .handler(async ({ data, context }) =>
    ArticleService.getArticle(context.projectId, data.articleId),
  );

export const createArticle = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(createArticleSchema)
  .handler(async ({ data, context }) => {
    const { projectId: _projectId, ...input } = data;
    return ArticleService.createArticle(context.projectId, input, "user");
  });

export const saveArticleDoc = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(updateArticleDocSchema)
  .handler(async ({ data, context }) =>
    ArticleService.saveDoc(
      context.projectId,
      data.articleId,
      { doc: data.doc, title: data.title, steps: data.steps },
      "user",
    ),
  );

export const updateArticleMeta = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(updateArticleMetaSchema)
  .handler(async ({ data, context }) => {
    const { articleId, ...meta } = data;
    return ArticleService.updateMeta(
      context.projectId,
      articleId,
      meta,
      "user",
    );
  });

export const getArticleScore = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(getArticleScoreSchema)
  .handler(async ({ data, context }) =>
    ContentScoreService.getScore(
      context.projectId,
      data.articleId,
      context.project.domain,
    ),
  );

export const listArticleProposals = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(listProposalsSchema)
  .handler(async ({ data, context }) =>
    ProposalService.listPending(context.projectId, data.articleId),
  );

export const applyArticleProposal = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(resolveProposalSchema)
  .handler(async ({ data, context }) =>
    ProposalService.apply(context.projectId, data.proposalId),
  );

export const discardArticleProposal = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(resolveProposalSchema)
  .handler(async ({ data, context }) =>
    ProposalService.discard(context.projectId, data.proposalId),
  );

export const listArticleRevisions = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(listRevisionsSchema)
  .handler(async ({ data, context }) =>
    ArticleService.listRevisions(context.projectId, data.articleId),
  );

export const restoreArticleRevision = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(restoreRevisionSchema)
  .handler(async ({ data, context }) =>
    ArticleService.restoreRevision(
      context.projectId,
      data.articleId,
      data.seq,
      "user",
    ),
  );

export const deleteArticle = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(deleteArticleSchema)
  .handler(async ({ data, context }) =>
    ArticleService.deleteArticle(context.projectId, data.articleId),
  );
