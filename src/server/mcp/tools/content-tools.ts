import { z } from "zod";
import { ArticleService } from "@/server/features/content/services/ArticleService";
import { ContentScoreService } from "@/server/features/content/services/ContentScoreService";
import { buildProjectMeta } from "@/server/mcp/context";
import { mcpResponse } from "@/server/mcp/formatters";
import {
  looseObjectOutputSchema,
  optionalMetaOutputSchema,
} from "@/server/mcp/output-schemas";
import { withMcpProjectAuth } from "@/server/mcp/project-auth";
import { projectIdSchema } from "@/server/mcp/schemas";
import { articleTypeSchema } from "@/types/schemas/content";

// The write surface: an agent drafting in Claude Code produces an artifact that
// lands in the editor, reviewable and revertible like any other edit.
//
// Markdown is the interface. Agents never touch ProseMirror JSON — the service
// parses markdown into a document and regenerates the mirror, so a tool call
// and a keystroke go through exactly the same path.

const articlePath = (projectId: string, articleId: string) =>
  `/p/${projectId}/content/${articleId}`;

const articleIdSchema = z
  .string()
  .min(1)
  .describe("Article id, from list_articles or create_article.");

const listInputSchema = {
  projectId: projectIdSchema,
  status: z
    .enum(["draft", "in_review", "published"])
    .optional()
    .describe("Filter by status. Omit for all articles."),
} as const;

export const listArticlesTool = {
  name: "list_articles",
  config: {
    title: "List articles",
    description:
      "Lists the articles in a project with their status, word count, and last edit. Uses no credits. Call this to find an `articleId` for get_article or update_article.",
    inputSchema: listInputSchema,
    outputSchema: {
      articles: z.array(looseObjectOutputSchema),
      ...optionalMetaOutputSchema,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof listInputSchema>>, context) => {
      const articles = await ArticleService.listArticles(
        args.projectId,
        args.status,
      );
      const lines =
        articles.length === 0
          ? ["No articles yet. Use create_article to start one."]
          : articles.map(
              (article) =>
                `- ${article.id}  ${article.title}  [${article.status}]  ${article.wordCount} words  edited ${article.updatedAt}`,
            );
      return mcpResponse({
        text: `Articles (${articles.length}):\n${lines.join("\n")}`,
        meta: buildProjectMeta(
          context,
          args.projectId,
          `/p/${args.projectId}/content`,
        ),
        structuredContent: { articles },
      });
    },
  ),
};

const createInputSchema = {
  projectId: projectIdSchema,
  type: articleTypeSchema
    .optional()
    .describe(
      "Article shape: blog, listicle, comparison, how_to, product, or glossary. Defaults to blog.",
    ),
  title: z.string().trim().max(300).optional(),
  targetKeyword: z
    .string()
    .trim()
    .max(300)
    .optional()
    .describe("Primary keyword this article should rank for."),
} as const;

export const createArticleTool = {
  name: "create_article",
  config: {
    title: "Create article",
    description:
      "Creates an empty article in a project and returns its id and editor URL. Uses no credits. Write the body with update_article.",
    inputSchema: createInputSchema,
    outputSchema: {
      articleId: z.string(),
      url: z.string(),
      ...optionalMetaOutputSchema,
    },
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof createInputSchema>>, context) => {
      const { id } = await ArticleService.createArticle(
        args.projectId,
        {
          type: args.type ?? "blog",
          title: args.title,
          targetKeyword: args.targetKeyword,
        },
        "mcp",
      );
      const meta = buildProjectMeta(
        context,
        args.projectId,
        articlePath(args.projectId, id),
      );
      return mcpResponse({
        text: `Created article ${id}. Write its body with update_article.`,
        meta,
        structuredContent: { articleId: id, url: meta.url },
      });
    },
  ),
};

const getInputSchema = {
  projectId: projectIdSchema,
  articleId: articleIdSchema,
} as const;

