import { AppError } from "@/server/lib/errors";
import { ArticleRepository } from "@/server/features/content/repositories/ArticleRepository";
import { InternalLinkRepository } from "@/server/features/content/repositories/InternalLinkRepository";
import { ArticleResearchService } from "@/server/features/content/services/ArticleResearchService";
import { docFromJson } from "@/shared/content/markdown";
import { extractDocumentFacts, scoreArticle } from "@/shared/content/seoScore";

// Assembles the inputs the pure scorer needs. Everything judgemental lives in
// @/shared/content/seoScore; this layer only gathers data.

const LINK_CANDIDATE_LIMIT = 25;

/**
 * Suggest pages worth linking to, skipping ones the draft already links to.
 * Ranked by word count as a rough proxy for substance — `audit_pages` has no
 * traffic or authority signal to sort on.
 */
function suggestLinks(
  candidates: { url: string; title: string | null; wordCount: number }[],
  markdown: string,
) {
  return candidates
    .filter((candidate) => !markdown.includes(candidate.url))
    .slice(0, 5);
}

/**
 * @param siteHost the project's own domain, used to tell an internal link from
 * an external one. Passed in from the request's project context rather than
 * re-queried here.
 */
async function getScore(
  projectId: string,
  articleId: string,
  siteHost: string | null,
) {
  const article = await ArticleRepository.getById(projectId, articleId);
  if (!article) throw new AppError("NOT_FOUND", "Article not found");

  const [keywords, research] = await Promise.all([
    ArticleRepository.listTargetKeywords(articleId),
    ArticleResearchService.getResearch(articleId),
  ]);

  const primary =
    keywords.find((keyword) => keyword.isPrimary)?.keyword ??
    keywords[0]?.keyword ??
    null;

  const facts = extractDocumentFacts(
    docFromJson(JSON.parse(article.docJson)),
    siteHost,
  );

  const result = scoreArticle(facts, {
    primaryKeyword: primary,
    title: article.title,
    metaTitle: article.metaTitle,
    metaDescription: article.metaDescription,
    // Populated by the drafting agent's research. Until it has run, these
    // report "unknown" rather than guessing a target.
    serpAverageWordCount: research.serpAverageWordCount,
    competitorHeadings: research.competitorHeadings,
  });

  const candidates = await InternalLinkRepository.listCandidates(
    projectId,
    LINK_CANDIDATE_LIMIT,
  );

  return {
    ...result,
    primaryKeyword: primary,
    // null means "no audit has ever completed", which the panel words
    // differently from "no pages left to link to".
    linkSuggestions: candidates
      ? suggestLinks(candidates, article.bodyMarkdown)
      : null,
  };
}

export const ContentScoreService = { getScore };
