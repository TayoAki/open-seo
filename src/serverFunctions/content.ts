import { createServerFn } from "@tanstack/react-start";
import { ArticleService } from "@/server/features/content/services/ArticleService";
import { requireProjectContext } from "@/serverFunctions/middleware";
import {
  createArticleSchema,
  deleteArticleSchema,
  getArticleSchema,
  listArticlesSchema,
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
      { doc: data.doc, title: data.title },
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

export const deleteArticle = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(deleteArticleSchema)
  .handler(async ({ data, context }) =>
    ArticleService.deleteArticle(context.projectId, data.articleId),
  );