export const getArticleTool = {
  name: "get_article",
  config: {
    title: "Get article",
    description:
      "Reads an article as markdown, with its target keyword, status, and metadata. Uses no credits. Read before editing so update_article does not discard work.",
    inputSchema: getInputSchema,
    outputSchema: {
      article: looseObjectOutputSchema,
      ...optionalMetaOutputSchema,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof getInputSchema>>, context) => {
      const article = await ArticleService.getArticle(
        args.projectId,
        args.articleId,
      );
      const keywords = article.targetKeywords
        .map((keyword) => keyword.keyword)
        .join(", ");
      return mcpResponse({
        text: [
          `# ${article.title}`,
          `status: ${article.status}  type: ${article.type}  words: ${article.wordCount}`,
          keywords ? `target keywords: ${keywords}` : "target keywords: none",
          "",
          article.bodyMarkdown || "(empty)",
        ].join("\n"),
        meta: buildProjectMeta(
          context,
          args.projectId,
          articlePath(args.projectId, args.articleId),
        ),
        structuredContent: {
          article: {
            id: article.id,
            title: article.title,
            status: article.status,
            type: article.type,
            wordCount: article.wordCount,
            markdown: article.bodyMarkdown,
            metaTitle: article.metaTitle,
            metaDescription: article.metaDescription,
            targetKeywords: article.targetKeywords.map((k) => k.keyword),
          },
        },
      });
    },
  ),
};

const updateInputSchema = {
  projectId: projectIdSchema,
  articleId: articleIdSchema,
  markdown: z
    .string()
    .describe(
      "The article's full body in markdown. This REPLACES the existing body — call get_article first and send the whole document, not a fragment.",
    ),
} as const;

export const updateArticleTool = {
  name: "update_article",
  config: {
    title: "Update article",
    description:
      "Replaces an article's body with the markdown you supply. Uses no credits. A checkpoint is written first, so the user can revert this from the editor's history. Send the complete document — a partial body silently truncates the article.",
    inputSchema: updateInputSchema,
    outputSchema: {
      wordCount: z.number(),
      url: z.string(),
      ...optionalMetaOutputSchema,
    },
    annotations: {
      readOnlyHint: false,
      openWorldHint: false,
      // Replacing a body discards what was there; history makes it recoverable,
      // but the client should still treat this as destructive.
      destructiveHint: true,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof updateInputSchema>>, context) => {
      const result = await ArticleService.saveMarkdown(
        args.projectId,
        args.articleId,
        args.markdown,
        "mcp",
      );
      const meta = buildProjectMeta(
        context,
        args.projectId,
        articlePath(args.projectId, args.articleId),
      );
      return mcpResponse({
        text: `Updated article ${args.articleId} (${result.wordCount} words). The user can review or revert it in the editor.`,
        meta,
        structuredContent: { wordCount: result.wordCount, url: meta.url },
      });
    },
  ),
};

export const getContentScoreTool = {
  name: "get_content_score",
  config: {
    title: "Get content score",
    description:
      "Scores an article's on-page SEO against its target keyword and suggests internal links from the project's own crawled pages. Uses no credits. Checks reported as 'unknown' need data that has not been gathered yet, not work you have skipped.",
    inputSchema: getInputSchema,
    outputSchema: {
      score: z.number().nullable(),
      checks: z.array(looseObjectOutputSchema),
      linkSuggestions: z.array(looseObjectOutputSchema).nullable(),
      ...optionalMetaOutputSchema,
    },
    annotations: {
      readOnlyHint: true,
      openWorldHint: false,
      destructiveHint: false,
    },
  },
  handler: withMcpProjectAuth(
    async (args: z.infer<z.ZodObject<typeof getInputSchema>>, context) => {
      const result = await ContentScoreService.getScore(
        args.projectId,
        args.articleId,
        context.project.domain,
      );
      const lines = result.checks.map(
        (check) => `- [${check.status}] ${check.label}: ${check.detail}`,
      );
      const links =
        result.linkSuggestions === null
          ? "Internal links: run a site audit to get suggestions from your own pages."
          : result.linkSuggestions.length === 0
            ? "Internal links: nothing further to link to."
            : `Internal links worth adding:\n${result.linkSuggestions
                .map((page) => `- ${page.title ?? page.url} — ${page.url}`)
                .join("\n")}`;
      return mcpResponse({
        text: [
          `Score: ${result.score ?? "n/a"}/100 (${result.wordCount} words)`,
          result.primaryKeyword
            ? `Target keyword: ${result.primaryKeyword}`
            : "No target keyword set.",
          "",
          ...lines,
          "",
          links,
        ].join("\n"),
        meta: buildProjectMeta(
          context,
          args.projectId,
          articlePath(args.projectId, args.articleId),
        ),
        structuredContent: {
          score: result.score,
          checks: result.checks,
          linkSuggestions: result.linkSuggestions,
        },
      });
    },
  ),
};
