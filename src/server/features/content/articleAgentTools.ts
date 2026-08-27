import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { withPgClient } from "@/db";
import { ArticleService } from "@/server/features/content/services/ArticleService";
import { ArticleResearchService } from "@/server/features/content/services/ArticleResearchService";
import { ProposalService } from "@/server/features/content/services/ProposalService";
import { ImageGenerationService } from "@/server/features/content/services/ImageGenerationService";
import { ContentScoreService } from "@/server/features/content/services/ContentScoreService";

// The agent's document tools, on top of the research tools it shares with SAM.
//
// Everything writes through ArticleService as author "agent", so a drafted
// section is recorded in history exactly like a typed one — separately
// revertible, and never folded into the user's own revisions.

type DocumentToolDeps = {
  projectId: string;
  articleId: string;
  siteHost: string | null;
};

export function buildArticleDocumentTools({
  projectId,
  articleId,
  siteHost,
}: DocumentToolDeps): ToolSet {
  return {
    get_draft: tool({
      description:
        "Read the current article as markdown, with its title and target keyword. Call this before writing so you extend the draft instead of replacing work the user did.",
      inputSchema: z.object({}),
      execute: () =>
        withPgClient(async () => {
          const article = await ArticleService.getArticle(projectId, articleId);
          return {
            title: article.title,
            type: article.type,
            targetKeywords: article.targetKeywords.map((k) => k.keyword),
            markdown: article.bodyMarkdown,
            wordCount: article.wordCount,
          };
        }),
    }),

    append_section: tool({
      description:
        "Append one section to the end of the article. Write the section in full — an H2 heading and its prose — as markdown. Call this once per section as you draft, so the user watches the article build up rather than waiting for the whole thing.",
      inputSchema: z.object({
        markdown: z
          .string()
          .min(1)
          .describe("The complete section, starting with its `## ` heading."),
      }),
      execute: ({ markdown }) =>
        withPgClient(async () => {
          const article = await ArticleService.getArticle(projectId, articleId);
          // Append rather than replace: the user may have typed into the
          // document while the run was in flight, and their words outrank the
          // agent's plan for what the document contains.
          const body = article.bodyMarkdown.trim();
          const next = body ? `${body}\n\n${markdown.trim()}` : markdown.trim();
          const result = await ArticleService.saveMarkdown(
            projectId,
            articleId,
            next,
            "agent",
          );
          return { wordCount: result.wordCount };
        }),
    }),

    propose_edit: tool({
      description:
        "Propose a change to prose that already exists, for the user to accept or reject. Use this instead of append_section whenever you are rewriting, tightening, or correcting text already in the document — you never edit existing prose directly. Quote `findText` EXACTLY as it appears in the draft, including punctuation, or the suggestion cannot be applied.",
      inputSchema: z.object({
        findText: z
          .string()
          .min(1)
          .describe(
            "The exact existing passage to replace, copied verbatim from get_draft. Must appear exactly once.",
          ),
        replaceText: z.string().describe("What it should say instead."),
        reason: z
          .string()
          .optional()
          .describe("One line on why, shown next to the diff."),
      }),
      execute: (input) =>
        withPgClient(async () => {
          const { id } = await ProposalService.propose(articleId, input);
          return {
            proposalId: id,
            status:
              "Proposed. The user reviews it as a diff in the editor and decides.",
          };
        }),
    }),

    generate_image: tool({
      description:
        "Generate an illustration for the article and return its markdown. Costs credits, so use it only when the user asked for an image. Describe the picture, not the article. You must still write alt text when you place it.",
      inputSchema: z.object({
        prompt: z
          .string()
          .min(1)
          .max(1000)
          .describe("What the image should show."),
      }),
      execute: ({ prompt }) =>
        withPgClient(async () => {
          const image = await ImageGenerationService.generate(
            projectId,
            articleId,
            prompt,
          );
          return {
            markdown: `![](${image.url})`,
            note: "Insert this with append_section or propose_edit, and write real alt text in place of the empty brackets.",
          };
        }),
    }),

    record_research: tool({
      description:
        "Record what the SERP research established, so the SEO panel can score the draft against it later. Call this once after researching, before drafting.",
      inputSchema: z.object({
        serpAverageWordCount: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Average word count of the pages currently ranking."),
        competitorHeadings: z
          .array(z.string())
          .optional()
          .describe(
            "Section headings the ranking pages use. Report what you actually read, not what you assume.",
          ),
      }),
      execute: (research) =>
        withPgClient(async () => {
          await ArticleResearchService.recordResearch(articleId, research);
          return { recorded: true };
        }),
    }),

    get_article_score: tool({
      description:
        "Score the current draft's on-page SEO and list internal links worth adding. Use it to check your own work before telling the user the draft is done.",
      inputSchema: z.object({}),
      execute: () =>
        withPgClient(async () => {
          const result = await ContentScoreService.getScore(
            projectId,
            articleId,
            siteHost,
          );
          return {
            score: result.score,
            checks: result.checks,
            linkSuggestions: result.linkSuggestions,
          };
        }),
    }),
  };
}
